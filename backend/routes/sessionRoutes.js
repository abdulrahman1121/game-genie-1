const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const { createSessionToken, SESSION_DURATION_MS } = require('../lib/sessionToken');
const { createSessionSweeper } = require('../lib/sessionCleanup');
const { db } = require('../firebase');

// One sweeper per server process, so its "once per 24 hours" memory is shared by all requests.
const maybeSweepExpiredSessions = createSessionSweeper(db);

// Backstops the per-session usage caps: without this, someone could bypass those caps simply
// by minting a fresh token whenever the old one's limits were reached. Window matches the
// token's own lifetime so this reads as "N tokens per session-length window, per IP."
const sessionStartLimiter = rateLimit({
  windowMs: SESSION_DURATION_MS, // 45 minutes
  limit: 30, // 30 new session tokens per IP per window
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many session requests from this IP, please try again later.' },
});

router.post('/start', sessionStartLimiter, (req, res) => {
  const { token, expiresAt } = createSessionToken();
  res.json({ sessionToken: token, expiresAt });
  // Not awaited: the player never waits for cleanup. The sweeper catches its own errors.
  maybeSweepExpiredSessions();
});

module.exports = router;
