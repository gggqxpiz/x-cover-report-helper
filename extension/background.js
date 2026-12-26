// 通報ボタンのクリックを受け取り、投稿情報を保存して通報フォームを新しいタブで開く
importScripts("history.js");

const REPORT_URL = "https://cover-corp.com/report";
const ARCHIVE_URL = "https://megalodon.jp/?url=";
const URL_RE = /^https:\/\/x\.com\/[A-Za-z0-9_]{1,15}\/status\/\d+$/;
const UID_RE = /^\d{1,25}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/;

function openForm(pending) {
  return chrome.storage.local
    .set({ pending: { ...pending, ts: Date.now() } })
    .then(() => chrome.tabs.create({ url: REPORT_URL, active: true }));
}

// 受け取った投稿情報を、型と長さを整えて取り出す
function clean(b) {
  return {
    url: b.url,
    user: String(b.user || "").slice(0, 15),
    name: String(b.name || "").slice(0, 50),
    uid: UID_RE.test(b.uid || "") ? b.uid : "",
    postedAt: DATE_RE.test(b.postedAt || "") ? b.postedAt : "",
  };
}

// 通報フォームを開いた投稿を、端末内(chrome.storage.local)に記録する
async function addHistory(items) {
  const { history, settings } = await chrome.storage.local.get(["history", "settings"]);
  const days = historyDays(settings);
  const at = Date.now();
  const list = days === 0 ? [] : [...(Array.isArray(history) ? history : []), ...items.map((i) => ({ at, ...i }))];
  await chrome.storage.local.set({ history: pruneHistory(list, days, at) });
}

async function pruneStored() {
  const { history, settings } = await chrome.storage.local.get(["history", "settings"]);
  if (Array.isArray(history)) await chrome.storage.local.set({ history: pruneHistory(history, historyDays(settings)) });
}

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (!msg) return;
  // X のページ上の content script からのみ受け付ける
  const from = sender && sender.url ? sender.url : "";
  if (!/^https:\/\/(x|twitter)\.com\//.test(from)) return;

  if (msg.type === "report") {
    if (!URL_RE.test(msg.url || "")) return;
    const item = clean(msg);
    addHistory([item]).catch(() => {});
    openForm({
      url: item.url,
      user: item.user,
      uid: item.uid,
      text: String(msg.text || "").slice(0, 300),
    });
    return;
  }

  // ウェブ魚拓のページを開く（渡すのは投稿URLだけ。取得ボタンは本人が押す）
  if (msg.type === "archive") {
    if (!URL_RE.test(msg.url || "")) return;
    chrome.tabs.create({ url: ARCHIVE_URL + encodeURIComponent(msg.url), active: true });
    return;
  }

  if (msg.type === "reportBundle") {
    // 投稿リストはメッセージで受け取る（まとめの消去はX側のページが行う）
    const items = Array.isArray(msg.items) ? msg.items : [];
    const list = items.filter((b) => b && URL_RE.test(b.url)).slice(0, 10).map(clean);
    if (!list.length) return;
    addHistory(list).catch(() => {});
    const users = [...new Set(list.map((b) => b.user))];
    const uids = [...new Set(list.map((b) => b.uid).filter(Boolean))];
    openForm({
      url: list[0].url,
      user: users.join(", @"),
      uid: uids.join(", "),
      text: "",
      urls: list.map((b) => b.url),
    });
  }
});

// 保存期間を過ぎた記録は、ブラウザの起動時・更新時にも消す
chrome.runtime.onStartup.addListener(() => pruneStored().catch(() => {}));
chrome.runtime.onInstalled.addListener(() => pruneStored().catch(() => {}));

// ツールバーアイコン → 設定ページ
chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
