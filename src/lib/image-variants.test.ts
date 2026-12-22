import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { AppError } from './errors';
import {
  ASSET_VARIANT_SPECS,
  buildAssetVariants,
  buildSingleAssetVariant,
  isAssetVariantName,
} from './image-variants';

async function makePng(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 120, g: 160, b: 200, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

async function makeJpeg(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 200, g: 100, b: 50 },
    },
  })
    .jpeg()
    .toBuffer();
}

async function makeWebp(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 30, g: 180, b: 90, alpha: 1 },
    },
  })
    .webp()
    .toBuffer();
}

describe('image-variants', () => {
  it('recognizes valid variant names', () => {
    expect(isAssetVariantName('thumb')).toBe(true);
    expect(isAssetVariantName('cover')).toBe(true);
    expect(isAssetVariantName('other')).toBe(false);
    expect(isAssetVariantName('')).toBe(false);
  });

  it('builds bounded WebP thumb and cover variants for PNG, JPEG, and WebP', async () => {
    const [png, jpeg, webp] = await Promise.all([
      makePng(2000, 1000),
      makeJpeg(1600, 1200),
      makeWebp(800, 1600),
    ]);

    for (const input of [png, jpeg, webp]) {
      const result = await buildAssetVariants(input);
      expect(result.variants).toHaveLength(2);
      for (const variant of result.variants) {
        const spec = ASSET_VARIANT_SPECS[variant.variant];
        expect(variant.mime).toBe('image/webp');
        expect(variant.width).toBeLessThanOrEqual(spec.width);
        expect(variant.height).toBeLessThanOrEqual(spec.height);
        expect(variant.sizeBytes).toBe(variant.data.length);
        expect(variant.sha256).toMatch(/^[0-9a-f]{64}$/);
        const meta = await sharp(variant.data).metadata();
        expect(meta.format).toBe('webp');
        expect(meta.width).toBe(variant.width);
        expect(meta.height).toBe(variant.height);
      }
    }
  });

  it('never upscales small images', async () => {
    const tiny = await makePng(64, 48);
    const result = await buildAssetVariants(tiny);
    expect(result.width).toBe(64);
    expect(result.height).toBe(48);
    for (const variant of result.variants) {
      expect(variant.width).toBe(64);
      expect(variant.height).toBe(48);
    }

    const single = await buildSingleAssetVariant(tiny, 'thumb');
    expect(single.width).toBe(64);
    expect(single.height).toBe(48);
  });

  it('rejects invalid or truncated image bytes with 422 validation_error', async () => {
    const truncatedPng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02, 0x03, 0x04,
    ]);
    await expect(buildAssetVariants(truncatedPng)).rejects.toMatchObject({
      code: 'validation_error',
      status: 422,
      message: 'Media must be a valid PNG, JPEG, or WebP image',
    });
    await expect(
      buildAssetVariants(Buffer.from('not an image')),
    ).rejects.toBeInstanceOf(AppError);
  });

  it('rejects images exceeding MAX_IMAGE_DIMENSION', async () => {
    const wide = await makePng(12001, 2);
    await expect(buildAssetVariants(wide)).rejects.toMatchObject({
      code: 'validation_error',
      status: 422,
      message: 'Media dimensions are too large',
    });
  });
});
