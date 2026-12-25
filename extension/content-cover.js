// 通報フォーム (cover-corp.com/report) に、事前設定と投稿URLを自動入力する。
// ※「プライバシーポリシーに同意する」と「確認する」は自動では操作しない（本人が確認して送信）。
(async () => {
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

  const { pending, settings } = await chrome.storage.local.get(["pending", "settings"]);
  if (!pending || Date.now() - pending.ts > 10 * 60 * 1000) return;

  const s = Object.assign(
    {
      lastName: "",
      firstName: "",
      email: "",
      tel: "",
      type: "誹謗中傷(脅迫含む)",
      target: "所属タレント",
      template: DEFAULT_TEMPLATE,
    },
    settings || {}
  );

  const norm = (t) => (t || "").normalize("NFKC").replace(/[\s※]/g, "");

  // ラベル文字列から、その項目の入力領域(コンテナ)を探す
  function findRow(label) {
    const want = norm(label);
    for (const dt of document.querySelectorAll("dt")) {
      if (norm(dt.textContent).startsWith(want)) {
        const dd = dt.nextElementSibling;
        if (dd && dd.querySelector("input,select,textarea")) return dd;
      }
    }
    // フォールバック: ラベルだけを持つ最小の要素から親をたどる
    for (const el of document.querySelectorAll("dt,th,label,span,p,div")) {
      if (el.children.length > 1) continue;
      if (norm(el.textContent) !== want) continue;
      let p = el.parentElement;
      for (let i = 0; i < 4 && p; i++, p = p.parentElement) {
        if (p.querySelector("input,select,textarea")) return p;
      }
    }
    return null;
  }

  function setValue(el, v) {
    const proto =
      el instanceof HTMLSelectElement
        ? HTMLSelectElement.prototype
        : el instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new Event("blur", { bubbles: true }));
  }

  function selectOption(row, wantText) {
    const sel = row && row.querySelector("select");
    if (!sel) return false;
    const want = norm(wantText);
    const opt =
      [...sel.options].find((o) => norm(o.textContent) === want) ||
      [...sel.options].find((o) => want && norm(o.textContent).startsWith(want));
    if (!opt) return false;
    setValue(sel, opt.value);
    return true;
  }

  function fillText(row, v, index = 0) {
    if (!row || !v) return false;
    const els = row.querySelectorAll("input:not([type=checkbox]):not([type=radio]),textarea");
    const el = els[index];
    if (!el) return false;
    setValue(el, v);
    return true;
  }

  const waitFor = (fn, ms) =>
    new Promise((resolve) => {
      const t0 = Date.now();
      (function tick() {
        const r = fn();
        if (r) return resolve(r);
        if (Date.now() - t0 > ms) return resolve(null);
        setTimeout(tick, 250);
      })();
    });

  const ready = await waitFor(() => findRow("通報の種類") && findRow("通報内容"), 15000);
  if (!ready) {
    toast("フォームの項目を検出できませんでした。手動で入力してください。（投稿URL: " + pending.url + "）", true);
    return;
  }

  const isBundle = Array.isArray(pending.urls) && pending.urls.length > 1;
  let tpl = isBundle ? s.bundleTemplate || DEFAULT_BUNDLE_TEMPLATE : s.template || DEFAULT_TEMPLATE;
  let lines = tpl.split("\n");
  // {uid} の無い古いテンプレートでも、投稿者の行の次（無ければ先頭）にUIDを入れる
  if (!tpl.includes("{uid}")) lines.splice(lines.findIndex((l) => l.includes("{user}")) + 1, 0, "UID: {uid}");
  // UIDを取得できなかったときは、その行ごと除く
  if (!pending.uid) lines = lines.filter((l) => !l.includes("{uid}"));
  tpl = lines.join("\n");
  const body = tpl
    .replaceAll("{uid}", pending.uid || "")
    .replaceAll("{urls}", (isBundle ? pending.urls : [pending.url]).join("\n"))
    .replaceAll("{url}", pending.url)
    .replaceAll("{user}", pending.user)
    .replaceAll("{text}", (pending.text || "").replace(/\s+/g, " ").slice(0, 100));

  const results = {
    type: selectOption(findRow("通報の種類"), s.type),
    platform: selectOption(findRow("プラットフォーム"), "X(旧Twitter)"),
    target: selectOption(findRow("被害対象"), s.target),
    last: fillText(findRow("通報者のご氏名"), s.lastName, 0),
    first: fillText(findRow("通報者のご氏名"), s.firstName, 1),
    email: fillText(findRow("メールアドレス"), s.email),
    tel: fillText(findRow("電話番号"), s.tel),
    body: fillText(findRow("通報内容"), body),
    // まとめ通報では添付URL欄は使わない（全URLは通報内容に記載）
    url: isBundle ? true : fillText(findRow("添付URL"), pending.url),
  };

  await chrome.storage.local.remove("pending");

  const missing = [];
  if (!s.lastName || !s.firstName) missing.push("氏名");
  if (!s.email) missing.push("メールアドレス");
  const failed = Object.entries(results)
    .filter(([k, ok]) => !ok && !(k === "tel" && !s.tel) && !(k === "last" && !s.lastName) && !(k === "first" && !s.firstName) && !(k === "email" && !s.email))
    .map(([k]) => k);

  let msg = "自動入力しました。内容を確認し、「通報内容」に具体的な理由を追記してから、プライバシーポリシーに同意のうえ送信してください。";
  if (missing.length) msg += "\n※ 未設定: " + missing.join("・") + "（拡張のアイコンから設定できます）";
  if (isBundle) msg += `\n※ ${pending.urls.length}件をまとめています。全URLは通報内容に入れてあり、添付URL欄は空のままです。`;
  if (failed.length) msg += "\n※ 入力できなかった項目: " + failed.join(", ");
  toast(msg, failed.length > 0);

  function toast(text, warn) {
    const d = document.createElement("div");
    d.style.cssText =
      "position:fixed;right:16px;bottom:16px;z-index:2147483647;max-width:360px;padding:12px 14px;" +
      "border-radius:8px;font:13px/1.5 sans-serif;color:#fff;white-space:pre-wrap;cursor:pointer;" +
      "box-shadow:0 4px 16px rgba(0,0,0,.3);background:" + (warn ? "#b45309" : "#0f766e");
    d.textContent = text + "\n（クリックで閉じる）";
    d.addEventListener("click", () => d.remove());
    document.body.appendChild(d);
    setTimeout(() => d.remove(), 20000);
  }
})();
