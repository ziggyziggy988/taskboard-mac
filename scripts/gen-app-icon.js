// 生成应用图标（1024x1024 PNG）：蓝色渐变圆角方形（squircle）+ 白色对勾
// 运行：npm run app-icon   （之后用 sips/iconutil 组装成 .icns）
const zlib = require('zlib');
const fs = require('fs');
const path = require('path');

const SIZE = 1024;
const AA = 1.3; // 抗锯齿过渡宽度（像素）

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}
function lerp(a, b, t) { return a + (b - a) * t; }

// 圆角矩形（squircle 近似）有符号距离
function sdRoundRect(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - (hw - r);
  const qy = Math.abs(py - cy) - (hh - r);
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
}

// 到线段的有符号距离（用于带圆头的粗对勾）
function segDist(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay;
  const wx = px - ax, wy = py - ay;
  const c2 = vx * vx + vy * vy;
  const t = clamp((vx * wx + vy * wy) / c2, 0, 1);
  return Math.hypot(ax + t * vx - px, ay + t * vy - py);
}

const C = SIZE / 2;
const margin = 8;
const half = SIZE / 2 - margin;
const cornerR = 0.224 * SIZE;

const top = [38, 154, 255];   // 渐变上 #269AFF
const bottom = [0, 102, 235]; // 渐变下 #0066EB
const white = [255, 255, 255];

// 对勾三个点：左下 → 中间底部 → 右上
const p1 = [0.30 * SIZE, 0.53 * SIZE];
const p2 = [0.46 * SIZE, 0.69 * SIZE];
const p3 = [0.72 * SIZE, 0.38 * SIZE];
const strokeR = 0.045 * SIZE; // 笔画半径

const rgba = Buffer.alloc(SIZE * SIZE * 4);
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const px = x + 0.5;
    const py = y + 0.5;

    const d = sdRoundRect(px, py, C, C, half, half, cornerR);
    const bgA = smoothstep(AA, -AA, d); // 1 内部，0 外部

    const t = clamp((py - margin) / (SIZE - 2 * margin), 0, 1);
    let r = lerp(top[0], bottom[0], t);
    let g = lerp(top[1], bottom[1], t);
    let b = lerp(top[2], bottom[2], t);

    const dc = Math.min(
      segDist(px, py, p1[0], p1[1], p2[0], p2[1]),
      segDist(px, py, p2[0], p2[1], p3[0], p3[1])
    );
    const chkA = smoothstep(strokeR + AA, strokeR - AA, dc); // 1 笔画内，0 外

    r = lerp(r, white[0], chkA);
    g = lerp(g, white[1], chkA);
    b = lerp(b, white[2], chkA);

    const i = (y * SIZE + x) * 4;
    rgba[i] = Math.round(r);
    rgba[i + 1] = Math.round(g);
    rgba[i + 2] = Math.round(b);
    rgba[i + 3] = Math.round(bgA * 255);
  }
}

// --- 极简 PNG 编码器（无第三方依赖） ---
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePNG(w, h, rgbaBuf) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (stride + 1)] = 0;
    rgbaBuf.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

const out = path.join(__dirname, '..', 'build', 'icon_1024.png');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, encodePNG(SIZE, SIZE, rgba));
console.log('已生成应用图标：' + out);
