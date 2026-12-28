'use client';

import { Check, Copy, ExternalLink, Share2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import type { Locale } from '../../services/types';

const MASTODON_INSTANCE_KEY = 'mainsite-mastodon-instance';
const MASTODON_DOMAIN_PATTERN = /^[a-z0-9.-]+\.[a-z]{2,}$/;

export function normalizeMastodonInstance(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/+$/, '');
}

export function isValidMastodonInstance(value: string): boolean {
  return MASTODON_DOMAIN_PATTERN.test(normalizeMastodonInstance(value));
}

export function buildShareLinks(
  url: string,
  title: string,
): Record<'facebook' | 'x' | 'linkedin' | 'bluesky', string> {
  const encodedUrl = encodeURIComponent(url);
  const encodedTitle = encodeURIComponent(title);
  const text = encodeURIComponent(`${title} ${url}`);
  return {
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
    x: `https://x.com/intent/tweet?url=${encodedUrl}&text=${encodedTitle}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`,
    bluesky: `https://bsky.app/intent/compose?text=${text}`,
  };
}

export function mastodonShareLink(
  instance: string,
  url: string,
  title: string,
): string {
  return `https://${instance}/share?text=${encodeURIComponent(`${title} ${url}`)}`;
}

export function ShareWidget({
  url,
  title,
  locale,
}: {
  url: string;
  title: string;
  locale: Locale;
}) {
  const t = useTranslations('blog');
  const links = buildShareLinks(url, title);
  const [instance, setInstance] = useState('mastodon.social');
  const [showMastodon, setShowMastodon] = useState(false);
  const [mastodonError, setMastodonError] = useState(false);
  const [copied, setCopied] = useState<'idle' | 'copied' | 'failed'>('idle');

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(MASTODON_INSTANCE_KEY);
    } catch {
      // Storage can be unavailable in locked-down browsers.
    }
    if (!saved || !isValidMastodonInstance(saved)) return;
    const normalized = normalizeMastodonInstance(saved);
    const timer = window.setTimeout(() => setInstance(normalized), 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied('copied');
      window.setTimeout(() => setCopied('idle'), 2000);
    } catch {
      setCopied('failed');
    }
  }

  const cleanInstance = normalizeMastodonInstance(instance);

  return (
    <section className="or-share" aria-label={t('shareLabel')}>
      <p className="or-share__label">
        <Share2 size={16} aria-hidden="true" />
        {t('shareLabel')}
      </p>
      <div className="or-share__buttons">
        <a
          className="or-share__link"
          data-testid="share-facebook"
          href={links.facebook}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t('shareFacebook')}
          title={t('shareFacebook')}
        >
          Facebook
        </a>
        <a
          className="or-share__link"
          data-testid="share-x"
          href={links.x}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t('shareX')}
          title={t('shareX')}
        >
          X
        </a>
        <a
          className="or-share__link"
          data-testid="share-linkedin"
          href={links.linkedin}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t('shareLinkedIn')}
          title={t('shareLinkedIn')}
        >
          LinkedIn
        </a>
        <a
          className="or-share__link"
          data-testid="share-bluesky"
          href={links.bluesky}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t('shareBluesky')}
          title={t('shareBluesky')}
        >
          Bluesky
        </a>
        <button
          type="button"
          className="or-share__link"
          data-testid="share-mastodon"
          aria-label={t('shareMastodon')}
          aria-expanded={showMastodon}
          onClick={() => setShowMastodon((open) => !open)}
        >
          Mastodon
        </button>
        <button
          type="button"
          className="or-share__link"
          data-testid="share-copy"
          aria-label={t('copyLink')}
          onClick={copyLink}
        >
          {copied === 'copied' ? (
            <Check size={15} aria-hidden="true" />
          ) : (
            <Copy size={15} aria-hidden="true" />
          )}
          {copied === 'copied'
            ? t('linkCopied')
            : copied === 'failed'
              ? t('copyFailed')
              : t('copyLink')}
        </button>
      </div>
      {showMastodon && (
        <div className="or-share__mastodon">
          <label htmlFor="mastodon-instance">
            {t('mastodonInstanceLabel')}
          </label>
          <input
            id="mastodon-instance"
            className="or-input"
            type="text"
            value={instance}
            onChange={(event) => {
              setInstance(event.target.value);
              setMastodonError(false);
            }}
            placeholder={t('mastodonInstancePlaceholder')}
          />
          <a
            className="or-share__link"
            data-testid="share-mastodon-open"
            href={
              isValidMastodonInstance(cleanInstance)
                ? mastodonShareLink(cleanInstance, url, title)
                : '#'
            }
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t('mastodonShare')}
            onClick={(event) => {
              if (!isValidMastodonInstance(cleanInstance)) {
                event.preventDefault();
                setMastodonError(true);
                return;
              }
              try {
                window.localStorage.setItem(
                  MASTODON_INSTANCE_KEY,
                  cleanInstance,
                );
              } catch {
                // Storage can be unavailable in locked-down browsers.
              }
            }}
          >
            <ExternalLink size={15} aria-hidden="true" />
            {t('mastodonShare')}
          </a>
          {mastodonError && (
            <p className="or-share__error" role="alert">
              {t('mastodonInvalid')}
            </p>
          )}
        </div>
      )}
      {locale === 'da' ? (
        <span className="sr-only" data-locale={locale} />
      ) : null}
    </section>
  );
}
