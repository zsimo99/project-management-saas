import { parseJpeg } from './jpeg.js';

const segment = (marker: number, body: number[] | string) => {
  const data = Buffer.from(body as string);
  return Buffer.concat([
    Buffer.from([0xff, marker, (data.length + 2) >> 8, (data.length + 2) & 255]),
    data,
  ]);
};
const SOI = Buffer.from([0xff, 0xd8]);
const SOF = segment(0xc2, [8, 1, 0, 0, 128, 1, 1, 0x11, 0]);
const SCAN = Buffer.concat([segment(0xda, [1, 1, 0, 0, 63, 0]), Buffer.from([9, 9, 0xff, 0xd9])]);
const file = (...parts: Buffer[]) => Buffer.concat([SOI, ...parts, SCAN]);

describe('parseJpeg', () => {
  it('reads the size of baseline and progressive images', () => {
    expect(parseJpeg(file(SOF))).toMatchObject({ width: 128, height: 256 });
  });

  it('removes metadata but keeps what affects colors', () => {
    const kept = [segment(0xe0, 'JFIF'), segment(0xe2, 'ICC'), segment(0xee, 'Adobe')];
    const image = parseJpeg(
      file(segment(0xe1, 'Exif GPS'), ...kept, segment(0xfe, 'comment'), segment(0xed, 'IPTC'), SOF),
    );
    expect(image?.data.equals(file(...kept, SOF))).toBe(true);
  });

  it.each([
    ['empty', Buffer.alloc(0)],
    ['another format', Buffer.from('\x89PNG\r\n\x1a\n-----------')],
    ['no size', file()],
    ['two sizes', file(SOF, SOF)],
    ['cut off', file(SOF).subarray(0, -2)],
    ['segment past the end', Buffer.concat([SOI, Buffer.from([0xff, 0xe0, 0xff, 0xff]), SOF, SCAN])],
    ['zero-length segment', Buffer.concat([SOI, Buffer.from([0xff, 0xe0, 0, 0]), SOF, SCAN])],
  ])('rejects %s', (_, input) => {
    expect(parseJpeg(input)).toBeNull();
  });
});
