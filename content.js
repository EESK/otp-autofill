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
  function show(html, btns) {
    const host = document.createElement("div");
    const root = host.attachShadow({ mode: "closed" });
    // 색·모서리는 ui.css와 같은 값이고 어두운 화면도 PC 설정을 따른다. 남의 페이지에는 글꼴 파일을 넣지 않고, PC에 Pretendard가 있으면 쓰고 없으면 맑은 고딕(15px보다 작으면 뭉개져 보임)
    root.innerHTML = `<style>
      .b{--card:#fff;--text:#000;--sub:#5c5c61;--blue-text:#0062ce;--tint:#0088ff1f;--tint-hover:#0088ff33;--edge:#00000014;--ok:#047857;--ok-bg:#34c75926;--warn:#b3211a;--warn-bg:#ff3b301a;
         position:fixed;right:24px;bottom:24px;z-index:2147483647;background:var(--card);color:var(--text);border-radius:20px;
         box-shadow:0 0 0 1px var(--edge),0 12px 40px #0000003d;padding:24px;width:368px;max-width:calc(100vw - 48px);box-sizing:border-box;text-align:left;
         font:15px/1.5 "Pretendard Variable",Pretendard,"Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",system-ui,sans-serif;letter-spacing:normal;word-break:keep-all;-webkit-font-smoothing:antialiased;animation:in .2s ease-out}
      @media (prefers-color-scheme:dark){.b{--card:#1c1c1e;--text:#fff;--sub:#aeaeb2;--blue-text:#5cb8ff;--tint:#0091ff33;--tint-hover:#0091ff4d;--edge:#ffffff1f;--ok:#30d158;--ok-bg:#30d15833;--warn:#ff8a8d;--warn-bg:#ff61651f}}
      svg{flex:none} .t svg{color:var(--blue-text)} .t{display:flex;align-items:center;gap:8px;font-size:17px;font-weight:700;margin-bottom:8px} .m b{color:var(--blue-text)} .s{display:block;margin-top:8px;font-size:13px;color:var(--sub)}
      .w{display:flex;gap:8px;margin-top:16px;padding:8px 16px;border-radius:10px;background:var(--warn-bg);font-size:13px;color:var(--warn)}
      .r{display:flex;gap:8px;margin-top:24px;justify-content:flex-end}
      button{font:inherit;font-weight:600;min-height:48px;padding:0 16px;border:0;border-radius:12px;cursor:pointer;background:var(--tint);color:var(--blue-text);white-space:nowrap;transition:transform .15s,opacity .15s}
      button:hover{background:var(--tint-hover)} button:active{transform:scale(.97);opacity:.85} button:focus-visible{outline:3px solid #0088ff;outline-offset:2px}
      .y{background:#0088ff;color:#fff;font-weight:700} .y:hover{background:#007ae6}
      .n{display:flex;align-items:center;gap:16px;padding:16px} .n>div{flex:1;min-width:0;display:grid;gap:8px} .n strong{font-weight:700} .n p{margin:0;font-size:13px;color:var(--sub)}
      .i{flex:none;display:grid;place-items:center;width:40px;height:40px;border-radius:50%;background:var(--tint);color:var(--blue-text)} .done .i{background:var(--ok-bg);color:var(--ok)} .bad .i{background:var(--warn-bg);color:var(--warn)}
      .c{flex:none;align-self:flex-start;display:grid;place-items:center;width:32px;min-height:32px;padding:0;border-radius:50%;background:none;color:var(--sub)}
      .spin{box-sizing:border-box;width:20px;height:20px;border:2.5px solid #0088ff33;border-top-color:#0088ff;border-radius:50%;animation:r .7s linear infinite}
      /* 늦게 보이는 것을 타이머가 아니라 CSS로 — 페이지 스크립트가 멈춰 있어도 제때 보이고 계속 돈다 */
      .wait{animation-delay:.3s;animation-fill-mode:backwards}
      @keyframes in{from{opacity:0;transform:translateY(8px)}}
      @media (prefers-reduced-motion:reduce){.b{animation-duration:1ms} button{transition:none} button:active{transform:none}}
      @keyframes r{to{transform:rotate(360deg)}}</style>
      ${html}`;
    const close = () => host.remove();
    for (const [c, , fn] of btns) root.querySelector("." + c).addEventListener("click", (ev) => { if (ev.isTrusted) { close(); fn(); } });
    document.documentElement.append(host);
    return close;
  }
  // 버튼을 골라야 하는 창
  const panel = (body, btns) => show(`<div class="b" role="dialog" aria-label="OTP 자동 입력"><div class="t"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l3 3"/></svg>OTP 자동 입력</div><div class="m">${body}</div>
      <div class="r">${btns.map(([c, label]) => `<button class="${c}">${label}</button>`).join("")}</div></div>`, btns);
  // 알리기만 하는 창: 상태 동그라미 + 굵은 한 줄 + 설명. kind: wait(0.3초 뒤에 보이는 도는 표시) / busy(바로 보이는 도는 표시) / done / bad(닫기 ✕가 있음)
  const ICONS = {
    wait: `<span class="spin"></span>`,
    busy: `<span class="spin"></span>`,
    done: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 13l4.5 4.5L19 7"/></svg>`,
    bad: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 6v8M12 18v.01"/></svg>`,
  };
  const notice = (kind, title, sub = "") => show(`<div class="b n ${kind}" role="status"><span class="i">${ICONS[kind]}</span><div><strong>${title}</strong>${sub ? `<p>${sub}</p>` : ""}</div>${kind === "bad" ? `<button class="c" aria-label="닫기"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg></button>` : ""}</div>`, kind === "bad" ? [["c", "", () => {}]] : []);

  // 설정을 물어보는 첫 왕복도 페이지나 PC가 바쁘면 몇 초 밀린다. 그동안 빈 OTP 칸이 보이면 도는 표시를 띄운다
  const valueOf = (t) => (t.one ? t.one.value : t.split.map((e) => e.value).join(""));
  let early = null; // 첫 표시를 닫는 함수. 첫 번호를 채울 때까지 이어서 쓴다
  const look = () => { if (!early && candidates().some((t) => !valueOf(t))) early = notice("wait", "OTP 자동 입력을 준비하는 중", "페이지나 PC가 바쁘면 몇 초 걸릴 수 있습니다."); };
  const endEarly = () => { early?.(); early = null; };
  look();
  const looking = setInterval(look, 200);
  let conf;
  try { conf = await chrome.runtime.sendMessage({ type: "conf" }); } catch { /* 확장이 다시 로드된 경우 등 */ }
  clearInterval(looking);
  if (!conf?.site || conf.enabled === false) return endEarly();
  const fields = conf.fields || {};

  let asking = null; // 지금 묻고 있는 칸의 이름표
  const dismissed = new Set(); // 이번 페이지에서 "나중에"로 닫은 칸
  function ask(t, key) {
    asking = key;
    const t0 = t.one || t.split[0];
    // 칸 강조: 굵은 파란 테두리 + 흰 띠 + 깜빡이는 바깥 빛. 닫을 때 원래 스타일로 되돌린다
    const els = t.split || [t.one];
    const saved = els.map((e) => [e.style.getPropertyValue("outline"), e.style.getPropertyValue("outline-offset"), e.style.getPropertyValue("box-shadow")]);
    els.forEach((e) => { e.style.setProperty("outline", "4px solid #0088ff", "important"); e.style.setProperty("outline-offset", "3px", "important"); });
    let glow = true;
    const blink = setInterval(() => {
      glow = !glow;
      els.forEach((e) => e.style.setProperty("box-shadow", glow ? "0 0 0 3px #fff, 0 0 0 9px rgba(0,136,255,.45)" : "0 0 0 3px #fff", "important"));
    }, 600);
    const r = t0.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) t0.scrollIntoView({ block: "center" });
    const unmark = () => {
      clearInterval(blink);
      els.forEach((e, i) => { e.style.setProperty("outline", saved[i][0]); e.style.setProperty("outline-offset", saved[i][1]); e.style.setProperty("box-shadow", saved[i][2]); });
      asking = null;
    };
    const decide = (allow) => { unmark(); fields[key] = allow; chrome.runtime.sendMessage({ type: "decide", key, allow }).catch(() => {}); if (allow) tick(); };
    panel(`<b>파란 테두리</b>가 깜빡이는 칸에 OTP를 자동으로 채울까요?<span class="s">문자·이메일로 받은 인증번호 칸이면 "이 칸은 안 함"</span>${HTTP ? `<span class="w"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4L2.5 20h19zM12 10v4M12 17v.01"/></svg><span>암호화되지 않은(http) 사이트입니다. 입력한 내용을 같은 네트워크에서 엿볼 수 있으니 믿을 수 있는 사이트에서만 채우세요.</span></span>` : ""}`, [
      ["x", "나중에", () => { dismissed.add(key); unmark(); }],
      ["n", "이 칸은 안 함", () => decide(false)],
      ["y", "채우기", () => decide(true)],
    ]);
  }

  // 암호·Windows Hello 방식인데 브라우저를 새로 켜서 잠겨 있을 때. 이 페이지에서는 한 번만 묻는다
  let lockAsked = false;
  function askUnlock() {
    lockAsked = true;
    panel(`잠겨 있습니다. 풀면 브라우저를 닫을 때까지 자동으로 채웁니다.<span class="s">암호 또는 패스키(PIN)로 해제</span>`, [
      ["x", "나중에", () => {}],
      ["y", "잠금 해제", async () => {
        // 창이 뜰 때까지 도는 표시
        const close = notice("busy", "잠금 해제 창을 여는 중");
        await chrome.runtime.sendMessage({ type: "openUnlock" }).catch(() => {});
        setTimeout(close, 800);
      }],
    ]);
  }

  let last = null; // 마지막으로 채운 코드 — 사용자가 고친 값은 건드리지 않는다
  let busy = false;
  let failed = false; // 번호를 못 가져왔다고 이미 알렸는지(0.5초마다 다시 시도하므로 한 번만 알린다)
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
    const cur = valueOf(t);
    if (cur && cur !== last) return; // 사용자가 직접 넣은 값
    busy = true;
    let close = null;
    try {
      // conf 때 받은 번호가 아직 유효하면(바뀌기 1초 전까지) 그대로, 아니면 새로 받는다
      if (conf.locked && !lockAsked) askUnlock(); // conf에서 이미 잠김을 알면 왕복 없이 바로
      let code = conf.code && Date.now() < conf.until - 1000 ? conf.code : null;
      if (!code) {
        // 도우미의 첫 해독은 몇 초 걸린다. 0.3초 넘게 걸리면 도는 표시가 보인다(이미 채운 칸의 번호를 바꿀 때는 안 띄움)
        if (!cur && !conf.locked && !failed && !early) close = notice("wait", "OTP 번호를 가져오는 중", "브라우저를 켠 뒤 처음에는 10초쯤 걸릴 수 있습니다.");
        const r = await chrome.runtime.sendMessage({ type: "code" });
        if (r?.error === "locked" && !lockAsked) askUnlock();
        code = r?.code;
        if (!code && r?.error !== "locked" && !failed) {
          failed = true;
          notice("bad", "OTP 번호를 가져오지 못했습니다", "확장 설정에서 이 사이트의 OTP 번호가 나오는지 확인해 주세요.");
        }
      }
      if (!code || code === cur || valueOf(t) !== cur) return; // 기다리는 동안 사용자가 직접 넣었으면 덮어쓰지 않는다
      if (t.one) put(t.one, code);
      else t.split.forEach((e, i) => put(e, code[i] || ""));
      last = code;
      if (!cur) setTimeout(notice("done", "OTP 번호를 채웠습니다"), 1500); // 빈 칸을 처음 채웠을 때만. 30초마다 번호를 바꿀 때는 안 띄움
      (t.one || t.split[t.split.length - 1]).focus();
    } catch {
      // 확장이 다시 로드된 경우 등 — 무시
    } finally {
      close?.();
      busy = false;
    }
  }

  new MutationObserver(tick).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "class"] });
  setInterval(tick, 500); // 늦게 뜨는 칸 대비 + 30초마다 바뀌는 코드 갱신
  tick().finally(endEarly);
})();
