// 설정·잠금 해제 화면(확장 페이지)에서 열쇠(32바이트)를 만든다. 열쇠는 bg.js로 넘기고, bg가 AES-GCM으로 비밀키를 잠그고 연다.
//   암호: PBKDF2(SHA-256, 60만 번) — 암호를 일부러 느리게 갈아서 열쇠로
//   Windows Hello: 패스키의 PRF — 지문·얼굴·PIN 확인에 성공하면 이 PC 보안칩이 매번 같은 32바이트를 돌려준다
// Service Worker(bg.js)에서는 navigator.credentials를 못 쓰므로 페이지에서 한다.
export const b64 = (u8) => btoa(String.fromCharCode(...u8));
export const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const rand = (n) => crypto.getRandomValues(new Uint8Array(n));

export async function pwKey(pw, salt, iter) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unb64(salt), iterations: iter }, base, 256);
  return [...new Uint8Array(bits)];
}

export async function pwNew(pw) {
  const meta = { salt: b64(rand(16)), iter: 600000 };
  return { meta, key: await pwKey(pw, meta.salt, meta.iter) };
}

const prfOut = (c) => c.getClientExtensionResults().prf?.results?.first;

export async function helloKey(credId, prfSalt) {
  const c = await navigator.credentials.get({
    publicKey: {
      challenge: rand(32),
      allowCredentials: [{ type: "public-key", id: unb64(credId) }],
      userVerification: "required",
      extensions: { prf: { eval: { first: unb64(prfSalt) } } },
    },
  });
  const out = prfOut(c);
  if (!out) throw new Error("이 PC의 Windows Hello가 열쇠 만들기(PRF)를 지원하지 않습니다. 다른 방식을 골라 주세요.");
  return [...new Uint8Array(out)];
}

// 패스키를 새로 만들고 열쇠를 받는다. 만들 때 바로 주는 환경이 아니면 한 번 더 확인한다.
export async function helloNew() {
  const prfSalt = rand(32);
  const c = await navigator.credentials.create({
    publicKey: {
      rp: { name: "OTP 자동 입력" }, // rp.id 생략 = 이 확장 주소(chrome-extension://<ID>)
      user: { id: rand(16), name: "otp-autofill", displayName: "OTP 자동 입력" },
      challenge: rand(32),
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required" },
      extensions: { prf: { eval: { first: prfSalt } } },
    },
  });
  const meta = { credId: b64(new Uint8Array(c.rawId)), prfSalt: b64(prfSalt) };
  const out = prfOut(c);
  return { meta, key: out ? [...new Uint8Array(out)] : await helloKey(meta.credId, meta.prfSalt) };
}

// 취소·시간 초과는 알아듣게
export const why = (e) => (e?.name === "NotAllowedError" ? "취소했거나 시간이 지났습니다." : e?.message || String(e));
