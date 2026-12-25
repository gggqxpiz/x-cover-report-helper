// 通報の記録（chrome.storage.local の history）の保存期間の処理。background.js と options.js で共用する
const HISTORY_DEFAULT_DAYS = 30;
const HISTORY_MAX = 1000;

// 保存期間（日）。0 は「記録しない」
function historyDays(settings) {
  const v = settings && settings.historyDays;
  if (v === undefined || v === null || v === "") return HISTORY_DEFAULT_DAYS;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : HISTORY_DEFAULT_DAYS;
}

// 保存期間を過ぎた記録を除く
function pruneHistory(list, days, now = Date.now()) {
  if (!Array.isArray(list) || days === 0) return [];
  const min = now - days * 24 * 60 * 60 * 1000;
  return list.filter((r) => r && r.at >= min).slice(-HISTORY_MAX);
}
