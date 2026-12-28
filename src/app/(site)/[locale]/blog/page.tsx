import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { isLocale, localePath } from '../../../../i18n/locales';
import { canonicalUrl, localeAlternates } from '../../../../lib/seo';
import { listPublishedPosts } from '../../../../services/posts';
import { getRequestProfile } from '../../../../services/public-reads';
import { SiteFooter } from '../../../../components/themes/original/SiteFooter';
import { SiteHeader } from '../../../../components/themes/original/SiteHeader';

export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string; tag?: string }>;
};

function formatPostDate(value: string, locale: 'en' | 'da'): string {
  return new Intl.DateTimeFormat(locale === 'da' ? 'da-DK' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(new Date(value));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: rawLocale } = await params;
  if (!isLocale(rawLocale)) return {};
  const locale = rawLocale;
  const profile = getRequestProfile(locale);
  if (!profile.blogEnabled) return {};
  const t = await getTranslations({ locale, namespace: 'blog' });
  const title = t('title');
  const description = t('intro');
  const url = canonicalUrl(locale, '/blog');
  const ogImage = localePath(locale, '/opengraph-image');
  const siteName = profile.siteTitle?.trim() || profile.siteName;
  return {
    title,
    description,
    alternates: {
      canonical: url,
      languages: localeAlternates('/blog'),
    },
    openGraph: {
      type: 'website',
      locale: locale === 'da' ? 'da_DK' : 'en_US',
      siteName,
      title,
      description,
      url,
      images: [{ url: ogImage, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [ogImage],
    },
  };
}

export default async function BlogIndexPage({ params, searchParams }: Props) {
  const { locale: rawLocale } = await params;
  if (!isLocale(rawLocale)) notFound();
  const locale = rawLocale;
  const profile = getRequestProfile(locale);
  if (!profile.blogEnabled) notFound();

  const query = await searchParams;
  const q = typeof query.q === 'string' ? query.q.trim() : '';
  const tag = typeof query.tag === 'string' ? query.tag.trim() : '';
  const allPosts = listPublishedPosts({ locale });
  const posts = listPublishedPosts({
    locale,
    query: q || undefined,
    tag: tag || undefined,
  });
  const allTags = Array.from(
    new Set(allPosts.flatMap((post) => post.tags)),
  ).sort((a, b) => a.localeCompare(b));
  const base = localePath(locale, '/blog');
  const t = await getTranslations({ locale, namespace: 'blog' });
  const tRoot = await getTranslations({ locale });

  return (
    <div className="site or-site" data-locale={locale}>
      <a className="skip-link" href="#main">
        {tRoot('skip')}
      </a>
      <SiteHeader profile={profile} locale={locale} />
      <main id="main" className="site-main or-main">
        <section className="or-section">
          <div className="or-container or-blog">
            <div className="or-section__head">
              <p className="or-kicker">~/blog</p>
              <h1 className="or-section__title">{t('title')}</h1>
              <p className="or-section__intro">{t('intro')}</p>
            </div>
            <form
              className="or-blog__search"
              action={base}
              method="get"
              role="search"
              aria-label={t('searchLabel')}
            >
              <label className="sr-only" htmlFor="blog-search">
                {t('searchLabel')}
              </label>
              <input
                id="blog-search"
                className="or-input"
                type="search"
                name="q"
                defaultValue={q}
                placeholder={t('searchPlaceholder')}
              />
              {tag && <input type="hidden" name="tag" value={tag} />}
              <button className="or-btn or-btn--primary" type="submit">
                {t('searchButton')}
              </button>
              {(q || tag) && (
                <Link className="or-btn" href={base}>
                  {t('clearSearch')}
                </Link>
              )}
            </form>
            {allTags.length > 0 && (
              <div className="or-blog__filters" aria-label={t('allTags')}>
                <Link
                  className={tag ? 'or-tag' : 'or-tag or-tag--active'}
                  href={base}
                >
                  {t('allTags')}
                </Link>
                {allTags.map((item) => (
                  <Link
                    key={item}
                    className={
                      tag === item ? 'or-tag or-tag--active' : 'or-tag'
                    }
                    href={`${base}?tag=${encodeURIComponent(item)}`}
                    aria-label={t('filterTagAria', { tag: item })}
                  >
                    {item}
                  </Link>
                ))}
              </div>
            )}
            {posts.length === 0 ? (
              <p className="or-blog__empty">
                {q || tag ? t('noResults') : t('empty')}
              </p>
            ) : (
              <div className="or-blog__grid">
                {posts.map((post) => (
                  <article
                    className="or-card or-blog-card"
                    data-testid="blog-card"
                    key={post.id}
                  >
                    {post.coverImage && (
                      <Link
                        href={localePath(locale, `/blog/${post.slug}`)}
                        className="or-blog-card__cover"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={post.coverImage.url}
                          alt={post.coverImage.alt}
                          loading="lazy"
                        />
                      </Link>
                    )}
                    <div className="or-blog-card__body">
                      <p className="or-blog__meta">
                        <time dateTime={post.publishedAt}>
                          {formatPostDate(post.publishedAt, locale)}
                        </time>
                      </p>
                      <h2 className="or-blog-card__title">
                        <Link href={localePath(locale, `/blog/${post.slug}`)}>
                          {post.title}
                        </Link>
                      </h2>
                      {post.excerpt && (
                        <p className="or-blog-card__excerpt">{post.excerpt}</p>
                      )}
                      {post.tags.length > 0 && (
                        <ul className="or-blog__tags">
                          {post.tags.map((item) => (
                            <li key={item}>
                              <Link
                                className="or-tag"
                                href={`${base}?tag=${encodeURIComponent(item)}`}
                              >
                                {item}
                              </Link>
                            </li>
                          ))}
                        </ul>
                      )}
                      <Link
                        className="or-blog-card__read-more"
                        href={localePath(locale, `/blog/${post.slug}`)}
                      >
                        {t('readMore')} <span aria-hidden="true">→</span>
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>
      </main>
      <SiteFooter profile={profile} locale={locale} />
    </div>
  );
}
