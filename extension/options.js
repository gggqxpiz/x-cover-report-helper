const DEFAULT_TEMPLATE =
  "X上の投稿について通報します。\n" +
  "投稿者: @{user}\n" +
  "UID: {uid}\n" +
  "投稿URL: {url}\n\n" +
  "【問題と考える点】\n";

const DEFAULT_BUNDLE_TEMPLATE =
  "X上の以下の複数の投稿について、まとめて通報します。\n" +
  "投稿者: @{user}\n" +
  "UID: {uid}\n" +
  "{urls}\n\n" +
  "【問題と考える点】\n";

const ids = ["lastName", "firstName", "email", "tel", "type", "target", "template", "bundleTemplate", "historyDays"];
const longText = ["template", "bundleTemplate"];
const $ = (id) => document.getElementById(id);

(async () => {
  const { settings } = await chrome.storage.local.get("settings");
  const s = Object.assign(
    {
      type: "誹謗中傷(脅迫含む)",
      target: "所属タレント",
      template: DEFAULT_TEMPLATE,
      bundleTemplate: DEFAULT_BUNDLE_TEMPLATE,
      historyDays: String(HISTORY_DEFAULT_DAYS),
    },
    settings || {}
  );
  for (const id of ids) $(id).value = s[id] || "";
  await pruneAndRender(settings);
})();

// 保存期間を過ぎた記録を消してから、一覧を表示する
async function pruneAndRender(settings) {
  const { history } = await chrome.storage.local.get("history");
  const list = pruneHistory(history, historyDays(settings));
  if (Array.isArray(history) && list.length !== history.length) await chrome.storage.local.set({ history: list });
  renderHistory(list);
}

function fmt(t) {
  const d = new Date(t);
  return isNaN(d) ? "" : d.toLocaleString("ja-JP");
}

function renderHistory(list) {
  const tbody = $("history").querySelector("tbody");
  tbody.textContent = "";
  $("historyEmpty").style.display = list.length ? "none" : "";
  $("history").style.display = list.length ? "" : "none";
  for (const r of [...list].reverse()) {
    const tr = document.createElement("tr");
    for (const v of [fmt(r.at), r.postedAt ? fmt(r.postedAt) : "", r.name, r.user ? "@" + r.user : "", r.uid || "（取得できず）"]) {
      const td = document.createElement("td");
      td.textContent = v || "";
      tr.appendChild(td);
    }
    const td = document.createElement("td");
    const a = document.createElement("a");
    a.href = r.url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = r.url;
    td.appendChild(a);
    tr.appendChild(td);
    tbody.appendChild(tr);
  }
}

$("save").addEventListener("click", async () => {
  const settings = {};
  for (const id of ids) settings[id] = longText.includes(id) ? $(id).value : $(id).value.trim();
  await chrome.storage.local.set({ settings });
  await pruneAndRender(settings);
  $("status").textContent = "保存しました";
  setTimeout(() => ($("status").textContent = ""), 2500);
});

$("reset").addEventListener("click", () => {
  $("template").value = DEFAULT_TEMPLATE;
  $("bundleTemplate").value = DEFAULT_BUNDLE_TEMPLATE;
});

$("clearHistory").addEventListener("click", async () => {
  if (!confirm("通報の記録をすべて削除しますか？（元に戻せません）")) return;
  await chrome.storage.local.set({ history: [] });
  renderHistory([]);
});
