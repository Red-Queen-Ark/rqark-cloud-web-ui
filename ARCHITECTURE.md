# Architecture Overview

`rqark-cloud-web-ui` (MIT) is the console of the RQArk Ecology System. It is a Vue 3 single-page application that serves chat, agents, tasks, todos, workspace and management pages, is installable as a PWA, and is also bundled as a Wails 3 desktop client. In both cases the same frontend bundle talks to two backends — `rqark-data-cloud` (REST) and `rqark-agent-cloud` (REST + WebSocket) — through one origin under the paths `/api` and `/agent-api`.

## 1. Project Structure

```text
rqark-cloud-web-ui/
├── AGENTS.md, CONTRIBUTING.md, README.md, LICENSE, .env, index.html
├── package.json (+ bun.lock), go.mod, go.sum
├── vite.config.ts, vitest.config.ts, playwright.config.ts, eslint.config.js,
│   tsconfig.json, openapi-ts.config.ts, pwa-assets.config.js
├── main.go, apiproxy.go, settings.go, Taskfile.yml   # Wails 3 desktop shell
├── docker-compose.yml, docker-compose.production.yml,
│   nginx.conf.template, nginx.production.conf.template, docker/
├── .github/workflows/          # release.yml (ghcr images), desktop.yml (desktop builds)
├── .gitea/workflows/
├── build/                      # Wails packaging metadata and platform resources
├── e2e/, public/, scripts/, skills/   # tests, static assets, build scripts, repo-local skills
└── src/
    ├── api/                    # Generated OpenAPI client (do not edit)
    ├── api-client/             # Glue: runtime, fetchWithAuth, ASR, voice socket, workspace
    ├── components/             # Shared components + feature groups (Agent, Chat, Provider, ...)
    ├── composables/            # useChatSocket, useRecorder, useVoiceStream, ...
    ├── config/                 # runtime.ts and domain constants
    ├── css/, i18n/, types/, utils/, middleware/
    ├── layouts/                # BaseLayout, LangLayout, MainLayout, ManageLayout
    ├── pages/                  # Route screens; pages/manage for the admin console
    ├── routes/                 # routes.ts, middleware.ts (navigation guard)
    ├── stores/                 # Pinia stores: auth, theme, chat, project, workspace, ...
    └── App.vue, main.ts, style.css, pwa.ts, test-setup.ts
```

## 2. High-Level System Diagram

```text
                        +--------------------------------------------------+
                        |                 Browser / PWA                    |
                        |  Vue 3 SPA  (Pinia, vue-router, vue-i18n,        |
                        |  Tailwind CSS + DaisyUI, Chart.js, DOMPurify)    |
                        |  Service worker (vite-plugin-pwa, autoUpdate)    |
                        +-----------------------+--------------------------+
                                                | relative paths, same origin
                    +---------------------------+---------------------------+
                    |                                                       |
             /api  (REST, JSON)                             /agent-api  (REST + WS)
                    |                                                       |
+-------------------v------------------+          +-------------------------v-------------------+
|  rqark-data-cloud                    |          |  rqark-agent-cloud                      |
|  auth, sessions, agents, tasks,      |          |  /api/chat/ws/{session}, /api/asr,      |
|  todos, projects, usage, swagger     |          |  /api/voice/ws, /api/workspace/*        |
+--------------------------------------+          +-----------------------------------------+

How the same bundle reaches both backends:

  Dev        : Vite dev server (5173)  --/api--> data cloud (localhost:7302)
                                       --/agent-api--> agent cloud (localhost:8000, rewrite to /api, ws: true)

  Web (prod): nginx  --/api/--> ${DATA_CLOUD_URL}
                     --/agent-api/--> ${AGENT_CLOUD_URL}/api/  (Upgrade headers, 3600s read timeout)

  Desktop    : Wails asset server middleware
                 path /api or /agent-api
                   --> settings.server.json (apiBaseUrl, agentApiBaseUrl)
                   --> httputil.ReverseProxy (FlushInterval -1, idle body 60s)

Auth data flow:
  LoginPage -> POST /api/auth/login -> access_token + refresh_token
     -> authStore + localStorage key "rqark.auth.tokens" (storage events sync tabs)
     -> generated API client interceptor adds Authorization: Bearer
     -> 401 -> single-flight refresh (/api/auth/refresh) -> retry original request
```

## 3. Core Components

### 3.1 Frontend SPA (`src/`)

- **Description**: Vue 3 application written with `<script setup>` and TypeScript. Provides pages for login/register/forgot/reset password, home, chat (`/chat/:uuid`), settings, workspace, tasks, task details, task sessions, todos, and the management console under `/:lang/manage` (agents, agent defaults, providers, sessions, memory, agent state, skills, SOPS, API keys, usage, users, groups, settings). Every route is prefixed with the language (`/en/…`, `/zh-tw/…`). The guard redirects `/` to `/en`, sends signed-out visitors to login, and blocks `superuserOnly` routes for non-superusers.
- **Technologies**: Vue (with `<script setup>`), vue-router, Pinia + pinia-plugin-persistedstate, vue-i18n, Tailwind CSS with DaisyUI, Chart.js, marked + DOMPurify for markdown rendering, Vite.
- **Deployment**: Built to `dist/`. Served by nginx in containers, or embedded into the desktop binary via `go:embed all:dist`.

### 3.2 Generated REST API Client (`src/api/`)

- **Description**: Generated by `@hey-api/openapi-ts` from the data cloud Swagger document at `VITE_API_SPEC_URL` (default `http://localhost:7302/api/swagger.json`). The directory is wiped on each regeneration and must not be edited. The client is generated with `baseUrl: false`; the base URL is set at runtime from `src/config/runtime.ts`.
- **Technologies**: `@hey-api/openapi-ts`, `@hey-api/client-fetch`, `@hey-api/typescript`, `@hey-api/sdk`.
- **Deployment**: Regenerated locally with `bun run api-client`; committed as source.

### 3.3 API Client Glue (`src/api-client/`)

- **Description**: Hand-written code the generator cannot express:
  - `runtime.ts` — applies the base URL, adds the `Authorization` header interceptor, performs single-flight token refresh on 401 and retries the request (excluding `/auth/` paths), and calls `onSessionExpired` on invalid sessions.
  - `fetchWithAuth.ts` — `fetch` wrapper that attaches the bearer token and refreshes once on 401.
  - `asr.ts` — multipart `POST /agent-api/asr` transcription with a 90 s timeout, via XHR.
  - `voice-socket.ts` — voice WebSocket URL `/agent-api/voice/ws?token=…` and event types; close codes 4401/4408/4429.
  - `workspace.ts` — workspace list/complete/stat/file/archive/upload/mkdir/rename/delete calls against `/agent-api/workspace/*` with upload progress and optimistic `If-Unmodified-Since` writes.
  - `skills.ts`, `activeSessions.ts`, `error.ts`.
- **Technologies**: TypeScript, Fetch API, XMLHttpRequest, WebSocket.
- **Deployment**: Bundled into the SPA.

### 3.4 Runtime Configuration (`src/config/`)

- **Description**: `runtime.ts` derives the API and agent API base paths from `VITE_API_BASE_URL` (`/api`) and `VITE_AGENT_API_BASE_URL` (`/agent-api`) and detects the desktop build (`__DESKTOP_BUILD__` define or `_wails` on `window`). In desktop mode it loads/saves the backend addresses through the Wails `SettingsService`. `agentWsUrl()` builds WebSocket URLs, choosing `ws:`/`wss:` from the page protocol. Other modules hold domain constants: agent API URL, agent defaults/list, chat status, cron, limits, providers, sessions, session sources, sidebar, slash commands, tasks, workspace, splash screens, languages, project order, usage sources.
- **Technologies**: Vite `import.meta.env`, Wails runtime (`@wailsio/runtime`).
- **Deployment**: Inlined at build time.

### 3.5 State Management (`src/stores/`)

- **Description**: Pinia stores: `authStore` (access/refresh tokens read from `rqark.auth.tokens`, `login`, `register`, `fetchMe`, `restoreSession`, `updateProfile`, `changePassword`, `logout`, persists `user`), `chatStore`, `projectStore`, `workspaceStore`, `themeStore`, `languageStore`, `userConfigStore`, `alertStore`.
- **Technologies**: Pinia, pinia-plugin-persistedstate, localStorage.
- **Deployment**: Bundled into the SPA.

### 3.6 Chat & Voice Composables (`src/composables/`)

- **Description**: `useChatSocket` opens the chat WebSocket (`/agent-api/chat/ws/{session uuid}`), merges replayed history with the streaming turn, keeps a pending turn draft, reconnects with backoff and handles token renewal and close codes 4401/4403. `useVoiceStream`, `useRecorder`, `useSpeechAvailability` handle microphone capture and the voice socket (worklet from `public/voice-pcm.worklet.js`). Others: `useStickyScroll`, `useSmooth`, `useAnimation`, `usePingStatus`, `useSkillList`, `useSopList`, `useUserConfigSync`, `useVisualViewportInsets`, `useApiError`, `useLanguage`.
- **Technologies**: Vue Composition API, WebSocket, Web Audio API, MediaRecorder.
- **Deployment**: Bundled into the SPA.

### 3.7 Auth & Session Utilities (`src/utils/authSession.ts`, `src/middleware/auth.ts`)

- **Description**: Shared token storage under `rqark.auth.tokens` with legacy `authStore` migration. A cross-tab "lease" lock in localStorage (or `navigator.locks` when available) ensures only one tab performs a token refresh; storage events let other tabs adopt rotated tokens. `middleware/auth.ts` provides `isLoggedIn()` for the router guard.
- **Technologies**: Web Storage API, StorageEvent, Web Locks API.
- **Deployment**: Bundled into the SPA.

### 3.8 PWA Layer

- **Description**: `vite-plugin-pwa` with `registerType: 'autoUpdate'`, precaching `**/*.{js,css,html,svg,png,ico,woff2,webmanifest}` (excluding apple-splash), 2 MB max file size. `src/pwa.ts` registers the service worker (only when not desktop) and checks for updates every 60 s and on focus/visibility change. The manifest is built from `VITE_APP_NAME` and `VITE_APP_DESCRIPTION` (display `standalone`, theme `#ffffff`, background `#141414`, lang `en`). Disabled in desktop builds.
- **Technologies**: vite-plugin-pwa, Workbox, `@vite-pwa/assets-generator`.
- **Deployment**: Emitted into `dist/` alongside the app.

### 3.9 Desktop Shell (Go / Wails 3)

- **Description**:
  - `main.go` — creates a Wails 3 application (name `RqArk Cloud Desktop`), registers `SettingsService`, embeds `dist` with `//go:embed all:dist`, applies `apiProxyMiddleware` to the asset server, opens a 1280×840 window (min 900×600) at `/`.
  - `apiproxy.go` — reverse proxy for `/api` and `/agent-api` to the addresses in settings; one cached `httputil.ReverseProxy` per base+prefix; `FlushInterval: -1` for SSE streaming; dial timeout 30 s, header timeout 10 min, idle-body timeout 60 s; path prefix is replaced by the target path.
  - `settings.go` — reads/writes `rqark-cloud-desktop/server.json` under the user config directory (mode 0600); defaults `http://localhost:7302/api` and `http://localhost:8000/api`; exposes `Load`/`Save` to the frontend via Wails bindings.
  - `Taskfile.yml` — builds the frontend with `DESKTOP_BUILD=true` then the Go binary (`CGO_ENABLED=0`, `-trimpath -ldflags "-s -w"`, plus `-H windowsgui` on Windows); output `bin/rqark-cloud-desktop`.
- **Technologies**: Go, Wails 3, `@wailsio/runtime`.
- **Deployment**: Native binaries built locally (`bun run desktop:build`, `bun run desktop:build:windows`) or in the GitHub `Desktop` workflow (Windows amd64 `.exe`, macOS arm64 `.app` tarball attached to a release).

### 3.10 Container / nginx Layer

- **Description**: Multi-stage images. Stage 1 (`oven/bun`) installs with `bun install --frozen-lockfile` and builds with fixed `VITE_APP_NAME`, `VITE_APP_DESCRIPTION`, `VITE_API_BASE_URL=/api`, `VITE_AGENT_API_BASE_URL=/agent-api`. Stage 2 (`nginx` alpine image) copies `dist/` to `/www` and the conf template to `/etc/nginx/templates/default.conf.template`, which nginx's entrypoint renders with `envsubst` using `DATA_CLOUD_URL` and `AGENT_CLOUD_URL` (dev defaults: `http://host.docker.internal:7302` / `:8000`; production defaults: `http://server:7302` / `http://agent-cloud:8000`).
- **Technologies**: Docker, nginx, envsubst templates.
- **Deployment**: Development via `docker compose up -d` (port 80). Production via `docker compose -f docker-compose.production.yml up -d` (port 7778, external network `rqark-project`).

## 4. Data Stores

- **Browser localStorage**: `rqark.auth.tokens` (access + refresh tokens, shared across tabs); `rqark.auth.refresh-lock` (cross-tab refresh lease); legacy `authStore` (migrated). Pinia-persisted state covers only `authStore` (`user`), `themeStore` (`family`, `mode`), `languageStore`, `chatStore` (`sessionDrafts`), `workspaceStore` (`path`, `showHidden`, `viewMode`) and `alertStore`; `userConfigStore` is not persisted. Exact keys beyond these are defined in the stores.
- **IndexedDB / Cache Storage**: service-worker precache via Workbox (web builds only).
- **Desktop settings file**: `server.json` in the OS user config directory under `rqark-cloud-desktop/`, containing `apiBaseUrl` and `agentApiBaseUrl` (written with 0600 permissions).
- **Backend data**: owned by `rqark-data-cloud` (accounts, groups, API keys, sessions, agents, tasks, todos, projects/project data, usage) and `rqark-agent-cloud` (chat sessions, workspace files, ASR/voice). This repository stores no server-side data.

## 5. External Integrations / APIs

- **rqark-data-cloud REST API** — consumed under `/api`: auth (`/auth/login`, `/auth/register`, `/auth/refresh`), `/users/me`, skill/SOP lists, sessions, agents, agent defaults, providers/models, tasks, todos, projects, usage, API keys, users, groups. Generated client from its Swagger document (`/api/swagger.json`). Workspace endpoints are not part of this API; they live on `rqark-agent-cloud` under `/workspace/*`.
- **rqark-agent-cloud** — consumed under `/agent-api` (mapped to the service's `/api` prefix): chat WebSocket `/chat/ws/{session uuid}`, voice WebSocket `/voice/ws`, ASR `POST /asr`, workspace file operations `/workspace/*`.
- **Wails runtime bindings (desktop)** — `main.SettingsService.Load` and `main.SettingsService.Save`.
- **OS integrations** — Tailwind/DaisyUI only affect the UI; no third-party analytics or telemetry integrations are present in the repository.
- **Registry** — `ghcr.io` for release images (GitHub Actions).

## 6. Deployment & Infrastructure

- **Cloud provider**: Not specified in the repository (TBD). Container images are published to GitHub Container Registry (`ghcr.io/<owner>/<repo>`) and run on a Docker host; the production compose joins an external Docker network named `rqark-project`.
- **CI/CD**:
  - `.github/workflows/release.yml` — triggered on `v*` tags or manual dispatch from a tag; builds `docker/dockerfile.production` for `linux/amd64` and `linux/arm64` with buildx/QEMU, pushes by digest, then merges into a manifest list tagged `{{version}}` and `{{major}}.{{minor}}`.
  - `.github/workflows/desktop.yml` — manual dispatch; creates a pre-release tag `desktop-<UTC date><time>-<sha7>` (or uses the given tag) and attaches `rqark-cloud-desktop.exe` (Windows amd64) and `rqark-cloud-desktop-macos-arm64.tar.gz` (macOS arm64, built and ad-hoc signed by `scripts/package-app.sh`).
  - There is no CI test workflow; `CONTRIBUTING.md` and `AGENTS.md` require running lint, format, tests and build locally before pushing. `.gitea/workflows/` is empty.
- **Web runtime**: nginx in the container, serving `dist` with SPA fallback (`try_files $uri $uri/ /index.html`), gzip, 30-day caching for assets, `no-store` for `index.html`, `/sw.js` and `/manifest.webmanifest`, proxy to the two backends (WebSocket upgrade on `/agent-api/`, 3600 s read timeout).
- **Desktop distribution**: GitHub Releases produced by the Desktop workflow; built binaries land in `bin/`.
- **Monitoring**: Not present in this repository (TBD).

## 7. Security Considerations

- **Authentication**: JWT bearer tokens (access + refresh) issued by `rqark-data-cloud` via `/api/auth/login`; stored in localStorage (`rqark.auth.tokens`). Tokens are attached as `Authorization: Bearer` by the generated client interceptor and `fetchWithAuth`. The WebSocket carries the token (the voice socket passes it as the `token` query parameter); 401/4401 trigger refresh or session expiry. A cross-tab lock prevents concurrent refresh token rotation.
- **Authorization**: Client-side route guard (`src/routes/middleware.ts`) denies non-public routes without a session and blocks `superuserOnly` routes (`manage/users`, `manage/groups`) unless `user.is_superuser` is true, showing a `FORBIDDEN` alert. Server-side enforcement is the responsibility of the backends.
- **Data encryption**: TLS is not configured in the repo; nginx listens on port 80 and the config comments note that the socket upgrades to `wss` when placed behind TLS. Encryption in transit is expected from the surrounding ingress/proxy (TBD). Tokens rest in browser localStorage.
- **Rendering safety**: markdown is rendered with `marked` and sanitized with `DOMPurify` (`src/utils/markdown.ts`).
- **HTTP headers (nginx)**: `X-Frame-Options: SAMEORIGIN`, `X-XSS-Protection: 1; mode=block`, `X-Content-Type-Options: nosniff`; hidden files (`location ~ /\.`) denied; `client_max_body_size 100M`.
- **Desktop proxy**: backend addresses must have a scheme and host, otherwise the proxy returns 502; settings file is written with mode 0600; proxy timeouts bound dead backends and idle streams.
- **Key/secret handling**: no secrets are stored in the repository; `.env` contains only non-secret build inputs. GitHub workflows use the default `GITHUB_TOKEN`.

## 8. Development & Testing Environment

- **Local setup**: Bun is required (`bun install`, `bun run dev`). Vite serves on `http://localhost:5173` and proxies `/api` to `http://localhost:7302` and `/agent-api` (with WebSocket and rewrite to `/api`) to `http://localhost:8000`. Backends must be running for the app to pass login. Requires Go and the Wails 3 CLI for desktop builds. Committed `.env` holds the `VITE_*` defaults.
- **Testing frameworks**:
  - Vitest with jsdom, setup file `src/test-setup.ts`, globals enabled, excludes `e2e/**`; specs are co-located (`*.spec.ts` next to source). Run with `bun run test` (`--run` for single pass).
  - Playwright in `e2e/` against chromium, firefox and webkit; `webServer` runs `bun dev` on port 5173; specs use a mocked backend (`e2e/support/mock-backend.ts`, fixtures).
  - Go tests: `apiproxy_test.go`, run with `task test:go` or `go test .`.
- **Code quality tools**: ESLint flat config with typescript-eslint strict/stylistic and `eslint-plugin-vue` recommended-error plus extra rules; Prettier (`.prettierrc`, `.prettierignore`); `vue-tsc` type-check as part of `bun run build`; TypeScript strict with `noUnusedLocals`, `noUnusedParameters`, `erasableSyntaxOnly`, `verbatimModuleSyntax`. `AGENTS.md` mandates DaisyUI semantic classes before raw Tailwind, bun instead of npm/pnpm/yarn, and no code annotations; skills `skills/bug-fix` and `skills/verify-web-ui` describe agent workflows.

## 9. Future Considerations / Roadmap

No roadmap is recorded in the repository. Observed points of note:

- Per `CONTRIBUTING.md`, releases carry the pre-release flag until the package reaches `1.0.0`.
- CI has no automated test workflow; tests are run locally before pushing.
- TLS termination and monitoring are not part of this repository and are TBD.
- `openapi-ts.config.ts` regenerates `src/api` from the live Swagger document, so backend API changes flow into this repo through regeneration.

## 10. Project Identification

- **Project Name**: rqark-cloud-web-ui (display name: RqArk Cloud; desktop product: RqArk Cloud Desktop)
- **Primary Contact/Team**: RedQueenArk (package author `RedQueenArk`; Wails metadata companyName `Carhyme`). Maintainer contact: TBD
- **License**: MIT

## 11. Glossary / Acronyms

- **RQArk / RQArk Ecology System**: The umbrella project (Red Queen Ark) this console belongs to.
- **Data cloud (`rqark-data-cloud`)**: Go + Postgres account and data service; serves `/api` and the Swagger document.
- **Agent cloud (`rqark-agent-cloud`)**: HTTP and WebSocket service over `rqark-app`; serves chat, ASR, voice and workspace endpoints, reached through `/agent-api`.
- **rqark-core / rqark-app**: Stateless agent engine and stateful engine layer that run behind the agent cloud; used here only indirectly.
- **PWA**: Progressive Web App; installable web build with a Workbox service worker.
- **Wails 3**: Go framework that wraps the web bundle in a native desktop window and provides Go↔JS bindings.
- **SPA**: Single-page application.
- **SSE**: Server-sent events; streamed chat responses passed through with buffering disabled.
- **ASR**: Automatic Speech Recognition (`/agent-api/asr`).
- **Voice WS**: Voice WebSocket (`/agent-api/voice/ws`) with ready/wake/final/error events.
- **OpenAPI / Swagger**: The data cloud's API specification used to generate `src/api`.
- **Pinia**: Vue state management library.
- **DaisyUI / Tailwind CSS**: Component class library and utility CSS framework used for styling.
- **superuser**: A user with `is_superuser` true, permitted to access the `superuserOnly` management routes.
- **Workspace**: The per-user file area managed through `/agent-api/workspace/*`.
