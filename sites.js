// 사이트 목록 도우미. bg.js·options.js·test.mjs가 같이 쓴다.

// "https://www.Example.com/login" → "www.example.com". 도메인이 아니면 "".
export function normHost(input) {
  let s = input.trim().toLowerCase();
  if (!s) return "";
  if (!/^[a-z]+:\/\//.test(s)) s = "https://" + s;
  try {
    const h = new URL(s).hostname;
    return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(h) ? h : "";
  } catch {
    return "";
  }
}

// 등록 도메인 자신과 하위 도메인만 인정한다(xexample.com 은 example.com 이 아님).
export const hostMatches = (h, host) => h === host || h.endsWith("." + host);

// 권한·콘텐츠 스크립트용 패턴. "*.example.com" 은 example.com 자신도 포함한다.
// http는 암호화가 없지만 등록한 사이트면 채운다(사내 서버 등). 대신 content.js가 http에서는 칸마다 따로 묻고 경고한다.
export const patternsFor = (host) => [`https://*.${host}/*`, `http://*.${host}/*`];
