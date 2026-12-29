import { parseSecret, parseBackupText } from "./totp.js";
import { normHost, hostMatches, patternsFor } from "./sites.js";
import { readQr } from "./qr.js";
import { pwKey, pwNew, helloKey, helloNew, why } from "./lock.js";

// 잠겨 있으면(암호·Hello 방식, 브라우저 새로 켬) 해제 화면을 거쳐 온다
const state = await chrome.runtime.sendMessage({ type: "state" });
if (state.locked) location.replace("unlock.html?next=options");
else document.documentElement.hidden = false;

// 보호 방식
const NAMES = { hello: "패스키", password: "암호", dpapi: "Windows 보안 도우미", none: "잠금 없음" };
const $ = (id) => document.getElementById(id);
const radios = [...document.querySelectorAll("input[name=m]")];
// 처음 설치·초기화 직후(고른 적 없고 저장된 비밀키도 없음)면 보호 방식부터 고르게 하고, 고르기 전엔 사이트 저장을 막는다
const first = !state.chosen && !(await chrome.storage.local.get("sites")).sites?.some((s) => s.enc);
let now = first ? "" : state.lock.mode; // 지금 쓰는 방식
function showMode() {
  $("cur").textContent = { "": "보호 방식 안 고름", none: "잠금 없음", dpapi: "도우미로 보호 중" }[now] || NAMES[now] + "로 보호 중";
  $("lockNow").hidden = !now || now === "none"; // 잠글 게 없음
  radios.forEach((r) => r.parentElement.classList.toggle("now", r.value === now));
}
// 틀린 값은 적는 자리에서 바로 알린다
const mark = (input, err, text) => { input.setAttribute("aria-invalid", !!text); err.textContent = text; };
// 새 암호를 정하는 칸(보호 방식·백업)은 모두 이 규칙과 문구를 쓴다. 맞으면 true
function newPw(a, ea, b, eb) {
  mark(a, ea, a.value && a.value.length < 4 ? "4자 이상으로 정해 주세요." : "");
  mark(b, eb, b.value && a.value !== b.value ? "두 암호가 다릅니다." : "");
  return a.value.length >= 4 && a.value === b.value;
}
// 지금과 다른 방식을 골랐을 때만 바꿀 수 있다. 암호는 새 암호를 두 번 맞게 넣어야 하고, 이미 암호 방식이어도 새 암호로 바꿀 수 있다
function ready() {
  const mode = radios.find((r) => r.checked)?.value;
  const pw = mode === "password", ok = newPw($("pw1"), $("e1"), $("pw2"), $("e2"));
  $("apply").disabled = !mode || (pw ? !ok : mode === now);
  $("mmsg").textContent = !mode ? "방식을 하나 골라 주세요." : !$("apply").disabled ? "" : pw && !$("pwnew").hidden ? "새 암호를 두 번 넣으면 바꿀 수 있습니다." : "다른 방식을 고르면 바꿀 수 있습니다.";
}
$("pw1").oninput = $("pw2").oninput = ready;
showMode();
$("mode").classList.toggle("first", first);
$("first").hidden = !first;
$("save").disabled = first;
radios.forEach((r) => {
  r.checked = !first && r.value === state.lock.mode;
  r.onchange = () => { $("pwnew").hidden = r.value !== "password"; ready(); };
});
ready();
// 이 PC에 Windows Hello(지문·얼굴·PIN)가 없으면 고를 수 없게
window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable?.().then((ok) => {
  if (!ok) { radios[0].disabled = true; radios[0].parentElement.title = "이 브라우저는 패스키를 지원하지 않습니다"; }
});
// 해독해 둔 키·열쇠를 메모리에서 지운다 = 브라우저를 새로 켠 상태. 암호·패스키면 다음 사용 때 다시 묻고, 도우미면 다시 해독한다
$("lockNow").onclick = async () => {
  await chrome.storage.session.remove(["plain", "key"]);
  if (["password", "hello"].includes(state.lock.mode)) location.replace("unlock.html?next=options");
  else toast("잠갔습니다. 다음에 쓸 때 도우미가 다시 해독합니다(몇 초 걸림).");
};
$("apply").onclick = async () => {
  const mode = radios.find((r) => r.checked)?.value;
  const m = $("mmsg");
  if (!mode) { m.textContent = "방식을 하나 골라 주세요."; return; }
  let made = {};
  $("apply").disabled = true;
  try {
    if (mode === "password") {
      if ($("pw1").value.length < 4) { ready(); return; }
      if ($("pw1").value !== $("pw2").value) { ready(); return; }
      made = await pwNew($("pw1").value);
    } else if (mode === "hello") {
      m.textContent = "뜨는 창에서 패스키를 만들어 주세요…";
      made = await helloNew();
    } else if (mode === "none" && !confirm("비밀키를 암호화하지 않고 이 PC에 저장합니다. 계속할까요?")) { ready(); return; }
    m.textContent = "다시 잠그는 중…";
    const r = await chrome.runtime.sendMessage({ type: "setMode", mode, ...made });
    if (r?.error) throw new Error(r.error);
    now = state.lock.mode = mode;
    showMode();
    $("mode").classList.remove("first"); $("first").hidden = true; $("save").disabled = false;
    $("pw1").value = $("pw2").value = "";
    $("pwnew").hidden = true;
    ready();
    m.textContent = "바꿨습니다.";
  } catch (e) {
    ready();
    m.textContent = "바꾸지 못했습니다: " + (mode === "dpapi" && /host|호스트|native/i.test(e.message) ? "도우미(host.exe)가 설치되어 있지 않습니다. README의 '도우미 설치'(setup.ps1)를 먼저 하거나 다른 방식을 골라 주세요." : why(e));
  }
};

const t = document.getElementById("t");
const msg = document.getElementById("msg");
const { sites = [] } = await chrome.storage.local.get("sites");
const SAVED = "저장됨 · 바꿀 때만 붙여 넣기";

// 한 줄 = 사이트 하나. data-from = 저장된 원래 도메인(도메인을 고쳐도 키를 이어받는다)
function addRow(s = {}) {
  const tr = t.insertRow();
  tr.dataset.from = s.host || "";
  tr.dataset.period = s.period || 30;
  const id = "e" + Math.random().toString(36).slice(2); // 오류 글과 칸을 잇는 이름
  tr.innerHTML = `<td data-l="이름"><input class="txt n" aria-label="이름"></td>
    <td data-l="도메인"><input class="txt h" aria-label="도메인" placeholder="example.com" aria-describedby="${id}h"><span class="err" id="${id}h" role="status"></span></td>
    <td data-l="비밀키"><input class="txt k" type="password" aria-label="비밀키" autocomplete="off" aria-describedby="${id}k"><span class="err" id="${id}k" role="status"></span></td>
    <td class="mid" data-l="자동 입력"><label class="sw"><input class="on" type="checkbox" role="switch"><span aria-hidden="true"></span></label><button class="ghost mini reset">초기화</button></td>
    <td data-l="OTP 번호"><span class="st"></span></td><td><button class="plain del" title="삭제">✕</button></td>`;
  tr.querySelector(".on").ariaLabel = `${s.name || "새 사이트"} 자동 입력`;
  tr.querySelector(".del").ariaLabel = `${s.name || "새 사이트"} 삭제`;
  const h = tr.querySelector(".h"), k = tr.querySelector(".k");
  h.onblur = () => mark(h, h.nextElementSibling, h.value.trim() && !normHost(h.value) ? "도메인이 올바르지 않습니다. 예: example.com" : "");
  k.onblur = () => { let bad = ""; if (k.value.trim()) try { if (!/^[a-z2-7\s-]+=*\s*$/i.test(parseSecret(k.value).secret)) throw 0; } catch { bad = "비밀키 형식이 올바르지 않습니다."; } mark(k, k.nextElementSibling, bad); };
  tr.oninput = (ev) => { if (ev.target.matches(".txt")) msg.textContent = "저장하지 않은 변경이 있습니다."; };
  tr.querySelector(".n").value = s.name || "";
  tr.querySelector(".h").value = s.host || "";
  const on = tr.querySelector(".on");
  on.checked = s.enabled !== false;
  // 저장된 사이트는 스위치를 누르는 즉시 저장한다. 새 줄은 아직 사이트가 없어 "저장" 때 같이 저장된다
  if (s.host) on.onchange = async () => {
    const enabled = on.checked;
    on.disabled = true;
    const r = await chrome.runtime.sendMessage({ type: "setEnabled", host: s.host, enabled }).catch((e) => ({ error: e.message }));
    on.disabled = false;
    if (!r?.ok) on.checked = !enabled;
    toast(r?.ok ? `${s.name || s.host} 자동 입력을 ${enabled ? "켰습니다" : "껐습니다"}` : "바꾸지 못했습니다. 다시 눌러 주세요");
  };
  // 페이지에서 "채우기/안 함"으로 기억한 칸 수. 초기화하면 다음에 다시 묻는다.
  const n = Object.keys(s.fields || {}).length;
  const rb = tr.querySelector(".reset");
  rb.disabled = !n;
  rb.title = n ? `이 사이트에서 '채우기/이 칸은 안 함'으로 고른 칸 ${n}개를 지우고, 다음에 다시 묻습니다` : "기억한 칸 없음";
  if (n) rb.onclick = () => { tr.dataset.reset = "1"; rb.disabled = true; msg.textContent = "저장을 눌러야 초기화됩니다."; };
  tr.querySelector(".k").placeholder = s.enc ? SAVED : "비밀키 붙여 넣기";
  tr.querySelector(".del").onclick = () => {
    if (s.host && !confirm(`${s.name || s.host} 을(를) 지울까요? 저장을 눌러야 반영됩니다.`)) return;
    tr.remove();
    msg.textContent = "저장을 눌러야 반영됩니다.";
  };
  return tr;
}
const rows = () => [...t.querySelectorAll("tr[data-from]")];

sites.forEach((s) => addRow(s));
if (!sites.length) addRow();
// 1.8.2 전에 저장한 사이트는 http 권한이 없다
else if (!(await chrome.permissions.contains({ origins: sites.flatMap((s) => patternsFor(s.host)) }))) msg.textContent = "저장을 한 번 누르면 http 주소에서도 자동 입력됩니다.";
document.getElementById("add").onclick = () => addRow().querySelector(".n").focus();

// 상태: 저장된 키로 지금 번호가 계산되는지(인증 도구 번호와 비교용) + 권한 여부
async function status() {
  const r = await chrome.runtime.sendMessage({ type: "codes" });
  for (const tr of rows()) {
    const el = tr.querySelector(".st");
    const host = tr.dataset.from;
    const c = r?.codes?.[host];
    const show = (text, cls) => { el.textContent = text; el.className = cls; delete el.dataset.c; };
    if (!host) { show("", "st"); continue; }
    if (r?.error) { show("오류: " + r.error, "st bad"); continue; }
    if (!(await chrome.permissions.contains({ origins: [patternsFor(host)[0]] }))) { show("권한 없음 — 저장 누르기", "st bad"); continue; }
    if (!c) { show("키 없음", "st"); continue; }
    if (!/^\d+$/.test(c)) { show(c, "st bad"); continue; }
    if (el.dataset.c === c) continue; // 번호가 그대로면 다시 그리지 않는다(원이 끊기지 않게)
    // 원: 번호가 바뀔 때까지 남은 시간만큼 줄어든다. 지난 시간만큼 애니메이션을 앞당겨 시작
    const p = Number(tr.dataset.period);
    el.innerHTML = `<button class="plain copy" title="누르면 복사">${c}<i class="ring" style="animation-duration:${p}s;animation-delay:-${(Date.now() / 1000) % p}s"></i></button>`;
    el.className = "st ok";
    el.dataset.c = c;
  }
}
status();
// 번호를 누르면 복사하고 아래에 잠깐 알린다
let toastTimer;
function toast(text) {
  $("toast").textContent = text;
  $("toast").classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").classList.remove("on"), 1800);
}
t.addEventListener("click", async (ev) => {
  const td = ev.target.closest(".copy")?.closest(".st");
  if (!td) return;
  const name = td.closest("tr").querySelector(".n").value;
  try { await navigator.clipboard.writeText(td.dataset.c); toast(`${name} OTP 번호를 복사했습니다`); }
  catch { toast("복사하지 못했습니다. 다시 눌러 주세요"); }
});
// 번호가 바뀌면 1초 안에 반영(bg는 캐시라 가벼움). 도우미 첫 해독처럼 오래 걸리면 겹쳐 부르지 않는다
let busy = false;
setInterval(async () => { if (busy) return; busy = true; try { await status(); } finally { busy = false; } }, 1000);

document.getElementById("save").onclick = async () => {
  // 입력 검사(동기) → 권한 요청은 클릭 직후 바로 해야 창이 뜬다
  const list = [];
  for (const tr of rows()) {
    const name = tr.querySelector(".n").value.trim();
    const raw = tr.querySelector(".h").value;
    const key = tr.querySelector(".k").value;
    if (!name && !raw.trim() && !key.trim()) continue; // 빈 줄
    const host = normHost(raw);
    if (!host) { msg.textContent = `'${raw || name}' — 도메인이 올바르지 않습니다.`; return; }
    if (list.some((e) => e.host === host)) { msg.textContent = `${host} 도메인이 두 번 있습니다.`; return; }
    const e = { name: name || host, host, enabled: tr.querySelector(".on").checked, resetFields: tr.dataset.reset === "1", from: tr.dataset.from };
    if (key.trim()) {
      let p;
      try { p = parseSecret(key); } catch { msg.textContent = `${e.name} — 비밀키 형식이 올바르지 않습니다.`; return; }
      const { label, ...rest } = p;
      // otpauth 줄의 발급자 이름이 이 칸 이름과 다르면 저장하지 않는다(줄을 엇갈려 붙여 넣는 실수 방지)
      if (label && !label.toLowerCase().includes(e.name.toLowerCase())) {
        msg.textContent = `${e.name} 칸에 '${label.split(":")[0]}' 키를 넣은 것 같습니다. 저장하지 않았습니다.`;
        return;
      }
      Object.assign(e, rest);
    }
    list.push(e);
  }
  const origins = list.flatMap((e) => patternsFor(e.host));
  const granted = origins.length ? await chrome.permissions.request({ origins }) : true;

  msg.textContent = "암호화해서 저장하는 중…";
  const r = await chrome.runtime.sendMessage({ type: "save", sites: list });
  if (r?.error) { msg.textContent = "저장하지 못했습니다: " + r.error; return; }
  // 화면을 저장된 상태로 다시 그린다
  rows().forEach((tr) => tr.remove());
  const { sites: now = [] } = await chrome.storage.local.get("sites");
  now.forEach((s) => addRow(s));
  if (!now.length) addRow();
  msg.textContent = granted ? "저장했습니다." : "저장했습니다. 다만 권한을 거절해서 자동 입력은 되지 않습니다.";
  status();
};

// 백업 내보내기: 백업 암호로 잠근 파일만 만든다(평문 백업은 없음)
const bmsg = $("bmsg");
const ask = (m) => chrome.runtime.sendMessage(m).then((r) => { if (r?.error) throw new Error(r.error); return r; });
$("bExport").onclick = async () => {
  const { lock } = await ask({ type: "state" }); // 보호 방식을 방금 바꿨을 수 있어 새로 읽는다
  bmsg.textContent = "";
  $("imForm").hidden = true;
  $("exForm").hidden = !$("exForm").hidden;
  $("exCur").parentElement.hidden = lock.mode !== "password";
  exReady();
  $(lock.mode === "password" ? "exCur" : "ex1").focus();
};
function exReady() {
  const ok = newPw($("ex1"), $("e3"), $("ex2"), $("e4"));
  const cur = $("exCur").parentElement.hidden || $("exCur").value;
  $("exForm").querySelector("button").disabled = !ok || !cur;
  $("exmsg").textContent = !cur ? "지금 쓰는 암호와 새 백업 암호를 넣으면 만들 수 있습니다." : !ok ? "새 백업 암호를 두 번 넣으면 만들 수 있습니다." : "";
}
$("ex1").oninput = $("ex2").oninput = exReady;
$("exCur").oninput = () => { mark($("exCur"), $("e5"), ""); exReady(); };
$("exForm").onsubmit = async (ev) => {
  ev.preventDefault();
  const btn = $("exForm").querySelector("button");
  btn.disabled = true;
  bmsg.textContent = "만드는 중…";
  try {
    const { lock } = await ask({ type: "state" });
    const auth = lock.mode === "password" ? await pwKey($("exCur").value, lock.salt, lock.iter) : lock.mode === "hello" ? await helloKey(lock.credId, lock.prfSalt) : null;
    const { meta, key } = await pwNew($("ex1").value);
    const { data, count } = await ask({ type: "export", auth, key });
    const d = new Date();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: "otp-autofill", v: 1, ...meta, data })], { type: "application/json" }));
    a.download = `otp-backup-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    $("exForm").reset();
    $("exForm").hidden = true;
    bmsg.textContent = `사이트 ${count}개를 파일로 만들었습니다.`;
  } catch (e) {
    const wrong = /^지금 쓰는 암호/.test(e.message);
    if (wrong) { mark($("exCur"), $("e5"), e.message); $("exCur").focus(); }
    bmsg.textContent = wrong ? "" : "만들지 못했습니다: " + why(e);
  } finally { exReady(); }
};

// 가져오기: 바로 저장하지 않고 위 사이트 표에 채운다 → 도메인을 확인하고 '저장'(이때 권한도 묻는다)
let backup = null;
$("bImport").onclick = () => { $("exForm").hidden = true; $("bFile").click(); };
$("bFile").onchange = async () => {
  const file = $("bFile").files[0];
  $("bFile").value = ""; // 같은 파일을 다시 골라도 동작하게
  if (!file) return;
  $("imForm").hidden = true;
  bmsg.textContent = "";
  if (file.type.startsWith("image/")) {
    const qr = await createImageBitmap(file).then((b) => readQr(b)).catch(() => null);
    if (!qr) bmsg.textContent = "이미지에서 QR 코드를 찾지 못했습니다.";
    else if (!fillQr(qr, "")) bmsg.textContent = "OTP 등록용 QR 코드가 아닙니다.";
    return;
  }
  const text = (await file.text()).replace(/^\uFEFF/, "").trim();
  if (text.startsWith("{")) {
    try { backup = JSON.parse(text); } catch { backup = null; }
    if (backup?.app !== "otp-autofill" || backup.v !== 1 || !(backup.iter > 0 && backup.iter <= 5000000)) {
      bmsg.textContent = "읽을 수 없는 파일입니다. Authenticator 백업은 암호를 걸지 않은 텍스트 파일만 읽을 수 있습니다.";
      return;
    }
    $("imForm").reset();
    imReady();
    $("imForm").hidden = false;
    $("imPw").focus();
    return;
  }
  const { items, skipped } = parseBackupText(text);
  if (!items.length) { bmsg.textContent = "파일에서 OTP 비밀키를 찾지 못했습니다."; return; }
  fillRows(items, skipped);
};
const imReady = () => { mark($("imPw"), $("e6"), ""); $("imForm").querySelector("button").disabled = !$("imPw").value; };
$("imPw").oninput = imReady;
$("imForm").onsubmit = async (ev) => {
  ev.preventDefault();
  bmsg.textContent = "여는 중…";
  try {
    const { items } = await ask({ type: "openBackup", data: backup.data, key: await pwKey($("imPw").value, backup.salt, backup.iter) });
    $("imForm").reset();
    $("imForm").hidden = true;
    fillRows(items, 0);
  } catch (e) { bmsg.textContent = ""; mark($("imPw"), $("e6"), why(e)); $("imPw").focus(); }
};
function fillRows(items, skipped) {
  const val = (tr, c) => tr.querySelector(c).value.trim();
  const used = new Set();
  let changed = 0, noHost = 0;
  for (const it of items) {
    // 도메인이 같은 줄, 도메인을 모르면 이름이 같은 줄에 채운다. 없으면 새 줄
    const same = (tr) => (it.host ? normHost(val(tr, ".h")) === it.host : val(tr, ".n").toLowerCase() === it.name.toLowerCase());
    let tr = rows().find((r) => !used.has(r) && (val(r, ".h") || val(r, ".n")) && same(r));
    if (tr) { if (tr.dataset.from) changed++; }
    else {
      tr = addRow({ name: it.name, enabled: it.enabled });
      tr.querySelector(".h").value = it.host;
    }
    used.add(tr);
    // 이름표 없는 otpauth 한 줄로 넣는다(자릿수·주기를 지키고, 이름을 고쳐도 발급자 검사에 안 걸리게)
    const q = new URLSearchParams({ secret: it.secret, digits: it.digits || 6, period: it.period || 30, algorithm: (it.algorithm || "SHA-1").replace("-", "") });
    tr.querySelector(".k").value = "otpauth://totp/?" + q;
    if (!val(tr, ".h")) noHost++;
  }
  rows().filter((r) => !val(r, ".n") && !val(r, ".h") && !val(r, ".k")).forEach((r) => r.remove());
  bmsg.textContent = `${items.length}개를 위 사이트 표에 채웠습니다.` + (skipped ? ` 못 읽은 줄 ${skipped}개.` : "");
  msg.textContent = [noHost && `도메인이 빈 ${noHost}줄을 채우고(필요 없으면 ✕)`, changed && `기존 ${changed}개의 비밀키가 바뀌니 확인하고`, "저장을 눌러야 반영됩니다."].filter(Boolean).join(" ");
  const blank = rows().find((r) => used.has(r) && !val(r, ".h"));
  if (blank) blank.querySelector(".h").focus(); else t.scrollIntoView({ block: "center" });
}

// QR 하나를 표에 채운다. page = QR이 떠 있던 페이지의 도메인(모르면 "")
function fillQr(text, page) {
  const [it] = parseBackupText(text).items;
  if (!it) return false;
  if (page && !it.host) {
    const val = (r, c) => r.querySelector(c).value.trim();
    const sameName = (r) => val(r, ".n").toLowerCase() === it.name.toLowerCase();
    const here = rows().find((r) => normHost(val(r, ".h")) && hostMatches(page, normHost(val(r, ".h"))));
    // 이미 등록한 사이트면 그 줄(이름이 다르면 먼저 묻는다), 이름이 같은 줄이 있으면 그 줄, 아니면 새 줄에 이 페이지 도메인을 적어 둔다
    if (here) {
      const ok = sameName(here) || confirm(`이 사이트에는 이미 '${val(here, ".n")}'이(가) 있습니다. 그 비밀키를 방금 읽은 '${it.name}' QR로 바꿀까요?\n\n취소하면 새 줄에 넣습니다.`);
      it.host = ok ? normHost(val(here, ".h")) : "";
    } else it.host = rows().some(sameName) ? "" : normHost(page);
  }
  fillRows([it], 0);
  bmsg.textContent = "";
  msg.textContent = `QR 코드를 읽었습니다. 이름과 도메인이 맞는지 확인해 주세요. ${msg.textContent}`;
  return true;
}
// 아이콘 메뉴의 QR 스캔 결과를 받는다(이 화면이 이미 열려 있을 때도)
let taking = false;
async function takeScan() {
  if (taking) return;
  taking = true;
  const { scanned } = await chrome.storage.session.get("scanned");
  await chrome.storage.session.remove("scanned");
  taking = false;
  if (scanned) fillQr(scanned.text, scanned.page);
}
chrome.storage.session.onChanged.addListener((c) => { if (c.scanned?.newValue) takeScan(); });
if (!state.locked) takeScan();
