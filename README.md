# Snapgram — Architecture Diagram & System Design

---

## 1. High-Level Overview

Snapgram is a **full-stack Instagram-like social media platform** with the following capabilities:

| Feature | Description |
|---|---|
|  Posts | Image & video posts with AI-generated captions |
|  Reels | Short-form vertical video feed |
|  Stories | 24-hour expiring image stories |
|  Notifications | Real-time push notifications (like, comment, follow) |
|  Explore | Discover trending posts/users |
|  Save | Bookmark posts for later |
|  Follow System | Follow/unfollow users, followers/following lists |
|  AI Captions | Groq-first caption generation with Gemini fallback when configured |
|  Content Moderation | Two-stage image and comment checks with Groq-first Gemini fallback when configured |
|  Snap AI Chatbot | In-app assistant with Groq-first Gemini fallback when configured |
|  Explain Context | Gemini with Groq vision/search fallback explains memes, reels, screenshots, references, jokes, slang, and origins with linked evidence |
|  Dark Mode | Persistent dark/light mode toggle |

---

## 2. Tech Stack

### Frontend
| Layer | Technology |
|---|---|
| Framework | React 19 + Vite 8 |
| Routing | React Router 7 (browser history) |
| Styling | Vanilla CSS (`App.css`) with CSS variables |
| Auth Client | Firebase JS SDK v12 |
| HTTP Client | Axios for authenticated API requests and direct Cloudinary uploads |
| Real-Time | Socket.IO Client v4 |
| Build Tool | Vite |

### Backend
| Layer | Technology |
|---|---|
| Runtime | Node.js |
| Framework | Express.js v4 |
| Database | MongoDB (via Mongoose v8) |
| Auth Server | Firebase Admin SDK v12 |
| Real-Time | Socket.IO v4 |
| AI Integration | Groq SDK with Gemini REST API fallback |
| Media Storage | Cloudinary (via URL — client-side upload) |
| Logging | Morgan |
| Config | dotenv |

---

## 3. System Architecture Diagram

```mermaid
graph TB
    subgraph Client["Client Browser"]
        FE["React SPA\nVite + React 19"]
        FBClient["Firebase Auth SDK\nGoogle OAuth / Email"]
        SIOClient["Socket.IO Client"]
    end

    subgraph Backend["Backend Server (Node.js / Express)"]
        API["Express REST API\n:5000"]
        SIOServer["Socket.IO Server\n(ws upgrade on same port)"]
        AuthMW["Auth Middleware\nFirebase Admin Token Verify"]
        subgraph Routes["Route Handlers"]
            UsersR["/api/users"]
            PostsR["/api/posts"]
            CommentsR["/api/comments"]
            StoriesR["/api/stories"]
            NotifsR["/api/notifications"]
            ReelsR["/api/reels"]
            ChatbotR["/api/chatbot"]
        end
    end

    subgraph ExternalServices["External Services"]
        Firebase["Firebase Auth\n(Identity Provider)"]
        MongoDB["MongoDB Atlas\n(Primary DB)"]
        Cloudinary["Cloudinary\n(Media Storage)"]
        Groq["Groq API\nQwen 3.6 27B (Vision)\nGPT-oss 20B (Fast tasks)"]
        Gemini["Gemini API\nGemini 3.1 Flash-Lite fallback"]
    end

    FBClient -->|"OAuth / Email sign-in"| Firebase
    Firebase -->|"ID Token (JWT)"| FBClient
    FE -->|"Axios REST + Bearer Token"| API
    FE <-->|"WebSocket"| SIOServer
    SIOClient <-->|"WebSocket events"| SIOServer

    API --> AuthMW
    AuthMW -->|"Verify JWT"| Firebase
    AuthMW --> Routes

    Routes --> MongoDB
    PostsR -->|"Generate Caption"| Groq
    PostsR -->|"Moderate Image (2-stage)"| Groq
    ChatbotR -->|"Chat Completion"| Groq
    PostsR -.->|"Fallback when configured and needed"| Gemini
    CommentsR -.->|"Fallback when configured and needed"| Gemini
    ChatbotR -.->|"Fallback when configured and needed"| Gemini
    FE -->|"Axios media upload"| Cloudinary
    Cloudinary -->|"CDN URL"| FE
    PostsR -->|"Delete blocked image"| Cloudinary
```

---

## 4. Frontend Architecture

### Page routing with React Router

`src/router.jsx` defines the routes. The shared layout in `App.jsx` waits for Firebase authentication before rendering the requested page. Signing in from a deep link opens that page. Unknown paths redirect to Home.

| URL | Screen |
| --- | --- |
| `/` | Home feed and suggestions |
| `/explore` | Explore and user search |
| `/reels` | Reels |
| `/notifications` | Notifications |
| `/profile/:uid` | Profile for a Firebase user ID |
| `/profile` | Redirect to your own profile |

The desktop sidebar and mobile navigation use the same links. Creating a post returns to Home and publishing from the Reels feed refreshes Reels. Vite and the rewrite in `frontend/vercel.json` serve `index.html` for direct visits and refreshes. Other static hosts need an equivalent SPA fallback.

### Frontend Directory Structure

```
frontend/src/
├── main.jsx              # React entry point
├── App.jsx               # Shared layout, authentication and sockets
├── router.jsx            # React Router configuration
├── App.css               # Global styles + CSS variables (dark/light themes)
├── index.css             # Base reset styles
├── firebase.js           # Firebase init + auth export
├── api.js                # Axios API client with Firebase Bearer token
├── socket.js             # Socket.IO client factory (singleton + token refresh)
├── utils.js              # Cloudinary Axios upload and time formatting
├── assets/               # Static assets
├── hooks/
│   └── useCursorPagination.js  # Reusable infinite scroll hook (+ updateItem)
├── components/
│   ├── Avatar.jsx        # User avatar with fallback initials
│   ├── Icons.jsx         # All SVG icon components
│   ├── PostCard.jsx      # Full post card (like, comment, save, delete; double-tap to like)
│   ├── ReelCard.jsx      # Vertical reel card (like, comment, fullscreen)
│   ├── ChatbotCard.jsx   # Snap AI chatbot overlay (Groq GPT-oss 20B)
│   ├── NewPostModal.jsx  # Create post modal (Cloudinary upload + AI caption)
│   ├── NewReelModal.jsx  # Create reel modal (Cloudinary video upload)
│   └── RightPanel.jsx    # Right sidebar (user suggestions, follow)
└── pages/
    ├── AuthPage.jsx       # Sign in / Sign up (Google + Email/Password)
    ├── FeedPage.jsx       # Home feed (ranked posts from followed users)
    ├── ExplorePage.jsx    # Discover all trending posts
    ├── ReelsPage.jsx      # Vertical short video feed
    ├── ProfilePage.jsx    # User profile (posts, reels, followers, edit)
    └── NotificationsPage.jsx  # Like / comment / follow notifications
```

### Key Frontend Patterns

| Pattern | Description |
|---|---|
| **Cursor Pagination** | `useCursorPagination` hook powers infinite scroll on all feeds; `updateItem()` allows in-place patch without refetch |
| **Optimistic UI** | Likes and saves update locally before server confirms |
| **Socket Real-Time** | `getSocket()` singleton connects on login, disconnects on logout; reconnection capped at 10 attempts |
| **Named Socket Handlers** | Event listeners stored as named functions so `sock.off()` cleanup is precise — prevents duplicate/ghost handlers |
| **API Requests** | `apiFetch()` uses Axios and calls `auth.currentUser.getIdToken()` before every request; errors retain the response status and data |
| **Media Uploads** | `uploadToCloudinary()` uses Axios multipart upload with progress callbacks |
| **AI Provider Fallback** | Groq is tried first and Gemini is used when configured and Groq fails; temporary Groq failures can route requests to Gemini first for 30 seconds |
| **Dark Mode** | CSS class `dark` on `<body>`, persisted to `localStorage` |
| **Browser Notifications** | Web Notification API + audio tone on real-time notification events |
| **Snap AI Chatbot** | Floating chat panel backed by `/api/chatbot/chat` — maintains rolling 20-message context window |

---

## 5. Backend Architecture

### Server Entry Point (`index.js`)

```mermaid
flowchart TD
    Start([node index.js]) --> DotEnv[Load .env]
    DotEnv --> Express[Create Express App]
    Express --> HttpServer[Wrap in http.createServer]
    HttpServer --> SocketIO[Attach Socket.IO Server]
    SocketIO --> SocketAuth[Socket Auth Middleware\nFirebase JWT verify]
    Express --> CORS[CORS Middleware]
    Express --> JSON[JSON Body Parser 10MB]
    Express --> Morgan[HTTP Logger Morgan]
    Express --> Routes[Mount Route Handlers]
    Routes --> MongoDB[(Connect MongoDB)]
    MongoDB --> Listen[httpServer.listen :5000]
```

### Middleware Pipeline

```
Request
  │
  ▼
CORS (origin whitelist)
  │
  ▼
express.json() — 10MB body limit
  │
  ▼
morgan() — HTTP dev logging
  │
  ▼
Route Handler
  │
  ▼
authenticate() — Firebase JWT verify  ← Applied per-route
  │
  ▼
Business Logic → MongoDB
  │
  ▼
Socket.IO Event Emit (where applicable)
  │
  ▼
Response
```

---

## 6. Data Models

### Entity-Relationship Diagram

```mermaid
erDiagram
    USER {
        string uid PK "Firebase UID"
        string username UK
        string displayName
        string bio
        string photoURL
        string[] followers "array of UIDs"
        string[] following "array of UIDs"
        Date createdAt
        Date updatedAt
    }

    POST {
        ObjectId _id PK
        string uid FK "Owner Firebase UID"
        string username
        string photoURL
        string imageURL "Cloudinary URL"
        string mediaType "image | video"
        string caption
        string[] likes "array of UIDs"
        number likeCount
        string[] savedBy "array of UIDs"
        number commentCount
        Date createdAt
    }

    REEL {
        ObjectId _id PK
        string uid FK "Owner Firebase UID"
        string username
        string photoURL
        string videoURL "Cloudinary URL"
        string caption
        string[] likes "array of UIDs"
        number likeCount
        number commentCount
        Date createdAt
    }

    COMMENT {
        ObjectId _id PK
        ObjectId postId FK
        ObjectId reelId FK
        string uid "Commenter UID"
        string username
        string photoURL
        string text
        Date createdAt
    }

    STORY {
        ObjectId _id PK
        string uid FK
        string username
        string photoURL
        string imageURL
        Date createdAt "TTL: 24h"
    }

    NOTIFICATION {
        ObjectId _id PK
        string toUid FK "Recipient UID"
        string fromUid FK "Sender UID"
        string fromUsername
        string fromPhotoURL
        string type "like | comment | follow"
        ObjectId postId FK
        string postImageURL
        string commentText
        boolean read
        Date createdAt
    }

    USER ||--o{ POST : "creates"
    USER ||--o{ REEL : "creates"
    USER ||--o{ STORY : "creates"
    USER ||--o{ COMMENT : "writes"
    USER ||--o{ NOTIFICATION : "receives"
    POST ||--o{ COMMENT : "has"
    POST ||--o{ NOTIFICATION : "triggers"
    REEL ||--o{ COMMENT : "has"
```

### MongoDB Indexes

| Collection | Index | Purpose |
|---|---|---|
| `users` | `uid` (unique) | Fast lookup by Firebase UID |
| `users` | `username` (unique) | Unique username constraint |
| `posts` | `{ uid, createdAt: -1 }` | User's posts, newest first |
| `posts` | `{ likeCount: -1 }` | Trending posts |
| `posts` | `{ createdAt: -1 }` | Chronological feed |
| `reels` | `{ uid, createdAt: -1 }` | User's reels |
| `reels` | `{ likeCount: -1 }` | Trending reels |
| `comments` | `{ postId, createdAt: 1 }` | Post comments |
| `comments` | `{ reelId, createdAt: 1 }` | Reel comments |
| `notifications` | `{ toUid, createdAt: -1 }` | User's inbox |
| `stories` | `{ createdAt: -1 }` + TTL 86400s | Auto-expire after 24h |

---

## 7. API Endpoints

### Users — `/api/users`

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/me` | Yes | Get current user profile |
| `POST` | `/me` | Yes | Create user profile (first login) |
| `PUT` | `/me` | Yes | Update profile (bio, photo, username) |
| `GET` | `/suggestions` | Yes | Get follow suggestions (paginated) |
| `GET` | `/search?q=` | Yes | Search users by username prefix |
| `GET` | `/:uid` | Yes | Get user by Firebase UID |
| `POST` | `/:uid/follow` | Yes | Toggle follow/unfollow |
| `GET` | `/:uid/followers` | Yes | Get followers list (paginated) |
| `GET` | `/:uid/following` | Yes | Get following list (paginated) |

### Posts — `/api/posts`

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/feed` | Yes | Ranked feed from followed users (cursor paginated) |
| `GET` | `/explore` | Yes | Ranked feed of all posts (cursor paginated) |
| `GET` | `/saved` | Yes | User's saved/bookmarked posts |
| `GET` | `/user/:uid` | Yes | Posts by a specific user |
| `POST` | `/` | Yes | Create a new post |
| `DELETE` | `/:id` | Yes | Delete a post (owner only) |
| `POST` | `/:id/like` | Yes | Toggle like on a post |
| `POST` | `/:id/save` | Yes | Toggle save/bookmark on a post |
| `POST` | `/generate-caption` | Yes | AI caption from image (Groq vision model with Gemini fallback) |
| `POST` | `/moderate-image` | Yes | Two-stage AI safety scan; deletes blocked image from Cloudinary; returns 422 if unsafe |

### Comments — `/api/comments`

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/?postId=` | Yes | Get comments for a post |
| `GET` | `/?reelId=` | Yes | Get comments for a reel |
| `POST` | `/` | Yes | Add a comment (text moderated by AI before saving; returns 422 if blocked) |
| `DELETE` | `/:id` | Yes | Delete a comment (owner only) |

### Stories — `/api/stories`

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/` | Yes | Get active stories from followed users |
| `POST` | `/` | Yes | Post a new story (auto-expires 24h) |

### Notifications — `/api/notifications`

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/` | Yes | Get user's notifications |
| `GET` | `/unread-count` | Yes | Get count of unread notifications |
| `PUT` | `/mark-read` | Yes | Mark all as read |

### Reels — `/api/reels`

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/feed` | Yes | Ranked global reels feed (cursor paginated) |
| `GET` | `/explore` | Yes | All reels explore view |
| `GET` | `/user/:uid` | Yes | Reels by a specific user |
| `POST` | `/` | Yes | Upload a new reel |
| `POST` | `/:id/like` | Yes | Toggle like on a reel |
| `DELETE` | `/:id` | Yes | Delete a reel (owner only) |

### Chatbot — `/api/chatbot`

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/chat` | Yes | Send a message to Snap AI; returns AI reply (Groq GPT-oss 20B with Gemini fallback) |

**Request body:**
```json
{ "messages": [ { "role": "user", "content": "How do I post a reel?" } ] }
```
**Response:**
```json
{ "reply": "To post a reel, tap the + icon and select 'Reel'…" }
```
> The backend keeps the last **20 messages** in context and prepends a platform-aware system prompt (`SYSTEM_PROMPT`) so Snap AI always responds in the context of Snapgram.

---

## 8. Real-Time System (Socket.IO)

### Connection Flow

```mermaid
sequenceDiagram
    participant Browser
    participant Firebase
    participant SocketServer as Socket.IO Server

    Browser->>Firebase: Get ID Token
    Firebase-->>Browser: JWT Token
    Browser->>SocketServer: connect (auth: { token })
    SocketServer->>Firebase: verifyIdToken(token)
    Firebase-->>SocketServer: decoded { uid }
    SocketServer-->>Browser: connected
    SocketServer->>SocketServer: socket.join(uid) — private room
```

### Real-Time Events

| Event Name | Direction | Trigger | Payload |
|---|---|---|---|
| `notification` | Server → Client | Like / Comment / Follow | Notification object |
| `new-post` | Server → Client | New post created | Post object |
| `post-updated` | Server → All | Post liked | `{ postId, likeCount, likes }` |
| `post-deleted` | Server → All | Post deleted | `{ postId }` |
| `new-comment` | Server → All | Comment added | `{ postId, commentCount }` |
| `reel-updated` | Server → All | Reel liked | `{ reelId, likeCount, likes }` |
| `reel-deleted` | Server → All | Reel deleted | `{ reelId }` |
| `reel-comment` | Server → All | Reel comment added | `{ reelId, commentCount }` |

### Socket Rooms

| Room | Who's in it | Purpose |
|---|---|---|
| `<uid>` | Only that user's connections | Private notifications |
| Global (default) | All connected clients | Broadcast post/reel updates |

### Client-Side Token Refresh
When the socket reconnects, it automatically fetches a fresh Firebase ID Token and updates `socket.auth` to prevent `401` errors on long sessions.

### Socket Singleton Improvements (Latest)
- **`socket = null` on disconnect**: The module-level `socket` reference is cleared when the socket disconnects, ensuring `getSocket()` creates a fresh connection rather than reusing a dead socket.
- **Reconnection cap**: `reconnectionAttempts` changed from `Infinity` → `10` to prevent infinite background retry loops.
- **Promise cleanup**: Removed the `finally { connectingPromise = null }` block that was prematurely clearing the in-flight promise, causing race conditions on concurrent calls.
- **Named cleanup handlers in pages**: `FeedPage` and `ReelsPage` now store socket event listeners as named references (e.g. `sock._feedHandlers`) and pass them explicitly to `sock.off()`, preventing ghost listeners from piling up on re-renders.

---

## 9. Authentication Flow

```mermaid
sequenceDiagram
    participant User
    participant ReactApp as React App
    participant Firebase as Firebase Auth
    participant Backend as Express API

    User->>ReactApp: Click "Sign in with Google"
    ReactApp->>Firebase: signInWithPopup(googleProvider)
    Firebase-->>ReactApp: auth state changed (user object)

    ReactApp->>Firebase: getIdToken()
    Firebase-->>ReactApp: JWT (1h expiry)

    ReactApp->>Backend: GET /api/users/me\n(Authorization: Bearer <JWT>)
    Backend->>Firebase: admin.auth().verifyIdToken(JWT)
    Firebase-->>Backend: decoded { uid, email }
    Backend->>MongoDB: User.findOne({ uid })
    MongoDB-->>Backend: user document (or 404)

    alt User does not exist
        Backend-->>ReactApp: 404
        ReactApp->>Backend: POST /api/users/me (create profile)
        Backend->>MongoDB: User.create(...)
        MongoDB-->>Backend: new user
    end

    Backend-->>ReactApp: User profile JSON
    ReactApp->>ReactApp: setCurrentUserProfile(profile)
```

> **Token Refresh**: `apiFetch()` calls `auth.currentUser.getIdToken()` before **every** API request. Firebase SDK auto-refreshes the token silently when it's near expiry.

---

## 10. Feed Ranking Algorithm

Both the Feed and Explore pages use a **time-decayed engagement score** computed via a MongoDB aggregation pipeline.

### Formula

```
engagementScore = (likes × 1) + (comments × 2) + (saves × 3)

timePenalty = (ageHours + 2) × √(ageHours + 2)

feedScore = engagementScore / timePenalty
```

### Why this formula?

| Factor | Weight | Rationale |
|---|---|---|
| `likes` | ×1 | Common action, baseline signal |
| `comments` | ×2 | More intent than a like |
| `saves` | ×3 | Strongest interest signal |
| `+2` offset | — | Prevents divide-by-zero for brand new posts |
| `√(age + 2)` | — | Super-linear time decay (punishes old content more aggressively than linear) |

### Cursor Pagination with Ranked Feed

Since posts are sorted by `feedScore` (a computed field), a simple ID or timestamp cursor doesn't work. The cursor encodes **all three tie-breaking fields**:

```json
{
  "score": 4.23,
  "date": "2026-06-28T18:00:00.000Z",
  "id": "6667abc123..."
}
```

The next page query uses a 3-level `$or` tie-breaking condition to maintain stable ordering.

### Pipeline Stages

```mermaid
flowchart LR
    A["$match\n(uid filter for feed)"] --> B["$addFields\nageHours, saveCount"]
    B --> C["$addFields\nengagementScore"]
    C --> D["$addFields\ntimePenalty"]
    D --> E["$addFields\nfeedScore"]
    E --> F["$match cursor\n(if paginating)"]
    F --> G["$sort\nfeedScore↓ createdAt↓ _id↓"]
    G --> H["$limit N"]
    H --> I["$project\n(strip temp fields)"]
```

---

## 11. Content Moderation Pipeline

Every image uploaded via `NewPostModal` is scanned **before** the post is saved to the database. The check is a **two-stage AI pipeline** running on the backend — the frontend never posts until it receives `{ safe: true }`.

### How It Works

```mermaid
sequenceDiagram
    participant User
    participant Frontend
    participant Cloudinary
    participant Backend
    participant Groq

    User->>Frontend: Select image + caption
    Frontend->>Cloudinary: Direct upload (unsigned preset)
    Cloudinary-->>Frontend: imageURL (CDN URL)

    Frontend->>Backend: POST /api/posts/moderate-image { imageURL }
    Note over Backend,Groq: Stage 1 — Vision model describes the image
    Backend->>Groq: Qwen 3.6 27B (image_url + describe prompt)
    Groq-->>Backend: Plain-text description of image content

    Note over Backend,Groq: Stage 2 — Text classifier decides safe / unsafe
    Backend->>Groq: GPT-oss 20B (description + system prompt)
    Groq-->>Backend: "safe" OR "unsafe\n<reason>"

    alt Image is SAFE
        Backend-->>Frontend: 200 { safe: true }
        Frontend->>Backend: POST /api/posts { imageURL, caption, … }
        Backend-->>Frontend: 201 Created
    else Image is UNSAFE
        Backend->>Cloudinary: DELETE image (signed destroy API)
        Backend-->>Frontend: 422 { safe: false, error: "Image blocked — <reason>" }
        Frontend-->>User: Toast error — upload rejected
    end
```

### Blocked Content Categories

| Category | Examples |
|---|---|
| **Firearms & Weapons** | Guns, rifles, handguns — zero tolerance regardless of context (stock photos, cosplay, props) |
| **Violence / Gore** | Blood, graphic bodily harm |
| **Nudity / Sexual Content** | Explicit nudity or sexual material |
| **CSAM** | Any sexual content involving minors |
| **Hate Speech** | Hate symbols or hate speech imagery |
| **Self-Harm** | Suicide or self-harm depictions |

### Fail-Closed Design

Image moderation tries Groq first and uses Gemini when a Gemini key is configured and the Groq request fails. If all configured providers fail, the backend returns **422** and blocks the upload.

```
Groq returns "safe" → 200 allowed
Groq returns "unsafe" → image deleted from Cloudinary → 422 blocked
Groq fails → Gemini fallback (when configured) → safe / unsafe result
All configured providers fail → 422 blocked
```

### Why Two Stages?

| Stage | Model | Purpose |
|---|---|---|
| **1 — Vision** | Groq Qwen 3.6 27B, Gemini 3.1 Flash-Lite fallback | Converts image pixels into a detailed text description |
| **2 — Guard** | Groq GPT-oss 20B, Gemini 3.1 Flash-Lite fallback | Classifies the description against a strict system prompt |

Using a text classifier in stage 2 (instead of a guard model directly on the image) gives full control over the blocking rules via the system prompt and produces a consistent, parseable output format.

---

## Comment Text Moderation

Every comment submitted on a post or reel is scanned by AI **server-side** before being saved to MongoDB. This applies to both `POST /api/comments/:postId` and `POST /api/comments/reel/:reelId`.

### How It Works

```
User submits comment text
         ↓
POST /api/comments/:postId { text }
         ↓
backend: moderateText(text)
         ↓
Groq: GPT-oss 20B + strict system prompt
         ↓ on provider failure, Gemini is tried when configured
         ↓
  "safe"  → Comment saved to DB → 201 Created
  "unsafe: <reason>"  → 422 blocked, comment never saved
```

### What Gets Blocked vs. Allowed

|  Blocked |  Allowed |
|---|---|
| Racial, ethnic, religious slurs | Harsh criticism of content ("this is terrible") |
| Direct threats of violence | Strong negative opinions ("worst reel I've seen") |
| Targeted personal harassment | Constructive negative feedback |
| Sexually explicit content | Mild swearing not aimed at a person |
| Pure abuse with no substance ("go die") | Sarcasm and blunt reviews |

> **Design philosophy:** Comments attacking *content or ideas* are allowed. Comments attacking *a person* with slurs or pure abuse are blocked.

### Fail-Open vs. Fail-Closed

Comment moderation tries Groq first and Gemini as a fallback when configured. If all configured providers fail, moderation is **fail-open** and the comment is allowed through.

This is intentionally different from image moderation (which is fail-closed), because:
- A blocked image is already uploaded to Cloudinary and must be cleaned up — letting it through would be a harder rollback
- A blocked comment has no side effects if it slips through during an outage

| | Image Moderation | Comment Moderation |
|---|---|---|
| **Model** | Groq Qwen 3.6 27B → GPT-oss 20B, with Gemini fallback | Groq GPT-oss 20B, with Gemini fallback |
| **Stages** | 2 (vision describe + text classify) | 1 (direct text classify) |
| **When all providers fail** | Fail-closed (block upload) | Fail-open (allow comment) |
| **On block** | Delete image from Cloudinary + 422 | 422 only (nothing to delete) |
| **Applied to** | Posts & Reels (via `NewPostModal`) | Posts & Reels comments |

## 12. AI Context Recovery

Click **Explain Context** on a post or reel, or upload a meme, screenshot, or video from the sidebar or mobile header. AI explains its origin, references, jokes, sarcasm, slang, and typical usage, with supporting sources when available.

### How It Works

1. The authenticated frontend sends the selected post/reel ID or uploaded media to `POST /api/context/explain`, with an optional question.
2. Gemini analyzes the content and searches for relevant sources. Videos above 6 MB and existing video posts/reels use Gemini's Files API for full-video analysis, including dialogue and audio. Processing may take a few minutes.
3. If search is unavailable, full-video analysis can continue without web evidence. Model rotation and a second Gemini key, when configured, provide additional retries; the backup key receives its own video upload.
4. If full-video analysis is unavailable, the browser can supply three preview frames for Gemini or Groq. The result explicitly states that audio, dialogue, motion, and scenes between those frames were not analyzed.
5. The modal displays the explanation and supporting sources. Answers without web evidence are labeled as interpretations; unverified origins and current popularity remain uncertain.

### Supported Uploads and Retention

- **Images:** JPEG, PNG, or WebP, up to 6 MB.
- **Videos:** MP4, WebM, or MOV, up to 200 MB. Larger videos are sent as binary uploads rather than base64 JSON. Browser playback support is required for preview-frame fallback.
- **Retention:** Uploads are not published as posts. Temporary local video files are removed after analysis or failure, and Gemini file deletion is attempted; provider files otherwise expire automatically.
- **API inputs:** JSON accepts a `postId`, `reelId`, or `mediaDataURL`, plus an optional `question`. Larger videos use a raw video request body with the question in the query string. Frame fallback uses `fallbackFrames` and, for local uploads, `videoFramesOnly: true`.

---

## 13. Data Flow Diagrams

### Creating a Post

```mermaid
sequenceDiagram
    participant User
    participant Frontend
    participant Cloudinary
    participant Backend
    participant MongoDB
    participant Socket as Socket.IO

    User->>Frontend: Select image + caption
    Frontend->>Cloudinary: Direct upload (unsigned preset)
    Cloudinary-->>Frontend: imageURL (CDN URL)
    Frontend->>Backend: POST /api/posts\n{ imageURL, caption, username, photoURL }
    Backend->>MongoDB: Post.create(...)
    MongoDB-->>Backend: new Post document
    Backend->>Socket: io.to(followerUid).emit("new-post", post) [for each follower]
    Backend->>Socket: io.to(myUid).emit("new-post", post)
    Backend-->>Frontend: 201 Created
    Frontend->>Frontend: Prepend post to feed
```

### Liking a Post (Real-Time)

```mermaid
sequenceDiagram
    participant UserA as User A (liker)
    participant Backend
    participant MongoDB
    participant Socket as Socket.IO
    participant UserB as User B (post owner)

    UserA->>Backend: POST /api/posts/:id/like
    Backend->>MongoDB: Pull/addToSet uid in likes[]
    MongoDB-->>Backend: updated Post
    Backend->>Socket: io.emit("post-updated", { postId, likeCount, likes })
    Backend->>MongoDB: Notification.create({ type: "like" })
    Backend->>Socket: io.to(postOwnerUid).emit("notification", notif)
    Backend-->>UserA: { liked: true, likeCount }
    Socket-->>UserB: "notification" event → badge increment + sound
    Socket-->>UserA: "post-updated" → likeCount refresh on all open tabs
```

---

## 14. Component Tree

```
App
├── AuthPage (unauthenticated)
│   ├── Google Sign-In Button
│   └── Email/Password Form
│
└── Authenticated Layout
    ├── <nav> Sidebar (desktop)
    │   ├── Logo
    │   ├── NavItems (Home, Explore, Reels, Create, Notifications, Profile)
    │   ├── Dark Mode Toggle
    │   └── Logout Button
    ├── <nav> Bottom Nav (mobile)
    ├── <div> Mobile Header
    │
    ├── FeedPage [/]
    │   ├── Stories Strip
    │   └── PostCard[] (infinite scroll via useCursorPagination)
    │       ├── Avatar
    │       ├── Like (double-tap or button) / Comment / Save / Delete
    │       └── Comments Section (inline)
    │
    ├── ExplorePage [/explore]
    │   ├── User Search Bar
    │   └── PostCard[] (explore feed)
    │
    ├── ReelsPage [/reels]
    │   └── ReelCard[] (vertical snap scroll)
    │       ├── Video Player
    │       ├── Like / Comment buttons
    │       └── Comments Overlay
    │
    ├── ProfilePage [/profile/:uid]
    │   ├── Profile Header (avatar, stats, edit)
    │   ├── Follow / Unfollow Button
    │   ├── Followers / Following Modal
    │   ├── Posts Grid (cursor paginated)
    │   └── Reels Grid (cursor paginated)
    │
    ├── NotificationsPage [/notifications]
    │   └── Notification Item[] (like, comment, follow)
    │
    ├── RightPanel (desktop right sidebar)
    │   └── User Suggestion Cards
    │
    ├── NewPostModal (overlay)
    │   ├── Cloudinary Upload Widget
    │   ├── AI Caption Generator (Groq)
    │   └── Post Submit
    │
    ├── NewReelModal (overlay)
    │   ├── Video Upload (Cloudinary)
    │   └── Reel Submit
    │
    └── ChatbotCard (overlay — desktop panel / mobile fullscreen)
        ├── Chat Message List (user + bot bubbles)
        ├── Typing Indicator (animated dots)
        └── Textarea Input + Send Button
```

---

## Key Design Decisions

| Decision | Choice | Why |
|---|---|---|
| **Auth** | Firebase (not JWT self-managed) | Handles Google OAuth, token refresh, security automatically |
| **Media** | Cloudinary direct upload (client-side) | Keeps large binary data off the Express server |
| **Real-Time** | Socket.IO | Handles WebSocket + fallback, rooms, reconnection |
| **Pagination** | Cursor-based (not offset) | Stable pages on insert — no duplicate/missing items |
| **Feed Score** | Computed at query time (aggregation) | No need for background jobs; always fresh scores |
| **Stories TTL** | MongoDB TTL index on `createdAt` | Zero-maintenance 24h auto-deletion |
| **Routing** | React Router in `router.jsx` | Deep links, refresh and browser history |
| **AI Captions** | Groq vision model with Gemini fallback | Continues caption generation when the primary provider is unavailable |
| **Content Moderation** | Two-stage image pipeline (fail-closed) + single-stage comment pipeline (fail-open) | Images cleaned from Cloudinary on block; comments fail-open so outages don’t break commenting |
| **AI Chatbot** | Groq GPT-oss 20B with Gemini fallback | 20-message rolling context window; platform-aware system prompt |
| **Double-tap to Like** | `onClick` + 300ms tap gap (vs `onDoubleClick`) | Native `dblclick` doesn't fire on mobile touch — manual tap tracking works across all devices |
| **Socket Cleanup** | Named handler refs stored on socket object | `sock.off(event, handler)` requires the exact same reference; anonymous functions can't be removed, causing listener leaks |

---
