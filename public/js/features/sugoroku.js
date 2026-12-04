// 人生すごろく（鉄道の旅）：日本の駅をめぐりながら、お金をためて物件を買い、資産の多さを競うすごろく。
// ブラウザの中だけで完結する（サーバや外部とは通信しない）。続きは端末の localStorage に残す。
import { esc } from "../ui.js";

const SAVE_KEY = "minna-sugoroku-v1";
const COLORS = ["#e5484d", "#4f6bed", "#1f9d55", "#f08c00"];

// 盤面（時計回りの 1 周 24 マス）。city は駅（物件を買える）、plus は青、minus は赤、event は人生のできごと
const BOARD = [
  { type: "city", name: "東京", prop: "高層オフィス", price: 5000, rate: 6 },
  { type: "plus" },
  { type: "city", name: "横浜", prop: "中華料理店", price: 1500, rate: 10 },
  { type: "event" },
  { type: "city", name: "静岡", prop: "茶畑", price: 600, rate: 15 },
  { type: "city", name: "名古屋", prop: "自動車工場", price: 4000, rate: 8 },
  { type: "minus" },
  { type: "city", name: "京都", prop: "老舗旅館", price: 2500, rate: 9 },
  { type: "city", name: "大阪", prop: "たこ焼き屋", price: 300, rate: 30 },
  { type: "plus" },
  { type: "city", name: "神戸", prop: "洋菓子店", price: 1200, rate: 12 },
  { type: "event" },
  { type: "city", name: "広島", prop: "造船所", price: 3500, rate: 8 },
  { type: "city", name: "福岡", prop: "屋台通り", price: 800, rate: 18 },
  { type: "minus" },
  { type: "city", name: "鹿児島", prop: "焼酎蔵", price: 1000, rate: 14 },
  { type: "city", name: "那覇", prop: "リゾートホテル", price: 3000, rate: 10 },
  { type: "plus" },
  { type: "city", name: "高松", prop: "うどん屋", price: 400, rate: 25 },
  { type: "city", name: "金沢", prop: "金箔工房", price: 1800, rate: 11 },
  { type: "event" },
  { type: "city", name: "仙台", prop: "牛たん店", price: 900, rate: 16 },
  { type: "minus" },
  { type: "city", name: "札幌", prop: "ラーメン横丁", price: 2000, rate: 12 },
];
const N = BOARD.length;
const CITIES = BOARD.map((c, i) => (c.type === "city" ? i : -1)).filter((i) => i >= 0);

// 7×7 のまわり（24 マス）に並べる位置
function cellPos(i) {
  if (i <= 6) return [1, i + 1];
  if (i <= 12) return [i - 5, 7];
  if (i <= 18) return [7, 19 - i];
  return [25 - i, 1];
}

const PLUS = ["臨時ボーナスが出た", "ポイントがたまっていた", "落とし物を届けてお礼をもらった", "フリマで不用品が売れた"];
const MINUS = ["財布を落とした", "乗り過ごしてタクシーで戻った", "スマホの画面を割った", "急な修理代がかかった"];
const EVENTS = [
  { text: "就職祝いをもらった", money: 200 },
  { text: "結婚！ご祝儀が集まった", money: 500 },
  { text: "子どもが生まれた。にぎやかになった分、出費も増えた", money: -300 },
  { text: "宝くじが当たった", money: 1000 },
  { text: "車を買い替えた", money: -400 },
  { text: "昇進！年収が 100 万円上がった", salary: 100 },
  { text: "副業がうまくいった。年収が 50 万円上がった", salary: 50 },
  { text: "家族旅行に出かけた", money: -200 },
  { text: "急行に乗れた。もう一度サイコロを振れる", again: true },
  { text: "資格を取った。年収が 80 万円上がった", salary: 80 },
];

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

// 人の形のコマ（頭と体）。色はプレイヤーの色
function person(color, cls = "") {
  return `<svg class="sg-person${cls ? ` ${cls}` : ""}" viewBox="0 0 12 16" aria-hidden="true"><path d="M1.5 15.3C1.5 10 3.2 7.6 6 7.6s4.5 2.4 4.5 7.7z" fill="${color}" stroke="#fff" stroke-width="1"/><circle cx="6" cy="4" r="3" fill="${color}" stroke="#fff" stroke-width="1"/></svg>`;
}

const STOP = Symbol("stop");
let token = 0;

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
    return s && s.v === 1 && !s.done ? s : null;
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

function newGame(total, humans, years) {
  const players = Array.from({ length: total }, (_, i) => ({
    name: i < humans ? (humans === 1 ? "あなた" : `プレイヤー${i + 1}`) : `CPU${i - humans + 1}`,
    cpu: i >= humans,
    color: COLORS[i],
    pos: 0,
    money: 1000,
    salary: 300,
  }));
  return { v: 1, years, month: 0, turn: 0, players, owners: {}, dest: newDest(0), log: ["東京駅から出発！"], done: false };
}

function newDest(from) {
  let d;
  do d = pick(CITIES);
  while (d === from);
  return d;
}

const scale = (s) => 1 + Math.floor(s.month / 12) * 0.5;
const calMonth = (s) => ((s.month + 3) % 12) + 1;
const assets = (s, i) =>
  s.players[i].money + Object.entries(s.owners).reduce((sum, [c, o]) => (o === i ? sum + BOARD[+c].price : sum), 0);

export default {
  id: "sugoroku",
  title: "人生すごろく",
  description: "鉄道で日本をめぐり、物件を買って資産を競う",
  icon: "dice",
  render(el) {
    const my = ++token;
    const alive = () => my === token && el.isConnected;
    const sleep = (ms) =>
      new Promise((res, rej) => setTimeout(() => (alive() ? res() : rej(STOP)), ms));

    const saved = load();
    if (saved) {
      el.innerHTML = `<div class="card sg-setup">
        <p>前回のゲームが途中です（${Math.floor(saved.month / 12) + 1} 年目 ${calMonth(saved)} 月）。</p>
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
      const opt = { total: 4, humans: 1, years: 3 };
      const seg = (key, items) =>
        `<div class="segmented" data-key="${key}">${items
          .map(([v, l]) => `<button data-v="${v}" class="${opt[key] === v ? "active" : ""}">${l}</button>`)
          .join("")}</div>`;
      const draw = () => {
        if (opt.humans > opt.total) opt.humans = opt.total;
        el.innerHTML = `<div class="card sg-setup">
          <p class="muted small">自分の番には「サイコロ（1 個振る）」「急行（運賃を払ってサイコロ 2 個）」「歩く（1〜3 マスを選ぶ）」「バイト（進まずにお金をかせぐ）」から選んで日本の駅をめぐり、止まった駅の物件を買って、毎年 3 月の決算で収入を得ます。目的地にいちばんに着くとボーナス。期間が終わったときに資産（お金＋物件）がいちばん多い人の勝ちです。</p>
          <b>人数</b>${seg("total", [[2, "2 人"], [3, "3 人"], [4, "4 人"]])}
          <b>人が遊ぶのは</b>${seg("humans", Array.from({ length: opt.total }, (_, i) => [i + 1, i === 0 ? "1 人（ほかは CPU）" : `${i + 1} 人`]))}
          <b>期間</b>${seg("years", [[1, "1 年"], [3, "3 年"], [5, "5 年"]])}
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
        el.querySelector("#sg-start").addEventListener("click", () => play(newGame(opt.total, opt.humans, opt.years)));
      };
      draw();
    }

    function play(s) {
      el.innerHTML = `<div class="sg-board" id="sg-board"></div><div class="sg-players" id="sg-players"></div><div class="card sg-log" id="sg-log"></div>`;
      const boardEl = el.querySelector("#sg-board");
      boardEl.innerHTML =
        BOARD.map((c, i) => {
          const [r, col] = cellPos(i);
          const label = c.type === "city" ? esc(c.name) : c.type === "plus" ? "青" : c.type === "minus" ? "赤" : "イベント";
          return `<div class="sg-cell sg-${c.type}" data-i="${i}" style="grid-row:${r};grid-column:${col}"><span class="sg-name">${label}</span><span class="sg-tokens"></span></div>`;
        }).join("") + `<div class="sg-center" id="sg-center"></div>`;
      const center = el.querySelector("#sg-center");

      let moving = -1; // いま歩いているプレイヤー（コマを跳ねさせる）

      const log = (msg) => {
        s.log.unshift(msg);
        s.log.length = Math.min(s.log.length, 6);
      };

      function drawBoard() {
        boardEl.querySelectorAll(".sg-cell").forEach((cell) => {
          const i = +cell.dataset.i;
          const owner = s.owners[i];
          cell.classList.toggle("sg-dest", i === s.dest);
          cell.style.boxShadow = owner !== undefined ? `inset 0 -4px 0 ${s.players[owner].color}` : "";
          cell.querySelector(".sg-tokens").innerHTML = s.players
            .map((p, pi) => (p.pos === i ? person(p.color, pi === moving ? "sg-hop" : "") : ""))
            .join("");
        });
        el.querySelector("#sg-players").innerHTML = s.players
          .map((p, i) => {
            const n = Object.values(s.owners).filter((o) => o === i).length;
            return `<div class="card sg-player${i === s.turn && !s.done ? " active" : ""}">${person(p.color)}
              <b>${esc(p.name)}</b><span class="${p.money < 0 ? "sg-debt" : ""}">${yen(p.money)}</span>
              <span class="muted small">物件 ${n}・年収 ${yen(p.salary)}</span></div>`;
          })
          .join("");
        el.querySelector("#sg-log").innerHTML = s.log.map((m, i) => `<div class="${i ? "muted small" : ""}">${esc(m)}</div>`).join("");
      }

      function head() {
        const d = BOARD[s.dest];
        return `<div class="muted small">${Math.floor(s.month / 12) + 1} 年目 ${calMonth(s)} 月（全 ${s.years} 年）</div>
          <div class="sg-dest-label">目的地：<b>${esc(d.name)}</b></div>`;
      }

      function setCenter(html) {
        center.innerHTML = head() + html;
      }

      // ボタンを出して、押されたものの値を返す
      function choose(text, buttons) {
        setCenter(`<div class="sg-msg">${text}</div><div class="sg-actions">${buttons
          .map(
            ([v, l, primary, disabled]) =>
              `<button class="btn small${primary ? " primary" : ""}" data-v="${v}"${disabled ? " disabled" : ""}>${l}</button>`,
          )
          .join("")}</div>`);
        return new Promise((res) => {
          center.querySelector(".sg-actions").addEventListener("click", (e) => {
            const b = e.target.closest("button");
            if (b && !b.disabled) res(b.dataset.v);
          });
        });
      }

      // サイコロを count 個振って、合計の目を返す
      async function roll(count) {
        let ns = [];
        for (let k = 0; k < 6; k++) {
          ns = Array.from({ length: count }, () => rand(6) + 1);
          setCenter(`<div class="sg-msg"><div class="sg-dice">${ns.map(die).join("")}</div></div>`);
          await sleep(80);
        }
        const n = ns.reduce((a, b) => a + b, 0);
        setCenter(`<div class="sg-msg"><div class="sg-dice">${ns.map(die).join("")}</div><div><b>${n}</b> マス進む</div></div>`);
        await sleep(400);
        return n;
      }

      // 番が来たら、何をするかを選ぶ。進むマスの数を返す（0 なら進まない）
      async function act(pi) {
        const p = s.players[pi];
        const sc = scale(s);
        const fare = Math.round(100 * sc);
        const pay = Math.round(150 * sc);
        const dist = (s.dest - p.pos + N) % N;
        const who = `<b style="color:${p.color}">${esc(p.name)}</b>`;
        let a;
        let walk = 0;
        if (p.cpu) {
          if (dist >= 1 && dist <= 3) {
            a = "walk";
            walk = dist;
          } else if (p.money < 0) a = "work";
          else if (dist >= 8 && p.money >= fare + 300) a = "express";
          else a = "roll";
          setCenter(`<div class="sg-msg">${who} の番</div>`);
          await sleep(600);
        } else {
          for (;;) {
            a = await choose(`${who} の番<div class="muted small">目的地まで あと ${dist} マス</div>`, [
              ["roll", "サイコロ", true],
              ["express", `急行 -${yen(fare)}`, false, p.money < fare],
              ["walk", "歩く"],
              ["work", `バイト +${yen(pay)}`],
            ]);
            if (a !== "walk") break;
            const w = await choose(`${who} は何マス歩く？`, [["1", "1 マス"], ["2", "2 マス"], ["3", "3 マス"], ["back", "戻る"]]);
            if (w !== "back") {
              walk = +w;
              break;
            }
          }
        }
        if (!alive()) throw STOP;
        if (a === "express") {
          p.money -= fare;
          log(`${p.name}：急行に乗った（-${yen(fare)}）`);
          drawBoard();
          return roll(2);
        }
        if (a === "walk") {
          log(`${p.name}：${walk} マス歩いた`);
          setCenter(`<div class="sg-msg">${who} は <b>${walk}</b> マス歩く</div>`);
          await sleep(400);
          return walk;
        }
        if (a === "work") {
          p.money += pay;
          log(`${p.name}：アルバイトで働いた。+${yen(pay)}`);
          setCenter(`<div class="sg-msg">${who} はアルバイト<br><b>+${yen(pay)}</b></div>`);
          drawBoard();
          await sleep(900);
          return 0;
        }
        return roll(1);
      }

      async function move(pi, steps) {
        const p = s.players[pi];
        moving = pi;
        for (let k = 0; k < steps; k++) {
          p.pos = (p.pos + 1) % N;
          drawBoard();
          await sleep(220);
          if (p.pos === s.dest) {
            const bonus = Math.round(1000 * scale(s));
            p.money += bonus;
            log(`${p.name} が目的地の${BOARD[s.dest].name}にいちばんに到着！ボーナス ${yen(bonus)}`);
            s.dest = newDest(s.dest);
            drawBoard();
            setCenter(`<div class="sg-msg">目的地に到着！<br>ボーナス <b>${yen(bonus)}</b></div>`);
            await sleep(1100);
          }
        }
        moving = -1;
        drawBoard();
      }

      async function land(pi) {
        const p = s.players[pi];
        const c = BOARD[p.pos];
        const sc = scale(s);
        if (c.type === "plus") {
          const v = Math.round((100 + rand(5) * 50) * sc);
          p.money += v;
          log(`${p.name}：${pick(PLUS)}。+${yen(v)}`);
        } else if (c.type === "minus") {
          const v = Math.round((100 + rand(5) * 50) * sc);
          p.money -= v;
          log(`${p.name}：${pick(MINUS)}。-${yen(v)}`);
        } else if (c.type === "event") {
          const ev = pick(EVENTS);
          if (ev.money) p.money += Math.round(ev.money * sc);
          if (ev.salary) p.salary += ev.salary;
          log(`${p.name}：${ev.text}${ev.money ? `（${ev.money > 0 ? "+" : ""}${yen(Math.round(ev.money * sc))}）` : ""}`);
          if (ev.again) {
            drawBoard();
            return "again";
          }
        } else {
          const owner = s.owners[p.pos];
          if (owner === pi) log(`${p.name}：自分の${c.prop}を見回った（${c.name}）`);
          else if (owner !== undefined) log(`${p.name}：${c.name}に到着。${c.prop}は${s.players[owner].name}のもの`);
          else if (p.money < c.price) log(`${p.name}：${c.name}の${c.prop}（${yen(c.price)}）を買うお金が足りない`);
          else {
            const text = `${esc(c.name)}の<b>${esc(c.prop)}</b><br>${yen(c.price)}・毎年 ${yen((c.price * c.rate) / 100)} の収入`;
            const buy = p.cpu
              ? p.money - c.price >= 300
              : (await choose(`${text}<br>買いますか？`, [["yes", "買う", true], ["no", "見送る"]])) === "yes";
            if (!alive()) throw STOP;
            if (buy) {
              p.money -= c.price;
              s.owners[p.pos] = pi;
              log(`${p.name}：${c.name}の${c.prop}を ${yen(c.price)} で買った`);
            } else log(`${p.name}：${c.name}の${c.prop}は見送った`);
          }
        }
        drawBoard();
        return "";
      }

      function settle() {
        const lines = s.players.map((p, i) => {
          const income = Object.entries(s.owners).reduce(
            (sum, [c, o]) => (o === i ? sum + Math.round((BOARD[+c].price * BOARD[+c].rate) / 100) : sum),
            0,
          );
          p.money += income + p.salary;
          return `${p.name} +${yen(income + p.salary)}`;
        });
        log(`3 月の決算：${lines.join("・")}`);
      }

      function result() {
        clear();
        const order = s.players.map((p, i) => ({ p, a: assets(s, i) })).sort((x, y) => y.a - x.a);
        setCenter(`<div class="sg-msg"><b>ゲーム終了！</b><ol class="sg-rank">${order
          .map(({ p, a }) => `<li>${person(p.color)}${esc(p.name)}<span>${yen(a)}</span></li>`)
          .join("")}</ol></div><div class="sg-actions"><button class="btn small primary" id="sg-again">もう一度遊ぶ</button></div>`);
        center.querySelector(".muted").textContent = `${s.years} 年間おつかれさまでした`;
        center.querySelector("#sg-again").addEventListener("click", setup);
        drawBoard();
      }

      async function loop() {
        try {
          while (!s.done) {
            drawBoard();
            const pi = s.turn;
            const p = s.players[pi];
            let again = true;
            while (again) {
              const n = await act(pi);
              if (n > 0) {
                await move(pi, n);
                again = (await land(pi)) === "again";
              } else again = false;
              await sleep(p.cpu ? 900 : 500);
            }
            s.turn++;
            if (s.turn >= s.players.length) {
              s.turn = 0;
              if (calMonth(s) === 3) settle();
              s.month++;
              if (s.month >= s.years * 12) s.done = true;
            }
            save(s);
          }
          result();
        } catch (e) {
          if (e !== STOP) throw e;
        }
      }

      save(s);
      drawBoard();
      loop();
    }
  },
};
