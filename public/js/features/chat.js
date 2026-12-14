// おしゃべりトーク：LINE 風の画面で、男の子や女の子のキャラクターとおしゃべりできるゲーム。
// 相手はあなたの名前を呼んで、やさしく返事をしてくれる。返事は端末の中で決まった言葉から選ぶだけで、
// 外部のサービスやサーバとは通信しない。会話は端末の localStorage に残す。
import { esc } from "../ui.js";
import { icon } from "../icons.js";
import { session } from "../app.js";

const SAVE_KEY = "minna-chat-v1";
const MAX_MSGS = 120;

// 話し相手。tone で返事の言葉づかいを変える（gentle: おだやか、cheer: 元気）
const PARTNERS = [
  { id: "haruto", name: "はると", kind: "男の子", tone: "gentle", color: "#4f8bed", intro: "おだやかで聞き上手" },
  { id: "sota", name: "そうた", kind: "男の子", tone: "cheer", color: "#1f9d55", intro: "明るくて元気いっぱい" },
  { id: "yui", name: "ゆい", kind: "女の子", tone: "gentle", color: "#e0679b", intro: "やさしくて気づかい上手" },
  { id: "mio", name: "みお", kind: "女の子", tone: "cheer", color: "#f08c00", intro: "にぎやかで前向き" },
];
const SUFFIXES = [["さん", "さん"], ["くん", "くん"], ["ちゃん", "ちゃん"], ["", "呼び捨て"]];
const QUICK = ["おはよう", "疲れた〜", "今日たのしかった", "好きだよ", "ありがとう", "おやすみ"];

// 返事の決まり。上から順に言葉を探し、最初に当てはまったものから選ぶ。{n} は呼び名に置きかわる
const RULES = [
  { re: /おはよ|起きた/, gentle: ["おはよう、{n}。よく眠れた？", "{n}、おはよう。今日も{n}の声が聞けてうれしいな", "おはよう。無理せず、ゆっくりいこうね、{n}"], cheer: ["おはよー{n}！今日もがんばろ！", "{n}おはよう！朝から話せてテンション上がる！", "おっはよー！{n}の今日の予定は？"] },
  { re: /おやすみ|寝る|ねる|眠る/, gentle: ["おやすみ、{n}。いい夢見てね", "今日もおつかれさま。ゆっくり休んでね、{n}", "おやすみなさい。また明日話そうね、{n}"], cheer: ["おやすみ{n}！また明日ね！", "ちゃんとあったかくして寝てね、{n}！おやすみー", "おやすみ！夢で会えたらいいな、{n}"] },
  { re: /こんにち|こんばん|やっほ|はじめまして|ハロー|ただいま/, gentle: ["{n}、来てくれてうれしい。今日はどんな一日だった？", "おかえり、{n}。待ってたよ", "{n}だ。声をかけてくれてありがとう"], cheer: ["{n}だー！待ってたよ！", "やっほー{n}！なに話す？", "おかえり{n}！会いたかった！"] },
  { re: /疲れ|つかれ|しんど|眠い|ねむい|だるい/, gentle: ["{n}、今日もがんばったんだね。えらいよ", "無理しないでね。{n}が元気でいてくれるのがいちばん大事だから", "少し休もう？{n}のペースでいいんだよ"], cheer: ["おつかれさま{n}！よくがんばった！", "{n}がんばりすぎ！今日はあまいものでも食べてゆっくりしよ！", "えらい！{n}はほんとにがんばり屋さんだね"] },
  { re: /悲し|かなし|つらい|辛い|泣|落ち込|さみし|寂し|不安/, gentle: ["{n}、話してくれてありがとう。ここにいるからね", "つらかったね。{n}は一人じゃないよ", "よかったら、なにがあったか聞かせて？{n}の味方だから"], cheer: ["{n}、だいじょうぶ？いつでも話きくよ！", "{n}のこと、ぜったい応援してるからね", "元気が出るまで、いっしょにいるよ、{n}"] },
  { re: /嬉し|うれし|楽し|たのし|やった|最高|さいこう|できた/, gentle: ["{n}がうれしいと、わたしもうれしい", "よかったね、{n}。もっと聞かせて？", "{n}の楽しそうな話、大好きだよ"], cheer: ["やったじゃん{n}！すごい！", "えーいいな！{n}、よかったね！", "{n}が楽しいとこっちまで楽しくなる！"] },
  { re: /好き|すき|大好き|愛して/, gentle: ["…ありがとう。{n}にそう言ってもらえるの、すごくうれしい", "{n}のこと、大切に思ってるよ", "照れるな…。{n}といる時間が好きだよ"], cheer: ["えへへ、{n}に言われるとうれしい！", "{n}のこと、大好きだよ！", "ほんと！？{n}、ありがとう！"] },
  { re: /ありがと|感謝|サンキュ/, gentle: ["どういたしまして。{n}の役に立てたならうれしいな", "こちらこそ、いつもありがとう、{n}", "{n}はやさしいね"], cheer: ["どういたしまして！{n}のためならなんでも！", "こっちこそありがとう{n}！", "えへへ、{n}にお礼言われちゃった"] },
  { re: /ごはん|ご飯|食べ|おなか|お腹|ランチ|おやつ/, gentle: ["{n}はなにを食べたの？ちゃんと食べててえらいね", "いっしょにごはん食べられたらいいのにな、{n}", "おなかいっぱいになった？{n}"], cheer: ["なに食べたの{n}！？おいしそう！", "{n}、今度いっしょにおいしいもの食べに行こ！", "ごはん大事！{n}えらい！"] },
  { re: /仕事|学校|勉強|宿題|テスト|バイト|部活/, gentle: ["{n}、今日もおつかれさま。がんばってるの知ってるよ", "大変だったね。終わったらゆっくりしようね、{n}", "{n}ならきっとだいじょうぶ"], cheer: ["{n}ファイト！応援してる！", "終わったらいっぱい話そうね、{n}！", "{n}ならよゆうだよ！"] },
  { re: /雨|晴れ|暑い|あつい|寒い|さむい|天気|雪/, gentle: ["体調くずさないようにね、{n}", "{n}のいるところはどんな空？", "こんな日は{n}とのんびりしたいな"], cheer: ["{n}、かぜひかないでね！", "天気なんて関係ない！{n}と話せたら毎日晴れ！", "{n}、いっしょにおでかけしたいな！"] },
  { re: /名前|なまえ|呼んで/, gentle: ["{n}。…呼んでみた", "{n}って呼ぶの、好きだな", "何回でも呼ぶよ、{n}"], cheer: ["{n}！{n}！…えへへ", "{n}ー！呼んだよ！", "{n}って、いい名前だよね！"] },
  { re: /会いた|あいた|ひま|暇/, gentle: ["わたしも{n}に会いたいな", "{n}が話しかけてくれるの、いつも待ってるよ", "じゃあ、もう少しおしゃべりしよう、{n}"], cheer: ["ぼくも！{n}に会いたい！", "{n}ひまなの？じゃあいっぱい話そ！", "{n}と話すの、いちばん楽しい！"] },
];
const QUESTION = { gentle: ["うーん、{n}はどう思う？", "いい質問だね。{n}と同じがいいな", "{n}が気になるなら、いっしょに考えよう"], cheer: ["えーなんだろ！{n}はどう思う？", "{n}と同じかも！", "それ気になる！{n}、教えて！"] };
const OTHER = {
  gentle: ["そうなんだ。もっと聞かせて、{n}", "うんうん。{n}の話、ちゃんと聞いてるよ", "{n}と話してると、落ち着くな", "なるほど。{n}らしいね", "{n}、話しかけてくれてありがとう"],
  cheer: ["へー！それでそれで？{n}！", "{n}の話おもしろい！", "わかるー！{n}とは気が合うね！", "そうなんだ！{n}もっと教えて！", "{n}と話すの、ほんと楽しい！"],
};
// 「ぼく」「わたし」をキャラクターに合わせる
const firstPerson = (p) => (p.kind === "男の子" ? "ぼく" : "わたし");

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
    if (s && typeof s === "object" && s.chats) return s;
  } catch {
    /* 壊れていたら最初から */
  }
  return null;
}
function save(s) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(s));
  } catch {
    /* 保存できなくても会話は続ける */
  }
}

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const callName = (s) => `${s.name}${s.suffix}`;
const hhmm = (t) => {
  const d = new Date(t);
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
};
const LEVELS = [[0, "はじめまして"], [10, "知り合い"], [30, "なかよし"], [60, "大切な人"], [90, "いちばんの人"]];
const levelOf = (love) => LEVELS.filter(([v]) => love >= v).pop()[1];

function replyFor(p, s, text) {
  const n = callName(s);
  const fix = (t) => t.replace(/ぼく|わたし/g, firstPerson(p)).replace(/\{n\}/g, n);
  const rule = RULES.find((r) => r.re.test(text));
  if (rule) return fix(pick(rule[p.tone]));
  if (/[?？]$/.test(text.trim())) return fix(pick(QUESTION[p.tone]));
  return fix(pick(OTHER[p.tone]));
}

function greeting(p, s) {
  const h = new Date().getHours();
  const n = callName(s);
  const g = p.tone === "gentle";
  if (h < 5 || h >= 22) return g ? `${n}、まだ起きてたんだ。夜ふかしはほどほどにね` : `${n}！夜ふかしさんだね！`;
  if (h < 11) return g ? `おはよう、${n}。今日もいい日になりますように` : `${n}おはよー！今日もよろしく！`;
  if (h < 17) return g ? `${n}、こんにちは。来てくれてうれしいな` : `やっほー${n}！待ってたよ！`;
  return g ? `${n}、こんばんは。今日もおつかれさま` : `${n}、おかえりー！今日どうだった？`;
}

const avatar = (p, size = 40) =>
  `<span class="ct-avatar" style="background:${p.color};width:${size}px;height:${size}px;font-size:${Math.round(size * 0.45)}px">${esc(p.name[0])}</span>`;

export default {
  id: "chat",
  title: "おしゃべりトーク",
  description: "あなたの名前を呼んでくれる相手とチャット",
  icon: "chat",
  render(el) {
    let state = load();

    const setup = () => {
      const def = state?.name || session.user?.display_name || "";
      const suf = state ? state.suffix : "さん";
      el.innerHTML = `
        <div class="card form ct-setup">
          <label>呼んでほしい名前
            <input id="ct-name" maxlength="12" value="${esc(def)}" placeholder="例：ゆうき" autocomplete="off">
          </label>
          <b>呼び方</b>
          <div class="segmented" id="ct-suffix">${SUFFIXES.map(([v, l]) => `<button type="button" data-v="${v}" class="${v === suf ? "active" : ""}">${l}</button>`).join("")}</div>
          <button class="btn primary block" id="ct-ok">はじめる</button>
        </div>
        <p class="hint center">相手は端末の中だけで動くキャラクターです。会話はこの端末にだけ残り、外には送られません。</p>`;
      let suffix = suf;
      el.querySelector("#ct-suffix").addEventListener("click", (e) => {
        const b = /** @type {HTMLElement} */ (e.target).closest("button");
        if (!b) return;
        suffix = b.dataset.v || "";
        el.querySelectorAll("#ct-suffix button").forEach((x) => x.classList.toggle("active", x === b));
      });
      el.querySelector("#ct-ok").addEventListener("click", () => {
        const name = /** @type {HTMLInputElement} */ (el.querySelector("#ct-name")).value.trim().slice(0, 12);
        if (!name) {
          el.querySelector("#ct-name").focus();
          return;
        }
        state = { name, suffix, chats: state?.chats || {} };
        save(state);
        list();
      });
    };

    const list = () => {
      el.innerHTML = `
        <div class="ct-me card">
          <span>あなたの呼ばれ方：<b>${esc(callName(state))}</b></span>
          <button class="btn small" id="ct-edit">変える</button>
        </div>
        <div class="list ct-list">
          ${PARTNERS.map((p) => {
            const c = state.chats[p.id];
            const last = c?.msgs?.[c.msgs.length - 1];
            return `<button class="card ct-row" data-id="${p.id}">
              ${avatar(p, 48)}
              <span class="ct-row-main">
                <b>${esc(p.name)}</b> <span class="muted small">${esc(p.kind)}・${esc(p.intro)}</span>
                <span class="ct-row-last muted small">${last ? esc(last.text) : "タップしておしゃべりをはじめよう"}</span>
              </span>
              ${last ? `<span class="muted small">${hhmm(last.t)}</span>` : ""}
            </button>`;
          }).join("")}
        </div>
        <p class="hint center">相手は端末の中だけで動くキャラクターです。会話はこの端末にだけ残り、外には送られません。</p>`;
      el.querySelector("#ct-edit").addEventListener("click", setup);
      el.querySelector(".ct-list").addEventListener("click", (e) => {
        const b = /** @type {HTMLElement} */ (e.target).closest(".ct-row");
        if (b) room(PARTNERS.find((p) => p.id === b.dataset.id));
      });
    };

    const room = (p) => {
      const chat = (state.chats[p.id] ||= { msgs: [], love: 0 });
      let waiting = 0;
      el.innerHTML = `
        <div class="ct-room">
          <div class="ct-head">
            <button class="ct-back" aria-label="一覧へ">${icon("back")}</button>
            ${avatar(p, 32)}
            <b>${esc(p.name)}</b>
            <span class="ct-love">${icon("heart", { size: 16, filled: true })}<span id="ct-level"></span></span>
          </div>
          <div class="ct-log" id="ct-log"></div>
          <div class="chips ct-quick">${QUICK.map((q) => `<button type="button">${esc(q)}</button>`).join("")}</div>
          <form class="ct-form" id="ct-form">
            <input id="ct-input" maxlength="100" placeholder="メッセージを入力" autocomplete="off" enterkeyhint="send">
            <button class="btn primary" type="submit">送信</button>
          </form>
          <button class="btn small danger ct-clear" id="ct-clear">この会話を消す</button>
        </div>`;
      const log = el.querySelector("#ct-log");
      const input = /** @type {HTMLInputElement} */ (el.querySelector("#ct-input"));

      const draw = () => {
        let day = "";
        log.innerHTML = chat.msgs
          .map((m, i) => {
            const d = new Date(m.t).toLocaleDateString("ja-JP", { month: "long", day: "numeric", weekday: "short" });
            const sep = d !== day ? `<div class="ct-day">${esc((day = d))}</div>` : "";
            const read = m.from === "me" && chat.msgs.slice(i + 1).some((x) => x.from === "you");
            return `${sep}<div class="ct-msg ${m.from === "me" ? "me" : "you"}">
              ${m.from === "you" ? avatar(p, 32) : ""}
              <div class="ct-bubble">${esc(m.text)}</div>
              <span class="ct-time">${read ? "既読<br>" : ""}${hhmm(m.t)}</span>
            </div>`;
          })
          .join("") +
          (waiting ? `<div class="ct-msg you">${avatar(p, 32)}<div class="ct-bubble ct-typing"><i></i><i></i><i></i></div></div>` : "");
        el.querySelector("#ct-level").textContent = levelOf(chat.love);
        log.scrollTop = log.scrollHeight;
      };
      const push = (from, text) => {
        chat.msgs.push({ from, text, t: Date.now() });
        if (chat.msgs.length > MAX_MSGS) chat.msgs.splice(0, chat.msgs.length - MAX_MSGS);
        save(state);
      };
      const answer = (text, delay) => {
        waiting++;
        draw();
        setTimeout(() => {
          waiting--;
          push("you", text);
          if (log.isConnected) draw();
        }, delay);
      };
      const send = (text) => {
        text = text.trim().slice(0, 100);
        if (!text) return;
        push("me", text);
        chat.love = Math.min(100, chat.love + 1);
        save(state);
        answer(replyFor(p, state, text), 700 + Math.random() * 900);
      };

      el.querySelector(".ct-back").addEventListener("click", list);
      el.querySelector("#ct-form").addEventListener("submit", (e) => {
        e.preventDefault();
        send(input.value);
        input.value = "";
      });
      el.querySelector(".ct-quick").addEventListener("click", (e) => {
        const b = /** @type {HTMLElement} */ (e.target).closest("button");
        if (b) send(b.textContent || "");
      });
      el.querySelector("#ct-clear").addEventListener("click", () => {
        if (!confirm(`${p.name}との会話を消しますか？`)) return;
        delete state.chats[p.id];
        save(state);
        room(p);
      });

      draw();
      // しばらくぶりに開いたら、相手から声をかけてくれる
      const last = chat.msgs[chat.msgs.length - 1];
      if (!last || Date.now() - last.t > 3 * 60 * 60 * 1000) answer(greeting(p, state), 600);
    };

    if (state?.name) list();
    else setup();
  },
};
