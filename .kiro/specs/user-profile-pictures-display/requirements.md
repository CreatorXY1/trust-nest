# Requirements Document

## Introduction

This feature enables the display of user profile pictures (avatars) for buyers and sellers in messaging and review contexts within TrustNest. Users already have the ability to upload profile pictures via the ProfilePage component, and the `avatar_url` field exists in the users table. This feature focuses on retrieving and displaying these existing profile pictures in appropriate UI contexts to enhance user recognition and trust.

## Glossary

- **Avatar**: A user's profile picture stored as a URL in the `avatar_url` field
- **Messaging_System**: The real-time chat interface between buyers and sellers (MessagesPage, PortalMessagesPage)
- **Review_Display**: The product review section shown on ProductDetailPage
- **Conversation_List**: The list of active conversations shown in the messaging sidebar
- **Message_Bubble**: Individual message container in the chat interface
- **API_Response**: JSON data returned from backend endpoints

## Requirements

### Requirement 1: Display Buyer Avatar in Messaging Interface

**User Story:** As a seller, I want to see the buyer's profile picture in our conversation, so that I can easily recognize who I'm communicating with.

#### Acceptance Criteria

1. WHEN a seller views the conversation list, THE Messaging_System SHALL display the buyer's avatar next to each conversation
2. WHEN a seller views messages in an active conversation, THE Messaging_System SHALL display the buyer's avatar next to each buyer message bubble
3. IF the buyer has no avatar_url set, THEN THE Messaging_System SHALL display a default placeholder avatar
4. THE API_Response SHALL include the buyer's avatar_url in conversation metadata

### Requirement 2: Display Seller Avatar in Messaging Interface

**User Story:** As a buyer, I want to see the seller's profile picture in our conversation, so that I can easily recognize who I'm communicating with.

#### Acceptance Criteria

1. WHEN a buyer views the conversation list, THE Messaging_System SHALL display the seller's avatar next to each conversation
2. WHEN a buyer views messages in an active conversation, THE Messaging_System SHALL display the seller's avatar next to each seller message bubble
3. IF the seller has no avatar_url set, THEN THE Messaging_System SHALL display a default placeholder avatar
4. THE API_Response SHALL include the seller's avatar_url in conversation metadata

### Requirement 3: Display Buyer Avatar in Product Reviews

**User Story:** As a visitor viewing product reviews, I want to see the reviewer's profile picture, so that I can associate feedback with real users.

#### Acceptance Criteria

1. WHEN a user views the reviews section on a product detail page, THE Review_Display SHALL display the buyer's avatar next to each review
2. IF the buyer has no avatar_url set, THEN THE Review_Display SHALL display a default placeholder avatar
3. THE API_Response SHALL include the buyer's avatar_url in review data
4. THE Review_Display SHALL maintain consistent avatar sizing across all reviews

### Requirement 4: Backend API Support for Avatar Retrieval

**User Story:** As a developer, I want the backend to include avatar URLs in relevant API responses, so that the frontend can display profile pictures without additional requests.

#### Acceptance Criteria

1. WHEN the conversations list endpoint is called, THE Backend_API SHALL include both buyer and seller avatar_url fields in the response
2. WHEN the conversation messages endpoint is called, THE Backend_API SHALL include sender avatar_url in message metadata
3. WHEN the product reviews endpoint is called, THE Backend_API SHALL include the buyer's avatar_url for each review
4. THE Backend_API SHALL return NULL or empty string for avatar_url when no profile picture is set

### Requirement 5: Avatar Display Consistency

**User Story:** As a user, I want profile pictures to appear consistent across the platform, so that the interface feels cohesive and professional.

#### Acceptance Criteria

1. THE Avatar_Component SHALL render avatars as circular images with consistent dimensions
2. THE Avatar_Component SHALL apply consistent border styling across all avatar instances
3. WHEN an avatar image fails to load, THE Avatar_Component SHALL display the default placeholder
4. THE Avatar_Component SHALL support at least two size variants (small for lists, medium for message bubbles)

### Requirement 6: Performance and Caching

**User Story:** As a user, I want profile pictures to load quickly, so that my messaging and browsing experience is smooth.

#### Acceptance Criteria

1. THE Messaging_System SHALL cache avatar URLs to minimize redundant requests
2. WHEN avatar images are loaded, THE Browser SHALL utilize standard HTTP caching headers
3. THE Avatar_Component SHALL use lazy loading for images in scrollable lists
4. THE Messaging_System SHALL not block message rendering while avatar images load

### Requirement 7: Default Avatar Fallback

**User Story:** As a user without a profile picture, I want a recognizable placeholder to appear, so that my presence in conversations and reviews is still visible.

#### Acceptance Criteria

1. THE Avatar_Component SHALL display a default avatar icon when avatar_url is NULL or empty
2. THE Avatar_Component SHALL display a default avatar icon when the image URL returns a 404 error
3. THE Default_Avatar SHALL be visually distinct from loaded profile pictures
4. THE Default_Avatar SHALL use initials or a generic user icon as the placeholder design
