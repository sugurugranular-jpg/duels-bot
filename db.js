const Database = require('better-sqlite3');
const path = require('path');

const db = new Database(path.join(__dirname, 'data.db'));

db.exec(`
  CREATE TABLE IF NOT EXISTS members (
    uuid TEXT PRIMARY KEY,
    ign TEXT NOT NULL,
    discord_id TEXT NOT NULL,
    added_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    uuid TEXT NOT NULL,
    ts INTEGER NOT NULL,
    game TEXT NOT NULL,
    wins INTEGER DEFAULT 0,
    losses INTEGER DEFAULT 0,
    kills INTEGER DEFAULT 0,
    deaths INTEGER DEFAULT 0,
    streak INTEGER DEFAULT 0,
    raw TEXT
  );

  CREATE TABLE IF NOT EXISTS uuid_cache (
    ign TEXT PRIMARY KEY,
    uuid TEXT NOT NULL,
    discord_ign TEXT,
    cached_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_snap_uuid_ts ON snapshots(uuid, ts);
  CREATE INDEX IF NOT EXISTS idx_snap_uuid_game_ts ON snapshots(uuid, game, ts);
`);

function registerMember(uuid, ign, discordId) {
  const stmt = db.prepare('INSERT OR IGNORE INTO members (uuid, ign, discord_id, added_at) VALUES (?, ?, ?, ?)');
  return stmt.run(uuid, ign, discordId, Date.now());
}

function unregisterMember(uuid) {
  const stmt = db.prepare('DELETE FROM members WHERE uuid = ?');
  return stmt.run(uuid);
}

function isTracked(uuid) {
  const stmt = db.prepare('SELECT 1 FROM members WHERE uuid = ?');
  return stmt.get(uuid) !== undefined;
}

function getAllMembers() {
  return db.prepare('SELECT * FROM members').all();
}

function saveSnapshot(uuid, ts, game, wins, losses, kills, deaths, streak, raw) {
  const stmt = db.prepare(`INSERT INTO snapshots (uuid, ts, game, wins, losses, kills, deaths, streak, raw)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  return stmt.run(uuid, ts, game, wins, losses, kills, deaths, streak, raw);
}

function getLatestSnapshot(uuid, game) {
  return db.prepare('SELECT * FROM snapshots WHERE uuid = ? AND game = ? ORDER BY ts DESC LIMIT 1')
             .get(uuid, game);
}

function getHistory(uuid, game, limit = 30) {
  return db.prepare('SELECT ts, wins, losses, kills, deaths, streak FROM snapshots WHERE uuid = ? AND game = ? ORDER BY ts DESC LIMIT ?')
           .all(uuid, game, limit);
}

function cacheUuid(ign, uuid, discord_ign) {
  const stmt = db.prepare('INSERT OR REPLACE INTO uuid_cache (ign, uuid, discord_ign, cached_at) VALUES (?, ?, ?, ?)');
  return stmt.run(ign.toLowerCase(), uuid, discord_ign, Date.now());
}

function getUuidCache(ign) {
  return db.prepare('SELECT * FROM uuid_cache WHERE ign = ?').get(ign.toLowerCase());
}

module.exports = {
  db, registerMember, unregisterMember, isTracked, getAllMembers,
  saveSnapshot, getLatestSnapshot, getHistory, cacheUuid, getUuidCache
};