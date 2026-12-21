import { MAX_ASSET_PATH_LENGTH } from '../services/limits';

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
 * protocol URLs, protocol-relative `//`, empty/trailing segments, `.` or `..`
 * segments, percent encoding, query/hash, whitespace/control characters,
 * backslashes, and paths over the asset length limit.
 */
export function isRootRelativeAssetPath(
  value: string | null | undefined,
): boolean {
  if (!value || value.length > MAX_ASSET_PATH_LENGTH) return false;
  if (!value.startsWith('/')) return false;
  if (value.startsWith('//')) return false;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value)) return false;
  if (value.includes('\\')) return false;
  if (value.includes('%')) return false;
  if (/[?#\s]/.test(value)) return false;
  if (/[\x00-\x1f\x7f]/.test(value)) return false;
  const segments = value.slice(1).split('/');
  if (
    segments.some(
      (segment) => segment === '' || segment === '.' || segment === '..',
    )
  ) {
    return false;
  }
  return true;
}

function hasAssetExtension(
  value: string | null | undefined,
  extensions: readonly string[],
): boolean {
  if (!isRootRelativeAssetPath(value)) return false;
  const lower = (value as string).toLowerCase();
  const filename = lower.slice(lower.lastIndexOf('/') + 1);
  return extensions.some(
    (extension) =>
      lower.endsWith(extension) && filename.length > extension.length,
  );
}

export function isAvatarAssetPath(value: string | null | undefined): boolean {
  return hasAssetExtension(value, ['.png', '.jpg', '.jpeg']);
}

export function isFaviconAssetPath(value: string | null | undefined): boolean {
  return hasAssetExtension(value, ['.ico', '.png', '.svg']);
}
