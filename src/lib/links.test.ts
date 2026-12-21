import { describe, expect, it } from 'vitest';
import * as links from './links';
import * as ogImage from './og-image';

describe('asset path helpers', () => {
  it('accepts safe root-relative paths and rejects traversal, encoding, query, and empty segments', () => {
    expect(links.isRootRelativeAssetPath('/avatar-2024.png')).toBe(true);
    expect(links.isRootRelativeAssetPath('/images/team.png')).toBe(true);
    for (const bad of [
      '/a/../b.png',
      '/a/./b.png',
      '/a%2Fb.png',
      '/a.png?x=1',
      '/a.png#x',
      '//cdn.example.com/a.png',
      '/a\\b.png',
      '/a//b.png',
      '/a/',
      '/a\tb.png',
      'relative.png',
      '',
    ]) {
      expect(links.isRootRelativeAssetPath(bad)).toBe(false);
    }
  });

  it('accepts only png, jpg, and jpeg avatars', () => {
    for (const valid of [
      '/avatar-2024.png',
      '/images/team.png',
      '/media/foo.png',
      '/x.jpg',
      '/x.jpeg',
    ]) {
      expect(links.isAvatarAssetPath(valid)).toBe(true);
    }
    for (const bad of [
      '/admin',
      '/a/../b.png',
      '/a%2Fb.png',
      '/a.png?x=1',
      '/avatar.gif',
      '/avatar.svg',
      '/avatar.webp',
      'https://example.com/a.png',
    ]) {
      expect(links.isAvatarAssetPath(bad)).toBe(false);
    }
  });

  it('accepts only ico, png, and svg favicons', () => {
    for (const valid of ['/favicon.ico', '/favicon.png', '/favicon.svg']) {
      expect(links.isFaviconAssetPath(valid)).toBe(true);
    }
    for (const bad of [
      '/admin',
      '/favicon.gif',
      '/a/../favicon.ico',
      '/favicon.ico?x=1',
    ]) {
      expect(links.isFaviconAssetPath(bad)).toBe(false);
    }
  });

  it('detects avatar MIME types for supported formats only', () => {
    expect(ogImage.avatarMimeType('/x.jpeg')).toBe('image/jpeg');
    expect(ogImage.avatarMimeType('/x.jpg')).toBe('image/jpeg');
    expect(ogImage.avatarMimeType('/x.png')).toBe('image/png');
    expect(ogImage.avatarMimeType('/x.svg')).toBeNull();
    expect(ogImage.avatarMimeType('/x.gif')).toBeNull();
    expect(ogImage.avatarMimeType('/x.png?x=1')).toBeNull();
    expect(ogImage.avatarMimeType('/a/../x.png')).toBeNull();
  });
});
