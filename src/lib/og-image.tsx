import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ImageResponse } from 'next/og';
import { getAssetContentByFilename } from '../services/media';
import { getPublicProfile } from '../services/profile';
import type { Locale } from '../services/types';
import { isAvatarAssetPath } from './links';

export const ogImageSize = { width: 1200, height: 630 };

export function avatarMimeType(
  assetPath: string,
): 'image/png' | 'image/jpeg' | null {
  if (!isAvatarAssetPath(assetPath)) return null;
  const lower = assetPath.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return null;
}

export async function readAvatar(
  avatarPath: string | null,
): Promise<string | null> {
  if (!avatarPath) return null;
  const mime = avatarMimeType(avatarPath);
  if (!mime) return null;
  if (avatarPath.startsWith('/media/')) {
    const content = getAssetContentByFilename(
      avatarPath.slice('/media/'.length),
    );
    if (content) {
      return `data:${content.mime};base64,${content.data.toString('base64')}`;
    }
  }
  const publicDir = path.resolve(process.cwd(), 'public');
  const fullPath = path.resolve(publicDir, avatarPath.replace(/^\/+/, ''));
  if (!fullPath.startsWith(publicDir + path.sep)) return null;
  try {
    const data = await readFile(fullPath);
    return `data:${mime};base64,${data.toString('base64')}`;
  } catch {
    return null;
  }
}

export async function renderOgImage(locale: Locale): Promise<ImageResponse> {
  const profile = getPublicProfile(locale);
  const avatar = await readAvatar(profile.avatarPath);
  const initial =
    (profile.name.trim() || profile.siteName.trim()).charAt(0).toUpperCase() ||
    '?';

  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '72px',
        background: '#0d1014',
        color: '#eef1f4',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ fontSize: 32, color: '#5eead4', fontWeight: 600 }}>
          {profile.siteTitle?.trim() || profile.siteName}
        </div>
        {avatar ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={avatar}
            alt=""
            width={132}
            height={132}
            style={{
              width: 132,
              height: 132,
              borderRadius: 66,
              objectFit: 'cover',
              border: '4px solid #2a333f',
            }}
          />
        ) : (
          <div
            style={{
              width: 132,
              height: 132,
              borderRadius: 66,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: '#1c232c',
              border: '4px solid #2a333f',
              fontSize: 56,
              fontWeight: 700,
              color: '#5eead4',
            }}
          >
            {initial}
          </div>
        )}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div style={{ fontSize: 80, fontWeight: 700, lineHeight: 1.05 }}>
          {profile.name}
        </div>
        {profile.tagline && (
          <div style={{ fontSize: 34, color: '#a3adba' }}>
            {profile.tagline}
          </div>
        )}
      </div>
    </div>,
    { ...ogImageSize },
  );
}
