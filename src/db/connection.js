// Database singleton - shared across API routes
// Auto-initializes tables on first access
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

let db = null;

const SCHEMA = `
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
  );
  CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    status TEXT DEFAULT 'active' CHECK(status IN ('active', 'paused', 'completed', 'archived')),
    category TEXT DEFAULT 'general',
    progress INTEGER DEFAULT 0 CHECK(progress >= 0 AND progress <= 100),
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS session_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    content TEXT DEFAULT '',
    source TEXT DEFAULT 'manual',
    tags TEXT DEFAULT '[]',
    created_at TEXT DEFAULT (datetime('now'))
  );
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
  );
  CREATE TABLE IF NOT EXISTS server_status (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    service_name TEXT NOT NULL,
    status TEXT DEFAULT 'unknown' CHECK(status IN ('online', 'offline', 'degraded', 'unknown')),
    details TEXT DEFAULT '{}',
    checked_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS reminders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    message TEXT DEFAULT '',
    remind_at TEXT NOT NULL,
    type TEXT DEFAULT 'once' CHECK(type IN ('once', 'daily', 'weekly')),
    active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_todos_status ON todos(status);
  CREATE INDEX IF NOT EXISTS idx_todos_project_id ON todos(project_id);
  CREATE INDEX IF NOT EXISTS idx_todos_due_date ON todos(due_date);
  CREATE INDEX IF NOT EXISTS idx_projects_status ON projects(status);
  CREATE INDEX IF NOT EXISTS idx_session_logs_created ON session_logs(created_at);
  CREATE INDEX IF NOT EXISTS idx_aion_signal ON aion_market_items(signal);
  CREATE INDEX IF NOT EXISTS idx_server_status_service ON server_status(service_name);
  CREATE INDEX IF NOT EXISTS idx_reminders_remind_at ON reminders(remind_at);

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
  CREATE INDEX IF NOT EXISTS idx_heard_entries_day ON heard_entries(day);
  CREATE INDEX IF NOT EXISTS idx_heard_entries_type_day ON heard_entries(entry_type, day);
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

  CREATE TABLE IF NOT EXISTS assistant_sessions (
    session_key TEXT PRIMARY KEY,
    title TEXT NOT NULL DEFAULT '',
    context_type TEXT DEFAULT '',
    context_id TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS assistant_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_key TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('user', 'assistant', 'system')),
    content TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'sent' CHECK(status IN ('sending', 'sent', 'failed')),
    meta TEXT DEFAULT '{}',
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (session_key) REFERENCES assistant_sessions(session_key) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_assistant_messages_session ON assistant_messages(session_key, id);
  CREATE INDEX IF NOT EXISTS idx_assistant_sessions_updated ON assistant_sessions(updated_at);

  CREATE TABLE IF NOT EXISTS collect_locations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts INTEGER NOT NULL,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    acc REAL,
    alt REAL,
    speed REAL,
    src TEXT NOT NULL DEFAULT 'unknown',
    created_at TEXT DEFAULT (datetime('now')),
    UNIQUE(ts, src)
  );
  CREATE INDEX IF NOT EXISTS idx_collect_locations_ts ON collect_locations(ts);
  CREATE INDEX IF NOT EXISTS idx_collect_locations_src_ts ON collect_locations(src, ts);

  CREATE TABLE IF NOT EXISTS collect_usage (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    day TEXT NOT NULL,
    device TEXT NOT NULL,
    pkg TEXT NOT NULL,
    label TEXT NOT NULL DEFAULT '',
    ms INTEGER NOT NULL DEFAULT 0,
    launches INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT DEFAULT (datetime('now')),
    UNIQUE(day, device, pkg)
  );
  CREATE INDEX IF NOT EXISTS idx_collect_usage_day ON collect_usage(day);
  CREATE INDEX IF NOT EXISTS idx_collect_usage_device_day ON collect_usage(device, day);

  CREATE TABLE IF NOT EXISTS collect_urls (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts INTEGER NOT NULL,
    url TEXT NOT NULL,
    domain TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL DEFAULT '',
    app TEXT NOT NULL DEFAULT '',
    device TEXT NOT NULL DEFAULT 'unknown',
    created_at TEXT DEFAULT (datetime('now')),
    UNIQUE(ts, url, device)
  );
  CREATE INDEX IF NOT EXISTS idx_collect_urls_ts ON collect_urls(ts);
  CREATE INDEX IF NOT EXISTS idx_collect_urls_domain ON collect_urls(domain);
  CREATE INDEX IF NOT EXISTS idx_collect_urls_device_ts ON collect_urls(device, ts);

  CREATE TABLE IF NOT EXISTS collect_activity (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    device TEXT NOT NULL,
    ts INTEGER NOT NULL,
    duration REAL NOT NULL DEFAULT 0,
    app TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL DEFAULT '',
    url TEXT DEFAULT '',
    domain TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now')),
    UNIQUE(device, ts, app)
  );
  CREATE INDEX IF NOT EXISTS idx_collect_activity_ts ON collect_activity(ts);
  CREATE INDEX IF NOT EXISTS idx_collect_activity_device_ts ON collect_activity(device, ts);

  CREATE TABLE IF NOT EXISTS collect_sync (
    device TEXT NOT NULL,
    kind TEXT NOT NULL,
    last_sync_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_ts INTEGER,
    last_count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (device, kind)
  );

  CREATE TABLE IF NOT EXISTS goals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    why TEXT DEFAULT '',
    horizon TEXT NOT NULL DEFAULT 'month' CHECK(horizon IN ('week', 'month', 'year', 'life')),
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'paused', 'achieved', 'archived')),
    progress INTEGER NOT NULL DEFAULT 0 CHECK(progress >= 0 AND progress <= 100),
    linked_project_ids TEXT NOT NULL DEFAULT '[]',
    notes TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_goals_horizon ON goals(horizon);
  CREATE INDEX IF NOT EXISTS idx_goals_status ON goals(status);

  CREATE TABLE IF NOT EXISTS report_reads (
    report_id TEXT PRIMARY KEY,
    read_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_report_reads_read_at ON report_reads(read_at);
`;

// Additive Migrationen: nur ADD COLUMN, und nur wenn die Spalte fehlt. Bestehende Daten bleiben unberuehrt.
const ADDITIVE_COLUMNS = [
  ['projects', 'sort_order', 'INTEGER DEFAULT 0'],
  ['projects', 'link', "TEXT DEFAULT ''"],
];

function migrate(database) {
  for (const [table, column, ddl] of ADDITIVE_COLUMNS) {
    const cols = database.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name);
    if (!cols.includes(column)) {
      try {
        database.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
      } catch (e) {
        // z.B. zweiter Prozess war schneller ("duplicate column name") - dann ist die Spalte da
        if (!/duplicate column/i.test(String(e.message))) throw e;
      }
    }
  }
}

function getDb() {
  if (!db) {
    // DB liegt unter <Arbeitsverzeichnis>/data (im Container /app/data = gemountetes Volume), wie die
    // anderen data/-Dateien in src/lib. Frueher: von __dirname hoch bis zur ersten package.json - im
    // Produktions-Build ist das aber .next/package.json, die DB landete dann in .next/data (nicht im Volume).
    const DB_PATH = process.env.DASHBOARD_DB || path.join(process.cwd(), 'data', 'dashboard.db');
    const dataDir = path.dirname(DB_PATH);
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    db = new Database(DB_PATH);
    db.pragma('journal_mode = WAL');
    // Auto-init schema
    db.exec(SCHEMA);
    migrate(db);
    // Seed default projects if empty
    const count = db.prepare('SELECT COUNT(*) as c FROM projects').get().c;
    if (count === 0) {
      const ins = db.prepare('INSERT OR IGNORE INTO projects (name, description, category, progress) VALUES (?, ?, ?, ?)');
      ins.run('Jobsuche', 'Aktuelle Jobanwendungen und Follow-ups', 'career', 40);
      ins.run('Homelab Hub', 'Dashboard und Monitoring einrichten', 'tech', 10);
      ins.run('Aion 2', 'Market Monitoring und Trading', 'gaming', 60);
    }
  }
  return db;
}

module.exports = { getDb, migrate };