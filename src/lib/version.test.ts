import { describe, expect, it } from 'vitest';
import packageJson from '../../package.json';
import { apiVersion } from './version';

describe('apiVersion', () => {
  it('matches the package.json version', () => {
    expect(apiVersion).toBe(packageJson.version);
  });
});
