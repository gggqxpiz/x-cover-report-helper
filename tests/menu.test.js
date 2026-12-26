// content-x.js（通報ボタン・メニュー・まとめ）のテスト。Xの投稿DOMを模したダミーで検証する。
// 実行: npm test
const { JSDOM } = require("jsdom");
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const SRC = fs.readFileSync(path.join(__dirname, "../extension/content-x.js"), "utf8");
const MAIN_SRC = fs.readFileSync(path.join(__dirname, "../extension/content-x-main.js"), "utf8");
const art = (id, u) =>
  `<article data-testid="tweet"><div data-testid="User-Name"><a href="/${u}">名前${id}<img alt="🌸"></a></div>` +
  `<a href="/${u}/status/${id}"><time datetime="2026-12-0${id}T01:02:03.000Z">t</time></a><div data-testid="tweetText">t${id}</div>` +
  `<div role="group"><div><div data-testid="reply"></div></div><div id="right${id}"><div data-testid="grok"></div></div></div></article>`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const dom = new JSDOM(`<body>${art(1, "foo")}${art(2, "foo")}</body>`, { runScripts: "outside-only", url: "https://x.com/" });
  const w = dom.window;
  w.confirm = () => true;
  w.alert = (m) => console.log("alert:", m);
  const store = {};
  const listeners = [];
  const sent = [];
  w.chrome = {
    runtime: { sendMessage: (m) => sent.push(m) },
    storage: {
      local: {
        get: async () => ({ bundle: store.bundle }),
        set: async (o) => {
          Object.assign(store, o);
          listeners.forEach((f) => f({ bundle: { newValue: store.bundle } }, "local"));
        },
      },
      onChanged: { addListener: (f) => listeners.push(f) },
    },
  };
  const d = w.document;
  const arts = d.querySelectorAll("article");
  // Xの画面データ(React)を模す: ポストBの article の親コンポーネントに投稿オブジェクトがある
  arts[1].__reactFiber$test = {
    memoizedProps: { className: "x" },
    return: { memoizedProps: { tweet: { id_str: "2", user: { id_str: "9876543210" } } } },
  };
  w.eval(MAIN_SRC);
  w.eval(SRC);
  await sleep(400);

  // ボタンは各投稿のアクションバーの右端に付く
  const kids = [...arts[0].querySelector("[role=group]").children];
  assert(kids[kids.length - 1].classList.contains("cover-report-main"));

  const items = () => [...d.querySelectorAll(".cover-report-item")].map((i) => i.textContent);
  const open = async (i) => {
    arts[i].querySelector(".cover-report-main").click();
    await sleep(50);
  };
  const choose = async (i, n) => {
    await open(i);
    d.querySelectorAll(".cover-report-item")[n].click();
    await sleep(80);
  };

  // まとめが空: 「追加」「このポストだけ」「ウェブ魚拓」の3項目
  await open(0);
  assert.deepStrictEqual(items(), ["＋ まとめに追加", "このポストだけを通報", "ウェブ魚拓を取る"]);
  d.body.click();
  await sleep(20);

  // ポストAを追加 → ポストB(未追加)のメニューに「まとめて通報（1件）」、Bは数に入らない
  await choose(0, 0);
  assert.strictEqual(store.bundle.length, 1);
  await open(1);
  assert.deepStrictEqual(items(), ["＋ まとめに追加", "このポストだけを通報", "まとめて通報（1件）", "ウェブ魚拓を取る"]);
  d.body.click();
  await sleep(20);

  // Bだけ通報 → まとめは残る。表示名・UID・投稿日時も送る
  await choose(1, 1);
  assert.strictEqual(sent.at(-1).type, "report");
  assert.strictEqual(sent.at(-1).name, "名前2🌸");
  assert.strictEqual(sent.at(-1).uid, "9876543210");
  assert.strictEqual(sent.at(-1).postedAt, "2026-12-02T01:02:03.000Z");
  assert.strictEqual(store.bundle.length, 1);
  assert(!arts[1].hasAttribute("data-cover-report-uid")); // 問い合わせ用の属性は残さない

  // まとめて通報 → items付きで送信され、まとめは空に戻る
  await choose(0, 2);
  assert.strictEqual(sent.at(-1).type, "reportBundle");
  assert.strictEqual(sent.at(-1).items.length, 1);
  assert.strictEqual(sent.at(-1).items[0].uid, ""); // UIDが見つからないポストは空
  assert.strictEqual(store.bundle.length, 0);

  // ウェブ魚拓: 投稿URLだけを送る
  await choose(0, 2);
  assert.deepStrictEqual({ ...sent.at(-1) }, { type: "archive", url: "https://x.com/foo/status/1" });

  console.log("menu.test.js: OK");
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
