import { describe, expect, it } from 'vitest';
import { AppError } from './errors';
import { parseFormId, parseId } from './ids';

describe('parseId', () => {
  it('parses positive integer ids', () => {
    expect(parseId('12', 'Project')).toBe(12);
  });

  it.each([
    '0',
    '-1',
    '1.5',
    '9007199254740993',
    ' 12',
    '12 ',
    '12\n',
    '',
    'abc',
    '01',
  ])('rejects invalid id %j with not_found 404', (raw) => {
    let caught: unknown;
    try {
      parseId(raw, 'Project');
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(AppError);
    expect(caught).toMatchObject({
      code: 'not_found',
      status: 404,
      message: 'Project not found',
    });
  });
});

describe('parseFormId', () => {
  it('reads and trims a form id', () => {
    const data = new FormData();
    data.set('id', ' 12 ');
    expect(parseFormId(data, 'id', 'Project')).toBe(12);
  });

  it('rejects missing and invalid form ids', () => {
    const data = new FormData();
    expect(() => parseFormId(data, 'id', 'Project')).toThrow(AppError);
    data.set('id', '0');
    expect(() => parseFormId(data, 'id', 'Project')).toThrow(AppError);
  });
});
