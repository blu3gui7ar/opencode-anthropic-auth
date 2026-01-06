import type { OAuth } from "@opencode-ai/sdk"
import {
  GACCODE_DEFAULT_SERVER_URL,
  GACCODE_ENDPOINTS,
} from "./constants";

interface GaccodeAuthState {
  nonce: string;
  redirectUri: string;
}

export interface GaccodeAuthorization {
  url: string;
  state: string;
  redirectUri: string;
}

export interface GaccodeTokenExchangeSuccess {
  type: "success";
  refresh: string;
  access: string;
  expires: number;
  email?: string;
}

export interface GaccodeTokenExchangeFailure {
  type: "failed";
  error: string;
}

export type GaccodeTokenExchangeResult =
  | GaccodeTokenExchangeSuccess
  | GaccodeTokenExchangeFailure;

interface GaccodeVerifyTokenResponse {
  authenticated?: boolean;
  userId?: string;
  email?: string;
  token?: string;
}

interface GaccodeVerifyCodeResponse {
  token?: string;
  userId?: string;
  email?: string;
}

function getServerUrl(): string {
  const envUrl = process.env.GAC_SERVER_URL?.trim();
  return envUrl ? envUrl.replace(/\/$/, "") : GACCODE_DEFAULT_SERVER_URL;
}

function encodeState(payload: GaccodeAuthState): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

/**
 * JWT payload with ChatGPT account info
 */
export interface JWTPayload {
	[key: string]: unknown;
}

/**
 * Decode a JWT token to extract payload
 * @param token - JWT token to decode
 * @returns Decoded payload or null if invalid
 */
export function decodeJWT(token: string): JWTPayload | null {
	try {
		const parts = token.split(".");
		if (parts.length !== 3) return null;
		const payload = parts[1] || "";
		const decoded = Buffer.from(payload, "base64").toString("utf-8");
		return JSON.parse(decoded) as JWTPayload;
	} catch {
		return null;
	}
}

function decodeState(state: string): GaccodeAuthState {
  const normalized = state.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), "=");
  const json = Buffer.from(padded, "base64").toString("utf8");
  const parsed = JSON.parse(json);
  if (typeof parsed.nonce !== "string" || typeof parsed.redirectUri !== "string") {
    throw new Error("Invalid gaccode state");
  }
  return {
    nonce: parsed.nonce,
    redirectUri: parsed.redirectUri,
  };
}

export function authorizeGaccode(redirectUri: string, clientId: string, deviceFlow: boolean = false): GaccodeAuthorization {
  const serverUrl = getServerUrl();
  const nonce = Date.now().toString();
  const state = encodeState({ nonce, redirectUri });

  const url = new URL(`${serverUrl}${GACCODE_ENDPOINTS.authorize}`);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("state", state);
  url.searchParams.set("device_flow", deviceFlow?.toString() || "false");

  return {
    url: url.toString(),
    state,
    redirectUri,
  };
}

export async function exchangeGaccodeToken(
  token: string,
  clientId: string,
  clientSecret: string,
  saveAuth: (auth: OAuth) => Promise<void>,
): Promise<GaccodeTokenExchangeResult> {
  try {
    const serverUrl = getServerUrl();
    const response = await fetch(`${serverUrl}${GACCODE_ENDPOINTS.verifyToken}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token,
        client_id: clientId,
        client_secret: clientSecret,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      return { type: "failed", error: errorText || `HTTP ${response.status}` };
    }

    const payload = (await response.json()) as GaccodeVerifyTokenResponse;
    if (!payload.authenticated) {
      return { type: "failed", error: "Not authenticated" };
    }

		let expires;
    const { exp } = decodeJWT(token) ?? {};
    if (exp && typeof exp === "number" && exp * 1000 > Date.now()) {
			expires = exp * 1000;
    } else {
		  expires = Date.now() + 365 * 24 * 60 * 60 * 1000; // 1 year
    }

    await saveAuth({
      type: "oauth" as const,
      access: token,
      refresh: "gaccode",
			expires,
    });

    return {
      type: "success",
      access: token,
      refresh: "gaccode",
      expires,
    };

  } catch (error) {
    return {
      type: "failed",
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}

export async function exchangeGaccodeCode(
  code: string, 
  clientId: string,
  clientSecret: string,
  saveAuth: (auth: OAuth) => Promise<void>,
): Promise<GaccodeTokenExchangeResult> {
  try {
    const serverUrl = getServerUrl();
    const response = await fetch(`${serverUrl}${GACCODE_ENDPOINTS.verifyCode}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code,
        client_id: clientId,
        client_secret: clientSecret,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      return { type: "failed", error: errorText || `HTTP ${response.status}` };
    }

    const payload = (await response.json()) as GaccodeVerifyCodeResponse;
    if (!payload.token) {
      return { type: "failed", error: "Missing token in response" };
    }
    
		let expires;
    const { exp } = decodeJWT(payload.token) ?? {};
    if (exp && typeof exp === "number" && exp * 1000 > Date.now()) {
			expires = exp * 1000;
    } else {
		  expires = Date.now() + 365 * 24 * 60 * 60 * 1000; // 1 year
    }

    await saveAuth({
      type: "oauth" as const,
      access: payload.token ?? "",
      refresh: "gaccode",
			expires,
    });

    return {
      type: "success",
      access: payload.token ?? "",
      refresh: "gaccode",
			expires,
    };
  } catch (error) {
    return {
      type: "failed",
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}

export function getGaccodeServerUrl(): string {
  return getServerUrl();
}