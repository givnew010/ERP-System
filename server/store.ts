import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseState } from '../src/types/erp';
import { createSeedDatabase } from '../src/lib/seedData';
import { stripLegacyUserPasswords, type ServerUser } from './auth';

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
      const parsed = JSON.parse(raw) as DatabaseState;
      const hadPlaintext = (parsed.users as ServerUser[]).some((u) => 'password' in u && u.password !== undefined);
      parsed.users = stripLegacyUserPasswords(parsed.users as ServerUser[]);
      memoryDb = parsed;
      if (hadPlaintext) {
        saveDb(memoryDb);
      }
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
  const existingUsers = (loadDb().users as ServerUser[]) ?? [];
  const fresh = createSeedDatabase();
  // Preserve claimed credential hashes across demo data resets so active sessions remain valid
  fresh.users = (fresh.users as ServerUser[]).map((seedUser) => {
    const prev = existingUsers.find((u) => u.username.toLowerCase() === seedUser.username.toLowerCase());
    if (prev?.passwordHash) {
      return { ...seedUser, passwordHash: prev.passwordHash, hasPassword: true };
    }
    return seedUser;
  });
  saveDb(fresh);
  return fresh;
}
