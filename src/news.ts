import { Hono } from "hono";
import type { AppEnv } from "./types";
import { fail } from "./util";

/**
 * メインタブの「トレンドニュース」カード用。決まったフィード（RSS）だけを取りに行き、10 分ためておく。
 * 利用者の端末は外部のサービスに直接つながず、このサーバだけと通信する。
 */
const FEEDS: Record<string, { url: string; kind: "yahoo" | "trends"; source: string }> = {
  trends: { url: "https://trends.google.co.jp/trending/rss?geo=JP", kind: "trends", source: "Google トレンド" },
  top: { url: "https://news.yahoo.co.jp/rss/topics/top-picks.xml", kind: "yahoo", source: "Yahoo!ニュース" },
  domestic: { url: "https://news.yahoo.co.jp/rss/topics/domestic.xml", kind: "yahoo", source: "Yahoo!ニュース" },
  world: { url: "https://news.yahoo.co.jp/rss/topics/world.xml", kind: "yahoo", source: "Yahoo!ニュース" },
  business: { url: "https://news.yahoo.co.jp/rss/topics/business.xml", kind: "yahoo", source: "Yahoo!ニュース" },
  entertainment: { url: "https://news.yahoo.co.jp/rss/topics/entertainment.xml", kind: "yahoo", source: "Yahoo!ニュース" },
  sports: { url: "https://news.yahoo.co.jp/rss/topics/sports.xml", kind: "yahoo", source: "Yahoo!ニュース" },
  it: { url: "https://news.yahoo.co.jp/rss/topics/it.xml", kind: "yahoo", source: "Yahoo!ニュース" },
  science: { url: "https://news.yahoo.co.jp/rss/topics/science.xml", kind: "yahoo", source: "Yahoo!ニュース" },
};
const CACHE_SECONDS = 600;

export interface NewsItem {
  title: string;
  url: string;
  source: string;
  publishedAt: number | null;
  /** 急上昇ワードのときだけ：検索数の目安と、関連する記事の見出し */
  traffic?: string;
  headline?: string;
}

const decode = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();
const tag = (xml: string, name: string) => {
  const m = xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`));
  return m ? decode(m[1]) : "";
};
/** 外へのリンクは https だけ通す */
const safeUrl = (u: string) => (/^https:\/\/[^\s"'<>]+$/.test(u) ? u : "");

export function parseFeed(xml: string, kind: "yahoo" | "trends", source: string): NewsItem[] {
  const items = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
  return items
    .map((it): NewsItem | null => {
      const date = Date.parse(tag(it, "pubDate"));
      if (kind === "yahoo") {
        const url = safeUrl(tag(it, "link"));
        return url ? { title: tag(it, "title"), url, source, publishedAt: Number.isNaN(date) ? null : date } : null;
      }
      // 急上昇ワード：最初の関連記事に飛ぶ
      const url = safeUrl(tag(it, "ht:news_item_url"));
      if (!url) return null;
      return {
        title: tag(it, "title"),
        url,
        source: tag(it, "ht:news_item_source") || source,
        publishedAt: Number.isNaN(date) ? null : date,
        traffic: tag(it, "ht:approx_traffic"),
        headline: tag(it, "ht:news_item_title"),
      };
    })
    .filter((x): x is NewsItem => Boolean(x && x.title))
    .slice(0, 20);
}

export const news = new Hono<AppEnv>();

news.get("/", async (c) => {
  const key = c.req.query("cat") ?? "top";
  const feed = FEEDS[key];
  if (!feed) fail(404, "そのジャンルはありません");

  const cache = caches.default;
  const cacheKey = new Request(`https://news-cache.internal/${key}`);
  const hit = await cache.match(cacheKey);
  if (hit) return new Response(hit.body, hit);

  const res = await fetch(feed.url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; minna-app-news/1.0)" } });
  if (!res.ok) fail(502, "ニュースを取ってこられませんでした。しばらくしてからお試しください");
  const items = parseFeed(await res.text(), feed.kind, feed.source);
  const out = new Response(JSON.stringify({ items, fetchedAt: Date.now() }), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": `public, max-age=${CACHE_SECONDS}` },
  });
  c.executionCtx.waitUntil(cache.put(cacheKey, out.clone()));
  return out;
});
