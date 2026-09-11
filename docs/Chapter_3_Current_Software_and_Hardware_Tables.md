# Chapter 3 — Current Software and Hardware Requirements

## Table 2. Current software requirements

| Software / component | Current version or implementation | Function | Status |
|---|---|---|---|
| React | 19.2.x | Buyer and seller web interfaces | Required |
| Vite | 8.2.x | Frontend development server and production build | Required |
| React Router DOM | 7.18.x | Client-side routing and portal access | Required |
| Tailwind CSS | 4.2.x | Responsive interface styling | Required |
| Node.js | 20.x | Backend and production runtime | Required |
| Express | 5.2.x | HTTP API and middleware | Required |
| PostgreSQL | PostgreSQL; Neon for documented production path | Users, products, orders, escrow, disputes, audit data | Required |
| Socket.IO | Server/client 4.8.x | Real-time messages, order updates, notifications | Required for real-time functions |
| Stripe | 17.7.x | Payment intents, confirmation, webhooks, escrow integration | Live mode requires credentials; mock fallback exists |
| Redis / ioredis | ioredis 5.6.x; Redis optional in development | Cache, OAuth state, reset tokens, rate limits | Recommended for production |
| AWS SDK / S3 | AWS SDK 2.1693.x | Product, profile, message, and dispute media | Optional; local fallback documented |
| tus-js-client | 4.3.x | Resumable media uploads | Required for resumable upload workflows |
| Multer | 1.4.x LTS | Multipart upload handling | Required for upload endpoints |
| JWT, bcryptjs, express-validator | jsonwebtoken 9.0.x; bcryptjs 2.4.x; express-validator 7.2.x | Authentication, password hashing, request validation | Required |
| Python | 3.9+ | Admin app and chatbot | Required for those components |
| Tkinter / ttk | Python desktop toolkit | Windows admin application | Required for admin app |
| Flask | 3.0.3 | Standalone chatbot API | Optional |
| Google Gemini | Gemini 2.0 Flash | Optional Kiana AI responses | Optional; fallback exists |
| Docker | Multi-stage Node 20 image | Reproducible deployment and test services | Required for containerized workflows |
| Render / Neon | Managed application and PostgreSQL services | Deployment hosting | Deployment platforms |
| GitHub Actions | CI quality gates | Lint, tests, build, security, and release checks | Release tooling |

## Table 3. Current hardware and infrastructure requirements

| Hardware / infrastructure | System use | Current accurate requirement |
|---|---|---|
| Developer workstation | Runs Vite, Node.js, tests, and local services | Modern 64-bit computer capable of running Node.js 20, npm, and a current browser. The repository does not define a fixed CPU/RAM minimum. |
| Recommended development workstation | Full-stack development with Docker, PostgreSQL, Redis, browsers, and tests | Recommended engineering baseline: 4 CPU cores, 8 GB RAM, and at least 10 GB free storage. This is a recommendation, not an official minimum. |
| Buyer device | Browsing, checkout, order tracking, QR confirmation, messaging, and evidence | Desktop, laptop, tablet, or smartphone with a current browser and internet connection. Camera is useful for QR and evidence workflows. |
| Seller device | Listings, inventory, order fulfillment, onboarding, analytics, and messaging | Desktop, laptop, tablet, or smartphone with a current browser and stable connectivity for media uploads. |
| Admin workstation | Runs the packaged TrustNest admin application | Windows workstation for the packaged `.exe`; a Python-capable machine can run the source application. |
| Application server | Runs Express, the React build, Socket.IO, and scheduled jobs | Render or equivalent host capable of running the Node.js 20 Docker image. CPU/RAM allocation is managed by the deployment plan and is not fixed in the repository. |
| PostgreSQL server | Stores application and financial records | Neon PostgreSQL or equivalent PostgreSQL service with production TLS and sufficient connection capacity. |
| Redis service | Caching, OAuth state, reset tokens, rate limits, and real-time support | Persistent Redis is recommended for multi-instance production; an in-memory fallback is available for development. |
| Object storage | Product images, profile media, message attachments, and dispute evidence | S3-compatible storage is recommended for production; local storage is a development fallback. |
| Network | API, HTTPS, Socket.IO, OAuth, Stripe, storage, and media uploads | Stable internet access is required. Production traffic should use HTTPS. |
| Integration-test infrastructure | PostgreSQL and Redis verification | Docker-capable workstation or CI runner using the documented disposable test services. |

## Table 4. Hardware limitations

| Item | Current status |
|---|---|
| Fixed CPU minimum | Not defined in the repository |
| Fixed RAM minimum | Not defined in the repository |
| Dedicated delivery-person device or portal | Not a separate implemented actor or portal |
| Dedicated mobile application | Not implemented; the current product is browser-based |
| Production server sizing | Depends on the Render plan; no fixed hardware allocation is committed |
| Production database sizing | Depends on the Neon plan; capacity and connection limits require release verification |
| Production readiness | Hardware availability alone does not authorize release; CI, secrets, database, Docker, smoke, and configuration gates must also pass |
