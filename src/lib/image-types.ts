export type ImageType = 'png' | 'jpeg' | 'webp';

const MIME_TYPES: Record<ImageType, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

const EXTENSIONS: Record<ImageType, string> = {
  png: '.png',
  jpeg: '.jpg',
  webp: '.webp',
};

export function detectImageType(data: Uint8Array): ImageType | null {
  if (
    data.length >= 8 &&
    data[0] === 0x89 &&
    data[1] === 0x50 &&
    data[2] === 0x4e &&
    data[3] === 0x47 &&
    data[4] === 0x0d &&
    data[5] === 0x0a &&
    data[6] === 0x1a &&
    data[7] === 0x0a
  ) {
    return 'png';
  }
  if (
    data.length >= 3 &&
    data[0] === 0xff &&
    data[1] === 0xd8 &&
    data[2] === 0xff
  ) {
    return 'jpeg';
  }
  if (
    data.length >= 12 &&
    data[0] === 0x52 &&
    data[1] === 0x49 &&
    data[2] === 0x46 &&
    data[3] === 0x46 &&
    data[8] === 0x57 &&
    data[9] === 0x45 &&
    data[10] === 0x42 &&
    data[11] === 0x50
  ) {
    return 'webp';
  }
  return null;
}

export function imageMimeFor(type: ImageType): string {
  return MIME_TYPES[type];
}

export function imageExtensionForMime(mime: string): string | null {
  switch (mime) {
    case 'image/png':
      return EXTENSIONS.png;
    case 'image/jpeg':
      return EXTENSIONS.jpeg;
    case 'image/webp':
      return EXTENSIONS.webp;
    default:
      return null;
  }
}
