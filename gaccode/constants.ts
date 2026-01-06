/**
 * gaccode.com Relay OAuth constants.
 * These are used for the gaccode relay authentication flow as an alternative to direct Google OAuth.
 */

/**
 * Default gaccode relay server URL.
 * Can be overridden via GACCODE_SERVER_URL environment variable.
 */
export const GACCODE_DEFAULT_SERVER_URL = "https://gaccode.com";

/**
 * gaccode SSO endpoints (appended to server URL).
 */
export const GACCODE_ENDPOINTS = {
  authorize: "/api/sso/authorize",
  verifyToken: "/api/sso/verify-token",
  verifyCode: "/api/sso/verify-code",
} as const;
