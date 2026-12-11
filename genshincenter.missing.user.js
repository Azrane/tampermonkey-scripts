// ==UserScript==
// @name         Genshin Center - Missing Characters & Weapons
// @namespace    https://genshin-center.com/
// @version      1.1.0
// @description  A "Missing" button on the planner lists the characters and weapons that have no card in your planner. Add one through the site's own Add window, or hide the ones you don't want listed. Weapons show 5★ by default, with rarity and type filters and a search box.
// @author       Azrane
// @match        https://genshin-center.com/planner*
// @match        https://genshin-center.com/*/planner*
// @grant        none
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/Azrane/tampermonkey-scripts/main/genshincenter.missing.user.js
// @downloadURL  https://raw.githubusercontent.com/Azrane/tampermonkey-scripts/main/genshincenter.missing.user.js
// ==/UserScript==

(function () {
  'use strict';
  if (window.__gcMissingLoaded) return;
  window.__gcMissingLoaded = true;

  // ---------- Saved state ----------
  const KEY = 'gc-missing-v1';
  const WEAPON_TYPES = ['sword', 'claymore', 'polearm', 'bow', 'catalyst'];
  const ELEMENTS = ['pyro', 'hydro', 'anemo', 'electro', 'dendro', 'cryo', 'geo'];
  const RARITY_BG = {
    1: 'rgba(79,88,100,0.565) 0%, rgba(95,102,115,0.565) 39%, rgba(135,147,156,0.565) 100%',
    2: 'rgba(72,87,92,0.565) 0%, rgba(72,107,103,0.565) 39%, rgba(98,152,113,0.565) 100%',
    3: 'rgba(81,84,116,0.565) 0%, rgba(80,104,135,0.565) 39%, rgba(75,160,180,0.565) 100%',
    4: 'rgba(89,84,130,0.565) 0%, rgba(120,102,157,0.565) 39%, rgba(183,133,201,0.565) 100%',
    5: 'rgba(105,84,83,0.565) 0%, rgba(161,112,78,0.565) 39%, rgba(228,171,82,0.565) 100%'
  };
  function load() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { s = {}; }
    const arr = (v) => (Array.isArray(v) ? v.map(Number).filter(n => !Number.isNaN(n)) : []);
    return {
      tab: s.tab === 'w' ? 'w' : 'c',
      hidden: { c: arr(s.hidden && s.hidden.c), w: arr(s.hidden && s.hidden.w) },
      stars: Array.isArray(s.stars) ? s.stars.filter(n => n >= 1 && n <= 5) : [5],
      types: Array.isArray(s.types) ? s.types.filter(t => WEAPON_TYPES.includes(t)) : WEAPON_TYPES.slice()
    };
  }
  let state = load();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* ignore */ } }

  // ---------- Site data (read from the page's own React props) ----------
  function findProps(test) {
    const root = document.getElementById('__next');
    if (!root) return null;
    const ck = Object.keys(root).find(k => k.startsWith('__reactContainer$'));
    if (!ck) return null;
    const stack = [root[ck].stateNode ? root[ck].stateNode.current : root[ck]];
    let n = 0;
    while (stack.length && n++ < 300000) {
      const f = stack.pop();
      const p = f && f.memoizedProps;
      if (p && typeof p === 'object' && test(p)) return p;
      if (f.sibling) stack.push(f.sibling);
      if (f.child) stack.push(f.child);
    }
    return null;
  }
  function siteData() {
    const hub = findProps(p => Array.isArray(p.selection) && p.weapons && p.characters);
    const page = findProps(p => p.__namespaces && p.__namespaces.weapons);
    if (!hub) return null;
    const ns = (page && page.__namespaces) || {};
    // "selection" is the planner's cards. (itemList is everything ever added,
    // with levels; it keeps an entry after its card is deleted.)
    const owned = { c: new Set(), w: new Set() };
    for (const it of hub.selection) {
      if (!it || typeof it.itemId !== 'number') continue;
      if (it.type === 0) owned.c.add(it.itemId);
      else if (it.type === 1) owned.w.add(it.itemId);
    }
    const nameOf = (table, x) => (table && table[x.name]) || x.img || String(x.id);
    const chars = Object.values(hub.characters || {}).filter(c => c && typeof c.id === 'number').map(c => ({
      kind: 'c', id: c.id, name: nameOf(ns.characters, c), img: c.img, stars: c.stars || 4,
      group: ELEMENTS.includes(c.element) ? c.element : 'other', pic: `/images/char/small/${c.img}.png`
    }));
    const weps = Object.values(hub.weapons || {}).filter(w => w && typeof w.id === 'number').map(w => ({
      kind: 'w', id: w.id, name: nameOf(ns.weapons, w), img: w.img, stars: w.stars || 1,
      group: WEAPON_TYPES.includes(w.type) ? w.type : 'other', pic: `/images/weapons/regular/${w.img}.png`
    }));
    return { chars, weps, owned };
  }

  // ---------- Styles ----------
  const css = `
  .gcx-root { position: fixed; inset: 0; z-index: 99990; background: rgba(10,10,20,0.8); display: flex; align-items: center; justify-content: center;
    font-family: Montserrat, sans-serif; color: #ece5d8; }
  .gcx-root[hidden] { display: none; }
  .gcx-win { width: min(820px, calc(100vw - 16px)); height: min(760px, calc(100vh - 16px)); display: flex; flex-direction: column;
    background: #1e2231; border-radius: 8px; box-shadow: 0 0 10px rgba(0,0,0,0.9); border: 1px solid rgba(255,255,255,0.08); overflow: hidden; }
  .gcx-head { display: flex; align-items: center; gap: 8px; padding: 8px 10px; background: rgba(0,0,0,0.25); flex: none; flex-wrap: wrap; }
  .gcx-tab { font: 700 13px Montserrat, sans-serif; padding: 5px 12px; border-radius: 15px; border: 1px solid rgba(56,166,194,0.5);
    background: rgba(0,0,0,0.25); color: #ccc; cursor: pointer; }
  .gcx-tab.on { background: #ece5d8; color: #1e1e28; border-color: #ece5d8; }
  .gcx-tab small { font-weight: 600; opacity: 0.7; margin-left: 3px; }
  .gcx-x { margin-left: auto; width: 30px; height: 30px; border-radius: 50%; border: none; cursor: pointer; flex: none;
    background: rgb(252,68,69) url('/images/general/cross.png') center / 16px no-repeat; }
  .gcx-filters { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; padding: 8px 12px; border-bottom: 1px solid rgba(255,255,255,0.08); flex: none; }
  .gcx-chips { display: flex; gap: 4px; flex-wrap: wrap; }
  .gcx-chip { font: 700 12px Montserrat, sans-serif; padding: 3px 9px; border-radius: 12px; border: 1px solid rgba(56,166,194,0.5);
    background: rgba(0,0,0,0.25); color: #ccc; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; }
  .gcx-chip.on { background: #38a6c2; color: #000; border-color: #38a6c2; }
  .gcx-chip img { width: 18px; height: 18px; border-radius: 50%; background: rgba(236,229,216,0.85); }
  .gcx-search { flex: 1 1 160px; min-width: 120px; font: 600 13px Montserrat, sans-serif; border: none; border-radius: 14px;
    background: #ece5d8; color: #1e1e28; padding: 5px 12px; outline: none; }
  .gcx-note { width: 100%; font: 600 11px Montserrat, sans-serif; color: rgba(236,229,216,0.55); }
  .gcx-body { flex: 1; min-height: 0; overflow-y: auto; padding: 4px 12px 12px; }
  .gcx-group h4 { display: flex; align-items: center; gap: 6px; margin: 12px 0 6px; font: 700 13px Montserrat, sans-serif; color: #ffd780;
    text-transform: capitalize; }
  .gcx-group h4 img { width: 20px; height: 20px; }
  .gcx-group h4 img.wt { border-radius: 50%; background: rgba(236,229,216,0.85); }
  .gcx-group h4 small { color: rgba(236,229,216,0.5); font-weight: 600; }
  .gcx-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: 8px; }
  .gcx-tile { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 6px 4px; border-radius: 6px; background: rgba(0,0,0,0.22); min-width: 0; }
  .gcx-pic { width: 64px; height: 64px; border-radius: 6px; background-size: contain; background-position: center; background-repeat: no-repeat; position: relative; }
  .gcx-pic .st { position: absolute; left: 0; right: 0; bottom: -3px; text-align: center; font: 700 9px Montserrat, sans-serif; color: #ffd780; text-shadow: 0 1px 2px #000; }
  .gcx-name { font: 700 11px Montserrat, sans-serif; text-align: center; line-height: 1.2; min-height: 2.4em; max-width: 100%;
    overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
  .gcx-acts { display: flex; gap: 4px; }
  .gcx-act { font: 700 11px Montserrat, sans-serif; padding: 3px 7px; border-radius: 10px; border: none; cursor: pointer; white-space: nowrap; }
  .gcx-act.add { background: rgb(20,167,108); color: #fff; }
  .gcx-act.hide { background: rgba(219,207,184,0.18); color: #ece5d8; }
  .gcx-act:hover { filter: brightness(1.2); }
  .gcx-empty { padding: 30px 10px; text-align: center; color: rgba(236,229,216,0.6); font: 600 13px Montserrat, sans-serif; }
  .gcx-foot { display: flex; align-items: center; gap: 10px; padding: 8px 12px; border-top: 1px solid rgba(255,255,255,0.08); flex: none;
    font: 600 12px Montserrat, sans-serif; color: rgba(236,229,216,0.7); }
  .gcx-foot button { font: 700 12px Montserrat, sans-serif; padding: 4px 11px; border-radius: 12px; border: 1px solid rgba(56,166,194,0.5);
    background: rgba(0,0,0,0.25); color: #ccc; cursor: pointer; }
  .gcx-foot button.on { background: #38a6c2; color: #000; }
  .gcx-msg { margin-left: auto; color: #ffb86b; }
  `;
  const styleEl = document.createElement('style');
  styleEl.textContent = css;
  document.head.appendChild(styleEl);

  // ---------- Window ----------
  let root = null;
  let showHidden = false;
  let search = '';
  let message = '';
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  function openWindow() {
    if (!root) {
      root = el('div', 'gcx-root');
      root.setAttribute('data-gcm-root', '1');
      root.addEventListener('click', (e) => { if (e.target === root) closeWindow(); });
      document.body.appendChild(root);
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && root && !root.hidden && !document.querySelector('[class*="Window_modal"]')) closeWindow();
      });
    }
    root.hidden = false;
    message = '';
    render();
  }
  function closeWindow() { if (root) root.hidden = true; }

  function render() {
    if (!root) return;
    const data = siteData();
    const scroll = root.querySelector('.gcx-body') ? root.querySelector('.gcx-body').scrollTop : 0;
    root.innerHTML = '';
    const win = el('div', 'gcx-win');
    root.appendChild(win);
    if (!data) {
      win.appendChild(el('div', 'gcx-empty', 'Could not read the planner’s data. The site may have changed.'));
      return;
    }
    const hid = { c: new Set(state.hidden.c), w: new Set(state.hidden.w) };
    const missing = {
      c: data.chars.filter(x => !data.owned.c.has(x.id)),
      w: data.weps.filter(x => !data.owned.w.has(x.id))
    };
    const listed = (k) => missing[k].filter(x => showHidden === hid[k].has(x.id));

    // Head: tabs + close
    const head = el('div', 'gcx-head');
    for (const [k, label] of [['c', 'Characters'], ['w', 'Weapons']]) {
      const t = el('button', 'gcx-tab' + (state.tab === k ? ' on' : ''));
      t.type = 'button';
      t.innerHTML = `${label}<small>${missing[k].filter(x => !hid[k].has(x.id)).length}</small>`;
      t.addEventListener('click', () => { state.tab = k; save(); search = ''; render(); });
      head.appendChild(t);
    }
    const x = el('button', 'gcx-x');
    x.type = 'button';
    x.title = 'Close';
    x.addEventListener('click', closeWindow);
    head.appendChild(x);
    win.appendChild(head);

    const k = state.tab;
    let items = listed(k);

    // Weapon filters (characters have none)
    if (k === 'w') {
      const f = el('div', 'gcx-filters');
      const stars = el('span', 'gcx-chips');
      for (const n of [5, 4, 3, 2, 1]) {
        const c = el('button', 'gcx-chip' + (state.stars.includes(n) ? ' on' : ''), `${n}★`);
        c.type = 'button';
        c.addEventListener('click', () => {
          state.stars = state.stars.includes(n) ? state.stars.filter(v => v !== n) : [...state.stars, n];
          save(); render();
        });
        stars.appendChild(c);
      }
      f.appendChild(stars);
      const types = el('span', 'gcx-chips');
      for (const t of WEAPON_TYPES) {
        const c = el('button', 'gcx-chip' + (state.types.includes(t) ? ' on' : ''));
        c.type = 'button';
        c.title = t[0].toUpperCase() + t.slice(1);
        c.innerHTML = `<img src="/images/general/billets/${t}.png" alt="">`;
        c.addEventListener('click', () => {
          state.types = state.types.includes(t) ? state.types.filter(v => v !== t) : [...state.types, t];
          save(); render();
        });
        types.appendChild(c);
      }
      f.appendChild(types);
      const s = el('input', 'gcx-search');
      s.type = 'search';
      s.placeholder = 'Search all weapons…';
      s.value = search;
      s.addEventListener('input', () => { search = s.value; renderBody(); });
      f.appendChild(s);
      win.appendChild(f);
    }

    const body = el('div', 'gcx-body');
    win.appendChild(body);
    const foot = el('div', 'gcx-foot');
    const hb = el('button', showHidden ? 'on' : '', showHidden ? '← Back to missing' : `Show hidden (${missing[k].filter(x => hid[k].has(x.id)).length})`);
    hb.type = 'button';
    hb.addEventListener('click', () => { showHidden = !showHidden; render(); });
    foot.appendChild(hb);
    if (message) foot.appendChild(el('span', 'gcx-msg', message));
    win.appendChild(foot);

    function renderBody() {
      body.innerHTML = '';
      let shown = items;
      const q = search.trim().toLowerCase();
      if (k === 'w') {
        // A search looks through every weapon; otherwise the filters apply.
        shown = q ? items.filter(w => w.name.toLowerCase().includes(q))
          : items.filter(w => state.stars.includes(w.stars) && (state.types.includes(w.group) || w.group === 'other'));
      }
      if (!shown.length) {
        body.appendChild(el('div', 'gcx-empty', showHidden ? 'Nothing hidden here.'
          : (k === 'w' && !q && !missing.w.some(w => !hid.w.has(w.id) && state.stars.includes(w.stars))
            ? 'No missing weapons at these rarities.' : 'Nothing missing.')));
        return;
      }
      const order = k === 'c' ? [...ELEMENTS, 'other'] : [...WEAPON_TYPES, 'other'];
      for (const g of order) {
        const list = shown.filter(x => x.group === g).sort((a, b) => b.stars - a.stars || a.name.localeCompare(b.name));
        if (!list.length) continue;
        const sec = el('div', 'gcx-group');
        const h = el('h4');
        if (g !== 'other') {
          h.innerHTML = k === 'c' ? `<img src="/images/general/elements/${g}.png" alt="">` : `<img class="wt" src="/images/general/billets/${g}.png" alt="">`;
        }
        h.appendChild(document.createTextNode(g === 'other' ? 'Other' : g));
        h.appendChild(el('small', '', String(list.length)));
        sec.appendChild(h);
        const grid = el('div', 'gcx-grid');
        for (const it of list) grid.appendChild(tile(it));
        sec.appendChild(grid);
        body.appendChild(sec);
      }
    }
    renderBody();
    body.scrollTop = scroll;
  }

  function tile(it) {
    const t = el('div', 'gcx-tile');
    t.setAttribute('data-gcm-id', `${it.kind}:${it.id}`);
    const pic = el('div', 'gcx-pic');
    pic.style.backgroundImage = `url('${it.pic}'), linear-gradient(160deg, ${RARITY_BG[it.stars] || RARITY_BG[1]})`;
    pic.appendChild(el('span', 'st', '★'.repeat(it.stars)));
    t.appendChild(pic);
    const nm = el('div', 'gcx-name', it.name);
    nm.title = it.name;
    t.appendChild(nm);
    const acts = el('div', 'gcx-acts');
    const hid = state.hidden[it.kind].includes(it.id);
    if (!hid) {
      const add = el('button', 'gcx-act add', '+ Add');
      add.type = 'button';
      add.title = 'Open the site’s Add window for this';
      add.addEventListener('click', () => siteAdd(it));
      acts.appendChild(add);
    }
    const h = el('button', 'gcx-act hide', hid ? 'Unhide' : 'Hide');
    h.type = 'button';
    h.title = hid ? 'List it again' : 'Stop listing it (the planner is not changed)';
    h.addEventListener('click', () => {
      const arr = state.hidden[it.kind];
      state.hidden[it.kind] = hid ? arr.filter(v => v !== it.id) : [...arr, it.id];
      save(); render();
    });
    acts.appendChild(h);
    t.appendChild(acts);
    return t;
  }

  // ---------- Add: through the site's own Add window ----------
  // Opens the site's picker, picks this entry's tile, and leaves the site's
  // own form (levels, refinement, Obtained…) for you to confirm or cancel.
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const modals = () => [...document.querySelectorAll('[class*="Window_modal"]')];
  async function waitFor(fn, ms) {
    const end = Date.now() + ms;
    while (Date.now() < end) { const v = fn(); if (v) return v; await sleep(100); }
    return null;
  }
  // The site's picker (it has the "Add Custom …" tile) versus its form.
  const isPicker = (m) => /Add Custom/.test(m.innerText || '');
  const formOpen = () => modals().some(m => !isPicker(m));
  function closeButton(modal) {
    return [...modal.querySelectorAll('[class*="ColorButton_button"], button')].find(b => /cross/.test(b.innerHTML));
  }
  async function siteAdd(it) {
    const label = it.kind === 'c' ? 'Add Character' : 'Add Weapon';
    const btn = [...document.querySelectorAll('button')].find(b => !b.hasAttribute('data-gcm-btn') && b.textContent.trim() === label);
    const fail = async (why) => {
      for (const m of modals().reverse()) { const c = closeButton(m); if (c) { c.click(); await sleep(250); } }
      message = why;
      root.hidden = false;
      render();
    };
    if (!btn) { message = `Couldn't find the site's “${label}” button.`; render(); return; }
    root.hidden = true;
    btn.click();
    const picker = await waitFor(() => modals()[0], 3000);
    if (!picker) return fail(`The site's ${label} window didn't open.`);
    const want = `/${it.img}.png`;
    const img = await waitFor(() => [...picker.querySelectorAll('.containedImage, [style*="background-image"]')]
      .find(e => (e.style.backgroundImage || '').includes(want)), 2000);
    if (!img) return fail(`Couldn't find ${it.name} in the site's ${label} window.`);
    let target = img;
    for (let i = 0; i < 6 && target.parentElement; i++) {
      if (getComputedStyle(target).cursor === 'pointer') break;
      target = target.parentElement;
    }
    target.scrollIntoView({ block: 'center' });
    target.click();
    const form = await waitFor(formOpen, 3000);
    if (!form) return fail(`The site didn't open the form for ${it.name}.`);
    // The site closes its picker by itself a moment after the form opens, so
    // watch the form, not the number of windows. When it closes (✓ adds,
    // ✗ cancels), close the picker if it's still there and come back here.
    await waitFor(() => !formOpen(), 10 * 60 * 1000);
    await sleep(300);
    const left = modals().find(isPicker);
    if (left) { const c = closeButton(left); if (c) c.click(); }
    await waitFor(() => !modals().length, 3000);
    await sleep(300);
    const d = siteData();
    const added = d && d.owned[it.kind].has(it.id);
    message = added ? `${it.name} added to the planner.` : '';
    root.hidden = false;
    render();
  }

  // ---------- "Missing" button beside the site's Add buttons ----------
  // The Toolkit's Script Options can switch this button off (Missing is also
  // in its ☰ Toolkit menu, which works on phones too).
  function siteButtonWanted() {
    try {
      const t = JSON.parse(localStorage.getItem('gc-toolkit-settings-v1') || '{}') || {};
      return t.missingSiteButton !== false;
    } catch (e) { return true; }
  }
  const SHOW_SITE_BUTTON = siteButtonWanted();
  function ensureButton() {
    if (!SHOW_SITE_BUTTON) { document.querySelectorAll('[data-gcm-btn]').forEach(b => b.remove()); return; }
    for (const addW of document.querySelectorAll('button')) {
      if (addW.hasAttribute('data-gcm-btn') || addW.textContent.trim() !== 'Add Weapon') continue;
      const next = addW.nextElementSibling;
      if (next && next.hasAttribute('data-gcm-btn')) continue;
      const b = addW.cloneNode(true);
      b.setAttribute('data-gcm-btn', '1');
      b.title = 'Characters and weapons with no card in your planner';
      const lab = b.querySelector('[class*="RectButton_label"]');
      if (lab) lab.textContent = 'Missing'; else b.textContent = 'Missing';
      b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); openWindow(); });
      addW.after(b);
    }
  }
  setInterval(ensureButton, 1500);
  setTimeout(ensureButton, 600);
  window.__gcMissing = {
    version: '1.1.0',
    open: openWindow,
    data: siteData,
    hiddenCounts: () => ({ c: state.hidden.c.length, w: state.hidden.w.length }),
    unhideAll: () => { state.hidden = { c: [], w: [] }; save(); if (root && !root.hidden) render(); }
  };
})();
