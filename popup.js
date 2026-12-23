// 아이콘 메뉴. 아이콘을 누르면 그 탭에만 잠깐 권한이 생겨서(activeTab) 따로 묻지 않고 스캔할 수 있다.
const $ = (id) => document.getElementById(id);
$("opt").onclick = async () => { await chrome.runtime.openOptionsPage(); window.close(); };
$("scan").onclick = async () => {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["scan.js"] });
    window.close();
  } catch {
    $("msg").textContent = "이 페이지에서는 스캔할 수 없습니다. QR을 이미지로 저장한 뒤 설정 → 백업 → 가져오기로 넣어 주세요.";
  }
};
