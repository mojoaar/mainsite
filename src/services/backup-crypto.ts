import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scryptSync,
} from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { getEnv } from '../lib/env';

export const BACKUP_CRYPTO_MAGIC = Buffer.from('MSTBK001');

const SALT_BYTES = 16;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;
const HEADER_BYTES =
  BACKUP_CRYPTO_MAGIC.length + SALT_BYTES + IV_BYTES + TAG_BYTES;

// Fixed safe message; never include key material or low-level crypto details.
export class BackupCryptoError extends Error {
  constructor(message = 'Invalid or corrupted encrypted backup') {
    super(message);
    this.name = 'BackupCryptoError';
  }
}

export function isEncryptedBackup(data: Buffer): boolean {
  return (
    data.length >= BACKUP_CRYPTO_MAGIC.length &&
    data.subarray(0, BACKUP_CRYPTO_MAGIC.length).equals(BACKUP_CRYPTO_MAGIC)
  );
}

export function encryptBackup(data: Buffer, passphrase: string): Buffer {
  const compressed = gzipSync(data);
  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const key = scryptSync(passphrase, salt, KEY_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(BACKUP_CRYPTO_MAGIC);
  const ciphertext = Buffer.concat([cipher.update(compressed), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([BACKUP_CRYPTO_MAGIC, salt, iv, authTag, ciphertext]);
}

export function decryptBackup(data: Buffer, passphrase: string): Buffer {
  if (data.length < HEADER_BYTES || !isEncryptedBackup(data)) {
    throw new BackupCryptoError();
  }
  const saltStart = BACKUP_CRYPTO_MAGIC.length;
  const ivStart = saltStart + SALT_BYTES;
  const tagStart = ivStart + IV_BYTES;
  const bodyStart = tagStart + TAG_BYTES;

  const salt = data.subarray(saltStart, ivStart);
  const iv = data.subarray(ivStart, tagStart);
  const authTag = data.subarray(tagStart, bodyStart);
  const ciphertext = data.subarray(bodyStart);

  try {
    const key = scryptSync(passphrase, salt, KEY_BYTES);
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(BACKUP_CRYPTO_MAGIC);
    decipher.setAuthTag(authTag);
    const compressed = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    return gunzipSync(compressed);
  } catch {
    throw new BackupCryptoError();
  }
}

export function getBackupEncryptionPassphrase(): string | null {
  const key = getEnv().BACKUP_ENCRYPTION_KEY;
  if (!key || key.trim() === '') return null;
  return key;
}
