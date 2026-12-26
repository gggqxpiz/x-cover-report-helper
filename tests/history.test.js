// background.js（通報の記録）と history.js（保存期間）のテスト
// 実行: npm test
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

const read = (f) => fs.readFileSync(path.join(__dirname, "../extension", f), "utf8");
const DAY = 24 * 60 * 60 * 1000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function load(store, tabs = []) {
  const listeners = {};
  const ev = (name) => ({ addListener: (f) => (listeners[name] = f) });
  const ctx = {
    chrome: {
      storage: {
        local: {
          get: async (keys) => Object.fromEntries([].concat(keys).map((k) => [k, store[k]])),
          set: async (o) => Object.assign(store, o),
        },
      },
      tabs: { create: async (o) => tabs.push(o.url) },
      runtime: { onMessage: ev("message"), onStartup: ev("startup"), onInstalled: ev("installed") },
      action: { onClicked: ev("action") },
    },
  };
  ctx.importScripts = (f) => vm.runInContext(read(f), ctx);
  vm.createContext(ctx);
  vm.runInContext(read("background.js"), ctx);
  return { ctx, listeners };
}

(async () => {
  // 保存期間
  const { ctx } = load({});
  assert.strictEqual(ctx.historyDays(undefined), 30);
  assert.strictEqual(ctx.historyDays({ historyDays: "0" }), 0);
  assert.strictEqual(ctx.historyDays({ historyDays: "7" }), 7);
  const now = Date.now();
  const list = [{ at: now - 10 * DAY }, { at: now - 1 * DAY }];
  assert.strictEqual(ctx.pruneHistory(list, 7, now).length, 1);
  assert.strictEqual(ctx.pruneHistory(list, 0, now).length, 0);

  // 通報すると記録され、古い記録は消える。値は検証される
  const store = { history: [{ at: now - 40 * DAY, url: "old" }] };
  const { listeners } = load(store);
  const sender = { url: "https://x.com/home" };
  listeners.message(
    { type: "report", url: "https://x.com/foo/status/1", user: "foo", name: "名前", uid: "123", postedAt: "2026-12-01T01:02:03.000Z", text: "" },
    sender
  );
  await sleep(20);
  assert.strictEqual(store.history.length, 1);
  assert.deepStrictEqual(
    { ...store.history[0], at: 0 },
    { at: 0, url: "https://x.com/foo/status/1", user: "foo", name: "名前", uid: "123", postedAt: "2026-12-01T01:02:03.000Z" }
  );
  assert.strictEqual(store.pending.uid, "123");

  // まとめ通報: 全件記録され、不正なUIDは空になる。フォームにはUIDをまとめて渡す
  listeners.message(
    {
      type: "reportBundle",
      items: [
        { url: "https://x.com/foo/status/2", user: "foo", uid: "123" },
        { url: "https://x.com/bar/status/3", user: "bar", uid: "abc" },
        { url: "https://x.com/baz/status/4", user: "baz", uid: "456" },
      ],
    },
    sender
  );
  await sleep(20);
  assert.strictEqual(store.history.length, 4);
  assert.strictEqual(store.history[2].uid, "");
  assert.strictEqual(store.pending.uid, "123, 456");

  // 「記録しない」なら保存しない（既存の記録も消える）
  store.settings = { historyDays: "0" };
  listeners.message({ type: "report", url: "https://x.com/foo/status/5", user: "foo" }, sender);
  await sleep(20);
  assert.strictEqual(store.history.length, 0);

  // X以外からのメッセージは無視
  store.settings = {};
  listeners.message({ type: "report", url: "https://x.com/foo/status/6", user: "foo" }, { url: "https://example.com/" });
  await sleep(20);
  assert.strictEqual(store.history.length, 0);

  // ウェブ魚拓: 投稿URLだけを渡して開き、記録や pending は作らない。不正なURLは無視
  const store2 = {};
  const tabs = [];
  const bg = load(store2, tabs);
  bg.listeners.message({ type: "archive", url: "https://x.com/foo/status/1" }, sender);
  bg.listeners.message({ type: "archive", url: "https://example.com/" }, sender);
  await sleep(20);
  assert.deepStrictEqual(tabs, ["https://megalodon.jp/?url=https%3A%2F%2Fx.com%2Ffoo%2Fstatus%2F1"]);
  assert.deepStrictEqual(store2, {});

  console.log("history.test.js: OK");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
