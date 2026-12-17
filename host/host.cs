// 네이티브 메시징 호스트: 확장이 보낸 문자열을 Windows DPAPI(현재 사용자)로 암호화/복호화한다.
// 메시지 1개 받고 응답 1개 보낸 뒤 끝난다(chrome.runtime.sendNativeMessage).
// 형식: 4바이트 길이(LE) + UTF-8 JSON.  {"op":"protect"|"unprotect","items":[...]} → {"items":[...]} 또는 {"error":"..."}
// 빌드: build.ps1 (Windows 기본 .NET Framework csc.exe)
using System;
using System.Collections.Generic;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;

class Host {
  static readonly byte[] Entropy = Encoding.UTF8.GetBytes("otp-autofill");

  static void Main() {
    Stream stdin = Console.OpenStandardInput(), stdout = Console.OpenStandardOutput();
    var json = new JavaScriptSerializer();
    object reply;
    try {
      var lb = ReadExact(stdin, 4);
      if (lb == null) return;
      var body = ReadExact(stdin, BitConverter.ToInt32(lb, 0));
      var msg = json.Deserialize<Dictionary<string, object>>(Encoding.UTF8.GetString(body));
      var op = (string)msg["op"];
      var outItems = new List<string>();
      foreach (var it in (System.Collections.ArrayList)msg["items"]) {
        var s = (string)it;
        if (op == "protect")
          outItems.Add(Convert.ToBase64String(ProtectedData.Protect(Encoding.UTF8.GetBytes(s), Entropy, DataProtectionScope.CurrentUser)));
        else if (op == "unprotect")
          outItems.Add(Encoding.UTF8.GetString(ProtectedData.Unprotect(Convert.FromBase64String(s), Entropy, DataProtectionScope.CurrentUser)));
        else throw new Exception("unknown op");
      }
      reply = new Dictionary<string, object> { { "items", outItems } };
    } catch (Exception e) {
      reply = new Dictionary<string, object> { { "error", e.Message } };
    }
    var outBytes = Encoding.UTF8.GetBytes(json.Serialize(reply));
    stdout.Write(BitConverter.GetBytes(outBytes.Length), 0, 4);
    stdout.Write(outBytes, 0, outBytes.Length);
    stdout.Flush();
  }

  static byte[] ReadExact(Stream s, int n) {
    var buf = new byte[n];
    int r = 0;
    while (r < n) { int k = s.Read(buf, r, n - r); if (k <= 0) return r == 0 ? null : buf; r += k; }
    return buf;
  }
}
