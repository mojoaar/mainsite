import { createHash } from 'node:crypto';
import sharp, { type Metadata } from 'sharp';
import { MAX_IMAGE_DIMENSION, MAX_IMAGE_PIXELS } from '../services/limits';
import { AppError } from './errors';

export type AssetVariantName = 'thumb' | 'cover';

export const ASSET_VARIANT_NAMES = ['thumb', 'cover'] as const;

export const ASSET_VARIANT_SPECS = {
  thumb: { width: 320, height: 320, quality: 75 },
  cover: { width: 1280, height: 720, quality: 80 },
} as const;

export function isAssetVariantName(value: string): value is AssetVariantName {
  return value === 'thumb' || value === 'cover';
}

export interface AssetVariantOutput {
  variant: AssetVariantName;
  data: Buffer;
  mime: 'image/webp';
  width: number;
  height: number;
  sizeBytes: number;
  sha256: string;
}

const INVALID_MEDIA_MESSAGE = 'Media must be a valid PNG, JPEG, or WebP image';
const DIMENSIONS_TOO_LARGE_MESSAGE = 'Media dimensions are too large';

async function readImageMetadata(
  data: Buffer,
): Promise<{ width: number; height: number }> {
  let meta: Metadata;
  try {
    meta = await sharp(data, { limitInputPixels: MAX_IMAGE_PIXELS }).metadata();
  } catch {
    throw new AppError('validation_error', 422, INVALID_MEDIA_MESSAGE);
  }
  const { width, height } = meta;
  if (
    !width ||
    !height ||
    width > MAX_IMAGE_DIMENSION ||
    height > MAX_IMAGE_DIMENSION
  ) {
    throw new AppError('validation_error', 422, DIMENSIONS_TOO_LARGE_MESSAGE);
  }
  return { width, height };
}

async function encodeVariant(
  data: Buffer,
  variant: AssetVariantName,
): Promise<AssetVariantOutput> {
  const spec = ASSET_VARIANT_SPECS[variant];
  try {
    const { data: out, info } = await sharp(data, {
      limitInputPixels: MAX_IMAGE_PIXELS,
    })
      .rotate()
      .resize({
        width: spec.width,
        height: spec.height,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: spec.quality })
      .toBuffer({ resolveWithObject: true });

    const sha256 = createHash('sha256').update(out).digest('hex');
    return {
      variant,
      data: out,
      mime: 'image/webp',
      width: info.width,
      height: info.height,
      sizeBytes: out.length,
      sha256,
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError('validation_error', 422, INVALID_MEDIA_MESSAGE);
  }
}

export async function buildSingleAssetVariant(
  data: Buffer,
  variant: AssetVariantName,
): Promise<AssetVariantOutput> {
  await readImageMetadata(data);
  return encodeVariant(data, variant);
}

export async function buildAssetVariants(
  data: Buffer,
): Promise<{ width: number; height: number; variants: AssetVariantOutput[] }> {
  const { width, height } = await readImageMetadata(data);
  const variants = await Promise.all(
    ASSET_VARIANT_NAMES.map((variant) => encodeVariant(data, variant)),
  );
  return { width, height, variants };
}
