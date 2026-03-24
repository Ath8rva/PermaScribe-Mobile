import * as SQLite from "expo-sqlite";

export interface Meeting {
  id: number;
  date: string;
  subject: string;
  summary: string;
  detailed_summary: string;
  action_items: string;
  transcript: string;
  segments_json: string;
  audio_uri: string;
  tags: string;
  key_moments_json: string;
  template: string;
  status: "completed" | "failed" | "pending";
  created_at: string;
}

let db: SQLite.SQLiteDatabase | null = null;
let dbFailed = false;

export async function getDB(): Promise<SQLite.SQLiteDatabase | null> {
  if (dbFailed) return null;
  if (db) return db;

  try {
    db = await SQLite.openDatabaseAsync("permascribe.db");
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS meetings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        date TEXT NOT NULL,
        subject TEXT NOT NULL DEFAULT '',
        summary TEXT NOT NULL DEFAULT '',
        detailed_summary TEXT NOT NULL DEFAULT '',
        action_items TEXT NOT NULL DEFAULT '',
        transcript TEXT NOT NULL DEFAULT '',
        segments_json TEXT NOT NULL DEFAULT '[]',
        audio_uri TEXT NOT NULL DEFAULT '',
        tags TEXT NOT NULL DEFAULT '',
        key_moments_json TEXT NOT NULL DEFAULT '[]',
        template TEXT NOT NULL DEFAULT 'general',
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);
    return db;
  } catch (e) {
    console.warn("SQLite not available (Expo Go limitation):", e);
    dbFailed = true;
    return null;
  }
}

export async function saveMeeting(
  meeting: Omit<Meeting, "id" | "created_at">
): Promise<number> {
  const d = await getDB();
  if (!d) return -1; // DB not available
  const result = await d.runAsync(
    `INSERT INTO meetings (date, subject, summary, detailed_summary, action_items, transcript, segments_json, audio_uri, tags, key_moments_json, template, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    meeting.date,
    meeting.subject,
    meeting.summary,
    meeting.detailed_summary,
    meeting.action_items,
    meeting.transcript,
    meeting.segments_json,
    meeting.audio_uri,
    meeting.tags,
    meeting.key_moments_json,
    meeting.template,
    meeting.status
  );
  return result.lastInsertRowId;
}

export async function updateMeeting(
  id: number,
  fields: Partial<Omit<Meeting, "id" | "created_at">>
): Promise<void> {
  if (id < 0) return; // No DB
  const d = await getDB();
  if (!d) return;
  const keys = Object.keys(fields) as (keyof typeof fields)[];
  if (keys.length === 0) return;
  const setClauses = keys.map((k) => `${k} = ?`).join(", ");
  const values = keys.map((k) => String(fields[k] ?? ""));
  await d.runAsync(`UPDATE meetings SET ${setClauses} WHERE id = ?`, ...values, id);
}

export async function getMeetings(
  search?: string,
  limit: number = 50
): Promise<Meeting[]> {
  const d = await getDB();
  if (!d) return [];
  try {
    if (search && search.trim()) {
      const q = `%${search.trim()}%`;
      return d.getAllAsync<Meeting>(
        `SELECT * FROM meetings WHERE subject LIKE ? OR summary LIKE ? OR transcript LIKE ?
         ORDER BY created_at DESC LIMIT ?`,
        q, q, q, limit
      );
    }
    return d.getAllAsync<Meeting>(
      `SELECT * FROM meetings ORDER BY created_at DESC LIMIT ?`,
      limit
    );
  } catch {
    return [];
  }
}

export async function getMeeting(id: number): Promise<Meeting | null> {
  const d = await getDB();
  if (!d) return null;
  return d.getFirstAsync<Meeting>(`SELECT * FROM meetings WHERE id = ?`, id);
}

export async function deleteMeeting(id: number): Promise<void> {
  const d = await getDB();
  if (!d) return;
  await d.runAsync(`DELETE FROM meetings WHERE id = ?`, id);
}
