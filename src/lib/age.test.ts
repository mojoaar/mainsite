import { describe, expect, it } from 'vitest';
import { calculateAge } from './age';

describe('calculateAge', () => {
  it('returns age before the birthday', () => {
    expect(calculateAge('1980-08-13', new Date('2026-08-12T12:00:00Z'))).toBe(
      45,
    );
  });

  it('returns age on the birthday', () => {
    expect(calculateAge('1980-08-13', new Date('2026-08-13T12:00:00Z'))).toBe(
      46,
    );
  });

  it('returns null for invalid dates', () => {
    expect(calculateAge('bad', new Date('2026-08-12T12:00:00Z'))).toBeNull();
    expect(
      calculateAge('2026-02-31', new Date('2026-08-12T12:00:00Z')),
    ).toBeNull();
    expect(
      calculateAge('2030-01-01', new Date('2026-08-12T12:00:00Z')),
    ).toBeNull();
  });
});
