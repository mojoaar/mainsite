import { describe, expect, it } from 'vitest';
import { registryEntries } from './registry';

describe('admin registry', () => {
  it('orders sidebar entries for content, operations, revisions, and docs', () => {
    expect(registryEntries.map((entry) => entry.label)).toEqual([
      'Dashboard',
      'Profile',
      'Services',
      'Projects',
      'Experience',
      'Skills',
      'Media',
      'Blog',
      'Comments',
      'Messages',
      'Site',
      'Backups',
      'API Tokens',
      'Revisions',
      'Docs',
    ]);
  });
});
