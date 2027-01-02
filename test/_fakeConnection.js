// Minimal fake DB connection for Layer-1 tests (see docs/audits/Fable_Audit_2026-07.md 4.5).
// Scripts a queue of results: each call to execute() shifts the next entry off the
// queue and returns it as `[rows]`, matching mysql2/promise's execute() return shape.
// Unlike the real pool, this fake has no query-matching — tests must enqueue results
// in the exact order the function under test issues its queries. Read the function's
// source before writing a test to get the order right.

import { readConfigFileEntries } from '../sync-config.js';

export function makeFakeConnection(resultQueue) {
  const queue = [...resultQueue];
  const calls = [];
  return {
    calls,
    async execute(sql, params) {
      calls.push({ sql, params });
      if (queue.length === 0) {
        throw new Error(`makeFakeConnection: execute() called but result queue is empty (call #${calls.length}, sql: ${sql.slice(0, 80)}...)`);
      }
      const next = queue.shift();
      return [next];
    },
  };
}

/**
 * A fake pool that answers by query instead of by order, for tests that run a whole flow. Each
 * route is [pattern, rows] or [pattern, params => rows], and the first pattern found in the SQL
 * wins. Config lookups are answered from the shipped db/config_files, so a key the code reads and
 * nobody added fails the test. `getConnection()` returns the same fake, with its transaction calls
 * recorded in `calls` as { sql: 'BEGIN' } and so on.
 */
export function makeRoutedConnection(routes) {
  const calls = [];
  const txnCall = name => async () => { calls.push({ sql: name, params: [] }); };
  const conn = {
    calls,
    async execute(sql, params = []) {
      if (/FROM config\b/.test(sql)) {
        const config = shippedConfig();
        const keys = params.filter(p => /^[a-z]/i.test(p));
        return [keys.map(k => {
          if (!(k in config)) throw new Error(`config key '${k}' is not in db/config_files`);
          return { config_key: k, config_value: config[k], guild_id: 1 };
        })];
      }
      calls.push({ sql, params });
      const route = routes.find(([pattern]) => pattern.test(sql));
      if (!route) throw new Error(`makeRoutedConnection: no route for: ${sql.slice(0, 160)}`);
      return [typeof route[1] === 'function' ? route[1](params) : route[1]];
    },
    beginTransaction: txnCall('BEGIN'),
    commit: txnCall('COMMIT'),
    rollback: txnCall('ROLLBACK'),
    release() {},
    async getConnection() { return conn; },
  };
  return conn;
}

let cachedConfig = null;
/** Every key and value in db/config_files, as the config sync stores them. */
export function shippedConfig() {
  cachedConfig ??= Object.fromEntries([...readConfigFileEntries().values()].flat().map(e => [e.config_key, e.config_value]));
  return cachedConfig;
}
