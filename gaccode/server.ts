import http from "node:http";

export interface OAuthServerInfo {
	port: number;
	ready: boolean;
	close: () => void;
	waitForToken: (state: string) => Promise<{ token: string } | null>;
}

const gaccodeSuccessResponse = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Opencode gaccode OAuth</title>
    <style>
      :root { color-scheme: light dark; }
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: "Roboto", "Google Sans", arial, sans-serif;
        background: #f1f3f4;
        color: #202124;
      }
      main {
        width: min(448px, calc(100% - 3rem));
        background: #ffffff;
        border-radius: 28px;
        padding: 2.5rem 2.75rem;
        box-shadow: 0 1px 2px rgba(60, 64, 67, 0.3), 0 2px 6px rgba(60, 64, 67, 0.15);
      }
      header {
        display: flex;
        align-items: center;
        gap: 0.75rem;
        margin-bottom: 1.5rem;
      }
      .brand {
        font-size: 1.1rem;
        font-weight: 500;
        letter-spacing: 0.01em;
      }
      h1 {
        margin: 0 0 0.75rem;
        font-size: 1.75rem;
        font-weight: 500;
        letter-spacing: -0.01em;
      }
      p {
        margin: 0 0 1.75rem;
        font-size: 1.05rem;
        line-height: 1.6;
        color: #3c4043;
      }
      .action {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: 0.65rem 1.85rem;
        border-radius: 999px;
        background: #1a73e8;
        color: #ffffff;
        font-weight: 500;
        font-size: 0.95rem;
        letter-spacing: 0.02em;
        text-decoration: none;
        transition: box-shadow 0.2s ease, transform 0.2s ease;
      }
      .action:hover {
        transform: translateY(-1px);
        box-shadow: 0 1px 2px rgba(0, 0, 0, 0.3), 0 1px 3px rgba(60, 64, 67, 0.15);
      }
      @media (prefers-color-scheme: dark) {
        body {
          background: #131314;
          color: #e8eaed;
        }
        main {
          background: #202124;
          box-shadow: 0 1px 2px rgba(0, 0, 0, 0.5), 0 2px 6px rgba(0, 0, 0, 0.4);
        }
        p {
          color: #e8eaed;
        }
        .action {
          background: #8ab4f8;
          color: #202124;
        }
      }
    </style>
  </head>
  <body>
    <main>
      <header>
        <span class="brand">GacCode Relay - Opencode</span>
      </header>
      <h1>You're connected!</h1>
      <p>Your GacCode account is now linked to Opencode. You can close this window and continue in the CLI.</p>
      <a class="action" href="javascript:window.close()">Close window</a>
    </main>
  </body>
</html>`;

export function startLocalOAuthServer(
  state: string,
  port: number = 1455,
): Promise<OAuthServerInfo> {
	const server = http.createServer((req, res) => {
		try {
			const url = new URL(req.url || "", "http://localhost");
			if (url.pathname !== "/oauth/callback") {
				res.statusCode = 404;
				res.end("Not found");
				return;
			}
			if (url.searchParams.get("state") !== state) {
				res.statusCode = 400;
				res.end("State mismatch");
				return;
			}

			// Check for error from OAuth provider
			const error = url.searchParams.get("error");
			if (error) {
				res.statusCode = 400;
				res.end(`OAuth error: ${error}`);
				(server as http.Server & { _lastError?: string })._lastError = error;
				return;
			}

			// gaccode returns token directly in the callback URL
			const token = url.searchParams.get("token");
			if (!token) {
				res.statusCode = 400;
				res.end("Missing token");
				return;
			}

			res.statusCode = 200;
			res.setHeader("Content-Type", "text/html; charset=utf-8");
			res.end(gaccodeSuccessResponse);
			(server as http.Server & { _lastCode?: string })._lastCode = token;
		} catch {
			res.statusCode = 500;
			res.end("Internal error");
		}
	});

	return new Promise((resolve) => {
		server
			.listen(port, "127.0.0.1", () => {
				resolve({
					port,
					ready: true,
					close: () => server.close(),
					waitForToken: async (state: string) => {
						const poll = () => new Promise<void>((r) => setTimeout(r, 100));
						for (let i = 0; i < 600; i++) {
							const lastCode = (server as http.Server & { _lastCode?: string })._lastCode;
							const lastError = (server as http.Server & { _lastError?: string })._lastError;
							if (lastError) return null; // Error occurred
							if (lastCode) return { token: lastCode }; // Token received (called "token" for interface compatibility)
							await poll();
						}
						return null;
					},
				});
			})
			.on("error", (err: NodeJS.ErrnoException) => {
				console.error(
					`[gaccode] Failed to bind http://127.0.0.1:${port} (`,
					err?.code,
					") Falling back to manual paste.",
				);
				resolve({
					port: 1455,
					ready: false,
					close: () => {
						try {
							server.close();
						} catch {}
					},
					waitForToken: async (state: string) => null,
				});
			});
	});
}