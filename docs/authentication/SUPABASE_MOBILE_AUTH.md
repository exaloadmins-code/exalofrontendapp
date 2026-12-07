# Supabase mobile authentication

AUTH-007 uses the hosted Supabase project already verified in AUTH-002C. This phase does not change hosted settings. Email delivery and an installed-device callback still have to be checked during integration testing.

## App configuration

Set these in a local `.env` that is not committed:

| Variable | Value |
| --- | --- |
| `EXPO_PUBLIC_SUPABASE_URL` | `https://ttixsjcsabtqiptghzxj.supabase.co` |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | The project's publishable key only |
| `EXPO_PUBLIC_API_URL` | The FastAPI origin, with no trailing slash |

Do not put a secret key, service-role key, database password, or JWT signing secret in the app.

Metro inlines `EXPO_PUBLIC_*` only from static `process.env.EXPO_PUBLIC_...` reads. Restart Expo after changing `.env`.

## Client

There is one Supabase client (`src/auth/supabase.ts`).

- Flow: PKCE (`flowType: 'pkce'`).
- URL session detection is off. The app exchanges the callback itself.
- `crypto.subtle.digest` SHA-256 is installed from `expo-crypto` so the code challenge stays S256.
- Native sessions are stored only in Expo SecureStore, split into chunks under the platform size limit. A failed write is not copied to AsyncStorage.
- Web sessions use `localStorage`. That path is not used for native refresh tokens.
- Auto-refresh starts in the foreground and stops in the background. Manual refresh is single-flight.
- Passwords are not stored. Tokens are not written to logs or kept in navigation parameters.

## Redirect URL

The app scheme is `exalo`. The callback path is `/auth/callback`.

`Linking.createURL('/auth/callback')` produces:

`exalo://auth/callback`

Supabase appends `code` and `sb_flow_id` for PKCE. The app passes `sb_flow_id` into `exchangeCodeForSession` and then replaces the route so the code is not left in navigation state. Access tokens and refresh tokens in a URL are rejected.

Password recovery uses the same redirect. The PKCE verifier remembers that the flow was a recovery, and the app opens the new-password screen.

A `token_hash` and `type` query (signup, recovery, email change, and the other Supabase email OTP types) is accepted through `verifyOtp`. That form also avoids putting tokens in the URL.

## Supabase dashboard settings required before device testing

Do not change these during AUTH-007. Add them before integration testing:

1. Authentication → URL configuration → Redirect URLs:
   - `exalo://auth/callback`
2. Keep email confirmation required. An unconfirmed account must not receive a session that can open learning screens. AUTH-002C already recorded that behaviour.
3. Keep the mobile flow on PKCE. Do not switch the client to the implicit flow.
4. For Expo web only, also allow the exact local callback, for example `http://localhost:8081/auth/callback`. A LAN Expo Go URL changes and is not a stable allow-list entry. Device testing should use a build whose scheme is `exalo`.

Site URL can stay as it is. No SMTP, CAPTCHA, or attack-protection change is part of this phase.

## Child profiles (AUTH-008)

After the parent is ready, the app loads `GET /me/children`.

- No active child opens the existing name, year, target-school, and avatar onboarding. `POST /me/children` runs only when that form is finished.
- One active child is selected automatically. Several active children restore the last valid choice for this parent, or open the child chooser.
- The stored choice is keyed by the parent auth user id. Logout and a parent change clear it, along with the in-memory learning handoff.
- Learning starts and analytics send `child_profile_id` for the selected child. Session answer, flag, continue, complete, submit, and result calls keep using the session id.
- Archived children stay on the chooser for past analytics and cannot start Train, Focus, or Test.
- Ordinary learning does not call the administrator question-blueprint routes.

## AUTH-009 local acceptance

On 7 December 2026 the operator completed local functional acceptance against the local API. The tested journey was real Supabase login, parent bootstrap, child onboarding, Train, Practice, Focus, and Test, results, question review, multiple children, child switching, independent learning history, profile editing, archiving, session persistence, logout, and re-login. No functional authentication defect was reported.

## EAS preview APK

`eas.json` defines one preview profile: internal distribution and an Android APK. `app.json` associates Expo project `99cd5234-3823-434b-9f88-171b90f51f2b`, Android package `com.exalo.app`, and scheme `exalo`. The callback remains `exalo://auth/callback`.

The preview profile does not set `EXPO_PUBLIC_API_URL`. A cloud build does not receive the gitignored `.env`, so the local `http://127.0.0.1:8000` value is not part of that build. `app.config.js` stops an EAS build when `EXPO_PUBLIC_API_URL` is missing, not https, or a local or LAN host, and when the publishable key is missing or is a secret key.

Before the APK build, set these in the EAS preview environment:

| Variable | Value |
| --- | --- |
| `EXPO_PUBLIC_API_URL` | The deployed Render origin, `https`, with no trailing slash |
| `EXPO_PUBLIC_SUPABASE_URL` | `https://ttixsjcsabtqiptghzxj.supabase.co` |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | The project publishable key, stored as an EAS environment variable |

Do not put the publishable key in Git. Do not start the build until the Render origin exists.

## What remains before an installed-device test

- Supabase redirect allow-list entry `exalo://auth/callback`.
- Custom SMTP before external parent registrations.
- Email confirmation and password recovery on an installed build.
- The hosted API URL in the EAS preview environment.
