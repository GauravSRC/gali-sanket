# Architecture

```mermaid
flowchart LR
  R[Resident] --> P[React PWA]
  S[Supervisor] --> P
  I[Inspector] --> P
  P <--> D[(Scoped IndexedDB)]
  P <--> W[Planner worker]
  W --> T[TypeScript planner]
  E[Node simulator] --> T
  P --> C[Optional ONNX worker]
  K[Kaggle ZIP] --> V[Contract and browser canaries]
  V --> B[Owner channel or static bundle]
  B --> C
  D --> Q[Manual sync]
  Q --> A[Supabase Auth and RPC]
  A --> G[(Postgres RLS)]
  A --> M[Private storage]
  P --> N[Optional interpret endpoint]
  N --> G
  N --> L[Gemini]
```

The repo root contains npm workspaces. The app and workers live in apps/web. The domain and planner are pure TypeScript packages. Shared interface primitives are simple local components and CSS. The schematic is lazy SVG for deterministic offline rendering without tiles or WebGL. Vite builds from apps/web to root dist. No Python runs on Vercel. The service worker precaches application code, fonts, demo graph and the simulation registry. Model and inference bytes are fetched on demand. Auth, signed links and APIs have no runtime service-worker caching rule.

The demo uses no backend. It starts from seeded issue clusters and projects local activities ordered by revision. A write transaction checks the expected revision before appending to IndexedDB. A connected workspace starts with the illustrative skeleton and no complaints or prior age. The assigned membership controls database access. Local stores are keyed by user and workspace. An authenticated operation enters pending, then sending. Startup converts interrupted sends to retryable. Sync reserves an object path for edited photos, uploads without overwrite, submits a revision-checked event, then pulls activities in pages. The server serializes writes per workspace and returns the same event on repeat operation IDs. A receipt is accepted only after media exists. Retryable, permanent and conflict states remain in Settings. Resolve stale changes by inspecting the latest record and entering a new explicit decision. Existing conflicted entries remain visible as history.

Only the owner creates memberships and publishes a workspace's model. The generated UUID binds publication to a specific channel. A public reader gets the active digest and corresponding ZIP. Private evidence lives separately. Publication is a pointer update after owner validation, with previous retained for rollback. Author trust and review remain essential. The inference worker runs the raw heads and decoder with single-thread WASM. No physical inspection or severity is inferred.

The optional text endpoint handles small structured proposals only. It checks the user token, requests an atomic daily and concurrent reservation for each attempt, and validates the response against the original description. The SQL cap is at most 50 per database day, eight per user, two simultaneous globally and one per user. Each request ID and attempt is unique. Explicit releases and 30-second expiries bound ordinary failures. The endpoint uses a stricter environment cap if set and makes no provider request on missing auth, configuration or reservation. Storage, login and live provider calls require their own integration tests.

## Model lifecycle

The static build requests a no-store pointer and validates a bounded, flat ZIP against its SHA-256, directory, CRC, internal digests and schema. Only the verified static release occupies the single IndexedDB model slot. A different digest invalidates the slot. Private rollback requests use authenticated channel storage. Local ZIP previews never become the active model. Model bytes and WASM stay outside shell precaching.

An edited image is orientation-corrected in the document, then bounded RGBA pixels are transferred to a disposable worker. That worker checks the synthetic reference, RGB conversion, raw heads and distinct decoded matches before returning suggestions. Cancellation, navigation, stale channel changes and exceptions cannot record empty predictions. A successful image can still have no candidates above the cutoffs. Either way the manual checklist remains authoritative.
