# Google OAuth 2.0 Setup Instructions

This document provides step-by-step instructions for configuring Google OAuth 2.0 credentials in Google Cloud Console for TrustNest's Google Sign-in integration.

## Prerequisites

- Google account with access to Google Cloud Console
- TrustNest application deployed or running locally

## Step 1: Create a Google Cloud Project

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Click "Select a project" dropdown at the top
3. Click "New Project"
4. Enter project name: `TrustNest OAuth`
5. Click "Create"

## Step 2: Enable Google+ API

1. In the Google Cloud Console, navigate to "APIs & Services" > "Library"
2. Search for "Google+ API"
3. Click on "Google+ API" and click "Enable"
4. Also enable "Google OAuth2 API" if available

## Step 3: Configure OAuth Consent Screen

1. Navigate to "APIs & Services" > "OAuth consent screen"
2. Select "External" user type (unless you have a Google Workspace account)
3. Click "Create"
4. Fill in the required information:
   - **App name**: `TrustNest`
   - **User support email**: Your email address
   - **App logo**: Upload TrustNest logo (optional)
   - **App domain**: Your domain (e.g., `trustnest.com`)
   - **Authorized domains**: Add your domain
   - **Developer contact information**: Your email address
5. Click "Save and Continue"
6. On "Scopes" page, click "Add or Remove Scopes"
7. Add these scopes:
   - `../auth/userinfo.email`
   - `../auth/userinfo.profile`
   - `openid`
8. Click "Save and Continue"
9. Add test users if needed (for development)
10. Click "Save and Continue"

## Step 4: Create OAuth 2.0 Credentials

1. Navigate to "APIs & Services" > "Credentials"
2. Click "Create Credentials" > "OAuth client ID"
3. Select "Web application" as application type
4. Enter name: `TrustNest Web Client`
5. Add Authorized JavaScript origins:
   - For development: `http://localhost:5173`
   - For production: `https://your-domain.com`
6. Add Authorized redirect URIs:
   - For development: `http://localhost:4000/api/auth/google/callback`
   - For production: `https://your-domain.com/api/auth/google/callback`
7. Click "Create"
8. Copy the **Client ID** and **Client Secret**

## Step 5: Update Environment Variables

Update your `.env` file with the credentials from Step 4:

```bash
# Google OAuth Configuration
GOOGLE_CLIENT_ID=119525369742-fkp8k0391udem8h262sos0auni4u8afk.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=YOUR_GOOGLE_CLIENT_SECRET
SERVER_URL=https://trust-nest.onrender.com  # Update for production
```

If you are seeing `redirect_uri_mismatch` errors, you can explicitly set the exact
redirect URI that you registered in Google Cloud Console using the
`GOOGLE_REDIRECT_URI` environment variable. This is useful when your public
frontend and backend URLs differ or if the console requires a specific canonical
URI (including or excluding trailing slash).

Example (explicit):

```bash
# Exact redirect URI registered in Google Console
GOOGLE_REDIRECT_URI=https://trustnest-589r.onrender.com/api/auth/google/callback
```

For production, update `SERVER_URL` to your actual domain:
```bash
SERVER_URL=https://trustnest-589r.onrender.com
```

## Step 6: Verify Configuration

1. Restart your TrustNest server
2. Navigate to any login page (buyer or seller)
3. The "Sign in with Google" button should appear
4. Test the OAuth flow by clicking the button
5. You should be redirected to Google's authorization page

## Security Notes

- **Never commit** your `GOOGLE_CLIENT_SECRET` to version control
- Supply `GOOGLE_CLIENT_SECRET` through the deployment environment or local `.env` file; use a non-secret placeholder in documentation and examples
- Use different OAuth credentials for development and production
- Regularly rotate your client secret for security
- Monitor OAuth usage in Google Cloud Console

## Troubleshooting

### Common Issues

1. **"redirect_uri_mismatch" error**
   - Ensure the redirect URI in Google Console exactly matches your `SERVER_URL/api/auth/google/callback`
   - Check for trailing slashes and protocol (http vs https)

2. **"invalid_client" error**
   - Verify `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are correct
   - Ensure there are no extra spaces or characters

3. **"access_denied" error**
   - Check OAuth consent screen configuration
   - Ensure required scopes are added
   - For development, add test users

4. **CORS errors**
   - Verify JavaScript origins are correctly configured
   - Ensure your frontend domain is authorized

### Testing Checklist

- [ ] Google Cloud project created
- [ ] OAuth consent screen configured
- [ ] OAuth credentials created
- [ ] Environment variables updated
- [ ] Redirect URIs match exactly
- [ ] Server restarted after env changes
- [ ] Google Sign-in button appears on login pages
- [ ] OAuth flow redirects to Google successfully
- [ ] User can complete authorization
- [ ] User is redirected back to TrustNest
- [ ] JWT token is generated and stored
- [ ] User is logged in successfully

## Production Deployment

When deploying to production:

1. Create separate OAuth credentials for production
2. Update authorized domains and redirect URIs
3. Set `SERVER_URL` to your production domain (no trailing slash)
4. Test the complete flow in production environment
5. Monitor OAuth success/failure rates

### Render Deployment

The `render.yaml` blueprint includes `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `SERVER_URL` as `sync: false` variables — set them directly in the Render dashboard under **Environment**.

Required values for production:
```
GOOGLE_CLIENT_ID=<your production client id>
GOOGLE_CLIENT_SECRET=<your production client secret>
SERVER_URL=https://trustnest-589r.onrender.com
CLIENT_ORIGIN=https://<your-frontend-domain>
```

> Note: `SERVER_URL` must not have a trailing slash. The server strips it automatically, but it's best practice to omit it.

## Monitoring and Health Checks

### Health Endpoint

The `/api/health` endpoint reports Google OAuth configuration status:

```json
{
  "status": "ok",
  "db": true,
  "timestamp": "2026-04-12T00:00:00.000Z",
  "googleOAuth": {
    "configured": true,
    "status": "ready"
  }
}
```

If `googleOAuth.configured` is `false`, the "Sign in with Google" button will still render but the backend will return a `503` error when clicked. Check that `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set.

### Server Logs

OAuth events are logged with the `[GoogleAuth]` prefix:
- `[GoogleAuth] OAuth initiated successfully for <portal> portal` — successful initiation
- `[GoogleAuth] Successfully created/linked <role> account` — successful authentication
- `[GoogleOAuth]` — structured error logs with type, category, and context

### Tracking Authentication Usage

Monitor these log patterns to track Google Sign-in adoption:
- Search for `[GoogleAuth] Successfully created` to count new Google registrations
- Search for `[GoogleAuth] Successfully linked` to count account linkings
- Search for `[GoogleOAuth]` with `"category":"user_action"` for cancelled sign-ins
- Search for `[GoogleOAuth]` with `"category":"authorization"` for portal mismatch errors

## Support

If you encounter issues:
1. Check Google Cloud Console error logs
2. Review TrustNest server logs for OAuth-related errors
3. Verify all configuration steps were completed
4. Test with a different Google account
