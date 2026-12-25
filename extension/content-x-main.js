// ページ側（MAIN world）で動き、Xの画面の内部データ(React)から投稿者のUID(数字のユーザーID)を探す。
// content-x.js からイベントで要求を受け、結果を article の data 属性で返す。外部通信はしない。
(() => {
  const UID_RE = /^\d{1,25}$/;
  const MAX_VISIT = 3000;

  // 投稿オブジェクトから投稿者のUIDを取り出す（Xのデータ形式の違いに備えて複数の形を見る）
  function userIdOf(t) {
    const cands = [
      t.user_id_str,
      typeof t.user === "string" ? t.user : t.user && (t.user.id_str || t.user.rest_id),
      t.core && t.core.user_results && t.core.user_results.result && t.core.user_results.result.rest_id,
      t.legacy && t.legacy.user_id_str,
    ];
    return cands.find((v) => typeof v === "string" && UID_RE.test(v)) || "";
  }

  // props の中から、投稿IDが一致する投稿オブジェクトを探す
  function search(o, statusId, depth, seen) {
    if (!o || typeof o !== "object" || depth < 0 || seen.has(o) || seen.size > MAX_VISIT) return "";
    if (o instanceof Node) return "";
    seen.add(o);
    if (o.id_str === statusId || o.rest_id === statusId || (o.legacy && o.legacy.id_str === statusId)) {
      const uid = userIdOf(o);
      if (uid) return uid;
    }
    for (const k of Object.keys(o)) {
      if (k.startsWith("_") || k === "children") continue;
      const uid = search(o[k], statusId, depth - 1, seen);
      if (uid) return uid;
    }
    return "";
  }

  function uidFor(el, statusId) {
    const key = Object.keys(el).find((k) => k.startsWith("__reactFiber$"));
    let f = key && el[key];
    const seen = new WeakSet();
    for (let i = 0; f && i < 40; i++, f = f.return) {
      const uid = search(f.memoizedProps, statusId, 5, seen);
      if (uid) return uid;
    }
    return "";
  }

  document.addEventListener("cover-report-uid", () => {
    const el = document.querySelector("article[data-cover-report-req]");
    if (!el) return;
    let uid = "";
    try {
      uid = uidFor(el, el.getAttribute("data-cover-report-req"));
    } catch (_) {}
    el.setAttribute("data-cover-report-uid", uid);
  });
})();
