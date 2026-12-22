import fs from 'node:fs';
import path from 'node:path';

export interface BackupMetadata {
  filename: string;
  sizeBytes: number;
  createdAt: string;
  fileCount: number;
}

export interface AutoBackupStatus {
  enabled: boolean;
  intervalHours: number;
  maxRetained: number;
  lastBackupAt: string | null;
  totalBackups: number;
  backups: BackupMetadata[];
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const BACKUPS_DIR = path.join(DATA_DIR, 'backups');
const BACKUP_FILENAME_RE = /^respect(?:-zone)?-backup-[0-9TZ\-]+\.json$/;
const MAX_BACKUPS_RETAINED = 14;
const BACKUP_INTERVAL_HOURS = 6;
const BACKUP_INTERVAL_MS = BACKUP_INTERVAL_HOURS * 60 * 60 * 1000;

// Explicit allowlist of non-secret data files.
// Never include vapid.json or any private key file in backups!
const ALLOWED_BACKUP_FILES = [
  'respect-analytics.json',
  'scheduled-banner.json',
  'quick-poll.json',
  'user-progress.json',
  'security-alerts.json',
] as const;

type AllowedBackupFile = (typeof ALLOWED_BACKUP_FILES)[number];

let schedulerStarted = false;
let lastBackupAtCache: string | null = null;

function ensureBackupsDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(BACKUPS_DIR)) {
    fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  }
}

export function isValidBackupFilename(name: string): boolean {
  return BACKUP_FILENAME_RE.test(name) && path.basename(name) === name;
}

function buildTimestampStamp(now = new Date()): string {
  return now.toISOString().replace(/[:.]/g, '-');
}

function atomicWriteFile(filePath: string, content: string): void {
  const tmpPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmpPath, content, 'utf8');
  fs.renameSync(tmpPath, filePath);
}

export function listAutoBackups(): BackupMetadata[] {
  ensureBackupsDir();
  const entries = fs.readdirSync(BACKUPS_DIR);
  const items: BackupMetadata[] = [];

  for (const name of entries) {
    if (!isValidBackupFilename(name)) continue;
    const fullPath = path.join(BACKUPS_DIR, name);
    try {
      const stat = fs.statSync(fullPath);
      if (!stat.isFile()) continue;
      let fileCount = 0;
      let createdAt = stat.mtime.toISOString();
      try {
        const raw = JSON.parse(fs.readFileSync(fullPath, 'utf8')) as {
          createdAt?: string;
          files?: Record<string, unknown>;
        };
        if (raw && typeof raw.createdAt === 'string') createdAt = raw.createdAt;
        if (raw && raw.files && typeof raw.files === 'object') {
          fileCount = Object.keys(raw.files).length;
        }
      } catch {
        // fallback to stat metadata
      }
      items.push({
        filename: name,
        sizeBytes: stat.size,
        createdAt,
        fileCount,
      });
    } catch {
      // skip unreadable file
    }
  }

  items.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  if (items.length > 0 && !lastBackupAtCache) {
    lastBackupAtCache = items[0].createdAt;
  }
  return items;
}

export function getAutoBackupStatus(): AutoBackupStatus {
  const backups = listAutoBackups();
  return {
    enabled: true,
    intervalHours: BACKUP_INTERVAL_HOURS,
    maxRetained: MAX_BACKUPS_RETAINED,
    lastBackupAt: backups[0]?.createdAt ?? lastBackupAtCache,
    totalBackups: backups.length,
    backups,
  };
}

function pruneOldBackups(): void {
  const all = listAutoBackups();
  if (all.length <= MAX_BACKUPS_RETAINED) return;
  for (const stale of all.slice(MAX_BACKUPS_RETAINED)) {
    const stalePath = path.join(BACKUPS_DIR, stale.filename);
    try {
      fs.unlinkSync(stalePath);
    } catch {
      // non-fatal cleanup error
    }
  }
}

export function runAutoBackup(reason: 'scheduled' | 'manual' | 'startup' = 'manual'): BackupMetadata {
  ensureBackupsDir();
  const files: Partial<Record<AllowedBackupFile, unknown>> = {};

  for (const name of ALLOWED_BACKUP_FILES) {
    const sourcePath = path.join(DATA_DIR, name);
    if (!fs.existsSync(sourcePath)) continue;
    try {
      const text = fs.readFileSync(sourcePath, 'utf8');
      files[name] = JSON.parse(text);
    } catch {
      // skip invalid or mid-write JSON file safely
    }
  }

  const now = new Date();
  const filename = `respect-zone-backup-${buildTimestampStamp(now)}.json`;
  const targetPath = path.join(BACKUPS_DIR, filename);
  const payload = {
    version: 1,
    reason,
    createdAt: now.toISOString(),
    files,
  };

  const serialized = JSON.stringify(payload, null, 2);
  atomicWriteFile(targetPath, serialized);
  lastBackupAtCache = payload.createdAt;
  pruneOldBackups();

  return {
    filename,
    sizeBytes: Buffer.byteLength(serialized, 'utf8'),
    createdAt: payload.createdAt,
    fileCount: Object.keys(files).length,
  };
}

export function readBackupFileForDownload(filename: string): string | null {
  if (!isValidBackupFilename(filename)) return null;
  ensureBackupsDir();
  const resolved = path.resolve(BACKUPS_DIR, filename);
  if (!resolved.startsWith(BACKUPS_DIR + path.sep)) return null;
  if (!fs.existsSync(resolved)) return null;
  try {
    return fs.readFileSync(resolved, 'utf8');
  } catch {
    return null;
  }
}

export function restoreFromAutoBackup(filename: string): {
  ok: boolean;
  restoredFiles: string[];
  error?: string;
} {
  if (!isValidBackupFilename(filename)) {
    return { ok: false, restoredFiles: [], error: 'اسم النسخة الاحتياطية غير صالح' };
  }
  const raw = readBackupFileForDownload(filename);
  if (!raw) {
    return { ok: false, restoredFiles: [], error: 'لم يتم العثور على النسخة الاحتياطية' };
  }

  let parsed: { files?: Record<string, unknown> };
  try {
    parsed = JSON.parse(raw) as { files?: Record<string, unknown> };
  } catch {
    return { ok: false, restoredFiles: [], error: 'ملف النسخة الاحتياطية تالف' };
  }

  if (!parsed || typeof parsed !== 'object' || !parsed.files || typeof parsed.files !== 'object') {
    return { ok: false, restoredFiles: [], error: 'بنية النسخة الاحتياطية غير صالحة' };
  }

  // Create a safety backup right before restoring
  try {
    runAutoBackup('manual');
  } catch {
    // proceed if safety snapshot fails
  }

  ensureBackupsDir();
  const restoredFiles: string[] = [];

  for (const allowedName of ALLOWED_BACKUP_FILES) {
    if (!Object.prototype.hasOwnProperty.call(parsed.files, allowedName)) continue;
    const data = parsed.files[allowedName];
    if (data === undefined || data === null || typeof data !== 'object') continue;
    const targetPath = path.join(DATA_DIR, allowedName);
    atomicWriteFile(targetPath, JSON.stringify(data, null, 2));
    restoredFiles.push(allowedName);
  }

  return { ok: true, restoredFiles };
}

export function startAutoBackupScheduler(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;

  // Initial backup shortly after startup so fresh environments get an immediate restore point
  const startupTimer = setTimeout(() => {
    try {
      const existing = listAutoBackups();
      const latestMs = existing[0] ? Date.parse(existing[0].createdAt) : 0;
      if (!latestMs || Date.now() - latestMs > BACKUP_INTERVAL_MS * 0.5) {
        runAutoBackup('startup');
      }
    } catch (err) {
      console.warn('[AutoBackup] startup backup skipped:', err);
    }
  }, 15_000);
  startupTimer.unref?.();

  // Periodic rotating backup every 6 hours
  const intervalTimer = setInterval(() => {
    try {
      runAutoBackup('scheduled');
    } catch (err) {
      console.warn('[AutoBackup] scheduled backup failed:', err);
    }
  }, BACKUP_INTERVAL_MS);
  intervalTimer.unref?.();
}
