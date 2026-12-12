// Database initialization script
// Run with: node src/db/init.js
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

// Walk up from __dirname to find project root
let dir = __dirname;
while (dir !== '/') {
  if (fs.existsSync(path.join(dir, 'package.json'))) break;
  dir = path.dirname(dir);
}
const DB_PATH = path.join(dir, 'data', 'dashboard.db');

// Ensure data directory exists
const dataDir = path.dirname(DB_PATH);
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');

console.log('🗄️ Initializing database at:', DB_PATH);

// === TODOS ===
db.exec(`
  CREATE TABLE IF NOT EXISTS todos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'in_progress', 'done', 'archived')),
    priority TEXT DEFAULT 'medium' CHECK(priority IN ('low', 'medium', 'high', 'urgent')),
    project_id INTEGER,
    due_date TEXT,
    reminder_date TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now')),
    completed_at TEXT,
    FOREIGN KEY (project_id) REFERENCES projects(id)
  )
`);

// === PROJECTS ===
db.exec(`
  CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    status TEXT DEFAULT 'active' CHECK(status IN ('active', 'paused', 'completed', 'archived')),
    category TEXT DEFAULT 'general',
    progress INTEGER DEFAULT 0 CHECK(progress >= 0 AND progress <= 100),
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  )
`);

// === SESSION LOGS ===
db.exec(`
  CREATE TABLE IF NOT EXISTS session_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    content TEXT DEFAULT '',
    source TEXT DEFAULT 'manual',
    tags TEXT DEFAULT '[]',
    created_at TEXT DEFAULT (datetime('now'))
  )
`);

// === AION MARKET DATA ===
db.exec(`
  CREATE TABLE IF NOT EXISTS aion_market_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_name TEXT NOT NULL UNIQUE,
    buy_price REAL,
    sell_price REAL,
    volume INTEGER DEFAULT 0,
    trend TEXT DEFAULT 'stable' CHECK(trend IN ('up', 'down', 'stable')),
    signal TEXT DEFAULT 'none' CHECK(signal IN ('buy', 'sell', 'hold', 'none')),
    signal_strength INTEGER DEFAULT 0,
    last_updated TEXT DEFAULT (datetime('now'))
  )
`);

// === SERVER STATUS HISTORY ===
db.exec(`
  CREATE TABLE IF NOT EXISTS server_status (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    service_name TEXT NOT NULL,
    status TEXT DEFAULT 'unknown' CHECK(status IN ('online', 'offline', 'degraded', 'unknown')),
    details TEXT DEFAULT '{}',
    checked_at TEXT DEFAULT (datetime('now'))
  )
`);

// === REMINDERS ===
db.exec(`
  CREATE TABLE IF NOT EXISTS reminders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    message TEXT DEFAULT '',
    remind_at TEXT NOT NULL,
    type TEXT DEFAULT 'once' CHECK(type IN ('once', 'daily', 'weekly')),
    active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now'))
  )
`);

// === HEARD (MITSCHRIFTEN) ===
db.exec(`
  CREATE TABLE IF NOT EXISTS heard_days (
    day TEXT PRIMARY KEY,
    json TEXT NOT NULL,
    line_count INTEGER NOT NULL DEFAULT 0,
    digest_count INTEGER NOT NULL DEFAULT 0,
    first_ms INTEGER,
    last_ms INTEGER,
    updated_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS heard_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    day TEXT NOT NULL,
    entry_type TEXT NOT NULL CHECK(entry_type IN ('line', 'digest')),
    entry_id TEXT NOT NULL,
    ts_ms INTEGER,
    end_ms INTEGER,
    title TEXT DEFAULT '',
    body TEXT NOT NULL DEFAULT ''
  );
  CREATE VIRTUAL TABLE IF NOT EXISTS heard_fts USING fts5(
    title,
    body,
    content='heard_entries',
    content_rowid='id',
    tokenize='unicode61'
  );
  CREATE TRIGGER IF NOT EXISTS heard_entries_ai AFTER INSERT ON heard_entries BEGIN
    INSERT INTO heard_fts(rowid, title, body) VALUES (new.id, new.title, new.body);
  END;
  CREATE TRIGGER IF NOT EXISTS heard_entries_ad AFTER DELETE ON heard_entries BEGIN
    INSERT INTO heard_fts(heard_fts, rowid, title, body) VALUES ('delete', old.id, old.title, old.body);
  END;
`);

// Create indexes
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_todos_status ON todos(status);
  CREATE INDEX IF NOT EXISTS idx_todos_project_id ON todos(project_id);
  CREATE INDEX IF NOT EXISTS idx_todos_due_date ON todos(due_date);
  CREATE INDEX IF NOT EXISTS idx_projects_status ON projects(status);
  CREATE INDEX IF NOT EXISTS idx_session_logs_created ON session_logs(created_at);
  CREATE INDEX IF NOT EXISTS idx_aion_signal ON aion_market_items(signal);
  CREATE INDEX IF NOT EXISTS idx_server_status_service ON server_status(service_name);
  CREATE INDEX IF NOT EXISTS idx_reminders_remind_at ON reminders(remind_at);
  CREATE INDEX IF NOT EXISTS idx_heard_entries_day ON heard_entries(day);
  CREATE INDEX IF NOT EXISTS idx_heard_entries_type_day ON heard_entries(entry_type, day);
`);

// === USAGE TRACKING ===
db.exec(`
  CREATE TABLE IF NOT EXISTS usage_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts INTEGER NOT NULL,
    path TEXT NOT NULL,
    area TEXT NOT NULL,
    action TEXT NOT NULL,
    client TEXT NOT NULL DEFAULT 'desktop'
  );
  CREATE INDEX IF NOT EXISTS idx_usage_events_ts ON usage_events(ts);
  CREATE INDEX IF NOT EXISTS idx_usage_events_area ON usage_events(area, action);
  CREATE INDEX IF NOT EXISTS idx_usage_events_path ON usage_events(path);

  CREATE TABLE IF NOT EXISTS usage_daily (
    day TEXT NOT NULL,
    path TEXT NOT NULL,
    area TEXT NOT NULL,
    action TEXT NOT NULL,
    client TEXT NOT NULL DEFAULT 'desktop',
    count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, path, area, action, client)
  );
  CREATE INDEX IF NOT EXISTS idx_usage_daily_day ON usage_daily(day);

  CREATE TABLE IF NOT EXISTS usage_totals (
    path TEXT NOT NULL,
    area TEXT NOT NULL,
    action TEXT NOT NULL,
    count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (path, area, action)
  );
`);

// Additive Spalten (nur wenn sie fehlen, nie destruktiv) - gleiche Liste wie in connection.js
[['projects', 'sort_order', 'INTEGER DEFAULT 0'],
 ['projects', 'link', "TEXT DEFAULT ''"]].forEach(([table, column, ddl]) => {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name);
  if (!cols.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
});

// Seed data
const insertProject = db.prepare('INSERT OR IGNORE INTO projects (name, description, category, progress) VALUES (?, ?, ?, ?)');
[['Jobsuche', 'Aktuelle Jobanwendungen und Follow-ups', 'career', 40],
 ['Homelab Hub', 'Dashboard und Monitoring einrichten', 'tech', 10],
 ['Aion 2', 'Market Monitoring und Trading', 'gaming', 60]].forEach(p => insertProject.run(...p));

console.log('✅ Database initialized successfully!');
console.log('📊 Tables: todos, projects, session_logs, aion_market_items, server_status, reminders');
db.close();