// 개발용 시험(설명은 passkey-test.html 맨 위 주석): 패스키 만들 때 옵션별 저장 위치와 PRF(열쇠) 지원을 본다.
const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
const out = document.getElementById("out");
const log = (s) => { out.textContent += "\n" + s; };
let last = null; // 마지막으로 만든 패스키 id

const CASES = [
  ["A. PRF 없이 · 이 기기(platform)", { attach: "platform" }],
  ["B. PRF 없이 · 이 기기 + hints client-device", { attach: "platform", hints: ["client-device"] }],
  ["C. PRF 없이 · 위치 지정 안 함 + hints client-device", { hints: ["client-device"] }],
  ["D. PRF 있음 · 이 기기 + hints client-device", { attach: "platform", hints: ["client-device"], prf: true }],
  ["E. PRF 있음 · 위치 지정 안 함", { prf: true }],
];

async function create(name, o) {
  log(`\n▶ ${name}`);
  try {
    const c = await navigator.credentials.create({
      publicKey: {
        rp: { name: "OTP 자동 입력 시험" },
        user: { id: rand(16), name: "otp-autofill-test", displayName: "otp-autofill-test" },
        challenge: rand(32),
        pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
        authenticatorSelection: { ...(o.attach ? { authenticatorAttachment: o.attach } : {}), userVerification: "required" },
        ...(o.hints ? { hints: o.hints } : {}),
        ...(o.prf ? { extensions: { prf: {} } } : {}),
      },
    });
    last = c.rawId;
    const ext = c.getClientExtensionResults();
    log(`  만듦 · 붙은 곳=${c.authenticatorAttachment} · transports=${c.response.getTransports?.().join(",")} · prf.enabled=${ext.prf?.enabled}`);
  } catch (e) {
    log(`  실패: ${e.name} ${e.message}`);
  }
}

async function getPrf() {
  log("\n▶ 마지막 패스키로 열쇠(PRF) 받기");
  if (!last) return log("  먼저 위 A~E 중 하나로 패스키를 실제로 만들어야 한다");
  try {
    const c = await navigator.credentials.get({
      publicKey: { challenge: rand(32), allowCredentials: [{ type: "public-key", id: last }], userVerification: "required", extensions: { prf: { eval: { first: rand(32) } } } },
    });
    const r = c.getClientExtensionResults().prf?.results?.first;
    log(`  ${r ? "열쇠 받음(" + r.byteLength + "바이트) ✔" : "열쇠 없음 ✘ — 이 저장 위치는 PRF 미지원"}`);
  } catch (e) {
    log(`  실패: ${e.name} ${e.message}`);
  }
}

const box = document.getElementById("btns");
for (const [name, o] of CASES) {
  const b = document.createElement("button");
  b.textContent = name;
  b.onclick = () => create(name, o);
  box.append(b);
}
const g = document.createElement("button");
g.textContent = "F. 마지막 패스키로 열쇠(PRF) 받기";
g.style.background = "#0a7";
g.onclick = getPrf;
box.append(g);
log(`Windows Hello 사용 가능(브라우저 응답): ${await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()}`);
log(`브라우저: ${navigator.userAgent.match(/Chrome\/[\d.]+/)?.[0]}`);
