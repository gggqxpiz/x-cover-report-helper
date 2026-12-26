// X(Twitter) の各投稿に「通報」ボタン(メニュー付き)を追加し、まとめ通報用パネルを表示する
(() => {
  const MARK = "data-cover-report";
  const STATUS_RE = /^\/([A-Za-z0-9_]{1,15})\/status\/(\d+)/;
  const MAX_BUNDLE = 10;

  function getTweetInfo(article) {
    for (const t of article.querySelectorAll("time")) {
      const a = t.closest("a");
      if (!a) continue;
      let path;
      try {
        path = new URL(a.href, location.origin).pathname;
      } catch (_) {
        continue;
      }
      const m = STATUS_RE.exec(path);
      if (m)
        return {
          user: m[1],
          id: m[2],
          url: `https://x.com/${m[1]}/status/${m[2]}`,
          postedAt: t.getAttribute("datetime") || "",
        };
    }
    return null;
  }

  // 表示名（絵文字は img の alt に入っているので、それも拾う）
  function getName(article) {
    const box = article.querySelector('[data-testid="User-Name"]');
    if (!box) return "";
    const el = box.querySelector("a") || box;
    let s = "";
    const walk = (n) => {
      if (n.nodeType === 3) s += n.nodeValue;
      else if (n.nodeName === "IMG") s += n.getAttribute("alt") || "";
      else n.childNodes.forEach(walk);
    };
    walk(el);
    return s.trim().slice(0, 50);
  }

  // UID は DOM に無いため、ページ側の content-x-main.js に問い合わせる（同期的に属性で返る）
  function getUid(article, statusId) {
    try {
      article.setAttribute("data-cover-report-req", statusId);
      article.removeAttribute("data-cover-report-uid");
      document.dispatchEvent(new Event("cover-report-uid"));
      const uid = article.getAttribute("data-cover-report-uid") || "";
      return /^\d{1,25}$/.test(uid) ? uid : "";
    } catch (_) {
      return "";
    } finally {
      article.removeAttribute("data-cover-report-req");
      article.removeAttribute("data-cover-report-uid");
    }
  }

  function getCurrent(article) {
    const info = getTweetInfo(article);
    if (!info) return null;
    const textEl = article.querySelector('[data-testid="tweetText"]');
    const text = textEl ? textEl.innerText || textEl.textContent || "" : "";
    return {
      url: info.url,
      user: info.user,
      text: text.slice(0, 300),
      name: getName(article),
      uid: getUid(article, info.id),
      postedAt: info.postedAt,
    };
  }

  async function getBundle() {
    try {
      const { bundle } = await chrome.storage.local.get("bundle");
      return Array.isArray(bundle) ? bundle : [];
    } catch (_) {
      return [];
    }
  }

  async function clearBundle() {
    try {
      await chrome.storage.local.set({ bundle: [] });
    } catch (_) {}
  }

  function send(msg) {
    try {
      chrome.runtime.sendMessage(msg);
    } catch (_) {
      alert("拡張機能が更新されました。ページを再読み込みしてください。");
    }
  }

  // 異なるアカウントが混ざっていたら確認する
  function confirmUsers(list) {
    const users = new Set(list.map((b) => b.user));
    if (users.size <= 1) return true;
    return confirm(
      "異なるアカウント(" +
        [...users].map((u) => "@" + u).join(", ") +
        ")のポストが含まれています。\n通報フォームは「別個の事案を1つの通報にまとめない」よう求めています。\n別々に通報する方が安全ですが、このままひとつの通報として開きますか？"
    );
  }

  function svgFlag() {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", "M5 2h2v2h11l-2.5 5L18 14H7v8H5V2z");
    svg.appendChild(path);
    return svg;
  }

  // ---- メニュー ----
  let menu = null;
  function closeMenu() {
    if (menu) {
      menu.remove();
      menu = null;
    }
    document.removeEventListener("click", onDocClick, true);
    document.removeEventListener("keydown", onKey, true);
    window.removeEventListener("scroll", closeMenu, true);
  }
  function onDocClick(e) {
    if (menu && !menu.contains(e.target)) closeMenu();
  }
  function onKey(e) {
    if (e.key === "Escape") closeMenu();
  }

  async function toggleBundle(cur) {
    const bundle = await getBundle();
    const i = bundle.findIndex((b) => b.url === cur.url);
    if (i >= 0) {
      bundle.splice(i, 1);
    } else {
      if (bundle.length >= MAX_BUNDLE) return alert(`まとめ通報は最大${MAX_BUNDLE}件までです。`);
      bundle.push(cur);
    }
    try {
      await chrome.storage.local.set({ bundle });
    } catch (_) {
      alert("拡張機能が更新されました。ページを再読み込みしてください。");
    }
  }

  // まとめに追加済みのポストだけをまとめて通報する
  async function reportBundle(list) {
    if (!list.length) return;
    if (!confirmUsers(list)) return;
    send({ type: "reportBundle", items: list });
    await clearBundle(); // フォームを開いたら、まとめは空に戻す
  }

  async function openMenu(anchorBtn, article) {
    closeMenu();
    const cur = getCurrent(article);
    if (!cur) return alert("投稿URLを取得できませんでした。");
    const bundle = await getBundle();
    const inBundle = bundle.some((b) => b.url === cur.url);

    menu = document.createElement("div");
    menu.id = "cover-report-menu";
    menu.setAttribute("role", "menu");

    const addItem = (label, fn) => {
      const it = document.createElement("div");
      it.className = "cover-report-item";
      it.setAttribute("role", "menuitem");
      it.tabIndex = 0;
      it.textContent = label;
      const run = (e) => {
        e.preventDefault();
        e.stopPropagation();
        closeMenu();
        fn();
      };
      it.addEventListener("click", run);
      it.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") run(e);
      });
      menu.appendChild(it);
    };

    addItem(inBundle ? "✓ まとめから外す" : "＋ まとめに追加", () => toggleBundle(cur));
    addItem("このポストだけを通報", () => send({ type: "report", ...cur }));
    if (bundle.length) {
      addItem(`まとめて通報（${bundle.length}件）`, () => reportBundle(bundle));
    }
    addItem("ウェブ魚拓を取る", () => send({ type: "archive", url: cur.url }));

    document.body.appendChild(menu);
    const r = anchorBtn.getBoundingClientRect();
    const mw = menu.offsetWidth || 180;
    const mh = menu.offsetHeight || 80;
    let left = Math.min(Math.max(8, r.right - mw), window.innerWidth - mw - 8);
    let top = r.bottom + 4;
    if (top + mh > window.innerHeight - 8) top = Math.max(8, r.top - mh - 4);
    menu.style.left = left + "px";
    menu.style.top = top + "px";

    setTimeout(() => {
      document.addEventListener("click", onDocClick, true);
      document.addEventListener("keydown", onKey, true);
      window.addEventListener("scroll", closeMenu, true);
    }, 0);
  }

  function makeMainButton(article) {
    const btn = document.createElement("div");
    btn.className = "cover-report-btn cover-report-main";
    btn.setAttribute("role", "button");
    btn.setAttribute("aria-haspopup", "menu");
    btn.tabIndex = 0;
    btn.title = "通報メニュー（カバー株式会社の通報フォームへ。送信は手動）";
    const label = document.createElement("span");
    label.textContent = "通報";
    btn.append(svgFlag(), label);
    const fire = (e) => {
      e.preventDefault();
      e.stopPropagation();
      openMenu(btn, article);
    };
    btn.addEventListener("click", fire);
    btn.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") fire(e);
    });
    return btn;
  }

  // ---- まとめパネル ----
  let panel = null;
  function ensurePanel() {
    if (panel) return panel;
    panel = document.createElement("div");
    panel.id = "cover-report-panel";
    const info = document.createElement("span");
    info.className = "cover-report-panel-info";
    const open = document.createElement("button");
    open.textContent = "まとめて通報フォームを開く";
    const clear = document.createElement("button");
    clear.textContent = "クリア";
    clear.className = "sub";
    open.addEventListener("click", async () => {
      const bundle = await getBundle();
      if (!bundle.length) return;
      if (!confirmUsers(bundle)) return;
      send({ type: "reportBundle", items: bundle });
      await clearBundle(); // フォームを開いたら、まとめは空に戻す
    });
    clear.addEventListener("click", () => chrome.storage.local.set({ bundle: [] }));
    panel.append(info, open, clear);
    document.body.appendChild(panel);
    return panel;
  }

  function refresh(bundle) {
    const p = ensurePanel();
    p.style.display = bundle.length ? "flex" : "none";
    const users = [...new Set(bundle.map((b) => "@" + b.user))];
    p.querySelector(".cover-report-panel-info").textContent =
      `まとめ通報: ${bundle.length}件（${users.join(", ")}）`;
    const urls = new Set(bundle.map((b) => b.url));
    for (const article of document.querySelectorAll(`article[${MARK}]`)) {
      const btn = article.querySelector(".cover-report-main");
      if (!btn) continue;
      const info = getTweetInfo(article);
      btn.classList.toggle("active", !!info && urls.has(info.url));
    }
  }

  async function scan() {
    for (const article of document.querySelectorAll('article[data-testid="tweet"]')) {
      if (article.hasAttribute(MARK)) continue;
      const reply = article.querySelector('[data-testid="reply"]');
      const bar = reply && reply.closest('[role="group"]');
      if (!bar) continue;
      article.setAttribute(MARK, "1");
      bar.appendChild(makeMainButton(article)); // 右端に追加
    }
    refresh(await getBundle());
  }

  let timer = null;
  const schedule = () => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      scan();
    }, 200);
  };

  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.bundle) refresh(changes.bundle.newValue || []);
    });
  } catch (_) {}

  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  scan();
})();
