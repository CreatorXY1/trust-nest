# Design Document: Google Sign-in Integration

## Overview

This design document specifies the technical implementation of Google OAuth 2.0 authentication across TrustNest's three login portals (buyer, seller, reseller). The solution integrates Google Sign-in as an alternative authentication method while preserving the existing JWT-based authentication system, portal-specific access controls, and user experience patterns.

### Key Design Principles

- **Seamless Integration**: Google authentication follows the same user flows as existing email/password authentication
- **Portal Isolation**: Users can only access portals appropriate for their role, regardless of authentication method
- **Backward Compatibility**: Existing authentication mechanisms remain unchanged
- **Security First**: OAuth 2.0 best practices with CSRF protection and secure token handling
- **Minimal Data Storage**: Only essential Google profile information is persisted

### Architecture Goals

1. Extend existing authentication without disrupting current functionality
2. Maintain consistent JWT token format and session management
3. Preserve portal-specific routing and access control logic
4. Support both new user registration and existing account linking via Google
5. Provide clear error handling and user feedback for authentication failures

## Architecture

### High-Level Flow

```mermaid
sequenceDiagram
    participant U as User
    participant LP as Login Portal
    participant BE as Backend
    participant G as Google OAuth
    participant DB as Database

    U->>LP: Click "Sign in with Google"
    LP->>BE: GET /api/auth/google?portal=buyer
    BE->>G: Redirect to Google OAuth
    G->>U: Google login/consent
    U->>G: Authorize TrustNest
    G->>BE: Callback with auth code
    BE->>G: Exchange code for tokens
    G->>BE: Return user profile
    BE->>DB: Create/link user account
    BE->>LP: Redirect with JWT token
    LP->>U: Portal dashboard
```

### Component Architecture

The Google authentication system extends the existing architecture with minimal changes:

**Frontend Components:**
- `GoogleSignInButton`: Reusable OAuth initiation component
- Enhanced `LoginPage`: Integrates Google button with existing form
- `AuthContext`: Extended to handle Google authentication responses

**Backend Components:**
- Google OAuth routes: `/api/auth/google` and `/api/auth/google/callback`
- OAuth service module: Handles Google API interactions
- Enhanced user service: Manages account creation and linking
- Security middleware: CSRF protection and state validation

**Database Extensions:**
- `google_id` column in users table for account linking
- OAuth state tracking for security

## Components and Interfaces

### Frontend Components

#### GoogleSignInButton Component

```jsx
// src/components/auth/GoogleSignInButton.jsx
function GoogleSignInButton({ portal, disabled, className }) {
  const handleGoogleSignIn = () => {
    window.location.href = `/api/auth/google?portal=${portal}&state=${generateState()}`;
  };

  return (
    <button
      onClick={handleGoogleSignIn}
      disabled={disabled}
      className={`google-signin-btn ${className}`}
    >
      <GoogleIcon />
      Sign in with Google
    </button>
  );
}
```

#### Enhanced LoginPage Integration

The existing `LoginPage` component will be enhanced to include the Google Sign-in option:

```jsx
// Addition to src/pages/auth/LoginPage.jsx
import GoogleSignInButton from '../../components/auth/GoogleSignInButton';

// Inside the form, after password field:
<div className="divider">
  <span>or</span>
</div>
<GoogleSignInButton 
  portal={selectedPortal} 
  disabled={submitting}
  className="w-full"
/>
```

#### AuthContext Extensions

```jsx
// Extensions to src/context/AuthContext.jsx
const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  // ... existing state ...

  // Handle Google OAuth callback
  const handleGoogleCallback = useCallback(async (token, user) => {
    localStorage.setItem('tn_token', token);
    setUser(user);
    initSocket(token);
    return user;
  }, []);

  // ... rest of existing implementation ...
}
```

### Backend API Endpoints

#### Google OAuth Initiation

```javascript
// GET /api/auth/google
app.get('/api/auth/google', (req, res) => {
  const { portal } = req.query;
  
  // Validate portal parameter
  if (!['buyer', 'seller', 'reseller'].includes(portal)) {
    return res.status(400).json({ message: 'Invalid portal specified' });
  }

  // Generate CSRF state token
  const state = crypto.randomBytes(32).toString('hex');
  const stateData = { portal, timestamp: Date.now() };
  
  // Store state in Redis with 10-minute expiration
  await redis.setex(`oauth_state:${state}`, 600, JSON.stringify(stateData));

  // Build Google OAuth URL
  const googleAuthUrl = buildGoogleAuthUrl(state);
  
  res.redirect(googleAuthUrl);
});
```

#### Google OAuth Callback

```javascript
// GET /api/auth/google/callback
app.get('/api/auth/google/callback', async (req, res) => {
  const { code, state, error } = req.query;

  try {
    // Validate state parameter
    const stateData = await validateOAuthState(state);
    
    // Exchange authorization code for tokens
    const { access_token } = await exchangeCodeForTokens(code);
    
    // Fetch user profile from Google
    const googleProfile = await fetchGoogleProfile(access_token);
    
    // Create or link user account
    const { user, token, isNewUser } = await handleGoogleUser(googleProfile, stateData.portal);
    
    // Redirect to frontend with token
    const redirectUrl = `${CLIENT_ORIGIN}/auth/callback?token=${token}&portal=${stateData.portal}`;
    res.redirect(redirectUrl);
    
  } catch (error) {
    // Redirect to login with error
    const errorUrl = `${CLIENT_ORIGIN}/login?portal=${stateData?.portal || 'buyer'}&error=${encodeURIComponent(error.message)}`;
    res.redirect(errorUrl);
  }
});
```

### Google OAuth Service Module

```javascript
// OAuth service functions (within server.cjs)

function buildGoogleAuthUrl(state) {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: `${process.env.SERVER_URL}/api/auth/google/callback`,
    response_type: 'code',
    scope: 'openid email profile',
    state: state,
    access_type: 'online',
    prompt: 'select_account'
  });
  
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

async function exchangeCodeForTokens(code) {
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      code: code,
      grant_type: 'authorization_code',
      redirect_uri: `${process.env.SERVER_URL}/api/auth/google/callback`
    })
  });
  
  if (!response.ok) {
    throw new Error('Failed to exchange authorization code');
  }
  
  return await response.json();
}

async function fetchGoogleProfile(accessToken) {
  const response = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  
  if (!response.ok) {
    throw new Error('Failed to fetch Google profile');
  }
  
  return await response.json();
}
```

### User Account Management

```javascript
// Enhanced user management functions

async function handleGoogleUser(googleProfile, portal) {
  const { id: googleId, email, name, picture } = googleProfile;
  
  // Check if user exists by email
  let user = await db.query('SELECT * FROM users WHERE email = $1', [email]);
  
  if (user.rows.length > 0) {
    // Existing user - link Google account
    user = user.rows[0];
    
    // Verify portal access
    if (!isPortalMatchUser(portal, user)) {
      throw new Error(`This account belongs to a different portal. Please use the ${getCorrectPortal(user)} portal.`);
    }
    
    // Link Google ID if not already linked
    if (!user.google_id) {
      await db.query('UPDATE users SET google_id = $1, avatar_url = COALESCE(avatar_url, $2) WHERE id = $3', 
        [googleId, picture, user.id]);
      user.google_id = googleId;
      if (!user.avatar_url) user.avatar_url = picture;
    }
    
    const token = jwt.sign({ userId: user.id }, JWT_SECRET, { expiresIn: '7d' });
    return { user, token, isNewUser: false };
    
  } else {
    // New user - create account
    const role = getPortalRole(portal);
    const sellerType = portal === 'reseller' ? 'reseller' : (portal === 'seller' ? 'business' : null);
    
    const result = await db.query(`
      INSERT INTO users (name, email, password_hash, role, seller_type, google_id, avatar_url, is_verified)
      VALUES ($1, $2, $3, $4, $5, $6, $7, true)
      RETURNING *
    `, [name, email, 'google_oauth', role, sellerType, googleId, picture]);
    
    user = result.rows[0];
    const token = jwt.sign({ userId: user.id }, JWT_SECRET, { expiresIn: '7d' });
    return { user, token, isNewUser: true };
  }
}

function getPortalRole(portal) {
  switch (portal) {
    case 'buyer': return 'buyer';
    case 'seller': return 'seller';
    case 'reseller': return 'seller';
    default: return 'buyer';
  }
}

function getCorrectPortal(user) {
  if (user.role === 'buyer') return 'buyer';
  if (user.role === 'seller' && user.seller_type === 'reseller') return 'reseller';
  if (user.role === 'seller') return 'seller';
  return 'buyer';
}
```

## Data Models

### Database Schema Changes

The existing `users` table will be extended with a single column to support Google account linking:

```sql
-- Add Google ID column for account linking
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_id TEXT UNIQUE;

-- Create index for Google ID lookups
CREATE INDEX IF NOT EXISTS idx_users_google_id ON users (google_id);

-- Add constraint to ensure Google ID uniqueness when not null
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_id_unique 
ON users (google_id) WHERE google_id IS NOT NULL;
```

### User Model Extensions

The user object returned by the API will include the Google linking status:

```javascript
// Enhanced user object structure
{
  id: "uuid",
  name: "string",
  email: "string", 
  role: "buyer|seller|admin",
  seller_type: "business|reseller|null",
  avatar_url: "string|null",
  google_id: "string|null",  // New field
  is_verified: boolean,
  // ... other existing fields
}
```

### OAuth State Management

Temporary state data stored in Redis for CSRF protection:

```javascript
// OAuth state structure (stored in Redis)
{
  portal: "buyer|seller|reseller",
  timestamp: number,
  // Expires after 10 minutes
}
```

## Error Handling

### Error Categories and Responses

#### 1. OAuth Authorization Errors

```javascript
// Google OAuth authorization failures
{
  type: 'OAUTH_ERROR',
  message: 'Google authorization was cancelled or failed',
  code: 'GOOGLE_AUTH_CANCELLED'
}
```

#### 2. Portal Access Errors

```javascript
// Role/portal mismatch errors
{
  type: 'PORTAL_ACCESS_ERROR', 
  message: 'This account belongs to the seller portal. Please sign in there instead.',
  code: 'WRONG_PORTAL',
  suggestedPortal: 'seller'
}
```

#### 3. Account Conflict Errors

```javascript
// Email already exists with different Google account
{
  type: 'ACCOUNT_CONFLICT',
  message: 'An account with this email already exists but is linked to a different Google account',
  code: 'EMAIL_CONFLICT'
}
```

#### 4. Network and API Errors

```javascript
// Google API communication failures
{
  type: 'NETWORK_ERROR',
  message: 'Unable to connect to Google services. Please try again.',
  code: 'GOOGLE_API_ERROR'
}
```

### Frontend Error Handling

The `LoginPage` component will handle OAuth callback errors:

```jsx
// Error handling in LoginPage
useEffect(() => {
  const urlParams = new URLSearchParams(window.location.search);
  const error = urlParams.get('error');
  
  if (error) {
    setError(decodeURIComponent(error));
    // Clean up URL
    navigate(window.location.pathname, { replace: true });
  }
}, [navigate]);
```

### Backend Error Logging

```javascript
// Enhanced error logging for OAuth flows
function logOAuthError(error, context) {
  console.error('[OAuth Error]', {
    message: error.message,
    stack: error.stack,
    context: context,
    timestamp: new Date().toISOString()
  });
}
```

## Testing Strategy

### Unit Testing Approach

**Frontend Unit Tests:**
- `GoogleSignInButton` component rendering and click handling
- `AuthContext` Google authentication state management
- `LoginPage` Google OAuth integration and error display
- Portal validation logic and redirect handling

**Backend Unit Tests:**
- Google OAuth URL generation with correct parameters
- OAuth state validation and CSRF protection
- User account creation and linking logic
- Portal access control validation
- Error handling for various failure scenarios

**Integration Tests:**
- End-to-end OAuth flow simulation with mocked Google responses
- Database operations for user creation and Google ID linking
- JWT token generation and validation for Google-authenticated users
- Portal-specific routing after successful authentication

### Test Configuration

**Property-Based Testing:**
This feature involves external OAuth integration and UI interactions that are not suitable for property-based testing. The testing strategy focuses on:
- **Unit tests** for pure functions (URL building, validation logic)
- **Integration tests** with mocked Google OAuth responses
- **End-to-end tests** for complete authentication flows

**Mock Strategy:**
- Mock Google OAuth endpoints for consistent testing
- Use test Google Client ID/Secret for development
- Mock Redis operations for state management testing
- Simulate various Google profile responses (with/without profile pictures)

### Test Cases

**Authentication Flow Tests:**
- New user registration via Google OAuth
- Existing user account linking
- Portal access validation (buyer/seller/reseller)
- Error handling for invalid portal selection
- CSRF state validation

**Security Tests:**
- State parameter tampering attempts
- Expired state token handling
- Invalid authorization code processing
- Cross-portal access attempts

**Edge Case Tests:**
- Google profile without email address
- Google profile with existing email but different Google ID
- Network timeouts during OAuth exchange
- Malformed Google API responses

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Email Validation Consistency

*For any* Google user profile email address, the validation logic should correctly identify valid formats and reject invalid formats according to RFC 5322 standards and domain restrictions.

**Validates: Requirements 1.5**

### Property 2: Portal Context Preservation

*For any* selected portal context (buyer, seller, reseller), the authentication system should preserve this context throughout the entire OAuth flow from initiation to completion.

**Validates: Requirements 2.4**

### Property 3: Account Creation Data Mapping

*For any* valid Google user profile, when creating a new account, the system should correctly map all provided profile information (name, email, profile picture) to the corresponding user account fields.

**Validates: Requirements 3.2**

### Property 4: Role Assignment Consistency

*For any* selected login portal, the system should assign the correct user role (buyer for buyer portal, seller for seller/reseller portals) with appropriate seller_type designation.

**Validates: Requirements 3.3**

### Property 5: JWT Token Generation Uniformity

*For any* user account (new or existing), the system should generate JWT tokens with identical format, structure, and claims regardless of authentication method (Google OAuth vs email/password).

**Validates: Requirements 3.4, 6.1**

### Property 6: Dashboard Redirect Accuracy

*For any* successfully authenticated user, the system should redirect to the correct portal dashboard based on their role and portal context.

**Validates: Requirements 3.5, 5.5**

### Property 7: Account Linking Preservation

*For any* existing user account and matching Google profile email, the account linking process should preserve all existing user data while adding Google authentication capability.

**Validates: Requirements 4.1, 10.3**

### Property 8: Portal Access Validation

*For any* user role and portal selection combination, the system should correctly validate access permissions and reject invalid role/portal combinations with appropriate error messages.

**Validates: Requirements 4.2, 4.3, 5.1, 7.3**

### Property 9: Profile Picture Update Logic

*For any* combination of existing user profile picture status and Google profile picture availability, the system should apply the correct update logic (set if new user, update if existing user has no picture, preserve if existing user has picture).

**Validates: Requirements 4.5, 9.1, 9.2, 9.4**

### Property 10: Session Management Consistency

*For any* authentication method (Google OAuth or email/password), the system should maintain identical session duration, token storage location, and refresh behavior.

**Validates: Requirements 6.2, 6.3**

### Property 11: Logout Completeness

*For any* Google-authenticated user session, the logout process should completely clear both local session data and any OAuth-related state.

**Validates: Requirements 6.4**

### Property 12: Socket.IO Initialization Uniformity

*For any* valid JWT token regardless of authentication method, Socket.IO connection initialization should work identically for real-time features.

**Validates: Requirements 6.5**

### Property 13: Error Message Appropriateness

*For any* authentication error scenario (OAuth failures, network issues, role mismatches, account conflicts), the system should display user-friendly error messages while logging detailed information for debugging.

**Validates: Requirements 7.1, 7.2, 7.4, 7.5**

### Property 14: CSRF Protection Effectiveness

*For any* OAuth state parameter (valid, invalid, tampered, or expired), the system should correctly validate state to prevent CSRF attacks.

**Validates: Requirements 8.2**

### Property 15: Data Minimization Compliance

*For any* Google user profile response, the system should store only the specified minimal information (email, name, profile picture URL) and not persist access tokens or other sensitive data.

**Validates: Requirements 8.3, 8.4**

### Property 16: Profile Picture URL Validation

*For any* profile picture URL from Google, the system should validate that it originates from authorized Google CDN domains before storing or using it.

**Validates: Requirements 9.3**

### Property 17: Backward Compatibility Preservation

*For any* existing authentication flow or API endpoint, the functionality should remain unchanged after Google OAuth integration, supporting users with email/password authentication seamlessly.

**Validates: Requirements 10.1, 10.2, 10.4, 10.5**

## Implementation Plan

### Phase 1: Backend OAuth Infrastructure (Week 1)

**Environment Setup:**
- Configure Google OAuth 2.0 credentials in Google Cloud Console
- Add environment variables: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SERVER_URL`
- Set up OAuth redirect URI in Google Console: `{SERVER_URL}/api/auth/google/callback`

**Database Schema:**
```sql
-- Add Google ID column for account linking
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_id TEXT UNIQUE;
CREATE INDEX IF NOT EXISTS idx_users_google_id ON users (google_id);
```

**Core OAuth Routes:**
- Implement `/api/auth/google` initiation endpoint
- Implement `/api/auth/google/callback` handler
- Add OAuth service functions (URL building, token exchange, profile fetching)
- Implement CSRF state management with Redis

### Phase 2: User Account Management (Week 1-2)

**Account Creation Logic:**
- Implement `handleGoogleUser()` function for new user creation
- Add role assignment based on portal selection
- Implement profile picture URL validation and storage

**Account Linking Logic:**
- Implement existing user detection by email
- Add Google ID linking for existing accounts
- Implement portal access validation
- Add conditional profile picture updates

### Phase 3: Frontend Integration (Week 2)

**Component Development:**
- Create `GoogleSignInButton` component with Google branding
- Integrate Google button into existing `LoginPage` components
- Implement OAuth callback handling in frontend routing
- Add error display for OAuth failures

**AuthContext Extensions:**
- Add Google authentication support to `AuthContext`
- Implement callback token handling
- Ensure consistent session management

### Phase 4: Security and Error Handling (Week 2-3)

**Security Implementation:**
- Implement CSRF state validation
- Add HTTPS enforcement for OAuth flows
- Implement proper CORS configuration
- Add rate limiting for OAuth endpoints

**Error Handling:**
- Implement comprehensive error categorization
- Add user-friendly error messages
- Implement detailed error logging
- Add portal suggestion logic for role mismatches

### Phase 5: Testing and Validation (Week 3)

**Unit Testing:**
- Test OAuth URL generation and validation
- Test user account creation and linking logic
- Test portal access control validation
- Test error handling scenarios

**Integration Testing:**
- Test complete OAuth flow with mocked Google responses
- Test database operations and JWT generation
- Test frontend-backend integration
- Test security measures (CSRF, state validation)

**Property-Based Testing:**
- Implement property tests for validation logic
- Test account creation with various Google profiles
- Test portal access control with different role combinations
- Test error handling with various failure scenarios

### Phase 6: Deployment and Monitoring (Week 3-4)

**Production Setup:**
- Configure production Google OAuth credentials
- Set up monitoring for OAuth success/failure rates
- Implement analytics for authentication method usage
- Add health checks for Google OAuth integration

**Documentation:**
- Update API documentation with new OAuth endpoints
- Create user guides for Google Sign-in feature
- Document troubleshooting procedures
- Update deployment guides with new environment variables

### Environment Variables Required

```bash
# Google OAuth Configuration
GOOGLE_CLIENT_ID=your_google_client_id
GOOGLE_CLIENT_SECRET=your_google_client_secret
SERVER_URL=https://your-domain.com  # Used for OAuth redirect URI

# Existing variables (ensure these are set)
JWT_SECRET=your_jwt_secret
CLIENT_ORIGIN=https://your-frontend-domain.com
REDIS_URL=your_redis_connection_string
```

### Security Considerations

**OAuth Security:**
- Use `state` parameter for CSRF protection with cryptographically secure random values
- Validate `state` parameter on callback to prevent CSRF attacks
- Use HTTPS for all OAuth communications
- Implement proper session timeout and cleanup

**Data Protection:**
- Store minimal Google user information (email, name, profile picture URL only)
- Do not persist Google access tokens or refresh tokens
- Validate profile picture URLs to ensure they're from Google CDN
- Implement proper error logging without exposing sensitive information

**Access Control:**
- Maintain strict portal access validation
- Prevent cross-portal authentication attempts
- Preserve existing role-based access controls
- Implement rate limiting on OAuth endpoints

This implementation provides a secure, user-friendly Google Sign-in integration that maintains TrustNest's existing authentication patterns while adding the convenience of OAuth authentication across all three portals.