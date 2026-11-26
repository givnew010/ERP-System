import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseState } from '../src/types/erp';
import { createSeedDatabase } from '../src/lib/seedData';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'erp-db.json');

let memoryDb: DatabaseState | null = null;

export function loadDb(): DatabaseState {
  if (memoryDb) return memoryDb;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      memoryDb = JSON.parse(raw) as DatabaseState;
      return memoryDb;
    } catch {
      // Fallback to fresh seed if file is corrupted
    }
  }
  memoryDb = createSeedDatabase();
  saveDb(memoryDb);
  return memoryDb;
}

export function saveDb(db: DatabaseState): void {
  memoryDb = db;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DB_FILE);
}

export function resetDb(): DatabaseState {
  const fresh = createSeedDatabase();
  saveDb(fresh);
  return fresh;
}
