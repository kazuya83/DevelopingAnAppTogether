(() => {
  const PICK = 5;
  const ALL = 'すべて';
  const ICONS = { [ALL]: '🎲', '肉': '🥩', '魚': '🐟', '焼き鳥': '🍢', '大衆': '🍺', '和食・日本酒': '🍶' };
  const button = document.getElementById('draw');
  const list = document.getElementById('results');
  const count = document.getElementById('count');
  const catBox = document.getElementById('cats');
  let shops = [];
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

  function render(picked) {
    list.replaceChildren(...picked.map((s, i) => {
      const q = encodeURIComponent(`${s.name} 恵比寿`);
      const links = [
        el('a', { href: `https://www.google.com/maps/search/?api=1&query=${q}`, target: '_blank', rel: 'noopener', textContent: '📍 Googleマップ' }),
        el('a', { href: `https://tabelog.com/rstLst/?sk=${q}`, target: '_blank', rel: 'noopener', textContent: '🍶 食べログで探す' }),
      ];
      if (s.website) links.push(el('a', { href: s.website, target: '_blank', rel: 'noopener', textContent: '🌐 公式サイト' }));
      const li = el('li', { className: 'shop' }, [
        el('h2', { textContent: s.name }),
        el('p', { className: 'meta', textContent: s.genre }),
        el('div', { className: 'links' }, links),
      ]);
      li.style.animationDelay = `${i * 70}ms`;
      return li;
    }));
    last = new Set(picked.map(s => s.id));
  }

  function setCat(c) {
    current = c;
    last = new Set();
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

  fetch('shops.json')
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
