'use strict';
// Packs pictures that a browser has encoded as H.264 into an mp4 file.
// chunks: [{ data: Buffer, key: boolean }], all of the same length in time; config: the avcC box from the encoder
const u32 = (...v) => {
    const b = Buffer.alloc(v.length * 4);
    v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4));
    return b;
  },
  u16 = (...v) => {
    const b = Buffer.alloc(v.length * 2);
    v.forEach((x, i) => b.writeUInt16BE(x, i * 2));
    return b;
  },
  box = (name, ...parts) => {
    const body = Buffer.concat(parts);
    return Buffer.concat([u32(body.length + 8), Buffer.from(name, 'latin1'), body]);
  },
  full = (name, flags, ...parts) => box(name, u32(flags), ...parts),
  MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);
module.exports = function mp4({ width, height, fps, config, chunks }) {
  const n = chunks.length,
    rate = 90000,
    each = Math.round(rate / fps),
    long = n * each,
    head = box('ftyp', Buffer.from('isom'), u32(512), Buffer.from('isomiso2avc1mp41')),
    keys = chunks.map((c, i) => (c.key ? i + 1 : 0)).filter(Boolean),
    moov = (at) => {
      const entry = box('avc1', Buffer.alloc(6), u16(1), Buffer.alloc(16), u16(width, height), u32(0x480000, 0x480000, 0), u16(1), Buffer.alloc(32), u16(24, 0xffff), box('avcC', config)),
        stbl = box('stbl', full('stsd', 0, u32(1), entry), full('stts', 0, u32(1, n, each)), full('stss', 0, u32(keys.length, ...keys)), full('stsc', 0, u32(1, 1, n, 1)), full('stsz', 0, u32(0, n, ...chunks.map((c) => c.data.length))), full('stco', 0, u32(1, at))),
        minf = box('minf', full('vmhd', 1, Buffer.alloc(8)), box('dinf', full('dref', 0, u32(1), full('url ', 1))), stbl),
        mdia = box('mdia', full('mdhd', 0, u32(0, 0, rate, long), u16(0x55c4, 0)), full('hdlr', 0, u32(0), Buffer.from('vide'), Buffer.alloc(12), Buffer.from('video\0')), minf);
      return box('moov', full('mvhd', 0, u32(0, 0, rate, long, 0x10000), u16(0x100, 0), u32(0, 0), MATRIX, Buffer.alloc(24), u32(2)), box('trak', full('tkhd', 3, u32(0, 0, 1, 0, long, 0, 0), u16(0, 0, 0, 0), MATRIX, u32(width * 65536, height * 65536)), mdia));
    },
    size = moov(0).length;
  return Buffer.concat([head, moov(head.length + size + 8), box('mdat', ...chunks.map((c) => c.data))]);
};