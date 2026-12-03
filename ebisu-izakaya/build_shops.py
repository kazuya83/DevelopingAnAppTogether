"""Overpass の結果（raw.json）から、居酒屋として使うお店だけを shops.json にする。
使い方: curl -s --data-urlencode "data@overpass-query.txt" https://overpass-api.de/api/interpreter -o raw.json
        python3 build_shops.py raw.json
"""
import json, sys, datetime

# OSM の ID → 表示するジャンル（居酒屋として行けるお店だけを手で選んだもの）
PICKS = {
    "n2376706575": "蕎麦居酒屋",
    "n2386194729": "ちゃんこ鍋",
    "n3165089820": "もつ鍋",
    "n3307021783": "大衆居酒屋",
    "n3307031140": "焼鳥",
    "n3529237854": "居酒屋",
    "n4028237714": "居酒屋",
    "n4344032282": "炉端焼き",
    "n4346723896": "和食・居酒屋",
    "n4438452791": "立ち飲み",
    "n5199462908": "魚・日本酒",
    "n4663566841": "横丁（はしご酒）",
    "n6380223885": "魚・日本酒",
    "n10956836442": "沖縄料理",
    "n6261090626": "沖縄料理",
    "n11248255715": "魚料理",
    "n13468339501": "炉端焼き・割烹",
    "n6385845938": "餃子酒場",
    "n2376705438": "餃子酒場",
    "n4761168727": "日本酒バー",
    "n12259937936": "梅干しサワー",
    "n5454328821": "肉寿司（横丁）",
    "n4346714044": "蕎麦・日本酒",
    "n3888607528": "和食・日本酒",
}

data = json.load(open(sys.argv[1]))
shops = []
for x in data["elements"]:
    key = x["type"][0] + str(x["id"])
    if key not in PICKS:
        continue
    t = x["tags"]
    shops.append({
        "id": key,
        "name": t["name"],
        "genre": PICKS[key],
        "website": t.get("website") or t.get("contact:website"),
        "lat": x.get("lat") or x.get("center", {}).get("lat"),
        "lon": x.get("lon") or x.get("center", {}).get("lon"),
    })
missing = set(PICKS) - {s["id"] for s in shops}
if missing:
    print("見つからなかった ID:", missing, file=sys.stderr)
shops.sort(key=lambda s: s["name"])
json.dump({"fetchedAt": datetime.date.today().isoformat(), "shops": shops},
          open("shops.json", "w"), ensure_ascii=False, indent=1)
print(len(shops), "件")
