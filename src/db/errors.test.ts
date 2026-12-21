import { describe, expect, it } from 'vitest';
import { isUniqueConstraintError } from './errors';
import { withTestDb } from './test-db';

describe('isUniqueConstraintError', () => {
  it('recognizes a real duplicate slug unique constraint error', async () => {
    await withTestDb((db) => {
      const insert = db.prepare(
        "INSERT INTO projects (slug, name, visibility, sort_order, published, created_at, updated_at) VALUES (?, ?, 'public', ?, 1, 't', 't')",
      );
      insert.run('duplicate', 'First', 0);
      let caught: unknown;
      try {
        insert.run('duplicate', 'Second', 1);
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(Error);
      expect(isUniqueConstraintError(caught)).toBe(true);
    });
  });

  it('recognizes primary key constraint codes', () => {
    expect(
      isUniqueConstraintError({ code: 'SQLITE_CONSTRAINT_PRIMARYKEY' }),
    ).toBe(true);
  });

  it('does not match message text or other errors', () => {
    expect(isUniqueConstraintError(new Error('UNIQUE constraint failed'))).toBe(
      false,
    );
    expect(isUniqueConstraintError({ code: 'SQLITE_CONSTRAINT_CHECK' })).toBe(
      false,
    );
    expect(isUniqueConstraintError(null)).toBe(false);
    expect(isUniqueConstraintError(undefined)).toBe(false);
  });
});
