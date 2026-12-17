# Architecture changes

## 2026-12-16: favicon and link preview (branch feat/adding-genie, `built`, not yet deployed)
- Static files `favicon.png` and `og-image.jpg` in `frontend/public/`, plus icon and Open Graph tags in `index.html`. No data flow changes.
- Crawlers read the tags from the raw HTML, so `og:image` is an absolute URL. See CLAUDE.md Decisions Log (favicon and link preview).

## 2026-12-03: expired sessions deleted by the backend (branch feat/session-cleanup, not yet deployed)
- New `lib/sessionCleanup.js` and `deleteExpiredSessions` in `lib/sessionStore.js`; `POST /api/session/start` triggers a sweep at most once per 24h.
- Replaces the planned Firestore TTL policy, which requires billing. See CLAUDE.md Decisions Log (session cleanup).

## 2026-12-02: session history confirmed in production, TTL still planned
- No code change. `sessions/{nonce}` writes from `/guess` are `built` and verified live with `backend/check-sessions.js`. Expired docs are never deleted yet, so the TTL policy on `sessions.expiresAt` stays `planned` until the user enables it in the Firebase console. See CLAUDE.md Decisions Log (adaptability: expired sessions are deleted).

## 2026-11-09: game-over modal decoupled from gameStatus
- `gameMessage` state removed; the message is derived from `gameStatus` and `targetWord` in `GamePage`.
- New `showGameOver` flag, set by `Grid` 700ms after the `/guess` response, controls the modal. `gameStatus` no longer shows it.
- Why: the Firestore listener sets `gameStatus` before the `/guess` response, which showed a stale message and the modal before the tiles finished flipping. See CLAUDE.md Decisions Log (game-over timing).

## 2026-11-09: architecture folder created
- Initial diagrams for system overview, guess flow and data model; other flows still to add.
