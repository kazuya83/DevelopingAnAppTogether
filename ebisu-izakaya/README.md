# 恵比寿 居酒屋ガチャ

恵比寿駅のまわり（半径約800m）の居酒屋から、ランダムで5件えらぶ静的サイト。

- 公開先: https://kazuya83.github.io/DevelopingAnAppTogether/ （`gh-pages` ブランチ）
- お店のデータ: OpenStreetMap（© OpenStreetMap contributors, ODbL）

## データの作り直し

```sh
curl -s --data-urlencode "data@overpass-query.txt" https://overpass-api.de/api/interpreter -o raw.json
python3 build_shops.py raw.json   # shops.json ができる
```

居酒屋として使うお店は `build_shops.py` の `PICKS` で手で選んでいる。
