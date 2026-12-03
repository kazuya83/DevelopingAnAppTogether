// トレンドニュース：いま話題のニュースと急上昇ワード（サーバの /api/news が Yahoo!ニュースと Google トレンドから取る）
import { api } from "../api.js";
import { esc, empty, loading, timeAgo } from "../ui.js";
import { icon } from "../icons.js";

const CATS = [
  ["top", "主要"],
  ["trends", "急上昇ワード"],
  ["domestic", "国内"],
  ["world", "国際"],
  ["business", "経済"],
  ["entertainment", "エンタメ"],
  ["sports", "スポーツ"],
  ["it", "IT"],
  ["science", "科学"],
];

let current = "top";

function item(n) {
  const meta = [n.traffic ? `検索 ${esc(n.traffic)}` : "", esc(n.source), n.publishedAt ? timeAgo(n.publishedAt) : ""].filter(Boolean).join("・");
  return `<a class="card news-item" href="${esc(n.url)}" target="_blank" rel="noopener">
    <div class="news-title">${n.traffic ? icon("trend", { size: 18, cls: "news-trend" }) : ""}${esc(n.title)}</div>
    ${n.headline ? `<div class="news-headline">${esc(n.headline)}</div>` : ""}
    <div class="card-meta"><span>${meta}</span></div>
  </a>`;
}

export default {
  id: "news",
  title: "トレンドニュース",
  description: "いま話題のニュースと急上昇ワード",
  icon: "news",
  async render(el) {
    el.innerHTML = `
      <div class="chips" id="cats">${CATS.map(([k, l]) => `<button data-k="${k}" class="${k === current ? "active" : ""}">${l}</button>`).join("")}</div>
      <div class="list" id="news-list"></div>
      <p class="hint center">ニュース：Yahoo!ニュース・Google トレンド。記事は配信元のページで開きます。</p>`;
    const list = el.querySelector("#news-list");
    const show = async (k) => {
      current = k;
      el.querySelectorAll("#cats button").forEach((b) => b.classList.toggle("active", b.dataset.k === k));
      list.innerHTML = loading();
      try {
        const { items } = await api.get(`/news?cat=${encodeURIComponent(k)}`);
        if (current !== k) return;
        list.innerHTML = items.length ? items.map(item).join("") : empty("いまはニュースがありません");
      } catch (e) {
        if (current === k) list.innerHTML = empty(e.message);
      }
    };
    el.querySelector("#cats").addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (b) show(b.dataset.k);
    });
    await show(current);
  },
};
