// Node 24. Run the exact Android DDL against a real SQLite file in a temporary directory.
// This does not emulate Android Keystore or CameraX.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const source = fs.readFileSync(
  path.join(
    __dirname,
    '../android/app/src/main/java/com/sitetracestation/StationDatabase.java',
  ),
  'utf8',
);
const schema = [
  ...source.replace(/"\s*\+\s*"/g, '').matchAll(/"(CREATE TABLE [^"]+)"/g),
].map(m => m[1]);
assert.equal(schema.length, 2);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'station-'));
const file = path.join(tmp, 'local.db');
let db = new DatabaseSync(file);
try {
  for (const ddl of schema) db.exec(ddl);
  const save = (id, slot) =>
    db
      .prepare('INSERT INTO frames(attempt,slot,utc,jpeg) VALUES(?,?,?,?)')
      .run(
        id,
        slot,
        1700000000000 + 5000 * slot,
        Buffer.from([255, 216, slot, 255, 217]),
      );
  db.prepare('INSERT INTO station(id,state) VALUES(1,?)').run(
    Buffer.from('snapshot'),
  );
  for (let slot = 0; slot < 5; slot++) save('A', slot);
  save('B', 0);
  assert.throws(() => save('A', 0), /UNIQUE/);
  assert.throws(() => save('A', 5), /CHECK/);
  db.close();
  db = new DatabaseSync(file);
  const rows = db
    .prepare('SELECT slot,utc,jpeg FROM frames WHERE attempt=? ORDER BY slot')
    .all('A');
  assert.deepEqual(
    rows.map(r => r.slot),
    [0, 1, 2, 3, 4],
  );
  assert.deepEqual(
    rows.map(r => r.jpeg[2]),
    [0, 1, 2, 3, 4],
  );
  assert.equal(rows[4].utc - rows[0].utc, 20000);
  assert.equal(
    Buffer.from(
      db.prepare('SELECT state FROM station WHERE id=1').get().state,
    ).toString(),
    'snapshot',
  );
  db.prepare('DELETE FROM frames WHERE attempt=?').run('A');
  assert.equal(db.prepare('SELECT attempt FROM frames').get().attempt, 'B');
  console.log(
    'PASS SQLite persistence, slot bounds, uniqueness, time order and attempt-specific cleanup',
  );
} finally {
  db.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
