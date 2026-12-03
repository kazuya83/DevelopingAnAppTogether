(() => {
  const PICK = 5;
  const ALL = 'すべて';
  const ICONS = { [ALL]: '🎲', '肉': '🥩', '魚': '🐟', '焼き鳥': '🍢', '大衆': '🍺', '和食・日本酒': '🍶' };
  const button = document.getElementById('draw');
  const list = document.getElementById('results');
  const count = document.getElementById('count');
  const catBox = document.getElementById('cats');
  const locBtn = document.getElementById('locate');
  const locStatus = document.getElementById('locstatus');
  let shops = [];
  let here = null; // {lat, lon}
  let shown = [];
  let current = ALL;
  let last = new Set();

  const inCat = s => current === ALL || s.cats.includes(current);

  // Fisher–Yates で n 件えらぶ。前回と同じ顔ぶれになりにくいよう、前回の店は後回しにする
  function pick(n) {
    const pool = shops.filter(inCat);
    const fresh = pool.filter(s => !last.has(s.id));
    const src = fresh.length >= n ? fresh : pool.slice();
    for (let i = src.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [src[i], src[j]] = [src[j], src[i]];
    }
    return src.slice(0, n);
  }

  function el(tag, props = {}, children = []) {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...children);
    return e;
  }

  // 2点間の直線距離（m）
  function distance(a, b) {
    const R = 6371000, rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  function distText(s) {
    if (!here) return null;
    if (s.lat == null) return '距離: 不明';
    const m = distance(here, s);
    const walk = Math.max(1, Math.round(m * 1.3 / 80)); // 道なりで直線の約1.3倍、分速80m
    const d = m < 1000 ? `${Math.round(m / 10) * 10}m` : `${(m / 1000).toFixed(1)}km`;
    return `現在地から約${d}（徒歩${walk}分くらい）`;
  }

  function render(picked) {
    shown = picked;
    if (here) {
      picked = picked.slice().sort((a, b) =>
        (a.lat == null) - (b.lat == null) || (a.lat == null ? 0 : distance(here, a) - distance(here, b)));
    }
    list.replaceChildren(...picked.map((s, i) => {
      const q = encodeURIComponent(`${s.name} 恵比寿`);
      const links = [
        el('a', { href: `https://www.google.com/maps/search/?api=1&query=${q}`, target: '_blank', rel: 'noopener', textContent: '📍 Googleマップ' }),
        el('a', { href: `https://tabelog.com/rstLst/?sk=${q}`, target: '_blank', rel: 'noopener', textContent: '🍶 食べログで探す' }),
      ];
      if (s.website) links.push(el('a', { href: s.website, target: '_blank', rel: 'noopener', textContent: '🌐 公式サイト' }));
      const li = el('li', { className: 'shop' }, [
        el('h2', { textContent: s.name }),
        el('p', { className: 'meta' }, [s.genre, ...(distText(s) ? [' ・ ', el('span', { className: 'dist', textContent: distText(s) })] : [])]),
        el('div', { className: 'links' }, links),
      ]);
      li.style.animationDelay = `${i * 70}ms`;
      return li;
    }));
    last = new Set(picked.map(s => s.id));
  }

  locBtn.addEventListener('click', () => {
    if (here) { // もう一度押すと距離表示をやめる
      here = null;
      locBtn.setAttribute('aria-pressed', 'false');
      locBtn.textContent = '📍 現在地からの距離を出す';
      locStatus.textContent = '';
      if (shown.length) render(shown);
      return;
    }
    if (!navigator.geolocation) { locStatus.textContent = 'このブラウザでは現在地を使えません。'; return; }
    locStatus.textContent = '現在地を調べています…';
    navigator.geolocation.getCurrentPosition(pos => {
      here = { lat: pos.coords.latitude, lon: pos.coords.longitude };
      locBtn.setAttribute('aria-pressed', 'true');
      locBtn.textContent = '📍 距離の表示をやめる';
      const toEbisu = distance(here, { lat: 35.6467, lon: 139.7101 });
      locStatus.textContent = toEbisu > 3000
        ? `距離を出しています（いまは恵比寿駅から約${(toEbisu / 1000).toFixed(1)}km 離れています）`
        : '距離を出しています。結果は近い順に並びます。';
      if (shown.length) render(shown);
    }, err => {
      locStatus.textContent = err.code === err.PERMISSION_DENIED
        ? '位置情報の利用が許可されていません。ブラウザの設定で許可してください。'
        : '現在地を取得できませんでした。もう一度押してください。';
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  });

  function setCat(c) {
    current = c;
    last = new Set();
    shown = [];
    for (const b of catBox.children) b.setAttribute('aria-checked', String(b.dataset.cat === c));
    list.replaceChildren();
    button.textContent = `${ICONS[c] || '🎲'} ${c === ALL ? '' : c + 'で'}ガチャをまわす`;
  }

  function buildCats(categories) {
    catBox.replaceChildren(...[ALL, ...categories].map(c => {
      const n = c === ALL ? shops.length : shops.filter(s => s.cats.includes(c)).length;
      const b = el('button', { type: 'button' }, [`${ICONS[c] || ''} ${c}`, el('small', { textContent: `(${n})` })]);
      b.dataset.cat = c;
      b.setAttribute('role', 'radio');
      b.addEventListener('click', () => setCat(c));
      return b;
    }));
  }

  button.addEventListener('click', () => {
    render(pick(PICK));
    button.textContent = `${ICONS[current] || '🎲'} もう一回まわす`;
  });

  fetch('shops.json?v=3', { cache: 'no-cache' })
    .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(data => {
      shops = data.shops;
      count.textContent = `登録しているお店: ${shops.length}件（データ作成日 ${data.fetchedAt}）`;
      buildCats(data.categories);
      button.disabled = false;
      setCat(ALL);
    })
    .catch(() => {
      list.replaceChildren(el('li', { className: 'error', textContent: 'お店のデータを読み込めませんでした。ページを再読み込みしてください。' }));
      button.textContent = '読み込みに失敗しました';
    });
})();
