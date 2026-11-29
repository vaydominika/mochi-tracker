# Google sign-in

Approved on 2026-11-29 (DEC-39, AUTH-10). **Continue with Google** replaces the generic browser sign-in disclosure in Electron and is also available on web sign-in/registration. Email/password registration and sign-in remain available.

## Local configuration

Use a Google OAuth **Web application** client. Its secret belongs only on the Next.js server, including when the user signs in from Electron. No secret is bundled into Electron or exposed through `NEXT_PUBLIC_` variables.

Add these values to the ignored root `.env` (never paste or commit a real secret):

```dotenv
GOOGLE_CLIENT_ID=your-web-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-client-secret
```

The authorised redirect URI in Google Cloud must be exactly:

```text
<BETTER_AUTH_URL>/api/auth/callback/google
```

With the default local origin this is `http://127.0.0.1:3000/api/auth/callback/google`. If using `http://localhost:3000` as the canonical `BETTER_AUTH_URL` instead, register `http://localhost:3000/api/auth/callback/google`. The browser flow first moves to the canonical origin so its OAuth state cookie is available on return. Production uses the HTTPS origin and its corresponding callback. Keep the web OAuth client configured for that same origin; do not register the Electron custom scheme as Google's callback.

For a client in Google's testing mode, add the intended Google accounts as test users where required by the consent configuration. Configure the app audience/branding and basic OpenID email/profile access in Google Cloud. This feature does not request calendar scopes or offline access.

Restart `npm run dev` after adding/changing credentials. Both values must be present; otherwise the button reports temporary unavailability and email/password remains usable. The public provider-discovery endpoint returns only availability and the canonical web origin, never credentials.

## Flow and identity rules

1. On web, the button starts Better Auth's Google redirect flow. In Electron, the main process starts a PKCE/state-bound browser handoff to the same website, which then opens Google.
2. Google returns to the server's `/api/auth/callback/google`. Better Auth validates the OAuth state, provider code and Google identity before establishing a session. Google-verified emails satisfy Mochi's verified-account requirement; an unverified email does not gain private access.
3. Web users reach Mochi. Desktop users return through `com.mochitracker.app://auth/callback`; if protocol return fails, the browser offers its one-time code and Electron shows a troubleshooting disclosure after starting Google sign-in.
4. Session tokens stay in Electron's main process and OS-encrypted session storage. The renderer receives only sanitized account status/profile data. Provider tokens are encrypted by Better Auth in the existing server Account table.

Automatic linking/merging is disabled. If an address already belongs to an email/password account without a Google identity, Google sign-in is refused and the user is directed to password sign-in. Explicit account linking is not part of this change. No existing account is reassigned by a matching email alone.

Only Google redirect-based sign-in is exposed: other providers, arbitrary scopes, client-supplied ID-token login and arbitrary return targets are rejected. Return targets are built server-side from the canonical origin and validated desktop PKCE parameters. Missing/malformed state and cancelled consent cannot create a session. Google/OAuth failures show neutral recovery copy; provider error descriptions are not reflected into the UI.

The standard Google callback carries its short-lived code in a query string. Next.js development request logging excludes this route. Before hosting, configure the reverse proxy/access/error logs to omit or redact OAuth callback query strings as well.

## Verification limits

Automated integration tests use disposable Google client values in the separate local test server. They inspect/intercept authorization redirects, test callback denial/cancellation and preserve email/password regression coverage. The Electron check captures the browser launch and exercises the existing PKCE exchange using a verified fixture session; it does not impersonate a real Google identity or exercise real Google consent.

Local results on 2026-11-29: `npm run check` passed (10 security/contract tests), production web/Electron builds passed, all 40 browser integration tests passed, and the Electron account/Google-launch/PKCE smoke passed. No real credentials or provider consent were used in those tests.

Real Google account consent, provider-code exchange, existing Google-account return, packaged OS protocol registration and macOS remain manual validation items. Add the real credentials locally and complete a sign-in to verify the Google Cloud client configuration. Test fixtures never use real OAuth credentials.

Startup follow-up: the user reported successful Google login followed by the desktop “Mochi couldn’t open” dialog. The SDK could quit a secondary protocol-callback process while Mochi still scheduled its window startup. Mochi now acquires the instance lock first and initializes SDK/protocol/window handlers only in the primary process. Secondary launches exit cleanly and leave authentication in the existing instance. Real Google success is user-reported; this is not an automated real-provider test.

The Windows regression passed: a separate process with the same isolated app profile notified the primary, exited with code zero, and created no additional app window. Account handoff, encrypted restart and logout checks also passed afterwards. Restart Mochi to load the startup fix before retrying Google sign-in.

References: [Better Auth Google setup](https://better-auth.com/docs/authentication/google), [Electron integration](https://better-auth.com/docs/integrations/electron), [Google web-server OAuth](https://developers.google.com/identity/protocols/oauth2/web-server), [Google button guidance](https://developers.google.com/identity/branding-guidelines).
