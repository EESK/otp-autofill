// QR 읽기. bg.js(화면 캡처)와 options.js(이미지 파일)가 같이 쓴다. lib/jsQR.js는 jsQR 1.4.0(Apache-2.0) 원본 그대로.
import "./lib/jsQR.js";

// img: ImageBitmap, box: 읽을 부분을 0~1 비율로 {x, y, w, h}(없으면 전체) → 글자 또는 null
export function readQr(img, box = { x: 0, y: 0, w: 1, h: 1 }) {
  const sx = box.x * img.width, sy = box.y * img.height, sw = box.w * img.width, sh = box.h * img.height;
  // 원래 크기로 안 읽히면 2배, 절반으로도 해 본다. 바짝 잘라도 읽히게 흰 여백을 두른다
  for (const k of [1, 2, 0.5]) {
    const w = Math.round(sw * k), h = Math.round(sh * k), pad = 24;
    if (w < 20 || h < 20 || w * h > 40e6) continue;
    const g = new OffscreenCanvas(w + pad * 2, h + pad * 2).getContext("2d", { willReadFrequently: true });
    g.fillStyle = "#fff";
    g.fillRect(0, 0, w + pad * 2, h + pad * 2);
    g.drawImage(img, sx, sy, sw, sh, pad, pad, w, h);
    const d = g.getImageData(0, 0, w + pad * 2, h + pad * 2);
    const r = self.jsQR(d.data, d.width, d.height);
    if (r?.data) return r.data;
  }
  return null;
}
