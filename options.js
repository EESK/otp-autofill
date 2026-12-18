import { parseSecret } from "./totp.js";
import { normHost, patternFor } from "./sites.js";
import { pwNew, helloNew, why } from "./lock.js";

// 잠겨 있으면(암호·Hello 방식, 브라우저 새로 켬) 해제 화면을 거쳐 온다
const state = await chrome.runtime.sendMessage({ type: "state" });
if (state.locked) location.replace("unlock.html?next=options");
else document.documentElement.hidden = false;

// 보호 방식
const NAMES = { hello: "패스키", password: "암호", dpapi: "Windows 보안 도우미", none: "잠금 없음" };
const $ = (id) => document.getElementById(id);
const radios = [...document.querySelectorAll("input[name=m]")];
// 처음 설치(고른 적 없고 저장된 사이트도 없음)면 보호 방식부터 고르게 하고, 고르기 전엔 사이트 저장을 막는다
const first = !state.chosen && !(await chrome.storage.local.get("sites")).sites?.length;
$("cur").textContent = first ? "아직 안 고름" : NAMES[state.lock.mode];
$("mode").classList.toggle("first", first);
$("first").hidden = !first;
$("save").disabled = first;
radios.forEach((r) => {
  r.checked = !first && r.value === state.lock.mode;
  r.onchange = () => { $("pwnew").hidden = r.value !== "password"; };
});
// 이 PC에 Windows Hello(지문·얼굴·PIN)가 없으면 고를 수 없게
window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable?.().then((ok) => {
  if (!ok) { radios[0].disabled = true; radios[0].parentElement.title = "이 브라우저는 패스키를 지원하지 않는다"; }
});
// 해독해 둔 키·열쇠를 메모리에서 지운다 = 브라우저를 새로 켠 상태. 암호·패스키면 다음 사용 때 다시 묻고, 도우미면 다시 해독한다
$("lockNow").onclick = async () => {
  await chrome.storage.session.remove(["plain", "key"]);
  if (["password", "hello"].includes(state.lock.mode)) location.replace("unlock.html?next=options");
  else $("mmsg").textContent = "잠갔다 — 다음 사용 때 도우미가 다시 해독한다(몇 초 걸림).";
};
$("apply").onclick = async () => {
  const mode = radios.find((r) => r.checked)?.value;
  const m = $("mmsg");
  if (!mode) { m.textContent = "방식을 하나 고르기."; return; }
  let made = {};
  try {
    if (mode === "password") {
      if ($("pw1").value.length < 4) { m.textContent = "암호는 4자 이상."; return; }
      if ($("pw1").value !== $("pw2").value) { m.textContent = "두 암호가 다르다."; return; }
      made = await pwNew($("pw1").value);
    } else if (mode === "hello") {
      m.textContent = "뜨는 창에서 패스키를 만들기…";
      made = await helloNew();
    } else if (mode === "none" && !confirm("비밀키를 암호화하지 않고 이 PC에 저장한다. 계속할까?")) return;
    m.textContent = "다시 잠그는 중…";
    const r = await chrome.runtime.sendMessage({ type: "setMode", mode, ...made });
    if (r?.error) throw new Error(r.error);
    $("cur").textContent = NAMES[mode];
    state.lock.mode = mode;
    $("mode").classList.remove("first"); $("first").hidden = true; $("save").disabled = false;
    $("pw1").value = $("pw2").value = "";
    m.textContent = "바꿨다.";
  } catch (e) {
    m.textContent = "실패: " + (mode === "dpapi" && /host|호스트|native/i.test(e.message) ? "도우미(host.exe)가 설치되어 있지 않다. README의 '도우미 설치'(setup.ps1)를 먼저 하거나 다른 방식을 고르기." : why(e));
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
  tr.innerHTML = `<td><input class="n"></td><td><input class="h" placeholder="example.com"></td>
    <td><input class="k" type="password"></td><td class="auto"><label><input class="on" type="checkbox"> 켜기</label> <button class="reset" hidden></button></td><td class="st"></td><td><button class="del" title="삭제">✕</button></td>`;
  tr.querySelector(".n").value = s.name || "";
  tr.querySelector(".h").value = s.host || "";
  tr.querySelector(".on").checked = s.enabled !== false;
  // 페이지에서 "채우기/안 함"으로 기억한 칸 수. 초기화하면 다음에 다시 묻는다.
  const n = Object.keys(s.fields || {}).length;
  const rb = tr.querySelector(".reset");
  rb.hidden = !s.host; // 새 줄에는 없음
  rb.textContent = n ? `기억한 칸 ${n}개 초기화` : "기억한 칸 없음";
  rb.disabled = !n;
  if (n) {
    rb.title = "칸마다 '채우기/이 칸은 안 함'으로 고른 결과를 지우고, 다음에 다시 묻는다";
    rb.onclick = () => { tr.dataset.reset = "1"; rb.textContent = "초기화 예정(저장 필요)"; rb.disabled = true; msg.textContent = "저장을 눌러야 반영된다."; };
  }
  tr.querySelector(".k").placeholder = s.enc ? SAVED : "비밀키 붙여 넣기";
  tr.querySelector(".del").onclick = () => {
    if (s.host && !confirm(`${s.name || s.host} 을(를) 지울까? 저장을 눌러야 반영된다.`)) return;
    tr.remove();
    msg.textContent = "저장을 눌러야 반영된다.";
  };
  return tr;
}
const rows = () => [...t.querySelectorAll("tr[data-from]")];

sites.forEach((s) => addRow(s));
if (!sites.length) addRow();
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
    if (!(await chrome.permissions.contains({ origins: [patternFor(host)] }))) { show("권한 없음 — 저장 누르기", "st bad"); continue; }
    if (!c) { show("키 없음", "st"); continue; }
    if (!/^\d+$/.test(c)) { show(c, "st bad"); continue; }
    if (el.dataset.c === c) continue; // 번호가 그대로면 다시 그리지 않는다(원이 끊기지 않게)
    // 원: 번호가 바뀔 때까지 남은 시간만큼 줄어든다. 지난 시간만큼 애니메이션을 앞당겨 시작
    const p = Number(tr.dataset.period);
    el.innerHTML = `<i class="ring" style="animation-duration:${p}s;animation-delay:-${(Date.now() / 1000) % p}s"></i>현재 ${c}`;
    el.className = "st ok";
    el.dataset.c = c;
  }
}
status();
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
    if (!host) { msg.textContent = `'${raw || name}' — 도메인이 올바르지 않다.`; return; }
    if (list.some((e) => e.host === host)) { msg.textContent = `${host} 가 두 번 있다.`; return; }
    const e = { name: name || host, host, enabled: tr.querySelector(".on").checked, resetFields: tr.dataset.reset === "1", from: tr.dataset.from };
    if (key.trim()) {
      let p;
      try { p = parseSecret(key); } catch { msg.textContent = `${e.name} — 비밀키 형식이 올바르지 않다.`; return; }
      const { label, ...rest } = p;
      // otpauth 줄의 발급자 이름이 이 칸 이름과 다르면 저장하지 않는다(줄을 엇갈려 붙여 넣는 실수 방지)
      if (label && !label.toLowerCase().includes(e.name.toLowerCase())) {
        msg.textContent = `${e.name} 칸에 '${label.split(":")[0]}' 키를 넣은 것 같다 — 저장 안 함.`;
        return;
      }
      Object.assign(e, rest);
    }
    list.push(e);
  }
  const origins = list.map((e) => patternFor(e.host));
  const granted = origins.length ? await chrome.permissions.request({ origins }) : true;

  msg.textContent = "암호화해서 저장하는 중…";
  const r = await chrome.runtime.sendMessage({ type: "save", sites: list });
  if (r?.error) { msg.textContent = "저장 실패: " + r.error; return; }
  // 화면을 저장된 상태로 다시 그린다
  rows().forEach((tr) => tr.remove());
  const { sites: now = [] } = await chrome.storage.local.get("sites");
  now.forEach((s) => addRow(s));
  if (!now.length) addRow();
  msg.textContent = granted ? "저장했다." : "저장했다. 단, 권한을 거절해서 자동 입력은 안 된다.";
  status();
};
