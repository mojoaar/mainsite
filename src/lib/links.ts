export function safeHttpUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? value : null;
  } catch {
    return null;
  }
}

/**
 * True for a root-relative static asset path like `/avatar.png`. Rejects
 * protocol URLs, protocol-relative `//`, parent traversal, query/hash,
 * whitespace/control characters, and backslashes.
 */
export function isRootRelativeAssetPath(
  value: string | null | undefined,
): boolean {
  if (!value || !value.startsWith('/')) return false;
  if (value.startsWith('//')) return false;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value)) return false;
  if (value.includes('\\')) return false;
  if (value.includes('..')) return false;
  if (/[?#\s]/.test(value)) return false;
  if (/[\x00-\x1f\x7f]/.test(value)) return false;
  return true;
}
