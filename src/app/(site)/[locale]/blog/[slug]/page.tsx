import { headers } from 'next/headers';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { isLocale, localePath } from '../../../../../i18n/locales';
import {
  buildBlogPostingJsonLd,
  canonicalUrl,
  localeAlternates,
  serializeJsonLd,
} from '../../../../../lib/seo';
import { getPublishedPostBySlug } from '../../../../../services/posts';
import { getTurnstileSiteKey } from '../../../../../lib/turnstile';
import { getRequestProfile } from '../../../../../services/public-reads';
import { MarkdownContent } from '../../../../../components/blog/MarkdownContent';
import { CommentsSection } from '../../../../../components/blog/CommentsSection';
import { ShareWidget } from '../../../../../components/blog/ShareWidget';
import { SiteFooter } from '../../../../../components/themes/original/SiteFooter';
import { SiteHeader } from '../../../../../components/themes/original/SiteHeader';

export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ locale: string; slug: string }>;
};

function formatPostDate(value: string, locale: 'en' | 'da'): string {
  return new Intl.DateTimeFormat(locale === 'da' ? 'da-DK' : 'en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(new Date(value));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: rawLocale, slug } = await params;
  if (!isLocale(rawLocale)) return {};
  const locale = rawLocale;
  const profile = getRequestProfile(locale);
  if (!profile.blogEnabled) return {};
  const post = getPublishedPostBySlug(slug, locale);
  if (!post) return {};
  const url = canonicalUrl(locale, `/blog/${post.slug}`);
  const description = post.excerpt ?? '';
  const image = post.coverImage?.url ?? localePath(locale, '/opengraph-image');
  const siteName = profile.siteTitle?.trim() || profile.siteName;
  return {
    title: post.title,
    description,
    alternates: {
      canonical: url,
      languages: localeAlternates(`/blog/${post.slug}`),
    },
    openGraph: {
      type: 'article',
      locale: locale === 'da' ? 'da_DK' : 'en_US',
      siteName,
      title: post.title,
      description,
      url,
      publishedTime: post.publishedAt,
      tags: post.tags,
      images: [{ url: image, width: 1200, height: 630, alt: post.title }],
    },
    twitter: {
      card: 'summary_large_image',
      title: post.title,
      description,
      images: [image],
    },
  };
}

export default async function BlogPostPage({ params }: Props) {
  const nonce = (await headers()).get('x-nonce') ?? '';
  const { locale: rawLocale, slug } = await params;
  if (!isLocale(rawLocale)) notFound();
  const locale = rawLocale;
  const profile = getRequestProfile(locale);
  if (!profile.blogEnabled) notFound();
  const post = getPublishedPostBySlug(slug, locale);
  if (!post) notFound();
  const t = await getTranslations({ locale, namespace: 'blog' });
  const tRoot = await getTranslations({ locale });
  const base = localePath(locale, '/blog');
  const url = canonicalUrl(locale, `/blog/${post.slug}`);

  return (
    <div className="site or-site" data-locale={locale}>
      <a className="skip-link" href="#main">
        {tRoot('skip')}
      </a>
      <SiteHeader profile={profile} locale={locale} />
      <main id="main" className="site-main or-main">
        <article className="or-section">
          <div className="or-container or-blog-post">
            <Link className="or-blog__back" href={base}>
              {t('backToBlog')}
            </Link>
            <header className="or-blog-post__head">
              <h1 className="or-blog-post__title">{post.title}</h1>
              <p className="or-blog__meta">
                <time dateTime={post.publishedAt}>
                  {formatPostDate(post.publishedAt, locale)}
                </time>
              </p>
              {post.tags.length > 0 && (
                <ul className="or-blog__tags">
                  {post.tags.map((tag) => (
                    <li key={tag}>
                      <Link
                        className="or-tag"
                        href={`${base}?tag=${encodeURIComponent(tag)}`}
                      >
                        {tag}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </header>
            {post.coverImage && (
              <div className="or-blog-post__cover">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={post.coverImage.url}
                  alt={post.coverImage.alt}
                  loading="eager"
                />
              </div>
            )}
            <MarkdownContent markdown={post.body} />
            <ShareWidget url={url} title={post.title} locale={locale} />
          </div>
          <CommentsSection
            postId={post.id}
            postSlug={post.slug}
            locale={locale}
            siteKey={getTurnstileSiteKey()}
            nonce={nonce}
          />
        </article>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: serializeJsonLd(
              buildBlogPostingJsonLd(post, profile, locale),
            ),
          }}
        />
      </main>
      <SiteFooter profile={profile} locale={locale} />
    </div>
  );
}
