const Database = require('better-sqlite3');
const db = new Database('trades.sqlite');
db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS sellers (
  user_id TEXT PRIMARY KEY,
  mc_username TEXT NOT NULL,
  edition TEXT NOT NULL CHECK(edition IN ('Java','Bedrock')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  mc_username TEXT NOT NULL,
  description TEXT NOT NULL,
  amount_label TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending Verification',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`);

module.exports = {
  db,
  getSeller: id => db.prepare('SELECT * FROM sellers WHERE user_id=?').get(id),
  saveSeller: (id, name, edition) => db.prepare(`
    INSERT INTO sellers(user_id,mc_username,edition) VALUES(?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET mc_username=excluded.mc_username, edition=excluded.edition
  `).run(id, name, edition),
  createOrder: (id, mc, desc, amount) =>
    db.prepare('INSERT INTO orders(user_id,mc_username,description,amount_label) VALUES(?,?,?,?)')
      .run(id, mc, desc, amount).lastInsertRowid,
  getOrder: id => db.prepare('SELECT * FROM orders WHERE id=?').get(id),
  listOrders: id => db.prepare('SELECT * FROM orders WHERE user_id=? ORDER BY id DESC LIMIT 15').all(id),
  updateStatus: (id, status) => db.prepare('UPDATE orders SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(status,id)
};