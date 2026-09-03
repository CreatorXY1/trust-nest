# Deployment Prerequisites

## Before Triggering a Render Deploy

The following environment variables **must be set in the Render dashboard** (Environment tab)
before deploying. They are marked `sync: false` in `render.yaml` — they are never committed
to the repository.

| Variable | Required Value |
|---|---|
| `RESEND_API_KEY` | *(your Resend production API key — see below)* |
| `PASSWORD_RESET_EMAIL_FROM` | `noreply@contact.trustnest.me` |
| `PASSWORD_RESET_EMAIL_FROM_NAME` | `TrustNest Support` |

### How to get `RESEND_API_KEY`

1. Log in to [resend.com](https://resend.com)
2. Go to **API Keys** → **Create API Key**
3. Copy the key and paste it into the Render dashboard Environment tab
4. ⚠️ **Never commit this key to the repository or log it anywhere**

### Why this matters

`render.yaml` now sets `ALPHA_EMAIL_MODE=live` and `PASSWORD_RESET_EMAIL_PROVIDER=resend`.
Without the three variables above configured in the dashboard, the Resend API call will fail
at runtime and OTP emails will not be delivered — even after this deploy.

### Checklist

- [ ] `RESEND_API_KEY` set in Render dashboard
- [ ] `PASSWORD_RESET_EMAIL_FROM` set to `noreply@contact.trustnest.me`
- [ ] `PASSWORD_RESET_EMAIL_FROM_NAME` set to `TrustNest Support`
- [ ] All three confirmed → trigger Render deploy
