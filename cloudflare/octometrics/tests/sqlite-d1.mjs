import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";

/**
 * A D1 stand-in backed by REAL SQLite (node:sqlite, in memory), so statements such as the atomic INSERT...SELECT used for raid numbering
 * run as SQL, not as a re-implementation. Implements the parts of the D1 API the Worker uses: prepare().bind().run/first/all, batch().
 * It is a local emulation, not Cloudflare D1: transaction and replication behaviour on the real service is not exercised.
 */
export function sqliteD1(options = {}) {
  const db = new DatabaseSync(":memory:");
  const schema = options.schema ?? new URL("../schema.sql", import.meta.url);
  if (schema) db.exec(readFileSync(schema, "utf8"));
  const state = { statements: [], failNext: 0 };
  const wrap = (sql, args = []) => ({
    bind: (...next) => wrap(sql, next.map(v => (v === undefined ? null : v))),
    run: async () => { state.statements.push(sql); const r = db.prepare(sql).run(...args); return { success: true, meta: { changes: r.changes, last_row_id: Number(r.lastInsertRowid) } }; },
    first: async () => { state.statements.push(sql); return db.prepare(sql).get(...args) ?? null; },
    all: async () => { state.statements.push(sql); return { results: db.prepare(sql).all(...args).map(r => ({ ...r })) }; },
  });
  return {
    state,
    raw: db,
    prepare: sql => wrap(sql),
    batch: async statements => {
      db.exec("BEGIN");
      try {
        const out = [];
        for (const s of statements) out.push(await s.run());
        db.exec("COMMIT");
        return out;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    exec: async sql => { db.exec(sql); },
  };
}
