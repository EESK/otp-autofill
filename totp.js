// RFC 6238 TOTP (SHA-1/256/512). 브라우저 확장과 Node(test.mjs) 양쪽에서 쓴다.
export function base32ToBytes(s) {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const clean = s.toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0, val = 0;
  const out = [];
  for (const ch of clean) {
    const i = A.indexOf(ch);
    if (i < 0) throw new Error("비밀키에 base32가 아닌 문자가 있습니다: " + ch);
    val = (val << 5) | i;
    bits += 5;
    if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; }
  }
  return new Uint8Array(out);
}

export async function totp(secret, { now = Date.now(), period = 30, digits = 6, algorithm = "SHA-1" } = {}) {
  const counter = Math.floor(now / 1000 / period);
  const msg = new ArrayBuffer(8);
  new DataView(msg).setUint32(0, Math.floor(counter / 2 ** 32));
  new DataView(msg).setUint32(4, counter >>> 0);
  const key = await crypto.subtle.importKey("raw", base32ToBytes(secret), { name: "HMAC", hash: algorithm }, false, ["sign"]);
  const h = new Uint8Array(await crypto.subtle.sign("HMAC", key, msg));
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 10 ** digits).padStart(digits, "0");
}

// otpauth://totp/...?secret=XXX&digits=6&period=30&algorithm=SHA1 또는 비밀키만 붙여 넣은 경우 모두 받는다.
export function parseSecret(input) {
  const s = input.trim();
  if (!s.startsWith("otpauth://")) return { secret: s.replace(/\s/g, "") };
  const q = new URL(s).searchParams;
  const alg = (q.get("algorithm") || "SHA1").toUpperCase().replace("SHA", "SHA-");
  // label = otpauth://totp/<발급자>:<계정> — 엉뚱한 칸에 붙여 넣었는지 확인용
  const label = decodeURIComponent(new URL(s).pathname.replace(/^\/+/, ""));
  return { secret: q.get("secret") || "", digits: Number(q.get("digits") || 6), period: Number(q.get("period") || 30), algorithm: alg, label };
}

// Authenticator 백업(한 줄에 otpauth:// 하나) → [{name, host, secret, digits, period, algorithm}]. 못 읽는 줄(HOTP 등)은 skipped로 센다.
// 이름은 "발급자"나 "발급자::도메인" 꼴이다. 뒤에 도메인이 있으면 같이 채운다.
export function parseBackupText(text) {
  const items = [];
  let skipped = 0;
  for (const line of text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    try {
      if (!line.startsWith("otpauth://totp/")) throw new Error("TOTP가 아니다");
      const { label, ...p } = parseSecret(line);
      if (!base32ToBytes(p.secret).length || !["SHA-1", "SHA-256", "SHA-512"].includes(p.algorithm) || !(p.period > 0) || !(p.digits > 0)) throw new Error("형식이 다릅니다.");
      const issuer = new URL(line).searchParams.get("issuer") || (label.match(/^(.+?(?:::[^:]+)?):[^:]*$/) || [, label])[1];
      const [name, host = ""] = issuer.split("::");
      items.push({ name: name.trim(), host: host.trim(), ...p });
    } catch { skipped++; }
  }
  return { items, skipped };
}
