// Compact local QR Code SVG generator (Byte mode, ECC Level L, Versions 1..6 up to 134 bytes)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(ecLen) {
  let poly = [1];
  for (let i = 0; i < ecLen; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data, ecLen) {
  const gen = rsGeneratorPoly(ecLen);
  const res = new Uint8Array(data.length + ecLen);
  res.set(data, 0);
  for (let i = 0; i < data.length; i++) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j++) {
        res[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return res.slice(data.length);
}

// Capacity table (ECC L): [version, totalCodewords, ecPerBlock, blocks]
const VERSIONS = [
  [1, 26, 7, 1],
  [2, 44, 10, 1],
  [3, 70, 15, 1],
  [4, 100, 20, 1],
  [5, 134, 26, 1],
  [6, 172, 18, 2],
  [7, 196, 20, 2],
  [8, 242, 24, 2]
];

const ALIGN_POS = {
  1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26],
  5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42]
};

function buildQrMatrix(text) {
  const utf8 = new TextEncoder().encode(text);
  const spec = VERSIONS.find(([v, total, ec, blocks]) => {
    const dataCap = total - ec * blocks;
    return utf8.length + 3 <= dataCap;
  }) || VERSIONS[VERSIONS.length - 1];

  const [ver, totalCw, ecPerBlock, blocks] = spec;
  const dataCwCount = totalCw - ecPerBlock * blocks;

  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(utf8.length, 8);
  for (const b of utf8) pushBits(b, 8);
  const maxBits = dataCwCount * 8;
  pushBits(0, Math.min(4, maxBits - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (bits.length < maxBits) {
    pushBits(padBytes[padIdx % 2], 8);
    padIdx++;
  }

  const dataBytes = new Uint8Array(dataCwCount);
  for (let i = 0; i < dataCwCount; i++) {
    let byte = 0;
    for (let b = 0; b < 8; b++) byte = (byte << 1) | bits[i * 8 + b];
    dataBytes[i] = byte;
  }

  const blockSize = Math.floor(dataCwCount / blocks);
  const extra = dataCwCount % blocks;
  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (let b = 0; b < blocks; b++) {
    const len = blockSize + (b >= blocks - extra ? 1 : 0);
    const slice = dataBytes.slice(offset, offset + len);
    offset += len;
    dataBlocks.push(slice);
    ecBlocks.push(rsEncode(slice, ecPerBlock));
  }

  const finalBytes = [];
  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of dataBlocks) if (i < blk.length) finalBytes.push(blk[i]);
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (const ec of ecBlocks) finalBytes.push(ec[i]);
  }

  const size = ver * 4 + 17;
  const mat = Array.from({ length: size }, () => new Int8Array(size).fill(-1));

  const placeFinder = (r, c) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const rr = r + dr;
        const cc = c + dc;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inInner = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        mat[rr][cc] = inOuter && (onBorder || inInner) ? 1 : 0;
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  for (let i = 8; i < size - 8; i++) {
    mat[6][i] = i % 2 === 0 ? 1 : 0;
    mat[i][6] = i % 2 === 0 ? 1 : 0;
  }

  const pos = ALIGN_POS[ver] || [];
  for (const r of pos) {
    for (const c of pos) {
      if (mat[r][c] !== -1) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          mat[r + dr][c + dc] =
            Math.max(Math.abs(dr), Math.abs(dc)) === 2 || (dr === 0 && dc === 0) ? 1 : 0;
        }
      }
    }
  }

  mat[size - 8][8] = 1; // Dark module
  for (let i = 0; i < 9; i++) {
    if (mat[8][i] === -1) mat[8][i] = 0;
    if (mat[i][8] === -1) mat[i][8] = 0;
  }
  for (let i = 0; i < 8; i++) {
    if (mat[8][size - 1 - i] === -1) mat[8][size - 1 - i] = 0;
    if (mat[size - 1 - i][8] === -1) mat[size - 1 - i][8] = 0;
  }

  // Place data bits (mask 0: (r + c) % 2 === 0)
  const bitStream = [];
  for (const byte of finalBytes) {
    for (let b = 7; b >= 0; b--) bitStream.push((byte >> b) & 1);
  }

  let bitIdx = 0;
  let up = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < size; step++) {
      const r = up ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (mat[r][c] === -1) {
          const bit = bitIdx < bitStream.length ? bitStream[bitIdx++] : 0;
          mat[r][c] = ((r + c) % 2 === 0) ? (bit ^ 1) : bit;
        }
      }
    }
    up = !up;
  }

  // Format info for ECC L (01) + Mask 0 (000) -> 0b111011111000100 (0x77C4)
  const fmt = 0b111011111000100;
  const fmtCoordsA = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]
  ];
  const fmtCoordsB = [
    [size - 1, 8], [size - 2, 8], [size - 3, 8], [size - 4, 8], [size - 5, 8], [size - 6, 8], [size - 7, 8],
    [8, size - 8], [8, size - 7], [8, size - 6], [8, size - 5], [8, size - 4], [8, size - 3], [8, size - 2], [8, size - 1]
  ];
  for (let i = 0; i < 15; i++) {
    const bit = (fmt >> (14 - i)) & 1;
    mat[fmtCoordsA[i][0]][fmtCoordsA[i][1]] = bit;
    mat[fmtCoordsB[i][0]][fmtCoordsB[i][1]] = bit;
  }

  return mat;
}

export function renderQrSvg(text, sizePx = 192) {
  const mat = buildQrMatrix(text);
  const n = mat.length;
  const quiet = 2;
  const total = n + quiet * 2;
  let paths = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (mat[r][c] === 1) {
        paths += `M${c + quiet},${r + quiet}h1v1h-1z`;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${sizePx}" height="${sizePx}" role="img" aria-label="Código QR de vinculación"><rect width="${total}" height="${total}" fill="#FFFFFF"/><path d="${paths}" fill="#28351C"/></svg>`;
}
