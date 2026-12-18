// content-x.js（通報ボタン・メニュー・まとめ）のテスト。Xの投稿DOMを模したダミーで検証する。
// 実行: npm test
const { JSDOM } = require("jsdom");
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const SRC = fs.readFileSync(path.join(__dirname, "../extension/content-x.js"), "utf8");
const art = (id, u) =>
  `<article data-testid="tweet"><a href="/${u}/status/${id}"><time>t</time></a><div data-testid="tweetText">t${id}</div>` +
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
  w.eval(SRC);
  await sleep(400);
  const d = w.document;
  const arts = d.querySelectorAll("article");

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

  // まとめが空: 「追加」「このポストだけ」の2項目
  await open(0);
  assert.deepStrictEqual(items(), ["＋ まとめに追加", "このポストだけを通報"]);
  d.body.click();
  await sleep(20);

  // ポストAを追加 → ポストB(未追加)のメニューに「まとめて通報（1件）」、Bは数に入らない
  await choose(0, 0);
  assert.strictEqual(store.bundle.length, 1);
  await open(1);
  assert.deepStrictEqual(items(), ["＋ まとめに追加", "このポストだけを通報", "まとめて通報（1件）"]);
  d.body.click();
  await sleep(20);

  // Bだけ通報 → まとめは残る
  await choose(1, 1);
  assert.strictEqual(sent.at(-1).type, "report");
  assert.strictEqual(store.bundle.length, 1);

  // まとめて通報 → items付きで送信され、まとめは空に戻る
  await choose(0, 2);
  assert.strictEqual(sent.at(-1).type, "reportBundle");
  assert.strictEqual(sent.at(-1).items.length, 1);
  assert.strictEqual(store.bundle.length, 0);

  console.log("menu.test.js: OK");
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
