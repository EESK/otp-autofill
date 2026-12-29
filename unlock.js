import { pwKey, helloKey, why } from "./lock.js";

const $ = (id) => document.getElementById(id);
// 설정 화면에서 넘어온 경우 끝나면 돌아간다. 페이지에서 연 창이면 닫는다
const back = new URLSearchParams(location.search).get("next") === "options" ? "options.html" : null;
const done = () => (back ? location.replace(back) : window.close());

const { lock, locked } = await chrome.runtime.sendMessage({ type: "state" });
if (!locked) done();
// 다른 창(설정 화면 등)에서 먼저 풀면 이 창도 닫는다
chrome.storage.session.onChanged.addListener((c) => { if (c.key?.newValue) done(); });
$("wait").hidden = true;

// 암호가 틀렸다는 안내는 암호 칸 바로 아래, 패스키 안내는 버튼 아래
function fail(text) {
  const pw = lock.mode === "password";
  $(pw ? "e" : "msg").textContent = text;
  if (pw) $("p").setAttribute("aria-invalid", !!text);
}
$("p").oninput = () => fail("");

// 누르는 즉시 버튼에 도는 표시 — 패스키 창은 1~2초 늦게 뜰 수 있다
async function unlock(btn, label, make) {
  fail("");
  btn.disabled = true;
  btn.innerHTML = `<span class="spin"></span>${label}`;
  try {
    const r = await chrome.runtime.sendMessage({ type: "unlock", key: await make() });
    if (r?.error) throw new Error(r.error);
    btn.textContent = "풀렸습니다";
    done();
  } catch (e) {
    fail(why(e));
    btn.disabled = false;
    btn.textContent = btn.dataset.text;
  }
}

// 암호는 저장하지 않아 되찾을 수 없다. 비밀키를 지우고 설정에서 다시 넣게 한다
const f = $("forgot");
f.hidden = false;
if (lock.mode === "hello") f.textContent = "패스키를 쓸 수 없어요";
f.onclick = async () => {
  if (!confirm("저장된 비밀키를 모두 지우고 처음부터 다시 설정할까요?\n\n지운 비밀키는 되돌릴 수 없습니다. 사이트마다 비밀키를 다시 넣어야 하고, 따로 보관해 두지 않았다면 그 사이트에서 OTP를 다시 등록해야 할 수 있습니다.\n\n사이트 이름과 도메인은 남습니다.")) return;
  const r = await chrome.runtime.sendMessage({ type: "reset" }).catch((e) => ({ error: e.message }));
  if (r?.error) { $("msg").textContent = "초기화하지 못했습니다: " + r.error; return; }
  if (back) return location.replace(back);
  await chrome.runtime.openOptionsPage();
  window.close();
};

if (lock.mode === "password") {
  $("sub").textContent = "설정한 암호를 넣어 주세요.";
  $("pw").hidden = false;
  $("pb").dataset.text = "해제";
  $("p").focus();
  $("pw").onsubmit = (e) => { e.preventDefault(); unlock($("pb"), "확인 중…", () => pwKey($("p").value, lock.salt, lock.iter)); };
}
if (lock.mode === "hello") {
  $("sub").textContent = "지문·얼굴·PIN으로 본인 확인을 합니다.";
  const h = $("h");
  h.hidden = false;
  h.dataset.text = "패스키로 해제";
  const go = () => unlock(h, "확인 창을 여는 중…", () => helloKey(lock.credId, lock.prfSalt));
  h.onclick = go;
  // 창에 포커스가 와야 패스키 창이 뜬다(포커스 전에 부르면 바로 취소됨)
  if (document.hasFocus()) go();
  else addEventListener("focus", go, { once: true });
}
