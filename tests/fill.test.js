// content-cover.js（通報フォームへの自動入力）のテスト。実フォームの構造を模したダミーDOMで検証する。
// 実行: npm test
const { JSDOM } = require("jsdom");
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const SRC = fs.readFileSync(path.join(__dirname, "../extension/content-cover.js"), "utf8");

const FORM = `<body><dl>
<div><dt>通報の種類<sup>※</sup></dt><dd><select><option value="">お選びください</option><option value="a">著作権・知的財産権侵害</option><option value="b">誹謗中傷(脅迫含む)</option></select></dd></div>
<div><dt>通報者のご氏名<sup>※</sup></dt><dd><div><input placeholder="姓"><input placeholder="名"></div></dd></div>
<div><dt>メールアドレス<sup>※</sup></dt><dd><input></dd></div>
<div><dt>電話番号</dt><dd><input></dd></div>
<div><dt>プラットフォーム<sup>※</sup></dt><dd><select><option value="">お選びください</option><option value="y">YouTube</option><option value="x">X(旧Twitter)</option></select></dd></div>
<div><dt>被害対象<sup>※</sup></dt><dd><select><option value="">お選びください</option><option value="t">所属タレント</option></select></dd></div>
<div><dt>通報内容<sup>※</sup></dt><dd><textarea></textarea></dd></div>
<div><dt>添付URL</dt><dd><input></dd></div></dl></body>`;

async function run(pending, settings) {
  const dom = new JSDOM(FORM, { runScripts: "outside-only" });
  const w = dom.window;
  const store = { pending, settings };
  w.chrome = { storage: { local: { get: async () => store, remove: async () => {} } } };
  w.eval(SRC);
  await new Promise((r) => setTimeout(r, 1200));
  const d = w.document;
  return {
    selects: [...d.querySelectorAll("select")].map((s) => s.options[s.selectedIndex].text),
    inputs: [...d.querySelectorAll("input")].map((i) => i.value),
    body: d.querySelector("textarea").value,
    toast: d.body.lastElementChild.textContent,
  };
}

(async () => {
  const settings = { lastName: "姓", firstName: "名", email: "a@example.com", type: "誹謗中傷(脅迫含む)", target: "所属タレント" };

  // 単発通報: 添付URLに投稿URLが入る
  let r = await run({ url: "https://x.com/foo/status/1", user: "foo", text: "", ts: Date.now() }, settings);
  assert.deepStrictEqual(r.selects, ["誹謗中傷(脅迫含む)", "X(旧Twitter)", "所属タレント"]);
  assert.deepStrictEqual(r.inputs, ["姓", "名", "a@example.com", "", "https://x.com/foo/status/1"]);
  assert(r.body.includes("投稿URL: https://x.com/foo/status/1"));
  assert(!r.body.includes("UID")); // UIDが無ければ行ごと省く

  // UIDあり: 既定テンプレートの投稿者の次の行に入る
  r = await run({ url: "https://x.com/foo/status/1", user: "foo", uid: "123", text: "", ts: Date.now() }, settings);
  assert(r.body.includes("投稿者: @foo\nUID: 123\n"));

  // {uid} の無い古いテンプレートでも、投稿者の行の次に入る
  r = await run(
    { url: "https://x.com/foo/status/1", user: "foo", uid: "123", text: "", ts: Date.now() },
    { ...settings, template: "通報します\n投稿者: @{user}\n{url}\n" }
  );
  assert.strictEqual(r.body, "通報します\n投稿者: @foo\nUID: 123\nhttps://x.com/foo/status/1\n");

  // まとめ通報: URLが通報内容に1行ずつ入り、添付URLは空
  r = await run(
    { url: "https://x.com/foo/status/1", user: "foo", text: "", urls: ["https://x.com/foo/status/1", "https://x.com/foo/status/2"], ts: Date.now() },
    settings
  );
  assert.strictEqual(r.inputs[4], "");
  assert(r.body.includes("https://x.com/foo/status/1\nhttps://x.com/foo/status/2"));
  assert(r.toast.includes("2件をまとめています"));

  // pending が古い(10分超)なら何もしない
  r = await run({ url: "https://x.com/foo/status/1", user: "foo", text: "", ts: Date.now() - 11 * 60 * 1000 }, settings);
  assert.deepStrictEqual(r.inputs, ["", "", "", "", ""]);

  console.log("fill.test.js: OK");
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
