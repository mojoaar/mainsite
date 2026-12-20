import type { MetadataRoute } from 'next';
import { getEnv } from '../lib/env';

export const dynamic = 'force-dynamic';

function siteBaseUrl(): string {
  return getEnv().APP_URL.replace(/\/+$/, '');
}

export default function robots(): MetadataRoute.Robots {
  const baseUrl = siteBaseUrl();
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/admin', '/api', '/preview'],
    },
    sitemap: `${baseUrl}/sitemap.xml`,
    host: baseUrl,
  };
}
