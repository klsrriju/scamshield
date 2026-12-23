import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema.ts';

const DB_PATH = process.env.SQLITE_PATH?.trim() || path.resolve(process.cwd(), 'data', 'scamshield.db');
const EVIDENCE_DIR = process.env.EVIDENCE_DIR?.trim() || path.resolve(process.cwd(), 'data', 'evidence');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

export const sqlite = new Database(DB_PATH);
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('foreign_keys = ON');

export function getEvidenceDir(): string {
  return EVIDENCE_DIR;
}

export function getDbClientInfo(): { client: 'sqlite'; path: string; postgresConfigured: boolean } {
  return {
    client: 'sqlite',
    path: path.basename(DB_PATH),
    postgresConfigured: Boolean(process.env.SQL_HOST && process.env.SQL_USER && process.env.SQL_DB_NAME),
  };
}

export function initializeSchema(conn: Database.Database = sqlite): void {
  conn.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      external_scan_consent INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS scam_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      reporter_id INTEGER NOT NULL REFERENCES users(id),
      category TEXT NOT NULL,
      channel TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      neutral_status TEXT NOT NULL DEFAULT 'Unverified',
      official_source_url TEXT,
      official_reference_number TEXT,
      incident_date TEXT NOT NULL,
      submission_hash TEXT NOT NULL,
      canonical_report_id INTEGER,
      is_duplicate INTEGER NOT NULL DEFAULT 0,
      is_deleted INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_reports_demo ON scam_reports(is_demo);
    CREATE INDEX IF NOT EXISTS idx_reports_hash ON scam_reports(submission_hash);
    CREATE INDEX IF NOT EXISTS idx_reports_status ON scam_reports(neutral_status);
    CREATE INDEX IF NOT EXISTS idx_reports_category ON scam_reports(category);

    CREATE TABLE IF NOT EXISTS reported_identifiers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      report_id INTEGER NOT NULL REFERENCES scam_reports(id) ON DELETE CASCADE,
      is_demo INTEGER NOT NULL DEFAULT 0,
      type TEXT NOT NULL,
      raw_value TEXT NOT NULL,
      normalized_value TEXT NOT NULL,
      masked_display_value TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_identifiers_normalized ON reported_identifiers(normalized_value);
    CREATE INDEX IF NOT EXISTS idx_identifiers_demo_norm ON reported_identifiers(is_demo, normalized_value);
    CREATE INDEX IF NOT EXISTS idx_identifiers_report ON reported_identifiers(report_id);

    CREATE TABLE IF NOT EXISTS evidence (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      report_id INTEGER NOT NULL REFERENCES scam_reports(id) ON DELETE CASCADE,
      uploader_id INTEGER NOT NULL REFERENCES users(id),
      original_filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      storage_key TEXT NOT NULL,
      sha256_hash TEXT NOT NULL,
      review_status TEXT NOT NULL DEFAULT 'Pending Review',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS incident_matches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      source_report_id INTEGER NOT NULL REFERENCES scam_reports(id) ON DELETE CASCADE,
      matched_report_id INTEGER NOT NULL REFERENCES scam_reports(id) ON DELETE CASCADE,
      match_type TEXT NOT NULL,
      similarity_score REAL NOT NULL DEFAULT 0,
      shared_identifier_count INTEGER NOT NULL DEFAULT 0,
      note TEXT NOT NULL,
      reviewed_by_user_id INTEGER,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS threat_intelligence_checks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      requested_by_user_id INTEGER,
      normalized_url TEXT NOT NULL,
      provider TEXT NOT NULL,
      status TEXT NOT NULL,
      summary TEXT NOT NULL,
      indicators_json TEXT NOT NULL DEFAULT '[]',
      caveat TEXT NOT NULL,
      user_consented_at TEXT,
      checked_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_threat_intel_url ON threat_intelligence_checks(normalized_url);

    CREATE TABLE IF NOT EXISTS official_complaint_references (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      report_id INTEGER,
      portal_name TEXT NOT NULL,
      reference_number TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'manually_submitted',
      notes TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS report_disputes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      report_id INTEGER NOT NULL REFERENCES scam_reports(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id),
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Open',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS moderation_actions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      report_id INTEGER NOT NULL REFERENCES scam_reports(id) ON DELETE CASCADE,
      moderator_id INTEGER NOT NULL REFERENCES users(id),
      action_type TEXT NOT NULL,
      previous_status TEXT,
      new_status TEXT,
      rationale TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_user_id INTEGER,
      actor_email TEXT,
      action TEXT NOT NULL,
      resource_type TEXT NOT NULL,
      resource_id TEXT,
      outcome TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS scam_analyses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id),
      channel TEXT NOT NULL,
      input_excerpt TEXT NOT NULL,
      detection_source TEXT NOT NULL,
      model_used TEXT NOT NULL,
      risk_level TEXT NOT NULL,
      scam_category TEXT NOT NULL,
      result_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS saved_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      report_id INTEGER NOT NULL REFERENCES scam_reports(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, report_id)
    );

    CREATE TABLE IF NOT EXISTS search_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      query TEXT NOT NULL,
      normalized_query TEXT NOT NULL,
      scope TEXT NOT NULL DEFAULT 'live',
      result_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS incident_progress (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      scenario_id TEXT NOT NULL,
      step_id TEXT NOT NULL,
      completed INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, scenario_id, step_id)
    );

    CREATE TABLE IF NOT EXISTS admin_duplicate_alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      source_report_id INTEGER NOT NULL REFERENCES scam_reports(id) ON DELETE CASCADE,
      matched_report_id INTEGER NOT NULL REFERENCES scam_reports(id) ON DELETE CASCADE,
      match_type TEXT NOT NULL,
      similarity_score REAL NOT NULL DEFAULT 0,
      masked_identifiers_json TEXT NOT NULL DEFAULT '[]',
      recipient_email TEXT NOT NULL,
      email_status TEXT NOT NULL DEFAULT 'unavailable',
      email_note TEXT NOT NULL DEFAULT '',
      admin_decision TEXT NOT NULL DEFAULT 'pending',
      admin_feedback TEXT,
      reviewed_by_user_id INTEGER,
      reviewed_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_admin_alerts_decision ON admin_duplicate_alerts(admin_decision);
  `);
}

initializeSchema(sqlite);

export const db = drizzle(sqlite, { schema });
