# OTP 자동 입력 (Chrome 확장)

등록한 사이트에서 **OTP 입력칸이 뜨면 6자리를 바로 채워 주는** Chrome(크로미엄 계열) 확장입니다.
휴대폰 인증 앱을 꺼내 번호를 옮겨 적는 일을 없앱니다. **제출(인증) 버튼은 누르지 않습니다** — 칸만 채웁니다.

- 라이브러리·빌드 도구 없음. 순수 JavaScript(Manifest V3) + Web Crypto
- 비밀키 보호 방식을 사용자가 고름: **패스키 · 암호 · Windows DPAPI 도우미 · 잠금 없음**
- 처음 보는 입력칸은 **"여기 채울까요?"** 묻고 칸별로 기억(문자·이메일 인증번호 칸 오입력 방지)

## 동작 화면 흐름

```mermaid
flowchart LR
  A[등록한 사이트 열림] --> B{OTP 칸 감지}
  B -- 처음 보는 칸 --> C["오른쪽 아래: 채울까요?<br/>칸은 파란 테두리로 깜빡임"]
  C -- 채우기 --> D[이 칸 기억]
  B -- 기억한 칸 --> E{잠겨 있나?}
  D --> E
  E -- 아니오 --> F[6자리 채움]
  E -- 예 --> G[잠금 해제 창<br/>PIN 또는 암호 1번] --> F
```

## 비밀키 보호 방식

비밀키(OTP 앱에 QR로 넣는 값)는 이것만 있으면 누구나 같은 번호를 만들 수 있어서, 디스크에는 **잠근 값만** 둡니다. 어떻게 잠글지는 설정에서 고릅니다.

| 방식 | 잠그는 방법 | 설치 | 브라우저 켤 때 |
|:--|:--|:--|:--|
| **패스키** | WebAuthn **PRF**로 받은 32바이트 → AES-GCM | 없음 | PIN 1번 |
| **암호** | PBKDF2-SHA256 60만 회 → AES-GCM | 없음 | 암호 1번 |
| **Windows 보안 도우미** | Windows **DPAPI**(네이티브 메시징 호스트) | `host\setup.ps1` 1번 | 없음 |
| 잠금 없음 | 평문 | 없음 | 없음 |

- 풀린 키는 `chrome.storage.session`(메모리)에만 두고, 브라우저를 닫으면 사라집니다.
- 방식을 바꾸면 **지금 방식으로 풀고 → 새 방식으로 잠그고 → 한 번에 저장**합니다. 중간에 실패해도 원래 값이 남습니다.
- 맞는 열쇠인지는 함께 잠가 둔 확인값(`"ok"`)을 열어 보고 판단합니다(틀린 암호 즉시 거절).

### 패스키는 왜 Google 비밀번호 관리자에 저장되나
확장 페이지(`chrome-extension://<ID>`)에서 패스키를 만들면 Chrome은 Google 비밀번호 관리자만 저장 위치로 보여 주고, Windows 보안 창으로 넘겨도 **"이 기기(Windows Hello)"가 선택지에 없습니다**(Chrome 156 · Windows 11에서 확인, PRF 유무와 무관). 확장 주소가 웹 도메인이 아니라서로 추정합니다. 시험 페이지: [`dev/passkey-test.html`](dev/passkey-test.html) · 그림 설명: [`docs/보호-방식과-패스키-쉽게.html`](docs/보호-방식과-패스키-쉽게.html)

## 보안 설계에서 신경 쓴 점
- **사이트 페이지에는 6자리만**: 비밀키·열쇠는 확장 안(Service Worker)에서만 돌고, 사이트에 주입되는 스크립트는 계산된 번호만 받습니다.
- **암호·PIN은 확장 창에서만 입력**: 사이트 페이지 안에 입력칸을 띄우면 그 사이트 스크립트가 엿볼 수 있으므로, 잠금 해제는 별도 확장 창(`unlock.html`)에서 받습니다.
- **묻는 창은 닫힌 Shadow DOM + `isTrusted` 클릭만 인정**: 페이지 스크립트가 "채우기"를 대신 누를 수 없습니다.
- **최소 권한**: 모든 사이트 권한을 미리 받지 않고(`optional_host_permissions`), 사용자가 등록한 도메인만 그때 요청해 그 도메인에만 스크립트를 등록합니다(`chrome.scripting.registerContentScripts`). 지운 도메인은 권한을 돌려줍니다.
- **도메인 비교**: `example.com`은 `www.example.com`을 포함하지만 `xexample.com`은 제외.
- **붙여 넣기 실수 방지**: `otpauth://` 줄의 발급자 이름이 그 줄의 사이트 이름과 다르면 저장을 막습니다.
- **막지 못하는 것**: 같은 Windows 계정에서 돌아가는 악성코드(브라우저 비밀번호 저장소와 같은 수준).

## 설치
1. 이 저장소를 받습니다.
2. `chrome://extensions` → 개발자 모드 → **압축해제된 확장 프로그램 로드** → 이 폴더.
3. 확장 아이콘 → 설정 탭에서 **보호 방식**을 고릅니다(설치 없이 쓰려면 패스키나 암호).
   - 도우미(DPAPI)를 고를 때만: PowerShell에서
     ```powershell
     powershell -ExecutionPolicy Bypass -File host\setup.ps1
     ```
     `host.exe`를 빌드(Windows 기본 .NET 컴파일러)하고, 브라우저 설정 파일에서 이 폴더로 불러온 확장 ID를 찾아 Chrome·Chromium 레지스트리(현재 사용자)에 등록합니다. 관리자 권한 불필요. 지우기: `-Remove`.
4. **+ 사이트 추가** → 이름·도메인·비밀키(base32 또는 `otpauth://...` 한 줄) → 저장 → 도메인 권한 허용.
5. 상태 칸의 `현재 ######`가 인증 앱 번호와 같으면 끝.

## 구조

```mermaid
flowchart LR
  subgraph 사이트 탭
    C[content.js<br/>칸 감지·묻기·채우기]
  end
  subgraph 확장
    B[bg.js · Service Worker<br/>crypt·TOTP·session 캐시]
    O[options.html<br/>사이트·보호 방식]
    U[unlock.html<br/>잠금 해제 창]
    L[lock.js<br/>PBKDF2 · WebAuthn PRF]
  end
  H[host.exe<br/>DPAPI]
  C -- conf / code / decide --> B
  O --> L --> B
  U --> L
  B -- 네이티브 메시징 --> H
```

| 파일 | 역할 |
|:--|:--|
| `bg.js` | 보호 방식별 잠금·해제(`crypt`), 해독 캐시, 번호 계산, 도메인별 스크립트 등록 |
| `content.js` | OTP 칸 후보 찾기(분할 6칸 / `autocomplete=one-time-code` / 이름 단서), 묻는 창, 채우기 |
| `totp.js` | TOTP(RFC 6238), `otpauth://` 해석 |
| `sites.js` | 도메인 정리·비교 |
| `lock.js` | 페이지 쪽 열쇠 만들기(Service Worker는 WebAuthn을 못 씀) |
| `options.*`, `unlock.*` | 설정 화면, 잠금 해제 창 |
| `host/` | DPAPI 네이티브 호스트(C#) · `setup.ps1`(빌드+ID 찾기+등록) |
| `dev/passkey-test.html` | 패스키 저장 위치·PRF 지원 시험(개발용) |

## 시험

```bash
node test.mjs   # RFC 6238 시험 벡터 + 도메인 비교 → ok / sites ok
```

설정의 **지금 잠그기**는 메모리의 키를 지워 "브라우저를 새로 켠 상태"를 만듭니다 — 브라우저를 껐다 켜지 않고 잠금 해제 흐름을 시험할 수 있습니다.

## 만들며 겪은 문제
- **SMS 인증번호 칸에 OTP가 들어감** → 넓은 단서(`인증`, `verif`)는 휴대폰·이메일 단서가 없을 때만 쓰고, 처음 보는 칸은 반드시 사용자에게 묻도록 바꿈.
- **무거운 페이지에서 느림** → 페이지↔확장 메시지가 페이지가 바쁠 때 밀림. 첫 메시지에 번호를 실어 왕복을 1번으로 줄이고, 사이트가 열릴 때 해독을 미리 시작.
- **도우미 첫 해독이 수 초** → 새 프로세스를 띄울 때 보안 프로그램 검사 시간. 브라우저 시작 때 미리 해독하고, 설치 없는 패스키·암호 방식을 함께 제공.
- **Windows Hello를 쓰고 싶었지만** → 확장 주소에서는 Windows가 저장 위치로 내주지 않음을 시험 페이지로 확인하고, 패스키(Google 비밀번호 관리자)로 정리.

## 라이선스
MIT
