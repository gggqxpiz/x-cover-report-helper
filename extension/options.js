const DEFAULT_TEMPLATE =
  "X上の投稿について通報します。\n" +
  "投稿者: @{user}\n" +
  "投稿URL: {url}\n\n" +
  "【問題と考える点】\n";

const DEFAULT_BUNDLE_TEMPLATE =
  "X上の以下の複数の投稿について、まとめて通報します。\n" +
  "投稿者: @{user}\n" +
  "{urls}\n\n" +
  "【問題と考える点】\n";

const ids = ["lastName", "firstName", "email", "tel", "type", "target", "template", "bundleTemplate"];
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
    },
    settings || {}
  );
  for (const id of ids) $(id).value = s[id] || "";
})();

$("save").addEventListener("click", async () => {
  const settings = {};
  for (const id of ids) settings[id] = longText.includes(id) ? $(id).value : $(id).value.trim();
  await chrome.storage.local.set({ settings });
  $("status").textContent = "保存しました";
  setTimeout(() => ($("status").textContent = ""), 2500);
});

$("reset").addEventListener("click", () => {
  $("template").value = DEFAULT_TEMPLATE;
  $("bundleTemplate").value = DEFAULT_BUNDLE_TEMPLATE;
});
