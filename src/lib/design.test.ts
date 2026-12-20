import { describe, expect, it } from 'vitest';
import { designFor } from './design';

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
});
