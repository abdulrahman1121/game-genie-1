# Data flow

## 1. System overview (built, partial)

```mermaid
flowchart LR
  FE["Frontend<br/>React + Vite (gh-pages)"] -->|"HTTPS + X-Session-Token"| BE["Backend<br/>Express (Render)"]
  BE -->|"read/write"| FS[("Firestore")]
  FE -.->|"onSnapshot(games/gameId)"| FS
  BE --> OAI["OpenAI GPT-4o"]
  BE --> WA["WordsAPI"]
```

The frontend only talks to the backend for anything that costs money or needs a secret. The one direct
Firestore connection is the read-only `onSnapshot` listener in `App.jsx`, which mirrors the game doc
(status, hint, word length) into React state. That second path is why game state can change in the
browser before the HTTP response for the same guess arrives (see flow 2).

## 2. Guess and game over (built)

```mermaid
sequenceDiagram
  participant P as Player
  participant G as Grid
  participant A as App (Firestore listener)
  participant GP as GamePage
  participant B as Backend /guess
  participant F as Firestore

  P->>G: Enter
  G->>B: POST /guess
  B->>F: update games/{id} (guesses, status)
  F-->>A: snapshot (status = won/lost)
  A->>GP: gameStatus = won/lost (modal stays hidden)
  B->>F: transaction: append to sessions/{nonce}
  B-->>G: {feedback, status}
  G->>G: tiles flip (0.3s), keyboard recolors
  G->>GP: after 700ms: showGameOver = true
  GP->>P: game-over modal with message derived from gameStatus
```

What it shows and why:
- **Two sources can set `gameStatus`**: the Firestore listener (fires as soon as the backend writes the game doc) and the `/guess` response (arrives after the session-history transaction). The listener usually wins.
- **Message is derived, not stored**: `GamePage` computes the text from `gameStatus` and `targetWord` at render, so it cannot disagree with the status.
- **Modal visibility is its own flag** (`showGameOver`), set only by `Grid` after the response plus `GAME_OVER_DELAY_MS`. An early snapshot therefore cannot show the modal before the tiles finish.
- **Failure**: if `/guess` fails, `showGameOver` is never set, so the modal does not open; `Grid` logs the error and stays unlocked for a retry.

## 3. Firestore data model (built, partial)

```mermaid
erDiagram
  GAMES {
    string word
    array guesses "each {guess, feedback}"
    string status "active | won | lost"
    int guessCount
    timestamp updatedAt
  }
  SESSIONS {
    string nonce "doc id, from session token"
    array history "max 15 of {word, status, guesses}"
    timestamp expiresAt "equals token exp; sweep deletes after this"
  }
```

`games` is written by `/start` and `/guess`. `sessions` is written only when a game leaves `active`
(transaction, best effort) and deleted by the sweep in flow 4. Nothing else reads `sessions` yet (adaptive
word selection, step 5, is `planned`). Firestore TTL is not used: it requires billing.

## 4. Expired session cleanup (built on `feat/session-cleanup`, not yet deployed)

```mermaid
sequenceDiagram
  participant FE as Frontend (apiFetch)
  participant R as POST /api/session/start
  participant S as Sweeper (in memory)
  participant F as Firestore

  FE->>R: no valid token
  R-->>FE: {sessionToken, expiresAt}
  R->>S: maybeSweep() (not awaited)
  alt last sweep under 24h ago
    S->>S: do nothing
  else due
    loop up to 10 batches, until a batch has fewer than 500
      S->>F: query sessions where expiresAt <= now, limit 500
      S->>F: batch delete
    end
  end
  Note over S,F: on error: log, allow a retry after 1h
```

What it shows and why:
- **Triggered by token mints**, not a timer, so it runs only while the server is awake and in use. With no players there is no sweep, so deletion can be later than 24h.
- **The response is sent first**: a slow or failing sweep never delays or breaks session start.
- **A mint writes nothing to Firestore.** A `sessions` doc appears only when a game finishes.
- **Throttle is per server process** and resets on restart, which only causes an extra sweep.
