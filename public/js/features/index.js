// メインタブに並ぶ機能（カード）の一覧。
// 新しい機能を足すときは、このフォルダにファイルを 1 つ作り（news.js を見本に）、ここに並べるだけでよい。
//   id:          URL（#/main/<id>）に使う英小文字
//   title:       カードの名前
//   description: カードの説明（1 行）
//   icon:        icons.js のアイコン名
//   render(el):  カードを押したときの画面を el に描く（async でもよい）
import news from "./news.js";
import sugoroku from "./sugoroku.js";
import chat from "./chat.js";

export const FEATURES = [news, sugoroku, chat];
