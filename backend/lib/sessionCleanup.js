// Deletes expired session docs by itself, at most once per 24 hours, without a timer: it is
// triggered by session starts, so it only runs while someone is playing and the server is awake.
const { deleteExpiredSessions, SWEEP_BATCH_SIZE } = require('./sessionStore');

const SWEEP_INTERVAL_MS = 24 * 60 * 60 * 1000;
const RETRY_AFTER_FAILURE_MS = 60 * 60 * 1000;
const MAX_BATCHES_PER_SWEEP = 10; // caps one sweep at 5,000 docs; a bigger backlog continues next time

function createSessionSweeper(db, { now = Date.now, log = console } = {}) {
  let nextAllowedAt = 0;
  return async function maybeSweep() {
    if (now() < nextAllowedAt) return;
    // Claim the slot before the first await so two session starts in the same moment cannot
    // both sweep.
    nextAllowedAt = now() + SWEEP_INTERVAL_MS;
    try {
      let total = 0;
      for (let i = 0; i < MAX_BATCHES_PER_SWEEP; i++) {
        const deleted = await deleteExpiredSessions(db, now());
        total += deleted;
        if (deleted < SWEEP_BATCH_SIZE) break;
      }
      log.log(`session sweep: deleted ${total} expired docs`);
    } catch (err) {
      nextAllowedAt = now() + RETRY_AFTER_FAILURE_MS;
      log.error('session sweep failed:', err.message);
    }
  };
}

module.exports = { createSessionSweeper, SWEEP_INTERVAL_MS, RETRY_AFTER_FAILURE_MS, MAX_BATCHES_PER_SWEEP };