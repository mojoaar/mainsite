import { afterEach, describe, expect, it } from 'vitest';
import {
  BACKUP_CRYPTO_MAGIC,
  BackupCryptoError,
  decryptBackup,
  encryptBackup,
  getBackupEncryptionPassphrase,
  isEncryptedBackup,
} from './backup-crypto';

const PASSPHRASE = 'correct-horse-battery-staple-32chars!';

describe('backup-crypto', () => {
  const originalKey = process.env.BACKUP_ENCRYPTION_KEY;
  const originalSessionSecret = process.env.SESSION_SECRET;

  afterEach(() => {
    if (originalKey === undefined) delete process.env.BACKUP_ENCRYPTION_KEY;
    else process.env.BACKUP_ENCRYPTION_KEY = originalKey;
    if (originalSessionSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = originalSessionSecret;
  });

  it('roundtrips a buffer through gzip + AES-256-GCM encryption', () => {
    const plaintext = Buffer.from(
      'SQLite format 3\x00' + 'hello world '.repeat(200),
      'utf8',
    );
    const encrypted = encryptBackup(plaintext, PASSPHRASE);

    expect(isEncryptedBackup(encrypted)).toBe(true);
    expect(encrypted.subarray(0, 8).equals(BACKUP_CRYPTO_MAGIC)).toBe(true);
    expect(encrypted.includes(Buffer.from('SQLite format 3'))).toBe(false);
    expect(encrypted.includes(Buffer.from('hello world'))).toBe(false);

    const decrypted = decryptBackup(encrypted, PASSPHRASE);
    expect(decrypted.equals(plaintext)).toBe(true);
  });

  it('rejects wrong passphrase with BackupCryptoError', () => {
    const encrypted = encryptBackup(Buffer.from('secret data'), PASSPHRASE);
    expect(() =>
      decryptBackup(encrypted, 'wrong-passphrase-'.repeat(2)),
    ).toThrow(BackupCryptoError);
  });

  it('rejects tampered header, salt/iv, auth tag, and ciphertext', () => {
    const encrypted = encryptBackup(Buffer.from('secret data'), PASSPHRASE);

    // Tamper magic header
    const badMagic = Buffer.from(encrypted);
    badMagic[0] ^= 0xff;
    expect(isEncryptedBackup(badMagic)).toBe(false);
    expect(() => decryptBackup(badMagic, PASSPHRASE)).toThrow(
      BackupCryptoError,
    );

    // Tamper salt/iv
    const badSalt = Buffer.from(encrypted);
    badSalt[10] ^= 0xff;
    expect(() => decryptBackup(badSalt, PASSPHRASE)).toThrow(BackupCryptoError);

    // Tamper auth tag (bytes 36..52)
    const badTag = Buffer.from(encrypted);
    badTag[40] ^= 0xff;
    expect(() => decryptBackup(badTag, PASSPHRASE)).toThrow(BackupCryptoError);

    // Tamper ciphertext
    const badBody = Buffer.from(encrypted);
    badBody[badBody.length - 1] ^= 0xff;
    expect(() => decryptBackup(badBody, PASSPHRASE)).toThrow(BackupCryptoError);

    // Truncated buffer
    expect(() => decryptBackup(encrypted.subarray(0, 30), PASSPHRASE)).toThrow(
      BackupCryptoError,
    );
  });

  it('identifies encrypted vs unencrypted buffers via isEncryptedBackup', () => {
    expect(isEncryptedBackup(Buffer.from('SQLite format 3\x00'))).toBe(false);
    expect(isEncryptedBackup(Buffer.alloc(0))).toBe(false);
    expect(isEncryptedBackup(BACKUP_CRYPTO_MAGIC)).toBe(true);
  });

  it('reads BACKUP_ENCRYPTION_KEY via getBackupEncryptionPassphrase', () => {
    process.env.SESSION_SECRET = 'x'.repeat(32);
    delete process.env.BACKUP_ENCRYPTION_KEY;
    expect(getBackupEncryptionPassphrase()).toBeNull();

    process.env.BACKUP_ENCRYPTION_KEY = '   ';
    expect(getBackupEncryptionPassphrase()).toBeNull();

    process.env.BACKUP_ENCRYPTION_KEY = PASSPHRASE;
    expect(getBackupEncryptionPassphrase()).toBe(PASSPHRASE);
  });
});
