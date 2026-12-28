import { describe, expect, it } from 'vitest';
import {
  buildShareLinks,
  isValidMastodonInstance,
  mastodonShareLink,
  normalizeMastodonInstance,
} from './ShareWidget';

describe('ShareWidget helpers', () => {
  it('normalizes and validates Mastodon instances', () => {
    expect(normalizeMastodonInstance('  HTTPS://Mastodon.Social/ ')).toBe(
      'mastodon.social',
    );
    expect(isValidMastodonInstance('mastodon.social')).toBe(true);
    expect(isValidMastodonInstance('https://floss.social/')).toBe(true);
    expect(isValidMastodonInstance('not a domain')).toBe(false);
    expect(isValidMastodonInstance('localhost')).toBe(false);
  });

  it('builds encoded share intent URLs for each network', () => {
    const url = 'https://example.com/blog/hello world?x=1&y=2';
    const title = 'Hello & goodbye';
    const links = buildShareLinks(url, title);
    const encodedUrl = encodeURIComponent(url);
    const encodedTitle = encodeURIComponent(title);
    expect(links.facebook).toBe(
      `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
    );
    expect(links.x).toBe(
      `https://x.com/intent/tweet?url=${encodedUrl}&text=${encodedTitle}`,
    );
    expect(links.linkedin).toBe(
      `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`,
    );
    expect(links.bluesky).toBe(
      `https://bsky.app/intent/compose?text=${encodeURIComponent(`${title} ${url}`)}`,
    );
  });

  it('builds Mastodon share URLs with an encoded title and link', () => {
    expect(
      mastodonShareLink('mastodon.social', 'https://example.com/post', 'Hi'),
    ).toBe(
      `https://mastodon.social/share?text=${encodeURIComponent(
        'Hi https://example.com/post',
      )}`,
    );
  });
});
