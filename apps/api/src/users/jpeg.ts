export interface JpegImage {
  width: number;
  height: number;
  /** The same picture without EXIF and other metadata, which can hold a location. */
  data: Buffer;
}

const isFrameHeader = (marker: number) =>
  marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);

// Kept: JFIF (E0), color profile (E2) and Adobe color transform (EE), which affect colors
const isMetadata = (marker: number) =>
  marker === 0xfe ||
  (marker >= 0xe0 && marker <= 0xef && ![0xe0, 0xe2, 0xee].includes(marker));

/** Reads a JPEG's structure, or returns null if it is not one. Does not decode pixels. */
export function parseJpeg(input: Buffer): JpegImage | null {
  if (
    input.length < 4 ||
    input.readUInt16BE(0) !== 0xffd8 ||
    input.readUInt16BE(input.length - 2) !== 0xffd9
  ) {
    return null;
  }

  const kept: Buffer[] = [input.subarray(0, 2)];
  let size: { width: number; height: number } | null = null;
  let offset = 2;

  while (offset + 4 <= input.length) {
    const marker = input[offset + 1];
    const length = input.readUInt16BE(offset + 2);
    const end = offset + 2 + length;
    if (input[offset] !== 0xff || length < 2 || end > input.length) {
      return null;
    }
    if (marker === 0xda) {
      // Start of the compressed pixels: everything from here on is kept as it is
      kept.push(input.subarray(offset));
      return size ? { ...size, data: Buffer.concat(kept) } : null;
    }
    if (isFrameHeader(marker)) {
      if (length < 8 || size) {
        return null;
      }
      size = {
        height: input.readUInt16BE(offset + 5),
        width: input.readUInt16BE(offset + 7),
      };
    }
    if (!isMetadata(marker)) {
      kept.push(input.subarray(offset, end));
    }
    offset = end;
  }
  return null;
}
