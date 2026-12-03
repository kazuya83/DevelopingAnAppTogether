"""お店のデータ shops.json を作る。

1. OpenStreetMap（Overpass API）から恵比寿駅まわりの飲食店を取る
   curl -s --data-urlencode "data@overpass-query.txt"       https://overpass-api.de/api/interpreter -o raw.json
   curl -s --data-urlencode "data@overpass-query-extra.txt" https://overpass-api.de/api/interpreter -o raw-extra.json
2. python3 build_shops.py raw.json raw-extra.json

OSM の中から居酒屋として使うお店を PICKS で手で選び、OSM に載っていないお店
（焼き鳥・大衆系。Web のまとめ記事で見つけたもの）を extra_shops.json で足す。
"""
import json, sys, datetime

CATEGORIES = ["肉", "魚", "焼き鳥", "大衆", "和食・日本酒"]

# OSM の ID → (表示するジャンル, ガチャのジャンル)
PICKS = {
    # 肉
    "n3165089820": ("もつ鍋", ["肉"]),
    "n5454328821": ("肉寿司（横丁）", ["肉", "大衆"]),
    "n2376706831": ("焼肉", ["肉"]),
    "n4028237712": ("焼肉", ["肉"]),
    "n4346701064": ("焼肉", ["肉"]),
    "n4346709069": ("焼肉", ["肉"]),
    "n5199462906": ("牛タン", ["肉"]),
    "n14404862105": ("ジンギスカン", ["肉"]),
    # 魚
    "n5199462908": ("魚・日本酒", ["魚", "和食・日本酒"]),
    "n6380223885": ("魚・日本酒", ["魚"]),
    "n11248255715": ("魚料理", ["魚"]),
    "n13468339501": ("炉端焼き・割烹", ["魚", "和食・日本酒"]),
    "n4344032282": ("炉端焼き", ["魚"]),
    "n10956836442": ("沖縄料理", ["魚", "大衆"]),
    "n6261090626": ("沖縄料理", ["大衆"]),
    # 焼き鳥
    "n3307031140": ("焼鳥", ["焼き鳥", "大衆"]),
    # 大衆
    "n3307021783": ("大衆居酒屋", ["大衆"]),
    "n3529237854": ("居酒屋", ["大衆"]),
    "n4028237714": ("居酒屋", ["大衆"]),
    "n4438452791": ("立ち飲み", ["大衆"]),
    "n4663566841": ("横丁（はしご酒）", ["大衆", "肉", "魚"]),
    "n6385845938": ("餃子酒場", ["大衆"]),
    "n2376705438": ("餃子酒場", ["大衆"]),
    "n12259937936": ("梅干しサワー", ["大衆"]),
    "n8639564117": ("串カツ", ["大衆", "肉"]),
    # 和食・日本酒
    "n2376706575": ("蕎麦居酒屋", ["和食・日本酒"]),
    "n2386194729": ("ちゃんこ鍋", ["和食・日本酒", "肉"]),
    "n4346723896": ("和食・居酒屋", ["和食・日本酒"]),
    "n4346714044": ("蕎麦・日本酒", ["和食・日本酒"]),
    "n3888607528": ("和食・日本酒", ["和食・日本酒"]),
    "n4761168727": ("日本酒バー", ["和食・日本酒"]),
}

elements = {}
for path in sys.argv[1:]:
    for x in json.load(open(path))["elements"]:
        elements[x["type"][0] + str(x["id"])] = x

shops = []
for key, (genre, cats) in PICKS.items():
    x = elements.get(key)
    if not x:
        print("OSM に見つからなかった ID:", key, file=sys.stderr)
        continue
    t = x["tags"]
    shops.append({"id": key, "name": t["name"], "genre": genre, "cats": cats,
                  "website": t.get("website") or t.get("contact:website")})

for i, s in enumerate(json.load(open("extra_shops.json"))):
    shops.append({"id": f"x{i}", "website": None, **s})

for s in shops:
    bad = set(s["cats"]) - set(CATEGORIES)
    assert not bad, (s["name"], bad)

shops.sort(key=lambda s: s["name"])
json.dump({"fetchedAt": datetime.date.today().isoformat(), "categories": CATEGORIES, "shops": shops},
          open("shops.json", "w"), ensure_ascii=False, indent=1)
print(len(shops), "件", {c: sum(c in s["cats"] for s in shops) for c in CATEGORIES})
