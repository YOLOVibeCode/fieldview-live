# Owner magic-link sign-in

Email a one-time link so an owner can sign in without typing a password. Password login stays.

## Flow

1. On `/owners/login`, the owner types their email and taps **Email me a sign-in link**.
2. `POST /api/auth/magic-link/request` always answers the same way. If the email has an active owner login on an active account, FieldView stores a SHA-256 hash of a 15-minute token and emails `${APP_URL}/owners/magic-link#token=…`.
3. The page reads the token from the URL fragment (so it never hits server logs or Referer), POSTs it to `POST /api/auth/magic-link/consume`, stores `owner_token` in `localStorage`, and goes to `/owners/dashboard`.

## Limits

- 3 links per email per hour (the service does not say so to the caller).
- 5 request calls per IP per 15 minutes; 20 consume calls per IP per 15 minutes.
- Single use. Two clicks cannot both sign in.

Admin accounts cannot use this. They are excluded, as with password reset.

## Turning it off

Remove the button on `/owners/login` and stop mounting `createMagicLinkRouter()` in `apps/api/src/server.ts`. Existing tokens expire in 15 minutes.
