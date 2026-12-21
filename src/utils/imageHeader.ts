export interface HeaderSize {
  width: number;
  height: number;
}

/**
 * Reads natural pixel dimensions from the first bytes of JPEG, PNG, WebP, GIF,
 * or BMP files strictly in memory—never touching disk and avoiding a full-res
 * bitmap allocation just to learn the image's size before downscaling.
 */
export async function readImageHeaderSize(blob: Blob): Promise<HeaderSize | null> {
  try {
    // 128 KB covers PNG/WebP/GIF/BMP headers and JPEG SOF markers even with EXIF thumbnails.
    const slice = blob.slice(0, 131072);
    const buffer = await slice.arrayBuffer();
    const view = new DataView(buffer);
    const len = view.byteLength;
    if (len < 16) return null;

    // PNG: 89 50 4E 47 0D 0A 1A 0A, IHDR width/height at offsets 16/20
    if (
      view.getUint32(0, false) === 0x89504e47 &&
      view.getUint32(4, false) === 0x0d0a1a0a &&
      len >= 24
    ) {
      const width = view.getUint32(16, false);
      const height = view.getUint32(20, false);
      return width > 0 && height > 0 ? { width, height } : null;
    }

    // GIF: GIF87a / GIF89a
    if (
      view.getUint8(0) === 0x47 &&
      view.getUint8(1) === 0x49 &&
      view.getUint8(2) === 0x46 &&
      len >= 10
    ) {
      const width = view.getUint16(6, true);
      const height = view.getUint16(8, true);
      return width > 0 && height > 0 ? { width, height } : null;
    }

    // BMP: BM
    if (view.getUint8(0) === 0x42 && view.getUint8(1) === 0x4d && len >= 26) {
      const width = Math.abs(view.getInt32(18, true));
      const height = Math.abs(view.getInt32(22, true));
      return width > 0 && height > 0 ? { width, height } : null;
    }

    // WebP: RIFF....WEBP
    if (
      view.getUint32(0, false) === 0x52494646 &&
      view.getUint32(8, false) === 0x57454250 &&
      len >= 30
    ) {
      const chunk = view.getUint32(12, false);
      // VP8X extended
      if (chunk === 0x56503858 && len >= 30) {
        const width =
          1 + (view.getUint8(24) | (view.getUint8(25) << 8) | (view.getUint8(26) << 16));
        const height =
          1 + (view.getUint8(27) | (view.getUint8(28) << 8) | (view.getUint8(29) << 16));
        return width > 0 && height > 0 ? { width, height } : null;
      }
      // VP8L lossless
      if (chunk === 0x5650384c && len >= 25) {
        const b0 = view.getUint8(21);
        const b1 = view.getUint8(22);
        const b2 = view.getUint8(23);
        const b3 = view.getUint8(24);
        const width = 1 + (((b1 & 0x3f) << 8) | b0);
        const height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
        return width > 0 && height > 0 ? { width, height } : null;
      }
      // VP8 lossy
      if (chunk === 0x56503820 && len >= 30) {
        const width = view.getUint16(26, true) & 0x3fff;
        const height = view.getUint16(28, true) & 0x3fff;
        return width > 0 && height > 0 ? { width, height } : null;
      }
      return null;
    }

    // JPEG: FF D8
    if (view.getUint16(0, false) === 0xffd8) {
      let offset = 2;
      let orientation = 1;
      let result: HeaderSize | null = null;

      while (offset + 4 < len) {
        if (view.getUint8(offset) !== 0xff) {
          offset += 1;
          continue;
        }
        while (offset < len && view.getUint8(offset) === 0xff) {
          offset += 1;
        }
        if (offset >= len) break;
        const marker = view.getUint8(offset);
        offset += 1;

        if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
          continue;
        }
        if (offset + 2 > len) break;
        const segmentLen = view.getUint16(offset, false);
        if (segmentLen < 2 || offset + segmentLen > len) break;

        // APP1 EXIF marker: read Orientation tag (0x0112) so portrait photos keep correct aspect ratio
        if (marker === 0xe1 && segmentLen >= 16) {
          const exifStart = offset + 2;
          if (
            exifStart + 14 <= len &&
            view.getUint32(exifStart, false) === 0x45786966 && // "Exif"
            view.getUint16(exifStart + 4, false) === 0x0000
          ) {
            const tiff = exifStart + 6;
            const endian = view.getUint16(tiff, false);
            const little = endian === 0x4949;
            if (little || endian === 0x4d4d) {
              const ifdOffset = view.getUint32(tiff + 4, little);
              const dir = tiff + ifdOffset;
              if (dir + 2 <= len) {
                const count = view.getUint16(dir, little);
                for (let i = 0; i < count; i++) {
                  const entry = dir + 2 + i * 12;
                  if (entry + 12 > len) break;
                  if (view.getUint16(entry, little) === 0x0112) {
                    orientation = view.getUint16(entry + 8, little);
                    break;
                  }
                }
              }
            }
          }
        }

        // SOF0 / SOF1 / SOF2 / SOF3 markers contain frame dimensions
        if (
          marker === 0xc0 ||
          marker === 0xc1 ||
          marker === 0xc2 ||
          marker === 0xc3
        ) {
          if (offset + 7 <= len) {
            const height = view.getUint16(offset + 3, false);
            const width = view.getUint16(offset + 5, false);
            if (width > 0 && height > 0) {
              result =
                orientation >= 5 && orientation <= 8
                  ? { width: height, height: width }
                  : { width, height };
            }
          }
          break;
        }

        offset += segmentLen;
      }

      return result;
    }

    return null;
  } catch {
    return null;
  }
}
