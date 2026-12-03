const { createSessionSweeper, SWEEP_INTERVAL_MS, RETRY_AFTER_FAILURE_MS, MAX_BATCHES_PER_SWEEP } = require('./sessionCleanup');
const { SWEEP_BATCH_SIZE } = require('./sessionStore');

// A db whose sweep query always returns `perCall` docs (or throws), with a clock we control.
function setup({ perCall = 0, fail = false } = {}) {
  let t = 1_000_000;
  let queries = 0;
  const db = {
    collection: () => ({
      where: () => ({
        limit: () => ({
          get: async () => {
            queries++;
            if (fail) throw new Error('boom');
            const docs = Array.from({ length: perCall }, (_, i) => ({ ref: { path: `sessions/${i}` } }));
            return { empty: docs.length === 0, size: docs.length, docs };
          },
        }),
      }),
    }),
    batch: () => ({ delete: () => {}, commit: async () => {} }),
  };
  const log = { log: vi.fn(), error: vi.fn() };
  return {
    sweep: createSessionSweeper(db, { now: () => t, log }),
    log,
    queries: () => queries,
    advance: (ms) => { t += ms; },
  };
}

describe('createSessionSweeper', () => {
  it('sweeps on the first call and then at most once per 24 hours', async () => {
    const s = setup();
    await s.sweep();
    await s.sweep();
    expect(s.queries()).toBe(1);
    s.advance(SWEEP_INTERVAL_MS - 1);
    await s.sweep();
    expect(s.queries()).toBe(1);
    s.advance(1);
    await s.sweep();
    expect(s.queries()).toBe(2);
  });

  it('lets only one of two simultaneous calls sweep', async () => {
    const s = setup();
    await Promise.all([s.sweep(), s.sweep()]);
    expect(s.queries()).toBe(1);
  });

  it('logs the failure, does not throw, and retries after an hour instead of a day', async () => {
    const s = setup({ fail: true });
    await expect(s.sweep()).resolves.toBeUndefined();
    expect(s.log.error).toHaveBeenCalledTimes(1);
    s.advance(RETRY_AFTER_FAILURE_MS - 1);
    await s.sweep();
    expect(s.queries()).toBe(1);
    s.advance(1);
    await s.sweep();
    expect(s.queries()).toBe(2);
  });

  it('keeps going while batches are full, but stops after the per-sweep cap', async () => {
    const s = setup({ perCall: SWEEP_BATCH_SIZE });
    await s.sweep();
    expect(s.queries()).toBe(MAX_BATCHES_PER_SWEEP);
  });
});
