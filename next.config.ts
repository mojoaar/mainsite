import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const nextConfig: NextConfig = {
  output: 'standalone',
  experimental: {
    // Admin avatar and media uploads allow up to 5 MB plus multipart overhead.
    serverActions: { bodySizeLimit: '6mb' },
  },
  // shortcut: no image disk cache because AppleDouble volumes can expose ._
  // sidecars first in cache dirs; upgrade if the filesystem is always clean.
  images: { maximumDiskCacheSize: 0 },
  async rewrites() {
    return [
      { source: '/opengraph-image', destination: '/api/og/en' },
      { source: '/da/opengraph-image', destination: '/api/og/da' },
    ];
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          { key: 'X-Frame-Options', value: 'DENY' },
          {
            key: 'Permissions-Policy',
            value:
              'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
          },
        ],
      },
    ];
  },
};

const withNextIntl = createNextIntlPlugin();

export default withNextIntl(nextConfig);
