import { describe, expect, it } from 'vitest';
import { AppError } from '../lib/errors';
import {
  emptyTranslationMap,
  localizedTranslation,
  mergeTranslationMap,
  validateReorder,
  type LocalizedTranslationMap,
} from './localized-content';

function expectAppError(
  fn: () => unknown,
  code: string,
  status: number,
): AppError {
  let caught: unknown;
  try {
    fn();
  } catch (err) {
    caught = err;
  }
  expect(caught).toBeInstanceOf(AppError);
  const appErr = caught as AppError;
  expect(appErr.code).toBe(code);
  expect(appErr.status).toBe(status);
  return appErr;
}

interface Row {
  id: number;
  sortOrder: number;
}

describe('localized content helpers', () => {
  it('returns an empty translation map with both locales null', () => {
    expect(emptyTranslationMap()).toEqual({ en: null, da: null });
    expect(Object.keys(emptyTranslationMap()).sort()).toEqual(['da', 'en']);
  });

  it('falls back to EN when the locale value is null and to null when both are null', () => {
    const map: LocalizedTranslationMap = { en: 'Hello', da: 'Hej' };
    expect(localizedTranslation(map, 'en')).toBe('Hello');
    expect(localizedTranslation(map, 'da')).toBe('Hej');
    expect(localizedTranslation({ en: 'Hello', da: null }, 'da')).toBe('Hello');
    expect(localizedTranslation({ en: null, da: 'Hej' }, 'en')).toBeNull();
    expect(localizedTranslation({ en: null, da: null }, 'da')).toBeNull();
  });

  it('merges a patch without mutating the current map', () => {
    const current: LocalizedTranslationMap = { en: 'A', da: 'B' };
    const merged = mergeTranslationMap(current, { da: 'B2' });
    expect(merged).toEqual({ en: 'A', da: 'B2' });
    expect(current).toEqual({ en: 'A', da: 'B' });
    expect(mergeTranslationMap(current, {})).toEqual({ en: 'A', da: 'B' });
  });

  it('lets null clear and undefined leave the current value', () => {
    const current: LocalizedTranslationMap = { en: 'A', da: 'B' };
    expect(mergeTranslationMap(current, { da: null })).toEqual({
      en: 'A',
      da: null,
    });
    expect(mergeTranslationMap(current, { en: null })).toEqual({
      en: null,
      da: 'B',
    });
    expect(mergeTranslationMap(current, { da: undefined })).toEqual({
      en: 'A',
      da: 'B',
    });
    expect(mergeTranslationMap(current, { en: undefined })).toEqual({
      en: 'A',
      da: 'B',
    });
    expect(mergeTranslationMap(current, { en: 'A2', da: undefined })).toEqual({
      en: 'A2',
      da: 'B',
    });
  });

  it('accepts a valid permutation and returns ids and byId', () => {
    const rows: Row[] = [
      { id: 1, sortOrder: 0 },
      { id: 2, sortOrder: 1 },
      { id: 3, sortOrder: 2 },
    ];
    const { ids, byId } = validateReorder(rows, [3, 1, 2], 'project');
    expect(ids).toEqual([3, 1, 2]);
    expect(byId.get(1)).toBe(rows[0]);
    expect(byId.get(2)).toBe(rows[1]);
    expect(byId.get(3)).toBe(rows[2]);
  });

  it('rejects a missing id with the expected details shape', () => {
    const rows: Row[] = [
      { id: 1, sortOrder: 0 },
      { id: 2, sortOrder: 1 },
    ];
    const err = expectAppError(
      () => validateReorder(rows, [1], 'project'),
      'validation_error',
      422,
    );
    expect(err.message).toBe('ids must be a permutation of all project ids');
    expect(err.details).toEqual({ expected: [1, 2], received: [1] });
  });

  it('rejects an extra id', () => {
    const rows: Row[] = [
      { id: 1, sortOrder: 0 },
      { id: 2, sortOrder: 1 },
    ];
    const err = expectAppError(
      () => validateReorder(rows, [1, 2, 999], 'experience'),
      'validation_error',
      422,
    );
    expect(err.message).toBe('ids must be a permutation of all experience ids');
    expect(err.details).toEqual({ expected: [1, 2], received: [1, 2, 999] });
  });

  it('rejects a duplicate id', () => {
    const rows: Row[] = [
      { id: 1, sortOrder: 0 },
      { id: 2, sortOrder: 1 },
    ];
    const err = expectAppError(
      () => validateReorder(rows, [1, 1], 'skill'),
      'validation_error',
      422,
    );
    expect(err.message).toBe('ids must be a permutation of all skill ids');
    expect(err.details).toEqual({ expected: [1, 2], received: [1, 1] });
  });

  it('rejects a wrong count and an empty list', () => {
    const rows: Row[] = [
      { id: 1, sortOrder: 0 },
      { id: 2, sortOrder: 1 },
      { id: 3, sortOrder: 2 },
    ];
    for (const bad of [[1, 2], [1, 2, 3, 3], []]) {
      expectAppError(
        () => validateReorder(rows, bad, 'project'),
        'validation_error',
        422,
      );
    }
  });

  it('rejects malformed id input through the reorder schema', () => {
    const rows: Row[] = [{ id: 1, sortOrder: 0 }];
    for (const bad of [['1'], [0], [1.5], 'not-an-array', null]) {
      expectAppError(
        () => validateReorder(rows, bad, 'project'),
        'validation_error',
        422,
      );
    }
  });
});
