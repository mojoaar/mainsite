import { describe, expect, it } from 'vitest';
import { seasonalEffectFor } from './seasonal';

describe('seasonalEffectFor', () => {
  it('shows snow through December except New Year Eve', () => {
    expect(seasonalEffectFor(new Date(2026, 11, 1, 0, 0))).toBe('snow');
    expect(seasonalEffectFor(new Date(2026, 11, 15, 12, 0))).toBe('snow');
    expect(seasonalEffectFor(new Date(2026, 11, 30, 23, 59))).toBe('snow');
  });

  it('shows fireworks on December 31', () => {
    expect(seasonalEffectFor(new Date(2026, 11, 31, 0, 0))).toBe('fireworks');
    expect(seasonalEffectFor(new Date(2026, 11, 31, 23, 59))).toBe('fireworks');
  });

  it('is inactive outside December', () => {
    expect(seasonalEffectFor(new Date(2026, 0, 1, 0, 0))).toBeNull();
    expect(seasonalEffectFor(new Date(2026, 10, 30, 12, 0))).toBeNull();
    expect(seasonalEffectFor(new Date(2027, 0, 15, 12, 0))).toBeNull();
  });
});
