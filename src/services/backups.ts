import Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { closeDb, getDb, runMigrations } from '../db/client';
import { getEnv } from '../lib/env';
import { AppError } from '../lib/errors';
import {
  BackupCryptoError,
  decryptBackup,
  encryptBackup,
  getBackupEncryptionPassphrase,
} from './backup-crypto';
import {
  BACKUP_FILENAME_PATTERN,
  BackupTargetError,
  ENCRYPTED_BACKUP_SUFFIX,
  getBackupTargets,
  REMOTE_BACKUP_FILENAME_PATTERN,
  type BackupTarget,
  type RemoteBackupEntry,
} from './backup-targets';

export { BACKUP_FILENAME_PATTERN, REMOTE_BACKUP_FILENAME_PATTERN };

export type BackupTrigger = 'scheduled' | 'manual' | 'pre_restore';

export interface LocalBackup {
  filename: string;
  sizeBytes: number;
  modifiedAt: string;
}

export interface BackupRun {
  id: number;
  trigger: BackupTrigger;
  filename: string;
  sizeBytes: number | null;
  sha256: string | null;
  localStatus: 'ok' | 'failed';
  webdavStatus: string | null;
  s3Status: string | null;
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
}

const REQUIRED_TABLES = ['profile', 'admin_users', 'sessions'] as const;
const BACKUP_SIDECAR_TARGET_PATTERN =
  /^mainsite-\d{8}-\d{6}\.sqlite(?:\.tmp)?$/;

export interface BackupResult {
  filename: string;
  path: string;
  sizeBytes: number;
  sha256: string;
}

export interface BackupRunInput {
  trigger: BackupTrigger;
  filename: string;
  sizeBytes: number | null;
  sha256: string | null;
  localStatus: 'ok' | 'failed';
  webdavStatus?: string | null;
  s3Status?: string | null;
  error?: string | null;
  startedAt?: string;
  finishedAt?: string | null;
}

export interface BackupRunPatch {
  localStatus?: 'ok' | 'failed';
  webdavStatus?: string | null;
  s3Status?: string | null;
  error?: string | null;
  finishedAt?: string | null;
  sizeBytes?: number | null;
  sha256?: string | null;
}

interface BackupQueueState {
  queue: Promise<unknown>;
}

// Duplicate route bundles can evaluate this module separately; keep the
// promise mutex on globalThis so backup and restore still serialize across
// bundles against the same SQLite file.
const globalBackupQueue = globalThis as typeof globalThis & {
  __mainsiteBackupQueue?: BackupQueueState;
};

function getBackupQueue(): BackupQueueState {
  return (globalBackupQueue.__mainsiteBackupQueue ??= {
    queue: Promise.resolve(),
  });
}

function withBackupLock<T>(fn: () => Promise<T>): Promise<T> {
  const state = getBackupQueue();
  const run = state.queue.then(fn, fn);
  state.queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export function resolveBackupDir(): string {
  const env = getEnv();
  const configured = env.BACKUP_DIR?.trim();
  const dir = configured
    ? path.resolve(configured)
    : path.join(path.dirname(path.resolve(env.DATABASE_PATH)), 'backups');
  mkdirSync(dir, { recursive: true });
  return dir;
}

function utcTimestamp(date: Date): string {
  const iso = date.toISOString();
  return `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}-${iso.slice(
    11,
    13,
  )}${iso.slice(14, 16)}${iso.slice(17, 19)}`;
}

function allocateBackupFilename(
  dir: string,
  now: Date,
): { filename: string; path: string } {
  for (let i = 0; i < 1000; i += 1) {
    const candidate = new Date(now.getTime() + i * 1000);
    const filename = `mainsite-${utcTimestamp(candidate)}.sqlite`;
    const full = path.join(dir, filename);
    if (!existsSync(full)) return { filename, path: full };
  }
  throw new Error('Could not allocate a unique backup filename');
}

function sha256File(filePath: string): string {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

export function validateBackupFile(
  filePath: string,
): { ok: true } | { ok: false; reason: string } {
  let db: Database.Database | null = null;
  let tempDir: string | null = null;
  try {
    tempDir = mkdtempSync(path.join(tmpdir(), 'mainsite-validate-'));
    const tempCopy = path.join(tempDir, 'snapshot.sqlite');
    copyFileSync(filePath, tempCopy);
    chmodSync(tempCopy, 0o600);
    db = new Database(tempCopy, { readonly: true, fileMustExist: true });
    const integrity = db.pragma('integrity_check') as {
      integrity_check: string;
    }[];
    if (integrity.length !== 1 || integrity[0]?.integrity_check !== 'ok') {
      return { ok: false, reason: 'integrity check failed' };
    }
    for (const table of REQUIRED_TABLES) {
      const row = db
        .prepare(
          `SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`,
        )
        .get(table);
      if (!row) {
        return { ok: false, reason: `missing required table: ${table}` };
      }
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: 'not a valid SQLite database' };
  } finally {
    db?.close();
    if (tempDir) {
      rmSync(tempDir, { recursive: true, force: true });
    }
  }
}

export function removeBackupSidecars(dir: string): void {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  const configuredDbPath = getEnv().DATABASE_PATH;
  const liveDbPath =
    configuredDbPath === ':memory:' ? null : path.resolve(configuredDbPath);
  for (const name of entries) {
    if (!BACKUP_SIDECAR_TARGET_PATTERN.test(name)) continue;
    const full = path.join(dir, name);
    if (liveDbPath && path.resolve(full) === liveDbPath) continue;
    removeDbSidecars(full);
  }
}

export function listLocalBackups(): LocalBackup[] {
  const dir = resolveBackupDir();
  removeBackupSidecars(dir);
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return [];
  }
  const backups: LocalBackup[] = [];
  for (const name of entries) {
    if (!BACKUP_FILENAME_PATTERN.test(name)) continue;
    try {
      const stat = statSync(path.join(dir, name));
      backups.push({
        filename: name,
        sizeBytes: stat.size,
        modifiedAt: stat.mtime.toISOString(),
      });
    } catch {
      // Skip files that disappear or are unreadable between listing and stat.
    }
  }
  backups.sort((a, b) => (a.filename < b.filename ? 1 : -1));
  return backups;
}

export function pruneLocalBackups(now: Date = new Date()): string[] {
  const dir = resolveBackupDir();
  const retention = getEnv().BACKUP_LOCAL_RETENTION_DAYS;
  const cutoff = now.getTime() - retention * 86_400_000;
  const files = listLocalBackups(); // newest filename first
  const deleted: string[] = [];
  for (let i = 1; i < files.length; i += 1) {
    const full = path.join(dir, files[i].filename);
    let mtime: number;
    try {
      mtime = statSync(full).mtimeMs;
    } catch {
      continue;
    }
    if (mtime < cutoff) {
      try {
        removeDbSidecars(full);
        rmSync(full, { force: true });
        deleted.push(files[i].filename);
      } catch {
        // Keep going; a single undeletable file must not abort pruning.
      }
    }
  }
  return deleted;
}

const RUN_COLUMNS =
  'id, trigger, filename, size_bytes, sha256, local_status, webdav_status, s3_status, error, started_at, finished_at';

interface RawRunRow {
  id: number;
  trigger: BackupTrigger;
  filename: string;
  size_bytes: number | null;
  sha256: string | null;
  local_status: 'ok' | 'failed';
  webdav_status: string | null;
  s3_status: string | null;
  error: string | null;
  started_at: string;
  finished_at: string | null;
}

function toRun(row: RawRunRow): BackupRun {
  return {
    id: row.id,
    trigger: row.trigger,
    filename: row.filename,
    sizeBytes: row.size_bytes,
    sha256: row.sha256,
    localStatus: row.local_status,
    webdavStatus: row.webdav_status,
    s3Status: row.s3_status,
    error: row.error,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
  };
}

export function recordBackupRun(input: BackupRunInput): BackupRun {
  const startedAt = input.startedAt ?? new Date().toISOString();
  const finishedAt = input.finishedAt ?? null;
  const info = getDb()
    .prepare(
      `INSERT INTO backup_runs
         (started_at, finished_at, trigger, filename, size_bytes, sha256,
          local_status, webdav_status, s3_status, error)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      startedAt,
      finishedAt,
      input.trigger,
      input.filename,
      input.sizeBytes ?? null,
      input.sha256 ?? null,
      input.localStatus,
      input.webdavStatus ?? null,
      input.s3Status ?? null,
      input.error ?? null,
    );
  return {
    id: Number(info.lastInsertRowid),
    trigger: input.trigger,
    filename: input.filename,
    sizeBytes: input.sizeBytes ?? null,
    sha256: input.sha256 ?? null,
    localStatus: input.localStatus,
    webdavStatus: input.webdavStatus ?? null,
    s3Status: input.s3Status ?? null,
    error: input.error ?? null,
    startedAt,
    finishedAt,
  };
}

export function updateBackupRun(id: number, patch: BackupRunPatch): void {
  const sets: string[] = [];
  const params: unknown[] = [];
  const columns: [string, unknown][] = [
    ['local_status', patch.localStatus],
    ['webdav_status', patch.webdavStatus],
    ['s3_status', patch.s3Status],
    ['error', patch.error],
    ['finished_at', patch.finishedAt],
    ['size_bytes', patch.sizeBytes],
    ['sha256', patch.sha256],
  ];
  for (const [column, value] of columns) {
    if (value !== undefined) {
      sets.push(`${column} = ?`);
      params.push(value);
    }
  }
  if (sets.length === 0) return;
  getDb()
    .prepare(`UPDATE backup_runs SET ${sets.join(', ')} WHERE id = ?`)
    .run(...params, id);
}

export function listBackupRuns(limit = 50): BackupRun[] {
  const effective = Number.isFinite(limit)
    ? Math.max(0, Math.floor(limit))
    : 50;
  const rows = getDb()
    .prepare(`SELECT ${RUN_COLUMNS} FROM backup_runs ORDER BY id DESC LIMIT ?`)
    .all(effective) as RawRunRow[];
  return rows.map(toRun);
}

// Creates a validated backup file and prunes old backups, without taking the
// lock (callers hold it) and without recording a run row (callers decide how
// the run is recorded so restore can persist its pre_restore row after swap).
async function backupToFile(
  options: { prune?: boolean } = {},
): Promise<BackupResult> {
  const dir = resolveBackupDir();
  const db = getDb();
  const { filename, path: finalPath } = allocateBackupFilename(dir, new Date());
  const tmpPath = `${finalPath}.tmp`;
  try {
    await db.$client.backup(tmpPath);
    const validation = validateBackupFile(tmpPath);
    if (!validation.ok) {
      throw new Error(`Backup validation failed: ${validation.reason}`);
    }
    const sha256 = sha256File(tmpPath);
    const sizeBytes = statSync(tmpPath).size;
    chmodSync(tmpPath, 0o600);
    removeDbSidecars(tmpPath);
    renameSync(tmpPath, finalPath);
    removeBackupSidecars(dir);
    if (options.prune !== false) pruneLocalBackups();
    return { filename, path: finalPath, sizeBytes, sha256 };
  } catch (error) {
    removeDbSidecars(tmpPath);
    rmSync(tmpPath, { force: true });
    throw error;
  }
}

async function performBackup(trigger: BackupTrigger): Promise<BackupResult> {
  const startedAt = new Date().toISOString();
  try {
    const result = await backupToFile();
    recordBackupRun({
      trigger,
      filename: result.filename,
      sizeBytes: result.sizeBytes,
      sha256: result.sha256,
      localStatus: 'ok',
      webdavStatus: 'not_configured',
      s3Status: 'not_configured',
      startedAt,
      finishedAt: new Date().toISOString(),
    });
    return result;
  } catch (error) {
    recordBackupRun({
      trigger,
      filename: 'unknown',
      sizeBytes: null,
      sha256: null,
      localStatus: 'failed',
      webdavStatus: 'not_configured',
      s3Status: 'not_configured',
      error: 'local_backup_failed',
      startedAt,
      finishedAt: new Date().toISOString(),
    });
    throw error;
  }
}

export function createLocalBackup(
  trigger: BackupTrigger,
): Promise<BackupResult> {
  return withBackupLock(async () => {
    try {
      return await performBackup(trigger);
    } catch {
      throw new AppError('backup_failed', 500, 'Backup failed');
    }
  });
}

function removeDbSidecars(dbPath: string): void {
  for (const suffix of ['-wal', '-shm']) {
    rmSync(`${dbPath}${suffix}`, { force: true });
  }
}

async function restoreBackupFileLocked(filePath: string): Promise<void> {
  const env = getEnv();
  if (env.DATABASE_PATH === ':memory:') {
    throw new AppError(
      'restore_failed',
      500,
      'Cannot restore into an in-memory database',
    );
  }
  const dbPath = path.resolve(env.DATABASE_PATH);
  const validation = validateBackupFile(filePath);
  if (!validation.ok) {
    throw new AppError(
      'invalid_backup',
      400,
      `Invalid backup file: ${validation.reason}`,
    );
  }

  let safety: BackupResult;
  try {
    // Never prune during a restore: the selected backup may be older than the
    // retention window and must survive until it has been copied.
    safety = await backupToFile({ prune: false });
  } catch {
    throw new AppError('restore_failed', 500, 'Restore failed');
  }
  const tempDbPath = `${dbPath}.restore-tmp`;
  try {
    copyFileSync(filePath, tempDbPath);
    closeDb();
    renameSync(tempDbPath, dbPath);
    removeDbSidecars(dbPath);
    getDb();
    runMigrations(getDb());
    // Persist the pre_restore row after the swap so it survives in the new DB.
    recordBackupRun({
      trigger: 'pre_restore',
      filename: safety.filename,
      sizeBytes: safety.sizeBytes,
      sha256: safety.sha256,
      localStatus: 'ok',
      webdavStatus: 'not_configured',
      s3Status: 'not_configured',
      finishedAt: new Date().toISOString(),
    });
  } catch {
    // Roll back to the pre-restore safety backup so the live DB is not left
    // in a partial state.
    try {
      rmSync(tempDbPath, { force: true });
      copyFileSync(safety.path, tempDbPath);
      closeDb();
      renameSync(tempDbPath, dbPath);
      removeDbSidecars(dbPath);
      getDb();
      runMigrations(getDb());
    } catch {
      // Best effort; the original error is the one we surface.
    }
    throw new AppError('restore_failed', 500, 'Restore failed');
  }
}

export function restoreBackupFile(filePath: string): Promise<void> {
  return withBackupLock(() => restoreBackupFileLocked(filePath));
}

export async function restoreLocalBackup(filename: string): Promise<void> {
  if (!BACKUP_FILENAME_PATTERN.test(filename)) {
    throw new AppError('invalid_backup', 400, 'Invalid backup filename');
  }
  const dir = resolveBackupDir();
  const existing = listLocalBackups().some(
    (backup) => backup.filename === filename,
  );
  if (!existing) {
    throw new AppError('backup_not_found', 404, 'Backup not found');
  }
  await restoreBackupFile(path.join(dir, filename));
}

function targetErrorCode(error: unknown): string {
  if (error instanceof BackupTargetError) return error.code;
  // Duplicate module instances can produce the same error class separately.
  if (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === 'BackupTargetError' &&
    typeof (error as { code?: unknown }).code === 'string'
  ) {
    return (error as { code: string }).code;
  }
  return 'remote_target_failed';
}

async function performRunBackup(
  trigger: 'scheduled' | 'manual',
): Promise<BackupRun> {
  const startedAt = new Date().toISOString();

  let result: BackupResult;
  try {
    result = await backupToFile();
  } catch {
    recordBackupRun({
      trigger,
      filename: 'unknown',
      sizeBytes: null,
      sha256: null,
      localStatus: 'failed',
      webdavStatus: 'not_configured',
      s3Status: 'not_configured',
      error: 'local_backup_failed',
      startedAt,
      finishedAt: new Date().toISOString(),
    });
    throw new AppError('backup_failed', 500, 'Backup failed');
  }

  const run = recordBackupRun({
    trigger,
    filename: result.filename,
    sizeBytes: result.sizeBytes,
    sha256: result.sha256,
    localStatus: 'ok',
    webdavStatus: null,
    s3Status: null,
    startedAt,
  });

  let targets: BackupTarget[] = [];
  let targetsUnavailable = false;
  try {
    targets = getBackupTargets();
  } catch {
    targetsUnavailable = true;
  }
  const webdav = targets.find((target) => target.id === 'webdav');
  const s3 = targets.find((target) => target.id === 's3');

  let webdavStatus: 'ok' | 'failed' | 'not_configured' = targetsUnavailable
    ? 'failed'
    : 'not_configured';
  let s3Status: 'ok' | 'failed' | 'not_configured' = targetsUnavailable
    ? 'failed'
    : 'not_configured';
  const failures: string[] = targetsUnavailable
    ? ['backup_targets_unavailable']
    : [];

  const passphrase = getBackupEncryptionPassphrase();
  const remoteFilename = passphrase
    ? `${result.filename}${ENCRYPTED_BACKUP_SUFFIX}`
    : result.filename;
  let data: Buffer | null = null;
  const loadData = (): Buffer => {
    if (!data) {
      const raw = readFileSync(result.path);
      data = passphrase ? encryptBackup(raw, passphrase) : raw;
    }
    return data;
  };

  if (webdav) {
    try {
      await webdav.upload(remoteFilename, loadData());
      webdavStatus = 'ok';
    } catch (error) {
      webdavStatus = 'failed';
      failures.push(targetErrorCode(error));
    }
  }
  if (s3) {
    try {
      await s3.upload(remoteFilename, loadData());
      s3Status = 'ok';
    } catch (error) {
      s3Status = 'failed';
      failures.push(targetErrorCode(error));
    }
  }

  // Prune each successful target to its retention window. Pruning is
  // best-effort and never fails the run.
  const remoteRetention = getEnv().BACKUP_REMOTE_RETENTION_DAYS;
  const cutoff = new Date(Date.now() - remoteRetention * 86_400_000);
  if (webdav && webdavStatus === 'ok') {
    try {
      await webdav.prune(cutoff);
    } catch {
      // Ignore prune failures.
    }
  }
  if (s3 && s3Status === 'ok') {
    try {
      await s3.prune(cutoff);
    } catch {
      // Ignore prune failures.
    }
  }

  const error = failures.length > 0 ? failures.join('; ') : null;
  const finishedAt = new Date().toISOString();
  updateBackupRun(run.id, {
    webdavStatus,
    s3Status,
    error,
    finishedAt,
  });

  return { ...run, webdavStatus, s3Status, error, finishedAt };
}

export function runBackup(trigger: 'scheduled' | 'manual'): Promise<BackupRun> {
  return withBackupLock(() => performRunBackup(trigger));
}

export async function restoreFromRemote(
  source: 'webdav' | 's3',
  filename: string,
): Promise<void> {
  if (!REMOTE_BACKUP_FILENAME_PATTERN.test(filename)) {
    throw new AppError('invalid_backup', 400, 'Invalid backup filename');
  }
  return withBackupLock(async () => {
    const target = getBackupTargets().find(
      (candidate) => candidate.id === source,
    );
    if (!target) {
      throw new AppError(
        'backup_not_found',
        404,
        'Remote target not configured',
      );
    }

    let entries: RemoteBackupEntry[];
    try {
      entries = await target.list();
    } catch {
      throw new AppError('backup_not_found', 404, 'Backup not found');
    }
    if (!entries.some((entry) => entry.filename === filename)) {
      throw new AppError('backup_not_found', 404, 'Backup not found');
    }

    const isEncrypted = filename.endsWith(ENCRYPTED_BACKUP_SUFFIX);
    const passphrase = isEncrypted ? getBackupEncryptionPassphrase() : null;
    if (isEncrypted && !passphrase) {
      throw new AppError(
        'encryption_key_missing',
        400,
        'Encrypted backup requires BACKUP_ENCRYPTION_KEY',
      );
    }

    let downloaded: Buffer;
    try {
      downloaded = await target.download(filename);
    } catch {
      throw new AppError('restore_failed', 500, 'Restore failed');
    }

    let data: Buffer;
    if (isEncrypted) {
      try {
        data = decryptBackup(downloaded, passphrase!);
      } catch (error) {
        if (error instanceof BackupCryptoError) {
          throw new AppError('invalid_backup', 400, 'Invalid backup file');
        }
        throw new AppError('restore_failed', 500, 'Restore failed');
      }
    } else {
      data = downloaded;
    }

    const localFilename = isEncrypted
      ? filename.slice(0, -ENCRYPTED_BACKUP_SUFFIX.length)
      : filename;
    const dir = resolveBackupDir();
    const finalPath = path.join(dir, localFilename);
    const tempPath = `${finalPath}.restore-tmp`;
    try {
      writeFileSync(tempPath, data, { mode: 0o600 });
      // Validate before replacing an existing local copy with the same name so
      // a corrupt or tampered remote object cannot overwrite a good snapshot.
      const validation = validateBackupFile(tempPath);
      if (!validation.ok) {
        throw new AppError(
          'invalid_backup',
          400,
          `Invalid backup file: ${validation.reason}`,
        );
      }
      removeDbSidecars(tempPath);
      renameSync(tempPath, finalPath);
    } catch (error) {
      removeDbSidecars(tempPath);
      rmSync(tempPath, { force: true });
      if (error instanceof AppError) throw error;
      throw new AppError('restore_failed', 500, 'Restore failed');
    }

    await restoreBackupFileLocked(finalPath);
  });
}
