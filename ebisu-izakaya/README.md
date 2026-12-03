# 恵比寿 居酒屋ガチャ

恵比寿駅のまわりの居酒屋から、ランダムで5件えらぶ静的サイト。
ジャンル（すべて・肉・魚・焼き鳥・大衆・和食・日本酒）をえらんでまわせる。
「📍 現在地からの距離を出す」で、ブラウザの位置情報から各店までの直線距離と徒歩の目安を出し、近い順に並べる（位置はブラウザの中だけで使い、どこにも送らない）。

- 公開先: https://kazuya83.github.io/DevelopingAnAppTogether/ （`gh-pages` ブランチ）
- お店のデータ: OpenStreetMap（© OpenStreetMap contributors, ODbL）＋ `extra_shops.json`（OSM に少ない焼き鳥・大衆系を Web のまとめ記事から手で足したもの）

## データの作り直し

```sh
curl -s --data-urlencode "data@overpass-query.txt"       https://overpass-api.de/api/interpreter -o raw.json
curl -s --data-urlencode "data@overpass-query-extra.txt" https://overpass-api.de/api/interpreter -o raw-extra.json
python3 build_shops.py raw.json raw-extra.json   # shops.json ができる
```

居酒屋として使うお店とそのジャンルは `build_shops.py` の `PICKS`（OSM の店）と `extra_shops.json`（手で足した店）で決めている。1店に複数のジャンルを付けられる。

`extra_shops.json` の店は `address` から国土地理院の住所検索 API で座標を出して `lat`/`lon` を書き戻す。

更新して公開するときは `index.html` の `?v=` と `app.js` の `shops.json?v=` の数字を上げる（GitHub Pages は10分キャッシュされるため）。
