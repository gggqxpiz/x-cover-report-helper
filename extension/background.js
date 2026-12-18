// 通報ボタンのクリックを受け取り、投稿情報を保存して通報フォームを新しいタブで開く
const REPORT_URL = "https://cover-corp.com/report";
const URL_RE = /^https:\/\/x\.com\/[A-Za-z0-9_]{1,15}\/status\/\d+$/;

function openForm(pending) {
  return chrome.storage.local
    .set({ pending: { ...pending, ts: Date.now() } })
    .then(() => chrome.tabs.create({ url: REPORT_URL, active: true }));
}

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (!msg) return;
  // X のページ上の content script からのみ受け付ける
  const from = sender && sender.url ? sender.url : "";
  if (!/^https:\/\/(x|twitter)\.com\//.test(from)) return;

  if (msg.type === "report") {
    if (!URL_RE.test(msg.url || "")) return;
    openForm({
      url: msg.url,
      user: String(msg.user || ""),
      text: String(msg.text || "").slice(0, 300),
    });
    return;
  }

  if (msg.type === "reportBundle") {
    // 投稿リストはメッセージで受け取る（まとめの消去はX側のページが行う）
    const items = Array.isArray(msg.items) ? msg.items : [];
    const list = items.filter((b) => b && URL_RE.test(b.url)).slice(0, 10);
    if (!list.length) return;
    const users = [...new Set(list.map((b) => String(b.user || "")))];
    openForm({
      url: list[0].url,
      user: users.join(", @"),
      text: "",
      urls: list.map((b) => b.url),
    });
  }
});

// ツールバーアイコン → 設定ページ
chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
