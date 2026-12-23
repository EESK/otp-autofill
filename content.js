// OTP 입력칸이 나타나면 채운다. 제출(인증 버튼)은 누르지 않는다.
// 처음 보는 칸이면 화면 오른쪽 아래에서 "이 칸에 채울까요?"를 묻고, 답을 사이트별로 기억한다.
//   채우기 → 다음부터 그 칸은 바로 채움 / 이 칸은 안 함 → 다음부터 무시(문자 인증번호 칸 등)
// 후보 칸(앞쪽 우선):
//   여러 칸형: maxlength=1 칸이 6개 이상 (예: 6칸 분할 입력)
//   한 칸형: autocomplete=one-time-code 또는 id/name/placeholder/class 에 otp·2fa 등
//            '인증'·'verif' 같은 넓은 단어는 휴대폰·이메일 단서가 없을 때만
(async () => {
  const visible = (e) => e.offsetParent !== null && !e.disabled && !e.readOnly;
  const TYPES = ["text", "password", "tel", "number", ""];
  const STRONG = /otp|one-?time|2fa|totp|mfa/i;
  const WEAK = /auth.?code|verif|인증/i;
  const NOT = /sms|phone|mobile|e-?mail|휴대|핸드폰|전화|문자|이메일|메일/i;
  const desc = (e) => `${e.id} ${e.name} ${e.placeholder} ${e.className} ${e.getAttribute("aria-label") || ""}`;

  let conf;
  try { conf = await chrome.runtime.sendMessage({ type: "conf" }); } catch { return; }
  if (!conf?.site || conf.enabled === false) return;
  const fields = conf.fields || {};

  // 칸의 이름표: 같은 칸이면 다음에 와도 같은 값이 나오게(주소 경로 + 칸 속성)
  const nameOf = (e) => e.id || e.name || e.placeholder || e.className || "?";
  // http는 이름표를 따로 둔다 — https에서 "채우기"를 골랐어도 http 페이지에서는 경고와 함께 다시 묻는다(가짜 http 페이지에 몰래 채워지지 않게)
  const HTTP = location.protocol === "http:";
  const path = (HTTP ? "http|" : "") + location.pathname;
  function fp(t) {
    if (t.one) return `${path}|one|${nameOf(t.one)}`;
    const p = t.split[0].parentElement?.parentElement;
    return `${path}|split|${p ? p.id || p.className : ""}|${nameOf(t.split[0])}`;
  }

  function candidates() {
    const inputs = [...document.querySelectorAll("input")].filter((e) => TYPES.includes(e.type) && visible(e));
    const out = [];
    const singles = inputs.filter((e) => e.maxLength === 1);
    if (singles.length >= 6) out.push({ split: singles.slice(0, 6) });
    for (const e of inputs) if (e.maxLength !== 1 && (e.autocomplete === "one-time-code" || STRONG.test(desc(e)))) out.push({ one: e });
    for (const e of inputs) if (e.maxLength !== 1 && WEAK.test(desc(e)) && !NOT.test(desc(e)) && !out.some((c) => c.one === e)) out.push({ one: e });
    return out;
  }

  // 프레임워크가 값 변경을 알아채도록 네이티브 setter + input/change 이벤트
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
  function put(el, v) {
    setter.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  // 오른쪽 아래 창. 페이지 스크립트가 못 건드리게 닫힌 shadow DOM + 사람이 누른 클릭(isTrusted)만 인정
  // btns: [[class, 글자, 누르면]] — 누르면 창을 닫고 실행
  function panel(body, btns) {
    const host = document.createElement("div");
    const root = host.attachShadow({ mode: "closed" });
    // 글꼴은 맑은 고딕 기준 15px(작으면 뭉개져 보임), 색은 파란색
    root.innerHTML = `<style>
      .b{position:fixed;right:20px;bottom:20px;z-index:2147483647;background:#fff;color:#111;border:2px solid #2563eb;border-radius:14px;
         box-shadow:0 8px 28px #0004;padding:18px 20px;width:360px;box-sizing:border-box;
         font:15px/1.5 "Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",system-ui,sans-serif;-webkit-font-smoothing:antialiased}
      .t{font-size:17px;font-weight:700;margin-bottom:8px;color:#1d4ed8} .s{display:block;margin-top:4px;font-size:13px;color:#555}
      .w{display:block;margin-top:8px;font-size:13px;font-weight:700;color:#c33}
      .r{display:flex;gap:8px;margin-top:14px;justify-content:flex-end}
      button{font:inherit;font-size:15px;border-radius:8px;padding:8px 14px;cursor:pointer;border:1px solid #ccc;background:#f5f5f5;color:#111}
      .y{background:#2563eb;color:#fff;border-color:#2563eb;font-weight:700}
      .spin{display:inline-block;width:14px;height:14px;margin-right:8px;vertical-align:-2px;border:2.5px solid #2563eb33;border-top-color:#2563eb;border-radius:50%;animation:r .7s linear infinite}
      @keyframes r{to{transform:rotate(360deg)}}</style>
      <div class="b"><div class="t">🔑 OTP 자동 입력</div><div>${body}</div>
      <div class="r">${btns.map(([c, label]) => `<button class="${c}">${label}</button>`).join("")}</div></div>`;
    const close = () => host.remove();
    for (const [c, , fn] of btns) root.querySelector("." + c).addEventListener("click", (ev) => { if (ev.isTrusted) { close(); fn(); } });
    document.documentElement.append(host);
    return close;
  }

  let asking = null; // 지금 묻고 있는 칸의 이름표
  const dismissed = new Set(); // 이번 페이지에서 "나중에"로 닫은 칸
  function ask(t, key) {
    asking = key;
    const t0 = t.one || t.split[0];
    // 칸 강조: 굵은 파란 테두리 + 흰 띠 + 깜빡이는 바깥 빛. 닫을 때 원래 스타일로 되돌린다
    const els = t.split || [t.one];
    const saved = els.map((e) => [e.style.getPropertyValue("outline"), e.style.getPropertyValue("outline-offset"), e.style.getPropertyValue("box-shadow")]);
    els.forEach((e) => { e.style.setProperty("outline", "4px solid #1d4ed8", "important"); e.style.setProperty("outline-offset", "3px", "important"); });
    let glow = true;
    const blink = setInterval(() => {
      glow = !glow;
      els.forEach((e) => e.style.setProperty("box-shadow", glow ? "0 0 0 3px #fff, 0 0 0 9px rgba(37,99,235,.55)" : "0 0 0 3px #fff", "important"));
    }, 600);
    const r = t0.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) t0.scrollIntoView({ block: "center" });
    const unmark = () => {
      clearInterval(blink);
      els.forEach((e, i) => { e.style.setProperty("outline", saved[i][0]); e.style.setProperty("outline-offset", saved[i][1]); e.style.setProperty("box-shadow", saved[i][2]); });
      asking = null;
    };
    const decide = (allow) => { unmark(); fields[key] = allow; chrome.runtime.sendMessage({ type: "decide", key, allow }).catch(() => {}); if (allow) tick(); };
    panel(`<b>파란 테두리</b>가 깜빡이는 칸에 OTP를 자동으로 채울까요?<span class="s">문자·이메일로 받은 인증번호 칸이면 "이 칸은 안 함"</span>${HTTP ? `<span class="w">⚠ 암호화되지 않은(http) 사이트입니다. 입력한 내용을 같은 네트워크에서 엿볼 수 있으니 믿을 수 있는 사이트에서만 채우세요.</span>` : ""}`, [
      ["x", "나중에", () => { dismissed.add(key); unmark(); }],
      ["n", "이 칸은 안 함", () => decide(false)],
      ["y", "채우기", () => decide(true)],
    ]);
  }

  // 암호·Windows Hello 방식인데 브라우저를 새로 켜서 잠겨 있을 때. 이 페이지에서는 한 번만 묻는다
  let lockAsked = false;
  function askUnlock() {
    lockAsked = true;
    panel(`잠겨 있어요. 풀면 브라우저를 닫을 때까지 자동으로 채웁니다.<span class="s">암호 또는 패스키(PIN)로 해제</span>`, [
      ["x", "나중에", () => {}],
      ["y", "잠금 해제", async () => {
        // 창이 뜰 때까지 도는 표시
        const close = panel(`<span class="spin"></span>잠금 해제 창을 여는 중…`, []);
        await chrome.runtime.sendMessage({ type: "openUnlock" }).catch(() => {});
        setTimeout(close, 800);
      }],
    ]);
  }

  let last = null; // 마지막으로 채운 코드 — 사용자가 고친 값은 건드리지 않는다
  let busy = false;
  async function tick() {
    if (busy || asking) return;
    let t = null, key = null;
    for (const c of candidates()) {
      const k = fp(c);
      if (fields[k] === false || dismissed.has(k)) continue;
      t = c; key = k; break;
    }
    if (!t) return;
    if (fields[key] !== true) return ask(t, key);
    const cur = t.one ? t.one.value : t.split.map((e) => e.value).join("");
    if (cur && cur !== last) return; // 사용자가 직접 넣은 값
    busy = true;
    try {
      // conf 때 받은 번호가 아직 유효하면(바뀌기 1초 전까지) 그대로, 아니면 새로 받는다
      if (conf.locked && !lockAsked) askUnlock(); // conf에서 이미 잠김을 알면 왕복 없이 바로
      let code = conf.code && Date.now() < conf.until - 1000 ? conf.code : null;
      if (!code) {
        const r = await chrome.runtime.sendMessage({ type: "code" });
        if (r?.error === "locked" && !lockAsked) askUnlock();
        code = r?.code;
      }
      if (!code || code === cur) return;
      if (t.one) put(t.one, code);
      else t.split.forEach((e, i) => put(e, code[i] || ""));
      last = code;
      (t.one || t.split[t.split.length - 1]).focus();
    } catch {
      // 확장이 다시 로드된 경우 등 — 무시
    } finally {
      busy = false;
    }
  }

  new MutationObserver(tick).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "class"] });
  setInterval(tick, 500); // 늦게 뜨는 칸 대비 + 30초마다 바뀌는 코드 갱신
  tick();
})();
