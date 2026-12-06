// 人生すごろく（3D）：生まれてから幼少期・小学校・中学校・高校を過ごし、大学に進むか就職するかを選んで、
// 恋愛・結婚・子育てをしながらゴール（老後）をめざすすごろく。いちばんお金をためた人の勝ち。
// 盤面とコマは canvas に自前で 3D に描く（外部のライブラリやサーバとは通信しない）。続きは端末の localStorage に残す。
import { esc } from "../ui.js";

const SAVE_KEY = "minna-sugoroku-v2";
const COLORS = ["#e5484d", "#4f6bed", "#1f9d55", "#f08c00"];

// 人生の段階と、その段階に並ぶマス（1 文字が 1 マス）
//   S 誕生  P 給料日（学生はお小遣い）  + ラッキー  - ピンチ  E できごと  M 出会い  D デート
//   C カード  B 出産  R 進路（必ず止まる）  G 卒業（大学生は必ず止まる）  Z ゴール
const STAGES = [
  { name: "幼少期", tiles: "SE+CE-E", base: 1, size: 0.62 },
  { name: "小学校", tiles: "E+C-EPE+C", base: 2, size: 0.72 },
  { name: "中学校", tiles: "ME+CD-EP", base: 3, size: 0.82 },
  { name: "高校", tiles: "MDEC+-DR", base: 5, size: 0.92 },
  { name: "大学・新社会人", tiles: "PMDCEPG", base: 10, size: 1 },
  { name: "社会人", tiles: "PMDBEC+P-BDPBE", base: 40, size: 1 },
  { name: "老後", tiles: "PE+C-EPZ", base: 40, size: 1 },
];
const BOARD = STAGES.flatMap((st, si) => [...st.tiles].map((t, k) => ({ t, stage: si, first: k === 0 })));
const N = BOARD.length;

const TYPES = {
  S: { label: "誕生", color: "#f5c542" },
  P: { label: "給料日", color: "#2fb37a", light: true },
  "+": { label: "ラッキー", color: "#4f8bed", light: true },
  "-": { label: "ピンチ", color: "#e5484d", light: true },
  E: { label: "できごと", color: "#f1efe8" },
  M: { label: "出会い", color: "#ff9ec4" },
  D: { label: "デート", color: "#e0679b", light: true },
  C: { label: "カード", color: "#8e63e6", light: true },
  B: { label: "出産", color: "#ffb565" },
  R: { label: "進路", color: "#ffd34d" },
  G: { label: "卒業", color: "#ffd34d" },
  Z: { label: "ゴール", color: "#f5c542" },
};
const tileLabel = (b) => (b.t === "P" && b.stage < 4 ? "お小遣い" : TYPES[b.t].label);

const NAMES = ["ひかる", "あおい", "ゆう", "はるか", "まこと", "つばさ", "なぎさ", "かおる", "みずき", "あきら", "ひなた", "そら", "りく", "あさひ", "いつき", "しのぶ"];
const SPOTS = ["水族館", "遊園地", "映画館", "動物園", "花火大会", "カフェ", "夜景の見える公園", "海"];
const HS_JOBS = [["パン屋さん", 120], ["大工さん", 140], ["工場のスタッフ", 130], ["美容師", 120], ["消防士", 150]];
const UNIV_JOBS = [["会社員", 180], ["エンジニア", 220], ["学校の先生", 190], ["公務員", 180], ["お医者さん", 300], ["研究者", 200]];
const TUITION = 300;
const GOAL_BONUS = [300, 200, 100, 50];
const SENDING = 30; // 働いている子ども 1 人からの仕送り（1 ターンごと）

// できごと（段階ごと）：[文章, お金, 給料の上がり幅]
const EVENTS = [
  [["はじめて歩いた", 0], ["お年玉をもらった", 3], ["七五三でお祝いをもらった", 2], ["おもちゃを壊してしまった", -1], ["公園で友だちと遊んだ", 0]],
  [["運動会で 1 等になった", 1], ["自由研究で賞をとった", 2], ["遠足でお弁当を落とした", -1], ["習いごとを始めた", -3], ["お手伝いでお小遣いをもらった", 2]],
  [["部活で大会に出た", 0], ["テストで学年 1 位", 3], ["修学旅行でおみやげを買いすぎた", -3], ["スマホを買ってもらった", 0], ["文化祭のクラス劇が大成功", 1]],
  [["アルバイト代が入った", 10], ["模試の結果がよかった", 0], ["自転車が壊れた", -5], ["修学旅行で海外へ", -10], ["文化祭で人気者に", 0]],
  [["サークルの合宿に参加した", -10], ["インターンで評価された", 10], ["資格を取った", 0, 10], ["一人暮らしを始めた", -30], ["家族にごちそうした", -10]],
  [["昇進した", 0, 30], ["家を買った", -300], ["車を買い替えた", -150], ["副業が当たった", 150], ["資格を取った", 0, 20], ["宝くじが当たった", 300]],
  [["退職金が出た", 300], ["世界一周旅行に出かけた", -200], ["孫にお小遣いをあげた", -20], ["家庭菜園が大豊作", 10], ["健康診断で異常なし", 0]],
];
const PLUS = [["おばあちゃんからお小遣い", "懸賞が当たった", "お年玉が多かった"], ["臨時ボーナスが出た", "フリマで不用品が売れた", "ポイントがたまっていた"]];
const MINUS = [["かさをなくした", "メガネを壊した", "ゲームを買いすぎた"], ["スマホの画面を割った", "急な修理代がかかった", "財布を落とした"]];

// アクションカード（3 枚まで持てて、1 ターンに 1 枚だけ使える）
const CARDS = {
  express: { name: "急行券", text: "このターンはサイコロを 2 個振れる" },
  exact: { name: "ぴったり券", text: "1〜6 の好きな数だけ進める" },
  date: { name: "デート券", text: "好きな相手の愛情 +25%" },
  ring: { name: "指輪", text: "このターンのプロポーズ成功率 +30%" },
  bonus: { name: "臨時ボーナス", text: "給料（学生はお小遣い）を 1 回分もらえる" },
  guard: { name: "お守り", text: "次の「ピンチ」を 1 回ふせぐ" },
};
const CARD_KEYS = Object.keys(CARDS);
const MAX_CARDS = 3;

const rand = (n) => Math.floor(Math.random() * n);
const pick = (a) => a[rand(a.length)];

function yen(man) {
  const sign = man < 0 ? "-" : "";
  const a = Math.abs(Math.round(man));
  if (a >= 10000) return `${sign}${Math.floor(a / 10000)}億${a % 10000 ? `${a % 10000}万` : ""}円`;
  return `${sign}${a}万円`;
}

// サイコロの目（線の絵。文字や絵文字は使わない）
function die(n) {
  const P = { 1: [[12, 12]], 2: [[7, 7], [17, 17]], 3: [[7, 7], [12, 12], [17, 17]], 4: [[7, 7], [17, 7], [7, 17], [17, 17]],
    5: [[7, 7], [17, 7], [12, 12], [7, 17], [17, 17]], 6: [[7, 6], [17, 6], [7, 12], [17, 12], [7, 18], [17, 18]] };
  return `<svg class="sg-die" viewBox="0 0 24 24" width="44" height="44" aria-label="${n}"><rect x="1.5" y="1.5" width="21" height="21" rx="5" fill="var(--card)" stroke="currentColor" stroke-width="1.5"/>${P[n]
    .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2" fill="currentColor"/>`)
    .join("")}</svg>`;
}

// 一覧に出す小さな人の形（頭と体）
function person(color) {
  return `<svg class="sg-person" viewBox="0 0 12 16" aria-hidden="true"><path d="M1.5 15.3C1.5 10 3.2 7.6 6 7.6s4.5 2.4 4.5 7.7z" fill="${color}" stroke="#fff" stroke-width="1"/><circle cx="6" cy="4" r="3" fill="${color}" stroke="#fff" stroke-width="1"/></svg>`;
}
const heart = `<svg class="sg-heart" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.7 4.5c2.1 0 3.6 1.2 5.3 3.1 1.7-1.9 3.2-3.1 5.3-3.1 3.7 0 5.8 3.9 4.3 7.3C19.5 16.4 12 21 12 21z" fill="currentColor"/></svg>`;

// 色の明るさを変える
function rgbOf(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const shade = (hex, f) => `rgb(${rgbOf(hex).map((c) => (c * f) | 0).join(",")})`;
const tint = (hex, f) => `rgb(${rgbOf(hex).map((c) => (c + (255 - c) * f) | 0).join(",")})`;
const lightHex = (hex, f) => `#${rgbOf(hex).map((c) => ((c + (255 - c) * f) | 0).toString(16).padStart(2, "0")).join("")}`;

// 盤面の位置：8 マスの列をジグザグにつなぐ（列のあいだに 1 マスのつなぎ）
const SP = 1.3;
const TILE_H = 0.22;
function tileXY(i) {
  const b = Math.floor(i / 9);
  const k = i % 9;
  const right = b % 2 === 0;
  const x = k < 8 ? (right ? k : 7 - k) : right ? 7 : 0;
  const y = k < 8 ? b * 2 : b * 2 + 1;
  return [(x - 3.5) * SP, y * SP];
}
const BOARD_LEN = tileXY(N - 1)[1];
const OFFSETS = [[-0.22, -0.2], [0.22, -0.2], [-0.22, 0.2], [0.22, 0.2]];

// 地図の飾り：海に浮かぶ島（盤面をかこむ形）と、島の上の木・山。毎回同じ形になるよう決まった乱数で置く
const seeded = (n) => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const ISLAND = (() => {
  const a = 3.5 * SP + 2.3;
  const b = BOARD_LEN / 2 + 2.3;
  const pts = [];
  for (let j = 0; j < 72; j++) {
    const th = (j / 72) * Math.PI * 2;
    const c = Math.cos(th);
    const sn = Math.sin(th);
    const wob = 1 + 0.05 * Math.sin(th * 5 + 0.7) + 0.035 * Math.sin(th * 11 + 2.1);
    pts.push([Math.sign(c) * Math.sqrt(Math.abs(c)) * a * wob, BOARD_LEN / 2 + Math.sign(sn) * Math.sqrt(Math.abs(sn)) * b * wob]);
  }
  return pts;
})();
const SCENERY = (() => {
  const list = [];
  let n = 1;
  // 盤面の左右の外側
  for (let y = 0.3; y < BOARD_LEN - 0.3; y += 0.9) {
    [-1, 1].forEach((side) => {
      const r = seeded(n++);
      const x = side * (3.5 * SP + 1.05 + r * 0.7);
      list.push({ x, y: y + seeded(n++) * 0.4, kind: r > 0.82 ? "mount" : "tree", s: 0.8 + seeded(n++) * 0.5 });
    });
  }
  // 列と列のあいだ（つなぎのマスがない側）
  for (let row = 0; (row * 2 + 1) * SP < BOARD_LEN; row++) {
    for (let k = 1; k < 7; k++) {
      if (seeded(n++) < 0.45) continue;
      list.push({ x: (k - 3.5) * SP + (seeded(n++) - 0.5) * 0.6, y: (row * 2 + 1) * SP + (seeded(n++) - 0.5) * 0.4, kind: "tree", s: 0.7 + seeded(n++) * 0.4 });
    }
  }
  return list;
})();

// ---- 会話の場面（恋愛シミュレーションのような、ナレーションと人物の掛け合い） ----
// 場所の名前（背景の色は CSS の .sg-bg-<key>）
const PLACES = {
  school: "学校", park: "公園", festival: "お祭り", night: "夜の街", city: "街", home: "家",
  office: "会社", campus: "大学", sunset: "夕暮れ", sea: "海辺",
};
const SPOT_PLACE = { 水族館: "sea", 遊園地: "festival", 映画館: "night", 動物園: "park", 花火大会: "festival", カフェ: "city", 夜景の見える公園: "night", 海: "sea" };
const placeOfStage = (st) => ["park", "school", "school", "school", "campus", "office", "park"][st];
// 定期的に起こる季節のイベント（EVENT_EVERY ターンごとに順番に）
const EVENT_EVERY = 3;
const SEASONS = [
  { name: "お花見", place: "park", text: "桜が満開。町じゅうがお花見でにぎわっている。", talk: "桜、きれいだね。来年もいっしょに見られるかな", solo: "お花見の場所取りをがんばった" },
  { name: "夏祭り", place: "festival", text: "夜空に花火があがる。今夜は夏祭りだ。", talk: "浴衣、似合ってる？…なんてね", solo: "友だちと夏祭りで金魚すくいをした" },
  { name: "ハロウィン", place: "night", text: "かぼちゃのランタンが並ぶ。街はハロウィン一色。", talk: "トリック・オア・トリート！お菓子くれないといたずらするよ", solo: "仮装して友だちと街を歩いた" },
  { name: "クリスマス", place: "night", text: "イルミネーションが街を照らす。今夜はクリスマス。", talk: "メリークリスマス。プレゼント、気に入ってくれるといいな", solo: "家でケーキを食べた" },
  { name: "バレンタイン", place: "city", text: "甘い香りがただよう。今日はバレンタインデー。", talk: "これ…手作りなんだ。受け取ってくれる？", solo: "友だちとチョコを交換した" },
];
const MEET_TALK = [
  (n) => [[null, "角を曲がったところで、だれかとぶつかってしまった。"], ["you", `わっ、ごめんなさい！…あ、はじめまして。${n}っていいます`, "surprise"], ["me", "こちらこそごめんね。よろしく！"]],
  (n) => [[null, "落とし物を拾って声をかけると、相手がふり向いた。"], ["you", `あっ、それ私の！ありがとう。${n}です`], ["me", "どういたしまして。また会えるといいね"]],
  (n) => [[null, "となりの席の人と、ふと目が合った。"], ["you", `…その本、好きなの？私もなんだ。${n}だよ`], ["me", "ほんと！？話が合いそうだね"]],
];
const DATE_TALK = [
  ["今日すっごく楽しい！", "また来ようね"],
  ["ねえ、写真とろうよ", "いいよ、はい、チーズ！"],
  ["誘ってくれてありがとう", "こちらこそ、来てくれてうれしい"],
  ["あっ、あれ見て！", "ほんとだ、すごい！"],
];
const PAL = ["#ff8fab", "#7aa2ff", "#5cc8a8", "#ffb86b", "#b48cff", "#ff7a7a", "#6cc5e8"];
const HAIRS = ["#3b2a20", "#6b4a2b", "#1f1f2a", "#8a4b2a", "#c58b4a"];
const hashOf = (str) => [...str].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7) >>> 0;

// 会話の場面に出す人物の絵（胸から上。表情は smile・sad・surprise）
function portrait(c, mood) {
  const mouth =
    mood === "sad"
      ? `<path d="M52 88 Q60 82 68 88" fill="none" stroke="#7a3b2e" stroke-width="2.6" stroke-linecap="round"/>`
      : mood === "surprise"
        ? `<ellipse cx="60" cy="86" rx="4.5" ry="5.5" fill="#7a3b2e"/>`
        : `<path d="M51 83 Q60 92 69 83" fill="none" stroke="#7a3b2e" stroke-width="2.6" stroke-linecap="round"/>`;
  const brow = mood === "sad" ? `<path d="M40 52 L52 55 M80 52 L68 55" stroke="${c.hair}" stroke-width="2.6" stroke-linecap="round"/>` : "";
  return `<svg viewBox="0 0 120 160" aria-hidden="true">
    <path d="M8 162 C8 122 30 108 60 108 C90 108 112 122 112 162Z" fill="${c.color}"/>
    <path d="M44 110 L60 128 L76 110" fill="none" stroke="rgb(255 255 255 / .7)" stroke-width="3"/>
    <rect x="52" y="90" width="16" height="22" rx="6" fill="#f4cba8"/>
    <circle cx="60" cy="62" r="34" fill="#ffe2cc"/>
    <path d="M24 66 C20 26 44 16 60 16 C82 16 102 28 96 68 C92 48 80 38 62 38 C46 40 32 48 24 66Z" fill="${c.hair}"/>
    ${brow}
    <ellipse cx="47" cy="66" rx="4" ry="5.5" fill="#2a1d16"/><ellipse cx="73" cy="66" rx="4" ry="5.5" fill="#2a1d16"/>
    <circle cx="48.4" cy="64" r="1.5" fill="#fff"/><circle cx="74.4" cy="64" r="1.5" fill="#fff"/>
    <ellipse cx="39" cy="78" rx="6" ry="3.4" fill="#ff8fa3" opacity=".45"/><ellipse cx="81" cy="78" rx="6" ry="3.4" fill="#ff8fa3" opacity=".45"/>
    ${mouth}</svg>`;
}

const STOP = Symbol("stop");
let token = 0;

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
    return s && s.v === 2 && !s.done ? s : null;
  } catch {
    return null;
  }
}
const save = (s) => {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(s));
  } catch {}
};
const clear = () => {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {}
};

function newGame(total, humans) {
  const players = Array.from({ length: total }, (_, i) => ({
    name: i < humans ? (humans === 1 ? "あなた" : `プレイヤー${i + 1}`) : `CPU${i - humans + 1}`,
    cpu: i >= humans,
    color: COLORS[i],
    pos: 0,
    money: 5,
    route: "", // "univ"（大学に進学）か "job"（高校を出て就職）
    job: "",
    salary: 0,
    partners: [], // { name, love }（love は愛情の割合 0〜100）
    spouse: "",
    kids: [], // 子どもの成長（0 赤ちゃん・1 小学生・2 中学生・3 以上は社会人）
    cards: [pick(CARD_KEYS)],
    guard: false,
    rested: false,
    done: 0, // ゴールした順位
  }));
  return { v: 2, turn: 0, players, finished: 0, log: ["人生のスタート！"], done: false };
}

const stageOf = (p) => BOARD[p.pos].stage;
function stageLabel(p) {
  if (p.done) return `ゴール（${p.done} 位）`;
  const st = stageOf(p);
  if (st <= 3) return ["幼少期", "小学生", "中学生", "高校生"][st];
  if (st === 6) return "老後";
  if (!p.job) return p.route === "univ" ? "大学生" : "高校卒業";
  return p.job;
}
const income = (p) => (p.job ? p.salary : [1, 2, 3, 5, 8, 8, 8][stageOf(p)]);
const canDate = (p) => !p.done && !p.spouse && p.partners.length > 0 && stageOf(p) >= 2;
const canPropose = (p) => !p.done && !p.spouse && p.partners.length > 0 && stageOf(p) >= 4;
const isStop = (p, i) => BOARD[i].t === "R" || BOARD[i].t === "Z" || (BOARD[i].t === "G" && p.route === "univ" && !p.job);
function cardUsable(p, k, ts) {
  if (k === "date") return canDate(p);
  if (k === "ring") return canPropose(p) && !ts.proposed && !ts.ring;
  if (k === "express") return !ts.express;
  return true;
}

export default {
  id: "sugoroku",
  title: "人生すごろく",
  description: "会話の場面と季節のイベントで、学校・進路・恋愛・子育てを生きぬく 3D すごろく",
  icon: "dice",
  render(el) {
    const my = ++token;
    const alive = () => my === token && el.isConnected;
    const sleep = (ms) => new Promise((res, rej) => setTimeout(() => (alive() ? res() : rej(STOP)), ms));

    const saved = load();
    if (saved) {
      const p = saved.players[saved.turn];
      el.innerHTML = `<div class="card sg-setup">
        <p>前回のゲームが途中です（${esc(p.name)}の番・${esc(stageLabel(p))}）。</p>
        <div class="row-buttons"><button class="btn primary" data-a="resume">続きから</button><button class="btn" data-a="new">新しく始める</button></div>
      </div>`;
      el.querySelector(".row-buttons").addEventListener("click", (e) => {
        const b = e.target.closest("button");
        if (!b) return;
        if (b.dataset.a === "resume") play(saved);
        else {
          clear();
          setup();
        }
      });
      return;
    }
    setup();

    function setup() {
      const opt = { total: 4, humans: 1 };
      const seg = (key, items) =>
        `<div class="segmented" data-key="${key}">${items
          .map(([v, l]) => `<button data-v="${v}" class="${opt[key] === v ? "active" : ""}">${l}</button>`)
          .join("")}</div>`;
      const draw = () => {
        if (opt.humans > opt.total) opt.humans = opt.total;
        el.innerHTML = `<div class="card sg-setup">
          <div class="sg-hero"><b>人生すごろく</b><span>出会い・デート・プロポーズ・季節のイベントを、会話の場面で楽しむ人生の物語</span></div>
          <p class="muted small">生まれてから幼少期・小学校・中学校・高校と進み、高校の終わりに「大学に進学（学費がかかるが給料の高い仕事に就ける）」か「就職」かを選びます。中学生からは出会ったお相手とデートして愛情（%）を高められ、高校を卒業したら好きなときにプロポーズできます（愛情の % が成功する確率）。結婚すると出産マスで子どもが生まれ、子どもが働き始めると仕送りが届きます。アクションカードは 3 枚まで持てて、1 ターンに 1 枚使えます。${EVENT_EVERY} ターンごとにお花見や夏祭りなどの季節のイベントが起こります。全員がゴールしたとき、お金がいちばん多い人の勝ちです。</p>
          <b>人数</b>${seg("total", [[2, "2 人"], [3, "3 人"], [4, "4 人"]])}
          <b>人が遊ぶのは</b>${seg("humans", Array.from({ length: opt.total }, (_, i) => [i + 1, i === 0 ? "1 人（ほかは CPU）" : `${i + 1} 人`]))}
          <button class="btn primary block" id="sg-start">はじめる</button>
          <p class="hint">2 人以上で遊ぶときは、この端末を順番に回してください。</p>
        </div>`;
        el.querySelectorAll(".segmented").forEach((g) =>
          g.addEventListener("click", (e) => {
            const b = e.target.closest("button");
            if (!b) return;
            opt[g.dataset.key] = +b.dataset.v;
            draw();
          }),
        );
        el.querySelector("#sg-start").addEventListener("click", () => play(newGame(opt.total, opt.humans)));
      };
      draw();
    }

    function play(s) {
      el.innerHTML = `<div class="sg3-wrap"><canvas class="sg3-canvas" aria-label="すごろくの盤面"></canvas>
          <div class="sg3-hud" id="sg-hud"></div>
          <div class="sg3-tools"><button class="btn small" id="sg-view">全体を見る</button></div>
          <div class="sg-scene" id="sg-scene" aria-live="polite"></div></div>
        <p class="hint center">盤面はドラッグで回転、ホイールで拡大・縮小できます。</p>
        <div class="card sg-panel" id="sg-panel"></div>
        <div class="sg-players" id="sg-players"></div>
        <div class="card sg-log" id="sg-log"></div>`;
      const panel = el.querySelector("#sg-panel");
      const stageEl = el.querySelector("#sg-scene");
      const canvas = el.querySelector("canvas");
      const ctx = canvas.getContext("2d");

      // ---- 3D の描画 ----
      const cam = { yaw: 0.35, pitch: 0.92, dist: 9, tx: 0, ty: 0, overview: false };
      let anim = null; // { pi, from, to, t0, dur } 歩いているコマ
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      const dark = matchMedia("(prefers-color-scheme: dark)");

      el.querySelector("#sg-view").addEventListener("click", (e) => {
        cam.overview = !cam.overview;
        e.currentTarget.textContent = cam.overview ? "コマを追う" : "全体を見る";
      });
      let drag = null;
      canvas.addEventListener("pointerdown", (e) => {
        drag = { x: e.clientX, y: e.clientY };
        canvas.setPointerCapture(e.pointerId);
      });
      canvas.addEventListener("pointermove", (e) => {
        if (!drag) return;
        cam.yaw -= (e.clientX - drag.x) * 0.008;
        cam.pitch = Math.min(1.4, Math.max(0.45, cam.pitch + (e.clientY - drag.y) * 0.006));
        drag = { x: e.clientX, y: e.clientY };
      });
      const endDrag = () => (drag = null);
      canvas.addEventListener("pointerup", endDrag);
      canvas.addEventListener("pointercancel", endDrag);
      canvas.addEventListener(
        "wheel",
        (e) => {
          e.preventDefault();
          cam.dist = Math.min(28, Math.max(5, cam.dist * (e.deltaY > 0 ? 1.1 : 0.9)));
        },
        { passive: false },
      );

      // プレイヤーの今の位置（歩いている途中も含む）
      function playerXY(pi, now) {
        const [ox, oy] = OFFSETS[pi];
        if (anim && anim.pi === pi) {
          const t = Math.min(1, (now - anim.t0) / anim.dur);
          return [anim.from[0] + (anim.to[0] - anim.from[0]) * t + ox, anim.from[1] + (anim.to[1] - anim.from[1]) * t + oy, reduce ? 0 : Math.sin(Math.PI * t) * 0.45];
        }
        const [x, y] = tileXY(s.players[pi].pos);
        return [x + ox, y + oy, 0];
      }

      function frame(now) {
        if (!alive() || !canvas.isConnected) return;
        render(now);
        requestAnimationFrame(frame);
      }

      function render(now) {
        const dpr = window.devicePixelRatio || 1;
        const W = canvas.clientWidth || 320;
        const H = Math.round(Math.min(W * 0.8, 460));
        if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
          canvas.width = Math.round(W * dpr);
          canvas.height = Math.round(H * dpr);
          canvas.style.height = `${H}px`;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        // カメラ：見ているコマ（または盤面の中央）にゆっくり寄る
        const focus = anim ? anim.pi : s.turn;
        const [fx0, fy0] = cam.overview ? [0, BOARD_LEN / 2] : playerXY(focus, now);
        const wantDist = cam.overview ? Math.max(cam.dist, 22) : cam.dist;
        cam.tx += (fx0 - cam.tx) * 0.12;
        cam.ty += (fy0 - cam.ty) * 0.12;
        cam.cur = (cam.cur || wantDist) + (wantDist - (cam.cur || wantDist)) * 0.12;

        const cp = Math.cos(cam.pitch);
        const sp = Math.sin(cam.pitch);
        const f = [Math.sin(cam.yaw) * cp, Math.cos(cam.yaw) * cp, -sp];
        const C = [cam.tx - f[0] * cam.cur, cam.ty - f[1] * cam.cur, TILE_H - f[2] * cam.cur];
        const rl = Math.hypot(f[0], f[1]);
        const r = [f[1] / rl, -f[0] / rl, 0];
        const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
        const F = H * 1.15;
        const P = (x, y, z) => {
          const dx = x - C[0];
          const dy = y - C[1];
          const dz = z - C[2];
          const zc = dx * f[0] + dy * f[1] + dz * f[2];
          if (zc < 0.4) return null;
          return [W / 2 + ((dx * r[0] + dy * r[1] + dz * r[2]) * F) / zc, H / 2 - ((dx * u[0] + dy * u[1] + dz * u[2]) * F) / zc, zc];
        };
        const k = Math.max(0.2, sp); // 地面の円が楕円につぶれる割合

        const night = dark.matches;
        // 海
        const bg = ctx.createLinearGradient(0, 0, 0, H);
        if (night) {
          bg.addColorStop(0, "#0d1a33");
          bg.addColorStop(1, "#14305a");
        } else {
          bg.addColorStop(0, "#5fb4e8");
          bg.addColorStop(1, "#2f86c9");
        }
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, H);

        const items = [];
        const tileDepth = [];
        const poly = (pts, fill, stroke, lw = 1) => {
          ctx.beginPath();
          pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])));
          ctx.closePath();
          ctx.fillStyle = fill;
          ctx.fill();
          if (stroke) {
            ctx.strokeStyle = stroke;
            ctx.lineWidth = lw;
            ctx.stroke();
          }
        };

        // 地面に平らに描く形（カメラの後ろに回る部分は切り落とす）
        const NEAR = 0.45;
        const depthOf = (q) => (q[0] - C[0]) * f[0] + (q[1] - C[1]) * f[1] + (q[2] - C[2]) * f[2];
        const groundPoly = (pts, fill, scale) => {
          const cx = 0;
          const cy = BOARD_LEN / 2;
          const q3 = pts.map(([x, y]) => [cx + (x - cx) * scale, cy + (y - cy) * scale, 0]);
          const out = [];
          q3.forEach((a, i) => {
            const b = q3[(i + 1) % q3.length];
            const za = depthOf(a);
            const zb = depthOf(b);
            if (za >= NEAR) out.push(a);
            if (za >= NEAR !== zb >= NEAR) {
              const t = (NEAR - za) / (zb - za);
              out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0]);
            }
          });
          const proj = out.map((q) => P(q[0], q[1], q[2]));
          if (proj.length < 3 || proj.some((q) => !q)) return;
          poly(proj, fill);
        };
        // 島（砂浜と陸）
        groundPoly(ISLAND, night ? "#6b6248" : "#f1dfa6", 1.04);
        groundPoly(ISLAND, night ? "#24452c" : "#8fcf72", 0.98);

        // 線路：マスとマスを枕木とレールでつなぐ
        const line = (a, b, color, w) => {
          const pa = P(a[0], a[1], 0.01);
          const pb = P(b[0], b[1], 0.01);
          if (!pa || !pb) return;
          ctx.strokeStyle = color;
          ctx.lineWidth = Math.max(0.6, (w * F) / ((pa[2] + pb[2]) / 2));
          ctx.beginPath();
          ctx.moveTo(pa[0], pa[1]);
          ctx.lineTo(pb[0], pb[1]);
          ctx.stroke();
        };
        for (let i = 0; i < N - 1; i++) {
          const [x1, y1] = tileXY(i);
          const [x2, y2] = tileXY(i + 1);
          const len = Math.hypot(x2 - x1, y2 - y1);
          const nx = -(y2 - y1) / len;
          const ny = (x2 - x1) / len;
          for (let t = 0.1; t < len; t += 0.2) {
            const mx = x1 + ((x2 - x1) * t) / len;
            const my2 = y1 + ((y2 - y1) * t) / len;
            line([mx - nx * 0.19, my2 - ny * 0.19], [mx + nx * 0.19, my2 + ny * 0.19], night ? "#5b4632" : "#8a6440", 0.06);
          }
          [-0.11, 0.11].forEach((o) => line([x1 + nx * o, y1 + ny * o], [x2 + nx * o, y2 + ny * o], night ? "#9aa3ad" : "#6d7680", 0.03));
        }

        // 木と山（立っているものはコマやマスと前後を比べて描く）
        SCENERY.forEach((sc) => {
          const base = P(sc.x, sc.y, 0);
          if (!base) return;
          if (sc.kind === "tree") {
            const top = P(sc.x, sc.y, 0.55 * sc.s);
            if (!top) return;
            items.push({
              d: base[2],
              draw() {
                const rr = (0.2 * sc.s * F) / top[2];
                ctx.fillStyle = "rgba(0,0,0,.18)";
                ctx.beginPath();
                ctx.ellipse(base[0], base[1], rr, rr * k, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = "#7a5534";
                ctx.lineWidth = Math.max(1, rr * 0.3);
                ctx.beginPath();
                ctx.moveTo(base[0], base[1]);
                ctx.lineTo(top[0], top[1]);
                ctx.stroke();
                const g = ctx.createRadialGradient(top[0] - rr * 0.35, top[1] - rr * 0.4, rr * 0.1, top[0], top[1], rr);
                g.addColorStop(0, night ? "#4f8a4a" : "#7fd36a");
                g.addColorStop(1, night ? "#1d4a25" : "#2f8a3c");
                ctx.fillStyle = g;
                ctx.beginPath();
                ctx.arc(top[0], top[1], rr, 0, Math.PI * 2);
                ctx.fill();
              },
            });
          } else {
            const peak = P(sc.x, sc.y, 0.9 * sc.s);
            if (!peak) return;
            items.push({
              d: base[2],
              draw() {
                const w = (0.6 * sc.s * F) / base[2];
                const h = base[1] - peak[1];
                poly([[base[0] - w, base[1]], [peak[0], peak[1]], [base[0] + w, base[1]]], night ? "#4a5a4a" : "#6f9a5c");
                poly([[peak[0], peak[1]], [base[0] + w, base[1]], [peak[0], base[1]]], night ? "#3a473a" : "#57804a");
                poly([[peak[0] - w * 0.28, peak[1] + h * 0.28], [peak[0], peak[1]], [peak[0] + w * 0.28, peak[1] + h * 0.28], [peak[0], peak[1] + h * 0.22]], "#fbfbf7");
              },
            });
          }
        });

        // マス（厚みのある箱）
        BOARD.forEach((b, i) => {
          const [x, y] = tileXY(i);
          const c = P(x, y, TILE_H);
          tileDepth[i] = c ? c[2] : 1e9;
          if (!c) return;
          items.push({
            d: c[2],
            draw() {
              const h = 0.44;
              const xy = [[x - h, y - h], [x + h, y - h], [x + h, y + h], [x - h, y + h]];
              const bot = xy.map(([a, bb]) => P(a, bb, 0));
              const top = xy.map(([a, bb]) => P(a, bb, TILE_H));
              if (bot.some((q) => !q) || top.some((q) => !q)) return;
              const col = TYPES[b.t].color;
              const normals = [[0, -1], [1, 0], [0, 1], [-1, 0]];
              normals.forEach(([nx, ny], e) => {
                const mx = (xy[e][0] + xy[(e + 1) % 4][0]) / 2;
                const my2 = (xy[e][1] + xy[(e + 1) % 4][1]) / 2;
                if ((C[0] - mx) * nx + (C[1] - my2) * ny <= 0) return;
                poly([bot[e], bot[(e + 1) % 4], top[(e + 1) % 4], top[e]], shade(col, nx ? 0.62 : 0.76));
              });
              // 駅のように白いふちどりをつける
              poly(top, col, "#fff", Math.max(1, (0.05 * F) / c[2]));
              const fs = (0.22 * F) / c[2];
              if (fs >= 7) {
                ctx.font = `700 ${fs.toFixed(1)}px system-ui, sans-serif`;
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillStyle = TYPES[b.t].light ? "#fff" : "#3a3a3a";
                ctx.fillText(tileLabel(b), c[0], c[1]);
              }
            },
          });
          // 段階の始まりに立てる駅名標（白い板に色の帯、2 本の柱）
          if (b.first) {
            const base = P(x - 0.5, y - 0.5, 0);
            const topP = P(x - 0.5, y - 0.5, 1.25);
            if (base && topP)
              items.push({
                d: Math.min(base[2], c[2]) - 0.02,
                draw() {
                  const name = `${STAGES[b.stage].name}駅`;
                  const fs = Math.max(9, (0.3 * F) / topP[2]);
                  ctx.font = `800 ${fs.toFixed(1)}px system-ui, sans-serif`;
                  const tw = ctx.measureText(name).width + fs * 1.2;
                  const bh = fs * 1.9;
                  const bx = topP[0] - tw / 2;
                  const by = topP[1] - bh;
                  ctx.strokeStyle = "#5c6670";
                  ctx.lineWidth = Math.max(1.5, (0.05 * F) / base[2]);
                  ctx.beginPath();
                  ctx.moveTo(bx + tw * 0.2, topP[1]);
                  ctx.lineTo(base[0] - (topP[0] - bx - tw * 0.2), base[1]);
                  ctx.moveTo(bx + tw * 0.8, topP[1]);
                  ctx.lineTo(base[0] + (bx + tw * 0.8 - topP[0]), base[1]);
                  ctx.stroke();
                  ctx.fillStyle = "#fff";
                  ctx.strokeStyle = "#5c6670";
                  ctx.lineWidth = 1.5;
                  ctx.beginPath();
                  if (ctx.roundRect) ctx.roundRect(bx, by, tw, bh, fs * 0.25);
                  else ctx.rect(bx, by, tw, bh);
                  ctx.fill();
                  ctx.stroke();
                  ctx.fillStyle = "#2f7fd0";
                  ctx.fillRect(bx + 1, by + bh * 0.72, tw - 2, bh * 0.16);
                  ctx.fillStyle = "#1f2a36";
                  ctx.textAlign = "center";
                  ctx.textBaseline = "middle";
                  ctx.fillText(name, topP[0], by + bh * 0.38);
                },
              });
          }
          // ゴールの旗
          if (b.t === "Z") {
            const base = P(x + 0.3, y + 0.3, TILE_H);
            const topP = P(x + 0.3, y + 0.3, 1.7);
            const tip = P(x + 0.3 + 0.6 * r[0], y + 0.3 + 0.6 * r[1], 1.45);
            const low = P(x + 0.3, y + 0.3, 1.2);
            if (base && topP && tip && low)
              items.push({
                d: Math.min(base[2], c[2]) - 0.02,
                draw() {
                  ctx.strokeStyle = "#666";
                  ctx.lineWidth = 2;
                  ctx.beginPath();
                  ctx.moveTo(base[0], base[1]);
                  ctx.lineTo(topP[0], topP[1]);
                  ctx.stroke();
                  poly([topP, tip, low], "#e5484d");
                },
              });
          }
        });

        // 人（体は円すい台、頭は球。光が左上から当たっているように塗る）
        const figure = (x, y, z, size, body, hair, depthCap, marker) => {
          const pg = P(x, y, TILE_H);
          const pb = P(x, y, TILE_H + z);
          const pt = P(x, y, TILE_H + z + 0.42 * size);
          const ph = P(x, y, TILE_H + z + 0.6 * size);
          if (!pg || !pb || !pt || !ph) return;
          items.push({
            d: Math.min(pg[2], depthCap) - 0.05,
            draw() {
              const rb = (0.17 * size * F) / pb[2];
              const rt = (0.11 * size * F) / pt[2];
              const rh = (0.16 * size * F) / ph[2];
              const rs = ((0.2 * size * F) / pg[2]) * (1 - z * 0.8);
              ctx.fillStyle = "rgba(0,0,0,.25)";
              ctx.beginPath();
              ctx.ellipse(pg[0], pg[1], rs, rs * k, 0, 0, Math.PI * 2);
              ctx.fill();
              const g = ctx.createLinearGradient(pb[0] - rb, 0, pb[0] + rb, 0);
              g.addColorStop(0, tint(body, 0.4));
              g.addColorStop(0.45, body);
              g.addColorStop(1, shade(body, 0.5));
              ctx.beginPath();
              ctx.moveTo(pt[0] - rt, pt[1]);
              ctx.lineTo(pb[0] - rb, pb[1]);
              ctx.ellipse(pb[0], pb[1], rb, rb * k, 0, Math.PI, 0, true);
              ctx.lineTo(pt[0] + rt, pt[1]);
              ctx.closePath();
              ctx.fillStyle = g;
              ctx.fill();
              ctx.fillStyle = tint(body, 0.15);
              ctx.beginPath();
              ctx.ellipse(pt[0], pt[1], rt, rt * k, 0, 0, Math.PI * 2);
              ctx.fill();
              const hg = ctx.createRadialGradient(ph[0] - rh * 0.35, ph[1] - rh * 0.4, rh * 0.1, ph[0], ph[1], rh);
              hg.addColorStop(0, "#ffeedd");
              hg.addColorStop(1, "#d39a6e");
              ctx.fillStyle = hg;
              ctx.beginPath();
              ctx.arc(ph[0], ph[1], rh, 0, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = hair;
              ctx.beginPath();
              ctx.arc(ph[0], ph[1], rh * 1.04, Math.PI * 1.05, Math.PI * 1.95);
              ctx.quadraticCurveTo(ph[0], ph[1] - rh * 0.25, ph[0] - rh * 1.03, ph[1] - rh * 0.16);
              ctx.fill();
              if (marker) {
                const bob = reduce ? 0 : Math.sin(now / 220) * 3;
                const my2 = ph[1] - rh - 8 + bob;
                ctx.fillStyle = body;
                ctx.strokeStyle = "#fff";
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.moveTo(ph[0] - 6, my2 - 9);
                ctx.lineTo(ph[0] + 6, my2 - 9);
                ctx.lineTo(ph[0], my2);
                ctx.closePath();
                ctx.fill();
                ctx.stroke();
              }
            },
          });
        };

        s.players.forEach((p, pi) => {
          const [x, y, z] = playerXY(pi, now);
          const st = stageOf(p);
          const cap = anim && anim.pi === pi ? Math.min(tileDepth[p.pos] ?? 1e9, tileDepth[Math.max(0, p.pos - 1)] ?? 1e9) : tileDepth[p.pos] ?? 1e9;
          const hair = st === 6 ? "#c9c9c9" : "#3b2a20";
          figure(x, y, z, STAGES[st].size * 0.9, p.color, hair, cap, pi === s.turn && !s.done && !p.done);
          if (p.spouse) figure(x + 0.13, y + 0.1, z, 0.78, lightHex(p.color, 0.5), hair, cap, false);
          p.kids.forEach((age, ki) => {
            figure(x - 0.14 + ki * 0.09, y + 0.16, z, Math.min(0.6, 0.38 + age * 0.08), p.color, "#3b2a20", cap, false);
          });
        });

        items.sort((a, b) => b.d - a.d).forEach((it) => it.draw());
      }
      requestAnimationFrame(frame);

      // ---- 画面の文字の部分 ----
      const log = (msg) => {
        s.log.unshift(msg);
        s.log.length = Math.min(s.log.length, 8);
      };
      const who = (p) => `<b style="color:${p.color}">${esc(p.name)}</b>`;

      function drawUI() {
        const round = s.round || 0;
        const left = EVENT_EVERY - (round % EVENT_EVERY);
        const next = SEASONS[Math.floor(round / EVENT_EVERY) % SEASONS.length].name;
        el.querySelector("#sg-hud").innerHTML = `<span>${round + 1} ターン目</span><span>「${esc(next)}」まで あと ${left}</span>`;
        el.querySelector("#sg-players").innerHTML = s.players
          .map((p, i) => {
            const love = p.spouse
              ? `<div class="sg-love married">${heart}${esc(p.spouse)} と結婚</div>`
              : p.partners
                  .map(
                    (x) =>
                      `<div class="sg-love">${heart}<span>${esc(x.name)}</span><i><u style="width:${x.love}%"></u></i><b>${x.love}%</b></div>`,
                  )
                  .join("");
            const kids = p.kids.length
              ? `<div class="muted small">子ども ${p.kids.length} 人（働いている ${p.kids.filter((a) => a >= 3).length} 人）</div>`
              : "";
            const cards = p.cards.length ? `<div class="sg-cards">${p.cards.map((c) => `<span>${CARDS[c].name}</span>`).join("")}</div>` : "";
            return `<div class="card sg-player${i === s.turn && !s.done ? " active" : ""}" style="--pc:${p.color}">
              <div class="sg-player-head">${person(p.color)}<b>${esc(p.name)}</b><span class="${p.money < 0 ? "sg-debt" : ""}">${yen(p.money)}</span></div>
              <div class="muted small">${esc(stageLabel(p))}${p.job ? `・給料 ${yen(p.salary)}` : ""}</div>
              ${love}${kids}${cards}</div>`;
          })
          .join("");
        el.querySelector("#sg-log").innerHTML =
          `<div class="sg-log-title">できごと</div>` + s.log.map((m, i) => `<div class="sg-log-item${i ? " muted small" : ""}">${esc(m)}</div>`).join("");
      }

      function setPanel(html) {
        const p = s.players[s.turn];
        panel.style.setProperty("--pc", p.color);
        panel.innerHTML = `<div class="sg-head">${person(p.color)}<b>${esc(p.name)}</b><span class="muted small">${esc(STAGES[stageOf(p)].name)}・${esc(stageLabel(p))}</span></div>${html}`;
      }

      // ボタンを出して、押されたものの値を返す
      function choose(text, buttons) {
        setPanel(`<div class="sg-msg">${text}</div><div class="sg-actions">${buttons
          .map(
            ([v, l, primary, disabled]) =>
              `<button class="btn small${primary ? " primary" : ""}" data-v="${v}"${disabled ? " disabled" : ""}>${l}</button>`,
          )
          .join("")}</div>`);
        return new Promise((res) => {
          panel.querySelector(".sg-actions").addEventListener("click", (e) => {
            const b = e.target.closest("button");
            if (b && !b.disabled) res(b.dataset.v);
          });
        });
      }

      async function say(html, ms) {
        setPanel(`<div class="sg-msg">${html}</div>`);
        drawUI();
        await sleep(ms);
      }

      // ---- 会話の場面 ----
      // cast: 出てくる人物 { key, name, color, hair, side: "l" | "r" }
      // lines: [話す人の key（null ならナレーション）, せりふ, 表情]
      // 人の番では画面を押すと次へ、CPU の番（auto）は自動で進む。「スキップ」で場面を飛ばせる（飛ばしたら true を返す）
      const me = (p) => ({ key: "me", name: p.name, color: p.color, hair: stageOf(p) === 6 ? "#c9c9c9" : "#3b2a20", side: "l" });
      const other = (name) => {
        const h = hashOf(name);
        return { key: "you", name, color: PAL[h % PAL.length], hair: HAIRS[(h >> 3) % HAIRS.length], side: "r" };
      };
      const teacher = { key: "t", name: "先生", color: "#56606b", hair: "#4a4a4a", side: "r" };
      let tap = null;
      stageEl.addEventListener("click", (e) => {
        if (e.target instanceof Element && e.target.closest(".sg-skip")) stageEl.dataset.skip = "1";
        if (tap) tap();
      });
      async function scene(place, cast, lines, auto) {
        stageEl.dataset.skip = "";
        setPanel(`<div class="sg-msg muted small">${auto ? "会話が進んでいます…" : "盤面の会話の場面を押すと、次へ進みます"}</div>`);
        stageEl.className = `sg-scene show sg-bg-${place}`;
        stageEl.innerHTML = `<div class="sg-place">${esc(PLACES[place])}</div><button class="sg-skip" type="button">スキップ</button>
          <div class="sg-cast">${cast.map((c) => `<div class="sg-chara ${c.side}" data-k="${c.key}">${portrait(c)}</div>`).join("")}</div>
          <div class="sg-talk"><div class="sg-name"></div><div class="sg-text"></div><i class="sg-next" aria-hidden="true"></i></div>`;
        const talk = stageEl.querySelector(".sg-talk");
        const nameEl = stageEl.querySelector(".sg-name");
        const textEl = stageEl.querySelector(".sg-text");
        const skipped = () => stageEl.dataset.skip === "1";
        try {
          for (const [k, text, mood] of lines) {
            if (skipped()) break;
            const c = cast.find((x) => x.key === k);
            talk.classList.toggle("narr", !c);
            nameEl.textContent = c ? c.name : "ナレーション";
            nameEl.style.background = c ? c.color : "";
            stageEl.querySelectorAll(".sg-chara").forEach((ch) => {
              const on = !!c && ch.dataset.k === k;
              ch.classList.toggle("talking", on);
              ch.classList.toggle("dim", !!c && !on);
              if (on) ch.innerHTML = portrait(c, mood);
            });
            // 1 文字ずつ出す（押すと全部出る）
            let all = reduce;
            tap = () => (all = true);
            talk.classList.remove("ready");
            for (let i = 1; i <= text.length && !all && !skipped(); i++) {
              textEl.textContent = text.slice(0, i);
              await sleep(26);
            }
            textEl.textContent = text;
            talk.classList.add("ready");
            let hit = false;
            tap = () => (hit = true);
            const limit = auto ? 900 + text.length * 35 : Infinity;
            for (let t = 0; t < limit && !hit && !skipped(); t += 50) await sleep(50);
          }
        } finally {
          tap = null;
        }
        const sk = skipped();
        stageEl.className = "sg-scene";
        stageEl.innerHTML = "";
        return sk;
      }

      // 出会い：新しいお相手が加わる（quiet なら場面は出さない）
      async function meet(p, place, quiet) {
        const used = p.partners.map((x) => x.name);
        const name = pick(NAMES.filter((n) => !used.includes(n)));
        const love = 10 + rand(21);
        p.partners.push({ name, love });
        log(`${p.name}：${name}と出会った（愛情 ${love}%）`);
        drawUI();
        if (!quiet) await scene(place, [me(p), other(name)], [...pick(MEET_TALK)(name), [null, `${name}と出会った！（愛情 ${love}%）`]], p.cpu);
      }

      // 定期イベント（季節のイベント）：ゴールしていない全員に起こる
      async function seasonEvent() {
        const ev = SEASONS[(Math.floor((s.round || 0) / EVENT_EVERY) - 1) % SEASONS.length];
        const auto = s.players.every((p) => p.cpu || p.done);
        setPanel(`<div class="sg-msg"><span class="sg-badge">季節のイベント</span><b>${esc(ev.name)}</b></div>`);
        let skip = await scene(ev.place, [], [[null, `季節のイベント「${ev.name}」`], [null, ev.text]], auto);
        for (const p of s.players) {
          if (p.done) continue;
          const st = stageOf(p);
          const show = !skip;
          if (p.spouse) {
            p.money += 10;
            log(`${p.name}：${p.spouse}と${ev.name}を楽しんだ（家族の思い出 +${yen(10)}）`);
            drawUI();
            if (show)
              skip = await scene(ev.place, [me(p), other(p.spouse)], [
                ["you", ev.talk, "smile"],
                ["me", "うん、これからもずっといっしょにいようね", "smile"],
                [null, `${p.name}は${p.spouse}と${ev.name}を楽しんだ。（+${yen(10)}）`],
              ], p.cpu || auto);
          } else if (p.partners.length && st >= 2) {
            const x = p.partners.reduce((a, b) => (b.love > a.love ? b : a));
            const v = loveUp(p, x, 10);
            log(`${p.name}：${x.name}と${ev.name}。愛情 +10%（${v}%）`);
            drawUI();
            if (show)
              skip = await scene(ev.place, [me(p), other(x.name)], [
                ["you", ev.talk, "smile"],
                ["me", "……うれしい。ありがとう", "smile"],
                [null, `${x.name}との愛情 +10% → ${v}%`],
              ], p.cpu || auto);
          } else if (st >= 2 && rand(10) < 4) {
            await meet(p, ev.place, skip);
          } else {
            const v = STAGES[st].base;
            p.money += v;
            log(`${p.name}：${ev.solo}（+${yen(v)}）`);
          }
        }
        drawUI();
      }

      // お相手を選ぶ（人は選ぶ、CPU は愛情のいちばん高い人）。戻るなら null
      async function choosePartner(p, text) {
        if (p.cpu) return p.partners.reduce((a, b) => (b.love > a.love ? b : a));
        const v = await choose(text, [...p.partners.map((x, i) => [String(i), `${esc(x.name)}（${x.love}%）`]), ["back", "戻る"]]);
        if (!alive()) throw STOP;
        return v === "back" ? null : p.partners[+v];
      }

      async function roll(count) {
        let ns = [];
        for (let k = 0; k < 6; k++) {
          ns = Array.from({ length: count }, () => rand(6) + 1);
          setPanel(`<div class="sg-msg"><div class="sg-dice">${ns.map(die).join("")}</div></div>`);
          await sleep(80);
        }
        const n = ns.reduce((a, b) => a + b, 0);
        setPanel(`<div class="sg-msg"><div class="sg-dice">${ns.map(die).join("")}</div><div><b>${n}</b> マス進む</div></div>`);
        await sleep(450);
        return n;
      }

      function loveUp(p, x, add) {
        x.love = Math.min(100, x.love + add);
        return x.love;
      }

      async function date(p, x, cost) {
        const add = 10 + rand(16);
        p.money -= cost;
        const v = loveUp(p, x, add);
        const spot = pick(SPOTS);
        log(`${p.name}：${x.name}と${spot}でデート。愛情 +${add}%（${v}%）${cost ? ` -${yen(cost)}` : ""}`);
        drawUI();
        const [a, b] = pick(DATE_TALK);
        await scene(SPOT_PLACE[spot] || "city", [me(p), other(x.name)], [
          [null, `${p.name}と${x.name}は、${spot}にやってきた。`],
          ["you", a, "smile"],
          ["me", b, "smile"],
          [null, `愛情 +${add}% → ${v}%`],
        ], p.cpu);
      }

      async function propose(p, x, ts) {
        const chance = Math.min(95, x.love + ts.ring);
        ts.proposed = true;
        const cast = [me(p), other(x.name)];
        await scene("sunset", cast, [
          [null, `夕暮れの帰り道。${p.name}は立ち止まった。（成功する確率 ${chance}%）`],
          ["me", `${x.name}、これからもずっといっしょにいてほしい。結婚してください！`],
          ["you", "えっ……！", "surprise"],
        ], p.cpu);
        if (rand(100) < chance) {
          p.spouse = x.name;
          p.partners = [];
          p.money += 100;
          log(`${p.name}：${x.name}にプロポーズして成功！結婚した（ご祝儀 +${yen(100)}）`);
          drawUI();
          await scene("sunset", cast, [["you", "……はい。よろしくお願いします！", "smile"], [null, `ふたりは結婚した。ご祝儀 +${yen(100)}`]], p.cpu);
        } else {
          x.love = Math.max(0, x.love - 20);
          const gone = x.love === 0;
          if (gone) p.partners = p.partners.filter((y) => y !== x);
          log(`${p.name}：${x.name}へのプロポーズは失敗…${gone ? `${x.name}は去っていった` : `愛情 -20%（${x.love}%）`}`);
          drawUI();
          await scene("sunset", cast, [
            ["you", gone ? "ごめんなさい。もう会わないほうがいいと思う……" : "ごめんなさい……まだそこまでは考えられないの", "sad"],
            [null, gone ? `${x.name}は去っていった。` : `愛情 -20% → ${x.love}%`],
          ], p.cpu);
        }
      }

      // カードを使う。進むマスの数を返す（ぴったり券のとき）。使わなかったら -1
      async function useCard(p, key, ts) {
        let steps = 0;
        if (key === "exact") {
          if (p.cpu) steps = 6;
          else {
            const v = await choose(`<b>ぴったり券</b>：何マス進む？`, [...[1, 2, 3, 4, 5, 6].map((n) => [String(n), `${n} マス`]), ["back", "戻る"]]);
            if (!alive()) throw STOP;
            if (v === "back") return -1;
            steps = +v;
          }
        }
        let target = null;
        if (key === "date") {
          target = await choosePartner(p, `<b>デート券</b>：だれとデートする？`);
          if (!target) return -1;
        }
        p.cards.splice(p.cards.indexOf(key), 1);
        ts.card = true;
        const name = CARDS[key].name;
        if (key === "express") {
          ts.express = true;
          log(`${p.name}：${name}を使った（サイコロ 2 個）`);
          await say(`${who(p)} は <b>${name}</b> を使った<br>このターンはサイコロ 2 個`, 900);
        } else if (key === "exact") {
          log(`${p.name}：${name}で ${steps} マス進む`);
          await say(`${who(p)} は <b>${name}</b> で ${steps} マス進む`, 800);
        } else if (key === "date" && target) {
          const v = loveUp(p, target, 25);
          log(`${p.name}：${name}で${target.name}とデート。愛情 +25%（${v}%）`);
          await say(`${who(p)} は <b>${name}</b> で ${esc(target.name)} とデート<br>${heart} 愛情 +25% → <b>${v}%</b>`, 1200);
        } else if (key === "ring") {
          ts.ring = 30;
          log(`${p.name}：${name}を用意した（プロポーズ成功率 +30%）`);
          await say(`${who(p)} は <b>${name}</b> を用意した<br>このターンのプロポーズ成功率 +30%`, 1000);
        } else if (key === "bonus") {
          const v = income(p);
          p.money += v;
          log(`${p.name}：${name}で +${yen(v)}`);
          await say(`${who(p)} は <b>${name}</b> を使った<br>+${yen(v)}`, 1000);
        } else if (key === "guard") {
          p.guard = true;
          log(`${p.name}：${name}を持った`);
          await say(`${who(p)} は <b>${name}</b> を身につけた<br>次の「ピンチ」を 1 回ふせぐ`, 1000);
        }
        return steps;
      }

      // 番が来たら、何をするかを選ぶ。進むマスの数を返す（0 なら進まない）
      async function act(pi, ts) {
        const p = s.players[pi];
        const st = stageOf(p);
        const pay = p.job ? Math.round(p.salary / 4) : st >= 4 ? 15 : 8;
        const dcost = p.job ? 10 : 1;

        if (p.cpu) {
          await say(`${who(p)} の番`, 600);
          const best = p.partners.length ? p.partners.reduce((a, b) => (b.love > a.love ? b : a)) : null;
          if (p.cards.length && rand(10) < 6) {
            const key = p.cards.find(
              (c) => cardUsable(p, c, ts) && (c !== "ring" || (best && best.love >= 40)),
            );
            if (key) {
              const n = await useCard(p, key, ts);
              if (n > 0) return n;
            }
          }
          if (canPropose(p) && best && best.love + ts.ring >= 60) await propose(p, best, ts);
          if (!p.rested && canDate(p) && rand(10) < 3) {
            await date(p, p.partners.reduce((a, b) => (b.love < a.love ? b : a)), dcost);
            return 0;
          }
          if (!p.rested && st >= 3 && p.money < 0) {
            p.money += pay;
            log(`${p.name}：アルバイトで働いた。+${yen(pay)}`);
            await say(`${who(p)} はアルバイト<br><b>+${yen(pay)}</b>`, 900);
            return 0;
          }
          return roll(ts.express ? 2 : 1);
        }

        for (;;) {
          drawUI();
          const buttons = [
            ["roll", ts.express ? "サイコロ ×2" : "サイコロ", true],
          ];
          if (st >= 3) buttons.push(["work", `バイト +${yen(pay)}`, false, p.rested]);
          if (canDate(p)) buttons.push(["date", `デート${dcost ? ` -${yen(dcost)}` : ""}`, false, p.rested]);
          if (canPropose(p)) buttons.push(["propose", "プロポーズ", false, ts.proposed]);
          if (p.cards.length) buttons.push(["card", `カード（${p.cards.length}）`, false, ts.card]);
          const notes = [];
          if (p.rested) notes.push("進まない行動（バイト・デート）は 2 回続けてできません");
          if (ts.ring) notes.push("指輪を用意しています（成功率 +30%）");
          const a = await choose(
            `${who(p)} の番${notes.length ? `<div class="muted small">${notes.join("<br>")}</div>` : ""}`,
            buttons,
          );
          if (!alive()) throw STOP;
          if (a === "roll") return roll(ts.express ? 2 : 1);
          if (a === "work") {
            p.money += pay;
            log(`${p.name}：アルバイトで働いた。+${yen(pay)}`);
            await say(`${who(p)} はアルバイト<br><b>+${yen(pay)}</b>`, 900);
            return 0;
          }
          if (a === "date") {
            const x = await choosePartner(p, `だれとデートする？<div class="muted small">愛情が 10〜25% 上がります</div>`);
            if (!x) continue;
            await date(p, x, dcost);
            return 0;
          }
          if (a === "propose") {
            const x = await choosePartner(p, `だれにプロポーズする？<div class="muted small">愛情の % が成功する確率です${ts.ring ? "（指輪で +30%）" : ""}</div>`);
            if (!x) continue;
            await propose(p, x, ts);
            continue;
          }
          if (a === "card") {
            const v = await choose(
              `どのカードを使う？<div class="muted small">${p.cards.map((c) => `${CARDS[c].name}：${CARDS[c].text}`).join("<br>")}</div>`,
              [...p.cards.map((c, i) => [String(i), CARDS[c].name, false, !cardUsable(p, c, ts)]), ["back", "戻る"]],
            );
            if (v === "back") continue;
            const n = await useCard(p, p.cards[+v], ts);
            if (n > 0) return n;
          }
        }
      }

      function payday(p) {
        const v = income(p);
        p.money += v;
        log(`${p.name}：${p.job ? "給料日" : "お小遣い"} +${yen(v)}`);
      }

      async function move(pi, steps) {
        const p = s.players[pi];
        for (let k = 0; k < steps && p.pos < N - 1; k++) {
          const from = tileXY(p.pos);
          p.pos++;
          anim = { pi, from, to: tileXY(p.pos), t0: performance.now(), dur: 260 };
          await sleep(290);
          anim = null;
          const last = k === steps - 1;
          if (!last && BOARD[p.pos].t === "P") payday(p);
          if (!last && isStop(p, p.pos)) {
            await say(`${who(p)} は<b>${esc(tileLabel(BOARD[p.pos]))}</b>のマスで止まる`, 700);
            break;
          }
        }
        drawUI();
      }

      async function land(pi) {
        const p = s.players[pi];
        const b = BOARD[p.pos];
        const st = b.stage;
        const adult = st >= 4 ? 1 : 0;
        const amount = () => STAGES[st].base * (1 + rand(4));
        if (b.t === "P") {
          payday(p);
          await say(`${p.job ? "給料日" : "お小遣い"}<br><b>+${yen(income(p))}</b>`, 900);
        } else if (b.t === "+") {
          const v = amount();
          p.money += v;
          log(`${p.name}：${pick(PLUS[adult])}。+${yen(v)}`);
        } else if (b.t === "-") {
          if (p.guard) {
            p.guard = false;
            log(`${p.name}：お守りがピンチをふせいだ`);
          } else {
            const v = amount();
            p.money -= v;
            log(`${p.name}：${pick(MINUS[adult])}。-${yen(v)}`);
          }
        } else if (b.t === "E") {
          const [text, money, raise] = pick(EVENTS[st]);
          const m = text === "退職金が出た" && !p.job ? 0 : money;
          p.money += m;
          const up = raise && p.job ? raise : 0;
          p.salary += up;
          log(`${p.name}：${text}${m ? `（${m > 0 ? "+" : ""}${yen(m)}）` : ""}${up ? `。給料 +${yen(up)}` : ""}`);
        } else if (b.t === "M") {
          if (p.spouse) log(`${p.name}：新しい友だちができた`);
          else if (p.partners.length >= 3) log(`${p.name}：すてきな出会いがあったが、気になる人はもう 3 人いる`);
          else await meet(p, placeOfStage(st));
        } else if (b.t === "D") {
          if (p.spouse) log(`${p.name}：${p.spouse}と夫婦でデート。きずなが深まった`);
          else if (!p.partners.length) log(`${p.name}：ひとりで映画を見た`);
          else {
            const x = await choosePartner(p, `デートのマス！だれとデートする？<div class="muted small">お金はかかりません</div>`);
            if (x) await date(p, x, 0);
          }
        } else if (b.t === "C") {
          if (p.cards.length >= MAX_CARDS) log(`${p.name}：カードがいっぱいで受け取れなかった`);
          else {
            const c = pick(CARD_KEYS);
            p.cards.push(c);
            log(`${p.name}：カード「${CARDS[c].name}」を手に入れた`);
            await say(`カード <b>${CARDS[c].name}</b> を手に入れた<div class="muted small">${CARDS[c].text}</div>`, 1100);
          }
        } else if (b.t === "B") {
          if (p.spouse && p.kids.length < 4) {
            const twins = rand(6) === 0 && p.kids.length < 3;
            p.kids.push(0);
            if (twins) p.kids.push(0);
            p.money += 30;
            log(`${p.name}：${twins ? "ふたご" : "赤ちゃん"}が生まれた！お祝い +${yen(30)}`);
            drawUI();
            await scene("home", [me(p), other(p.spouse)], [
              [null, `${twins ? "ふたごの赤ちゃん" : "元気な赤ちゃん"}が生まれた！`],
              ["you", "見て、ちっちゃな手……", "smile"],
              ["me", "生まれてきてくれて、ありがとう", "smile"],
              [null, `お祝い +${yen(30)}`],
            ], p.cpu);
          } else if (p.spouse) log(`${p.name}：子どもたちとにぎやかに過ごした`);
          else {
            p.money -= 10;
            log(`${p.name}：親戚に赤ちゃんが生まれた。お祝いを包んだ -${yen(10)}`);
          }
        } else if (b.t === "R") {
          let v;
          await scene("school", [me(p), teacher], [
            [null, "高校 3 年の秋。進路相談の時間がやってきた。"],
            ["t", `${p.name}、そろそろ進路を決める時期だな。大学に進むか、働くか……`],
            ["me", "うーん……"],
          ], p.cpu);
          if (p.cpu) {
            v = rand(2) ? "univ" : "job";
            await say(`${who(p)} は進路を考えている…`, 800);
          } else
            v = await choose(`高校卒業！進路を選ぼう<div class="muted small">大学：学費 ${yen(TUITION)} がかかるが、卒業すると給料の高い仕事に就ける<br>就職：すぐに給料がもらえる</div>`, [
              ["univ", `大学に進学 -${yen(TUITION)}`, true],
              ["job", "就職する"],
            ]);
          if (!alive()) throw STOP;
          p.route = v;
          if (v === "univ") {
            p.money -= TUITION;
            log(`${p.name}：大学に進学した（学費 -${yen(TUITION)}）`);
            await say(`${who(p)} は<b>大学に進学</b>`, 1000);
          } else {
            const [job, salary] = pick(HS_JOBS);
            p.job = job;
            p.salary = salary;
            log(`${p.name}：${job}として就職した（給料 ${yen(salary)}）`);
            await say(`${who(p)} は<b>${esc(job)}</b>として就職<br>給料 ${yen(salary)}`, 1200);
          }
        } else if (b.t === "G") {
          if (p.route === "univ" && !p.job) {
            const [job, salary] = pick(UNIV_JOBS);
            p.job = job;
            p.salary = salary;
            log(`${p.name}：大学を卒業して${job}になった（給料 ${yen(salary)}）`);
            drawUI();
            await scene("campus", [me(p)], [
              [null, "卒業式。桜の花びらが舞っている。"],
              ["me", `春から${job}としてがんばるぞ！`, "smile"],
              [null, `${p.name}は${job}になった。給料 ${yen(salary)}`],
            ], p.cpu);
          } else if (p.job) {
            p.salary += 20;
            log(`${p.name}：仕事に慣れてきた。給料 +${yen(20)}`);
          }
        } else if (b.t === "Z") {
          p.done = ++s.finished;
          const bonus = GOAL_BONUS[p.done - 1] || 0;
          p.money += bonus;
          log(`${p.name}：${p.done} 位でゴール！ボーナス +${yen(bonus)}`);
          drawUI();
          await scene("sunset", p.spouse ? [me(p), other(p.spouse)] : [me(p)], [
            [null, "長い人生の旅が、ここでひとつの区切りを迎えた。"],
            ["me", p.spouse ? `${p.spouse}、いい人生だったね` : "いろいろあったけど、いい人生だった", "smile"],
            ...(p.spouse ? [["you", "うん。ほんとうに、ありがとう", "smile"]] : []),
            [null, `${p.name}は ${p.done} 位でゴール！ボーナス +${yen(bonus)}`],
          ], p.cpu);
        }
        drawUI();
      }

      // 子どもの成長と仕送り（自分の番のはじめに）
      async function growKids(p) {
        if (!p.kids.length) return;
        p.kids = p.kids.map((a) => a + 1);
        const working = p.kids.filter((a) => a >= 3).length;
        const fresh = p.kids.filter((a) => a === 3).length;
        if (fresh) log(`${p.name}：子どもが${fresh > 1 ? ` ${fresh} 人` : ""}就職した！これから仕送りが届く`);
        if (working) {
          const v = working * SENDING;
          p.money += v;
          log(`${p.name}：子どもから仕送り +${yen(v)}`);
          await say(`${fresh ? "子どもが就職した！<br>" : ""}子どもから仕送り <b>+${yen(v)}</b>`, 1000);
        }
      }

      function result() {
        clear();
        const order = [...s.players].sort((x, y) => y.money - x.money);
        panel.innerHTML = `<div class="sg-msg"><b>ゲーム終了！おつかれさまでした</b><ol class="sg-rank">${order
          .map(
            (p) =>
              `<li>${person(p.color)}<span class="sg-rank-name">${esc(p.name)}<small class="muted">${esc(p.job || "")}${p.spouse ? `・${esc(p.spouse)}と結婚` : ""}${p.kids.length ? `・子ども ${p.kids.length} 人` : ""}</small></span><span>${yen(p.money)}</span></li>`,
          )
          .join("")}</ol></div><div class="sg-actions"><button class="btn small primary" id="sg-again">もう一度遊ぶ</button></div>`;
        panel.querySelector("#sg-again").addEventListener("click", setup);
        drawUI();
      }

      async function loop() {
        try {
          while (!s.done) {
            const pi = s.turn;
            const p = s.players[pi];
            if (!p.done) {
              drawUI();
              await growKids(p);
              const ts = { card: false, proposed: false, express: false, ring: 0 };
              const n = await act(pi, ts);
              p.rested = n === 0;
              if (n > 0) {
                await move(pi, n);
                await land(pi);
              }
              drawUI();
              await sleep(p.cpu ? 800 : 400);
            }
            if (s.players.every((x) => x.done)) s.done = true;
            else {
              s.turn = (s.turn + 1) % s.players.length;
              // 全員の番が 1 回ずつ終わったら 1 ターン。EVENT_EVERY ターンごとに季節のイベント
              if (s.turn === 0) {
                s.round = (s.round || 0) + 1;
                if (s.round % EVENT_EVERY === 0) await seasonEvent();
              }
            }
            save(s);
          }
          result();
        } catch (e) {
          if (e !== STOP) throw e;
        }
      }

      save(s);
      drawUI();
      loop();
    }
  },
};
