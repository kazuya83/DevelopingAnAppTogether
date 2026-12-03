(() => {
  const PICK = 5;
  const button = document.getElementById('draw');
  const list = document.getElementById('results');
  const count = document.getElementById('count');
  let shops = [];
  let last = new Set();

  // Fisher–Yates で n 件えらぶ。前回と同じ顔ぶれになりにくいよう、前回の店は後回しにする
  function pick(n) {
    const fresh = shops.filter(s => !last.has(s.id));
    const pool = fresh.length >= n ? fresh : shops.slice();
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, n);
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

  button.addEventListener('click', () => {
    render(pick(PICK));
    button.textContent = 'もう一回まわす 🎲';
  });

  fetch('shops.json')
    .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(data => {
      shops = data.shops;
      count.textContent = `登録しているお店: ${shops.length}件（データ取得日 ${data.fetchedAt}）`;
      button.disabled = false;
      button.textContent = 'ガチャをまわす 🎲';
    })
    .catch(() => {
      list.replaceChildren(el('li', { className: 'error', textContent: 'お店のデータを読み込めませんでした。ページを再読み込みしてください。' }));
      button.textContent = '読み込みに失敗しました';
    });
})();
