// QR 스캔: 아이콘 메뉴에서 누르면 지금 탭에 들어간다. 화면을 어둡게 하고, 드래그한 네모를 bg.js가 캡처해서 읽는다.
// 읽은 비밀키는 페이지로 돌아오지 않는다 — 여기서는 됐는지 안 됐는지만 안다.
(() => {
  const ID = "otp-autofill-scan";
  document.getElementById(ID)?.remove();
  const host = document.createElement("div");
  host.id = ID;
  const root = host.attachShadow({ mode: "closed" });
  root.innerHTML = `<style>
    .g{position:fixed;inset:0;z-index:2147483647;background:#0008;cursor:crosshair;user-select:none;touch-action:none}
    .g.on{background:none}
    .t{position:fixed;left:50%;top:24px;transform:translateX(-50%);z-index:2147483647;background:#fff;color:#111;border:2px solid #2563eb;border-radius:14px;padding:16px;
       box-shadow:0 8px 28px #0004;font:15px/1.5 "Malgun Gothic","Apple SD Gothic Neo",system-ui,sans-serif;pointer-events:none;white-space:pre-line;text-align:center}
    .b{position:fixed;box-sizing:border-box;border:2px solid #2563eb;box-shadow:0 0 0 100vmax #0008;display:none}
    [hidden]{display:none}</style>
    <div class="g"><div class="b"></div></div><div class="t">QR 코드를 네모 안에 들어오게 드래그하세요\n취소: Esc</div>`;
  const g = root.querySelector(".g"), box = root.querySelector(".b"), tip = root.querySelector(".t");
  let from = null;
  const rect = (e) => ({ x: Math.min(from.x, e.clientX), y: Math.min(from.y, e.clientY), w: Math.abs(from.x - e.clientX), h: Math.abs(from.y - e.clientY) });
  const close = () => { host.remove(); removeEventListener("keydown", onKey, true); };
  const onKey = (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
  addEventListener("keydown", onKey, true);
  g.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isTrusted) return;
    e.preventDefault();
    from = { x: e.clientX, y: e.clientY };
    g.setPointerCapture(e.pointerId);
  };
  g.onpointermove = (e) => {
    if (!from) return;
    const r = rect(e);
    g.classList.add("on");
    box.style.cssText = `display:block;left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`;
  };
  g.onpointerup = async (e) => {
    if (!from) return;
    const r = rect(e);
    from = null;
    // 캡처에 어두운 막이 찍히지 않게 숨기고, 화면이 다시 그려질 때까지 기다린다
    g.hidden = tip.hidden = true;
    await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(ok, 100))));
    const whole = r.w < 10 || r.h < 10; // 드래그 없이 누르기만 하면 보이는 화면 전체에서 찾는다
    const area = whole ? { x: 0, y: 0, w: 1, h: 1 } : { x: r.x / innerWidth, y: r.y / innerHeight, w: r.w / innerWidth, h: r.h / innerHeight };
    let res;
    try { res = await chrome.runtime.sendMessage({ type: "scan", area }); } catch { res = { error: "확장과 연결이 끊겼어요. 페이지를 새로고침하고 다시 해 주세요." }; }
    if (!res?.error) return close();
    tip.textContent = res.error;
    tip.hidden = false;
    setTimeout(close, 5000);
  };
  document.documentElement.append(host);
})();
