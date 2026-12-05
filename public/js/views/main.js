// メインタブ。上にヘッダー「みんなでアプリ開発」（最初は「hope」だった）、その下に機能のカードが並ぶ。
// ここと public/js/features/ は、みんなの提案で自由に作り替えてよい場所。
import { FEATURES } from "../features/index.js";
import { esc } from "../ui.js";
import { icon } from "../icons.js";

export function mainView(el) {
  el.innerHTML = `
    <div class="main-hope" role="heading" aria-level="1">みんなでアプリ開発</div>
    <div class="feature-grid">
      ${FEATURES.map(
        (f) => `<a class="card feature-card" href="#/main/${esc(f.id)}">
          <span class="feature-icon">${icon(f.icon, { size: 28 })}</span>
          <b>${esc(f.title)}</b>
          <span class="muted small">${esc(f.description)}</span>
        </a>`,
      ).join("")}
      <a class="card feature-card add" href="#/discuss/new">
        <span class="feature-icon">${icon("plus", { size: 28 })}</span>
        <b>次の機能を提案</b>
        <span class="muted small">ここに並ぶものは、みんなの提案で増えていきます</span>
      </a>
    </div>`;
}

export async function featureView(el, id) {
  const f = FEATURES.find((x) => x.id === id);
  if (!f) {
    location.hash = "#/main";
    return;
  }
  el.innerHTML = `
    <header class="page-header"><a class="back" href="#/main">${icon("back")}メイン</a></header>
    <h1>${esc(f.title)}</h1>
    <div id="feature-body"></div>`;
  await f.render(el.querySelector("#feature-body"));
}
