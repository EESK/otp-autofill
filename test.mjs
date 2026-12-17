// node test.mjs — RFC 6238 부록 B 벡터로 TOTP 계산 확인
import assert from "node:assert";
import { totp, parseSecret } from "./totp.js";
const S = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"; // "12345678901234567890"
assert.equal(await totp(S, { now: 59_000, digits: 8 }), "94287082");
assert.equal(await totp(S, { now: 1111111109_000, digits: 8 }), "07081804");
assert.equal(await totp(S, { now: 59_000 }), "287082");
assert.deepEqual(parseSecret("otpauth://totp/Example%3A%3Aexample.com:a@b?secret=ABC"), { secret: "ABC", digits: 6, period: 30, algorithm: "SHA-1", label: "Example::example.com:a@b" });
assert.deepEqual(parseSecret(" abcd efgh "), { secret: "abcdefgh" });
console.log("ok");
import { normHost, hostMatches, patternFor } from "./sites.js";
assert.equal(normHost(" https://WWW.Example.com/login?x=1 "), "www.example.com");
assert.equal(normHost("example.com"), "example.com");
assert.equal(normHost("localhost"), "");
assert.equal(normHost("not a host"), "");
assert.ok(hostMatches("example.com", "example.com"));
assert.ok(hostMatches("www.example.com", "example.com"));
assert.ok(!hostMatches("xexample.com", "example.com"));
assert.equal(patternFor("example.com"), "https://*.example.com/*");
console.log("sites ok");
