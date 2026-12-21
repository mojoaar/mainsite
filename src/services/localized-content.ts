import { AppError } from '../lib/errors';
import { parseOrThrow, reorderSchema } from './schemas';
import type { Locale } from './types';

export type LocalizedTranslationMap = Record<Locale, string | null>;

export function emptyTranslationMap(): LocalizedTranslationMap {
  return { en: null, da: null };
}

export function localizedTranslation(
  translations: LocalizedTranslationMap,
  locale: Locale,
): string | null {
  return translations[locale] ?? translations.en ?? null;
}

export function mergeTranslationMap(
  current: LocalizedTranslationMap,
  patch: Partial<Record<Locale, string | null | undefined>>,
): LocalizedTranslationMap {
  return {
    en: patch.en !== undefined ? patch.en : current.en,
    da: patch.da !== undefined ? patch.da : current.da,
  };
}

export function validateReorder<T extends { id: number; sortOrder: number }>(
  current: T[],
  idsInput: unknown,
  entityLabel: string,
): { ids: number[]; byId: Map<number, T> } {
  const parsed = parseOrThrow(reorderSchema, { ids: idsInput });
  const byId = new Map(current.map((row) => [row.id, row]));
  const unique = new Set(parsed.ids);
  const isPermutation =
    parsed.ids.length === current.length &&
    unique.size === parsed.ids.length &&
    parsed.ids.every((id) => byId.has(id));
  if (!isPermutation) {
    throw new AppError(
      'validation_error',
      422,
      `ids must be a permutation of all ${entityLabel} ids`,
      { expected: current.map((row) => row.id), received: parsed.ids },
    );
  }
  return { ids: parsed.ids, byId };
}
