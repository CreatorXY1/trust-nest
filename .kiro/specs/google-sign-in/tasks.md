# Implementation Plan: Google Sign-in Integration

## Overview

This implementation plan breaks down the Google OAuth 2.0 authentication integration into discrete, actionable tasks. The implementation follows a 6-phase approach: backend OAuth infrastructure, user account management, frontend integration, security and error handling, testing and validation, and deployment preparation.

## Tasks

- [x] 1. Set up Google OAuth infrastructure and environment
  - Configure Google OAuth 2.0 credentials in Google Cloud Console
  - Add environment variables: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SERVER_URL`
  - Set up OAuth redirect URI in Google Console: `{SERVER_URL}/api/auth/google/callback`
  - Add database schema changes for Google account linking
  - _Requirements: 1.1, 8.1, 8.2_

- [x] 2. Implement backend OAuth endpoints and services
  - [x] 2.1 Create Google OAuth initiation endpoint
    - Implement `GET /api/auth/google` route with portal parameter validation
    - Generate CSRF state tokens and store in Redis with expiration
    - Build Google OAuth authorization URL with proper scopes
    - _Requirements: 1.2, 2.4, 8.2_

  - [x]* 2.2 Write property test for OAuth URL generation
    - **Property 1: Email Validation Consistency**
    - **Validates: Requirements 1.5**

  - [x] 2.3 Create Google OAuth callback endpoint
    - Implement `GET /api/auth/google/callback` route
    - Handle authorization code exchange for access tokens
    - Fetch Google user profile information
    - _Requirements: 1.3, 1.4_

  - [x]* 2.4 Write property test for portal context preservation
    - **Property 2: Portal Context Preservation**
    - **Validates: Requirements 2.4**

- [x] 3. Implement user account management logic
  - [x] 3.1 Create Google user account handling function
    - Implement `handleGoogleUser()` function for account creation and linking
    - Add logic for new user registration with Google profile data
    - Implement existing user account linking by email
    - _Requirements: 3.1, 3.2, 4.1_

  - [x]* 3.2 Write property test for account creation data mapping
    - **Property 3: Account Creation Data Mapping**
    - **Validates: Requirements 3.2**

  - [x] 3.3 Implement role assignment and portal validation
    - Add role assignment logic based on selected portal
    - Implement portal access validation for existing users
    - Add appropriate error handling for role mismatches
    - _Requirements: 3.3, 4.2, 4.3, 5.1_

  - [x]* 3.4 Write property test for role assignment consistency
    - **Property 4: Role Assignment Consistency**
    - **Validates: Requirements 3.3**

  - [x] 3.5 Implement JWT token generation and session management
    - Generate JWT tokens with identical format for Google-authenticated users
    - Implement session management consistent with existing authentication
    - Add Socket.IO initialization support for Google-authenticated users
    - _Requirements: 3.4, 6.1, 6.2, 6.5_

  - [x]* 3.6 Write property test for JWT token generation uniformity
    - **Property 5: JWT Token Generation Uniformity**
    - **Validates: Requirements 3.4, 6.1**

- [x] 4. Checkpoint - Ensure backend OAuth flow works
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. Create frontend Google Sign-in components
  - [x] 5.1 Create GoogleSignInButton component
    - Build reusable Google Sign-in button with proper styling
    - Implement OAuth flow initiation with portal parameter
    - Add loading states and disabled state handling
    - _Requirements: 2.1, 2.2, 2.5_

  - [x] 5.2 Integrate Google button into LoginPage components
    - Add Google Sign-in button to existing login forms
    - Maintain existing email/password form alongside Google option
    - Implement proper visual separation and layout
    - _Requirements: 2.2, 2.3_

  - [x]* 5.3 Write property test for dashboard redirect accuracy
    - **Property 6: Dashboard Redirect Accuracy**
    - **Validates: Requirements 3.5, 5.5**

- [x] 6. Implement frontend OAuth callback handling
  - [x] 6.1 Create OAuth callback route and component
    - Add `/auth/callback` route for handling OAuth returns
    - Implement token extraction and storage in localStorage
    - Add redirect logic to appropriate portal dashboards
    - _Requirements: 3.5, 5.5_

  - [x] 6.2 Extend AuthContext for Google authentication
    - Add Google authentication support to existing AuthContext
    - Implement `handleGoogleCallback` function
    - Ensure consistent session management with existing auth methods
    - _Requirements: 6.1, 6.2, 6.3_

  - [x]* 6.3 Write property test for account linking preservation
    - **Property 7: Account Linking Preservation**
    - **Validates: Requirements 4.1, 10.3**

- [x] 7. Implement comprehensive error handling
  - [x] 7.1 Add backend error handling and logging
    - Implement error categorization for different failure types
    - Add detailed error logging for debugging
    - Create user-friendly error messages for frontend display
    - _Requirements: 7.1, 7.2, 7.4, 7.5_

  - [x] 7.2 Implement frontend error display and handling
    - Add error parameter handling in LoginPage
    - Implement error message display with appropriate styling
    - Add portal suggestion logic for role mismatch errors
    - _Requirements: 7.3, 7.4_

  - [x]* 7.3 Write property test for portal access validation
    - **Property 8: Portal Access Validation**
    - **Validates: Requirements 4.2, 4.3, 5.1, 7.3**

- [x] 8. Implement security measures and validation
  - [x] 8.1 Add CSRF protection with state validation
    - Implement OAuth state parameter generation and validation
    - Add state tampering detection and prevention
    - Implement proper state cleanup and expiration
    - _Requirements: 8.2_

  - [x] 8.2 Implement profile picture handling and validation
    - Add Google profile picture URL validation
    - Implement conditional profile picture update logic
    - Add fallback handling for missing profile pictures
    - _Requirements: 4.5, 9.1, 9.2, 9.3, 9.4_

  - [x]* 8.3 Write property test for profile picture update logic
    - **Property 9: Profile Picture Update Logic**
    - **Validates: Requirements 4.5, 9.1, 9.2, 9.4**

  - [x] 8.4 Add data minimization and privacy compliance
    - Implement minimal data storage (email, name, profile picture only)
    - Ensure no permanent storage of Google access tokens
    - Add proper CORS configuration for OAuth redirects
    - _Requirements: 8.3, 8.4, 8.5_

- [x] 9. Checkpoint - Ensure security measures are working
  - Ensure all tests pass, ask the user if questions arise.

- [x] 10. Implement comprehensive testing suite
  - [x]* 10.1 Write property test for session management consistency
    - **Property 10: Session Management Consistency**
    - **Validates: Requirements 6.2, 6.3**

  - [x]* 10.2 Write property test for logout completeness
    - **Property 11: Logout Completeness**
    - **Validates: Requirements 6.4**

  - [x]* 10.3 Write property test for Socket.IO initialization uniformity
    - **Property 12: Socket.IO Initialization Uniformity**
    - **Validates: Requirements 6.5**

  - [x]* 10.4 Write property test for error message appropriateness
    - **Property 13: Error Message Appropriateness**
    - **Validates: Requirements 7.1, 7.2, 7.4, 7.5**

  - [x]* 10.5 Write property test for CSRF protection effectiveness
    - **Property 14: CSRF Protection Effectiveness**
    - **Validates: Requirements 8.2**

  - [x]* 10.6 Write property test for data minimization compliance
    - **Property 15: Data Minimization Compliance**
    - **Validates: Requirements 8.3, 8.4**

  - [x]* 10.7 Write property test for profile picture URL validation
    - **Property 16: Profile Picture URL Validation**
    - **Validates: Requirements 9.3**

  - [x]* 10.8 Write property test for backward compatibility preservation
    - **Property 17: Backward Compatibility Preservation**
    - **Validates: Requirements 10.1, 10.2, 10.4, 10.5**

  - [x]* 10.9 Write integration tests for complete OAuth flow
    - Test end-to-end authentication flow with mocked Google responses
    - Test database operations and JWT generation
    - Test frontend-backend integration
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_

  - [x]* 10.10 Write unit tests for OAuth service functions
    - Test Google OAuth URL generation with correct parameters
    - Test OAuth state validation and CSRF protection
    - Test user account creation and linking logic
    - Test portal access control validation
    - _Requirements: 8.2, 3.1, 3.2, 4.1, 5.1_

- [x] 11. Final integration and wiring
  - [x] 11.1 Wire all components together
    - Connect frontend components to backend OAuth endpoints
    - Ensure proper error propagation from backend to frontend
    - Verify consistent session management across all authentication methods
    - Test complete user flows for all three portals
    - _Requirements: 2.4, 3.5, 5.5, 6.1, 6.2_

  - [x] 11.2 Add environment configuration and deployment preparation
    - Document required environment variables
    - Add production Google OAuth credential configuration
    - Implement health checks for Google OAuth integration
    - Add monitoring and analytics for authentication method usage
    - _Requirements: 8.1, 8.5_

- [x] 12. Final checkpoint - Complete system validation
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation throughout implementation
- Property tests validate universal correctness properties from the design document
- Unit and integration tests validate specific examples and edge cases
- The implementation maintains backward compatibility with existing authentication
- All Google OAuth communications use HTTPS and proper security measures
- The feature integrates seamlessly with existing JWT-based session management