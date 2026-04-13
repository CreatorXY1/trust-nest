# Requirements Document

## Introduction

The Trading Market Page is a peer-to-peer (P2P) marketplace section within the TrustNest buyer-facing website that allows any authenticated TrustNest user to buy or sell used home essential items without requiring a business registration or government-issued business ID. Any authenticated user who enters the Trading Market Page is referred to as a **Trader**. A Trader acts as a **Trader_Seller** when they create a listing, and as a **Trader_Buyer** when they browse listings and initiate a purchase or trade. These are contextual roles within a single transaction — the same person can be a Trader_Seller on one post and a Trader_Buyer on another simultaneously. Traders post listings with photos or videos, interact via comments and direct chat, and complete transactions through TrustNest's existing escrow system. Two auto-generated contract types (Contract A — no inspection, Contract B — with inspection option) are produced as PDF documents and delivered to both parties upon mutual agreement. The feature is accessible from the buyer portal and integrates with the existing Socket.IO messaging, Stripe escrow, and AWS S3 file storage infrastructure.

---

## Glossary

- **Trading_Market_Page**: The buyer-facing page that lists all active P2P used-item posts.
- **Trading_Post**: A single listing created by a Trader (acting as Trader_Seller) containing item details, media, price, and fulfillment preferences.
- **Trader**: Any authenticated TrustNest user who accesses the Trading Market Page. A Trader takes on the role of Trader_Seller or Trader_Buyer depending on the context of a given transaction. These are not separate account types — they are roles within a transaction.
- **Trader_Seller**: The contextual role a Trader takes when they create or manage a Trading_Post. The same Trader can be a Trader_Buyer on a different post at the same time.
- **Trader_Buyer**: The contextual role a Trader takes when they browse Trading_Posts and initiate a purchase or trade. The same Trader can be a Trader_Seller on a different post at the same time.
- **Posting_Page**: The form page where a Trader (acting as Trader_Seller) creates or edits a Trading_Post.
- **Category_Validator**: The backend service that checks whether a submitted item belongs to the allowed home essentials category.
- **Trade_Offer**: A proposal from a Trader (acting as Trader_Buyer) to exchange their own used item for the Trader_Seller's item instead of paying cash.
- **Trade_Contract**: The legally-structured agreement document (Contract A or Contract B) auto-filled with party details and generated as a PDF.
- **Contract_Generator**: The backend service that populates contract templates and produces a PDF file.
- **Escrow_Service**: The existing Stripe-based payment holding service within TrustNest.
- **P2P_Chat**: A direct messaging thread between the Trader acting as Trader_Seller and the Trader acting as Trader_Buyer, scoped to a specific Trading_Post.
- **Post_Comment**: A public comment left by any authenticated Trader on a Trading_Post.
- **Comment_Reply**: A response by the Trader_Seller to a Post_Comment.
- **Profile_Validator**: The backend service that checks whether a Trader's profile photo meets the real-face requirement.
- **Home_Essentials**: Items belonging to categories such as furniture, appliances, kitchenware, bedding, lighting, storage, and similar household goods. Excludes real estate, vehicles, land, and non-household items.
- **Fulfillment_Method**: The Trader_Seller's chosen delivery approach — either meetup or courier delivery to the buyer's location.
- **Payment_Method**: The Trader_Seller's chosen payment collection approach — either cash upon meetup or online payment via Escrow_Service.

---

## Requirements

### Requirement 1: Trading Market Page — Browse Listings

**User Story:** As a Trader browsing the Trading Market Page, I want to see all active Trading_Posts, so that I can discover used home essential items available for purchase or trade.

#### Acceptance Criteria

1. THE Trading_Market_Page SHALL display all active Trading_Posts sorted by creation date in descending order.
2. WHEN a Trader applies a filter by category, price range, location, or fulfillment method, THE Trading_Market_Page SHALL display only Trading_Posts matching all selected filter criteria.
3. WHEN a Trader submits a search query, THE Trading_Market_Page SHALL display Trading_Posts whose title, description, or brand contains the search query text.
4. WHEN no Trading_Posts match the applied filters or search query, THE Trading_Market_Page SHALL display a message indicating no results were found.
5. THE Trading_Market_Page SHALL display for each Trading_Post: the primary media (image or video thumbnail), item title, price, condition, the posting Trader's display name, the posting Trader's location, and fulfillment method.
6. WHILE a Trading_Post is loading, THE Trading_Market_Page SHALL display a loading indicator in place of the post content.

---

### Requirement 2: Create a Trading Post (Posting Page)

**User Story:** As a Trader, I want to create a Trading_Post through the Posting_Page, so that I can list my used home essential item for sale or trade.

#### Acceptance Criteria

1. WHEN an authenticated Trader navigates to the Posting_Page, THE Posting_Page SHALL present a form requiring: item title, item description, brand, condition, price (in PHP), at least one photo or one video, fulfillment method, location, and payment method.
2. THE Posting_Page SHALL accept a minimum of one and a maximum of ten photos per Trading_Post.
3. THE Posting_Page SHALL accept a maximum of one video per Trading_Post with a file size limit of 100 MB.
4. WHEN a Trader (acting as Trader_Seller) submits the Posting_Page form with all required fields completed, THE Trading_Market_Page SHALL publish the Trading_Post and make it visible to all Traders.
5. IF a Trader submits the Posting_Page form with one or more required fields missing, THEN THE Posting_Page SHALL display a validation error identifying each missing field and SHALL NOT publish the Trading_Post.
6. WHEN a Trader selects the fulfillment method, THE Posting_Page SHALL present two options: "Meetup" and "Deliver to Buyer's Location".
7. WHEN a Trader selects the payment method, THE Posting_Page SHALL present two options: "Cash on Meetup" and "Online Payment via Escrow".
8. THE Posting_Page SHALL require the Trader to enter a location (city or area) before the Trading_Post can be submitted.
9. WHEN a Trader enables the trade option, THE Posting_Page SHALL allow the Trader to indicate that the item is open to item-for-item trade in addition to or instead of cash purchase.

---

### Requirement 3: Category Validation — Home Essentials Only

**User Story:** As the platform owner, I want the system to automatically reject listings that are not home essential items, so that the Trading Market Page remains focused on its intended category.

#### Acceptance Criteria

1. WHEN a Trader (acting as Trader_Seller) submits a Trading_Post, THE Category_Validator SHALL evaluate the item category selected by the Trader.
2. IF the selected category is not within the Home_Essentials category list, THEN THE Category_Validator SHALL reject the submission and return a descriptive error message stating the item category is not permitted.
3. THE Category_Validator SHALL maintain a defined list of permitted Home_Essentials categories including: Furniture, Appliances, Kitchenware, Bedding & Linens, Lighting, Storage & Organization, Home Décor, Bathroom Essentials, and Garden & Outdoor.
4. IF the selected category is within the Home_Essentials category list, THEN THE Category_Validator SHALL approve the submission and allow the Trading_Post to proceed.
5. THE Category_Validator SHALL reject any item submitted under the categories: Real Estate, Vehicles, Land, Electronics (standalone), and any category not in the permitted list.

---

### Requirement 4: Trader Profile Requirement Before Posting

**User Story:** As the platform owner, I want Traders to have a real-face profile photo before posting a listing, so that other Traders can trust the identity of the person they are transacting with.

#### Acceptance Criteria

1. WHEN a Trader attempts to submit a Trading_Post, THE Profile_Validator SHALL check whether the Trader's profile photo has been set.
2. IF the Trader's profile photo is not set, THEN THE Profile_Validator SHALL block the Trading_Post submission and display a message instructing the Trader to upload a real-face profile photo before posting.
3. THE Posting_Page SHALL display a notice informing the Trader that their profile photo must show their real face and not a custom avatar, cartoon, or non-human image.
4. WHERE a Trader has already set a profile photo, THE Posting_Page SHALL allow the Trading_Post submission to proceed to the next validation step.

---

### Requirement 5: Post Comments and Replies

**User Story:** As a Trader, I want to comment on a Trading_Post, so that I can ask questions or express interest publicly before initiating a private chat.

#### Acceptance Criteria

1. WHEN an authenticated Trader submits a Post_Comment on a Trading_Post, THE Trading_Market_Page SHALL display the Post_Comment under the Trading_Post with the commenter's display name, avatar, and timestamp.
2. IF an unauthenticated user attempts to submit a Post_Comment, THEN THE Trading_Market_Page SHALL redirect the user to the login page.
3. WHEN the Trader who created the Trading_Post (acting as Trader_Seller) submits a Comment_Reply to a Post_Comment, THE Trading_Market_Page SHALL display the Comment_Reply nested under the corresponding Post_Comment.
4. THE Trading_Market_Page SHALL display Post_Comments in ascending chronological order.
5. WHEN a Trader submits an empty Post_Comment, THE Trading_Market_Page SHALL display a validation error and SHALL NOT save the comment.
6. THE Trading_Market_Page SHALL display a maximum of 50 characters per comment preview, with a "Read more" option for longer comments.

---

### Requirement 6: P2P Chat Between Traders

**User Story:** As a Trader interested in a listing, I want to start a private chat with the Trader who posted it, so that I can negotiate and initiate a transaction.

#### Acceptance Criteria

1. WHEN an authenticated Trader (acting as Trader_Buyer) clicks the "Chat" button on a Trading_Post, THE P2P_Chat SHALL create or resume a conversation thread scoped to that Trading_Post between the Trader_Buyer and the Trader who posted the listing (acting as Trader_Seller).
2. WHILE a P2P_Chat session is active, THE P2P_Chat SHALL deliver messages in real time using the existing Socket.IO infrastructure.
3. IF an unauthenticated user clicks the "Chat" button, THEN THE Trading_Market_Page SHALL redirect the user to the login page.
4. THE P2P_Chat SHALL display the Trading_Post summary (title, primary image, price) at the top of the conversation thread for reference.
5. WHEN a Trader (acting as Trader_Buyer) sends a Trade_Offer through the P2P_Chat, THE P2P_Chat SHALL display the Trade_Offer as a structured message showing the offered item's title, condition, and any attached photo.
6. THE P2P_Chat SHALL allow both Traders to send text messages and attach a maximum of five images per message.

---

### Requirement 7: Item-for-Item Trade

**User Story:** As a Trader, I want to propose a trade of my used item for another Trader's item, so that I can acquire items without a cash transaction.

#### Acceptance Criteria

1. WHEN a Trader (acting as Trader_Buyer) submits a Trade_Offer in the P2P_Chat, THE P2P_Chat SHALL present the Trade_Offer to the Trader acting as Trader_Seller as an actionable card with "Accept" and "Decline" options.
2. WHEN the Trader acting as Trader_Seller accepts a Trade_Offer, THE Trading_Market_Page SHALL initiate the contract agreement flow for a trade transaction.
3. WHEN the Trader acting as Trader_Seller declines a Trade_Offer, THE P2P_Chat SHALL notify the Trader acting as Trader_Buyer that the offer was declined.
4. THE Trade_Offer SHALL require the Trader acting as Trader_Buyer to provide: offered item title, condition, description, and at least one photo of the offered item.
5. WHERE both Traders agree to a trade, THE Contract_Generator SHALL generate a Trade_Contract reflecting a zero-cash exchange with item descriptions for both parties.

---

### Requirement 8: Contract Agreement (Pre-Transaction)

**User Story:** As the platform owner, I want both Traders involved in a transaction to agree to the platform contract before the transaction proceeds, so that both parties are legally bound by the terms.

#### Acceptance Criteria

1. WHEN a Trader (acting as Trader_Buyer) clicks "Agree to Buy" on a Trading_Post or in the P2P_Chat, THE Trading_Market_Page SHALL present the applicable Trade_Contract (Contract A or Contract B) for review before any payment or trade is processed.
2. WHEN the Trader acting as Trader_Seller clicks "Agree to Sell" in response to the other Trader's agreement, THE Trading_Market_Page SHALL present the same Trade_Contract to the Trader_Seller for review.
3. THE Trade_Contract SHALL be pre-filled with: Trader_Seller full name, Trader_Seller ID number (from profile), Trader_Seller contact (phone or email), Trader_Buyer full name, Trader_Buyer ID number (from profile), Trader_Buyer contact (phone or email), item details, purchase price, payment method, and transaction date.
4. WHEN both Traders click "I Agree" on the Trade_Contract, THE Contract_Generator SHALL generate the Trade_Contract as a PDF document and deliver it to both Traders via the P2P_Chat.
5. IF either Trader declines the Trade_Contract, THEN THE Trading_Market_Page SHALL cancel the transaction initiation and notify the other Trader via the P2P_Chat.
6. THE Trade_Contract SHALL default to Contract A (no inspection) unless the Trader acting as Trader_Buyer explicitly selects the inspection option, in which case Contract B SHALL be used.

---

### Requirement 9: Contract A — Sale of Home Essentials (14-Day Warranty, No Inspection)

**User Story:** As a Trader, I want a standard sale contract to be auto-generated when both parties agree to a transaction, so that both Traders have a legally documented record of the sale.

#### Acceptance Criteria

1. THE Contract_Generator SHALL populate Contract A with all fields defined in the contract template: date, seller full name, seller ID number, seller contact, buyer full name, buyer ID number, buyer contact, item description, item condition, photos attached indicator, purchase price in PHP, and payment method.
2. THE Contract_Generator SHALL include all ten clauses of Contract A as defined: item details, purchase price and payment, 14-day warranty period, buyer's observation right, defect claim and remedy, time bar, as-is and seller representations, consequences for breach and platform enforcement, dispute resolution and jurisdiction (Philippines), and miscellaneous.
3. WHEN the payment method is "Online Payment via Escrow", THE Contract_Generator SHALL include the escrow release condition in Clause 2 and the escrow refund condition in Clause 5 of Contract A.
4. THE Contract_Generator SHALL include signature blocks for: Trader_Seller with date and ID, Trader_Buyer with date and ID, Witness 1 with date and ID, and Witness 2 with date and ID.
5. WHEN Contract A is generated, THE Contract_Generator SHALL produce the document as a PDF file and attach it to the P2P_Chat for both Traders to download.
6. FOR ALL valid contract data inputs, THE Contract_Generator SHALL produce a Contract A PDF that, when parsed for field values, returns the same field values that were provided as input (round-trip data integrity).

---

### Requirement 10: Contract B — Sale of Home Essentials (14-Day Warranty with Inspection Option)

**User Story:** As a Trader, I want the option to request an inspection clause in the contract, so that the Trader acting as Trader_Buyer has the right to have the item independently inspected before the sale is finalized.

#### Acceptance Criteria

1. WHEN a Trader (acting as Trader_Buyer) selects the inspection option before agreeing to the contract, THE Contract_Generator SHALL use Contract B instead of Contract A.
2. THE Contract_Generator SHALL populate Contract B with all the same fields as Contract A plus: inspection period duration (3, 7, or 14 days — selected by the Trader acting as Trader_Buyer), and inspection cost responsibility (Buyer, Seller, or Shared — agreed by both Traders).
3. THE Contract_Generator SHALL include the inspection-specific clauses in Contract B: Clause 4 (inspection option and timing), Clause 5 (inspection findings and remedy), and Clause 6 (evidence and acceptance — the Trader acting as Trader_Buyer must provide the inspection report to the Trader acting as Trader_Seller and to TrustNest).
4. WHEN the payment method is "Online Payment via Escrow" and Contract B is used, THE Contract_Generator SHALL include the condition that escrow funds are released upon submission of the inspection report.
5. WHEN Contract B is generated, THE Contract_Generator SHALL produce the document as a PDF file and attach it to the P2P_Chat for both Traders to download.
6. FOR ALL valid Contract B data inputs, THE Contract_Generator SHALL produce a PDF that, when parsed for field values, returns the same field values that were provided as input (round-trip data integrity).

---

### Requirement 11: Escrow Payment for Online Transactions

**User Story:** As a Trader, I want my payment to be held in escrow when I pay online, so that my funds are protected until I confirm receipt of the item.

#### Acceptance Criteria

1. WHEN the Trader acting as Trader_Seller selects "Online Payment via Escrow" as the payment method and both Traders agree to the Trade_Contract, THE Escrow_Service SHALL hold the payment amount until the Trader acting as Trader_Buyer confirms receipt.
2. WHEN the Trader acting as Trader_Buyer confirms receipt of the item, THE Escrow_Service SHALL release the held funds to the Trader acting as Trader_Seller.
3. IF the Trader acting as Trader_Buyer raises a defect claim within the 14-day warranty period as defined in the Trade_Contract, THEN THE Escrow_Service SHALL hold the funds pending TrustNest dispute resolution.
4. WHEN TrustNest dispute resolution determines a refund is warranted, THE Escrow_Service SHALL release the held funds back to the Trader acting as Trader_Buyer.
5. WHEN the payment method is "Cash on Meetup", THE Escrow_Service SHALL NOT be involved in the transaction and the Trade_Contract SHALL reflect a direct cash exchange.
6. THE Escrow_Service SHALL use the existing Stripe integration within TrustNest for all online payment processing.

---

### Requirement 12: Trading Post Management

**User Story:** As a Trader, I want to manage my Trading_Posts after publishing, so that I can update, mark as sold, or remove listings that are no longer available.

#### Acceptance Criteria

1. WHEN a Trader (acting as Trader_Seller) edits a published Trading_Post, THE Posting_Page SHALL allow updates to: title, description, brand, condition, price, photos, video, fulfillment method, location, payment method, and trade availability.
2. WHEN a Trader marks a Trading_Post as "Sold", THE Trading_Market_Page SHALL remove the Trading_Post from the active listings and display it as "Sold" on the Trader's profile.
3. WHEN a Trader deletes a Trading_Post, THE Trading_Market_Page SHALL remove the Trading_Post from all listings immediately.
4. THE Trading_Market_Page SHALL display a "My Posts" section accessible to each Trader showing all their active, sold, and deleted Trading_Posts.
5. IF a Trader attempts to edit a Trading_Post that is currently in an active transaction (contract agreed by both Traders), THEN THE Posting_Page SHALL prevent edits to price and item details and SHALL display a message indicating the post is locked during an active transaction.

---

### Requirement 13: Media Upload for Trading Posts

**User Story:** As a Trader, I want to upload photos and videos of my item, so that other Traders can clearly see the condition and details of what is being sold.

#### Acceptance Criteria

1. WHEN a Trader uploads photos to the Posting_Page, THE Posting_Page SHALL accept JPEG, PNG, and WebP formats with a maximum file size of 10 MB per photo.
2. WHEN a Trader uploads a video to the Posting_Page, THE Posting_Page SHALL accept MP4 and MOV formats with a maximum file size of 100 MB.
3. THE Posting_Page SHALL upload all media files to AWS S3 using the existing file storage infrastructure.
4. WHEN a media file exceeds the permitted size limit, THE Posting_Page SHALL display an error message stating the file size limit and SHALL NOT upload the file.
5. WHEN a media file is in an unsupported format, THE Posting_Page SHALL display an error message stating the accepted formats and SHALL NOT upload the file.
6. WHEN all media files are successfully uploaded, THE Posting_Page SHALL display thumbnail previews of all uploaded photos and a video preview for the uploaded video.

---

### Requirement 14: Notifications for Trading Activity

**User Story:** As a Trader, I want to receive real-time notifications for trading activity on my posts and conversations, so that I can respond promptly to comments, chat messages, and contract events.

#### Acceptance Criteria

1. WHEN a Post_Comment is submitted on a Trading_Post, THE Trading_Market_Page SHALL deliver a real-time notification to the Trader who created that post (acting as Trader_Seller) via the existing Socket.IO infrastructure.
2. WHEN a new P2P_Chat message is received, THE P2P_Chat SHALL deliver a real-time notification to the recipient Trader using the existing Socket.IO infrastructure.
3. WHEN a Trader (acting as Trader_Buyer) submits a Trade_Offer, THE P2P_Chat SHALL deliver a real-time notification to the Trader acting as Trader_Seller.
4. WHEN both Traders agree to a Trade_Contract and the PDF is generated, THE P2P_Chat SHALL deliver a real-time notification to both Traders with a link to download the contract PDF.
5. WHEN the Escrow_Service releases or holds funds, THE P2P_Chat SHALL deliver a real-time notification to the affected Trader.
