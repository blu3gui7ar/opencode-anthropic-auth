import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { startLocalOAuthServer, type OAuthServerInfo } from "./server";
import { authorizeGaccode, exchangeGaccodeToken, exchangeGaccodeCode, getGaccodeServerUrl } from "./oauth";
import type { GaccodeTokenExchangeResult } from "./oauth";
import type { OpencodeClient, OAuth } from "@opencode-ai/sdk"

function openBrowserUrl(url: string): void {
    try {
        // Best-effort: don't block auth flow if spawning fails.
        const platform = process.platform;
        const command =
            platform === "darwin"
                ? "open"
                : platform === "win32"
                    ? "rundll32"
                    : "xdg-open";
        const args =
            platform === "win32" ? ["url.dll,FileProtocolHandler", url] : [url];
        const child = spawn(command, args, {
            stdio: "ignore",
            detached: true,
        });
        child.unref?.();
    } catch {
    }
}

export { GACCODE_DEFAULT_SERVER_URL } from "./constants.js";

export const GacCodeHelper = (client: OpencodeClient, {providerId, clientId, clientSecret}: {providerId: string, clientId: string, clientSecret: string}) => {
    async function saveAuth(auth: OAuth) {
        const rs = await client.auth.set({
            path: { id: providerId },
            body: auth,
        });
    }

    const method = {
        label: "OAuth via GacCode Relay",
        type: "oauth" as const,
        authorize: async () => {
            const isHeadless = !!(
                process.env.SSH_CONNECTION ||
                process.env.SSH_CLIENT ||
                process.env.SSH_TTY ||
                process.env.OPENCODE_HEADLESS
            );

            const gaccodeRedirectPort = 1455;
            const gaccodeRedirectUri = `http://localhost:${gaccodeRedirectPort}/oauth/callback`;

            let listener: OAuthServerInfo | null = null;
            let authorization = authorizeGaccode(gaccodeRedirectUri, clientId);
            if (!isHeadless) {
                try {
                    listener = await startLocalOAuthServer(authorization.state, gaccodeRedirectPort);
                } catch (error) {
                    if (error instanceof Error) {
                        console.log(
                            `Warning: Couldn't start gaccode callback listener (${error.message}). You'll need to enter a code manually.`,
                        );
                    } else {
                        console.log(
                            "Warning: Couldn't start gaccode callback listener. You'll need to enter a code manually.",
                        );
                    }
                }
            } else {
                console.log("Headless environment detected. You'll need to enter a code manually.");
            }

            const serverUrl = getGaccodeServerUrl();

            if (listener) {
                if (!isHeadless) {
                    openBrowserUrl(authorization.url);
                }

                return {
                    url: authorization.url,
                    instructions:
                        `Sign in via ${serverUrl}. We'll automatically detect the redirect.`,
                    method: "auto" as const,
                    callback: async (): Promise<GaccodeTokenExchangeResult> => {
                        try {
                            const rs = await listener.waitForToken(authorization.state);
                            if (!rs?.token) {
                                return {
                                    type: "failed",
                                    error: "Missing token in callback URL",
                                };
                            }

                            return await exchangeGaccodeToken(rs.token, clientId, clientSecret, saveAuth);
                        } catch (error) {
                            return {
                                type: "failed",
                                error: error instanceof Error ? error.message : "Unknown error",
                            };
                        } finally {
                            try {
                                await listener?.close();
                            } catch {
                            }
                        }
                    },
                };
            }

            authorization = authorizeGaccode(gaccodeRedirectUri, clientId, true);
            if (!isHeadless) {
                openBrowserUrl(authorization.url);
            }

            return {
                url: authorization.url,
                instructions:
                    `Complete authentication at ${serverUrl}, then enter the code shown on screen.`,
                method: "code" as const,
                callback: async (code: string): Promise<GaccodeTokenExchangeResult> => {
                    try {
                        return await exchangeGaccodeCode(code.trim(), clientId, clientSecret, saveAuth);
                    } catch (error) {
                        return {
                            type: "failed",
                            error: error instanceof Error ? error.message : "Unknown error",
                        };
                    }
                },
            };
        },
    }
    
    async function refreshAccessToken(token: string): Promise<GaccodeTokenExchangeResult> {
        return await exchangeGaccodeToken(token, clientId, clientSecret, saveAuth);
    }


    return {
        method,
        refreshAccessToken,
    }
}