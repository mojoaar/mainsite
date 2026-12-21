import { describe, expect, it } from 'vitest';
import {
  detectImageType,
  imageExtensionForMime,
  imageMimeFor,
} from './image-types';

const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
const WEBP = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);
const SVG = new TextEncoder().encode(
  '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
);
const TEXT = new TextEncoder().encode('hello world');

describe('image-types', () => {
  it('detects PNG magic bytes', () => {
    expect(detectImageType(PNG)).toBe('png');
    expect(imageMimeFor('png')).toBe('image/png');
  });

  it('detects JPEG magic bytes', () => {
    expect(detectImageType(JPEG)).toBe('jpeg');
    expect(imageMimeFor('jpeg')).toBe('image/jpeg');
  });

  it('detects WebP magic bytes', () => {
    expect(detectImageType(WEBP)).toBe('webp');
    expect(imageMimeFor('webp')).toBe('image/webp');
  });

  it('rejects non-image and truncated data', () => {
    expect(detectImageType(SVG)).toBeNull();
    expect(detectImageType(TEXT)).toBeNull();
    expect(detectImageType(new Uint8Array())).toBeNull();
    expect(detectImageType(new Uint8Array([0x89, 0x50]))).toBeNull();
  });

  it('maps mime types to canonical extensions', () => {
    expect(imageExtensionForMime('image/png')).toBe('.png');
    expect(imageExtensionForMime('image/jpeg')).toBe('.jpg');
    expect(imageExtensionForMime('image/webp')).toBe('.webp');
    expect(imageExtensionForMime('image/svg+xml')).toBeNull();
    expect(imageExtensionForMime('text/plain')).toBeNull();
  });
});
