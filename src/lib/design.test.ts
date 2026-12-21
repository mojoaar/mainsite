import { describe, expect, it } from 'vitest';
import { designFor, isDesignDirection } from './design';

describe('designFor', () => {
  it('uses Original for legacy or missing stored directions', () => {
    for (const direction of [
      'original',
      'editorial',
      'console',
      null,
      undefined,
    ] as const) {
      const design = designFor(direction);
      expect(design.direction).toBe('original');
      expect(design.label).toBe('Original');
    }
  });

  it('recognizes only Original as a current design direction', () => {
    expect(isDesignDirection('original')).toBe(true);
    expect(isDesignDirection('editorial')).toBe(false);
    expect(isDesignDirection('console')).toBe(false);
    expect(isDesignDirection(null)).toBe(false);
  });
});
