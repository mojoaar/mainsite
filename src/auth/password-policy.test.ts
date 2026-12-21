import { describe, expect, it } from 'vitest';
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  USERNAME_MAX_LENGTH,
  passwordPolicyError,
} from './password-policy';

describe('password policy', () => {
  it('exports the documented bounds', () => {
    expect(PASSWORD_MIN_LENGTH).toBe(12);
    expect(PASSWORD_MAX_LENGTH).toBe(256);
    expect(USERNAME_MAX_LENGTH).toBe(256);
  });

  it('rejects short and blank passwords', () => {
    expect(passwordPolicyError('short')).not.toBeNull();
    expect(passwordPolicyError('')).not.toBeNull();
    expect(passwordPolicyError('            ')).not.toBeNull();
  });

  it('accepts passwords from 12 to 256 characters and counts spaces', () => {
    expect(passwordPolicyError('correct horse battery')).toBeNull();
    expect(passwordPolicyError('a'.repeat(PASSWORD_MIN_LENGTH))).toBeNull();
    expect(passwordPolicyError('a'.repeat(PASSWORD_MAX_LENGTH))).toBeNull();
    expect(
      passwordPolicyError('a'.repeat(PASSWORD_MAX_LENGTH + 1)),
    ).not.toBeNull();
  });
});
