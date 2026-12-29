// 비밀키 관리. 디스크(storage.local)에는 잠근 값(enc)만 두고, 잠그는 방식(lock.mode)은 사용자가 고른다.
//   dpapi    — 네이티브 호스트(host/host.exe)가 Windows DPAPI로. 묻지 않음(기본값, 설치 필요)
//   password — 암호로 만든 열쇠(AES-GCM). 브라우저 켤 때 1번 해제
//   hello    — Windows Hello 패스키(PRF)로 받은 열쇠(AES-GCM). 브라우저 켤 때 지문·PIN 1번
//   none     — 잠그지 않음(평문)
// 해제한 키와 열쇠는 storage.session(메모리, 브라우저 닫으면 사라짐)에만 둔다. 페이지(content.js)에는 6자리만 넘긴다.
import { totp, parseBackupText } from "./totp.js";
import { readQr } from "./qr.js";
import { hostMatches, patternsFor } from "./sites.js";

const HOST = "com.eesk.otp_autofill";
const MODES = ["dpapi", "password", "hello", "none"];
const NEEDS_KEY = ["password", "hello"];

async function native(op, items) {
  const r = await chrome.runtime.sendNativeMessage(HOST, { op, items });
  if (!r || r.error) throw new Error(r?.error || "호스트가 응답하지 않습니다.");
  return r.items;
}

const getLock = async () => (await chrome.storage.local.get("lock")).lock || { mode: "dpapi" };
const getKey = async () => (await chrome.storage.session.get("key")).key || null;

const b64 = (u8) => btoa(String.fromCharCode(...u8));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

// op: protect(잠금) / unprotect(해제). raw: 32바이트 열쇠(password·hello)
async function crypt(op, items, lock, raw) {
  if (!items.length || lock.mode === "none") return items;
  if (lock.mode === "dpapi") return native(op, items);
  if (!raw) throw new Error("locked");
  const key = await crypto.subtle.importKey("raw", new Uint8Array(raw), "AES-GCM", false, ["encrypt", "decrypt"]);
  return Promise.all(items.map(async (s) => {
    if (op === "protect") {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(s)));
      return b64(new Uint8Array([...iv, ...ct]));
    }
    const u = unb64(s);
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: u.slice(0, 12) }, key, u.slice(12)));
  }));
}

let pending = null;
async function secrets() {
  const { plain } = await chrome.storage.session.get("plain");
  if (plain) return plain;
  pending ??= (async () => {
    const { sites = [] } = await chrome.storage.local.get("sites");
    const list = sites.filter((s) => s.enc);
    const dec = await crypt("unprotect", list.map((s) => s.enc), await getLock(), await getKey());
    const map = {};
    list.forEach((s, i) => { const { enc, ...rest } = s; map[s.host] = { ...rest, secret: dec[i] }; });
    await chrome.storage.session.set({ plain: map });
    return map;
  })().finally(() => { pending = null; });
  return pending;
}

async function isLocked() {
  return NEEDS_KEY.includes((await getLock()).mode) && !(await getKey());
}

// 잠금 해제 창. 이미 떠 있으면 앞으로 가져온다
async function openUnlock() {
  const url = chrome.runtime.getURL("unlock.html");
  const [ctx] = await chrome.runtime.getContexts({ contextTypes: ["TAB"], documentUrls: [url] });
  if (ctx) return chrome.windows.update(ctx.windowId, { focused: true });
  // 지금 브라우저 창의 가운데 조금 위
  const W = 480, H = 520;
  const b = await chrome.windows.getLastFocused().catch(() => null);
  const pos = b?.width ? { left: Math.round(b.left + (b.width - W) / 2), top: Math.round(b.top + Math.max(0, (b.height - H) / 3)) } : {};
  await chrome.windows.create({ url, type: "popup", width: W, height: H, focused: true, ...pos });
}

// 권한이 있는 도메인에만 content.js를 등록한다. 목록이 바뀔 때마다 다시 맞춘다.
async function syncScripts() {
  const { sites = [] } = await chrome.storage.local.get("sites");
  const matches = [];
  for (const p of sites.flatMap((s) => patternsFor(s.host))) {
    if (await chrome.permissions.contains({ origins: [p] })) matches.push(p);
  }
  await chrome.scripting.unregisterContentScripts({ ids: ["otp"] }).catch(() => {});
  if (matches.length) {
    await chrome.scripting.registerContentScripts([{ id: "otp", js: ["content.js"], matches, runAt: "document_end", allFrames: true }]);
  }
}

// 브라우저 시작 때 미리 해독해 둔다(DPAPI 호출 1회 2~3초 — 보안 프로그램 검사 시간). 잠긴 방식이면 조용히 실패.
chrome.runtime.onStartup.addListener(() => { syncScripts().catch(() => {}); secrets().catch(() => {}); });
chrome.runtime.onInstalled.addListener(() => { syncScripts().catch(() => {}); secrets().catch(() => {}); });
// 아이콘 메뉴는 popup.html. 팝업에서 권한을 물으면 팝업이 닫혀 저장이 끊기므로 설정은 탭으로 연다.
chrome.permissions.onAdded.addListener(() => syncScripts().catch(() => {}));
chrome.permissions.onRemoved.addListener(() => syncScripts().catch(() => {}));

async function codeFor(host) {
  const map = await secrets();
  const site = Object.values(map).find((s) => hostMatches(host, s.host));
  return site ? totp(site.secret, site) : null;
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  (async () => {
    const pageHost = () => new URL(sender.url || sender.tab?.url || "").hostname;
    if (msg.type === "conf") {
      // 페이지에는 켜짐 여부와 기억한 칸 결정만 준다(비밀키 없음)
      const { sites = [] } = await chrome.storage.local.get("sites");
      const site = sites.find((s) => hostMatches(pageHost(), s.host));
      if (!site) return { site: false };
      const enabled = site.enabled !== false;
      // 해독해 둔 키가 있으면 번호도 같이 준다 — 페이지가 바쁠 때 메시지 왕복이 밀리므로 1번으로 끝내기 위해.
      // 없으면 미리 해독을 시작만 해 둔다(첫 해독 1~4초 — OTP 칸이 뜨기 전에 끝나게).
      let code = null, until = 0, locked = false;
      if (enabled && (locked = await isLocked())) { /* 잠김 — 페이지가 바로 "잠금 해제"를 묻는다 */ }
      else if (enabled) {
        const { plain } = await chrome.storage.session.get("plain");
        const s = plain && Object.values(plain).find((x) => hostMatches(pageHost(), x.host));
        if (s) {
          const period = (s.period || 30) * 1000;
          code = await totp(s.secret, s).catch(() => null);
          until = (Math.floor(Date.now() / period) + 1) * period;
        } else secrets().catch(() => {});
      }
      return { site: true, enabled, fields: site.fields || {}, code, until, locked };
    }
    if (msg.type === "decide") {
      // 페이지에서 "채우기/이 칸은 안 함"을 누른 결과를 그 사이트에 기억한다
      const { sites = [] } = await chrome.storage.local.get("sites");
      const site = sites.find((s) => hostMatches(pageHost(), s.host));
      if (!site || typeof msg.key !== "string" || msg.key.length > 500) return { error: "denied" };
      site.fields = { ...site.fields, [msg.key]: !!msg.allow };
      await chrome.storage.local.set({ sites });
      return { ok: true };
    }
    if (msg.type === "code") {
      if (await isLocked()) return { error: "locked" };
      return { code: await codeFor(pageHost()) };
    }
    if (msg.type === "scan") {
      // scan.js가 드래그한 네모를 캡처해서 읽는다. 비밀키는 페이지에 돌려주지 않고 메모리(session)로 설정 화면에 넘긴다
      if (!sender.tab?.active) return { error: "스캔하던 탭이 아닙니다. 다시 해 주세요." };
      const url = await chrome.tabs.captureVisibleTab(sender.tab.windowId, { format: "png" });
      const text = readQr(await createImageBitmap(await (await fetch(url)).blob()), msg.area);
      if (!text) return { error: "QR 코드를 찾지 못했습니다.\n화면을 확대하고 QR 전체가 들어오게 다시 드래그해 주세요." };
      if (!parseBackupText(text).items.length) return { error: text.startsWith("otpauth-migration:") ? "Google OTP 앱의 '계정 내보내기' QR은 지원하지 않습니다." : "OTP 등록용 QR 코드가 아닙니다." };
      await chrome.storage.session.set({ scanned: { text, page: pageHost() } });
      await chrome.runtime.openOptionsPage();
      return { ok: true };
    }
    if (msg.type === "openUnlock") {
      // 페이지의 "잠금 해제" 버튼. 등록한 사이트에서만
      const { sites = [] } = await chrome.storage.local.get("sites");
      if (!sites.some((s) => hostMatches(pageHost(), s.host))) return { error: "denied" };
      await openUnlock();
      return { ok: true };
    }
    if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL(""))) return { error: "denied" };
    if (msg.type === "state") {
      const { check, ...lock } = await getLock();
      const chosen = !!(await chrome.storage.local.get("lock")).lock; // 처음 설치면 false — 설정에서 먼저 고르게 한다
      return { lock, locked: await isLocked(), chosen };
    }
    if (msg.type === "unlock") {
      // 페이지가 만든 열쇠가 맞는지 check(잠근 "ok")를 열어 본다
      const lock = await getLock();
      const [ok] = await crypt("unprotect", [lock.check || ""], lock, msg.key).catch(() => []);
      if (ok !== "ok") return { error: lock.mode === "password" ? "암호가 맞지 않습니다." : "패스키가 맞지 않습니다. 패스키를 지웠다면 비밀키를 다시 넣어야 합니다." };
      await chrome.storage.session.set({ key: msg.key });
      await secrets();
      return { ok: true };
    }
    if (msg.type === "reset") {
      // 암호를 잊었을 때: 풀 수 없는 비밀키와 보호 방식만 지운다. 사이트 이름·도메인·기억한 칸은 남긴다
      const { sites = [] } = await chrome.storage.local.get("sites");
      await chrome.storage.local.set({ sites: sites.map(({ enc, ...rest }) => rest) });
      await chrome.storage.local.remove("lock");
      await chrome.storage.session.remove(["plain", "key"]);
      return { ok: true };
    }
    if (msg.type === "export") {
      // 백업: 백업 암호로 만든 열쇠(msg.key)로 전체를 잠가서 준다. 암호·패스키 방식이면 풀려 있어도 본인 확인(msg.auth)을 다시 받는다
      const lock = await getLock();
      if (NEEDS_KEY.includes(lock.mode)) {
        const [ok] = await crypt("unprotect", [lock.check || ""], lock, msg.auth).catch(() => []);
        if (ok !== "ok") return { error: lock.mode === "password" ? "지금 쓰는 암호가 맞지 않습니다." : "패스키가 맞지 않습니다." };
      }
      const list = Object.values(await secrets()).map(({ name, host, enabled, secret, digits, period, algorithm }) => ({ name, host, enabled, secret, digits, period, algorithm }));
      if (!list.length) return { error: "저장된 비밀키가 없습니다." };
      const [data] = await crypt("protect", [JSON.stringify(list)], { mode: "password" }, msg.key);
      return { data, count: list.length };
    }
    if (msg.type === "openBackup") {
      const [json] = await crypt("unprotect", [msg.data], { mode: "password" }, msg.key).catch(() => []);
      return json ? { items: JSON.parse(json) } : { error: "백업 암호가 맞지 않거나 파일이 손상됐습니다." };
    }
    if (msg.type === "setMode") {
      // 지금 방식으로 풀어서 새 방식으로 다시 잠근다. 한 번에 저장해서 중간에 실패해도 원래 값이 남는다
      if (!MODES.includes(msg.mode)) return { error: "denied" };
      const raw = NEEDS_KEY.includes(msg.mode) ? msg.key : null;
      if (NEEDS_KEY.includes(msg.mode) && !(Array.isArray(raw) && raw.length === 32)) return { error: "열쇠를 만들지 못했습니다. 다시 시도해 주세요." };
      if (msg.mode === "dpapi") await native("protect", ["ok"]); // 도우미가 설치돼 있는지 먼저 확인
      const map = await secrets();
      const { sites = [] } = await chrome.storage.local.get("sites");
      const lock = { mode: msg.mode, ...(raw ? msg.meta : {}) };
      if (raw) [lock.check] = await crypt("protect", ["ok"], lock, raw);
      const list = sites.filter((s) => s.enc);
      const enc = await crypt("protect", list.map((s) => map[s.host].secret), lock, raw);
      list.forEach((s, i) => { s.enc = enc[i]; });
      await chrome.storage.local.set({ sites, lock });
      if (raw) await chrome.storage.session.set({ key: raw });
      else await chrome.storage.session.remove("key");
      return { ok: true };
    }
    if (msg.type === "setEnabled") {
      // 설정 화면의 스위치. 누르는 즉시 그 사이트의 자동 입력만 켜고 끈다(고치던 다른 칸은 저장하지 않는다)
      const { sites = [] } = await chrome.storage.local.get("sites");
      const site = sites.find((s) => s.host === msg.host);
      if (!site) return { error: "저장된 사이트를 찾지 못했습니다." };
      site.enabled = !!msg.enabled;
      await chrome.storage.local.set({ sites });
      // 해독해 둔 목록에도 같은 값이 있다(백업 파일에 쓰임)
      const map = await secrets().catch(() => null);
      if (map?.[msg.host]) {
        map[msg.host].enabled = site.enabled;
        await chrome.storage.session.set({ plain: map });
      }
      return { ok: true };
    }
    if (msg.type === "codes") {
      const map = await secrets();
      const out = {};
      for (const [host, s] of Object.entries(map)) out[host] = await totp(s.secret, s).catch((e) => "오류: " + e.message);
      return { codes: out };
    }
    if (msg.type === "save") {
      // msg.sites: 설정 화면의 전체 목록 [{name, host, enabled, resetFields?, secret?, digits?, period?, algorithm?, from?}]
      //   secret 있음 = 새로 붙여 넣은 키 → 암호화. 없음 = from(원래 도메인)의 저장된 키를 그대로 쓴다.
      //   기억한 칸 결정(fields)은 이어받고, resetFields면 비운다.
      const { sites: old = [] } = await chrome.storage.local.get("sites");
      const fresh = msg.sites.filter((e) => e.secret);
      const enc = await crypt("protect", fresh.map((e) => e.secret), await getLock(), await getKey());
      const sites = msg.sites.map((e) => {
        const { secret, from, resetFields, ...rest } = e;
        const { selector, ...prev } = old.find((s) => s.host === from) || {}; // selector: 1.3.0 잔재
        const row = { ...prev, ...rest, fields: resetFields ? {} : prev.fields || {} };
        if (secret) {
          for (const k of ["digits", "period", "algorithm"]) if (!(k in rest)) delete row[k]; // 새 키에 없는 옛 설정은 버린다
          row.enc = enc[fresh.indexOf(e)];
        }
        return row;
      });
      await chrome.storage.local.set({ sites });
      // 지운 도메인의 권한은 돌려준다
      const gone = old.filter((s) => !sites.some((n) => n.host === s.host)).flatMap((s) => patternsFor(s.host));
      if (gone.length) await chrome.permissions.remove({ origins: gone }).catch(() => {});
      await chrome.storage.session.remove("plain");
      await syncScripts();
      await secrets();
      return { ok: true };
    }
  })().then(reply, (e) => reply({ error: e.message }));
  return true; // 비동기 응답
});
