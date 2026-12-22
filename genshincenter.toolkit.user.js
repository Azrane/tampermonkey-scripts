// ==UserScript==
// @name         Genshin Center - Toolkit
// @namespace    https://genshin-center.com/
// @version      1.22.1
// @description  Adds to the Genshin Center planner: sections for your cards, a Roster table, a Materials window (weekly bosses, crafting, Resin Plan with double-reward weeks), Set Goals, Artifact Goals, Craft for a character, a second button row, scroll-wheel inventory and more. Each part can be switched on or off in "Script Options" (under "More Options" in the sidebar).
// @author       You
// @match        https://genshin-center.com/planner*
// @match        https://genshin-center.com/*/planner*
// @grant        none
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/Azrane/tampermonkey-scripts/main/genshincenter.toolkit.user.js
// @downloadURL  https://raw.githubusercontent.com/Azrane/tampermonkey-scripts/main/genshincenter.toolkit.user.js
// ==/UserScript==

/*
 * Layout of this file
 *   1. Settings (what's on/off), stored in localStorage "gc-toolkit-settings-v1"
 *   2. Shared helpers
 *   3. Script Options panel + its link under "More Options"
 *   4. Small features that live in the core (AR 60 leyline mora)
 *   5. Old-script detection
 *   6. Modules (each was a separate script; same storage keys, so data carries over)
 *        moduleGoals, moduleRoster, moduleArtifacts, moduleSections
 *   7. Start-up: run each module whose switch is on
 *
 * Changes in the options panel apply after a reload (the Save button reloads).
 */

(function () {
  'use strict';

  const VERSION = '1.22.1';

  // ============================================================
  // 1. Settings
  // ============================================================
  const SETTINGS_KEY = 'gc-toolkit-settings-v1';

  // Every switch. `parent` greys an option out while its parent is off.
  // `choices` = [[value, label], ...]; plain on/off when omitted.
  const GROUPS = [
    { title: 'Section Organizer', options: [
      { key: 'sections', label: 'Sections', def: true,
        info: 'Group cards into named, colored, collapsible sections. Adds a section badge under each card name.' },
      { key: 'orderSync', label: 'Order sync tools', def: true, parent: 'sections',
        info: '"Sync order to planner" / "Undo order sync" in the ☰ Toolkit menu: rewrites the site’s own card order to match your sections.' },
      { key: 'priorityTakeover', label: 'Manage Priority opens Priority by section', def: true, parent: 'sections',
        info: 'The site’s Manage Priority button opens the Toolkit’s version, which also moves cards between sections. Its window has a link to the site’s original.' },
      { key: 'secPortraits', label: 'Portraits on collapsed sections', def: true, parent: 'sections',
        info: 'A folded section shows small pictures of the cards inside it.' },
      { key: 'secStyle', label: 'Section look', def: 'tinted', parent: 'sections',
        choices: [['tinted', 'Tinted'], ['outline', 'Outline only']],
        info: '“Tinted” shades the box in the section’s colour; “Outline only” keeps just the coloured frame.' }
    ]},
    { title: 'Second button row', options: [
      { key: 'row', label: 'Second button row', def: true,
        info: 'A row under the site’s buttons with the buttons you pin, and the ☰ Toolkit menu that holds everything.' },
      { key: 'rowAddSection', label: '＋ Section button', def: true, parent: ['row', 'sections'] },
      { key: 'rowMaterials', label: '❖ Materials button', def: true, parent: 'materials',
        info: 'On the second row, or on the site’s own row when the second row is off.' },
      { key: 'rowGoals', label: '🎯 Set Goals button', def: true, parent: ['row', 'goalsPane'] },
      { key: 'rowRoster', label: '▤ Roster button', def: true, parent: 'roster',
        info: 'On the second row, or on the site’s own row when the second row is off.' },
      { key: 'pinPriority', label: '⇅ Priority by section button', def: false, parent: ['row', 'sections'],
        info: 'A window with a box per section: drag cards between boxes to change their section and priority together, and drag sections to reorder them.' },
      { key: 'pinPauseAll', label: '⏸ Pause all / ▶ Resume all buttons', def: false, parent: 'row' },
      { key: 'pinCollapse', label: '⊟ Collapse all / ⊞ Expand all buttons', def: false, parent: ['row', 'sections'] },
      { key: 'rowMissing', label: '◌ Missing button', def: false, parent: 'row',
        info: 'Needs the separate “Missing Characters & Weapons” script.' },
      { key: 'rowCaptions', label: 'Labels under the round buttons on phones', def: true,
        info: 'On narrow screens the buttons are round icons. This adds a short name under each one, the site’s included.' }
    ]},
    { title: 'Cards', options: [
      { key: 'cardLayout', label: 'Card layout', def: 'standard', choices: [['standard', 'Standard'], ['tworow', 'Two rows']],
        info: 'Two rows: one card per line across the full width, with the picture, name, levels and buttons on top and every material in a row beneath.' },
      { key: 'cardMenu', label: 'Card ☰ menu', def: true,
        info: 'The card buttons you don’t keep below move into a ☰ menu on the name bar. Its ring shows the card’s section colour.' },
      { key: 'cardShowEdit', label: 'Edit', def: false, parent: 'cardMenu' },
      { key: 'cardShowAscend', label: 'Ascend', def: true, parent: 'cardMenu' },
      { key: 'cardShowCraft', label: 'Craft', def: true, parent: ['cardMenu', 'craft'] },
      { key: 'cardShowSection', label: 'Section', def: false, parent: ['cardMenu', 'sections'] },
      { key: 'cardShowPause', label: 'Pause', def: true, parent: 'cardMenu' },
      { key: 'cardShowRemove', label: 'Remove', def: false, parent: 'cardMenu' },
      { key: 'matProgress', label: 'Progress in the number strip', def: true,
        info: 'In Inventory mode, while you have some but not all of a material, its number strip fills in dim amber to show how far along you are. Covered ones keep the site’s gray and ✓.' },
      { key: 'trashConfirm', label: 'Safer 🗑 remove button', def: true,
        info: 'More room between ⏻ and 🗑 on each card. If the site’s “Require confirmation for item deletion” is set to No Confirmation, the first tap only arms 🗑 (it turns red for 3 seconds) and the second removes the card.' }
    ]},
    { title: 'Inventory & panels', options: [
      { key: 'wheel', label: 'Scroll-wheel quantity editing', def: true,
        info: 'Mouse wheel over an inventory quantity box adds/subtracts 1 (Shift: 10).' },
      { key: 'wheelHover', label: 'Scroll-wheel works on', def: 'focus', parent: 'wheel',
        choices: [['focus', 'Clicked box'], ['hover', 'Hovered box']],
        info: '"Hovered box" edits without clicking first, but the page won’t scroll while the pointer is over a box.' },
      { key: 'panelCollapse', label: 'Collapsible Summary / Schedule', def: true,
        info: 'Click a Summary or Schedule heading to fold it away. Remembered between visits.' },
      { key: 'ar60', label: 'Adventure Rank 60', def: false,
        info: 'At AR 60, a ley line’s 100 Adventure EXP becomes 1,000 Mora. "Add mora leyline amount" then adds 61,000 instead of 60,000.' },
      { key: 'toastPos', label: 'Messages appear at the', def: 'bottom',
        choices: [['bottom', 'Bottom'], ['top', 'Top']],
        info: 'Where the Toolkit’s short messages (“Saved”, “Undo”…) pop up. Top keeps them clear of ad bars on phones.' }
    ]},
    { title: 'Roster tables', options: [
      { key: 'roster', label: 'Roster tables', def: true,
        info: 'Sortable, filterable tables of every character and weapon on the planner.' },
      { key: 'rosterHotkey', label: 'Alt+R opens the roster', def: true, parent: 'roster' },
      { key: 'rosterDefaultTab', label: 'Opens on', def: 'characters', parent: 'roster',
        choices: [['characters', 'Characters'], ['weapons', 'Weapons']] },
      { key: 'rosterActiveOnly', label: 'Show by default', def: 'active', parent: 'roster',
        choices: [['active', 'Active only'], ['all', 'All']] },
      { key: 'rosterRowActions', label: '✎ Edit / ⇧ Ascend / ⏸ buttons in rows', def: true, parent: 'roster' },
      { key: 'rosterMatFilter', label: 'Material filter', def: true, parent: 'roster' },
      { key: 'rosterPanelView', label: '▦ Open as panels', def: true, parent: 'roster',
        info: 'Shows the filtered rows as real planner cards in a pop-up.' },
      { key: 'rosterBoost', label: 'Constellation talent boosts', def: true, parent: 'roster',
        info: 'Talents raised +3 by constellations show their boosted level, in blue like the site’s cards. Off: the base level.' }
    ]},
    { title: 'Materials window', options: [
      { key: 'materials', label: 'Materials window', def: true,
        info: 'Every material family your active entries need, as cards of sidebar-style tiles. Counts match your cards, crafting included.' },
      { key: 'materialsHotkey', label: 'Alt+M opens the window', def: true, parent: 'materials' },
      { key: 'matWeekly', label: 'Weekly bosses tab', def: true, parent: 'materials', migrate: 'rosterWeekly' },
      { key: 'matTalent', label: 'Talent books tab', def: true, parent: 'materials' },
      { key: 'matWeapon', label: 'Weapon materials tab', def: true, parent: 'materials' },
      { key: 'matEnemy', label: 'Enemy drops tab', def: true, parent: 'materials' },
      { key: 'matGems', label: 'Gems tab', def: true, parent: 'materials' },
      { key: 'matLocal', label: 'Local specialties tab', def: true, parent: 'materials' },
      { key: 'matResin', label: 'Resin Plan tab', def: true, parent: 'materials',
        info: 'A 7-day resin plan with a resin counter. Runs follow your priority order and the planner’s World Level, Domain Level and Daily Resin options.' },
      { key: 'matResinArtifacts', label: 'Artifact domains in the Resin Plan', def: false, parent: ['materials', 'matResin'],
        info: 'Unfinished Artifact Goals share whatever resin is left over each day.' },
      { key: 'matTips', label: 'Material tooltips', def: true, parent: 'materials', migrate: 'rosterWeeklyTips',
        info: 'Hovering a tile shows the site’s own material tooltip.' },
      { key: 'matShortLine', label: 'Shortfall under each tile', def: true, parent: 'materials',
        info: 'A red −N under every tile you’re short on.' },
      { key: 'matDayChips', label: 'Day filter chips', def: true, parent: 'materials',
        info: 'M/T, T/F, W/S chips on the talent and weapon tabs that show only what’s farmable on those days.' }
    ]},
    { title: 'Artifact Goals', options: [
      { key: 'artifacts', label: 'Artifact Goals', def: true,
        info: 'Named artifact builds per character (sets, main stats, substats), shown under each character card.' },
      { key: 'artCardChecks', label: 'Tick pieces done on the card', def: true, parent: 'artifacts' }
    ]},
    { title: 'Missing list', options: [
      { key: 'missingSiteButton', label: 'Missing button beside Add Weapon', def: true,
        info: 'The site’s own button row, on wide screens. Missing is also in the ☰ Toolkit menu.' }
    ]},
    { title: 'Goal Presets', options: [
      { key: 'goalsPane', label: '🎯 Set Goals button', def: true, migrate: 'goalsMax',
        info: 'Opens a pane to set goals on active characters/weapons (or one section): a custom target, the next step, or max. Nothing is set below where it is now. Pin its button to the second row, or open it from ☰ Toolkit.' },
      { key: 'craft', label: '⚗ Craft button on cards', def: true,
        info: 'Crafts what a card already counts as crafted (talent books, weapon materials, enemy drops, gems) without levelling it up, e.g. pre-farming for a custom character.' }
    ]}
  ];
  const ALL_OPTIONS = GROUPS.flatMap(g => g.options);

  function loadSettings() {
    let raw = {};
    try { raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') || {}; } catch (e) { raw = {}; }
    const s = {};
    for (const o of ALL_OPTIONS) {
      let v = raw[o.key];
      if (v === undefined && o.migrate) v = raw[o.migrate]; // renamed option: keep the old choice
      if (o.stored) { try { const x = localStorage.getItem(o.stored); if (x) v = x; } catch (e) { /* ignore */ } }
      if (o.choices) s[o.key] = o.choices.some(c => c[0] === v) ? v : o.def;
      else s[o.key] = typeof v === 'boolean' ? v : o.def;
    }
    return s;
  }
  function saveSettings(s) {
    const out = {};
    for (const o of ALL_OPTIONS) {
      if (o.stored) { try { localStorage.setItem(o.stored, s[o.key]); } catch (e) { /* ignore */ } continue; }
      out[o.key] = s[o.key];
    }
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(out)); } catch (e) { console.error('[gc-toolkit] save failed', e); }
  }
  function parentsOn(s, o) {
    const ps = o.parent ? (Array.isArray(o.parent) ? o.parent : [o.parent]) : [];
    return ps.every(p => s[p] === true || (typeof s[p] === 'string' && s[p] !== 'off'));
  }
  // Effective value: an option whose parent is off counts as off.
  function effective(s) {
    const e = {};
    for (const o of ALL_OPTIONS) e[o.key] = parentsOn(s, o) ? s[o.key] : (o.choices ? s[o.key] : false);
    return e;
  }

  const SETTINGS = loadSettings();
  const ON = effective(SETTINGS); // what this page load actually runs with

  // ============================================================
  // 2. Shared helpers
  // ============================================================
  // Resolve the site's hashed CSS-module class names at runtime
  // ("Radio_option" -> "Radio_option__6A9gc") so our UI uses its styles.
  let NATIVE = null;
  function nc(base) {
    if (!NATIVE || !Object.keys(NATIVE).length) {
      NATIVE = {};
      const re = /\.([A-Za-z0-9]+_[A-Za-z0-9]+)__([A-Za-z0-9_-]+)/g;
      const visit = (rules) => {
        for (const r of rules) {
          if (r.cssRules && !r.selectorText) { visit(r.cssRules); continue; }
          if (!r.selectorText) continue;
          let m;
          re.lastIndex = 0;
          while ((m = re.exec(r.selectorText))) if (!NATIVE[m[1]]) NATIVE[m[1]] = `${m[1]}__${m[2]}`;
        }
      };
      for (const ss of document.styleSheets) { try { visit(ss.cssRules); } catch (e) { /* cross-origin */ } }
    }
    return NATIVE[base] || '';
  }
  function cls(own, ...natives) { return [own, ...natives.map(nc)].filter(Boolean).join(' '); }

  // In-page messages and confirmations, instead of the browser's pop-ups.
  // action: optional { label, fn } shown as a link (e.g. Undo).
  function notify(msg, bad, action) {
    document.querySelectorAll('.gct-toast').forEach(t => t.remove());
    const t = document.createElement('div');
    t.className = 'gct-toast' + (bad ? ' bad' : '');
    t.textContent = msg;
    t.title = 'Click to dismiss';
    if (ON.toastPos === 'top') t.style.top = '12px';
    else t.style.bottom = `${bottomReserve() + 24}px`;
    t.addEventListener('click', () => t.remove());
    if (action) {
      const a = document.createElement('button');
      a.type = 'button';
      a.className = 'gct-act';
      a.textContent = action.label;
      a.addEventListener('click', (e) => { e.stopPropagation(); t.remove(); action.fn(); });
      t.appendChild(a);
    }
    document.body.appendChild(t);
    setTimeout(() => t.remove(), action ? 12000 : bad ? 9000 : 5000);
  }
  const notifyBad = (msg) => notify(msg, true);
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  // Start one part of a module on its own, so a failure there doesn't stop
  // the module's other parts from starting.
  function part(name, fn) {
    try { fn(); } catch (e) { console.error(`[gc-toolkit] ${name} failed to start`, e); }
  }
  // Ask before something big. Resolves true only if "ok" is clicked;
  // Cancel, Escape or a click outside resolve false.
  function askConfirm({ title, body, ok = 'Continue', danger = false }) {
    return new Promise((resolve) => {
      const root = document.createElement('div');
      root.className = 'gct-ask';
      root.innerHTML = '<div class="gct-ask-win" role="dialog" aria-modal="true"><h3></h3><div class="gct-ask-body"></div>' +
        '<div class="gct-ask-btns"><button type="button" class="no">Cancel</button><button type="button" class="yes"></button></div></div>';
      root.querySelector('h3').textContent = title;
      root.querySelector('.gct-ask-body').textContent = body || '';
      const yes = root.querySelector('.yes');
      yes.textContent = ok;
      if (danger) yes.classList.add('danger');
      const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } };
      const done = (v) => { root.remove(); document.removeEventListener('keydown', onKey, true); resolve(v); };
      root.addEventListener('click', (e) => { if (e.target === root) done(false); });
      root.querySelector('.no').addEventListener('click', () => done(false));
      yes.addEventListener('click', () => done(true));
      document.addEventListener('keydown', onKey, true);
      document.body.appendChild(root);
      root.querySelector('.no').focus();
    });
  }

  // ---- One background clock ----
  // Background jobs share one timer. Nothing runs while the tab is hidden.
  // Jobs marked onChange are skipped unless the page changed since they last
  // ran (cards added or re-rendered, a pause toggled, …), with a 10s safety
  // net. The watcher covers the planner app and the page's top level, not
  // ads deep inside other containers.
  const CLOCK = (() => {
    const jobs = [];
    let stamp = 1;
    const mo = new MutationObserver(() => { stamp++; });
    let watching = null;
    function watch() {
      const app = document.getElementById('__next');
      if (!app || watching === app) return;
      mo.disconnect();
      mo.observe(app, { childList: true, subtree: true, attributes: true, attributeFilter: ['title'] });
      mo.observe(document.body, { childList: true });
      watching = app;
      stamp++;
    }
    function tick() {
      if (document.hidden) return;
      watch();
      const now = Date.now();
      for (const j of jobs) {
        if (now - j.last < j.ms) continue;
        if (j.onChange && j.seen === stamp && now - j.last < 10000) continue;
        j.last = now;
        j.seen = stamp;
        try { j.fn(); } catch (e) { console.error(`[gc-toolkit] background job "${j.name}" failed`, e); }
      }
    }
    setInterval(tick, 250);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { stamp++; tick(); } });
    window.addEventListener('popstate', () => { stamp++; });
    return {
      every(ms, fn, opts) { jobs.push({ ms, fn, onChange: !!(opts && opts.onChange), name: (opts && opts.name) || fn.name || 'job', last: 0, seen: 0 }); },
      changed() { stamp++; },
      jobs: () => jobs.map(j => ({ name: j.name, ms: j.ms, onChange: j.onChange }))
    };
  })();

  // ============================================================
  // 2b. Site layer
  // ============================================================
  // Everything the Toolkit reads from Genshin Center's internals goes through
  // here, so a site update shows up in one place (the health check below)
  // instead of as features quietly failing one by one.
  const SITE = (() => {
    function rootFiber() {
      const cands = [document.getElementById('__next'), ...Array.from(document.body.children)];
      for (const c of cands) {
        if (!c) continue;
        for (const k in c) {
          if (!k.startsWith('__reactContainer$')) continue;
          const f = c[k];
          return (f && f.stateNode && f.stateNode.current) || f || null;
        }
      }
      return null;
    }
    // First props object (depth-first over the live tree) passing test.
    function findProps(test) {
      const root = rootFiber();
      if (!root) return null;
      const stack = [root];
      let steps = 0;
      while (stack.length && steps < 400000) {
        const f = stack.pop(); steps++;
        const p = f.memoizedProps;
        if (p && typeof p === 'object' && test(p)) return p;
        if (f.sibling) stack.push(f.sibling);
        if (f.child) stack.push(f.child);
      }
      return null;
    }
    // The planner's state holder (cards, inventory, options and their
    // setters). Callers name the fields they rely on. Always a fresh read:
    // React replaces this object on every render.
    function hub(...keys) {
      const need = keys.length ? keys : ['selection', 'setSelection'];
      return findProps(p => need.every(k => p[k] !== undefined && p[k] !== null));
    }
    // Next.js page data: game data (characters, weapons, materials) and the
    // localisation tables (__namespaces).
    function pageProps() {
      try {
        if (window.__NEXT_DATA__) return window.__NEXT_DATA__.props.pageProps;
        const tag = document.getElementById('__NEXT_DATA__');
        if (tag) return JSON.parse(tag.textContent).props.pageProps;
      } catch (e) { /* ignore */ }
      return null;
    }
    function strings(ns) {
      const pp = pageProps();
      return (pp && pp.__namespaces && pp.__namespaces[ns]) || {};
    }
    function fiberOf(el) {
      for (const k in el) if (k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')) return el[k];
      return null;
    }

    // ---- Health check ----
    // Each entry: what the Toolkit relies on, and which features need it.
    const CHECKS = [
      { what: 'Planner cards', affects: 'Sections order sync, Set Goals, Roster',
        test: () => { const h = hub('selection', 'setSelection', 'itemList'); return !!h && Array.isArray(h.selection) && typeof h.setSelection === 'function'; } },
      { what: 'Inventory', affects: 'Materials window, Craft, Resin Plan',
        test: () => { const h = hub('inventory', 'materials', 'setInventory'); return !!h && typeof h.setInventory === 'function'; } },
      { what: 'Planner options', affects: 'Resin Plan (world/domain level, daily resin), AR 60 Mora',
        test: () => { const h = hub('options', 'setOptions'); return !!h && typeof h.setOptions === 'function'; } },
      { what: 'Game data', affects: 'names everywhere, Roster, Materials',
        test: () => { const pp = pageProps(); return !!(pp && pp.characters && pp.weapons && pp.materials && pp.__namespaces); } },
      { what: 'Card details', affects: 'Roster, Craft, Sections, Artifact Goals',
        test: () => {
          const w = document.querySelector('[class*="ItemPanel_itemWrapper"]');
          if (!w) return null; // no cards: nothing to check
          let f = fiberOf(w);
          for (let d = 0; f && d < 12; d++, f = f.return) {
            const p = f.memoizedProps;
            if (p && typeof p.index === 'number' && p.item && p.current) return true;
          }
          return false;
        } },
      { what: 'Page styles', affects: 'buttons and windows that copy the site’s look',
        test: () => ['ItemPanel_itemWrapper', 'ItemPanel_nameBar', 'CircleButton_button', 'ColorButton_button',
          'RectButton_button', 'Window_modal', 'Input_inner'].every(c => !!nc(c)) }
    ];
    const health = { checkedAt: 0, results: [], problems: [] };
    function check() {
      const results = CHECKS.map(c => {
        let ok;
        try { ok = c.test(); } catch (e) { ok = false; }
        return { what: c.what, affects: c.affects, ok };
      });
      health.checkedAt = Date.now();
      health.results = results;
      health.problems = results.filter(r => r.ok === false);
      if (health.problems.length) {
        console.warn('[gc-toolkit] Genshin Center seems to have changed; affected:', health.problems.map(p => `${p.what} (${p.affects})`).join('; '));
      }
      return health;
    }
    // Check once the planner has drawn its cards (or after 20s regardless).
    const started = Date.now();
    const wait = setInterval(() => {
      if (document.querySelector('[class*="Farm_itemList"]') || Date.now() - started > 20000) {
        clearInterval(wait);
        setTimeout(check, 1500);
      }
    }, 500);
    return { rootFiber, findProps, hub, pageProps, strings, fiberOf, check, health };
  })();

  // ============================================================
  // 3. Script Options panel
  // ============================================================
  const coreCss = `
    .gct-toast { position: fixed; left: 50%; transform: translateX(-50%); z-index: 100002; max-width: min(540px, 92vw); cursor: pointer;
      padding: 10px 14px; border-radius: 8px; font: 600 14px/1.4 Montserrat, sans-serif; color: #fff; white-space: pre-line;
      background: rgba(30,34,49,0.97); border: 1px solid rgba(255,255,255,0.12); box-shadow: 0 4px 18px rgba(0,0,0,0.5); }
    .gct-toast.bad { background: rgba(160,60,20,0.97); }
    .gct-act { margin-left: 12px; font: 700 13px Montserrat, sans-serif; color: #ffd780; background: none; border: none;
      text-decoration: underline; cursor: pointer; padding: 0; }
    .gcm-health { margin: 0 0 12px; padding: 10px 12px; border-radius: 6px; background: rgba(160,60,20,0.35); border: 1px solid rgba(255,150,90,0.6);
      font: 600 13px/1.45 Montserrat, sans-serif; color: #ece5d8; }
    .gcm-health b { color: #ffb86b; }
    .gcm-health ul { margin: 6px 0 0 18px; padding: 0; }
    .gcb-body { padding: 4px 14px 14px; }
    .gcb-row { display: flex; flex-wrap: wrap; gap: 8px; }
    .gcb-row.end { justify-content: flex-end; margin-top: 8px; }
    .gcb-btn { font: 700 13px Montserrat, sans-serif; padding: 7px 14px; border-radius: 16px; border: 1px solid rgba(56,166,194,0.5);
      background: rgba(56,166,194,0.15); color: #ece5d8; cursor: pointer; }
    .gcb-btn.go { background: rgb(20,167,108); border-color: rgb(20,167,108); color: #fff; }
    .gcb-btn:disabled { opacity: 0.35; cursor: default; }
    .gcb-ta { width: 100%; box-sizing: border-box; margin-top: 8px; min-height: 70px; resize: vertical; border-radius: 6px; border: none;
      background: rgba(236,229,216,0.9); color: #1e1e28; font: 12px/1.4 monospace; padding: 6px 8px; }
    .gct-ask { position: fixed; inset: 0; z-index: 100001; background: rgba(10,10,20,0.75); display: flex; align-items: center; justify-content: center;
      font-family: Montserrat, sans-serif; }
    .gct-ask-win { width: min(440px, calc(100vw - 24px)); background: #1e2231; border-radius: 8px; border: 1px solid rgba(255,255,255,0.1);
      box-shadow: 0 0 12px rgba(0,0,0,0.9); padding: 16px 18px 14px; color: #ece5d8; }
    .gct-ask-win h3 { margin: 0 0 8px; font: 700 16px Montserrat, sans-serif; color: #ffd780; }
    .gct-ask-body { font: 600 13px/1.5 Montserrat, sans-serif; white-space: pre-line; color: rgba(236,229,216,0.9); max-height: 50vh; overflow: auto; }
    .gct-ask-btns { display: flex; justify-content: flex-end; gap: 8px; margin-top: 14px; }
    .gct-ask-btns button { font: 700 13px Montserrat, sans-serif; padding: 6px 14px; border-radius: 15px; border: none; cursor: pointer; }
    .gct-ask-btns .no { background: rgba(219,207,184,0.18); color: #ece5d8; }
    .gct-ask-btns .yes { background: rgb(20,167,108); color: #fff; }
    .gct-ask-btns .yes.danger { background: rgb(252,68,69); }
    .gcm-mlink { display: block; margin: 4px auto 10px; font: 700 14px Montserrat, sans-serif; padding: 7px 18px; border-radius: 18px;
      border: 1px solid rgba(56,166,194,0.6); background: rgba(56,166,194,0.18); color: #ece5d8; cursor: pointer; }
    .gcm-root { position: fixed; inset: 0; z-index: 10005; font-family: Montserrat, Helvetica, Arial, sans-serif; color: #ccc; }
    .gcm-root * { box-sizing: border-box; }
    .gcm-root h3, .gcm-root h4, .gcm-root p { margin: 0; }
    .gcm-win { display: flex; position: fixed; inset: 0; justify-content: center; background-color: rgba(10,10,20,0.96); }
    .gcm-modal { position: fixed; top: 50%; transform: translateY(-50%); display: grid; grid-template-rows: auto 1fr auto;
      max-height: 95%; max-width: 96vw; background-color: #1e2231; border-radius: 5px; overflow: hidden; }
    .gcm-radio { display: flex; flex-direction: column; align-items: center; justify-content: space-between; width: 100%; min-width: 100px; height: 100%; transition: opacity 0.2s; }
    .gcm-radio.gcm-off { opacity: 0.4; }
    .gcm-label { font-weight: 600; text-align: center; margin-bottom: 5px; display: flex; align-items: center; justify-content: center; gap: 8px; }
    .gcm-info { display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 16px; border-radius: 100%;
      background: rgba(255,255,255,0.2); color: #1e2231; font-size: 11px; font-weight: 800; cursor: help; flex-shrink: 0; }
    .gcm-options { display: flex; isolation: isolate; width: 100%; background-color: rgba(0,0,0,0.4); border-radius: 5px; padding: 2px; border: 1px solid rgba(56,166,194,0.4); }
    .gcm-option { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; margin: auto;
      padding: 3px; cursor: pointer; font-weight: 600; font-size: 18px; text-align: center; background: none; border: none; font-family: inherit; }
    .gcm-selected { position: absolute; background-color: #38a6c2; top: 0; width: 100%; height: 100%; border-radius: 4px; z-index: -1; }
    .gcm-warn { position: fixed; left: 50%; top: 8px; transform: translateX(-50%); z-index: 10001; max-width: min(640px, 94vw);
      background: #3a1e22; color: #ffd5d5; border: 1px solid rgba(255,120,120,0.6); border-radius: 6px; padding: 10px 36px 10px 14px;
      font: 600 13px Montserrat, sans-serif; box-shadow: 0 6px 18px rgba(0,0,0,0.5); }
    .gcm-warn button { position: absolute; right: 8px; top: 6px; background: none; border: none; color: #ffd5d5; font-size: 16px; cursor: pointer; }
    h4[data-gcm-link] { margin-top: 6px !important; }
    /* --- Script Options window --- */
    .gco-root { position: fixed; inset: 0; z-index: 10000; display: flex; align-items: center; justify-content: center;
      background: rgba(10,10,20,0.92); font-family: Montserrat, Helvetica, Arial, sans-serif; color: #ccc; }
    .gco-root * { box-sizing: border-box; }
    .gco-root h2, .gco-root h3, .gco-root p { margin: 0; }
    .gco-win { width: min(860px, 96vw); height: min(640px, calc(100% - 24px)); background: #1e2231; border-radius: 6px;
      box-shadow: 0 0 12px rgba(0,0,0,0.8); display: grid; grid-template-rows: auto minmax(0, 1fr) auto; overflow: hidden; }
    .gco-head { display: flex; align-items: baseline; gap: 10px; padding: 12px 18px; border-bottom: 1px solid rgba(255,255,255,0.07);
      background: linear-gradient(160deg, rgba(40,44,62,0.95) 0%, rgba(120,90,60,0.45) 100%); }
    .gco-head h2 { font-size: 22px; font-weight: 800; color: #ece5d8; }
    .gco-head small { font-size: 12px; color: rgba(236,229,216,0.5); }
    .gco-search { margin-left: auto; align-self: center; width: 200px; font: 600 13px Montserrat, sans-serif; padding: 6px 10px;
      border-radius: 14px; border: 1px solid rgba(255,255,255,0.18); background: rgba(0,0,0,0.3); color: #ece5d8; outline: none; }
    .gco-search:focus { border-color: #38a6c2; }
    .gco-empty { padding: 20px 4px; color: rgba(236,229,216,0.6); font-size: 14px; }
    .gco-help { padding: 10px 14px 12px; }
    .gco-fine { margin-top: 8px !important; font-size: 12px; color: rgba(236,229,216,0.55); line-height: 1.4; }
    .gco-check { display: flex; gap: 10px; padding: 5px 0; font-size: 13px; color: #ddd; }
    .gco-check b { width: 16px; color: #8de3a6; }
    .gco-check.bad b, .gco-check.bad { color: #ffb86b; }
    .gco-check small { display: block; font-size: 11.5px; color: rgba(236,229,216,0.5); }
    .gco-new { font-size: 13px; color: #ddd; margin-bottom: 6px; }
    .gco-new b { color: #ffd780; }
    .gco-new ul { margin: 4px 0 0 18px; padding: 0; line-height: 1.5; }
    .gco-x { margin-left: 10px; background: none; border: none; font-size: 20px; color: rgba(236,229,216,0.6); cursor: pointer; }
    .gco-x:hover { color: #ece5d8; }
    .gco-body { display: grid; grid-template-columns: 210px minmax(0, 1fr); min-height: 0; }
    .gco-nav { border-right: 1px solid rgba(255,255,255,0.07); padding: 10px 8px; display: flex; flex-direction: column; gap: 3px;
      background: rgba(0,0,0,0.15); }
    .gco-nav button { display: flex; align-items: center; gap: 9px; width: 100%; text-align: left; border: none; background: none;
      color: #ccc; font: 600 14px Montserrat, sans-serif; padding: 9px 10px; border-radius: 5px; cursor: pointer; }
    .gco-nav button:hover { background: rgba(255,255,255,0.05); }
    .gco-nav button.on { background: rgba(56,166,194,0.18); color: #ece5d8; box-shadow: inset 3px 0 0 #38a6c2; }
    .gco-nav .ic { width: 20px; text-align: center; }
    .gco-nav .dot { margin-left: auto; width: 8px; height: 8px; border-radius: 50%; background: #8de3a6; flex-shrink: 0; }
    .gco-nav .dot.off { background: rgba(255,255,255,0.18); }
    .gco-pane { overflow: auto; padding: 16px 20px; }
    .gco-feature { background: #1e1e28; border-radius: 6px; box-shadow: 0 0 4px rgba(0,0,0,0.8); margin-bottom: 14px; }
    .gco-master { display: flex; align-items: center; gap: 12px; padding: 12px 14px; }
    .gco-master .txt { flex: 1; min-width: 0; }
    .gco-master h3 { font-size: 16px; font-weight: 700; color: #ffd780; }
    .gco-master p, .gco-row .txt p { margin-top: 2px; font-size: 12px; color: rgba(236,229,216,0.55); line-height: 1.35; }
    .gco-subs { border-top: 1px solid rgba(255,255,255,0.06); padding: 4px 0; }
    .gco-row { display: flex; align-items: center; gap: 12px; padding: 8px 14px 8px 30px; transition: opacity 0.15s; }
    .gco-row + .gco-row { border-top: 1px solid rgba(255,255,255,0.04); }
    .gco-row.nested { padding-left: 52px; }
    .gco-row .txt { flex: 1; min-width: 0; }
    .gco-row .txt b { font-size: 14px; font-weight: 600; color: #ddd; }
    .gco-row.dim, .gco-chip.dim { opacity: 0.38; pointer-events: none; }
    .gco-sw { flex-shrink: 0; width: 40px; height: 22px; border-radius: 11px; border: none; padding: 0; background: rgba(255,255,255,0.15);
      position: relative; cursor: pointer; }
    .gco-sw::after { content: ''; position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%;
      background: #ccc; transition: left 0.15s; }
    .gco-sw.on { background: #38a6c2; }
    .gco-sw.on::after { left: 21px; background: #fff; }
    .gco-seg { flex-shrink: 0; display: inline-flex; border: 1px solid rgba(56,166,194,0.5); border-radius: 5px; overflow: hidden; }
    .gco-seg button { font: 600 12.5px Montserrat, sans-serif; padding: 4px 10px; color: #ccc; background: none; border: none; cursor: pointer; }
    .gco-seg button.on { background: #38a6c2; color: #000; }
    .gco-chiphead { padding: 8px 14px 2px 30px; font-size: 12px; font-weight: 700; color: rgba(236,229,216,0.6);
      text-transform: uppercase; letter-spacing: 0.6px; }
    .gco-chips { display: flex; flex-wrap: wrap; gap: 6px; padding: 4px 14px 10px 30px; }
    .gco-chip { font: 600 13px Montserrat, sans-serif; padding: 5px 11px; border-radius: 14px; border: 1px solid rgba(56,166,194,0.5);
      color: #ccc; cursor: pointer; background: none; }
    .gco-chip.on { background: #38a6c2; color: #000; border-color: #38a6c2; }
    .gco-chip.na { opacity: 0.35; cursor: not-allowed; border-style: dashed; }
    .gco-note { padding: 4px 14px 10px 30px; font-size: 12px; color: rgba(236,229,216,0.55); }
    .gco-foot { display: flex; align-items: center; gap: 10px; padding: 10px 18px; border-top: 1px solid rgba(255,255,255,0.07); }
    .gco-foot .gco-note { margin-left: auto; padding: 0; }
    .gco-foot .gco-note b { color: #ffd780; }
    .gco-btn { font: 700 13px Montserrat, sans-serif; padding: 8px 16px; border-radius: 18px; border: none; cursor: pointer; }
    .gco-btn.ghost { background: none; color: rgba(236,229,216,0.7); }
    .gco-btn.ghost:hover { color: #ece5d8; }
    .gco-btn.save { background: #ece5d8; color: #1e1e28; }
    .gco-btn.save:disabled { opacity: 0.4; cursor: default; }
    @media (max-width: 640px) {
      .gco-win { width: calc(100vw - 16px); }
      .gco-head { flex-wrap: wrap; }
      .gco-search { order: 3; width: 100%; margin: 6px 0 0; }
      .gco-x { margin-left: auto; }
      .gco-body { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); }
      .gco-nav { flex-direction: row; overflow-x: auto; border-right: none; border-bottom: 1px solid rgba(255,255,255,0.07);
        padding: 6px; scrollbar-width: none; }
      .gco-nav::-webkit-scrollbar { display: none; }
      .gco-nav button { width: auto; flex-shrink: 0; padding: 7px 10px; }
      .gco-nav .dot { margin-left: 2px; }
      .gco-pane { padding: 12px; }
      .gco-row { padding-left: 16px; }
      .gco-row.nested { padding-left: 30px; }
      .gco-chips, .gco-chiphead, .gco-subs > .gco-note { padding-left: 16px; }
      .gco-foot { display: grid; grid-template-columns: 1fr auto auto; gap: 6px 8px; padding: 8px 12px; }
      .gco-foot .gco-note { grid-column: 1 / -1; grid-row: 1; margin: 0; text-align: center; }
      .gco-foot .gco-reset { padding-left: 0; text-align: left; }
      .gco-btn { padding: 7px 12px; }
    }
  `;
  const coreStyle = document.createElement('style');
  coreStyle.textContent = coreCss;
  document.head.appendChild(coreStyle);

  let panel = null; // { root, draft }

  // The window's pages. Each feature card has a master switch (its key) and
  // the options that belong to it; `chips` groups many on/off options into one
  // row. Every key here is an option in GROUPS, which stays the single source
  // for defaults, storage and parent rules.
  const PANEL_PAGES = [
    { id: 'planner', icon: '▦', title: 'Planner page', features: [
      { key: 'sections', title: 'Sections', desc: 'Group your cards into named, coloured sections you can collapse and reorder.',
        rows: ['orderSync', 'priorityTakeover', 'secPortraits', 'secStyle'] },
      { key: 'row', title: 'Second button row', desc: 'The buttons you pin, then ☰ Toolkit: a menu with every Toolkit tool, pinned or not.',
        chips: { head: 'Pinned to the row', keys: ['rowAddSection', 'rowMaterials', 'rowGoals', 'rowRoster', 'pinPriority', 'pinPauseAll', 'pinCollapse', 'rowMissing'] },
        rowsAfter: ['rowCaptions'],
        note: 'When the row is off, the Roster and Materials buttons move to the site’s own row.' },
      { key: null, title: 'Cards', desc: 'Changes to the planner’s own character and weapon cards.',
        rows: ['cardLayout', 'cardMenu'],
        chips: { head: 'Buttons kept on the card', keys: ['cardShowEdit', 'cardShowAscend', 'cardShowCraft', 'cardShowSection', 'cardShowPause', 'cardShowRemove'] },
        rowsAfter: ['matProgress', 'trashConfirm'],
        note: 'Everything you don’t keep is in the card’s ☰ menu.' },
      { key: null, title: 'Inventory, sidebar and messages', desc: 'Small conveniences in the site’s inventory dialogs and sidebar.',
        rows: ['wheel', ['wheelHover'], 'panelCollapse', 'ar60', 'toastPos'] }
    ]},
    { id: 'roster', icon: '▤', title: 'Roster', features: [
      { key: 'roster', title: 'Roster tables', desc: 'Every character and weapon on the planner in sortable, filterable tables.',
        rows: ['rosterHotkey', 'rosterDefaultTab', 'rosterActiveOnly', 'rosterRowActions', 'rosterMatFilter', 'rosterPanelView', 'rosterBoost'] }
    ]},
    { id: 'materials', icon: '❖', title: 'Materials', features: [
      { key: 'materials', title: 'Materials window', desc: 'Every material family your active entries need, plus the 7-day Resin Plan.',
        rows: ['materialsHotkey'],
        chips: { head: 'Tabs', keys: ['matWeekly', 'matTalent', 'matWeapon', 'matEnemy', 'matGems', 'matLocal', 'matResin'] },
        rowsAfter: ['matTips', 'matShortLine', 'matDayChips', 'matResinArtifacts'] }
    ]},
    { id: 'goals', icon: '🎯', title: 'Goals & artifacts', features: [
      { key: 'goalsPane', title: 'Set Goals', desc: 'Set goals on active characters/weapons or one section: a custom target, the next step, or max. Nothing is set below where it is now.' },
      { key: 'craft', title: 'Craft for a character', desc: 'A ⚗ button next to Ascend on each card crafts what that card counts as crafted, without changing its level: lower tiers out, crafted tier in, Mora out, plus any crafting-bonus extras. Undo from ☰ Toolkit.' },
      { key: 'artifacts', title: 'Artifact Goals', desc: 'Named artifact builds per character (sets, main stats, substats) under each character card.',
        rows: ['artCardChecks'] }
    ]},
    { id: 'missing', icon: '◌', title: 'Missing list', custom: 'missing', when: () => !!window.__gcMissing, features: [
      { key: null, title: 'Missing characters & weapons', desc: 'From the separate Missing script: lists what has no card in your planner.',
        rows: ['missingSiteButton'] }
    ]},
    { id: 'backup', icon: '⇩', title: 'Backup & restore', custom: 'backup', features: [] },
    { id: 'help', icon: '?', title: 'Help & about', custom: 'help', features: [] }
  ];
  // Short chip labels; the full label stays in the tooltip.
  const CHIP_LABELS = {
    rowAddSection: '＋ Section', pinPauseAll: '⏸ Pause / ▶ Resume all', pinCollapse: '⊟ Collapse / ⊞ Expand all',
    rowGoals: '🎯 Set Goals', rowRoster: '▤ Roster', rowMissing: '◌ Missing',
    cardShowEdit: '✎ Edit', cardShowAscend: '✦ Ascend', cardShowCraft: '⚗ Craft', cardShowSection: '● Section', cardShowPause: '⏻ Pause', cardShowRemove: '🗑 Remove', rowMaterials: '❖ Materials', pinPriority: '⇅ Priority',
    matWeekly: 'Weekly bosses', matTalent: 'Talent books', matWeapon: 'Weapon materials', matEnemy: 'Enemy drops',
    matGems: 'Gems', matLocal: 'Local specialties', matResin: 'Resin Plan'
  };
  const OPT = Object.fromEntries(ALL_OPTIONS.map(o => [o.key, o]));
  const PANEL_PAGE_KEY = 'gc-toolkit-options-page';

  function renderPanel() {
    if (!panel) return;
    const { draft } = panel;
    const page = visiblePages().find(p => p.id === panel.page) || PANEL_PAGES[0];
    const keepScroll = panel.pane.scrollTop;
    const set = (k, v) => { draft[k] = v; renderPanel(); };

    // Side menu
    const q = (panel.query || '').trim().toLowerCase();
    panel.nav.innerHTML = '';
    for (const p of visiblePages()) {
      const b = document.createElement('button');
      b.type = 'button';
      if (p === page && !q) b.className = 'on';
      const masters = p.features.map(f => f.key).filter(Boolean);
      const on = masters.some(k => draft[k] === true);
      b.innerHTML = `<span class="ic">${p.icon}</span><span class="nm">${p.title}</span>${p.custom ? '' : `<span class="dot${on ? '' : ' off'}"></span>`}`;
      b.addEventListener('click', () => {
        panel.page = p.id;
        panel.query = '';
        if (panel.search) panel.search.value = '';
        try { localStorage.setItem(PANEL_PAGE_KEY, p.id); } catch (e) { /* ignore */ }
        panel.pane.scrollTop = 0;
        renderPanel();
      });
      panel.nav.appendChild(b);
    }
    // Phones: the page list scrolls sideways; keep the open page's tab in view.
    const onTab = panel.nav.querySelector('button.on');
    if (onTab && panel.nav.scrollWidth > panel.nav.clientWidth) {
      panel.nav.scrollLeft = Math.max(0, onTab.offsetLeft - (panel.nav.clientWidth - onTab.offsetWidth) / 2);
    }

    // Page
    const pane = panel.pane;
    pane.innerHTML = '';
    // Site health: say plainly if Genshin Center changed under us.
    if (SITE.health.problems.length) {
      const warn = document.createElement('div');
      warn.className = 'gcm-health';
      warn.innerHTML = '<b>Genshin Center seems to have changed.</b> These may not work until the Toolkit is updated:';
      const ul = document.createElement('ul');
      for (const p of SITE.health.problems) {
        const li = document.createElement('li');
        li.textContent = `${p.affects} (can't read: ${p.what})`;
        ul.appendChild(li);
      }
      warn.appendChild(ul);
      pane.appendChild(warn);
    }
    const toggle = (k) => {
      const s = document.createElement('button');
      s.type = 'button';
      s.className = 'gco-sw' + (draft[k] === true ? ' on' : '');
      s.setAttribute('role', 'switch');
      s.setAttribute('aria-checked', String(draft[k] === true));
      s.setAttribute('data-gcm-opt', k);
      s.addEventListener('click', () => set(k, !draft[k]));
      return s;
    };
    const seg = (o) => {
      const g = document.createElement('span');
      g.className = 'gco-seg';
      g.setAttribute('data-gcm-opt', o.key);
      for (const [v, text] of o.choices) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = text;
        if (draft[o.key] === v) b.className = 'on';
        b.addEventListener('click', () => set(o.key, v));
        g.appendChild(b);
      }
      return g;
    };
    const row = (k, nested) => {
      const o = OPT[k];
      const r = document.createElement('div');
      r.className = 'gco-row' + (nested ? ' nested' : '') + (parentsOn(draft, o) ? '' : ' dim');
      const t = document.createElement('div');
      t.className = 'txt';
      t.innerHTML = `<b></b>${o.info ? '<p></p>' : ''}`;
      t.querySelector('b').textContent = o.label;
      if (o.info) t.querySelector('p').textContent = o.info;
      r.appendChild(t);
      r.appendChild(o.choices ? seg(o) : toggle(k));
      return r;
    };
    const rows = (list, into) => {
      for (const it of list || []) {
        if (Array.isArray(it)) it.forEach(k => into.appendChild(row(k, true)));
        else into.appendChild(row(it, false));
      }
    };
    if (q) {
      // Search: every matching setting, grouped by the page it lives on.
      const hits = ALL_OPTIONS.filter(o => `${o.label} ${o.info || ''}`.toLowerCase().includes(q));
      let shown = 0;
      for (const p of visiblePages()) {
        const keys = pageKeys(p).filter(k => hits.some(o => o.key === k));
        if (!keys.length) continue;
        const card = document.createElement('div');
        card.className = 'gco-feature';
        card.innerHTML = '<div class="gco-master"><div class="txt"><h3></h3></div></div><div class="gco-subs"></div>';
        card.querySelector('h3').textContent = `${p.icon} ${p.title}`;
        for (const k of keys) card.querySelector('.gco-subs').appendChild(row(k, false));
        pane.appendChild(card);
        shown += keys.length;
      }
      if (!shown) {
        const n = document.createElement('p');
        n.className = 'gco-empty';
        n.textContent = `No settings match “${panel.query.trim()}”.`;
        pane.appendChild(n);
      }
    }
    if (!q && page.custom === 'backup') renderBackupPage(pane);
    if (!q && page.custom === 'help') renderHelpPage(pane);
    for (const f of (q ? [] : page.features)) {
      const card = document.createElement('div');
      card.className = 'gco-feature';
      const head = document.createElement('div');
      head.className = 'gco-master';
      const t = document.createElement('div');
      t.className = 'txt';
      t.innerHTML = '<h3></h3><p></p>';
      t.querySelector('h3').textContent = f.title;
      t.querySelector('p').textContent = f.desc;
      head.appendChild(t);
      if (f.key) head.appendChild(toggle(f.key));
      card.appendChild(head);
      const hasSubs = (f.rows && f.rows.length) || f.chips || f.rowsAfter || f.note;
      if (hasSubs) {
        const subs = document.createElement('div');
        subs.className = 'gco-subs';
        rows(f.rows, subs);
        if (f.chips) {
          const h = document.createElement('div');
          h.className = 'gco-chiphead';
          h.textContent = f.chips.head;
          subs.appendChild(h);
          const wrap = document.createElement('div');
          wrap.className = 'gco-chips';
          for (const k of f.chips.keys) {
            const o = OPT[k];
            const c = document.createElement('button');
            c.type = 'button';
            c.textContent = CHIP_LABELS[k] || o.label;
            c.setAttribute('data-gcm-opt', k);
            // A chip whose other feature is off can't be used: say which.
            const others = (Array.isArray(o.parent) ? o.parent : o.parent ? [o.parent] : []).filter(p => p !== f.key);
            const missing = others.filter(p => draft[p] !== true);
            if (missing.length) {
              c.className = 'gco-chip na';
              c.title = `Turn on ${missing.map(p => (OPT[p] && OPT[p].label) || p).join(' and ')} first`;
            } else {
              // Fades with its card only if it depends on the card's switch
              // (Roster / Materials buttons still work with the row off).
              c.className = 'gco-chip' + (draft[k] === true ? ' on' : '') + (parentsOn(draft, o) ? '' : ' dim');
              c.title = o.label + (o.info ? ` — ${o.info}` : '');
              c.addEventListener('click', () => set(k, !draft[k]));
            }
            wrap.appendChild(c);
          }
          subs.appendChild(wrap);
        }
        rows(f.rowsAfter, subs);
        if (f.note) {
          const n = document.createElement('div');
          n.className = 'gco-note';
          n.textContent = f.note;
          subs.appendChild(n);
        }
        card.appendChild(subs);
      }
      pane.appendChild(card);
    }
    if (!q && page.custom === 'missing') renderMissingExtra(pane);
    pane.scrollTop = keepScroll;

    // Footer
    const changed = ALL_OPTIONS.filter(o => draft[o.key] !== SETTINGS[o.key]).length;
    panel.note.innerHTML = changed
      ? `<b>${changed} change${changed === 1 ? '' : 's'}</b> · apply after the page reloads`
      : 'No changes';
    panel.save.disabled = !changed;
    panel.reset.style.visibility = (!q && pageKeys(page).length) ? '' : 'hidden';
  }

  const visiblePages = () => PANEL_PAGES.filter(p => !p.when || p.when());
  // Every setting shown on a page.
  function pageKeys(p) {
    const flat = (l) => (l || []).flatMap(x => (Array.isArray(x) ? x : [x]));
    return [...new Set(p.features.flatMap(f => [f.key, ...flat(f.rows), ...(f.chips ? f.chips.keys : []), ...flat(f.rowsAfter)]).filter(Boolean))];
  }

  // "Help & about": version, what changed, the site check in plain words,
  // and a ready-made problem report for GitHub.
  const REPO = 'https://github.com/Azrane/tampermonkey-scripts';
  const WHATS_NEW = [
    ['1.19.1', ['Resin Plan: Transient and Fragile Resin pay for triple claims directly, after Condensed, like in game; world bosses convert them to Original']],
    ['1.19.0', ['Card ☰ menu: choose which card buttons stay visible (Ascend, Craft and Pause by default); the rest move into the menu',
      'Material tiles: the number strip fills to show progress while you have part of a material',
      'Opt-in two-row card layout: one full-width card per line (Planner page → Cards)']],
    ['1.18.0', ['Search box and “Reset this page” in Script Options', 'Help & about page with a site check and problem report',
      'New switches: section button, collapsed portraits, section look, Roster blue boosts, Materials shortfall line and day chips, message position',
      'Missing list: in the ☰ Toolkit menu (works on phones), with its own settings page']],
  ];
  function problemReport() {
    const h = SITE.check();
    const lines = [`Toolkit ${VERSION}`, window.__gcMissing && window.__gcMissing.version ? `Missing script ${window.__gcMissing.version}` : null,
      `Page language: ${document.documentElement.lang || '?'}`, `Screen: ${window.innerWidth}×${window.innerHeight}`, '', 'Site check:',
      ...h.results.map(r => `- ${r.what}: ${r.ok === null ? 'n/a' : r.ok ? 'ok' : 'PROBLEM'}`)].filter(x => x !== null);
    return lines.join('\n');
  }
  function renderHelpPage(pane) {
    const h = SITE.check();
    const box = (title, desc) => {
      const c = document.createElement('div');
      c.className = 'gco-feature';
      c.innerHTML = '<div class="gco-master"><div class="txt"><h3></h3><p></p></div></div><div class="gco-subs gco-help"></div>';
      c.querySelector('h3').textContent = title;
      c.querySelector('p').textContent = desc;
      pane.appendChild(c);
      return c.querySelector('.gco-help');
    };
    const about = box(`Genshin Center Toolkit v${VERSION}`, 'Adds sections, a Roster, a Materials window with a Resin Plan, Set Goals, Artifact Goals and more to the planner. Every part can be switched off on these pages.');
    about.innerHTML = `<div class="gcb-row">
      <button type="button" class="gcb-btn" data-h="report">⚑ Report a problem</button>
      <button type="button" class="gcb-btn" data-h="copy">⧉ Copy details</button>
      <button type="button" class="gcb-btn" data-h="home">↗ Install page</button></div>
      <p class="gco-fine">Report a problem opens GitHub with your Toolkit version and the site check filled in. Nothing else about you or your planner is included.</p>`;
    about.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-h]');
      if (!b) return;
      const act = b.getAttribute('data-h');
      if (act === 'report') {
        const body = `What happened:\n\n\nWhat you expected:\n\n\n---\n${problemReport()}`;
        window.open(`${REPO}/issues/new?title=${encodeURIComponent('Toolkit: ')}&body=${encodeURIComponent(body)}`, '_blank', 'noopener');
      } else if (act === 'copy') {
        try { await navigator.clipboard.writeText(problemReport()); notify('Details copied.'); }
        catch (e2) { notifyBad('Your browser didn’t allow copying.'); }
      } else if (act === 'home') {
        window.open(`${REPO}#readme`, '_blank', 'noopener');
      }
    });
    const bad = h.results.filter(r => r.ok === false).length;
    const chk = box('Site check', bad ? `${bad} part${bad === 1 ? '' : 's'} of Genshin Center couldn’t be read. The features listed may not work until the Toolkit is updated.`
      : 'The Toolkit can read everything it needs from Genshin Center.');
    chk.innerHTML = h.results.map(r => `<div class="gco-check ${r.ok === false ? 'bad' : ''}"><b>${r.ok === null ? '–' : r.ok ? '✓' : '✗'}</b>
      <span>${escapeHtml(r.what)}<small>${escapeHtml(r.affects)}</small></span></div>`).join('');
    const nw = box('What’s new', 'Changes in the latest versions.');
    nw.innerHTML = WHATS_NEW.map(([v, items]) => `<div class="gco-new"><b>${v}</b><ul>${items.map(i => `<li>${escapeHtml(i)}</li>`).join('')}</ul></div>`).join('');
    const rs = box('Reset everything', 'Puts every switch on every page back to its default. Nothing changes until you press Save & reload.');
    rs.innerHTML = '<div class="gcb-row"><button type="button" class="gcb-btn">Reset all settings</button></div>';
    rs.querySelector('button').addEventListener('click', () => {
      for (const o of ALL_OPTIONS) panel.draft[o.key] = o.def;
      renderPanel();
      notify('All settings reset. Press Save & reload to keep it, or Cancel.');
    });
  }
  // Missing page: what's hidden, and a way to bring it all back.
  function renderMissingExtra(pane) {
    const m = window.__gcMissing;
    if (!m) return;
    const c = document.createElement('div');
    c.className = 'gco-feature';
    const n = typeof m.hiddenCounts === 'function' ? m.hiddenCounts() : null;
    c.innerHTML = `<div class="gco-master"><div class="txt"><h3>Hidden items</h3><p></p></div></div>
      <div class="gco-subs gco-help"><div class="gcb-row"><button type="button" class="gcb-btn" data-m="open">◌ Open the Missing list</button>
      <button type="button" class="gcb-btn" data-m="unhide">Unhide everything</button></div></div>`;
    c.querySelector('p').textContent = n ? `${n.c} character${n.c === 1 ? '' : 's'} and ${n.w} weapon${n.w === 1 ? '' : 's'} hidden from the list.`
      : 'Update the Missing script to see what’s hidden here.';
    const un = c.querySelector('[data-m="unhide"]');
    if (!n || !(n.c + n.w) || typeof m.unhideAll !== 'function') un.disabled = true;
    c.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-m]');
      if (!b || b.disabled) return;
      if (b.getAttribute('data-m') === 'open') { closePanel(); m.open(); return; }
      if (await askConfirm({ title: 'Unhide everything?', body: 'Every hidden character and weapon goes back on the Missing list.', ok: 'Unhide' })) {
        m.unhideAll();
        renderPanel();
        notify('Everything is back on the Missing list.');
      }
    });
    pane.appendChild(c);
  }

  // The site's ad bars are fixed to the bottom at z-index 99999 and would
  // cover the footer; keep the window above them.
  function bottomReserve() {
    let reserve = 0;
    for (const e of document.querySelectorAll('[id$="-adhesive"], [class*="adhesive"]')) {
      const cs = window.getComputedStyle(e);
      if (cs.position !== 'fixed' || cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = e.getBoundingClientRect();
      if (r.height < 10 || r.width < 100) continue;
      if (r.bottom >= window.innerHeight - 2 && r.top > window.innerHeight / 2) {
        reserve = Math.max(reserve, Math.ceil(window.innerHeight - r.top));
      }
    }
    return reserve;
  }
  function fitPanel() {
    if (!panel) return;
    // Ad bars animate in and change height; keep the largest seen while open.
    const reserve = panel.reserve = Math.max(panel.reserve || 0, bottomReserve());
    panel.root.style.paddingBottom = `${reserve}px`;
  }

  function onPanelKey(e) {
    if (panel && e.key === 'Escape' && !document.querySelector('.gct-ask')) { e.stopImmediatePropagation(); closePanel(); }
  }

  function openPanel(pageId) {
    if (panel) {
      if (typeof pageId === 'string') { panel.page = pageId; panel.pane.scrollTop = 0; renderPanel(); }
      return;
    }
    const root = document.createElement('div');
    root.className = 'gco-root';
    root.setAttribute('data-gcm-panel', '1');
    const win = document.createElement('div');
    win.className = 'gco-win';
    win.innerHTML = `
      <div class="gco-head"><h2>Script Options</h2><small>Toolkit v${VERSION}</small>
        <input type="search" class="gco-search" placeholder="Search settings" aria-label="Search settings">
        <button type="button" class="gco-x" title="Close (Esc)">✕</button></div>
      <div class="gco-body"><nav class="gco-nav"></nav><div class="gco-pane"></div></div>
      <div class="gco-foot">
        <button type="button" class="gco-btn ghost gco-reset">Reset this page</button>
        <span class="gco-note"></span>
        <button type="button" class="gco-btn ghost gco-cancel">Cancel</button>
        <button type="button" class="gco-btn save gco-save">Save &amp; reload</button>
      </div>`;
    root.appendChild(win);
    root.addEventListener('mousedown', (e) => { if (e.target === root) closePanel(); });
    document.body.appendChild(root);
    let page = 'planner';
    try { page = localStorage.getItem(PANEL_PAGE_KEY) || 'planner'; } catch (e) { /* ignore */ }
    if (typeof pageId === 'string') page = pageId;
    panel = {
      root, nav: win.querySelector('.gco-nav'), pane: win.querySelector('.gco-pane'),
      note: win.querySelector('.gco-note'), save: win.querySelector('.gco-save'),
      reset: win.querySelector('.gco-reset'), search: win.querySelector('.gco-search'), query: '',
      draft: Object.assign({}, SETTINGS), page
    };
    win.querySelector('.gco-x').addEventListener('click', closePanel);
    win.querySelector('.gco-cancel').addEventListener('click', closePanel);
    win.querySelector('.gco-reset').addEventListener('click', () => {
      const page = visiblePages().find(p => p.id === panel.page) || PANEL_PAGES[0];
      for (const k of pageKeys(page)) panel.draft[k] = OPT[k].def;
      renderPanel();
    });
    panel.search.addEventListener('input', () => { panel.query = panel.search.value; panel.pane.scrollTop = 0; renderPanel(); });
    panel.save.addEventListener('click', () => {
      const changed = ALL_OPTIONS.some(o => panel.draft[o.key] !== SETTINGS[o.key]);
      if (!changed) return;
      saveSettings(panel.draft);
      closePanel();
      location.reload();
    });
    window.addEventListener('keydown', onPanelKey, true);
    fitPanel();
    window.addEventListener('resize', fitPanel);
    panel.fitTimer = setInterval(fitPanel, 500); // ad bars can appear or grow while open
    renderPanel();
  }
  function closePanel() {
    if (!panel) return;
    clearInterval(panel.fitTimer);
    panel.root.remove();
    panel = null;
    window.removeEventListener('keydown', onPanelKey, true);
    window.removeEventListener('resize', fitPanel);
  }

  // "Script Options" link right under the site's "More Options" link.
  function ensureOptionsLink() {
    // Phones: the site's planner options open as a full-screen "Options"
    // window instead of the sidebar panel, so add a button under its title.
    for (const t of document.querySelectorAll('[class*="PlannerOptions_windowTitle"]')) {
      if (t.parentElement && t.parentElement.querySelector('[data-gcm-mlink]')) continue;
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('data-gcm-mlink', '1');
      b.className = 'gcm-mlink';
      b.textContent = '⚙ Script Options';
      b.addEventListener('click', (e) => { e.stopPropagation(); openPanel(); });
      t.insertAdjacentElement('afterend', b);
    }
    for (const h of document.querySelectorAll('h4')) {
      if (h.hasAttribute('data-gcm-link')) continue;
      const parent = h.parentElement;
      if (!parent || !String(parent.className).includes('PlannerOptions_optionContent')) continue;
      if (parent.querySelector(':scope > h4[data-gcm-link]')) continue;
      const link = document.createElement('h4');
      link.setAttribute('data-gcm-link', '1');
      link.textContent = 'Script Options';
      link.addEventListener('click', (e) => { e.stopPropagation(); openPanel(); });
      h.insertAdjacentElement('afterend', link);
    }
  }
  CLOCK.every(1000, ensureOptionsLink, { onChange: true });
  setTimeout(ensureOptionsLink, 300);

  // ============================================================
  // 3b. Backup & restore
  // ============================================================
  // One bundle of everything the Toolkit keeps in this browser (plus the
  // Missing script's list), as a .json file or as text. The site's own
  // planner isn't included: your account syncs that. Undo records aren't
  // either. Restoring shows what's inside, asks first, keeps your current
  // data for Undo, then reloads so every part reads the restored data.
  const BACKUP_KEYS = [
    ['gc-toolkit-settings-v1', 'Script Options settings'],
    ['gc-section-organizer-v2', 'Sections'],
    ['gc-artifacts-v2', 'Artifact builds'],
    ['gc-resin-plan-v1', 'Resin Plan'],
    ['gc-set-goals-v1', 'Set Goals choices'],
    ['gc-missing-v1', 'Missing list (hidden items, filters)'],
    ['gc-materials-tab', null],
    ['gc-toolkit-options-page', null]
  ];
  const BACKUP_UNDO_KEY = 'gc-backup-undo-v1';
  const BACKUP_FLAG = 'gc-backup-restored';
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { if (v === null || v === undefined) localStorage.removeItem(k); else localStorage.setItem(k, v); };

  function makeBackup() {
    const data = {};
    for (const [k] of BACKUP_KEYS) { const v = lsGet(k); if (v !== null) data[k] = v; }
    return JSON.stringify({ gcToolkitBackup: 1, toolkit: VERSION, exportedAt: new Date().toISOString(), data });
  }
  // What's in a backup, in words, for the confirmation.
  function describeBackup(data) {
    const lines = [];
    for (const [k, label] of BACKUP_KEYS) {
      if (!label || data[k] === undefined) continue;
      let extra = '';
      try {
        const v = JSON.parse(data[k]);
        if (k === 'gc-section-organizer-v2' && v && v.profiles) {
          const ps = Object.values(v.profiles);
          const n = ps.reduce((t, p) => t + ((p && p.sections) || []).length, 0);
          extra = `: ${n} section${n === 1 ? '' : 's'}${ps.length > 1 ? ` in ${ps.length} profiles` : ''}`;
        } else if (k === 'gc-artifacts-v2' && v && v.profiles) {
          const n = Object.values(v.profiles).reduce((t, p) => t + Object.keys((p && p.characters) || {}).length, 0);
          extra = `: builds for ${n} character${n === 1 ? '' : 's'}`;
        }
      } catch (e) { /* plain value */ }
      lines.push(`• ${label}${extra}`);
    }
    return lines;
  }
  // Accepts a full backup, or an old "Export sections" text (sections only,
  // for the current profile).
  function parseBackup(raw) {
    let parsed;
    try { parsed = JSON.parse(String(raw || '').trim()); } catch (e) { return { error: 'That isn’t a backup: it isn’t valid JSON. If it was pasted, check nothing got cut off.' }; }
    if (parsed && parsed.gcToolkitBackup === 1 && parsed.data && typeof parsed.data === 'object') {
      const data = {};
      for (const [k] of BACKUP_KEYS) {
        const v = parsed.data[k];
        if (v === undefined) continue;
        if (typeof v !== 'string') return { error: `The backup’s “${k}” entry is damaged. Nothing was restored.` };
        data[k] = v;
      }
      if (!Object.keys(data).length) return { error: 'That backup is empty.' };
      return { data, when: parsed.exportedAt, from: parsed.toolkit };
    }
    if (parsed && parsed.gcSectionsExport === 2 && parsed.data && Array.isArray(parsed.data.sections)) {
      // Old sections export: merge into the current profile of the sections store.
      let store;
      try { store = JSON.parse(lsGet('gc-section-organizer-v2') || 'null'); } catch (e) { store = null; }
      if (!store || typeof store !== 'object' || !store.profiles) store = { version: 2, profiles: {} };
      const prof = (window.__gcSections && window.__gcSections.profile && window.__gcSections.profile()) || '__default';
      store.profiles[prof] = Object.assign({}, store.profiles[prof] || {},
        { sections: parsed.data.sections, assignments: parsed.data.assignments || {} });
      return { data: { 'gc-section-organizer-v2': JSON.stringify(store) }, when: parsed.exportedAt, sectionsOnly: true };
    }
    return { error: 'That isn’t a Toolkit backup. Use a file or text from “Backup & restore”.' };
  }
  async function restoreBackup(raw) {
    const b = parseBackup(raw);
    if (b.error) { notifyBad(b.error); return false; }
    const when = b.when ? new Date(b.when) : null;
    const body = (b.sectionsOnly ? ['An older “Export sections” copy. It replaces the sections of the current profile only.']
      : [`Made${when && !isNaN(when) ? ` ${when.toLocaleString()}` : ''}${b.from ? ` with Toolkit ${b.from}` : ''}. It contains:`, ...describeBackup(b.data)])
      .concat(['', 'This replaces what’s here now (you can Undo), then reloads the page.'])
      .concat(panel && ALL_OPTIONS.some(o => panel.draft[o.key] !== SETTINGS[o.key]) ? ['Your unsaved Script Options changes will be lost.'] : []).join('\n');
    if (!(await askConfirm({ title: 'Restore this backup?', body, ok: 'Restore & reload', danger: true }))) return false;
    const undo = {};
    for (const [k] of BACKUP_KEYS) undo[k] = lsGet(k);
    try {
      localStorage.setItem(BACKUP_UNDO_KEY, JSON.stringify({ at: new Date().toISOString(), data: undo }));
      for (const [k, v] of Object.entries(b.data)) localStorage.setItem(k, v);
      sessionStorage.setItem(BACKUP_FLAG, '1');
    } catch (e) {
      notifyBad('The browser refused to save the restored data (storage full or blocked). Nothing was changed.');
      try { for (const [k, v] of Object.entries(undo)) lsSet(k, v); } catch (e2) { /* ignore */ }
      return false;
    }
    location.reload();
    return true;
  }
  const canUndoRestore = () => !!lsGet(BACKUP_UNDO_KEY);
  async function undoRestore() {
    let rec = null;
    try { rec = JSON.parse(lsGet(BACKUP_UNDO_KEY) || 'null'); } catch (e) { rec = null; }
    if (!rec || !rec.data) { notifyBad('There’s no restore to undo.'); return; }
    if (!(await askConfirm({ title: 'Undo the restore?', body: 'Puts back the Toolkit data from just before the last restore, then reloads the page.', ok: 'Undo & reload' }))) return;
    for (const [k] of BACKUP_KEYS) lsSet(k, rec.data[k] === undefined ? null : rec.data[k]);
    localStorage.removeItem(BACKUP_UNDO_KEY);
    location.reload();
  }
  // After a restore's reload: say so, with Undo.
  try {
    if (sessionStorage.getItem(BACKUP_FLAG)) {
      sessionStorage.removeItem(BACKUP_FLAG);
      setTimeout(() => notify('Backup restored.', false, { label: 'Undo', fn: undoRestore }), 1500);
    }
  } catch (e) { /* ignore */ }

  // The "Backup & restore" page of Script Options.
  function openBackup() { openPanel('backup'); }
  function renderBackupPage(pane) {
    const d0 = new Date(), stamp = `${d0.getFullYear()}-${String(d0.getMonth() + 1).padStart(2, '0')}-${String(d0.getDate()).padStart(2, '0')}`;
    const box = document.createElement('div');
    box.className = 'gco-feature gcb-page';
    box.innerHTML = `
      <div class="gco-master"><div class="txt"><h3>Back up</h3>
        <p>Everything the Toolkit keeps in this browser: sections, artifact builds, the Resin Plan, Set Goals choices,
        Script Options and the Missing list. Your planner itself isn’t included: your Genshin Center account already syncs it.</p></div></div>
      <div class="gcb-body"><div class="gcb-row"><button type="button" class="gcb-btn" data-a="file">⇩ Download file</button>
        <button type="button" class="gcb-btn" data-a="copy">⧉ Copy as text</button></div></div>`;
    const box2 = document.createElement('div');
    box2.className = 'gco-feature gcb-page';
    box2.innerHTML = `
      <div class="gco-master"><div class="txt"><h3>Restore</h3>
        <p>Replaces the Toolkit data in this browser with the backup’s, then reloads the page. You can undo it.</p></div></div>
      <div class="gcb-body">
        <div class="gcb-row"><button type="button" class="gcb-btn" data-a="open">📂 Restore from file…</button>
          <input type="file" accept=".json,application/json,text/plain" hidden></div>
        <textarea class="gcb-ta" placeholder="…or paste backup text here"></textarea>
        <div class="gcb-row end"><button type="button" class="gcb-btn" data-a="undo"${canUndoRestore() ? '' : ' disabled'}>↶ Undo last restore</button>
          <button type="button" class="gcb-btn go" data-a="text" disabled>Restore from text</button></div>
      </div>`;
    pane.appendChild(box);
    pane.appendChild(box2);
    const box3 = document.createElement('div');
    box3.className = 'gco-feature gcb-page';
    box3.innerHTML = `
      <div class="gco-master"><div class="txt"><h3>Genshin Planner app</h3>
        <p>Moves the open profile between Genshin Center and the Genshin Planner Windows app: cards, priority, inventory,
        planner options and the Toolkit data above. Importing shows what will change first, never removes cards, and can be undone.</p></div></div>
      <div class="gcb-body"><div class="gcb-row"><button type="button" class="gcb-btn" data-g="export">⇩ Export for Genshin Planner</button>
        <button type="button" class="gcb-btn" data-g="import">📂 Import from Genshin Planner…</button>
        <input type="file" accept=".json,application/json,text/plain" hidden></div>
        <div class="gcb-row end"><button type="button" class="gcb-btn" data-g="undo"${gpCanUndo() ? '' : ' disabled'}>↶ Undo last import</button></div></div>`;
    pane.appendChild(box3);
    const gfile = box3.querySelector('input[type=file]');
    box3.addEventListener('click', (e) => {
      const a = e.target.closest('[data-g]');
      if (!a || a.disabled) return;
      const act = a.getAttribute('data-g');
      if (act === 'export') gpDownload();
      else if (act === 'import') gfile.click();
      else if (act === 'undo') gpUndo();
    });
    gfile.addEventListener('change', () => {
      const f = gfile.files && gfile.files[0];
      if (!f) return;
      if (f.size > 10 * 1024 * 1024) { notifyBad('That file is too large to be a Genshin Planner export.'); gfile.value = ''; return; }
      const reader = new FileReader();
      reader.onload = () => { gfile.value = ''; gpImport(String(reader.result || '')); };
      reader.onerror = () => { gfile.value = ''; notifyBad('Couldn’t read that file.'); };
      reader.readAsText(f);
    });
    const file = box2.querySelector('input[type=file]');
    const ta = box2.querySelector('.gcb-ta');
    const go = box2.querySelector('[data-a="text"]');
    ta.addEventListener('input', () => { go.disabled = !ta.value.trim(); });
    const onClick = async (e) => {
      const a = e.target.closest('[data-a]');
      if (!a || a.disabled) return;
      const act = a.getAttribute('data-a');
      if (act === 'file') {
        const blob = new Blob([makeBackup()], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `genshin-center-toolkit-backup-${stamp}.json`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        notify('Backup downloaded.');
      } else if (act === 'copy') {
        const text = makeBackup();
        const fallback = () => { ta.value = text; ta.select(); try { document.execCommand('copy'); } catch (e2) { /* ignore */ } go.disabled = false; };
        try { await navigator.clipboard.writeText(text); notify('Backup copied. Paste it somewhere safe (a note, a message to yourself…).'); }
        catch (e2) { fallback(); notify('Copied into the box under Restore: select it and copy if your browser didn’t.'); }
      } else if (act === 'open') {
        file.click();
      } else if (act === 'text') {
        await restoreBackup(ta.value);
      } else if (act === 'undo') {
        await undoRestore();
      }
    };
    box.addEventListener('click', onClick);
    box2.addEventListener('click', onClick);
    file.addEventListener('change', () => {
      const f = file.files && file.files[0];
      if (!f) return;
      if (f.size > 5 * 1024 * 1024) { notifyBad('That file is too large to be a Toolkit backup.'); file.value = ''; return; }
      const reader = new FileReader();
      reader.onload = () => { file.value = ''; restoreBackup(String(reader.result || '')); };
      reader.onerror = () => { file.value = ''; notifyBad('Couldn’t read that file.'); };
      reader.readAsText(f);
    });
  }

  // ============================================================
  // 3c. Genshin Planner (Windows app) import / export
  // ============================================================
  // The "gpsync" file shared with the Genshin Planner app. Its numbers are
  // the game's (levels 1-90, talents 1-10); the site's are 0-based, so they
  // are converted here. Cards go by English name, materials by GOOD key.
  // Importing edits cards one at a time through the site's own Edit
  // (editItem/addItem), waiting for the planner to settle between each, so
  // the site saves everything to your account the way it normally does.
  // Toolkit data stays in this browser and is never sent to Genshin Center.
  const GP_VERSION = 1;
  const GP_UNDO_KEY = 'gc-gpsync-undo-v1';
  const GP_FLAG = 'gc-gpsync-imported';
  const GP_ELEMENTS = ['anemo', 'geo', 'electro', 'dendro', 'hydro', 'pyro', 'cryo'];
  const GP_TRAVELER = 22;
  // gpsync option → site option.
  const GP_OPTIONS = [['worldLevel', 'worldLevel'], ['domainLevel', 'domainLevel'], ['dailyResin', 'dailyResin'],
    ['ignoreMora', 'ignoreMora'], ['ignoreCommon', 'ignoreCommon'], ['ignoreLocal', 'ignoreLocal'], ['useCrafting', 'displayCrafting']];
  // Toolkit data kept whole (one value for the whole browser).
  const GP_TOOLKIT_KEYS = [['scriptOptions', 'gc-toolkit-settings-v1'], ['resinPlan', 'gc-resin-plan-v1'],
    ['setGoals', 'gc-set-goals-v1'], ['missing', 'gc-missing-v1']];
  const gpNested = (t) => Array.isArray(t) && Array.isArray(t[0]);
  const gpNorm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const gpClamp = (x, lo, hi) => Math.max(lo, Math.min(hi, Math.round(+x || 0)));
  const gpCopy = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
  let gpBusy = false;

  function gpHub() {
    return SITE.hub('selection', 'setSelection', 'itemList', 'editItem', 'addItem', 'inventory', 'setInventory', 'options', 'setOptions');
  }
  function gpProfileName() {
    const el = document.querySelector('[class*="Header_accBtn"] [class*="Header_number"]');
    return el ? el.textContent.trim() : '';
  }
  function gpSectionsProfile() {
    return (window.__gcSections && window.__gcSections.profile && window.__gcSections.profile()) || gpProfileName() || '__default';
  }
  function gpArtifactsProfile() {
    return (window.__gcArtifacts && window.__gcArtifacts.profileKey && window.__gcArtifacts.profileKey()) || gpProfileName() || '__default';
  }
  function gpShownElement() {
    let i = 0;
    try { i = parseInt(localStorage.getItem('travelerElement') || '0', 10) || 0; } catch (e) { /* ignore */ }
    return gpClamp(i, 0, GP_ELEMENTS.length - 1);
  }
  const gpJson = (k) => { try { return JSON.parse(lsGet(k) || 'null'); } catch (e) { return null; } };

  // English names of the site's characters and weapons, both ways.
  function gpNames(hub) {
    const pp = SITE.pageProps() || {};
    const ns = pp.__namespaces || {};
    const out = { lang: pp.__lang, char: {}, weapon: {}, charId: {}, weaponId: {} };
    for (const [kind, db, dict] of [['char', hub.characters, ns.characters], ['weapon', hub.weapons, ns.weapons]]) {
      for (const it of Object.values(db || {})) {
        if (!it) continue;
        const name = it.id === GP_TRAVELER && kind === 'char' ? 'Traveler' : (dict || {})[it.name];
        if (!name) continue;
        out[kind][it.id] = name;
        out[kind + 'Id'][gpNorm(name)] = it.id;
      }
    }
    return out;
  }
  // Material id ↔ GOOD key.
  function gpGoods(hub) {
    const byId = {}, byGood = {};
    for (const m of Object.values(hub.materials || (SITE.pageProps() || {}).materials || {})) {
      if (!m || !m.good) continue;
      byId[m.id] = m.good;
      byGood[m.good] = m.id;
    }
    return { byId, byGood };
  }

  // The ref of a custom card ("custom:character:Pingmo", then "…#2" for a second one
  // of the same name). `seen` counts names as the planner is walked.
  function gpCustomRef(isW, name, seen) {
    const base = `custom:${isW ? 'weapon' : 'character'}:${name}`;
    seen[base] = (seen[base] || 0) + 1;
    return seen[base] === 1 ? base : `${base}#${seen[base]}`;
  }
  // Where Sections files a custom card: by name, as the card shows it ("char:Pingmo",
  // "weapon:My Sword#2"; an image Sections can't place files it under "item:").
  function gpCustomSectionKeys(isW, name, n) {
    const tail = n > 1 ? `#${n}` : '';
    return [`${isW ? 'weapon' : 'char'}:${name}${tail}`, `item:${name}${tail}`];
  }

  // The Sections key a planned card is filed under (null if it has none).
  function gpTargetSectionKey(t) {
    return t.id !== null ? `e:${t.id}` : t.custom ? gpCustomSectionKeys(t.type === 1, t.name, 1)[0] : null;
  }

  // ---- Export ----
  function gpExport() {
    const hub = gpHub();
    if (!hub) return { error: 'Could not read the planner. Open the planner page, wait for the cards, and try again.' };
    const names = gpNames(hub);
    const warn = [];
    if (names.lang && names.lang !== 'en') warn.push('The site isn’t in English, so names may not match in the app. Switch Genshin Center to English first.');
    const lv = (x) => gpClamp((+x || 0) + 1, 1, 90);
    const tal = (t) => [0, 1, 2].map(k => gpClamp((+((t || [])[k]) || 0) + 1, 1, 10));
    const shown = gpShownElement();
    const customGoods = gpGoods(hub);
    const customSeen = {};
    const cards = [];
    for (const e of hub.selection) {
      if (!e || (e.type !== 0 && e.type !== 1)) continue;
      const isW = e.type === 1;
      const g = e.data || {};
      if (e.custom) {
        // Custom cards: what the app needs to make one (materials by GOOD key).
        const c = (e.current && e.current.data) || {};
        const it = e.item || {};
        const goodsOf = (ids) => [...new Set((ids || []).map(id => customGoods.byId[id]).filter(Boolean))];
        // Custom cards have no id: the nth custom card of its kind and name.
        const cref = gpCustomRef(isW, it.name || 'Custom', customSeen);
        const card = { ref: cref, kind: isW ? 'weapon' : 'character', name: it.name || 'Custom', custom: true,
          owned: c.obtained !== false, paused: !!g.paused,
          current: { level: lv(c.level), ascension: gpClamp(c.ascension, 0, 6) }, goal: { level: lv(g.level), ascension: gpClamp(g.ascension, 0, 6) } };
        if (isW) {
          card.current.refinement = gpClamp(c.refinement || 1, 1, 5);
          card.spec = { rarity: +it.stars || 4, weaponType: it.type || undefined, materials: goodsOf(it.mats) };
        } else {
          card.current.talents = tal(c.talents);
          card.current.constellation = gpClamp(c.constellation, 0, 6);
          card.goal.talents = tal(g.talents);
          const el = String(it.img || '').replace(/p$/, '');
          card.spec = { rarity: +it.stars || 4, element: GP_ELEMENTS.includes(el) ? el : undefined, materials: goodsOf([...(it.mats || []), ...(it.talent || [])]) };
        }
        cards.push(card);
        continue;
      }
      const cur = hub.itemList[e.id] && hub.itemList[e.id].data;
      const name = names[isW ? 'weapon' : 'char'][e.itemId];
      if (!cur || !name) { warn.push(`A card (${isW ? 'weapon' : 'character'} #${e.itemId}) couldn’t be read and was left out.`); continue; }
      const base = { ref: `gc:${e.id}`, kind: isW ? 'weapon' : 'character', name, custom: false, owned: cur.obtained !== false, paused: !!g.paused };
      const lvl = { level: lv(cur.level), ascension: gpClamp(cur.ascension, 0, 6) };
      const glv = { level: lv(g.level), ascension: gpClamp(g.ascension, 0, 6) };
      if (isW) {
        cards.push(Object.assign(base, { current: Object.assign(lvl, { refinement: gpClamp(cur.refinement || 1, 1, 5) }), goal: glv }));
      } else if (e.itemId === GP_TRAVELER || gpNested(cur.talents)) {
        // One card per element the Traveler uses (the shown one always).
        const ct = gpNested(cur.talents) ? cur.talents : [], gt = gpNested(g.talents) ? g.talents : [];
        const cons = (k) => gpClamp(Array.isArray(cur.constellation) ? cur.constellation[k] : (k === shown ? cur.constellation : 0), 0, 6);
        GP_ELEMENTS.forEach((el, k) => {
          const used = k === shown || [ct[k], gt[k]].some(t => Array.isArray(t) && t.some(x => +x > 0)) || cons(k) > 0;
          if (!used) return;
          cards.push(Object.assign({}, base, { name: 'Traveler', element: el,
            current: Object.assign({}, lvl, { talents: tal(ct[k]), constellation: cons(k) }),
            goal: Object.assign({}, glv, { talents: tal(gt[k]) }) }));
        });
      } else {
        cards.push(Object.assign(base, { current: Object.assign(lvl, { talents: tal(cur.talents), constellation: gpClamp(cur.constellation, 0, 6) }),
          goal: Object.assign(glv, { talents: tal(g.talents) }) }));
      }
    }
    const goods = gpGoods(hub);
    const inventory = {};
    for (const [id, good] of Object.entries(goods.byId)) inventory[good] = Math.max(0, Math.round(+(hub.inventory || {})[id] || 0));
    const options = {};
    for (const [mine, site] of GP_OPTIONS) if (hub.options && hub.options[site] !== undefined) options[mine] = hub.options[site];
    options.adventureRank60 = !!SETTINGS.ar60;
    // Toolkit data: sections by card, the artifact builds of this profile,
    // and the browser-wide settings as they are.
    const toolkit = {};
    const secStore = gpJson('gc-section-organizer-v2');
    const sp = secStore && secStore.profiles && secStore.profiles[gpSectionsProfile()];
    if (sp && Array.isArray(sp.sections)) {
      // Cards are filed by id ("e:<id>"); older entries by name ("char:Bennett",
      // "weapon:Amos' Bow#2", counted in planner order).
      const as = sp.assignments || {};
      const secOf = {};
      const counts = {};
      const cseen = {};
      for (const e of hub.selection) {
        if (!e || (e.type !== 0 && e.type !== 1)) continue;
        if (e.custom) {
          const nm = (e.item && e.item.name) || 'Custom';
          const ref = gpCustomRef(e.type === 1, nm, cseen);
          const n = cseen[`custom:${e.type === 1 ? 'weapon' : 'character'}:${nm}`];
          const sec = gpCustomSectionKeys(e.type === 1, nm, n).map(k => as[k]).find(Boolean);
          if (sec) secOf[ref] = sec;
          continue;
        }
        const name = names[e.type === 1 ? 'weapon' : 'char'][e.itemId];
        const base = `${e.type === 1 ? 'weapon' : 'char'}:${e.itemId === GP_TRAVELER ? ((hub.characters[GP_TRAVELER] && ((SITE.strings('characters') || {})[hub.characters[GP_TRAVELER].name])) || 'Traveler') : name}`;
        counts[base] = (counts[base] || 0) + 1;
        const legacy = counts[base] === 1 ? base : `${base}#${counts[base]}`;
        const sec = as[`e:${e.id}`] || as[legacy];
        if (sec) secOf[`gc:${e.id}`] = sec;
      }
      toolkit.sections = sp.sections.map(s => ({ name: s.name, color: s.color, collapsed: !!s.collapsed,
        cards: Object.keys(secOf).filter(r => secOf[r] === s.id) }));
    }
    const art = gpJson('gc-artifacts-v2');
    const ap = art && art.profiles && art.profiles[gpArtifactsProfile()];
    if (ap) toolkit.artifacts = ap;
    for (const [k, store] of GP_TOOLKIT_KEYS) { const v = gpJson(store); if (v !== null) toolkit[k] = v; }
    return { warn, file: { gpsync: GP_VERSION, source: `Genshin Center Toolkit ${VERSION}`, at: new Date().toISOString(),
      site: { version: '', profile: gpProfileName() }, cards, inventory, options, toolkit } };
  }
  function gpDownload() {
    const r = gpExport();
    if (r.error) { notifyBad(r.error); return; }
    const d = new Date(), stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const prof = (r.file.site.profile || 'planner').replace(/[^A-Za-z0-9_-]+/g, '_');
    const blob = new Blob([JSON.stringify(r.file, null, 1)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `genshin-planner-${prof}-${stamp}.gpsync.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    const n = r.file.cards.length;
    notify(`Exported ${n} card${n === 1 ? '' : 's'} for Genshin Planner.${r.warn.length ? '\n' + r.warn.join('\n') : ''}`, r.warn.length > 0);
  }

  // ---- Import ----
  function gpParse(raw) {
    let f;
    try { f = JSON.parse(String(raw || '').trim()); } catch (e) { return { error: 'That isn’t a Genshin Planner file: it isn’t valid JSON.' }; }
    if (!f || typeof f !== 'object' || typeof f.gpsync !== 'number') return { error: 'That isn’t a Genshin Planner export. In the app, use File → Export for Genshin Center.' };
    if (f.gpsync > GP_VERSION) return { error: 'That file comes from a newer Genshin Planner. Update the Toolkit and try again.' };
    if (f.gpsync < 1 || !Array.isArray(f.cards)) return { error: 'That Genshin Planner file is damaged. Nothing was imported.' };
    return { file: f };
  }
  // The Edit form's values for a card as it is now.
  function gpFormOf(hub, entry) {
    const cur = (hub.itemList[entry.id] || {}).data || {};
    const g = entry.data || {};
    const n = { id: entry.id, obtained: cur.obtained !== false, currentLevel: cur.level || 0, desiredLevel: g.level || 0,
      currentAscension: cur.ascension || 0, desiredAscension: g.ascension || 0 };
    if (entry.type === 1) { n.refinement = cur.refinement || 1; n.event = g.event; }
    else { n.constellation = gpCopy(cur.constellation) || 0; n.currentTalents = gpCopy(cur.talents) || [0, 0, 0]; n.desiredTalents = gpCopy(g.talents) || [0, 0, 0]; }
    return n;
  }
  function gpSame(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

  // A new custom character for Genshin Center from the app's spec, built the way the
  // site's own Custom window builds one: each material family from its lowest tier.
  function gpCustomItem(c, isW) {
    const sp = c.spec;
    if (!sp || sp.complete === false || !Array.isArray(sp.materials)) return null;
    const pp = SITE.pageProps() || {};
    const mats = pp.materials || {};
    const prev = {};
    for (const m of Object.values(mats)) if (m && m.next) prev[m.next] = m.id;
    const root = (id) => { let x = id; for (let k = 0; k < 6 && prev[x]; k++) x = prev[x]; return x; };
    const chain = (id) => { const out = []; let x = id; for (let k = 0; k < 6 && x && mats[x]; k++) { out.push(mats[x].id); x = mats[x].next; } return out; };
    const goods = gpGoods({ materials: mats });
    const picked = sp.materials.map(g => goods.byGood[g]).filter(id => id !== undefined).map(id => mats[id]).filter(Boolean);
    const pick = (test) => { const m = picked.find(test); return m ? root(m.id) : null; };
    if (isW) {
      const common = pick(m => m.category === 'world' && m.filter === 2), elite = pick(m => m.category === 'world' && m.filter === 3),
        domain = pick(m => m.category === 'domains' && m.filter === 5);
      const wt = String(sp.weaponType || '').toLowerCase();
      if ([common, elite, domain].some(x => x === null) || !['sword', 'claymore', 'polearm', 'bow', 'catalyst'].includes(wt)) return null;
      return { name: c.name, type: wt, img: wt, mats: [...chain(common), ...chain(elite), ...chain(domain)], stars: gpClamp(sp.rarity || 4, 3, 5), custom: true };
    }
    const common = pick(m => m.category === 'world' && m.filter === 2), local = pick(m => m.category === 'local'), gem = pick(m => m.category === 'gem'),
      boss = pick(m => m.category === 'boss'), book = pick(m => m.category === 'domains' && m.filter === 8), weekly = pick(m => m.category === 'weekly');
    if ([common, local, gem, boss, book, weekly].some(x => x === null)) return null;
    const el = String(sp.element || '').toLowerCase();
    return { name: c.name, img: GP_ELEMENTS.includes(el) ? `${el}p` : 'unknown', mats: [...chain(common), ...chain(local), ...chain(gem), ...chain(boss)],
      stars: gpClamp(sp.rarity || 5, 4, 5), talent: [...chain(common), ...chain(book), ...chain(weekly), 10147],
      abilities: [{ name: 'Attack' }, { name: 'Skill' }, { name: 'Burst' }], custom: true };
  }

  // What the file would change, without changing anything.
  function gpPlan(file) {
    const hub = gpHub();
    if (!hub) return { error: 'Could not read the planner. Open the planner page, wait for the cards, and try again.' };
    const names = gpNames(hub);
    const lv0 = (x) => gpClamp((+x || 1) - 1, 0, 89);
    const tal0 = (t) => [0, 1, 2].map(k => gpClamp((+((t || [])[k]) || 1) - 1, 0, 9));
    const sel = hub.selection;
    const byId = new Map();
    sel.forEach((e, i) => { if (e && !e.custom && e.id !== undefined) byId.set(String(e.id), i); });
    const used = new Set();
    const targets = [];          // one per site card touched, in file order
    const byTarget = new Map();  // index or 'new:<n>' → target
    const unmatched = [];
    const refTo = new Map();     // file ref → target
    let newN = 0;
    for (const c of file.cards) {
      if (!c || !c.current || !c.goal) continue;
      const isW = c.kind === 'weapon';
      const label = c.element ? `${c.name} (${c.element})` : c.name;
      if (c.custom) {
        // Custom characters and weapons: the one of the same name, or a new one from the app's spec.
        const ty = isW ? 1 : 0;
        const i = sel.findIndex((e, k) => e && e.custom && e.type === ty && !used.has(k) && gpNorm(e.item && e.item.name) === gpNorm(c.name));
        let item = i >= 0 ? sel[i].item : gpCustomItem(c, isW);
        if (!item) { unmatched.push(`${label} (custom: pick every material in the app first)`); continue; }
        const entry = i >= 0 ? sel[i] : null;
        const cur0 = (entry && entry.current && entry.current.data) || {};
        const g0 = (entry && entry.data) || {};
        const base0 = { obtained: cur0.obtained !== false, currentLevel: cur0.level || 0, desiredLevel: g0.level || 0,
          currentAscension: cur0.ascension || 0, desiredAscension: g0.ascension || 0 };
        const before = !entry ? null : isW ? Object.assign(base0, { refinement: cur0.refinement || 1, event: !!g0.event })
          : Object.assign(base0, { constellation: cur0.constellation || 0, currentTalents: gpCopy(cur0.talents) || [0, 0, 0], desiredTalents: gpCopy(g0.talents) || [0, 0, 0] });
        const curL = lv0(c.current.level), curA = gpClamp(c.current.ascension, 0, 6), curT = tal0(c.current.talents);
        // Same key order as `before`, so an unchanged card compares equal.
        const n = { obtained: c.owned !== false, currentLevel: curL, desiredLevel: Math.max(curL, lv0(c.goal.level)),
          currentAscension: curA, desiredAscension: Math.max(curA, gpClamp(c.goal.ascension, 0, 6)) };
        if (isW) Object.assign(n, { refinement: gpClamp(c.current.refinement || 1, 1, 5), event: before ? before.event : false });
        else Object.assign(n, { constellation: gpClamp(c.current.constellation, 0, 6), currentTalents: curT,
          desiredTalents: tal0(c.goal.talents).map((x, k) => Math.max(x, curT[k])) });
        const key = entry ? i : `new:${newN++}`;
        const t = { key, index: entry ? i : null, id: null, custom: true, type: ty, itemId: null, name: c.name, item,
          before, n, beforePaused: entry ? !!g0.paused : false, paused: !!c.paused, elements: [] };
        if (entry) used.add(i);
        byTarget.set(key, t);
        targets.push(t);
        continue;
      }
      const itemId = names[isW ? 'weaponId' : 'charId'][gpNorm(c.name)];
      if (itemId === undefined) { unmatched.push(label); continue; }
      const isTrav = !isW && itemId === GP_TRAVELER;
      const elIdx = isTrav ? GP_ELEMENTS.indexOf(String(c.element || '').toLowerCase()) : -1;
      if (isTrav && elIdx < 0) { unmatched.push(label); continue; }
      // Which site card: the one it came from, else the same character or weapon not yet used.
      let key = null;
      const ref = String(c.ref || '');
      if (ref.startsWith('gc:') && byId.has(ref.slice(3))) {
        const i = byId.get(ref.slice(3));
        if (sel[i].itemId === itemId && sel[i].type === (isW ? 1 : 0)) key = i;
      }
      if (key === null && isTrav) { for (const t of targets) if (t.itemId === GP_TRAVELER) { key = t.key; break; } }
      if (key === null) {
        const i = sel.findIndex((e, k) => e && !e.custom && e.itemId === itemId && e.type === (isW ? 1 : 0) && !used.has(k));
        if (i >= 0) key = i;
      }
      if (key !== null && typeof key === 'number' && used.has(key) && !(isTrav && byTarget.has(key))) key = null;
      if (key === null) key = `new:${newN++}`;
      let t = byTarget.get(key);
      if (!t) {
        const entry = typeof key === 'number' ? sel[key] : null;
        const before = entry ? gpFormOf(hub, entry) : null;
        t = { key, index: entry ? key : null, id: entry ? entry.id : null, type: isW ? 1 : 0, itemId, name: isTrav ? 'Traveler' : c.name,
          before, beforePaused: entry ? !!(entry.data && entry.data.paused) : false, paused: !!c.paused, elements: [] };
        const n = before ? gpCopy(before) : { obtained: true, currentLevel: 0, desiredLevel: 0, currentAscension: 0, desiredAscension: 0 };
        n.obtained = c.owned !== false;
        n.currentLevel = lv0(c.current.level);
        n.desiredLevel = Math.max(n.currentLevel, lv0(c.goal.level));
        n.currentAscension = gpClamp(c.current.ascension, 0, 6);
        n.desiredAscension = Math.max(n.currentAscension, gpClamp(c.goal.ascension, 0, 6));
        if (isW) {
          n.refinement = gpClamp(c.current.refinement || 1, 1, 5);
          if (!before) n.event = false;
        } else if (isTrav) {
          const blank = () => GP_ELEMENTS.map(() => [0, 0, 0]);
          if (!gpNested(n.currentTalents)) n.currentTalents = blank();
          if (!gpNested(n.desiredTalents)) n.desiredTalents = blank();
          if (!before) n.constellation = GP_ELEMENTS.map(() => 0);
        }
        t.n = n;
        if (entry) used.add(key);
        byTarget.set(key, t);
        targets.push(t);
      }
      if (!isW) {
        if (isTrav) {
          t.n.currentTalents[elIdx] = tal0(c.current.talents);
          t.n.desiredTalents[elIdx] = tal0(c.goal.talents).map((x, k) => Math.max(x, t.n.currentTalents[elIdx][k]));
          const cons = gpClamp(c.current.constellation, 0, 6);
          if (Array.isArray(t.n.constellation)) t.n.constellation[elIdx] = cons;
          else if (elIdx === gpShownElement()) t.n.constellation = cons;
          t.elements.push(GP_ELEMENTS[elIdx]);
        } else {
          t.n.constellation = gpClamp(c.current.constellation, 0, 6);
          t.n.currentTalents = tal0(c.current.talents);
          t.n.desiredTalents = tal0(c.goal.talents).map((x, k) => Math.max(x, t.n.currentTalents[k]));
        }
      }
      if (ref) refTo.set(ref, t);
    }
    for (const t of targets) t.edit = !t.before || !gpSame(t.before, t.n);
    // Order and pause: the file's order first, then the site's other cards as they are.
    const keepOrder = targets.filter(t => t.index !== null).map(t => t.index);
    const others = sel.map((e, i) => i).filter(i => !used.has(i));
    const orderChanged = !gpSame(keepOrder.concat(others), sel.map((e, i) => i));
    const pauseChanges = targets.filter(t => t.index !== null && !t.custom && t.paused !== t.beforePaused).length;
    // Inventory.
    const goods = gpGoods(hub);
    const inv = {};
    let unknownGoods = 0;
    for (const [good, v] of Object.entries(file.inventory || {})) {
      const id = goods.byGood[good];
      if (id === undefined) { unknownGoods++; continue; }
      const want = Math.max(0, Math.round(+v || 0));
      if (want !== Math.round(+(hub.inventory || {})[id] || 0)) inv[id] = want;
    }
    // Options.
    const opts = {};
    const fo = file.options || {};
    for (const [mine, site] of GP_OPTIONS) {
      if (fo[mine] === undefined || fo[mine] === null) continue;
      const v = typeof fo[mine] === 'boolean' ? fo[mine] : Math.round(+fo[mine]);
      if (hub.options[site] !== v) opts[site] = v;
    }
    // Toolkit data (written last; the page reloads after).
    const tk = file.toolkit && typeof file.toolkit === 'object' ? file.toolkit : {};
    const toolkit = {};
    for (const [k, store] of GP_TOOLKIT_KEYS) {
      let v = tk[k];
      if (k === 'scriptOptions' && typeof fo.adventureRank60 === 'boolean' && fo.adventureRank60 !== !!(v || SETTINGS).ar60) {
        v = Object.assign({}, v || gpJson(store) || SETTINGS, { ar60: fo.adventureRank60 });
      }
      if (v === undefined || v === null || typeof v !== 'object') continue;
      if (!gpSame(v, gpJson(store))) toolkit[store] = v;
    }
    const art = gpJson('gc-artifacts-v2');
    if (tk.artifacts && typeof tk.artifacts === 'object' && !gpSame(tk.artifacts, art && art.profiles && art.profiles[gpArtifactsProfile()])) toolkit.artifacts = tk.artifacts;
    let sections = Array.isArray(tk.sections) ? tk.sections.filter(s => s && typeof s.name === 'string') : null;
    if (sections) {
      // Unchanged if every section and every placed card already match.
      const st = gpJson('gc-section-organizer-v2');
      const sp = (st && st.profiles && st.profiles[gpSectionsProfile()]) || { sections: [], assignments: {} };
      const cur = (sp.sections || []).map(s => ({ name: s.name, color: s.color, collapsed: !!s.collapsed }));
      const want = sections.map(s => ({ name: s.name, color: s.color, collapsed: !!s.collapsed }));
      const placedOk = sections.every(s => (s.cards || []).every(ref => {
        const t = refTo.get(ref);
        const k = t && gpTargetSectionKey(t);
        if (!k) return !t;
        const sec = (sp.sections || []).find(x => x.id === (sp.assignments || {})[k]);
        return !!sec && sec.name === s.name;
      }));
      const filePlaced = new Set();
      for (const s of sections) for (const ref of s.cards || []) { const t = refTo.get(ref); const k = t && gpTargetSectionKey(t); if (k) filePlaced.add(k); }
      const removedOk = targets.every(t => { const k = gpTargetSectionKey(t); return !k || filePlaced.has(k) || !(sp.assignments || {})[k]; });
      if (gpSame(cur, want) && placedOk && removedOk) sections = null;
    }
    return { hub, names, targets, refTo, unmatched, orderChanged, pauseChanges, inv, unknownGoods, opts, toolkit, sections,
      total: sel.length, siteOnly: others.length, profile: gpProfileName(), fileProfile: (file.site && file.site.profile) || '' };
  }

  function gpDescribe(p) {
    const edits = p.targets.filter(t => t.edit && t.before), adds = p.targets.filter(t => !t.before);
    const same = p.targets.length - edits.length - adds.length;
    const lines = [];
    if (p.fileProfile && p.profile && p.fileProfile.toLowerCase() !== p.profile.toLowerCase()) {
      lines.push(`⚠ This file is from the app’s profile “${p.fileProfile}”, but the open Genshin Center profile is “${p.profile}”.`, '');
    }
    const list = (ts) => ts.slice(0, 10).map(t => `  • ${t.name}${t.elements.length ? ` (${t.elements.join(', ')})` : ''}`).concat(ts.length > 10 ? [`  … and ${ts.length - 10} more`] : []);
    if (edits.length) lines.push(`Update ${edits.length} card${edits.length === 1 ? '' : 's'}:`, ...list(edits));
    if (adds.length) lines.push(`Add ${adds.length} card${adds.length === 1 ? '' : 's'}:`, ...list(adds));
    if (same) lines.push(`${same} card${same === 1 ? '' : 's'} already match.`);
    if (p.pauseChanges) lines.push(`Pause or resume ${p.pauseChanges} card${p.pauseChanges === 1 ? '' : 's'}.`);
    if (p.orderChanged) lines.push('Put the cards in the app’s priority order.');
    if (p.siteOnly) lines.push(`${p.siteOnly} card${p.siteOnly === 1 ? '' : 's'} only on Genshin Center stay, after the others.`);
    const ni = Object.keys(p.inv).length;
    if (ni) lines.push(`Change ${ni} inventory amount${ni === 1 ? '' : 's'}.`);
    const no = Object.keys(p.opts).length;
    if (no) lines.push(`Change ${no} planner option${no === 1 ? '' : 's'}: ${Object.keys(p.opts).join(', ')}.`);
    const nt = Object.keys(p.toolkit).length + (p.sections ? 1 : 0);
    if (nt) lines.push(`Replace this profile’s Toolkit data (${[p.sections ? 'sections' : '', ...Object.keys(p.toolkit).map(k => k.replace(/^gc-|-v\d$/g, ''))].filter(Boolean).join(', ')}), then reload the page.`);
    if (p.unmatched.length) lines.push('', `Not matched, skipped (${p.unmatched.length}): ${p.unmatched.slice(0, 12).join(', ')}${p.unmatched.length > 12 ? ', …' : ''}`);
    if (p.unknownGoods) lines.push(`${p.unknownGoods} material${p.unknownGoods === 1 ? '' : 's'} not on Genshin Center, skipped.`);
    const nothing = !edits.length && !adds.length && !p.pauseChanges && !p.orderChanged && !ni && !no && !nt;
    return { lines, nothing, edits, adds };
  }

  // Wait for the planner to re-render after a change, then return the fresh hub.
  async function gpSettle(prevSel, test, ms) {
    const end = Date.now() + (ms || 8000);
    while (Date.now() < end) {
      await new Promise(r => setTimeout(r, 80));
      const h = gpHub();
      if (h && h.selection !== prevSel && (!test || test(h))) return h;
    }
    return null;
  }

  async function gpApply(p, file) {
    const undo = { at: new Date().toISOString(), profile: p.profile, edits: [], added: [], order: null, inv: {}, opts: {}, storage: {} };
    let hub = p.hub;
    const fail = (msg) => { gpSaveUndo(undo); return msg; };
    let step = 0;
    const work = p.targets.filter(t => t.edit).length;
    for (const t of p.targets) {
      if (!t.edit) continue;
      step++;
      if (step % 5 === 1) notify(`Importing… ${step} of ${work}`);
      const prev = hub.selection;
      if (t.custom) {
        const n = gpCopy(t.n);
        if (t.before) {
          const i = prev.findIndex(e => e && e.custom && e.type === t.type && gpNorm(e.item && e.item.name) === gpNorm(t.name));
          if (i < 0 || typeof hub.editCustomItem !== 'function') return fail(`${t.name}’s custom card couldn’t be changed. ${step - 1} of ${work} changes were made.`);
          undo.customEdits = undo.customEdits || [];
          undo.customEdits.push({ name: t.name, type: t.type, item: prev[i].item, n: t.before });
          hub.editCustomItem(n, t.type, prev[i].item, i, () => {});
          hub = await gpSettle(prev);
        } else {
          if (typeof hub.addCustomItem !== 'function') return fail(`Custom cards can’t be added here. ${step - 1} of ${work} changes were made.`);
          hub.addCustomItem(n, t.type, t.item, () => {});
          hub = await gpSettle(prev, h => h.selection.length > prev.length, 20000);
          if (hub) { undo.customAdded = undo.customAdded || []; undo.customAdded.push({ name: t.name, type: t.type }); }
        }
        if (!hub) return fail(`Genshin Center didn’t respond while saving ${t.name}. ${step - 1} of ${work} changes were made; check the planner, then use Undo import if needed.`);
        continue;
      }
      if (t.before) {
        const i = prev.findIndex(e => e && !e.custom && String(e.id) === String(t.id));
        if (i < 0) return fail(`${t.name}’s card disappeared while importing. ${step - 1} of ${work} changes were made.`);
        const n = gpCopy(t.n);
        n.id = prev[i].id;
        undo.edits.push({ id: t.id, type: t.type, itemId: t.itemId, n: t.before });
        hub.editItem(n, t.type, t.itemId, i, () => {});
        hub = await gpSettle(prev);
      } else {
        const n = gpCopy(t.n);
        delete n.id;
        hub.addItem(n, t.type, t.itemId, () => {});
        hub = await gpSettle(prev, h => h.selection.length > prev.length, 20000);
        if (hub) { t.id = hub.selection[hub.selection.length - 1].id; undo.added.push(t.id); }
      }
      if (!hub) return fail(`Genshin Center didn’t respond while saving ${t.name}. ${step - 1} of ${work} changes were made; check the planner, then use Undo import if needed.`);
    }
    // Order and pause, in one go, checked to hold exactly the same cards.
    {
      const sel = hub.selection;
      const idOf = (e) => (e && !e.custom ? String(e.id) : null);
      const want = p.targets.map(t => (t.id === null ? null : String(t.id))).filter(Boolean);
      const picked = new Set(), next = [];
      for (const id of want) {
        const i = sel.findIndex((e, k) => idOf(e) === id && !picked.has(k));
        if (i >= 0) { picked.add(i); next.push(gpCopy(sel[i])); }
      }
      sel.forEach((e, k) => { if (!picked.has(k)) next.push(gpCopy(e)); });
      for (const t of p.targets) {
        const e = next.find(x => idOf(x) === String(t.id));
        if (e && e.data && !!e.data.paused !== t.paused) e.data.paused = t.paused;
      }
      const sig = (arr) => arr.map(e => JSON.stringify(Object.assign({}, e, { data: Object.assign({}, e.data, { paused: undefined }) }))).sort().join('\n');
      if (sig(next) !== sig(sel)) return fail('The card order couldn’t be checked, so it wasn’t changed. Card changes were made.');
      if (!gpSame(next, sel)) {
        undo.order = sel.map(e => ({ id: idOf(e), paused: !!(e.data && e.data.paused) }));
        hub.setSelection(next);
        hub = await gpSettle(sel) || gpHub();
      }
    }
    if (Object.keys(p.inv).length) {
      const before = hub.inventory || {};
      for (const id of Object.keys(p.inv)) undo.inv[id] = before[id] || 0;
      hub.setInventory(Object.assign({}, before, p.inv), true);
      await new Promise(r => setTimeout(r, 300));
      hub = gpHub() || hub;
    }
    if (Object.keys(p.opts).length) {
      for (const k of Object.keys(p.opts)) undo.opts[k] = hub.options[k];
      hub.setOptions(Object.assign({}, hub.options, p.opts));
      await new Promise(r => setTimeout(r, 300));
    }
    // Toolkit data: straight to storage, then reload so every part reads it.
    const writes = {};
    for (const [store, v] of Object.entries(p.toolkit)) {
      if (store === 'artifacts') continue;
      writes[store] = JSON.stringify(v);
    }
    if (p.toolkit.artifacts) {
      const art = gpJson('gc-artifacts-v2') || { profiles: {} };
      art.profiles = art.profiles || {};
      art.profiles[gpArtifactsProfile()] = p.toolkit.artifacts;
      writes['gc-artifacts-v2'] = JSON.stringify(art);
    }
    if (p.sections) {
      const store = gpJson('gc-section-organizer-v2') || { version: 2, profiles: {} };
      store.profiles = store.profiles || {};
      const key = gpSectionsProfile();
      const old = store.profiles[key] || { sections: [], assignments: {} };
      const sections = p.sections.map((s, i) => {
        const was = (old.sections || []).find(x => x.name === s.name);
        return { id: was ? was.id : `s${Date.now().toString(36)}${i}`, name: s.name,
          color: /^#[0-9a-fA-F]{3,8}$/.test(s.color || '') ? s.color : (was ? was.color : '#90a4ae'), collapsed: !!s.collapsed };
      });
      const assignments = {};
      const ids = new Set(sections.map(s => s.id));
      for (const [k, v] of Object.entries(old.assignments || {})) {
        const sec = (old.sections || []).find(x => x.id === v);
        const now = sec && sections.find(x => x.name === sec.name);
        if (now && ids.has(now.id)) assignments[k] = now.id;
      }
      // Cards the file places win over what was there.
      // Custom cards have no id: Sections files them by name.
      const keysOf = (t) => t.id !== null ? [`e:${t.id}`] : t.custom ? gpCustomSectionKeys(t.type === 1, t.name, 1) : [];
      // (The first key is where a card is filed; the rest are cleared.)
      for (const t of p.targets) for (const k of keysOf(t)) delete assignments[k];
      p.sections.forEach((s, i) => {
        for (const ref of s.cards || []) {
          const t = p.refTo.get(ref);
          const k = t && keysOf(t)[0];
          if (k) assignments[k] = sections[i].id;
        }
      });
      store.profiles[key] = Object.assign({}, old, { sections, assignments });
      writes['gc-section-organizer-v2'] = JSON.stringify(store);
    }
    for (const [k, v] of Object.entries(writes)) if (lsGet(k) !== v) undo.storage[k] = lsGet(k);
    if (undo.edits.length || undo.added.length || (undo.customEdits || []).length || (undo.customAdded || []).length || undo.order || Object.keys(undo.inv).length || Object.keys(undo.opts).length || Object.keys(undo.storage).length) gpSaveUndo(undo);
    if (Object.keys(undo.storage).length) {
      try { for (const k of Object.keys(undo.storage)) localStorage.setItem(k, writes[k]); }
      catch (e) { return 'The planner was updated, but the browser refused to save the Toolkit data (storage full or blocked).'; }
      try { sessionStorage.setItem(GP_FLAG, '1'); } catch (e) { /* ignore */ }
      location.reload();
      return null;
    }
    notify('Imported from Genshin Planner.', false, { label: 'Undo', fn: gpUndo });
    return null;
  }
  function gpSaveUndo(undo) {
    try { localStorage.setItem(GP_UNDO_KEY, JSON.stringify(undo)); } catch (e) { /* ignore */ }
  }
  const gpCanUndo = () => !!lsGet(GP_UNDO_KEY);

  async function gpImport(raw) {
    if (gpBusy) { notifyBad('An import is already running.'); return; }
    const r = gpParse(raw);
    if (r.error) { notifyBad(r.error); return; }
    const p = gpPlan(r.file);
    if (p.error) { notifyBad(p.error); return; }
    const d = gpDescribe(p);
    if (d.nothing) { notify(`Nothing to change: Genshin Center already matches the file.${p.unmatched.length ? `\n${p.unmatched.length} card(s) not matched.` : ''}`); return; }
    const when = r.file.at ? new Date(r.file.at) : null;
    const body = [`From ${r.file.source || 'Genshin Planner'}${when && !isNaN(when) ? `, ${when.toLocaleString()}` : ''}. Into the profile open now${p.profile ? ` (“${p.profile}”)` : ''}:`, '',
      ...d.lines, '', 'Cards on Genshin Center that aren’t in the file are never removed. You can undo this.'].join('\n');
    if (!(await askConfirm({ title: 'Import from Genshin Planner?', body, ok: 'Import' }))) return;
    // Check nothing moved while the preview was open.
    const again = gpPlan(r.file);
    if (again.error || again.targets.length !== p.targets.length || again.targets.some((t, i) => t.key !== p.targets[i].key || t.edit !== p.targets[i].edit)) {
      notifyBad('The planner changed while this was open. Nothing was imported; try again.');
      return;
    }
    gpBusy = true;
    try {
      const err = await gpApply(again, r.file);
      if (err) notifyBad(err);
    } catch (e) {
      console.error('[gc-toolkit] import failed', e);
      notifyBad('The import stopped part way. Check the planner; Undo import puts back what was changed.');
    } finally { gpBusy = false; }
  }

  async function gpUndo() {
    let u = null;
    try { u = JSON.parse(lsGet(GP_UNDO_KEY) || 'null'); } catch (e) { u = null; }
    if (!u) { notifyBad('There’s no import to undo.'); return; }
    if (u.profile && gpProfileName() && u.profile !== gpProfileName()) { notifyBad(`That import went into the profile “${u.profile}”. Switch to it first.`); return; }
    if (!(await askConfirm({ title: 'Undo the import?', body: 'Puts back the cards, order, inventory, options and Toolkit data from just before the last import from Genshin Planner. Cards it added are taken off the planner.', ok: 'Undo import' }))) return;
    if (gpBusy) return;
    gpBusy = true;
    try {
      let hub = gpHub();
      if (!hub) { notifyBad('Could not read the planner.'); return; }
      if (u.added.length) {
        const gone = new Set(u.added.map(String));
        const prev = hub.selection;
        hub.setSelection(prev.filter(e => e.custom || !gone.has(String(e.id))));
        hub = await gpSettle(prev) || gpHub();
      }
      for (const ca of u.customAdded || []) {
        const prev = hub.selection;
        let i = -1;
        prev.forEach((e, k) => { if (e && e.custom && e.type === ca.type && gpNorm(e.item && e.item.name) === gpNorm(ca.name)) i = k; });
        if (i < 0) continue;
        hub.setSelection(prev.filter((e, k) => k !== i));
        hub = await gpSettle(prev) || gpHub();
      }
      for (const ed of u.customEdits || []) {
        const prev = hub.selection;
        const i = prev.findIndex(e => e && e.custom && e.type === ed.type && gpNorm(e.item && e.item.name) === gpNorm(ed.name));
        if (i < 0) continue;
        hub.editCustomItem(gpCopy(ed.n), ed.type, ed.item, i, () => {});
        hub = await gpSettle(prev);
        if (!hub) { notifyBad('Genshin Center didn’t respond; the undo stopped part way.'); return; }
      }
      for (const ed of u.edits) {
        const prev = hub.selection;
        const i = prev.findIndex(e => e && !e.custom && String(e.id) === String(ed.id));
        if (i < 0) continue;
        hub.editItem(gpCopy(ed.n), ed.type, ed.itemId, i, () => {});
        hub = await gpSettle(prev);
        if (!hub) { notifyBad('Genshin Center didn’t respond; the undo stopped part way.'); return; }
      }
      if (u.order) {
        const sel = hub.selection, picked = new Set(), next = [];
        for (const o of u.order) {
          const i = sel.findIndex((e, k) => !picked.has(k) && (o.id === null ? e.custom : !e.custom && String(e.id) === o.id));
          if (i >= 0) { picked.add(i); const c = gpCopy(sel[i]); if (c.data) c.data.paused = o.paused; next.push(c); }
        }
        sel.forEach((e, k) => { if (!picked.has(k)) next.push(gpCopy(e)); });
        if (next.length === sel.length && !gpSame(next, sel)) { hub.setSelection(next); hub = await gpSettle(sel) || gpHub(); }
      }
      if (Object.keys(u.inv).length) { hub.setInventory(Object.assign({}, hub.inventory, u.inv), true); await new Promise(r => setTimeout(r, 300)); hub = gpHub() || hub; }
      if (Object.keys(u.opts).length) { hub.setOptions(Object.assign({}, hub.options, u.opts)); await new Promise(r => setTimeout(r, 300)); }
      localStorage.removeItem(GP_UNDO_KEY);
      if (Object.keys(u.storage).length) {
        for (const [k, v] of Object.entries(u.storage)) lsSet(k, v);
        location.reload();
        return;
      }
      notify('Import undone.');
    } finally { gpBusy = false; }
  }
  // After an import's reload: say so, with Undo.
  try {
    if (sessionStorage.getItem(GP_FLAG)) {
      sessionStorage.removeItem(GP_FLAG);
      setTimeout(() => notify('Imported from Genshin Planner.', false, { label: 'Undo', fn: gpUndo }), 1500);
    }
  } catch (e) { /* ignore */ }

  // ============================================================
  // 4. AR 60 leyline mora
  // ============================================================
  // The site's "Add mora leyline amount" button (in the Mora dialog) sets the
  // Mora box to box + leyline amount. At AR 60 a ley line's 100 Adventure EXP
  // is paid out as 1,000 Mora instead, so add 1,000 more - but only after
  // confirming the site's own click did add its amount (so a changed site
  // can't make us add 1,000 to the wrong thing).
  const AR60_BONUS = 1000;
  const setInputValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  function moraInput(dialog) { return dialog && dialog.querySelector('input[name="10000"]'); }
  function readNum(input) { const n = parseInt(String(input.value).replace(/[^\d-]/g, ''), 10); return isNaN(n) ? 0 : n; }
  if (ON.ar60) {
    document.addEventListener('click', (e) => {
      const btn = e.target.closest && e.target.closest('button');
      const dialog = btn && btn.closest('#dynamicinventory');
      if (!dialog || !String(btn.className).includes('AltRectButton')) return;
      const input = moraInput(dialog);
      if (!input) return;
      const before = readNum(input);
      setTimeout(() => {
        const now = moraInput(dialog);
        if (!now) return;
        const after = readNum(now);
        if (after - before < 10000) return; // site didn't add a leyline amount
        setInputValue.call(now, String(after + AR60_BONUS));
        now.dispatchEvent(new Event('input', { bubbles: true }));
      }, 0);
    }, true);
  }

  // ============================================================
  // 4b. Card remove guard
  // ============================================================
  // On phones the card's 🗑 sits right beside ⏻. Leave a wider gap between
  // them, and when the site's own "Require confirmation for item deletion"
  // is set to No Confirmation (one tap deletes), make the first tap only arm
  // the button. With the site's confirmation on, it already asks: no double ask.
  let trashBypass = false; // set while the card ☰ menu presses 🗑 for you
  if (ON.trashConfirm) part('Card remove guard', () => {
    const st = document.createElement('style');
    st.textContent = `
      [class*="ItemPanel_pauseButton"] { right: 54px !important; }
      .gc-sec-btn { right: 92px !important; }
      [data-gc-armed] [class*="CircleButton_inner"] { background: rgb(252,68,69) !important; }
      [data-gc-armed] [class*="CircleButton_glow"] { box-shadow: 0 0 10px 3px rgba(252,68,69,0.85) !important; opacity: 1 !important; }`;
    document.head.appendChild(st);
    const siteAsks = () => {
      const h = SITE.hub('options', 'setOptions');
      return !(h && h.options && h.options.ignoreConfirm);
    };
    let armed = null, timer = 0;
    const disarm = () => { if (armed) armed.removeAttribute('data-gc-armed'); armed = null; clearTimeout(timer); };
    document.addEventListener('click', (e) => {
      const w = e.target.closest && e.target.closest('[class*="ItemPanel_trashButton"]');
      if (!w) { if (armed) disarm(); return; }
      if (armed === w || trashBypass) { disarm(); return; } // second tap (or the card menu): let the site remove it
      if (siteAsks()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      disarm();
      armed = w;
      w.setAttribute('data-gc-armed', '1');
      const card = w.closest('[class*="ItemPanel_itemWrapper"]');
      const nm = card && card.querySelector('[class*="ItemPanel_nameBar"]');
      notify(`Tap 🗑 again to remove ${(nm && nm.textContent.trim()) || 'this card'}.`);
      timer = setTimeout(disarm, 3000);
    }, true);
  });

  // ============================================================
  // 4c. Material progress in the number strip
  // ============================================================
  // Each tile's number is what's still needed. With part of it in the
  // inventory, the strip behind the number fills to show how far along you
  // are. Covered tiles are left to the site (gray + ✓); EXP and Mora (the
  // site's "~" estimates) and Checklist mode get no fill.
  if (ON.matProgress) part('Material progress', () => {
    const st = document.createElement('style');
    st.textContent = `[class*="MaterialDisplay_materialWrapper"] > p.gc-prog { background-repeat: no-repeat; }
      [class*="MaterialDisplay_materialWrapper"] > p.gc-prog span { text-shadow: 0 0 2px #000, 0 0 2px #000, 0 0 3px #000; }`;
    document.head.appendChild(st);
    const propsOf = (w) => {
      const fk = Object.keys(w).find(k => k.startsWith('__reactFiber$'));
      let f = fk && w[fk];
      for (let i = 0; i < 8 && f; i++, f = f.return) {
        const p = f.memoizedProps;
        if (p && Array.isArray(p.materials) && p.current) return p;
      }
      return null;
    };
    function paint() {
      const list = document.querySelector('[class*="Farm_itemList"]');
      if (!list) return;
      for (const w of list.querySelectorAll('[class*="ItemPanel_itemWrapper"]')) {
        const p = propsOf(w);
        if (!p) continue;
        const tiles = w.querySelectorAll('[class*="MaterialDisplay_materialWrapper"]');
        const off = tiles.length - p.materials.length;
        if (off < 0) continue;
        tiles.forEach((t, i) => {
          const strip = t.querySelector(':scope > p');
          if (!strip) return;
          const m = i >= off ? p.materials[i - off] : null;
          const txt = (strip.textContent || '').trim();
          const left = /^\d+$/.test(txt) ? Number(txt) : NaN;
          const need = m && Number(m.amount);
          const pct = need > 0 && left >= 0 ? Math.round((need - left) / need * 100) : 0;
          const want = pct > 0 && pct < 100 ? `linear-gradient(90deg, rgba(240,180,76,0.42) ${pct}%, transparent ${pct}%)` : '';
          if (strip.style.backgroundImage !== want) {
            strip.style.backgroundImage = want;
            strip.classList.toggle('gc-prog', !!want);
            strip.title = want ? `${need - left} of ${need} (${pct}%)` : '';
          }
        });
      }
    }
    CLOCK.every(1500, paint, { onChange: true, name: 'material progress' });
    setTimeout(paint, 900);
  });

  // ============================================================
  // 4d. Two-row card layout (opt-in)
  // ============================================================
  // One card per line: picture, name, levels, talents and the estimate on
  // top; every material beneath. Pure CSS over the site's own card, so a
  // site redesign can break it: that's why it's opt-in.
  if (ON.cardLayout === 'tworow') part('Two-row cards', () => {
    const st = document.createElement('style');
    const I = '.gc-two-row [class*="Farm_itemList"]';
    st.textContent = `
    ${I} { grid-template-columns: minmax(0, 1fr) !important; }
    ${I} [class*="ItemPanel_itemWrapper"] { width: auto !important; max-width: none !important; }
    ${I} [class*="ItemPanel_item_"] {
      display: grid !important; align-items: center; column-gap: 14px;
      grid-template-columns: 56px minmax(90px, 170px) max-content max-content max-content minmax(0, 1fr);
      grid-template-rows: 64px auto auto;
      --gc-btn-top: 32px;
    }
    ${I} [class*="ItemPanel_itemContent"], ${I} [class*="ItemPanel_generalSection"], ${I} [class*="ItemPanel_misc"],
    ${I} [class*="ItemPanel_summaryWrapper"] { display: contents !important; }
    ${I} [class*="ItemPanel_nameBar"] { grid-row: 1; grid-column: 1 / -1; align-self: stretch; height: auto !important; min-height: 0;
      justify-content: flex-start !important; padding-left: 70px !important; z-index: 0; }
    ${I} [class*="ItemPanel_itemName"] { width: auto !important; max-width: 170px; }
    ${I} [class*="ItemPanel_itemName"] p { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 15px !important; }
    ${I} [class*="ItemPanel_itemImageWrapper"] { grid-row: 1; grid-column: 1; z-index: 1; margin: 0 0 0 6px !important; width: 52px !important; height: 52px !important; }
    ${I} [class*="ItemPanel_itemImage"] { width: 52px !important; height: 52px !important; }
    ${I} [class*="ItemPanel_summary_"] { grid-row: 1; z-index: 1; margin: 0 !important; height: auto !important; }
    ${I} [class*="ItemPanel_summary_"]:nth-child(1) { grid-column: 3; }
    ${I} [class*="ItemPanel_summary_"]:nth-child(2) { grid-column: 4; }
    ${I} [class*="ItemPanel_summary_"] { display: flex !important; flex-direction: column !important; align-items: flex-start !important; }
    ${I} [class*="ItemPanel_summaryTitle"] { width: auto !important; font-size: 11px !important; margin: 0 0 2px !important; line-height: 1.2; text-align: left !important; }
    ${I} [class*="ItemPanel_talents"] > div:has(> [class*="ItemPanel_summaryTitle"]) { flex-direction: column !important; align-items: flex-start !important; width: auto !important; }
    ${I} [class*="ItemPanel_summaryTitle"] + [class*="ItemPanel_talents"] > div { display: flex !important; flex-direction: row !important; gap: 14px; width: auto !important; }
    ${I} [class*="ItemPanel_summaryTitle"] + [class*="ItemPanel_talents"] > div > div { width: auto !important; }
    ${I} [class*="ItemPanel_talents"] { width: auto !important; }
    ${I} [class*="ItemPanel_talentLabel"] { display: none !important; }
    ${I} [class*="ItemPanel_summaryPair"] { width: auto !important; margin: 0 !important; justify-content: flex-start !important; }
    ${I} [class*="ItemPanel_summaryLabel"] { width: auto !important; min-width: 0 !important; }
    ${I} [class*="ItemPanel_summaryLabel"] p { font-size: 13px !important; margin: 0 2px !important; }
    ${I} [class*="ItemPanel_arrows"] { width: 16px !important; margin: 0 2px !important; background-size: contain !important; }
    ${I} [class*="ItemPanel_resin"] { grid-row: 1; grid-column: 5; z-index: 1; margin: 0 !important; transform: scale(0.85); transform-origin: left center; }
    ${I} [class*="ItemPanel_itemContent"] > div:not([class]), ${I} [class*="ItemPanel_itemContent"] > div[class=""] { grid-row: 2; grid-column: 1 / -1; }
    ${I} [class*="ItemPanel_matList"] { justify-content: flex-start !important; padding: 4px 6px 6px !important; }
    ${I} [data-gc-art-panel] { grid-row: 3; grid-column: 1 / -1; }
    ${I} [class*="ItemPanel_buttonWrapper"] { z-index: 2; }
    /* Anything else the site adds to a card gets a full-width row, never a
       narrow leftover column. */
    ${I} [class*="ItemPanel_itemContent"] > * { grid-column: 1 / -1; }
    /* "Show domain days": on the top row, after the estimate. */
    ${I} [class*="ItemPanel_itemContent"] > [class*="ItemPanel_days"] { grid-row: 1; grid-column: 6; justify-self: start; align-self: center;
      z-index: 1; margin: 0 !important; padding: 0 !important; border: 0 !important; gap: 8px; font-size: 12px; white-space: nowrap; }
    ${I} [class*="ItemPanel_days"] p { margin: 0 !important; }
    @media (max-width: 700px) {
      ${I} [class*="ItemPanel_item_"] { grid-template-columns: 56px auto auto minmax(0, 1fr); grid-template-rows: 48px auto auto auto auto; row-gap: 2px; --gc-btn-top: 24px; }
      ${I} [class*="ItemPanel_nameBar"] { padding-left: 66px !important; padding-right: calc(var(--gc-btn-count, 3) * 38px + 6px) !important; }
      ${I} [class*="ItemPanel_itemName"] { max-width: 100%; min-width: 0; }
      ${I} [class*="ItemPanel_itemImageWrapper"] { grid-row: 1 / 3; align-self: start; margin-top: 4px !important; }
      ${I} [class*="ItemPanel_summary_"] { grid-row: 2; }
      ${I} [class*="ItemPanel_summary_"]:nth-child(1) { grid-column: 2; }
      ${I} [class*="ItemPanel_summary_"]:nth-child(2) { grid-column: 3 / -1; }
      ${I} [class*="ItemPanel_resin"] { grid-row: 3; grid-column: 2 / -1; justify-self: start; }
      ${I} [class*="ItemPanel_itemContent"] > [class*="ItemPanel_days"] { grid-row: 3; grid-column: 2 / -1; justify-self: end; padding-right: 6px !important; }
      ${I} [class*="ItemPanel_itemContent"] > div:not([class]), ${I} [class*="ItemPanel_itemContent"] > div[class=""] { grid-row: 4; }
      ${I} [data-gc-art-panel] { grid-row: 5; }
      ${I} [class*="ItemPanel_matList"] { zoom: 0.74; padding: 4px 2px 6px !important; }
    }`;
    document.head.appendChild(st);
  });

  // ============================================================
  // 5. Old-script detection
  // ============================================================
  // The four separate scripts each expose a window.__gc* handle. Ours carry
  // __fromToolkit; anything else means an old script is still running.
  const HANDLES = { __gcSections: 'Section Organizer', __gcRoster: 'Roster Tables',
    __gcArtifacts: 'Artifact Goals', __gcGoals: 'Goal Presets' };
  const preexisting = Object.keys(HANDLES).filter(k => window[k]);
  function checkOldScripts() {
    const old = Object.keys(HANDLES).filter(k => preexisting.includes(k) || (window[k] && !window[k].__fromToolkit));
    if (!old.length || document.querySelector('.gcm-warn')) return;
    const box = document.createElement('div');
    box.className = 'gcm-warn';
    box.textContent = `The separate ${old.map(k => HANDLES[k]).join(', ')} script${old.length > 1 ? 's are' : ' is'} still enabled in Tampermonkey. ` +
      'Toolkit already includes ' + (old.length > 1 ? 'them' : 'it') + ' — disable the old one' + (old.length > 1 ? 's' : '') +
      ' (your data is shared, nothing is lost) and reload.';
    const x = document.createElement('button');
    x.textContent = '✕';
    x.title = 'Dismiss';
    x.addEventListener('click', () => box.remove());
    box.appendChild(x);
    document.body.appendChild(box);
    console.warn('[gc-toolkit] old scripts still running:', old.map(k => HANDLES[k]).join(', '));
  }
  setTimeout(checkOldScripts, 4000);
  setTimeout(checkOldScripts, 12000);

  function tag(obj) { if (obj) Object.defineProperty(obj, '__fromToolkit', { value: true }); return obj; }

  // ============================================================
  // 6. Module: Goal Presets
  //    (was genshincenter.goalpresets.user.js 1.0.0; same storage keys)
  // ============================================================
  function moduleGoals(S) {

  // Level caps per ascension phase: phase A ends at CAPS[A] (A = 0..6).
  const CAPS = [20, 40, 50, 60, 70, 80, 90];
  const TALENT_GOAL = 9;           // 1-indexed; never set a talent goal above this
  const UNDO_KEY = 'gc-goal-presets-undo-v1';

  // ============================================================
  // Reaching the planner's state
  // ============================================================
  // Walk the COMMITTED fiber tree from the root container: a DOM node's own
  // fiber link can point at the stale double-buffer copy.
  function findHub() {
    return SITE.hub('selection', 'setSelection', 'itemList');
  }


  function namespaces() {
    const pp = SITE.pageProps();
    return (pp && pp.__namespaces) || {};
  }


  // Everything we need about one selection entry, or null if it can't be read
  // (then it's left alone).
  // The Traveler (character 22) keeps talents per element: talents is 7
  // triples (Anemo, Geo, Electro, Dendro, Hydro, Pyro, Cryo) and the card
  // shows the one picked with its element button, saved by the site as
  // localStorage "travelerElement". Goals work on that element only.
  const TRAVELER_ELEMENTS = ['Anemo', 'Geo', 'Electro', 'Dendro', 'Hydro', 'Pyro', 'Cryo'];
  function travelerIndex(n) {
    let i = 0;
    try { i = parseInt(localStorage.getItem('travelerElement') || '0', 10) || 0; } catch (e) { /* ignore */ }
    return Math.max(0, Math.min((n || TRAVELER_ELEMENTS.length) - 1, i));
  }
  const isNested = (t) => Array.isArray(t) && Array.isArray(t[0]);
  // The three talents goals work on (the shown element's, for the Traveler).
  function talentsView(t) {
    if (!Array.isArray(t)) return undefined;
    return isNested(t) ? (t[travelerIndex(t.length)] || [0, 0, 0]) : t;
  }

  function describe(hub, entry, ns) {
    if (!entry || typeof entry !== 'object' || !entry.data) return null;
    const isWeapon = entry.type === 1;
    if (entry.type !== 0 && entry.type !== 1) return null;
    let cur, stars, name;
    if (entry.custom) {
      cur = entry.current && entry.current.data;
      stars = entry.item && entry.item.stars;
      name = (entry.item && entry.item.name) || 'Custom';
    } else {
      cur = hub.itemList && hub.itemList[entry.id] && hub.itemList[entry.id].data;
      const db = isWeapon ? hub.weapons : hub.characters;
      const it = db && db[entry.itemId];
      stars = it && it.stars;
      const dict = (isWeapon ? ns.weapons : ns.characters) || {};
      name = (it && dict[it.name]) || (it && it.img) || `#${entry.itemId}`;
    }
    if (!cur || typeof cur.level !== 'number' || typeof cur.ascension !== 'number') return null;
    // Picture and a short line of facts for the preview.
    let img = '', meta = '';
    const cap = (x) => (x ? x[0].toUpperCase() + x.slice(1) : '');
    if (entry.custom) {
      const ci = entry.item && entry.item.img;
      if (ci) img = `/images/char/small/${ci}.png`;
      meta = `Custom ${isWeapon ? 'weapon' : 'character'}`;
    } else {
      const it = (isWeapon ? hub.weapons : hub.characters || {})[entry.itemId];
      if (it && it.img) img = isWeapon ? `/images/weapons/regular/${it.img}.png` : `/images/char/small/${it.img}.png`;
      if (it) meta = [stars ? `${stars}★` : '', isWeapon ? cap(it.type) : [it.element && it.element !== 'none' ? cap(it.element) : '', cap(it.weapon)].filter(Boolean).join(' · ')]
        .filter(Boolean).join(' ');
    }
    // 1★/2★ weapons stop at 70 (ascension 4). None are on the site today, but
    // an impossible goal would make the planner ask for materials that don't exist.
    const maxAsc = isWeapon && typeof stars === 'number' && stars <= 2 ? 4 : 6;
    if (!isWeapon && isNested(cur.talents)) {
      const el = TRAVELER_ELEMENTS[travelerIndex(cur.talents.length)];
      if (el) name = `${name} (${el})`;
      cur = Object.assign({}, cur, { talents: talentsView(cur.talents) });
    }
    return { entry, isWeapon, cur, name, stars, maxAsc, img, meta, paused: !!entry.data.paused };
  }

  // ============================================================
  // Goal rules (all values 0-indexed like the planner)
  // ============================================================
  // Level steps exactly as the site's level selector does them: the 14 picks
  // in its drop-down, and ± moving one level, or across an ascension star at
  // a cap (20 -> 20★ -> 21 ...). Levels 10 and 30 have no star.
  const LEVEL_OPTIONS = [[0, 0], [19, 0], [19, 1], [39, 1], [39, 2], [49, 2], [49, 3], [59, 3],
                         [59, 4], [69, 4], [69, 5], [79, 5], [79, 6], [89, 6]];
  function starred(l, a) {
    return (l === 19 && a === 1) || (l === 39 && a === 2) || (l === 49 && a === 3) ||
           (l === 59 && a === 4) || (l === 69 && a === 5) || (l === 79 && a === 6);
  }
  function lvDec(l, a) { return starred(l, a) ? [l, a - 1] : [Math.max(0, l - 1), a]; }
  function lvInc(l, a) {
    if (l >= 89) return [89, 6];
    return (l % 10 !== 9 || l === 9 || l === 29 || starred(l, a)) ? [l + 1, a] : [l, a + 1];
  }
  function pairGE(x, y) { return x.level > y.level || (x.level === y.level && x.ascension >= y.ascension); }

  // A fixed target, checked part by part: anything already at or past the
  // target keeps its current value as the goal; the rest moves to the target.
  function targetGoal(d, t) {
    let lv = { level: t.level, ascension: t.ascension };
    if (lv.ascension > d.maxAsc) lv = { level: CAPS[d.maxAsc] - 1, ascension: d.maxAsc };
    const cur = { level: d.cur.level, ascension: d.cur.ascension };
    const g = pairGE(cur, lv) ? cur : lv;
    const out = { level: g.level, ascension: g.ascension };
    if (!d.isWeapon) {
      const ct = Array.isArray(d.cur.talents) ? d.cur.talents : [0, 0, 0];
      out.talents = [0, 1, 2].map(i => Math.max(t.talents[i], ct[i] || 0));
    }
    return out;
  }

  // One ascension star past where the entry is now: phase A ends at CAPS[A],
  // so the goal is "level CAPS[A], ascended" = ascension A+1. Already fully
  // ascended -> the max level. Talents: one level up, but a talent at 9 or 10
  // stays where it is (never a goal of 10, never a goal below current).
  function nextGoal(d) {
    const A = Math.max(0, Math.min(d.cur.ascension, d.maxAsc));
    const g = A >= d.maxAsc
      ? { level: CAPS[d.maxAsc] - 1, ascension: d.maxAsc }
      : { level: CAPS[A] - 1, ascension: A + 1 };
    g.level = Math.max(g.level, d.cur.level);
    g.ascension = Math.max(g.ascension, d.cur.ascension);
    if (!d.isWeapon) {
      const ct = Array.isArray(d.cur.talents) ? d.cur.talents : [0, 0, 0];
      g.talents = [0, 1, 2].map(i => {
        const t = ct[i] || 0;
        return t >= TALENT_GOAL - 1 ? t : t + 1;
      });
    }
    return g;
  }

  // ============================================================
  // Display helpers
  // ============================================================
  function fmtLevel(level0, asc) { return `${level0 + 1}${starred(level0, asc) ? '★' : ''}`; }
  function fmtGoal(data, isWeapon) {
    let s = fmtLevel(data.level, data.ascension);
    const t = talentsView(data.talents);
    if (!isWeapon && Array.isArray(t)) s += ` · ${t.map(x => x + 1).join('/')}`;
    return s;
  }
  function sameGoal(data, g) {
    if (data.level !== g.level || data.ascension !== g.ascension) return false;
    if (!g.talents) return true;
    const cur = talentsView(data.talents);
    const want = talentsView(g.talents);
    return Array.isArray(cur) && want.every((t, i) => cur[i] === t);
  }

  // Identity of an entry that survives reordering (for Undo).
  function identity(entry, seen) {
    const base = entry.custom ? `c:${entry.item && entry.item.name}` : `t${entry.type}:${entry.id}`;
    seen[base] = (seen[base] || 0) + 1;
    return seen[base] === 1 ? base : `${base}#${seen[base]}`;
  }

  // Section membership by selection index, from the Section Organizer.
  function sectionsInfo() {
    const s = window.__gcSections;
    if (!s || typeof s.state !== 'function' || typeof s.membership !== 'function') return null;
    try {
      const st = s.state();
      return { list: (st.sections || []).map(x => ({ id: x.id, name: x.name, color: x.color })), membership: s.membership };
    } catch (e) { return null; }
  }

  // ============================================================
  // Plan and apply
  // ============================================================
  // opts: { mode: 'target' | 'next', chars, weapons (booleans),
  //         char: { level, ascension, talents[3] }, weapon: { level, ascension },
  //         scope: 'all' | <section id> }
  function plan(opts) {
    const hub = findHub();
    if (!hub) return { error: 'Could not reach the planner’s data. The site may have changed; nothing was done.' };
    const info = sectionsInfo();
    let member = null;
    if (opts.scope !== 'all') {
      if (!info) return { error: 'Sections aren’t available right now, so a section can’t be chosen.' };
      member = info.membership();
      if (!member) return { error: 'Could not read which cards are in which section.' };
    } else if (info) {
      try { member = info.membership(); } catch (e) { member = null; }  // only for grouping
    }
    const target = opts.mode === 'max' ? MAX_TARGET : opts;
    const ns = namespaces();
    const changes = [];
    let paused = 0, unreadable = 0, unchanged = 0, skipped = 0;
    const seen = {};
    hub.selection.forEach((entry, i) => {
      const id = identity(entry, seen);
      if (opts.scope !== 'all' && member && member[i] !== opts.scope) return;
      const d = describe(hub, entry, ns);
      if (!d) { unreadable++; return; }
      if (d.isWeapon ? !opts.weapons : !opts.chars) { skipped++; return; }
      if (d.paused) { paused++; if (!opts.includePaused) return; }
      const g = opts.mode === 'next' ? nextGoal(d) : targetGoal(d, d.isWeapon ? target.weapon : target.char);
      if (sameGoal(entry.data, g)) { unchanged++; return; }
      changes.push({ index: i, id, name: d.name, isWeapon: d.isWeapon, img: d.img, meta: d.meta, paused: d.paused,
        section: member ? member[i] || null : null, before: {
        level: entry.data.level, ascension: entry.data.ascension,
        talents: Array.isArray(entry.data.talents) ? deepCopy(entry.data.talents) : undefined
      }, after: g, atCurrent: pairGE({ level: d.cur.level, ascension: d.cur.ascension }, g) &&
                              (!g.talents || g.talents.every((t, k) => t <= ((d.cur.talents || [])[k] || 0))) });
    });
    return { hub, changes, paused, unreadable, unchanged, skipped, total: hub.selection.length, sections: info ? info.list : [] };
  }

  function deepCopy(x) { return JSON.parse(JSON.stringify(x)); }

  // Apply goal fields by index, then verify the result differs from the
  // original ONLY in those fields before saving.
  function commit(hub, edits) {
    const before = hub.selection;
    const next = deepCopy(before);
    if (next.length !== before.length) return 'copy length mismatch';
    for (const e of edits) {
      const t = next[e.index];
      if (!t || !t.data) return 'entry missing';
      t.data.level = e.goal.level;
      t.data.ascension = e.goal.ascension;
      if (e.goal.talents) {
        if (isNested(e.goal.talents)) t.data.talents = deepCopy(e.goal.talents);      // undo: all elements
        else if (isNested(t.data.talents)) t.data.talents[travelerIndex(t.data.talents.length)] = e.goal.talents.slice();
        else t.data.talents = e.goal.talents.slice();
      }
    }
    // Integrity check: strip the goal fields and the rest must be identical.
    const strip = (arr) => JSON.stringify(arr.map(en => {
      const c = deepCopy(en);
      if (c.data) { delete c.data.level; delete c.data.ascension; delete c.data.talents; }
      return c;
    }));
    if (strip(next) !== strip(before)) return 'integrity check failed';
    hub.setSelection(next);
    return null;
  }

  function apply(opts, shown) {
    // Re-read right before writing, and only go ahead if the plan is still
    // the one on screen.
    const again = plan(opts);
    if (again.error) return again.error;
    if (again.changes.length !== shown.changes.length ||
        again.changes.some((c, i) => c.id !== shown.changes[i].id)) {
      return 'The planner changed while this was open. Nothing was done; check the list and try again.';
    }
    const undoRec = { kind: opts.mode === 'next' ? 'Next step' : opts.mode === 'max' ? 'Max' : 'Set Goals', at: Date.now(), total: again.total,
      entries: again.changes.map(c => ({ id: c.id, before: c.before, after: c.after })) };
    const err = commit(again.hub, again.changes.map(c => ({ index: c.index, goal: c.after })));
    if (err) return `Aborted — ${err}. Nothing was changed.`;
    try { localStorage.setItem(UNDO_KEY, JSON.stringify(undoRec)); } catch (e) { /* storage blocked */ }
    console.log(`[gc-goals] changed ${again.changes.length} entr${again.changes.length === 1 ? 'y' : 'ies'}`);
    return null;
  }

  function savedUndo() {
    try {
      const u = JSON.parse(localStorage.getItem(UNDO_KEY) || 'null');
      return u && Array.isArray(u.entries) && u.entries.length ? u : null;
    } catch (e) { return null; }
  }

  // Small message at the bottom of the screen instead of browser pop-ups.
  function toast(msg, bad, action) { notify(msg, bad, action); }

  // Undo matches entries by identity, not position, so reordering since the
  // change (e.g. Sync order) doesn't matter. An entry whose goal was edited
  // since is left alone rather than overwritten.
  function undo() {
    const u = savedUndo();
    if (!u) { toast('No goal change to undo.'); return; }
    const hub = findHub();
    if (!hub) { toast('Could not reach the planner’s data. Nothing was done.', true); return; }
    const seen = {};
    const byId = new Map();
    hub.selection.forEach((entry, i) => byId.set(identity(entry, seen), i));
    const edits = [];
    let missing = 0, edited = 0;
    for (const e of u.entries) {
      const i = byId.get(e.id);
      if (i === undefined) { missing++; continue; }
      const data = hub.selection[i].data;
      if (!sameGoal(data, e.after)) { edited++; continue; }
      const goal = { level: e.before.level, ascension: e.before.ascension };
      if (Array.isArray(e.before.talents)) goal.talents = e.before.talents;
      edits.push({ index: i, goal });
    }
    if (!edits.length) { toast('Nothing to undo: those entries were removed or their goals were edited since.'); return; }
    const err = commit(hub, edits);
    if (err) { toast(`Aborted — ${err}. Nothing was changed.`, true); return; }
    try { localStorage.removeItem(UNDO_KEY); } catch (e) { /* storage blocked */ }
    const notes = [];
    if (edited) notes.push(`${edited} edited since, left as is`);
    if (missing) notes.push(`${missing} no longer on the planner`);
    toast(`Restored the previous goals on ${edits.length} entr${edits.length === 1 ? 'y' : 'ies'}.` +
          (notes.length ? ` (${notes.join(' · ')})` : ''));
  }

  // ============================================================
  // The Set Goals pane (laid out like the site's character edit pane)
  // ============================================================
  const PANE_KEY = 'gc-set-goals-v1';
  const MAX_TARGET = { char: { level: 89, ascension: 6, talents: [8, 8, 8] }, weapon: { level: 89, ascension: 6 } };
  const DEFAULTS = {
    mode: 'target', scope: 'all', chars: true, weapons: false, includePaused: true,
    char: { level: 89, ascension: 6, talents: [8, 8, 8] },
    weapon: { level: 89, ascension: 6 }
  };
  function loadPaneState() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem(PANE_KEY) || '{}') || {}; } catch (e) { s = {}; }
    const o = deepCopy(DEFAULTS);
    if (s.mode === 'next' || s.mode === 'max') o.mode = s.mode;
    if (typeof s.scope === 'string') o.scope = s.scope;
    if (typeof s.chars === 'boolean') o.chars = s.chars;
    if (typeof s.weapons === 'boolean') o.weapons = s.weapons;
    if (typeof s.includePaused === 'boolean') o.includePaused = s.includePaused;
    const okLv = (x) => x && Number.isInteger(x.level) && x.level >= 0 && x.level <= 89 &&
                        Number.isInteger(x.ascension) && x.ascension >= 0 && x.ascension <= 6;
    if (okLv(s.char) && Array.isArray(s.char.talents) && s.char.talents.length === 3 &&
        s.char.talents.every(t => Number.isInteger(t) && t >= 0 && t <= 9)) o.char = s.char;
    if (okLv(s.weapon)) o.weapon = { level: s.weapon.level, ascension: s.weapon.ascension };
    return o;
  }
  function savePaneState(o) { try { localStorage.setItem(PANE_KEY, JSON.stringify(o)); } catch (e) { /* ignore */ } }

  const paneCss = `
    .gsg-root { position: fixed; inset: 0; z-index: 10000; background: rgba(10,10,20,0.8); display: flex; align-items: center;
      justify-content: center; font-family: Montserrat, sans-serif; color: #ece5d8; }
    .gsg-win { width: min(900px, calc(100vw - 16px)); max-height: calc(100vh - 16px); display: flex; flex-direction: column;
      background: #1e2231; border-radius: 8px; border: 1px solid rgba(255,255,255,0.08); box-shadow: 0 0 10px rgba(0,0,0,0.9); overflow: hidden; }
    .gsg-head { display: flex; align-items: baseline; gap: 10px; padding: 9px 14px; flex: none; font: 800 17px Montserrat, sans-serif;
      text-shadow: 0 1px 2px #000; background: linear-gradient(160deg, rgba(105,84,83,0.565) 0%, rgba(161,112,78,0.565) 39%, rgba(228,171,82,0.565) 100%); }
    .gsg-head small { font: 600 12px Montserrat, sans-serif; opacity: 0.85; }
    .gsg-cols { display: grid; grid-template-columns: minmax(0, 340px) minmax(0, 1fr); min-height: 0; flex: 1; }
    .gsg-left { padding: 12px 14px; display: flex; flex-direction: column; gap: 12px; border-right: 1px solid rgba(255,255,255,0.08); overflow: auto; }
    .gsg-lbl { font: 700 11px Montserrat, sans-serif; color: #ffd780; letter-spacing: 0.5px; text-transform: uppercase; margin-bottom: 5px; }
    .gsg-chips { display: flex; flex-wrap: wrap; gap: 5px; }
    .gsg-chip { font: 600 12px Montserrat, sans-serif; padding: 4px 10px; border-radius: 14px; border: 1px solid rgba(56,166,194,0.5);
      background: rgba(0,0,0,0.25); color: #ccc; display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; cursor: pointer; }
    .gsg-chip.on { background: #38a6c2; color: #000; border-color: #38a6c2; }
    .gsg-chip i { width: 8px; height: 8px; border-radius: 50%; }
    .gsg-chip.opt { border-style: dashed; }
    .gsg-chip.opt.on { border-style: solid; }
    .gsg-hint { font: 600 11px/1.4 Montserrat, sans-serif; color: rgba(236,229,216,0.5); margin-top: 5px; }
    .gsg-card { border-radius: 7px; background: rgba(0,0,0,0.22); padding: 9px 10px; display: flex; flex-direction: column; gap: 8px; }
    .gsg-card.off .gsg-fields { opacity: 0.4; pointer-events: none; }
    .gsg-ct { display: flex; align-items: center; gap: 8px; font: 700 13px Montserrat, sans-serif; }
    .gsg-sw { margin-left: auto; width: 34px; height: 18px; border-radius: 9px; background: #38a6c2; position: relative; border: none; cursor: pointer; padding: 0; }
    .gsg-sw::after { content: ''; position: absolute; top: 2px; left: 18px; width: 14px; height: 14px; border-radius: 50%; background: #fff; transition: left 0.15s; }
    .gsg-sw.off { background: rgba(255,255,255,0.2); }
    .gsg-sw.off::after { left: 2px; }
    .gsg-fields { display: flex; flex-direction: column; gap: 8px; }
    .gsg-row { display: flex; align-items: center; gap: 8px; font: 600 12px Montserrat, sans-serif; color: rgba(236,229,216,0.8); }
    .gsg-row > span:first-child { width: 50px; flex: none; }
    .gsg-tal { display: grid; grid-template-columns: repeat(3, auto); gap: 2px 6px; }
    .gsg-tal > em { font: 600 10px Montserrat, sans-serif; font-style: normal; color: rgba(236,229,216,0.5); text-align: center; }
    .gsg-step { display: inline-flex; align-items: center; border-radius: 13px; background: #ece5d8; color: #1e1e28; font: 700 13px Montserrat, sans-serif; overflow: hidden; }
    .gsg-step button { width: 24px; height: 24px; border: none; background: rgba(0,0,0,0.12); color: #1e1e28; font: 700 14px Montserrat, sans-serif; cursor: pointer; padding: 0; }
    .gsg-step button:disabled { opacity: 0.3; cursor: default; }
    .gsg-step .v { min-width: 34px; text-align: center; padding: 0 4px; border: none; background: none; font: 700 13px Montserrat, sans-serif; color: #1e1e28; }
    .gsg-step button.v { cursor: pointer; width: auto; height: auto; }
    .gsg-tal .gsg-step .v { min-width: 20px; }
    .gsg-right { display: flex; flex-direction: column; min-height: 0; }
    .gsg-rhead { display: flex; align-items: baseline; gap: 8px; padding: 10px 14px 8px; font: 700 14px Montserrat, sans-serif; border-bottom: 1px solid rgba(255,255,255,0.06); flex-wrap: wrap; }
    .gsg-rhead small { font: 600 11px Montserrat, sans-serif; color: rgba(236,229,216,0.55); }
    .gsg-list { overflow: auto; padding: 6px 10px 10px; display: flex; flex-direction: column; gap: 4px; min-height: 0; }
    .gsg-grp { font: 700 10px Montserrat, sans-serif; color: rgba(236,229,216,0.55); letter-spacing: 0.5px; text-transform: uppercase; margin: 6px 4px 2px;
      display: flex; align-items: center; gap: 5px; }
    .gsg-grp i { width: 8px; height: 8px; border-radius: 50%; }
    .gsg-it { display: grid; grid-template-columns: 32px minmax(0, 1fr) auto; gap: 8px; align-items: center; padding: 5px 8px; border-radius: 6px; background: rgba(0,0,0,0.2); }
    .gsg-por { width: 32px; height: 32px; border-radius: 6px; background: rgba(255,255,255,0.06) center / cover no-repeat; }
    .gsg-nm { font: 700 13px Montserrat, sans-serif; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
    .gsg-nm small { display: block; font: 600 10px Montserrat, sans-serif; color: rgba(236,229,216,0.5); overflow: hidden; text-overflow: ellipsis; }
    .gsg-nm .pz { display: inline-block; margin-left: 6px; padding: 0 6px; border-radius: 8px; font: 700 9px/15px Montserrat, sans-serif;
      background: rgba(255,184,107,0.2); color: #ffb86b; vertical-align: middle; }
    .gsg-ch { font: 600 12px Montserrat, sans-serif; white-space: nowrap; text-align: right; }
    .gsg-ch s { color: rgba(236,229,216,0.45); }
    .gsg-ch b { color: #8de3a6; }
    .gsg-ch small { display: block; font-size: 10px; color: rgba(236,229,216,0.5); }
    .gsg-empty { text-align: center; font: 600 13px Montserrat, sans-serif; color: rgba(236,229,216,0.6); padding: 24px 10px; }
    .gsg-err { font: 600 13px Montserrat, sans-serif; color: #ff8a8a; padding: 10px 14px 0; }
    .gsg-foot { display: flex; align-items: center; gap: 10px; padding: 9px 14px; border-top: 1px solid rgba(255,255,255,0.08); background: rgba(0,0,0,0.2); flex: none; }
    .gsg-foot .s { font: 600 12px Montserrat, sans-serif; color: rgba(236,229,216,0.6); min-width: 0; }
    .gsg-btn { font: 700 13px Montserrat, sans-serif; padding: 7px 16px; border-radius: 16px; border: none; cursor: pointer; white-space: nowrap; }
    .gsg-btn.no { margin-left: auto; background: rgba(219,207,184,0.18); color: #ece5d8; }
    .gsg-btn.yes { background: rgb(20,167,108); color: #fff; }
    .gsg-btn.yes:disabled { opacity: 0.35; cursor: default; }
    .gsg-lvpick { position: absolute; z-index: 10060; }
    .gsg-lvback { position: fixed; inset: 0; z-index: 10055; }
    @media (max-width: 700px) {
      .gsg-head small { display: none; }
      .gsg-cols { grid-template-columns: 1fr; overflow: auto; }
      .gsg-left { border-right: none; border-bottom: 1px solid rgba(255,255,255,0.08); overflow: visible; }
      .gsg-list { overflow: visible; }
      .gsg-foot .s .long { display: none; }
    }
  `;
  const styleEl = document.createElement('style');
  styleEl.textContent = paneCss;
  document.head.appendChild(styleEl);

  // The site's drop-down of 14 levels, in the same classes.
  function openLevelPicker(anchor, onChange) {
    const r = anchor.getBoundingClientRect();
    const back = document.createElement('div');
    back.className = 'gsg-lvback';
    const box = document.createElement('div');
    box.className = cls('gsg-lvpick', 'LevelSelect_options');
    box.style.top = `${window.scrollY + r.y}px`;
    box.style.left = `${window.scrollX + r.x}px`;
    const close = () => { back.remove(); box.remove(); };
    back.addEventListener('mousedown', close);
    LEVEL_OPTIONS.forEach(([l, a]) => {
      const w = document.createElement('div');
      w.className = nc('LevelSelect_levelOptionWrapper');
      w.style.width = (l === 0 || l === 89) ? '100%' : '50%';
      const o = document.createElement('div');
      o.className = nc('LevelSelect_levelOption');
      o.innerHTML = `<p>${l + 1}</p>${starred(l, a) ? `<div class="${nc('LevelSelect_star')}"></div>` : ''}`;
      o.addEventListener('click', () => { close(); onChange({ level: l, ascension: a }); });
      w.appendChild(o);
      box.appendChild(w);
    });
    document.body.appendChild(back);
    document.body.appendChild(box);
    const br = box.getBoundingClientRect();
    if (br.bottom > window.innerHeight - 8) box.style.top = `${window.scrollY + Math.max(8, window.innerHeight - br.height - 8)}px`;
    if (br.right > window.innerWidth - 8) box.style.left = `${window.scrollX + Math.max(8, window.innerWidth - br.width - 8)}px`;
  }

  const el = (tag, cl, text) => { const e = document.createElement(tag); if (cl) e.className = cl; if (text != null) e.textContent = text; return e; };
  // − value + ; the value itself can be a button (the level list).
  function stepper(text, canDec, canInc, onDec, onInc, onValue) {
    const w = el('span', 'gsg-step');
    const dec = el('button', '', '−'); dec.type = 'button'; dec.disabled = !canDec; dec.addEventListener('click', onDec);
    const v = el(onValue ? 'button' : 'span', 'v', text);
    if (onValue) { v.type = 'button'; v.title = 'Pick a level'; v.addEventListener('click', () => onValue(v)); }
    const inc = el('button', '', '+'); inc.type = 'button'; inc.disabled = !canInc; inc.addEventListener('click', onInc);
    w.appendChild(dec); w.appendChild(v); w.appendChild(inc);
    return w;
  }
  function levelStepper(v, onChange) {
    return stepper(fmtLevel(v.level, v.ascension), !(v.level === 0 && v.ascension === 0), v.level < 89,
      () => { const [l, a] = lvDec(v.level, v.ascension); onChange({ level: l, ascension: a }); },
      () => { const [l, a] = lvInc(v.level, v.ascension); onChange({ level: l, ascension: a }); },
      (anchor) => openLevelPicker(anchor, onChange));
  }
  function chip(label, on, onClick, extra) {
    const c = el('button', 'gsg-chip' + (on ? ' on' : '') + (extra ? ` ${extra}` : ''));
    c.type = 'button';
    c.textContent = label;
    c.addEventListener('click', onClick);
    return c;
  }

  let pane = null;

  function renderPane() {
    if (!pane) return;
    const o = pane.state;
    const listScroll = pane.listEl ? pane.listEl.scrollTop : 0;
    const leftScroll = pane.left.scrollTop;
    pane.left.innerHTML = '';
    pane.right.innerHTML = '';
    const upd = (fn) => { fn(); savePaneState(o); pane.error = null; renderPane(); };
    const preset = o.mode !== 'target';   // Next step / Max set the values themselves

    // Apply to (+ Include paused)
    const info = sectionsInfo();
    if (o.scope !== 'all' && !(info && info.list.some(x => x.id === o.scope))) o.scope = 'all';
    const scope = el('div');
    scope.appendChild(el('div', 'gsg-lbl', 'Apply to'));
    const sc = el('div', 'gsg-chips');
    sc.appendChild(chip('All active', o.scope === 'all', () => upd(() => { o.scope = 'all'; })));
    for (const x of info ? info.list : []) {
      const c = chip(x.name, o.scope === x.id, () => upd(() => { o.scope = x.id; }));
      const dot = el('i'); dot.style.background = x.color; c.prepend(dot);
      sc.appendChild(c);
    }
    const ip = chip('Include paused', o.includePaused, () => upd(() => { o.includePaused = !o.includePaused; }), 'opt');
    ip.title = 'Also set goals on paused cards (they stay paused)';
    sc.appendChild(ip);
    scope.appendChild(sc);
    pane.left.appendChild(scope);

    // Target
    const tg = el('div');
    tg.appendChild(el('div', 'gsg-lbl', 'Target'));
    const tc = el('div', 'gsg-chips');
    tc.appendChild(chip('Next step', o.mode === 'next', () => upd(() => { o.mode = 'next'; })));
    const mx = chip('Max', o.mode === 'max', () => upd(() => { o.mode = 'max'; }));
    mx.title = 'Level 90, talents 9/9/9; weapons 90';
    tc.appendChild(mx);
    tc.appendChild(chip('Custom', o.mode === 'target', () => upd(() => { o.mode = 'target'; })));
    tg.appendChild(tc);
    tg.appendChild(el('div', 'gsg-hint', o.mode === 'next'
      ? 'One ascension star and one talent level past where each card is now (talents up to 9).'
      : 'Never lowers a goal below where a card is now.'));
    pane.left.appendChild(tg);

    // Characters / Weapons cards
    const shownChar = o.mode === 'max' ? MAX_TARGET.char : o.char;
    const shownWeap = o.mode === 'max' ? MAX_TARGET.weapon : o.weapon;
    const card = (title, on, toggle, fields) => {
      const c = el('div', 'gsg-card' + (on ? '' : ' off'));
      const h = el('div', 'gsg-ct', title);
      const sw = el('button', 'gsg-sw' + (on ? '' : ' off'));
      sw.type = 'button';
      sw.title = on ? `Setting ${title.toLowerCase()}: click to leave them alone` : `Leaving ${title.toLowerCase()} alone: click to set them`;
      sw.setAttribute('aria-pressed', String(on));
      sw.addEventListener('click', toggle);
      h.appendChild(sw);
      c.appendChild(h);
      const f = el('div', 'gsg-fields');
      if (preset) f.style.cssText = 'opacity:0.4;pointer-events:none';
      fields.forEach(x => f.appendChild(x));
      c.appendChild(f);
      return c;
    };
    const lvRow = (v, set) => { const r = el('div', 'gsg-row'); r.appendChild(el('span', '', 'Level')); r.appendChild(levelStepper(v, set)); return r; };
    const talRow = el('div', 'gsg-row');
    talRow.appendChild(el('span', '', 'Talents'));
    const tal = el('span', 'gsg-tal');
    ['Attack', 'Skill', 'Burst'].forEach(t => tal.appendChild(el('em', '', t)));
    [0, 1, 2].forEach(i => {
      const n = shownChar.talents[i] + 1;
      tal.appendChild(stepper(String(n), n > 1, n < 10,
        () => upd(() => { o.char.talents[i] = n - 2; }), () => upd(() => { o.char.talents[i] = n; })));
    });
    talRow.appendChild(tal);
    pane.left.appendChild(card('Characters', o.chars, () => upd(() => { o.chars = !o.chars; }),
      [lvRow(shownChar, (v) => upd(() => { o.char.level = v.level; o.char.ascension = v.ascension; })), talRow]));
    pane.left.appendChild(card('Weapons', o.weapons, () => upd(() => { o.weapons = !o.weapons; }),
      [lvRow(shownWeap, (v) => upd(() => { o.weapon.level = v.level; o.weapon.ascension = v.ascension; }))]));
    pane.left.scrollTop = leftScroll;

    // Preview
    const p = (o.chars || o.weapons) ? plan(o) : { changes: [], paused: 0, unreadable: 0, unchanged: 0, skipped: 0, sections: [] };
    pane.plan = p;
    const rh = el('div', 'gsg-rhead', 'Preview');
    const bits = [];
    if (!p.error) {
      bits.push(`${p.changes.length} change${p.changes.length === 1 ? '' : 's'}`);
      if (p.unchanged) bits.push(`${p.unchanged} already set`);
      if (p.paused) bits.push(`${p.paused} paused${o.includePaused ? ' (included)' : ' (skipped)'}`);
      if (p.unreadable) bits.push(`${p.unreadable} unreadable (skipped)`);
    }
    rh.appendChild(el('small', '', bits.join(' · ')));
    pane.right.appendChild(rh);
    if (pane.error) pane.right.appendChild(el('div', 'gsg-err', pane.error));
    const list = el('div', 'gsg-list');
    if (p.error) list.appendChild(el('div', 'gsg-empty', p.error));
    else if (!o.chars && !o.weapons) list.appendChild(el('div', 'gsg-empty', 'Characters and Weapons are both switched off.'));
    else if (!p.changes.length) list.appendChild(el('div', 'gsg-empty', 'Nothing to change: every card in scope already has these goals.'));
    else {
      // Grouped by section, in section order; cards in no section last.
      const order = (p.sections || []).map(x => x.id).concat([null]);
      const byId = new Map((p.sections || []).map(x => [x.id, x]));
      const grouped = order.map(id => [id, p.changes.filter(c => (c.section || null) === id)]).filter(g => g[1].length);
      const showHeads = grouped.length > 1 || (grouped[0] && grouped[0][0] !== null);
      for (const [id, items] of grouped) {
        if (showHeads) {
          const g = el('div', 'gsg-grp');
          const sec = id ? byId.get(id) : null;
          if (sec) { const d = el('i'); d.style.background = sec.color; g.appendChild(d); }
          g.appendChild(document.createTextNode(sec ? sec.name : 'Unassigned'));
          list.appendChild(g);
        }
        for (const c of items) {
          const it = el('div', 'gsg-it');
          const por = el('span', 'gsg-por');
          if (c.img) por.style.backgroundImage = `url('${c.img}')`;
          it.appendChild(por);
          const nm = el('span', 'gsg-nm', c.name);
          nm.title = c.name;
          if (c.paused) nm.appendChild(el('span', 'pz', 'paused'));
          nm.appendChild(el('small', '', c.meta || (c.isWeapon ? 'Weapon' : 'Character')));
          it.appendChild(nm);
          const ch = el('span', 'gsg-ch');
          ch.innerHTML = `<s>${escapeHtml(fmtGoal(c.before, c.isWeapon))}</s> → <b>${escapeHtml(fmtGoal(c.after, c.isWeapon))}</b>` +
            (c.atCurrent ? '<small>already reached</small>' : '');
          it.appendChild(ch);
          list.appendChild(it);
        }
      }
    }
    pane.right.appendChild(list);
    pane.listEl = list;
    list.scrollTop = listScroll;

    const n = p.error ? 0 : p.changes.length;
    pane.ok.disabled = !n;
    const narrow = window.matchMedia && window.matchMedia('(max-width: 700px)').matches;
    pane.ok.textContent = !n ? 'Apply' : narrow ? `Apply (${n})` : `Apply to ${n}`;
  }

  function fitPane() {
    if (!pane) return;
    const reserve = pane.reserve = Math.max(pane.reserve || 0, bottomReserve());
    pane.root.style.paddingBottom = `${reserve}px`;
    pane.win.style.maxHeight = `calc(100vh - ${reserve + 16}px)`;
  }
  function onPaneKey(e) {
    if (!pane || e.key !== 'Escape') return;
    if (document.querySelector('.gsg-lvpick')) return; // the level list closes first
    e.stopImmediatePropagation();
    closePane();
  }

  function openPane() {
    if (pane) return;
    const root = el('div', 'gsg-root');
    root.setAttribute('data-gsg-pane', '1');
    const win = el('div', 'gsg-win');
    const head = el('div', 'gsg-head', '🎯 Set Goals');
    head.appendChild(el('small', '', '· pick a target, check the preview, apply'));
    const cols = el('div', 'gsg-cols');
    const left = el('div', 'gsg-left');
    const right = el('div', 'gsg-right');
    cols.appendChild(left);
    cols.appendChild(right);
    const foot = el('div', 'gsg-foot');
    const note = el('span', 's');
    note.innerHTML = '<span class="long">Undo from ☰ Toolkit or the message after applying</span>';
    const cancel = el('button', 'gsg-btn no', 'Cancel');
    cancel.type = 'button';
    cancel.title = 'Close without changing anything (Esc)';
    cancel.addEventListener('click', closePane);
    const ok = el('button', 'gsg-btn yes', 'Apply');
    ok.type = 'button';
    ok.addEventListener('click', () => {
      if (!pane || ok.disabled) return;
      const err = apply(pane.state, pane.plan);
      if (err) { pane.error = err; renderPane(); return; }
      const n = pane.plan.changes.length;
      closePane();
      toast(`Goals changed on ${n} card${n === 1 ? '' : 's'}.`, false, { label: 'Undo', fn: undo });
    });
    foot.appendChild(note);
    foot.appendChild(cancel);
    foot.appendChild(ok);
    win.appendChild(head);
    win.appendChild(cols);
    win.appendChild(foot);
    root.appendChild(win);
    root.addEventListener('mousedown', (e) => { if (e.target === root) closePane(); });
    document.body.appendChild(root);
    window.addEventListener('keydown', onPaneKey, true);
    pane = { root, win, left, right, ok, state: loadPaneState(), error: null };
    fitPane();
    window.addEventListener('resize', fitPane);
    pane.fitTimer = setInterval(fitPane, 500); // ad bars can appear or grow while open
    renderPane();
  }

  function closePane() {
    if (!pane) return;
    clearInterval(pane.fitTimer);
    window.removeEventListener('resize', fitPane);
    window.removeEventListener('keydown', onPaneKey, true);
    document.querySelectorAll('.gsg-lvback, .gsg-lvpick').forEach(e => e.remove());
    pane.root.remove();
    pane = null;
  }

  // ============================================================
  // Integration: Section Organizer puts the button on its second row and
  // Undo in its ☰ Toolkit menu when it finds this object.
  // ============================================================
  window.__gcGoals = tag({
    version: '2.0.0',
    showPane: !!S.goalsPane,
    open: openPane,
    undo,
    canUndo: () => !!savedUndo(),
    preview: (o) => {              // for debugging in the console
      const p = plan(Object.assign(loadPaneState(), o || {}));
      return p.error ? p.error : p.changes.map(c =>
        `${c.name}: ${fmtGoal(c.before, c.isWeapon)} -> ${fmtGoal(c.after, c.isWeapon)}`);
    }
  });

  console.log('[gc-goals] module ready');
  }

  // ============================================================
  // 6. Module: Roster tables
  //    (was genshincenter.roster.user.js 2.8.0; same storage keys)
  // ============================================================
  function moduleRoster(S) {
  // Contents (in order): shared card/fiber readers and scraping · styles ·
  // Roster view state, cells and actions · Panel view · Materials window ·
  // Resin Plan · Craft for this character · Roster window · buttons and
  // hotkeys. Parts share the readers and dialog helpers, so they live in one
  // module; each part's start-up is guarded separately (part()).

  // ============================================================
  // User config
  // ============================================================
  // Keyboard shortcut to open/close (set HOTKEY to null to disable).
  const HOTKEY = S.rosterHotkey ? { key: 'r', alt: true, ctrl: false, shift: false } : null;

  // Tab shown when the popup opens: 'characters' or 'weapons'
  const DEFAULT_TAB = S.rosterDefaultTab === 'weapons' ? 'weapons' : 'characters';

  // Hide paused entries by default.
  const DEFAULT_ACTIVE_ONLY = S.rosterActiveOnly !== 'all';

  // ============================================================
  // Constants
  // ============================================================
  const ELEMENTS = ['pyro', 'hydro', 'electro', 'cryo', 'anemo', 'geo', 'dendro'];
  const WEAPON_TYPES = ['sword', 'claymore', 'polearm', 'bow', 'catalyst'];
  // Rarity chips are derived from the live roster per tab (see render), not a
  // fixed list — characters are 4-5★, weapons 1-5★.
  const STATUSES = ['active', 'paused'];

  const ELEMENT_COLORS = {
    pyro: '#ef7a35', hydro: '#4cc2f1', electro: '#b08fdb', cryo: '#8fd8e8',
    anemo: '#74c2a8', geo: '#f5b64c', dendro: '#a5c83b', none: '#9aa0a6'
  };
  const RARITY_COLORS = { 5: '#e0a44a', 4: '#a97fd0', 3: '#5b93c4', 2: '#5ca87a', 1: '#8c8c8c' };

  // Site day numbering: 0 = Sunday ... 6 = Saturday (Sunday = all domains)
  const DAY_SHORT = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  const DAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const FILTER_DAYS = [1, 2, 3, 4, 5, 6]; // Mon..Sat (Sunday matches everything)

  function titleCase(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; }

  // ============================================================
  // Static character/weapon database from the page payload (fallback only)
  // ============================================================
  let STATIC_DB = null;
  function buildStaticDb() {
    if (STATIC_DB) return STATIC_DB;
    const chars = {}, weapons = {};
    try {
      const pp = SITE.pageProps();
      if (pp && pp.characters) {
        for (const id of Object.keys(pp.characters)) {
          const c = pp.characters[id];
          if (c && c.img) chars[c.img] = {
            element: c.element || '', weapon: c.weapon || '', stars: c.stars || 0,
            mats: Array.isArray(c.mats) ? c.mats : []
          };
        }
      }
      if (pp && pp.weapons) {
        for (const id of Object.keys(pp.weapons)) {
          const w = pp.weapons[id];
          if (w && w.img) weapons[w.img] = {
            type: w.type || '', stars: w.stars || 0,
            mats: Array.isArray(w.mats) ? w.mats : []
          };
        }
      }
    } catch (e) { /* fall through */ }
    STATIC_DB = { chars, weapons };
    return STATIC_DB;
  }

  // ============================================================
  // Material family index — powers the searchable material filter
  // ============================================================
  // Every material carries `family` (e.g. 13109 = the "Light" talent-book
  // family, spanning Teachings/Guide/Philosophies) and a `subcategory` that
  // is already the family label. So tiered materials (talent books, weapon
  // ascension mats, gems, common drops) collapse by `family` with no name
  // parsing. Local specialties and boss/weekly mats all share unhelpful
  // family ids, so those stay individual, keyed by their own id + name.
  //
  // Each "group" is one pickable entity. A character/weapon matches a group
  // if any id in its `mats` array belongs to that group.
  const GROUPED_CATEGORIES = new Set(['domains', 'world', 'gem']);
  let MAT_INDEX = null; // { idToGroup: Map(matId->key), groups: Map(key->{key,label,category,memberIds:Set}) }

  function pagePropsBag() {
    return SITE.pageProps();
  }

  function materialNamesTable() {
    const pp = pagePropsBag();
    return (pp && pp.__namespaces && pp.__namespaces.materials) || {};
  }

  function buildMaterialIndex() {
    if (MAT_INDEX) return MAT_INDEX;
    const idToGroup = new Map();
    const groups = new Map();
    const pp = pagePropsBag();
    const mats = (pp && pp.materials) || {};
    const names = materialNamesTable();
    for (const idStr of Object.keys(mats)) {
      const m = mats[idStr];
      if (!m || m.category === 'misc') continue; // skip Mora / EXP books
      let key, label;
      if (GROUPED_CATEGORIES.has(m.category)) {
        key = 'fam:' + m.family;
        // subcategory is the family label ("Light", "Decarabian", "Pyro Gems")
        // for grouped categories; guard against the numeric-hash form.
        label = (typeof m.subcategory === 'string' && m.subcategory)
          ? m.subcategory
          : (names[m.name] || m.img);
      } else {
        key = 'mat:' + m.id;
        label = names[m.name] || m.img;
      }
      idToGroup.set(m.id, key);
      let g = groups.get(key);
      if (!g) { g = { key, label, category: m.category, memberIds: new Set() }; groups.set(key, g); }
      g.memberIds.add(m.id);
    }
    MAT_INDEX = { idToGroup, groups };
    return MAT_INDEX;
  }

  // The set of group keys a row's mats belong to.
  function matGroupsOf(matIds) {
    const idx = buildMaterialIndex();
    const out = new Set();
    if (Array.isArray(matIds)) {
      for (const id of matIds) {
        const k = idx.idToGroup.get(id);
        if (k) out.add(k);
      }
    }
    return out;
  }

  // ============================================================
  // React fiber access — the planner's own item state
  // ============================================================
  // Each card is rendered by a component whose props look like:
  //   { type, item:{img,element,weapon,type,stars},
  //     current:{level,talents[],ascension,constellation,obtained,...},
  //     desired:{level,talents[],ascension,paused,...},
  //     paused, materials[], acquiredMaterials[], domainDays[] }
  // NOTE: level and talents are stored 0-indexed (level 79 renders as "80"),
  // so displayed = stored + 1. Constellation is NOT offset (C0 === 0).
  // Refinement is probed at runtime — see readRefinement().
  let fiberOk = null;
  let refineFieldReport = null;

  const getFiber = (el) => SITE.fiberOf(el);

  // ---- Reading the LIVE copy of a card's props ----
  // React keeps two copies of every component (current + alternate) and swaps
  // them on each update. The `__reactFiber$` link on a DOM node is set when
  // the node is created and is NOT always moved to the live copy afterwards,
  // so walking up from a card can land in the outdated tree. Confirmed on the
  // live site: after editing a card in the panel view, the card showed Lv 6
  // while the node's link still read Lv 5 / C1 (the other copy had Lv 6 / C2).
  //
  // The root is reliable: the container's HostRoot fiber has stateNode =
  // FiberRoot, and FiberRoot.current is always the live tree. So we walk DOWN
  // the live tree once and map each card's wrapper element to its props.
  function isItemProps(p) {
    return !!(p && typeof p === 'object' && p.item && p.current &&
              typeof p.current === 'object' && typeof p.current.level === 'number');
  }

  function liveRootFiber() {
    return SITE.rootFiber();
  }


  let LIVE_PROPS = { map: null, at: 0 };
  // Rebuild the wrapper -> props map. Entry points (scrapeAll etc.) call this
  // so one walk serves every card they read; findItemProps reuses it.
  function refreshLiveProps() {
    const map = new Map();
    const root = liveRootFiber();
    if (root) {
      const stack = [[root, null]];
      let steps = 0;
      while (stack.length && steps < 400000) {
        const [f, inherited] = stack.pop();
        steps++;
        const own = isItemProps(f.memoizedProps) ? f.memoizedProps : inherited;
        const node = f.stateNode;
        if (own && typeof f.type === 'string' && node && node.nodeType === 1 &&
            String(node.className).includes('ItemPanel_itemWrapper')) {
          map.set(node, own);
        }
        if (f.sibling) stack.push([f.sibling, inherited]);
        if (f.child) stack.push([f.child, own]);
      }
    }
    LIVE_PROPS = { map, at: Date.now() };
    return map;
  }

  // Previous method: walk up from the node's own link. Kept only as a fallback
  // (e.g. if the root can't be found), and it now prefers whichever of the two
  // copies belongs to the live tree.
  function findItemPropsByWalk(el) {
    const start = getFiber(el);
    if (!start) return null;
    const walk = (node) => {
      let depth = 0;
      while (node && depth < 30) {
        if (isItemProps(node.memoizedProps)) return node.memoizedProps;
        node = node.return;
        depth++;
      }
      return null;
    };
    let top = start;
    while (top.return) top = top.return;
    const live = !!(top.stateNode && top.stateNode.current === top);
    return walk(live || !start.alternate ? start : start.alternate) || walk(start);
  }

  function findItemProps(el) {
    if (!LIVE_PROPS.map || Date.now() - LIVE_PROPS.at > 1000) refreshLiveProps();
    return LIVE_PROPS.map.get(el) || findItemPropsByWalk(el);
  }

  // Refinement field name is unconfirmed for weapons; probe likely keys and
  // report once so it can be pinned down if the guess is wrong.
  const REFINE_KEYS = ['refinement', 'refine', 'refinementLevel', 'refinements', 'rank'];
  function readRefinement(props) {
    const buckets = [props.current, props.desired, props];
    for (const bucket of buckets) {
      if (!bucket || typeof bucket !== 'object') continue;
      for (const k of REFINE_KEYS) {
        if (typeof bucket[k] === 'number') {
          if (!refineFieldReport) {
            refineFieldReport = k;
            console.log(`[gc-roster] weapon refinement read from "${k}" (raw value ${bucket[k]})`);
          }
          // Genshin refinements are R1-R5. If stored 0-indexed we'd see 0..4.
          // Display raw+1 when the value looks 0-indexed, else raw.
          return bucket[k] >= 1 && bucket[k] <= 5 ? bucket[k] : bucket[k] + 1;
        }
      }
    }
    if (refineFieldReport === null) {
      refineFieldReport = false;
      console.log('[gc-roster] no refinement field found on weapon props; Refine column will show —.' +
        ' Run __gcRoster.dumpWeaponProps() and share the output to add it.');
    }
    return null;
  }

  // React 17+ attaches ONE delegated listener to the root container, not to
  // individual elements. Anything we mount outside that container never
  // routes events through it, so borrowed cards would appear dead. Mount
  // inside it and normal bubbling reaches React again.
  function reactRootContainer() {
    const byId = document.getElementById('__next');
    const candidates = [byId, ...Array.from(document.body.children)];
    for (const el of candidates) {
      if (!el) continue;
      for (const k in el) if (k.startsWith('__reactContainer$')) return el;
    }
    return byId || document.body;
  }

  // Stable identity for a card: its slot in the planner's selection array.
  // Name-based keys renumber when duplicates get hidden, which silently
  // broke repeat pause/resume from the table.
  function findWrapperBySelIndex(idx) {
    if (typeof idx !== 'number') return null;
    const list = document.querySelector('[class*="Farm_itemList"]');
    if (!list) return null;
    refreshLiveProps();
    for (const w of list.querySelectorAll('[class*="ItemPanel_itemWrapper"]')) {
      const p = findItemProps(w);
      if (p && p.index === idx) return w;
    }
    return null;
  }

  const ASC_AT_LEVEL = { 20: 1, 40: 2, 50: 3, 60: 4, 70: 5, 80: 6 };
  function isAscendedAt(level, ascension) {
    const need = ASC_AT_LEVEL[level];
    return typeof need === 'number' && typeof ascension === 'number' && ascension >= need;
  }

  function pairFromFiber(curr, des, currAsc) {
    const c = typeof curr === 'number' ? curr + 1 : null;
    const d = typeof des === 'number' ? des + 1 : null;
    return { current: c, target: d, ascended: isAscendedAt(c, currAsc) };
  }

  // Material completion across the entry's requirement list.
  // acquiredMaterials[i] = [owned, craftable]; materials[i].amount = needed.
  function matProgress(props) {
    const mats = props.materials, acq = props.acquiredMaterials;
    if (!Array.isArray(mats) || mats.length === 0) return null;
    let need = 0, have = 0, done = 0, counted = 0;
    for (let i = 0; i < mats.length; i++) {
      const amount = mats[i] && mats[i].amount;
      if (typeof amount !== 'number' || amount <= 0) continue;
      const cell = Array.isArray(acq) ? acq[i] : null;
      const got = Array.isArray(cell) ? (cell[0] || 0) + (cell[1] || 0) : 0;
      need += amount;
      have += Math.min(got, amount);
      if (got >= amount) done++;
      counted++;
    }
    if (!need || !counted) return null;
    return { pct: Math.round((have / need) * 100), done, total: counted };
  }

  // ============================================================
  // DOM fallback readers (used only when fiber access fails)
  // ============================================================
  function readPair(pairEl) {
    const out = { current: null, target: null, ascended: false };
    if (!pairEl) return out;
    const labels = pairEl.querySelectorAll('[class*="ItemPanel_summaryLabel"]');
    if (!labels.length) return out;
    const first = labels[0], last = labels[labels.length - 1];
    const fp = first.querySelector('p'), lp = last.querySelector('p');
    const cur = fp ? parseInt(fp.textContent.trim(), 10) : NaN;
    const tgt = lp ? parseInt(lp.textContent.trim(), 10) : NaN;
    out.current = isNaN(cur) ? null : cur;
    out.target = isNaN(tgt) ? null : tgt;
    out.ascended = !!first.querySelector('[class*="ItemPanel_star"]');
    return out;
  }
  function findLevelPair(wrapper) {
    const titles = wrapper.querySelectorAll('[class*="ItemPanel_summaryTitle"]');
    for (const t of titles) {
      const txt = t.textContent.trim().toLowerCase();
      if (txt.startsWith('level') || txt.startsWith('lv')) {
        const pair = t.parentElement && t.parentElement.querySelector('[class*="ItemPanel_summaryPair"]');
        if (pair) return pair;
      }
    }
    const pairs = wrapper.querySelectorAll('[class*="ItemPanel_summaryPair"]');
    for (const p of pairs) {
      const sib = p.parentElement && p.parentElement.querySelector('[class*="ItemPanel_talentLabel"]');
      if (!sib) return p;
    }
    return null;
  }
  function readTalentsDom(wrapper) {
    const result = { attack: null, skill: null, burst: null };
    const labels = wrapper.querySelectorAll('[class*="ItemPanel_talentLabel"]');
    const order = ['attack', 'skill', 'burst'];
    let idx = 0;
    for (const label of labels) {
      const text = label.textContent.trim().toLowerCase();
      const val = readPair(label.previousElementSibling);
      let key = null;
      if (text.startsWith('attack') || text.startsWith('normal')) key = 'attack';
      else if (text.startsWith('skill')) key = 'skill';
      else if (text.startsWith('burst')) key = 'burst';
      else key = order[idx] || null;
      if (key && result[key] === null) result[key] = val;
      idx++;
    }
    return result;
  }
  function readDomainDaysDom(wrapper) {
    const box = wrapper.querySelector('[class*="ItemPanel_days"]');
    if (!box) return [];
    const out = [];
    for (const p of box.querySelectorAll('p')) {
      const idx = DAY_LONG.indexOf(p.textContent.trim());
      if (idx >= 0) out.push(idx);
    }
    return out;
  }
  function readTravelerElement(wrapper) {
    const btn = wrapper.querySelector('[class*="ItemPanel_travelerToggle"] button');
    if (!btn) return '';
    const m = (btn.style.backgroundImage || '').match(/elements\/([a-z]+)\.png/i);
    return m ? m[1].toLowerCase() : '';
  }
  // Pause state must come from the DOM, not fiber props. React double-buffers
  // fibers (each has an `alternate`), so props reached from a DOM node can be
  // one commit stale — which made the table lag a toggle behind. The pause
  // button's `title` is set on commit and doesn't animate, so it's the
  // reliable read. Strings come from the site's own localization so this
  // still works if the UI language is changed.
  function generalStrings() {
    const pp = pagePropsBag();
    return (pp && pp.__namespaces && pp.__namespaces.general) || {};
  }
  function isPausedDom(wrapper) {
    if (!wrapper) return false;
    const holder = wrapper.querySelector('[class*="ItemPanel_pauseButton"]');
    if (holder) {
      const title = (holder.getAttribute('title') || '').trim();
      if (title) {
        const L = generalStrings();
        if (L.Paused && title === L.Paused) return true;
        if (L.Active && title === L.Active) return false;
        // Locale strings unavailable — fall back to English
        if (title === 'Paused') return true;
        if (title === 'Active') return false;
      }
    }
    const off = wrapper.querySelector('[class*="PowerButton_off"]');
    if (!off) return false;
    return parseFloat(window.getComputedStyle(off).opacity || '0') >= 0.5;
  }

  // ============================================================
  // Planner state: inventory + aggregated requirements
  // ============================================================
  // Confirmed on the live site:
  //   <fiber>.memoizedProps.inventory                      -> { matId: ownedCount }
  //   <fiber>...props.materials[.weekly|.gem|.boss|.local] -> { matId: {material, required} }
  // `required` is the total across planned entries. The site's own summary
  // hides rows once inventory covers them, which is exactly the visibility
  // problem the Weekly tab exists to solve.
  function scanPlannerState() {
    const out = { inventory: null, required: {} };
    // Start from the live tree. The container's own link can point at the
    // outdated copy of the root, which would make inventory counts lag behind.
    const root = liveRootFiber();
    if (!root) return out;

    const isInventory = (o) => {
      if (!o || typeof o !== 'object' || Array.isArray(o)) return false;
      const ks = Object.keys(o);
      if (ks.length < 20) return false;
      let idish = 0, numeric = 0;
      for (const k of ks.slice(0, 40)) {
        if (/^\d{5}$/.test(k)) { idish++; if (typeof o[k] === 'number') numeric++; }
      }
      return idish >= 15 && numeric >= 15;
    };
    const harvestRequirements = (o) => {
      for (const k of Object.keys(o)) {
        if (!/^\d{5}$/.test(k)) continue;
        const v = o[k];
        if (v && typeof v === 'object' && v.material && typeof v.required === 'number') {
          if (!(k in out.required)) out.required[k] = v;
        }
      }
    };

    const seen = new WeakSet();
    const queue = [root];
    let steps = 0;
    // Only the inventory is consumed; stop as soon as it's found (it sits
    // near the top of the tree, ahead of every card).
    while (queue.length && steps < 200000 && !out.inventory) {
      const node = queue.shift(); steps++;
      if (!node) continue;
      for (const bag of ['memoizedProps', 'memoizedState']) {
        const stack = [[node[bag], 0]];
        while (stack.length) {
          const [cur, depth] = stack.pop();
          if (!cur || typeof cur !== 'object' || depth > 5 || seen.has(cur)) continue;
          seen.add(cur);
          if (!out.inventory && isInventory(cur)) { out.inventory = cur; continue; }
          harvestRequirements(cur);
          if (Array.isArray(cur)) continue;
          // keep descending: category maps (.weekly/.gem/...) nest one level down
          for (const k of Object.keys(cur)) stack.push([cur[k], depth + 1]);
        }
      }
      if (node.child) queue.push(node.child);
      if (node.sibling) queue.push(node.sibling);
    }
    return out;
  }

  function fullMaterialDb() {
    const pp = pagePropsBag();
    return (pp && pp.materials) || {};
  }
  // materialNames() is an alias kept for the weekly-boss code below.
  function materialNames() { return materialNamesTable(); }
  function matLabel(mat, names) {
    if (!mat) return '?';
    return names[mat.name] || mat.img || String(mat.id || '?');
  }
  // "Lv. 70+ Wolf of the North Challenge Reward" -> "Wolf of the North"
  function bossLabel(sourceHash, names) {
    let s = names[sourceHash] || '';
    s = s.replace(/^Lv\.?\s*\d+\+\s*/i, '').replace(/\s*Challenge Reward\s*$/i, '').trim();
    return s || `Boss ${sourceHash}`;
  }

  // Sum each entry's OWN requirement across every panel to get the gross
  // total. The site's summary map exposes only what REMAINS after inventory,
  // which would double-count against the inventory figure below.
  function gatherGrossNeeds() {
    const totals = {};
    const list = document.querySelector('[class*="Farm_itemList"]');
    if (!list) return totals;
    refreshLiveProps();
    let panels = 0, withProps = 0;
    for (const w of list.querySelectorAll('[class*="ItemPanel_itemWrapper"]')) {
      panels++;
      const p = findItemProps(w);
      if (!p) continue;
      withProps++;
      if (p.paused) continue; // paused entries aren't being planned for
      if (!Array.isArray(p.materials)) continue;
      for (const m of p.materials) {
        const id = m && m.material && m.material.id;
        const amt = m && m.amount;
        if (typeof id !== 'number' || typeof amt !== 'number') continue;
        totals[id] = (totals[id] || 0) + amt;
      }
    }
    totals.__meta = { panels, withProps };
    return totals;
  }

  function gatherWeekly() {
    const scan = scanPlannerState();
    if (!scan.inventory) return { error: 'Could not find the planner inventory in page state.' };

    const gross = gatherGrossNeeds();
    const meta = gross.__meta || { panels: 0, withProps: 0 };
    delete gross.__meta;
    if (!meta.withProps) {
      return { error: 'Could not read per-entry requirements from the planner (React props unavailable).' };
    }

    const db = fullMaterialDb();
    const names = materialNames();

    // Bosses in play = any weekly material some active entry requires.
    const bossSources = new Set();
    for (const id of Object.keys(gross)) {
      const mat = db[id];
      if (+id >= 99980) continue; // placeholder for an unreleased character
      if (mat && mat.category === 'weekly' && Array.isArray(mat.source) && mat.source.length) {
        bossSources.add(String(mat.source[0]));
      }
    }
    if (!bossSources.size) return { groups: [], hiddenNote: meta };

    // Expand each group to every weekly material from that boss, so spare
    // copies of a material nobody currently needs still show as convertible.
    const groups = [];
    for (const src of bossSources) {
      const rows = [];
      for (const id of Object.keys(db)) {
        const mat = db[id];
        if (!mat || mat.category !== 'weekly' || +id >= 99980) continue;
        if (!Array.isArray(mat.source) || String(mat.source[0]) !== src) continue;
        const have = scan.inventory[id] || 0;
        const need = gross[id] || 0;
        rows.push({ id: +id, name: matLabel(mat, names), img: mat.img, have, need, net: have - need });
      }
      if (!rows.length) continue;
      rows.sort((a, b) => a.net - b.net);
      const total = rows.reduce((a, r) => { a.have += r.have; a.need += r.need; return a; }, { have: 0, need: 0 });
      total.net = total.have - total.need;
      groups.push({ src, label: bossLabel(src, names), rows, total });
    }
    groups.sort((a, b) => a.total.net - b.total.net);
    return { groups };
  }

  // ============================================================
  // Scraping
  // ============================================================
  function scrapeAll() {
    const db = buildStaticDb();
    const list = document.querySelector('[class*="Farm_itemList"]');
    if (!list) return { characters: [], weapons: [] };
    refreshLiveProps(); // one walk of the live tree serves every card below
    const wrappers = Array.from(list.querySelectorAll('[class*="ItemPanel_itemWrapper"]'));
    const seen = {};
    const characters = [], weapons = [];

    for (const w of wrappers) {
      const imgEl = w.querySelector('[class*="ItemPanel_itemImage"] [class*="containedImage"]');
      const bg = imgEl ? (imgEl.style.backgroundImage || '') : '';
      const charM = bg.match(/\/images\/char\/small\/([^.'")]+)\.png/i);
      const weapM = bg.match(/\/images\/weapons\/[^/]+\/([^.'")]+)\.png/i);
      if (!charM && !weapM) continue;

      const kind = charM ? 'char' : 'weapon';
      const imgKey = (charM || weapM)[1];
      const nameEl = w.querySelector('[class*="ItemPanel_itemName"] p');
      const name = nameEl ? nameEl.textContent.trim() : imgKey;

      const props = findItemProps(w);
      if (fiberOk === null) {
        fiberOk = !!props;
        console.log(props
          ? '[gc-roster] reading planner state via React props (full data available)'
          : '[gc-roster] React props unavailable — DOM fallback (constellation/refinement/progress will show —)');
      }

      const base = `${kind}:${name}`;
      seen[base] = (seen[base] || 0) + 1;
      const key = seen[base] === 1 ? base : `${base}#${seen[base]}`;

      if (kind === 'char') {
        let row;
        if (props) {
          const item = props.item || {};
          const curT = Array.isArray(props.current.talents) ? props.current.talents : [];
          const desT = (props.desired && Array.isArray(props.desired.talents)) ? props.desired.talents : [];
          // Constellation +3 talent boosts, as the character card shows them:
          // abilities[i].const is the constellation that adds 3 levels.
          // Display only; sorting and materials use the base level.
          const cons = typeof props.current.constellation === 'number' ? props.current.constellation : 0;
          const abil = Array.isArray(item.abilities) ? item.abilities : [];
          const tal = (i) => {
            const t = pairFromFiber(curT[i], desT[i]);
            const c = abil[i] && abil[i].const;
            if (t && typeof c === 'number' && cons >= c) t.boost = 3;
            return t;
          };
          row = {
            kind, key, name, imgKey,
            selIndex: (props && typeof props.index === 'number') ? props.index : null,
            element: item.element || '',
            weapon: item.weapon || '',
            rarity: item.stars || 0,
            constellation: typeof props.current.constellation === 'number' ? props.current.constellation : null,
            obtained: props.current.obtained !== false,
            level: pairFromFiber(props.current.level, props.desired && props.desired.level, props.current.ascension),
            talents: { attack: tal(0), skill: tal(1), burst: tal(2) },
            days: Array.isArray(props.domainDays) ? props.domainDays.slice() : [],
            mats: matProgress(props),
            // Ascension materials plus talent materials (books, weekly boss, crown)
            matGroups: matGroupsOf([...((props.item || {}).mats || []), ...((props.item || {}).talent || [])]),
            paused: isPausedDom(w), // DOM, not props: fiber props can be a commit stale
            wrapper: w
          };
        } else {
          const meta = db.chars[imgKey] || {};
          row = {
            kind, key, name, imgKey,
            selIndex: (props && typeof props.index === 'number') ? props.index : null,
            element: meta.element || '',
            weapon: meta.weapon || '',
            rarity: meta.stars || 0,
            constellation: null,
            obtained: true,
            level: readPair(findLevelPair(w)),
            talents: readTalentsDom(w),
            days: readDomainDaysDom(w),
            mats: null,
            matGroups: matGroupsOf((db.chars[imgKey] || {}).mats),
            paused: isPausedDom(w),
            wrapper: w
          };
        }
        if (!row.element || row.element === 'none') {
          const t = readTravelerElement(w);
          if (t) row.element = t;
        }
        characters.push(row);
      } else {
        let row;
        if (props) {
          const item = props.item || {};
          row = {
            kind, key, name, imgKey,
            selIndex: (props && typeof props.index === 'number') ? props.index : null,
            wtype: item.type || item.weapon || '',
            rarity: item.stars || 0,
            refine: readRefinement(props),
            level: pairFromFiber(props.current.level, props.desired && props.desired.level, props.current.ascension),
            days: Array.isArray(props.domainDays) ? props.domainDays.slice() : [],
            mats: matProgress(props),
            matGroups: matGroupsOf((props.item || {}).mats),
            paused: isPausedDom(w), // DOM, not props: fiber props can be a commit stale
            wrapper: w
          };
        } else {
          const meta = db.weapons[imgKey] || {};
          row = {
            kind, key, name, imgKey,
            selIndex: (props && typeof props.index === 'number') ? props.index : null,
            wtype: meta.type || '',
            rarity: meta.stars || 0,
            refine: null,
            level: readPair(findLevelPair(w)),
            days: readDomainDaysDom(w),
            mats: null,
            matGroups: matGroupsOf((db.weapons[imgKey] || {}).mats),
            paused: isPausedDom(w),
            wrapper: w
          };
        }
        weapons.push(row);
      }
      // For the redesigned rows: picture, the card's resin estimate, and the
      // domain days (from the card's own materials when the planner gives none).
      const row = kind === 'char' ? characters[characters.length - 1] : weapons[weapons.length - 1];
      const um = bg.match(/url\(["']?([^"')]+)["']?\)/);
      row.img = um ? um[1] : '';
      const resEl = w.querySelector('[class*="ItemPanel_resinLeft"]');
      row.resin = resEl ? resEl.textContent.trim() : '';
      if ((!row.days || !row.days.length) && props && Array.isArray(props.materials)) {
        const fdb = fullMaterialDb();
        const want = kind === 'char' ? 8 : 5;
        for (const m of props.materials) {
          const mat = m && m.material;
          if (!mat || mat.filter !== want) continue;
          const d = (fdb[mat.id] || mat).days;
          if (Array.isArray(d) && d.length) { row.days = d.filter(x => x !== 0); break; }
        }
      }
    }
    return { characters, weapons };
  }

  // ---- Inactive Panel Options radio ----
  function findInactivePanelRadio() {
    for (const r of document.querySelectorAll('[class*="Radio_radio"]')) {
      const label = r.querySelector('[class*="Radio_radioLabel"]');
      if (label && label.textContent.trim() === 'Inactive Panel Options') return r;
    }
    return null;
  }
  function getInactivePanelMode() {
    const radio = findInactivePanelRadio();
    if (!radio) return null;
    const options = radio.querySelectorAll('[class*="Radio_option"]');
    for (const opt of options) {
      const sel = opt.querySelector('[class*="Radio_selected"]');
      if (sel && window.getComputedStyle(sel).visibility !== 'hidden') return opt.textContent.trim();
    }
    for (const opt of options) {
      if ((opt.style.color || '').replace(/\s+/g, '') === 'rgb(0,0,0)') return opt.textContent.trim();
    }
    return null;
  }
  function setInactivePanelMode(mode) {
    const radio = findInactivePanelRadio();
    if (!radio) return false;
    for (const opt of radio.querySelectorAll('[class*="Radio_option"]')) {
      if (opt.textContent.trim() === mode) { opt.click(); return true; }
    }
    return false;
  }

  // ============================================================
  // Styles
  // ============================================================
  const css = `
    .gcr-overlay {
      position: fixed; inset: 0;
      box-sizing: border-box;
      /* The site mounts its dialogs in #editor (a direct child of body) at
         z-index 10000. Stay below that so Edit/Ascend always land on top,
         while still clearing normal page chrome. */
      z-index: 9000;
      background: rgba(0,0,0,0.55);
      display: flex; align-items: center; justify-content: center;
      font-family: 'Montserrat', sans-serif;
    }
    .gcr-modal {
      background: rgba(20, 29, 52, 0.98);
      border: 1px solid rgba(255,255,255,0.18);
      border-radius: 10px;
      box-shadow: 0 10px 34px rgba(0,0,0,0.6);
      color: #ece5d8;
      width: min(1080px, 96vw);
      max-height: var(--gcr-maxh, 88vh);
      display: flex; flex-direction: column; overflow: hidden;
    }
    .gcr-head {
      display: flex; align-items: center; gap: 4px;
      padding: 8px 12px 0;
      flex-shrink: 0;
    }
    .gcr-tab {
      background: transparent; border: 1px solid transparent;
      border-bottom: none; color: rgba(236,229,216,0.6);
      font: inherit; font-size: 13px; font-weight: 700;
      padding: 6px 14px; cursor: pointer;
      border-radius: 6px 6px 0 0; letter-spacing: 0.4px;
    }
    .gcr-tab:hover { color: #ece5d8; background: rgba(255,255,255,0.06); }
    .gcr-tab.on {
      background: rgba(255,255,255,0.1);
      border-color: rgba(255,255,255,0.18);
      color: #ffd7a0;
    }
    .gcr-tab .gcr-tabn { opacity: 0.65; font-weight: 400; margin-left: 4px; }
    .gcr-x {
      margin-left: auto; background: rgba(255,255,255,0.08);
      border: 1px solid rgba(255,255,255,0.18); color: #ece5d8;
      border-radius: 4px; cursor: pointer; font: inherit; font-size: 12px; font-weight: 600; padding: 4px 10px;
    }
    .gcr-x:hover { background: rgba(255,255,255,0.18); }
    .gcr-filters {
      padding: 8px 12px;
      border-top: 1px solid rgba(255,255,255,0.18);
      border-bottom: 1px solid rgba(255,255,255,0.12);
      flex-shrink: 0;
      /* overflow visible so the material dropdown isn't clipped; the filter
         rows are few, and the table's own scroll area absorbs the height. */
      overflow: visible;
    }
    .gcr-frow { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; margin: 3px 0; }
    .gcr-flabel {
      font-size: 11px; opacity: 0.55; width: 70px; flex-shrink: 0;
      letter-spacing: 0.6px; font-weight: 700;
    }
    .gcr-chip {
      font-size: 12px; padding: 3px 10px; border-radius: 10px;
      border: 1px solid rgba(255,255,255,0.2);
      background: transparent; color: rgba(236,229,216,0.6);
      cursor: pointer; font-family: inherit; font-weight: 600;
    }
    .gcr-chip:hover { background: rgba(255,255,255,0.1); color: #ece5d8; }
    .gcr-chip.on { background: var(--chip, rgba(255,255,255,0.25)); border-color: transparent; color: #141d34; }
    .gcr-chip.today { box-shadow: 0 0 0 1px rgba(255,215,160,0.8); }
    .gcr-matrow { align-items: flex-start; position: relative; }
    .gcr-matchip { background: rgba(255,215,160,0.85); }
    .gcr-matmode {
      background: rgba(120,170,255,0.85); border-color: transparent; color: #101828;
      font-size: 11px; letter-spacing: 0.4px;
    }
    .gcr-matsearch-wrap { position: relative; display: inline-block; }
    .gcr-matsearch {
      background: rgba(0,0,0,0.3);
      border: 1px solid rgba(255,255,255,0.25);
      color: #ece5d8; border-radius: 10px;
      font-family: inherit; font-size: 12px; padding: 3px 9px; width: 160px;
    }
    .gcr-matsearch::placeholder { color: rgba(236,229,216,0.4); }
    .gcr-matsearch:focus { outline: none; border-color: rgba(255,215,160,0.7); }
    .gcr-matresults {
      position: absolute; top: 100%; left: 0; margin-top: 3px;
      z-index: 5; min-width: 210px; max-height: 240px; overflow-y: auto;
      background: rgba(16,24,44,0.99);
      border: 1px solid rgba(255,255,255,0.22); border-radius: 6px;
      box-shadow: 0 6px 18px rgba(0,0,0,0.5); padding: 3px;
    }
    .gcr-matopt {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      width: 100%; box-sizing: border-box; text-align: left;
      background: none; border: none; color: #ece5d8;
      font-family: inherit; font-size: 13px; padding: 6px 9px;
      border-radius: 4px; cursor: pointer;
    }
    .gcr-matopt:hover { background: rgba(255,255,255,0.12); }
    .gcr-matcount { font-size: 11px; opacity: 0.55; flex-shrink: 0; }
    .gcr-matnone { padding: 6px 8px; font-size: 12px; opacity: 0.5; }
    .gcr-clear {
      font-size: 11px; margin-left: auto; background: none; border: none;
      color: rgba(236,229,216,0.5); cursor: pointer; font-family: inherit; text-decoration: underline;
    }
    .gcr-clear:hover { color: #ece5d8; }
    .gcr-scroll { overflow: auto; flex: 1; }
    .gcr-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    .gcr-table th {
      position: sticky; top: 0; background: rgba(28, 40, 68, 0.99);
      text-align: left; font-weight: 700; font-size: 11.5px; letter-spacing: 0.4px;
      padding: 7px 7px; border-bottom: 1px solid rgba(255,255,255,0.15);
      cursor: pointer; user-select: none; white-space: nowrap;
    }
    .gcr-table th:hover { background: rgba(40, 56, 92, 0.99); }
    .gcr-table th.num, .gcr-table td.num { text-align: right; }
    .gcr-table th.sorted { color: #ffd7a0; }
    .gcr-arrow { font-size: 10px; opacity: 0.9; }
    .gcr-table td { padding: 6px 7px; border-bottom: 1px solid rgba(255,255,255,0.06); white-space: nowrap; }
    .gcr-row { cursor: pointer; }
    .gcr-row:hover td { background: rgba(255,255,255,0.07); }
    .gcr-row.paused td { opacity: 0.45; }
    .gcr-dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; margin-right: 6px; vertical-align: middle; }
    .gcr-star { color: #ffd7a0; font-size: 11px; }
    .gcr-arrowto { opacity: 0.45; margin: 0 2px; }
    .gcr-rar { font-weight: 700; font-size: 12px; }
    .gcr-cons, .gcr-ref {
      display: inline-block; min-width: 22px; padding: 1px 5px; border-radius: 3px;
      background: rgba(255,255,255,0.09); font-size: 11.5px; font-weight: 700; letter-spacing: 0.3px;
    }
    .gcr-cons.max, .gcr-ref.max { background: rgba(255,215,160,0.22); color: #ffd7a0; }
    .gcr-days { font-size: 11.5px; opacity: 0.8; letter-spacing: 0.3px; }
    .gcr-days .on { color: #ffd7a0; font-weight: 700; opacity: 1; }
    .gcr-bar {
      display: inline-block; width: 42px; height: 5px; border-radius: 3px;
      background: rgba(255,255,255,0.14); overflow: hidden; vertical-align: middle; margin-right: 5px;
    }
    .gcr-bar > i { display: block; height: 100%; background: #7ddc7d; }
    .gcr-bar.part > i { background: #e0c060; }
    .gcr-acts { white-space: nowrap; }
    .gcr-acts .gcr-pw + .gcr-pw { margin-left: 3px; }
    .gcr-pw {
      background: rgba(255,255,255,0.1); border: 1px solid rgba(255,255,255,0.2);
      color: #ece5d8; border-radius: 4px; cursor: pointer; font: inherit;
      font-size: 12px; padding: 1px 8px; line-height: 18px; min-width: 26px;
    }
    .gcr-pw:hover { background: rgba(255,255,255,0.22); }
    .gcr-foot {
      padding: 8px 12px; border-top: 1px solid rgba(255,255,255,0.12);
      display: flex; align-items: center; gap: 10px; flex-shrink: 0; font-size: 12px; opacity: 0.85;
    }
    .gcr-btn {
      background: rgba(255,255,255,0.1); border: 1px solid rgba(255,255,255,0.2);
      color: #ece5d8; border-radius: 4px; cursor: pointer; font: inherit;
      font-size: 12px; font-weight: 600; padding: 5px 12px;
    }
    .gcr-btn:hover { background: rgba(255,255,255,0.22); }
    .gcr-empty { padding: 24px 14px; text-align: center; opacity: 0.6; font-size: 13px; }
    /* --- Weekly bosses: one card per boss, sidebar-style material tiles --- */
    .gcr-wgrid {
      display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
      gap: 12px; padding: 12px 14px;
    }
    .gcr-wboss {
      background: rgba(30,34,49,0.92); border: 1px solid rgba(255,255,255,0.07);
      border-radius: 6px; box-shadow: 0 0 4px rgba(0,0,0,0.8); overflow: hidden;
    }
    .gcr-whead {
      display: flex; align-items: center; gap: 8px; padding: 7px 10px;
      background: linear-gradient(160deg, rgba(40,44,62,0.95) 0%, rgba(120,90,60,0.55) 100%);
      font: 800 15px Montserrat, sans-serif; color: #ece5d8; text-shadow: 0 1px 3px rgba(0,0,0,0.6);
    }
    .gcr-whead .gcr-wname { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .gcr-wpill { flex-shrink: 0; font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 10px; text-shadow: none; }
    .gcr-wpill.short { background: rgba(252,68,69,0.22); color: #ff8a8a; }
    .gcr-wpill.ok { background: rgba(80,200,120,0.18); color: #8de3a6; }
    .gcr-wtiles { display: flex; justify-content: center; gap: 10px; padding: 12px 10px 10px; }
    .gcr-wtile {
      position: relative; min-width: 52px; border-radius: 5px; background: rgba(0,0,0,0.7);
      box-shadow: 0 0 4px rgba(0,0,0,0.8); overflow: hidden; cursor: pointer; transition: transform 0.1s;
    }
    .gcr-wtile:hover { transform: translateY(-2px); }
    .gcr-wtile.nodialog { cursor: default; }
    .gcr-wtile.nodialog:hover { transform: none; }
    .gcr-wtile p {
      margin: 0; padding: 0 4px; height: 19px; line-height: 19px; text-align: center;
      font: 600 14px Montserrat, sans-serif; color: #ccc; white-space: nowrap;
    }
    .gcr-wtile .gcr-wimg {
      height: 54px; display: flex; justify-content: center;
      background: linear-gradient(160deg, rgba(105,84,83,0.565) 0%, rgba(161,112,78,0.565) 39%, rgba(228,171,82,0.565) 100%);
    }
    .gcr-wtile .gcr-wimg > div:not(.gcr-wcraft) { width: 52px; height: 52px; background: center / contain no-repeat; }
    .gcr-wtile.idle { opacity: 0.45; }
    .gcr-wtile p.met { color: #8de3a6; }
    .gcr-wtile .gcr-wimg { position: relative; }
    .gcr-wcol { display: flex; flex-direction: column; align-items: center; gap: 3px; }
    .gcr-wneed { height: 15px; line-height: 15px; font: 700 12px Montserrat, sans-serif; color: #ff7b7b; }
    .gcr-wgrid.four { grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); }
    .gcr-wgrid.four .gcr-wtiles { flex-wrap: nowrap; gap: 8px; }
    /* The site's crafted-quantity badge (alchemy icon + count) */
    .gcr-wcraft {
      position: absolute; left: 0; bottom: 0; display: flex; align-items: center;
      background: rgba(0,0,0,0.6); padding: 1px 3px 2px 1px;
      border-top-right-radius: 5px; pointer-events: none;
      font: 600 11px Montserrat, sans-serif; color: #ccc;
    }
    .gcr-wcraft i {
      width: 13px; height: 13px; margin-right: 2px;
      background: url("/images/general/alchemy.png") center / contain no-repeat;
    }
    .gcr-wtiles { flex-wrap: wrap; }
    .gcr-wsub {
      display: flex; gap: 4px; white-space: nowrap; text-shadow: none; margin-top: 1px; min-width: 0;
      font: 600 11px Montserrat, sans-serif; color: rgba(236,229,216,0.6);
    }
    .gcr-wsub .w { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
    .gcr-wsub .d { flex: none; }
    .gcr-wsection {
      grid-column: 1 / -1; margin: 4px 2px -4px;
      font: 800 12px Montserrat, sans-serif; letter-spacing: 1px; text-transform: uppercase;
      color: rgba(236,229,216,0.55);
    }
    .gcr-wok { color: #8de3a6; font-weight: 700; }
    .gcr-alch {
      display: inline-block; width: 13px; height: 13px; vertical-align: -2px;
      background: url("/images/general/alchemy.png") center / contain no-repeat;
    }
    .gcr-wtotal { flex-wrap: wrap; }
    .gcr-mtabs { display: flex; flex-wrap: wrap; gap: 6px; flex: 1; min-width: 0; }
    /* --- Craft for this character --- */
    .gc-craft-btn { left: 80px; }
    .gcc-root { position: fixed; inset: 0; z-index: 10000; display: flex; align-items: center; justify-content: center;
      background: rgba(10,10,20,0.9); font-family: Montserrat, Helvetica, Arial, sans-serif; color: #ccc; }
    .gcc-root * { box-sizing: border-box; }
    .gcc-win { width: min(480px, 94vw); max-height: calc(100% - 24px); background: #1e2231; border-radius: 6px;
      box-shadow: 0 0 12px rgba(0,0,0,0.8); display: grid; grid-template-rows: auto minmax(0, 1fr) auto; overflow: hidden; }
    .gcc-head { padding: 10px 14px; text-align: center;
      background: linear-gradient(160deg, rgba(105,84,83,0.565) 0%, rgba(161,112,78,0.565) 39%, rgba(228,171,82,0.565) 100%); }
    .gcc-head h2 { margin: 0; font-size: 21px; font-weight: 800; color: #ece5d8; text-shadow: 0 1px 3px rgba(0,0,0,0.6);
      display: inline-flex; align-items: center; gap: 8px; }
    .gcc-alch { width: 24px; height: 24px; background: url("/images/general/alchemy.png") center / contain no-repeat; }
    .gcc-body { overflow: auto; padding: 10px 14px; }
    .gcc-blurb, .gcc-hint { font-size: 12px; color: rgba(236,229,216,0.6); text-align: center; margin: 0 0 6px; }
    .gcc-sec { padding: 8px 0; border-top: 1px solid rgba(255,255,255,0.07); }
    .gcc-sec h4 { margin: 0 0 6px; text-align: center; font-size: 16px; font-weight: 700; color: #ffd780; }
    .gcc-row { display: flex; align-items: center; gap: 10px; padding: 4px 6px; margin: 3px 0; border-radius: 5px; background: rgba(0,0,0,0.22); }
    .gcc-row i, .gcc-bcell i { width: 38px; height: 38px; flex-shrink: 0; border-radius: 5px; background-size: 32px, cover;
      background-position: center; background-repeat: no-repeat; }
    .gcc-row b { display: block; font-size: 14px; color: #ece5d8; }
    .gcc-row small { font-size: 12px; color: rgba(236,229,216,0.6); font-weight: 600; }
    .gcc-bonus { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; }
    .gcc-asec { padding: 6px 0 10px; }
    .gcc-mlist { display: flex; flex-wrap: wrap; justify-content: center; }
    .gcc-pair input { width: 56px; text-align: center; }
    .gcc-bcell { display: flex; flex-direction: column; align-items: center; gap: 3px; }
    .gcc-bcell input { width: 48px; text-align: center; border: none; border-radius: 4px; background: #ece5d8; color: #1e1e28;
      font: 700 13px Montserrat, sans-serif; padding: 2px 0; }
    .gcc-list { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: 3px 10px; font-size: 13px; font-weight: 600; }
    .gcc-list .n { color: #ece5d8; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .gcc-list .o { color: rgba(236,229,216,0.55); text-align: right; }
    .gcc-list .w.up { color: #8de3a6; } .gcc-list .w.down { color: #ffb27b; } .gcc-list .w.bad { color: #ff7b7b; }
    .gcc-empty { text-align: center; font-size: 13px; color: rgba(236,229,216,0.65); padding: 10px; }
    .gcc-err { text-align: center; font-size: 13px; font-weight: 600; color: #ff8a8a; margin-top: 6px; }
    .gcc-foot { display: flex; justify-content: center; gap: 70px; padding: 10px; border-top: 1px solid rgba(255,255,255,0.07); }
    .gcc-foot button[disabled] { opacity: 0.35; cursor: default; }
    /* --- Resin Plan --- */
    .rp-counter { margin: 12px 14px 0; padding: 10px 12px; border-radius: 6px; background: rgba(30,34,49,0.92);
      border: 1px solid rgba(255,255,255,0.07); box-shadow: 0 0 4px rgba(0,0,0,0.8);
      display: flex; flex-wrap: wrap; gap: 10px 16px; align-items: center; justify-content: center;
      font: 600 13px Montserrat, sans-serif; color: #ece5d8; }
    .rp-res { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; justify-content: center; }
    .rp-icon { width: 26px; height: 26px; background: url("/images/general/resin.png") center / contain no-repeat; }
    .rp-res input { width: 56px; text-align: center; font: 700 15px Montserrat, sans-serif; border-radius: 4px; border: none;
      background: #ece5d8; color: #1e1e28; padding: 3px 2px; }
    .rp-res small { color: rgba(236,229,216,0.55); font-size: 11px; }
    .rp-max { color: rgba(236,229,216,0.55); }
    .rp-extra { display: inline-flex; align-items: center; gap: 6px; }
    .rp-conv { font: 700 11px Montserrat, sans-serif; padding: 3px 8px; border-radius: 11px; border: none; cursor: pointer;
      background: rgba(219,207,184,0.85); color: #1e1e28; white-space: nowrap; }
    .rp-conv:hover:not(:disabled) { background: #ece5d8; }
    .rp-conv:disabled { opacity: 0.35; cursor: default; }
    .rp-seg { display: inline-flex; border-radius: 12px; overflow: hidden; border: 1px solid rgba(56,166,194,0.5); }
    .rp-seg b { padding: 3px 9px; font-size: 12px; font-weight: 600; color: #ccc; cursor: pointer; }
    .rp-seg b.on { background: #38a6c2; color: #000; }
    .rp-seg b.off { opacity: 0.35; cursor: not-allowed; }
    .rp-events { margin: 8px 14px 0; display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; justify-content: center;
      font: 600 13px Montserrat, sans-serif; color: #ece5d8; }
    .rp-events small { color: rgba(236,229,216,0.6); font-size: 11px; }
    .rp-chips { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; }
    .rp-chips button { font: 600 12px Montserrat, sans-serif; padding: 4px 11px; border-radius: 14px; cursor: pointer;
      border: 1px solid rgba(56,166,194,0.5); background: rgba(30,34,49,0.92); color: #ccc; }
    .rp-chips button.on { background: #38a6c2; color: #000; border-color: #38a6c2; }
    .rp-x2 { display: inline-block; margin-left: 6px; padding: 0 6px; border-radius: 8px; font: 700 10px Montserrat, sans-serif;
      background: #ffd780; color: #1e1e28; text-shadow: none; vertical-align: middle; }
    .rp-row .r .rp-x2 { margin: 0 6px 0 0; }
    .rp-row.dbl { box-shadow: inset 3px 0 0 #ffd780; }
    .rp-notice { margin: 8px 14px 0; text-align: center; font: 600 13px Montserrat, sans-serif; color: #ff8a8a; }
    .rp-days { display: grid; grid-template-columns: repeat(auto-fill, minmax(290px, 1fr)); gap: 12px; padding: 12px 14px; }
    .rp-day .rp-date { font-size: 11px; color: rgba(236,229,216,0.6); font-weight: 600; margin-left: 6px; text-shadow: none; }
    .rp-day.today { outline: 2px solid rgba(255,215,128,0.55); }
    .rp-rows { padding: 6px 8px; display: flex; flex-direction: column; gap: 6px; }
    .rp-row { display: grid; grid-template-columns: 40px minmax(0, 1fr) auto; gap: 8px; align-items: center;
      padding: 4px; border-radius: 5px; background: rgba(0,0,0,0.25); }
    .rp-row > i { width: 40px; height: 40px; border-radius: 5px; background-size: 34px, cover;
      background-position: center; background-repeat: no-repeat; }
    .rp-row > i.rp-art { display: flex; align-items: center; justify-content: center; font-style: normal; font-size: 22px;
      color: #ffd780; background: rgba(0,0,0,0.35); }
    .rp-row .t { font: 700 13px Montserrat, sans-serif; color: #ece5d8; }
    .rp-row .s { font: 600 11px Montserrat, sans-serif; color: rgba(236,229,216,0.55); }
    .rp-row .r { text-align: right; font: 700 12px Montserrat, sans-serif; color: #ece5d8; }
    .rp-row .r small { display: block; color: rgba(236,229,216,0.55); font-weight: 600; }
    .rp-done { margin-left: 6px; color: #8de3a6; }
    .rp-ticks { display: flex; gap: 4px; justify-content: flex-end; margin-top: 3px; }
    .rp-ticks button { font: 700 11px Montserrat, sans-serif; padding: 2px 6px; border-radius: 10px; border: none; cursor: pointer;
      background: rgba(219,207,184,0.6); color: #1e1e28; }
    .rp-ticks button:hover { background: #ece5d8; }
    .rp-empty { text-align: center; font: 600 12px Montserrat, sans-serif; color: rgba(236,229,216,0.5); padding: 8px; }
    .gcr-mhead .gcr-close { margin-left: 8px; align-self: flex-start; }
    @media (max-width: 640px) {
      .gcr-mtabs { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; padding-bottom: 2px; }
      .gcr-mtabs::-webkit-scrollbar { display: none; }
      .gcr-mtabs .gcr-tab { flex-shrink: 0; }
    }
    .gcr-wtotal {
      display: flex; justify-content: center; gap: 14px; padding: 5px 10px 7px;
      border-top: 1px solid rgba(255,255,255,0.07); background: rgba(0,0,0,0.18);
      font: 600 12px Montserrat, sans-serif; color: rgba(236,229,216,0.7);
    }
    .gcr-wtotal b { color: #ece5d8; font-weight: 700; }
    .gcr-wtotal b.gcr-neg { color: #ff7b7b; }
    .gcr-wtotal b.gcr-pos { color: #8de3a6; }
    .gcr-pos { color: #7ddc7d; }
    .gcr-matlink {
      cursor: pointer;
      text-decoration: underline dotted;
      text-underline-offset: 3px;
      text-decoration-color: rgba(255,255,255,0.35);
    }
    .gcr-matlink:hover { color: #ffd7a0; text-decoration-color: #ffd7a0; }
    .gcr-matplain { opacity: 0.75; }
    .gcr-neg { color: #ef8a8a; }
    .gcr-zero { opacity: 0.5; }
    .gcr-net-big { font-size: 14px; }
    @keyframes gcrFlash {
      0%, 100% { box-shadow: 0 0 0 0 rgba(255,215,160,0); }
      25%, 75% { box-shadow: 0 0 0 4px rgba(255,215,160,0.85); }
    }
    .gcr-flash { animation: gcrFlash 1.4s ease; border-radius: 8px; }
    /* --- Panel view (borrows the real cards into a modal) --- */
    .gcr-pv-modal { width: min(1600px, 98vw); max-height: var(--gcr-maxh, 92vh); }
    .gcr-pv-host {
      flex: 1;
      overflow-y: auto;
      overflow-x: hidden;
      padding: 10px 12px 16px;
      display: grid;
      gap: 10px;
      align-content: start;
    }
    /* min-width:0 stops grid children from forcing the track wider than 1fr,
       which is what produced the horizontal scrollbar. */
    .gcr-pv-host > * { min-width: 0; max-width: 100%; }
    /* Beats the sections script's inline display toggling */
    .gcr-borrowed-slot { display: none !important; }
    /* Membership-changing controls are disabled while cards are borrowed:
       React would try to add/remove them from a container they've left. */
    .gcr-pv-host [class*="ItemPanel_pauseButton"],
    .gcr-pv-host [class*="ItemPanel_trashButton"] { display: none !important; }
    .gcr-pv-host [data-gc-sec-btn] { pointer-events: none; }
    .gcr-pv-note { font-size: 12px; opacity: 0.6; }
    .gcr-sel {
      background: rgba(255,255,255,0.1);
      border: 1px solid rgba(255,255,255,0.2);
      color: #ece5d8; border-radius: 4px;
      font: inherit; font-size: 12px; padding: 2px 4px; margin-left: 4px;
    }
    .gcr-sel option { background: #141d34; color: #ece5d8; }

    /* ============================================================
       Native theme: mirrors the site's own dialogs (Window/Edit/Select
       styles). Applied by adding .gcr-native to an overlay; Classic is
       the rules above, untouched.
       ============================================================ */
    .gcr-native.gcr-overlay { background: rgba(10,10,20,0.96); }
    .gcr-native .gcr-modal {
      background: #1e2231; border: none; border-radius: 5px; box-shadow: none; color: #ccc;
    }
    .gcr-native .gcr-head {
      padding: 8px 10px; gap: 6px;
      background: linear-gradient(160deg, rgba(105,84,83,0.565) 0%, rgba(161,112,78,0.565) 39%, rgba(228,171,82,0.565) 100%);
      border-radius: 5px 5px 0 0;
    }
    .gcr-native .gcr-tab {
      border: none; border-radius: 40px; padding: 5px 14px; font-size: 13px; font-weight: 700;
      background: rgba(219,207,184,0.35); color: #1e1e28; box-shadow: 0 0 4px rgba(0,0,0,0.5);
    }
    .gcr-native .gcr-tab:hover { background: rgba(219,207,184,0.6); color: #1e1e28; }
    .gcr-native .gcr-tab.on { background: #ece5d8; color: #000; box-shadow: 0 0 7px rgba(236,230,217,0.7); }
    .gcr-native .gcr-tab .gcr-tabn { opacity: 0.6; }
    .gcr-native .gcr-title { font-size: 18px; font-weight: 800; color: #ccc; }
    .gcr-native .gcr-pv-note { color: #ccc; opacity: 0.75; }
    .gcr-native .gcr-x {
      background: rgba(219,207,184,0.6); color: #1e1e28; border: none; border-radius: 40px;
      font-size: 12px; font-weight: 700; padding: 5px 12px; box-shadow: 0 0 4px rgba(0,0,0,0.5);
    }
    .gcr-native .gcr-x:hover { background: #ece5d8; }
    /* Close: the site's round red cross button */
    .gcr-native .gcr-x.gcr-close {
      width: 34px; height: 34px; padding: 0; flex-shrink: 0; font-size: 0; color: transparent;
      border-radius: 50%; border: 3px solid #fff;
      background: rgb(252,68,69) url("/images/general/cross.png") center / 22px no-repeat;
      box-shadow: 0 0 0 2px rgba(219,207,184,0.6);
    }
    .gcr-native .gcr-x.gcr-close:hover { filter: brightness(1.3); box-shadow: 0 0 7px #aaa; }
    .gcr-native .gcr-filters { border-top: none; border-bottom: 1px solid rgba(255,255,255,0.2); padding: 8px 12px; }
    .gcr-native .gcr-flabel { color: #ffd780; opacity: 1; font-size: 11px; font-weight: 600; letter-spacing: 0.3px; width: 70px; }
    .gcr-native .gcr-chip {
      border: none; border-radius: 40px; padding: 4px 11px; font-size: 12px; font-weight: 700;
      background: rgba(219,207,184,0.22); color: #ccc;
    }
    .gcr-native .gcr-chip:hover { background: rgba(219,207,184,0.4); color: #fff; }
    .gcr-native .gcr-chip.on { background: var(--chip, #ece5d8); color: #000; box-shadow: 0 0 6px rgba(236,230,217,0.45); }
    .gcr-native .gcr-chip.today { box-shadow: inset 0 0 0 2px #ffd780; }
    .gcr-native .gcr-matchip { background: #ece5d8; }
    .gcr-native .gcr-matmode { background: #4c98ff; color: #000; }
    .gcr-native .gcr-matsearch {
      background: #ece5d8; color: #1e1e28; border: none; border-radius: 3px;
      font-size: 12px; font-weight: 600; padding: 4px 9px;
    }
    .gcr-native .gcr-matsearch::placeholder { color: rgba(30,30,40,0.5); }
    .gcr-native .gcr-matsearch:focus { box-shadow: 0 0 7px #aaa; }
    .gcr-native .gcr-matresults { background: #282d41; border: none; border-radius: 5px; box-shadow: 0 0 4px rgba(0,0,0,0.8); padding: 0; }
    .gcr-native .gcr-matopt { border-radius: 0; font-size: 13px; font-weight: 600; padding: 8px 12px; color: #ccc; }
    .gcr-native .gcr-matopt:not(:last-child) { border-bottom: 1px solid rgba(255,255,255,0.2); }
    .gcr-native .gcr-matopt:hover { background: #4c98ff; color: #000; }
    .gcr-native .gcr-clear { color: #ffd780; }
    .gcr-native .gcr-table { font-size: 12.5px; }
    .gcr-native .gcr-table th {
      background: #282d41; color: #ffd780; border-bottom: 1px solid rgba(255,255,255,0.2); opacity: 1;
    }
    .gcr-native .gcr-table th:hover { background: #323850; }
    .gcr-native .gcr-table th.sorted { color: #fff; }
    .gcr-native .gcr-table td { border-bottom: 1px solid rgba(255,255,255,0.08); }
    .gcr-native .gcr-row:hover td { background: rgba(76,152,255,0.16); }
    .gcr-native .gcr-cons, .gcr-native .gcr-ref { background: rgba(219,207,184,0.18); border-radius: 40px; padding: 1px 7px; }
    .gcr-native .gcr-cons.max, .gcr-native .gcr-ref.max { background: #ece5d8; color: #000; }
    .gcr-native .gcr-pw, .gcr-native .gcr-btn, .gcr-native .gcr-sel {
      background: rgba(219,207,184,0.6); color: #1e1e28; border: none; border-radius: 40px; font-weight: 700;
      box-shadow: 0 0 4px rgba(0,0,0,0.5);
    }
    .gcr-native .gcr-pw { padding: 2px 8px; min-width: 28px; font-size: 13px; line-height: 18px; color: #000; }
    .gcr-native .gcr-btn { padding: 5px 14px; font-size: 12px; }
    .gcr-native .gcr-pw:hover, .gcr-native .gcr-btn:hover { background: #ece5d8; }
    .gcr-native .gcr-btn[disabled] { opacity: 0.4; cursor: default; }
    .gcr-native .gcr-sel { padding: 2px 8px; }
    .gcr-native .gcr-sel option { background: #282d41; color: #ccc; }
    .gcr-native .gcr-foot { border-top: 1px solid rgba(255,255,255,0.2); opacity: 1; color: #ccc; }
    /* ============================================================
       Roster window, redesigned (Toolkit 1.7)
       ============================================================ */
    .gcr-native .gcr-roster2 { position: relative; }
    .gcr-native .gcr-roster2.gcr-fopen { min-height: min(600px, var(--gcr-maxh, 88vh)); }
    .gcr-native .gcr-tool { flex-wrap: wrap; align-items: center; gap: 8px; }
    .gcr-native .gcr-searchwrap { flex: 1 1 160px; min-width: 0; max-width: 320px; position: relative; margin-left: 6px; }
    .gcr-native .gcr-searchwrap::before { content: '⌕'; position: absolute; left: 10px; top: 50%; transform: translateY(-52%);
      font-size: 16px; color: rgba(30,30,40,0.45); pointer-events: none; }
    .gcr-native .gcr-search { box-sizing: border-box; display: block; width: 100%; min-width: 0; padding: 6px 10px 6px 28px; border-radius: 16px; border: none; background: #ece5d8;
      color: #1e1e28; font: 600 13px Montserrat, sans-serif; box-shadow: 0 0 4px rgba(0,0,0,0.5); }
    .gcr-native .gcr-search:focus { outline: none; box-shadow: 0 0 7px #aaa; }
    .gcr-native .gcr-fbtn { display: inline-flex; align-items: center; gap: 6px; font: 700 13px Montserrat, sans-serif; padding: 5px 14px;
      border-radius: 16px; border: none; background: rgba(219,207,184,0.6); color: #1e1e28; cursor: pointer; box-shadow: 0 0 4px rgba(0,0,0,0.5); }
    .gcr-native .gcr-fbtn:hover, .gcr-native .gcr-fbtn.on { background: #ece5d8; }
    .gcr-native .gcr-fbtn b { display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 18px; padding: 0 5px;
      border-radius: 9px; background: #38a6c2; color: #000; font-size: 11px; line-height: 1; }
    .gcr-native .gcr-sortwrap { display: inline-flex; align-items: center; gap: 4px; font: 700 12px Montserrat, sans-serif; color: #1e1e28; }
    .gcr-native .gcr-sortsel { font: 700 12px Montserrat, sans-serif; padding: 5px 6px; border-radius: 14px; border: none;
      background: rgba(219,207,184,0.6); color: #1e1e28; box-shadow: 0 0 4px rgba(0,0,0,0.5); cursor: pointer; }
    .gcr-native .gcr-sortsel option { background: #282d41; color: #ccc; }
    .gcr-native .gcr-sortdir { width: 26px; height: 26px; border-radius: 50%; border: none; padding: 0; display: inline-flex;
      align-items: center; justify-content: center; font-size: 12px; line-height: 1; background: rgba(219,207,184,0.6); color: #1e1e28;
      cursor: pointer; box-shadow: 0 0 4px rgba(0,0,0,0.5); }
    .gcr-native .gcr-sortdir:hover, .gcr-native .gcr-sortsel:hover { background: #ece5d8; }
    .gcr-native .gcr-tool .gcr-close { margin-left: auto; }
    /* the site's red close button: keep the cross dead centre */
    .gcr-native .gcr-x.gcr-close { box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center;
      background-position: 50% 50%; background-origin: border-box; background-clip: padding-box; }
    .gcr-native .gcr-pills { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 7px 12px;
      border-bottom: 1px solid rgba(255,255,255,0.12); font-size: 12px; flex-shrink: 0; }
    .gcr-native .gcr-pills .lbl { color: #ffd780; font-weight: 700; font-size: 11px; letter-spacing: 0.4px; text-transform: uppercase; margin-right: 2px; }
    .gcr-native .gcr-pill { display: inline-flex; align-items: center; gap: 5px; padding: 2px 4px 2px 10px; border-radius: 12px;
      background: rgba(56,166,194,0.25); color: #ece5d8; font-weight: 600; }
    .gcr-native .gcr-pill button { width: 16px; height: 16px; border-radius: 50%; border: none; padding: 0; display: inline-flex;
      align-items: center; justify-content: center; font-size: 9px; line-height: 1; background: rgba(0,0,0,0.35); color: #ece5d8; cursor: pointer; }
    .gcr-native .gcr-clearall { background: none; border: none; color: #ffd780; text-decoration: underline; font: 600 12px Montserrat, sans-serif; cursor: pointer; }
    .gcr-native .gcr-fpanel { position: absolute; top: 50px; right: 12px; z-index: 5; width: min(440px, calc(100% - 24px));
      max-height: calc(100% - 64px); overflow-y: auto; overflow-x: hidden; background: #282d41; border-radius: 8px; padding: 12px 14px;
      box-shadow: 0 8px 24px rgba(0,0,0,0.65); border: 1px solid rgba(255,255,255,0.1); }
    .gcr-native .gcr-fpanel h4 { margin: 10px 0 6px; font-size: 11px; font-weight: 700; letter-spacing: 0.6px; text-transform: uppercase; color: #ffd780; }
    .gcr-native .gcr-fpanel h4:first-child { margin-top: 0; }
    .gcr-native .gcr-opts { display: flex; flex-wrap: wrap; gap: 6px; }
    .gcr-native .gcr-opt { display: inline-flex; align-items: center; justify-content: center; gap: 5px; padding: 4px 11px; border-radius: 14px;
      border: none; background: rgba(219,207,184,0.22); color: #ccc; font: 700 12px Montserrat, sans-serif; cursor: pointer; }
    .gcr-native .gcr-opt:hover { background: rgba(219,207,184,0.4); color: #fff; }
    .gcr-native .gcr-opt.on { background: #ece5d8; color: #000; }
    .gcr-native .gcr-opt.icon { width: 34px; height: 30px; padding: 0; }
    .gcr-native .gcr-opt.icon i { width: 20px; height: 20px; background: center / contain no-repeat; }
    .gcr-native .gcr-opt.icon.on { background: #38a6c2; }
    .gcr-native .gcr-opt.icon.wt { background: rgba(219,207,184,0.55); }
    .gcr-native .gcr-opt.icon.wt:hover { background: #ece5d8; }
    .gcr-native .gcr-opt.icon.wt.on { background: #38a6c2; box-shadow: 0 0 0 2px #ece5d8; }
    .gcr-native .gcr-inpanel { margin: 0; }
    .gcr-native .gcr-inpanel .gcr-flabel { display: none; }
    .gcr-native .gcr-inpanel .gcr-matsearch-wrap, .gcr-native .gcr-inpanel .gcr-matsearch { width: 100%; box-sizing: border-box; }
    .gcr-native .gcr-ffoot { display: flex; justify-content: space-between; margin-top: 12px; }
    .gcr-native .gcr-ffoot button { background: none; border: none; color: #ffd780; font: 700 12px Montserrat, sans-serif; cursor: pointer; text-decoration: underline; }
    .gcr-native .gcr-t2 { font-size: 13px; }
    .gcr-native .gcr-t2 th { text-align: left; font-size: 11px; letter-spacing: 0.5px; text-transform: uppercase; white-space: nowrap; }
    .gcr-native .gcr-t2 th.nosort { cursor: default; }
    .gcr-native .gcr-t2 th.nosort:hover { background: #282d41; }
    .gcr-native .gcr-t2 td { padding: 7px 10px; vertical-align: middle; text-align: left; }
    .gcr-native .gcr-t2 tr.paused td { opacity: 0.5; }
    .gcr-native .gcr-who { display: flex; align-items: center; gap: 10px; min-width: 200px; }
    .gcr-native .gcr-por { width: 44px; height: 44px; flex-shrink: 0; border-radius: 6px; background-size: cover, cover;
      background-position: center; box-shadow: 0 0 3px rgba(0,0,0,0.7); }
    .gcr-native .gcr-name { font-weight: 700; font-size: 14px; color: #ece5d8; }
    .gcr-native .gcr-meta { display: flex; align-items: center; gap: 6px; margin-top: 3px; font-size: 11px; font-weight: 600; color: rgba(236,229,216,0.65); }
    .gcr-native .gcr-meta i { width: 18px; height: 18px; display: inline-block; background: center / contain no-repeat; }
    .gcr-native .gcr-meta i.w { border-radius: 50%; background-color: rgba(219,207,184,0.55); background-size: 13px; }
    .gcr-native .gcr-stars { color: #ffd780; font-size: 10px; letter-spacing: -1px; }
    .gcr-native .gcr-badge { padding: 0 6px; border-radius: 8px; background: rgba(219,207,184,0.18); color: #ece5d8; font-size: 11px; font-weight: 700; }
    .gcr-native .gcr-badge.max { background: #ece5d8; color: #000; }
    .gcr-native .gcr-badge.plan { background: rgba(143,180,232,0.25); color: #bcd3f5; }
    .gcr-native .gcr-dim { opacity: 0.4; }
    .gcr-native .gcr-lv { font-weight: 700; white-space: nowrap; color: #ece5d8; }
    .gcr-native .gcr-lv small, .gcr-native .gcr-tal small { margin: 0 3px; color: rgba(236,229,216,0.5); font-weight: 600; }
    .gcr-native .gcr-mini { height: 4px; width: 72px; margin-top: 5px; border-radius: 2px; background: rgba(255,255,255,0.1); overflow: hidden; }
    .gcr-native .gcr-mini > div { height: 100%; background: #38a6c2; }
    .gcr-native .gcr-mini.wide { width: 100%; height: 6px; }
    .gcr-native .gcr-mini.wide > div { background: linear-gradient(90deg, #38a6c2, #8de3a6); }
    .gcr-native .gcr-tal { display: flex; gap: 4px; }
    .gcr-boost, .gcr-native .gcr-tal span.gcr-boost { color: rgb(35, 211, 255); }
    .gcr-native .gcr-tal span { padding: 2px 7px; border-radius: 5px; background: rgba(0,0,0,0.3); font-weight: 700; font-size: 12px; white-space: nowrap; color: #ece5d8; }
    .gcr-native .gcr-strip { display: flex; gap: 2px; }
    .gcr-native .gcr-strip span { width: 22px; padding: 3px 0; text-align: center; border-radius: 4px; font-size: 10px; font-weight: 700;
      color: rgba(236,229,216,0.25); background: rgba(0,0,0,0.2); }
    .gcr-native .gcr-strip span.open { background: rgba(219,207,184,0.75); color: #1e1e28; }
    .gcr-native .gcr-strip span.today { box-shadow: inset 0 0 0 2px #ffd780; }
    .gcr-native .gcr-strip span.open.today { background: #ffd780; }
    .gcr-native .gcr-prog { min-width: 160px; }
    .gcr-native .gcr-prog .row { display: flex; justify-content: space-between; gap: 8px; font-size: 11px; font-weight: 600; color: rgba(236,229,216,0.6); }
    .gcr-native .gcr-prog b { color: #ece5d8; }
    .gcr-native .gcr-resin { display: inline-flex; align-items: center; gap: 3px; white-space: nowrap; }
    .gcr-native .gcr-resin i { width: 14px; height: 14px; background: url("/images/general/resin.png") center / contain no-repeat; }
    .gcr-native .gcr-acts { text-align: right; white-space: nowrap; }
    .gcr-native .gcr-ibtn { width: 30px; height: 30px; margin-left: 4px; border-radius: 50%; border: none; padding: 0; cursor: pointer;
      background: rgba(219,207,184,0.6) center / 60% no-repeat; box-shadow: 0 0 4px rgba(0,0,0,0.5); opacity: 0.6; transition: opacity 0.1s; }
    .gcr-native .gcr-t2 tr:hover .gcr-ibtn { opacity: 1; }
    .gcr-native .gcr-ibtn:hover { background-color: #ece5d8; }
    @media (hover: none) { .gcr-native .gcr-ibtn { opacity: 1; } }
    @media (max-width: 640px) {
      .gcr-native .gcr-searchwrap { order: 5; flex-basis: 100%; max-width: none; margin-left: 0; }
      .gcr-native .gcr-fpanel { top: 96px; right: 8px; width: calc(100% - 16px); }
      .gcr-native .gcr-t2 thead { display: none; }
      .gcr-native .gcr-t2, .gcr-native .gcr-t2 tbody { display: block; }
      .gcr-native .gcr-t2 tr { display: grid; grid-template-columns: 1fr auto; gap: 6px 10px; padding: 10px 12px;
        border-bottom: 1px solid rgba(255,255,255,0.08); }
      .gcr-native .gcr-t2 td { display: block; padding: 0; border: none; }
      .gcr-native .gcr-t2 td:first-child { grid-column: 1 / 2; }
      .gcr-native .gcr-t2 td.gcr-acts { grid-column: 2; grid-row: 1; align-self: center; }
      .gcr-native .gcr-t2 td[data-label] { grid-column: 1 / -1; display: flex; align-items: center; gap: 10px; }
      .gcr-native .gcr-t2 td[data-label]::before { content: attr(data-label); width: 64px; flex-shrink: 0; font-size: 10px; font-weight: 700;
        letter-spacing: 0.4px; text-transform: uppercase; color: #ffd780; }
      .gcr-native .gcr-t2 td[data-label] > * { flex: 1; min-width: 0; }
      .gcr-native .gcr-t2 td[data-label] .gcr-mini:not(.wide) { display: none; }
      .gcr-native .gcr-who { min-width: 0; }
      .gcr-native .gcr-prog { min-width: 0; }
    }
  `;
  const styleEl = document.createElement('style');
  styleEl.textContent = css;
  document.head.appendChild(styleEl);

  // ============================================================
  // View state
  // ============================================================
  let overlay = null;

  // ---- Look: always the site's native dialog style ----
  // (The old "Classic" look was removed in Toolkit 1.1.0. Its rules are still
  // the base layer that .gcr-native styles on top of.)
  function applyTheme(el) { if (el) el.classList.add('gcr-native'); }
  let activeTab = DEFAULT_TAB;
  let data = { characters: [], weapons: [] };
  let restoreHideMode = null;

  const view = {
    characters: {
      sortKey: 'name', sortDir: 1, matMode: 'or', q: '',
      f: { element: new Set(), weapon: new Set(), rarity: new Set(),
           days: new Set(), status: new Set(DEFAULT_ACTIVE_ONLY ? ['active'] : []),
           owned: new Set(), materials: new Set() }
    },
    weapons: {
      sortKey: 'name', sortDir: 1, matMode: 'or', q: '',
      f: { wtype: new Set(), rarity: new Set(), days: new Set(),
           status: new Set(DEFAULT_ACTIVE_ONLY ? ['active'] : []), materials: new Set() }
    }
  };

  const EMPTY_SET = new Set();
  function clearFilters(v) {
    for (const k of Object.keys(v.f)) v.f[k].clear();
  }

  function rowsFor(tab) {
    const v = view[tab];
    const src = data[tab] || [];
    return src.filter(r => {
      const f = v.f;
      if (f.status.size && !f.status.has(r.paused ? 'paused' : 'active')) return false;
      if (f.rarity.size && !f.rarity.has(r.rarity)) return false;
      if (f.days.size) {
        const days = r.days || [];
        if (!days.some(d => f.days.has(d))) return false;
      }
      if (tab === 'characters') {
        if (f.element.size && !f.element.has(r.element)) return false;
        if (f.weapon.size && !f.weapon.has(r.weapon)) return false;
        if (f.owned.size && !f.owned.has(r.obtained ? 'owned' : 'planned')) return false;
      } else {
        if (f.wtype.size && !f.wtype.has(r.wtype)) return false;
      }
      if (f.materials.size) {
        const mg = r.matGroups || EMPTY_SET;
        if (v.matMode === 'and') {
          for (const k of f.materials) if (!mg.has(k)) return false;
        } else {
          let any = false;
          for (const k of f.materials) if (mg.has(k)) { any = true; break; }
          if (!any) return false;
        }
      }
      return true;
    }).sort((a, b) => {
      const va = sortValue(a, v.sortKey), vb = sortValue(b, v.sortKey);
      if (va < vb) return -1 * v.sortDir;
      if (va > vb) return 1 * v.sortDir;
      return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1;
    });
  }

  function sortValue(row, key) {
    switch (key) {
      case 'name': return row.name.toLowerCase();
      case 'rarity': return row.rarity || 0;
      case 'element': return row.element || 'zzz';
      case 'weapon': return row.weapon || 'zzz';
      case 'wtype': return row.wtype || 'zzz';
      case 'cons': return row.constellation === null ? -1 : row.constellation;
      case 'refine': return row.refine === null ? -1 : row.refine;
      case 'level': return row.level && row.level.current !== null ? row.level.current : -1;
      case 'attack': return row.talents && row.talents.attack && row.talents.attack.current !== null ? row.talents.attack.current : -1;
      case 'skill': return row.talents && row.talents.skill && row.talents.skill.current !== null ? row.talents.skill.current : -1;
      case 'burst': return row.talents && row.talents.burst && row.talents.burst.current !== null ? row.talents.burst.current : -1;
      case 'days': return (row.days && row.days.length) ? row.days[0] : 99;
      case 'mats': return row.mats ? row.mats.pct : -1;
      default: return 0;
    }
  }

  // ============================================================
  // Cell renderers
  // ============================================================
  function levelCell(lvl) {
    if (!lvl || lvl.current === null) return '—';
    const star = lvl.ascended ? '<span class="gcr-star">★</span>' : '';
    if (lvl.target === null || lvl.target === lvl.current) return `${lvl.current}${star}`;
    return `${lvl.current}${star}<span class="gcr-arrowto">→</span>${lvl.target}`;
  }
  function talentCell(t) {
    if (!t || t.current === null) return '—';
    const b = S.rosterBoost ? (t.boost || 0) : 0;
    const v = (n) => (b ? `<span class="gcr-boost">${n + b}</span>` : String(n));
    if (t.target === null || t.target === t.current) return v(t.current);
    return `${v(t.current)}<span class="gcr-arrowto">→</span>${v(t.target)}`;
  }
  function daysCell(days) {
    if (!days || !days.length) return '<span style="opacity:.4">—</span>';
    const today = new Date().getDay();
    return '<span class="gcr-days">' + days.map(d =>
      `<span class="${d === today || today === 0 ? 'on' : ''}">${DAY_SHORT[d] || '?'}</span>`
    ).join('/') + '</span>';
  }
  function matsCell(m) {
    if (!m) return '<span style="opacity:.4">—</span>';
    const cls = m.pct >= 100 ? '' : ' part';
    return `<span class="gcr-bar${cls}" title="${m.done}/${m.total} materials complete"><i style="width:${Math.min(100, m.pct)}%"></i></span>${m.pct}%`;
  }
  function rarityCell(n) {
    if (!n) return '<span style="opacity:.4">—</span>';
    return `<span class="gcr-rar" style="color:${RARITY_COLORS[n] || '#ccc'}">${n}★</span>`;
  }

  const COLUMNS = {
    characters: [
      { label: 'Name', sort: 'name', cell: r => escapeHtml(r.name) },
      { label: '★', sort: 'rarity', num: true, cell: r => rarityCell(r.rarity) },
      { label: 'Element', sort: 'element', cell: r => r.element
          ? `<span class="gcr-dot" style="background:${ELEMENT_COLORS[r.element] || ELEMENT_COLORS.none}"></span>${titleCase(r.element)}`
          : '—' },
      { label: 'Weapon', sort: 'weapon', cell: r => r.weapon ? titleCase(r.weapon) : '—' },
      { label: 'Cons', sort: 'cons', num: true, cell: r => r.constellation === null
          ? '<span style="opacity:.4">—</span>'
          : `<span class="gcr-cons${r.constellation >= 6 ? ' max' : ''}">C${r.constellation}</span>` },
      { label: 'Lv', sort: 'level', num: true, cell: r => levelCell(r.level) },
      { label: 'Atk', sort: 'attack', num: true, cell: r => talentCell(r.talents.attack) },
      { label: 'Skill', sort: 'skill', num: true, cell: r => talentCell(r.talents.skill) },
      { label: 'Burst', sort: 'burst', num: true, cell: r => talentCell(r.talents.burst) },
      { label: 'Days', sort: 'days', cell: r => daysCell(r.days) },
      { label: 'Mats', sort: 'mats', num: true, cell: r => matsCell(r.mats) }
    ],
    weapons: [
      { label: 'Name', sort: 'name', cell: r => escapeHtml(r.name) },
      { label: '★', sort: 'rarity', num: true, cell: r => rarityCell(r.rarity) },
      { label: 'Type', sort: 'wtype', cell: r => r.wtype ? titleCase(r.wtype) : '—' },
      { label: 'Refine', sort: 'refine', num: true, cell: r => r.refine === null
          ? '<span style="opacity:.4">—</span>'
          : `<span class="gcr-ref${r.refine >= 5 ? ' max' : ''}">R${r.refine}</span>` },
      { label: 'Lv', sort: 'level', num: true, cell: r => levelCell(r.level) },
      { label: 'Days', sort: 'days', cell: r => daysCell(r.days) },
      { label: 'Mats', sort: 'mats', num: true, cell: r => matsCell(r.mats) }
    ]
  };

  // ============================================================
  // Actions
  // ============================================================
  // Resolve a row to its live wrapper: stable selection index first, then
  // the name key as a fallback for the DOM-only path.
  function liveWrapperFor(row) {
    const byIdx = findWrapperBySelIndex(row.selIndex);
    if (byIdx) return byIdx;
    const fresh = scrapeAll();
    const pool = row.kind === 'char' ? fresh.characters : fresh.weapons;
    const match = pool.find(r => r.key === row.key);
    return (match && match.wrapper) || null;
  }

  // If the sections script has this card inside a collapsed section, expand
  // it — otherwise the card is display:none and scrolling to it does nothing.
  function expandSectionFor(wrapper) {
    const secId = wrapper && wrapper.getAttribute && wrapper.getAttribute('data-gc-section');
    if (!secId) return false;
    let header = null;
    for (const h of document.querySelectorAll('[data-gc-section-header]')) {
      if (h.getAttribute('data-gc-section-header') === secId) { header = h; break; }
    }
    if (!header || header.getAttribute('data-collapsed') !== 'true') return false;
    const toggle = header.querySelector('.gc-section-toggle');
    if (!toggle) return false;
    toggle.click();
    return true;
  }

  function isHiddenCard(wrapper) {
    const slot = wrapper.parentElement;
    if (slot && window.getComputedStyle(slot).display === 'none') return true;
    return wrapper.offsetParent === null && window.getComputedStyle(wrapper).position !== 'fixed';
  }

  function jumpTo(row) {
    closeModal();
    setTimeout(() => {
      const el = liveWrapperFor(row);
      if (!el || !el.isConnected) { console.warn('[gc-roster] card no longer in DOM:', row.key); return; }
      const expanded = expandSectionFor(el);
      const go = () => {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.classList.add('gcr-flash');
        setTimeout(() => el.classList.remove('gcr-flash'), 1600);
        if (isHiddenCard(el)) {
          console.warn('[gc-roster] card is hidden (paused + "Hide" panel option?) — cannot scroll to it');
        }
      };
      // Give the sections script a beat to re-render the expanded section.
      if (expanded) setTimeout(go, 220); else go();
    }, 60);
  }

  // Press the card's own Edit / Ascend button so the site opens its normal
  // dialog. The click handler sits on a <button> inside the card's
  // ItemPanel_editButton / ItemPanel_ascendButton spot (verified live). The
  // dialogs render at z-index 10000, above this table (9000), so the table can
  // stay open underneath and refresh once the dialog closes.
  function openCardDialog(row, kind) {
    const el = liveWrapperFor(row);
    if (!el || !el.isConnected) {
      notifyBad(`${row.name}'s card isn't on the page right now.\n\n` +
            'Paused entries are hidden when Inactive Panel Options is set to "Hide" — use "Load hidden" first.');
      return;
    }
    const btn = el.querySelector(`[class*="ItemPanel_${kind}Button"] button`);
    if (!btn) {
      notifyBad(`${row.name} has no ${kind === 'edit' ? 'Edit' : 'Ascend'} button on its card.`);
      return;
    }
    btn.click();
    watchDialogThen(() => { if (overlay) { data = scrapeAll(); render(); } });
  }

  function togglePause(row) {
    const el = liveWrapperFor(row);
    if (!el) { console.warn('[gc-roster] cannot toggle, card missing:', row.key, 'selIndex', row.selIndex); return; }
    const btn = el.querySelector('[class*="ItemPanel_pauseButton"] button');
    if (!btn) { console.warn('[gc-roster] no pause button for', row.key); return; }

    const target = !isPausedDom(el);
    btn.click();

    // Optimistic: reflect it immediately so the table never looks a step behind.
    row.paused = target;
    render();

    // Then confirm against the DOM rather than guessing at a delay.
    let tries = 0;
    const verify = () => {
      const live = findWrapperBySelIndex(row.selIndex);
      if (!live || !live.isConnected) {
        // Card left the DOM (paused with "Hide" on) — the change took effect.
        data = scrapeAll(); render(); return;
      }
      if (isPausedDom(live) === target || tries >= 15) {
        if (tries >= 15) console.warn('[gc-roster] pause state did not settle for', row.key);
        data = scrapeAll(); render(); return;
      }
      tries++;
      setTimeout(verify, 60);
    };
    setTimeout(verify, 60);
  }

  async function loadHidden() {
    if (getInactivePanelMode() !== 'Hide') return;
    if (!setInactivePanelMode('End')) { notifyBad('Could not change the Inactive Panel Options setting.'); return; }
    restoreHideMode = 'Hide';
    await new Promise(r => setTimeout(r, 280));
    // Revealed entries are all paused — don't let the status filter re-hide them.
    for (const tab of ['characters', 'weapons']) {
      if (view[tab].f.status.size) view[tab].f.status.add('paused');
    }
    data = scrapeAll();
    render();
  }

  // ============================================================
  // Panel view — borrows the real cards into a modal
  // ============================================================
  // The cards are React-managed nodes, so moving them keeps every handler
  // (edit, ascend, material clicks). We move the WRAPPER and leave its slot
  // behind, so the list's own children are untouched and React can still
  // add/remove/reorder list items normally. Pause and delete are hidden
  // inside the view because those change list membership.
  let panelView = null;
  let panelColumns = 'auto'; // 'auto' | 1 | 2 | 3 | 4
  let panelCardWidth = 420;  // measured from the site's own list on open

  // Match the planner's own card density instead of guessing a minimum.
  function measureSiteCardWidth(list) {
    const card = list && list.querySelector('[class*="ItemPanel_itemWrapper"]');
    const slot = card && card.parentElement;
    if (!slot) return null;
    const w = slot.getBoundingClientRect().width;
    if (!w || w < 200) return null;
    return Math.round(Math.min(760, Math.max(300, w)));
  }

  function applyPanelColumns(host) {
    if (!host) return;
    host.style.gridTemplateColumns = panelColumns === 'auto'
      ? `repeat(auto-fill, minmax(${panelCardWidth}px, 1fr))`
      : `repeat(${panelColumns}, minmax(0, 1fr))`;
  }

  // Fallback for site dialogs that mount in a container with a z-index BELOW
  // our overlay. The site's Edit dialog uses #editor at 10000 (above us, so
  // untouched); other dialogs may not. Lifting must target the body-level
  // container that owns the stacking context — raising an inner node does
  // nothing, since it only reorders within its own context.
  const OVERLAY_Z = 9000;
  const LIFT_Z = '10500';
  const LIFT_SKIP_IDS = new Set(['__next', 'portal-root']);
  let dialogLifter = null;

  function bodyLevelContainer(node) {
    let top = node;
    while (top && top.parentElement && top.parentElement !== document.body) top = top.parentElement;
    return (top && top.parentElement === document.body) ? top : null;
  }

  function liftElement(node) {
    if (!node || node.nodeType !== 1) return;
    if (node.closest && node.closest('.gcr-overlay')) return; // ours
    const top = bodyLevelContainer(node);
    if (!top || top.id && LIFT_SKIP_IDS.has(top.id)) return;
    if (top.hasAttribute('data-gcr-lifted')) return;
    if (top.querySelector && top.querySelector('.gcr-overlay')) return; // contains ours
    let cs;
    try { cs = window.getComputedStyle(top); } catch (e) { return; }
    if (cs.position !== 'fixed' && cs.position !== 'absolute') return;
    const z = parseInt(cs.zIndex, 10);
    if (!isNaN(z) && z > OVERLAY_Z) return; // already above us; leave it alone
    const r = top.getBoundingClientRect();
    if (r.width < 150 || r.height < 100) return;
    top.setAttribute('data-gcr-lifted', top.style.zIndex || '');
    top.style.zIndex = LIFT_Z;
    console.log('[gc-roster] lifted buried dialog container:', top.id || top.className || top.tagName);
  }

  function scanForDialogs(node) {
    if (!node || node.nodeType !== 1) return;
    liftElement(node);
  }

  function startDialogLifter() {
    if (dialogLifter) return;
    dialogLifter = new MutationObserver((muts) => {
      if (!panelView) return;
      for (const m of muts) for (const n of m.addedNodes) scanForDialogs(n);
    });
    dialogLifter.observe(document.body, { childList: true, subtree: true });
    // Catch anything already open when the view was launched
    for (const c of document.body.children) scanForDialogs(c);
  }

  function stopDialogLifter() {
    if (dialogLifter) { dialogLifter.disconnect(); dialogLifter = null; }
    for (const el of document.querySelectorAll('[data-gcr-lifted]')) {
      const prev = el.getAttribute('data-gcr-lifted');
      el.style.zIndex = prev || '';
      el.removeAttribute('data-gcr-lifted');
    }
  }

  function closePanelView(reopenTable) {
    if (!panelView) return;
    const pv = panelView;
    panelView = null;
    for (const b of pv.borrowed) {
      const slotAlive = b.slot && b.slot.isConnected;
      if (slotAlive && b.slot.children.length === 0) {
        b.slot.appendChild(b.wrapper);
      } else if (b.wrapper.parentElement) {
        // React replaced this card while it was borrowed; ours is stale.
        b.wrapper.remove();
      }
      if (b.slot) b.slot.classList.remove('gcr-borrowed-slot');
    }
    if (pv.overlay.isConnected) pv.overlay.remove();
    stopDialogLifter();
    document.removeEventListener('keydown', onPanelViewKey, true);
    if (reopenTable) setTimeout(openModal, 40);
  }
  function onPanelViewKey(e) {
    if (e.key === 'Escape') { e.stopPropagation(); closePanelView(true); }
  }

  function openPanelView(rows, label) {
    if (panelView) closePanelView(false);
    const list = document.querySelector('[class*="Farm_itemList"]');
    if (!list) { notifyBad('Planner list not found.'); return; }
    const usable = rows.filter(r => r.wrapper && r.wrapper.isConnected);
    if (!usable.length) { notifyBad('Nothing to show.'); return; }

    // Measure now — once slots are hidden their width collapses to 0.
    const measured = measureSiteCardWidth(list);
    if (measured) panelCardWidth = measured;

    closeModal();

    const overlay = document.createElement('div');
    overlay.className = 'gcr-overlay';
    applyTheme(overlay);
    const modal = document.createElement('div');
    modal.className = 'gcr-modal gcr-pv-modal';

    const head = document.createElement('div');
    head.className = 'gcr-head';
    head.style.paddingBottom = '8px';
    head.style.borderBottom = '1px solid rgba(255,255,255,0.18)';
    const title = document.createElement('span');
    title.className = 'gcr-title';
    title.textContent = `${usable.length} panels`;
    head.appendChild(title);
    const sub = document.createElement('span');
    sub.className = 'gcr-pv-note';
    sub.textContent = label ? `· ${label}` : '';
    head.appendChild(sub);
    const note = document.createElement('span');
    note.className = 'gcr-pv-note';
    note.style.marginLeft = '12px';
    note.textContent = 'Edit, ascend and material clicks work. Pause and delete are hidden here.';
    head.appendChild(note);

    const back = document.createElement('button');
    back.className = 'gcr-x';
    back.style.marginLeft = 'auto';
    back.textContent = '← Table';
    back.addEventListener('click', () => closePanelView(true));
    head.appendChild(back);

    const colWrap = document.createElement('span');
    colWrap.className = 'gcr-pv-note';
    colWrap.style.marginLeft = '10px';
    colWrap.textContent = 'Columns ';
    const colSel = document.createElement('select');
    colSel.className = 'gcr-sel';
    for (const opt of ['auto', '1', '2', '3', '4']) {
      const o = document.createElement('option');
      o.value = opt;
      o.textContent = opt;
      if (String(panelColumns) === opt) o.selected = true;
      colSel.appendChild(o);
    }
    colSel.addEventListener('change', () => {
      panelColumns = colSel.value === 'auto' ? 'auto' : parseInt(colSel.value, 10);
      if (panelView) applyPanelColumns(panelView.host);
    });
    colWrap.appendChild(colSel);
    head.appendChild(colWrap);

    const x = document.createElement('button');
    x.className = 'gcr-x gcr-close';
    x.style.marginLeft = '6px';
    x.textContent = 'Close';
    x.title = 'Close';
    x.addEventListener('click', () => closePanelView(false));
    head.appendChild(x);
    modal.appendChild(head);

    // Own grid, not the site's — the site's column sizing overflows inside a
    // narrower modal. auto-fill + min-width:0 guarantees no horizontal scroll.
    const host = document.createElement('div');
    host.className = 'gcr-pv-host';
    applyPanelColumns(host);
    const borrowed = [];
    for (const r of usable) {
      const w = r.wrapper;
      const slot = w.parentElement;
      if (!slot) continue;
      borrowed.push({ wrapper: w, slot });
      slot.classList.add('gcr-borrowed-slot');
      host.appendChild(w);
    }
    modal.appendChild(host);
    overlay.appendChild(modal);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) closePanelView(true); });
    // MUST live inside the React root container, or React's delegated event
    // listener never sees clicks on the borrowed cards.
    reactRootContainer().appendChild(overlay);
    applyOverlayOffset(overlay);
    document.addEventListener('keydown', onPanelViewKey, true);

    panelView = { overlay, borrowed, host };
    startDialogLifter();
    console.log(`[gc-roster] panel view: borrowed ${borrowed.length} cards into ${reactRootContainer().id || 'root'}`);
  }

  function filterLabel(tab) {
    const v = view[tab];
    const parts = [];
    const named = { element: 'Element', weapon: 'Weapon', wtype: 'Type', rarity: '★', days: 'Day', status: '', owned: '' };
    for (const k of Object.keys(v.f)) {
      if (!v.f[k].size) continue;
      const vals = [...v.f[k]].map(x => (k === 'days' ? DAY_SHORT[x] : titleCase(String(x))));
      parts.push((named[k] ? named[k] + ' ' : '') + vals.join('/'));
    }
    const sortLabel = (COLUMNS[tab].find(c => c.sort === v.sortKey) || {}).label || v.sortKey;
    parts.push(`sorted by ${sortLabel} ${v.sortDir === 1 ? '↑' : '↓'}`);
    return parts.join(' · ');
  }

  // ============================================================
  // Rendering
  // ============================================================
  function filterRow(label, chips) {
    const row = document.createElement('div');
    row.className = 'gcr-frow';
    const l = document.createElement('span');
    l.className = 'gcr-flabel';
    l.textContent = label;
    row.appendChild(l);
    for (const c of chips) row.appendChild(c);
    return row;
  }

  // Pickable material groups actually used by this tab's roster, with a count
  // of how many rows use each. Family groups (talent books, weapon mats,
  // gems, common drops) collapse tiers; local/boss/weekly stay individual.
  function materialOptionsFor(tab) {
    const idx = buildMaterialIndex();
    const counts = new Map();
    for (const r of (data[tab] || [])) {
      const mg = r.matGroups;
      if (!mg) continue;
      for (const k of mg) counts.set(k, (counts.get(k) || 0) + 1);
    }
    const opts = [];
    for (const [key, count] of counts) {
      const g = idx.groups.get(key);
      if (!g) continue;
      opts.push({ key, label: g.label, category: g.category, count });
    }
    opts.sort((a, b) => a.label.toLowerCase() < b.label.toLowerCase() ? -1 : 1);
    return opts;
  }

  // Searchable material filter: type to match a material/family by name, click
  // to add. Multiple picks combine per the ANY/ALL toggle. Typing updates the
  // results list directly (no full re-render) so focus and caret are kept;
  // committing a pick re-renders the table.
  function buildMaterialPicker(v, tab) {
    const idx = buildMaterialIndex();
    const row = document.createElement('div');
    row.className = 'gcr-frow gcr-matrow';
    const l = document.createElement('span');
    l.className = 'gcr-flabel';
    l.textContent = 'MATERIAL';
    row.appendChild(l);

    for (const key of v.f.materials) {
      const g = idx.groups.get(key);
      const b = document.createElement('button');
      b.className = 'gcr-chip on gcr-matchip';
      b.textContent = (g ? g.label : key) + '  ✕';
      b.title = 'Remove this material filter';
      b.addEventListener('click', () => { v.f.materials.delete(key); render(); });
      row.appendChild(b);
    }

    const wrap = document.createElement('span');
    wrap.className = 'gcr-matsearch-wrap';
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'gcr-matsearch';
    input.placeholder = v.f.materials.size ? '+ another…' : 'type a material…';
    const results = document.createElement('div');
    results.className = 'gcr-matresults';
    results.style.display = 'none';

    const opts = materialOptionsFor(tab);
    const populate = () => {
      const q = input.value.trim().toLowerCase();
      results.innerHTML = '';
      if (!q) { results.style.display = 'none'; return; }
      const matches = opts
        .filter(o => !v.f.materials.has(o.key) && o.label.toLowerCase().includes(q))
        .slice(0, 40);
      results.style.display = 'block';
      if (!matches.length) {
        results.innerHTML = '<div class="gcr-matnone">no matches</div>';
        return;
      }
      for (const o of matches) {
        const item = document.createElement('button');
        item.className = 'gcr-matopt';
        item.innerHTML = `<span>${escapeHtml(o.label)}</span><span class="gcr-matcount">${o.count}</span>`;
        item.addEventListener('mousedown', (e) => {
          e.preventDefault(); // keep focus off the blur race
          v.f.materials.add(o.key);
          render();
        });
        results.appendChild(item);
      }
    };
    input.addEventListener('input', populate);
    input.addEventListener('focus', populate);
    input.addEventListener('blur', () => { setTimeout(() => { results.style.display = 'none'; }, 150); });
    wrap.appendChild(input);
    wrap.appendChild(results);
    row.appendChild(wrap);

    if (v.f.materials.size >= 2) {
      const t = document.createElement('button');
      t.className = 'gcr-chip gcr-matmode';
      t.textContent = v.matMode === 'and' ? 'ALL of these' : 'ANY of these';
      t.title = 'Switch between matching rows that use ANY vs ALL of the selected materials';
      t.addEventListener('click', () => { v.matMode = v.matMode === 'and' ? 'or' : 'and'; render(); });
      row.appendChild(t);
    }
    return row;
  }

  // Clicking a material name should open the site's own inventory dialog.
  // Rather than guess at the internal handler's signature, find that
  // material's real clickable element in the page (matched on its image
  // filename) and click it — the site's handler does the rest.
  function findMaterialClickable(img) {
    if (!img) return null;
    const needle = `/mats/${img}.png`;
    for (const n of document.querySelectorAll('[class*="Material_materialImg"] [class*="containedImage"]')) {
      const bg = n.style.backgroundImage || '';
      if (!bg.includes(needle)) continue;
      // Walk up to the wrapper the site marks clickable.
      let el = n;
      for (let i = 0; i < 6 && el && el !== document.body; i++) {
        if (el.style && el.style.cursor === 'pointer') return el;
        el = el.parentElement;
      }
      return n;
    }
    return null;
  }

  // The site's dialogs each get their own body-level container, created when
  // the dialog opens and removed ~1.5s after it closes (verified live):
  //   #editor           — Edit
  //   #ascension        — Ascend
  //   #dynamicinventory — a material's inventory (clicked from a card)
  // Look them up fresh on every tick: the old version held on to #editor
  // itself, which doesn't exist until a dialog opens (so it fired ~1s after
  // the click, before anything was entered) and is a detached node after
  // closing (so it would never have seen the close).
  const SITE_DIALOG_IDS = ['editor', 'ascension', 'dynamicinventory'];
  function siteDialogOpen() {
    for (const id of SITE_DIALOG_IDS) {
      const el = document.getElementById(id);
      if (el && el.children.length > 0) return true;
    }
    return false;
  }

  // Run cb once the dialog just opened has closed. If no dialog shows up
  // within ~3s (the click didn't open one), run cb anyway.
  function watchDialogThen(cb) {
    let opened = false, ticks = 0;
    const iv = setInterval(() => {
      ticks++;
      const open = siteDialogOpen();
      if (open) opened = true;
      const neverOpened = !opened && ticks > 10;         // ~3s
      const gaveUp = ticks > 6000;                         // ~30 min left open
      if ((opened && !open) || neverOpened || gaveUp) { clearInterval(iv); cb(); }
    }, 300);
  }

  // ---- The site's own material tooltip (name, image, sources, users) ----
  // Each material on a card has a wrapper whose React onMouseEnter shows the
  // tooltip, positioned from e.currentTarget's rect. Calling that handler with
  // our table cell as currentTarget shows the real tooltip next to the cell.
  // It renders in the site's #goop layer (z-index 10000), above this modal.
  function reactPropsOf(el) {
    for (const k in el) if (k.startsWith('__reactProps$')) return el[k];
    return null;
  }
  function findMaterialTipHost(img) {
    if (!img) return null;
    const path = `/mats/${img}.png`;
    for (const n of document.querySelectorAll('[class*="Material_materialImg"] [class*="containedImage"]')) {
      if (!(n.style.backgroundImage || '').includes(path)) continue;
      let el = n;
      for (let i = 0; i < 8 && el && el !== document.body; i++) {
        const p = reactPropsOf(el);
        if (p && typeof p.onMouseEnter === 'function') return el;
        el = el.parentElement;
      }
    }
    return null;
  }
  let siteTip = null; // { host, anchor }
  function showSiteTip(anchor, img) {
    if (siteTip && siteTip.anchor === anchor) return;
    hideSiteTip();
    const host = findMaterialTipHost(img);
    const p = host && reactPropsOf(host);
    if (!p) return;
    const r = anchor.getBoundingClientRect();
    try {
      p.onMouseEnter({ currentTarget: anchor, target: anchor, type: 'mouseenter',
        clientX: r.left, clientY: r.top, preventDefault() {}, stopPropagation() {} });
      siteTip = { host, anchor };
    } catch (e) { console.warn('[gc-roster] material tooltip failed', e); }
  }
  function hideSiteTip() {
    if (!siteTip) return;
    const p = reactPropsOf(siteTip.host); // read fresh: props change on re-render
    siteTip = null;
    try { if (p && typeof p.onMouseLeave === 'function') p.onMouseLeave({ type: 'mouseleave' }); } catch (e) { /* ignore */ }
  }

  function openMaterialDialog(img, name) {
    hideSiteTip();
    const el = findMaterialClickable(img);
    if (!el) {
      rpNotice = `“${name}” isn’t shown on any card right now, so its item box can’t be opened. Use Manage Inventory to adjust it.`;
      if (matOverlay) renderMaterials();
      return;
    }
    el.click();
    watchDialogThen(() => { if (matOverlay) renderMaterials(); });
  }

  // The site's header is pinned at the top; a vertically centred modal at
  // 90vh tucks its top edge underneath it. Measure the header and offset the
  // overlay by it, then size the modal to whatever space is actually left.
  function headerOffset() {
    let max = 0;
    for (const sel of ['[class*="Header_header"]', '[class*="Header_mobileHeader"]']) {
      for (const el of document.querySelectorAll(sel)) {
        let cs;
        try { cs = window.getComputedStyle(el); } catch (e) { continue; }
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        const r = el.getBoundingClientRect();
        if (r.height > 0 && r.top <= 4 && r.height < window.innerHeight / 2) {
          max = Math.max(max, Math.ceil(r.bottom));
        }
      }
    }
    return max;
  }

  function applyOverlayOffset(ov) {
    if (!ov) return;
    const off = headerOffset();
    ov.style.paddingTop = off + 'px';
    // 24px of breathing room top and bottom
    ov.style.setProperty('--gcr-maxh', `calc(100vh - ${off + 32}px)`);
  }

  function onViewportResize() {
    if (overlay) applyOverlayOffset(overlay);
    if (panelView) applyOverlayOffset(panelView.overlay);
  }
  window.addEventListener('resize', onViewportResize);

  // ============================================================
  // Materials window
  // ============================================================
  // One tab per material category. Each family the active entries need gets a
  // card: a header (name, domain + days, Today / short / covered tags), the
  // family's materials as sidebar-style tiles, and a small total line.
  //
  // Counts come from the planner's own per-card allocation: every card has
  // acquiredMaterials[i] = [fromInventory, fromCrafting] lined up with
  // materials[i], worked out in priority order (crafting bonus included).
  // Summed per material that gives exactly what the cards show, so a tile reads
  // (inventory + crafted) / need and the alchemy badge shows the crafted part.
  const MAT_TABS = [
    { key: 'weekly', label: 'Weekly bosses', opt: 'matWeekly' },
    { key: 'talent', label: 'Talent books', opt: 'matTalent', tiered: true, days: true,
      match: m => m.category === 'domains' && String(m.family || '').startsWith('131') },
    { key: 'weapon', label: 'Weapon materials', opt: 'matWeapon', tiered: true, days: true,
      match: m => m.category === 'domains' && String(m.family || '').startsWith('151') },
    { key: 'enemy', label: 'Enemy drops', opt: 'matEnemy', tiered: true,
      match: m => m.category === 'world' },
    { key: 'gems', label: 'Gems', opt: 'matGems', tiered: true,
      match: m => m.category === 'gem' },
    { key: 'local', label: 'Local specialties', opt: 'matLocal',
      match: m => m.category === 'local' },
    { key: 'resin', label: 'Resin Plan', opt: 'matResin' }
  ];
  const MAT_TAB_KEY = 'gc-materials-tab';
  // The site's placeholders for unreleased characters ("Unknown Common
  // Material", "Unknown Teachings", ...) all have ids from 99980 up.
  const isUnknownMat = (id) => +id >= 99980;
  const RARITY_BG = {
    1: 'rgba(79,88,100,0.565) 0%, rgba(95,102,115,0.565) 39%, rgba(135,147,156,0.565) 100%',
    2: 'rgba(72,87,92,0.565) 0%, rgba(72,107,103,0.565) 39%, rgba(98,152,113,0.565) 100%',
    3: 'rgba(81,84,116,0.565) 0%, rgba(80,104,135,0.565) 39%, rgba(75,160,180,0.565) 100%',
    4: 'rgba(89,84,130,0.565) 0%, rgba(120,102,157,0.565) 39%, rgba(183,133,201,0.565) 100%',
    5: 'rgba(105,84,83,0.565) 0%, rgba(161,112,78,0.565) 39%, rgba(228,171,82,0.565) 100%'
  };
  const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  let matOverlay = null;
  let matShortfallsOnly = false;
  // Domain-day filter on Talent books / Weapon materials: 1 = Mon/Thu,
  // 2 = Tue/Fri, 3 = Wed/Sat (the first day of each pair).
  const matDayPairs = new Set();
  let matTab = (() => { try { return localStorage.getItem(MAT_TAB_KEY) || ''; } catch (e) { return ''; } })();

  function matTabsOn() { return MAT_TABS.filter(t => S[t.opt]); }

  // The site's "Today" box: localStorage tz = 0 America / 1 Europe / 2 Asia.
  // Its offsets (-9 / -3 / +4 h) already fold in the 04:00 daily reset.
  function serverWeekday() {
    let tz = 0;
    try { tz = parseInt(localStorage.getItem('tz') || '0', 10) || 0; } catch (e) { /* ignore */ }
    const off = [-9, -3, 4][tz] ?? -9;
    return new Date(Date.now() + off * 3600e3).getUTCDay();
  }

  // Per material id, summed over active cards: { need, inv, craft }.
  function gatherAllocations() {
    const out = {};
    const list = document.querySelector('[class*="Farm_itemList"]');
    if (!list) return { mats: out, withProps: 0 };
    refreshLiveProps();
    let withProps = 0;
    for (const w of list.querySelectorAll('[class*="ItemPanel_itemWrapper"]')) {
      const p = findItemProps(w);
      if (!p) continue;
      withProps++;
      if (p.paused || !Array.isArray(p.materials)) continue;
      const acq = Array.isArray(p.acquiredMaterials) ? p.acquiredMaterials : [];
      p.materials.forEach((m, i) => {
        const id = m && m.material && m.material.id;
        if (typeof id !== 'number' || typeof m.amount !== 'number') return;
        const a = Array.isArray(acq[i]) ? acq[i] : [0, 0];
        const o = out[id] || (out[id] = { need: 0, inv: 0, craft: 0 });
        o.need += m.amount;
        o.inv += +a[0] || 0;
        o.craft += +a[1] || 0;
      });
    }
    return { mats: out, withProps };
  }

  // Build the cards for one (non-weekly) tab.
  function gatherMaterialTab(tab) {
    const scan = scanPlannerState();
    const alloc = gatherAllocations();
    if (!alloc.withProps) return { error: 'Could not read per-entry requirements from the planner (React props unavailable).' };
    const db = fullMaterialDb();
    const names = materialNames();
    const inventory = scan.inventory || {};
    const regionOf = (m) => {
      const s = names[m.type] || '';
      const mm = s.match(/\(([^)]+)\)\s*$/);
      return mm ? mm[1] : (s || 'Other');
    };
    const keyOf = m => tab.key === 'local' ? 'r:' + regionOf(m) : 'f:' + m.family;

    const keys = new Set();
    for (const id of Object.keys(alloc.mats)) {
      const m = db[id];
      if (m && !isUnknownMat(id) && tab.match(m) && alloc.mats[id].need > 0) keys.add(keyOf(m));
    }
    const groups = [];
    for (const k of keys) {
      const ids = Object.keys(db).filter(id => {
        const m = db[id];
        if (!m || isUnknownMat(id) || !tab.match(m) || keyOf(m) !== k) return false;
        // Tiered families show every tier; the rest only what's needed.
        return tab.tiered || (alloc.mats[id] && alloc.mats[id].need > 0);
      });
      const rows = ids.map(id => {
        const m = db[id];
        const a = alloc.mats[id] || { need: 0, inv: 0, craft: 0 };
        return { id: +id, m, name: matLabel(m, names), img: m.img, stars: m.stars || 1,
                 raw: inventory[id] || 0, need: a.need, inv: a.inv, craft: a.craft };
      }).sort((a, b) => a.stars - b.stars || a.id - b.id);
      if (!rows.length) continue;

      const g = { key: k, rows };
      if (tab.tiered) {
        // Tiers nothing needs show what's left after crafting has taken its
        // share (estimated top-down, 3 lower -> 1 higher; ignores the crafting
        // bonus, so it can read a little low when that bonus applies).
        let demand = 0;
        for (let i = rows.length - 1; i >= 0; i--) {
          const r = rows[i];
          const free = Math.max(0, r.raw - r.inv);
          const fromStock = Math.min(demand, free);
          r.spare = free - fromStock;
          const mustCraft = demand - fromStock;
          demand = 3 * (r.craft + mustCraft);
        }
        for (const r of rows) {
          r.shown = r.need > 0 ? r.inv + r.craft : r.spare;
          r.short = Math.max(0, Math.round(r.need - r.inv - r.craft));
        }
        g.short = rows.filter(r => r.short > 0);
        g.ok = !g.short.length;
        g.crafted = rows.some(r => r.craft > 0);
        const sub = rows[0].m.subcategory;
        g.label = names[sub] || (typeof sub === 'string' ? sub : rows[0].name);
        const m0 = rows[0].m;
        if (tab.days && Array.isArray(m0.days)) {
          const open = m0.days.filter(d => d !== 0);
          g.days = open.map(d => DAY_NAMES[d][0]).join('/');      // M/T, T/F, W/S
          g.daysFull = open.map(d => DAY_NAMES[d]).join(' / ');
          g.dayNums = m0.days.slice();
          g.where = names[(m0.source || [])[0]] || '';
        }
        if (tab.key === 'enemy') g.section = String(m0.family).startsWith('106') ? 'Common' : 'Elite';
      } else {
        for (const r of rows) { r.shown = r.inv; r.short = Math.max(0, Math.round(r.need - r.inv)); }
        g.covered = rows.filter(r => !r.short).length;
        g.ok = g.covered === rows.length;
        g.label = k.slice(2);
      }
      g.order = rows[0].m.family || 0;
      groups.push(g);
    }
    // Two families can share a label (e.g. both Chaos Relics lines): add the
    // lowest tier's name to tell them apart.
    const seenLabel = {};
    for (const g of groups) seenLabel[g.label] = (seenLabel[g.label] || 0) + 1;
    for (const g of groups) if (seenLabel[g.label] > 1) g.label += ` (${g.rows[0].name})`;
    groups.sort((a, b) => (a.section || '').localeCompare(b.section || '') ||
                          (a.ok ? 1 : 0) - (b.ok ? 1 : 0) || a.order - b.order || a.label.localeCompare(b.label));
    return { groups };
  }

  function tileHtml(r, opts) {
    const idle = (!r.need && !r.shown) ? ' idle' : '';
    const clickable = !!findMaterialClickable(r.img);
    const title = findMaterialTipHost(r.img) ? '' :
      ` title="${escapeHtml(r.name)}\nHave ${r.shown} · Need ${r.need}` +
      (clickable ? '' : '\nNot shown on any card right now — adjust via Manage Inventory') + '"';
    const bg = opts && opts.rarity ? ` style="background:linear-gradient(160deg, ${RARITY_BG[r.stars] || RARITY_BG[1]})"` : '';
    const met = opts && opts.colour && r.need > 0 ? (r.short ? ' short' : ' met') : '';
    const craft = r.craft > 0 ? `<div class="gcr-wcraft"><i></i><span>${r.craft}</span></div>` : '';
    const tile = `<div class="gcr-wtile${idle}${clickable ? '' : ' nodialog'}" data-img="${escapeHtml(r.img || '')}"` +
           ` data-name="${escapeHtml(r.name)}"${title}>` +
           `<p class="${met.trim()}">${r.shown}/${r.need}</p>` +
           `<div class="gcr-wimg"${bg}><div style="background-image:url('/images/mats/${escapeHtml(r.img || '')}.png')"></div>${craft}</div></div>`;
    if (!(opts && opts.shortLine)) return tile;
    // The shortfall under its own tile (an empty slot keeps tiles aligned).
    if (!S.matShortLine) return `<div class="gcr-wcol">${tile}</div>`;
    return `<div class="gcr-wcol">${tile}<span class="gcr-wneed">${r.short > 0 ? `−${r.short}` : ''}</span></div>`;
  }

  function wireTiles(grid, scroll) {
    grid.addEventListener('click', (e) => {
      const tile = e.target.closest && e.target.closest('.gcr-wtile');
      if (!tile || tile.classList.contains('nodialog')) return;
      e.stopPropagation();
      openMaterialDialog(tile.getAttribute('data-img'), tile.getAttribute('data-name'));
    });
    grid.addEventListener('mouseover', (e) => {
      const tile = e.target.closest && e.target.closest('.gcr-wtile');
      if (tile && S.matTips) showSiteTip(tile, tile.getAttribute('data-img'));
    });
    grid.addEventListener('mouseout', (e) => {
      if (!siteTip) return;
      const to = e.relatedTarget;
      if (to && siteTip.anchor.contains(to)) return;
      hideSiteTip();
    });
    scroll.addEventListener('scroll', hideSiteTip, { passive: true });
  }

  function emptyNote(scroll, text) {
    const e = document.createElement('div');
    e.className = 'gcr-empty';
    e.textContent = text;
    scroll.appendChild(e);
  }

  function renderWeekly(modal) {
    const result = gatherWeekly();
    const scroll = document.createElement('div');
    scroll.className = 'gcr-scroll';
    modal.appendChild(scroll);
    if (result.error) return emptyNote(scroll, result.error);
    const groups = (result.groups || []).filter(g => !matShortfallsOnly || g.total.net < 0);
    if (!groups.length) {
      return emptyNote(scroll, (result.groups || []).length
        ? 'No weekly bosses are short right now.'
        : 'No weekly boss materials are required by your active entries.');
    }
    // One card per boss: header (name + short/covered), a row of sidebar-style
    // tiles (have/need above the material image), and a small total line.
    // Weekly materials can't be crafted; spares matter for Dream Solvent, so
    // these tiles show the whole inventory count.
    const grid = document.createElement('div');
    grid.className = 'gcr-wgrid';
    const netCls = n => n < 0 ? 'gcr-neg' : n > 0 ? 'gcr-pos' : '';
    const fmt = n => n > 0 ? `+${n}` : String(n);
    let html = '';
    for (const g of groups) {
      const short = g.total.net < 0;
      const pill = short
        ? `<span class="gcr-wpill short">${-g.total.net} short</span>`
        : '<span class="gcr-wpill ok">✓ covered</span>';
      const tiles = g.rows.map(r => tileHtml({ name: r.name, img: r.img, shown: r.have, need: r.need, craft: 0, stars: 5 })).join('');
      html += `<div class="gcr-wboss${short ? '' : ' covered'}">` +
              `<div class="gcr-whead"><span class="gcr-wname">${escapeHtml(g.label)}</span>${pill}</div>` +
              `<div class="gcr-wtiles">${tiles}</div>` +
              `<div class="gcr-wtotal"><span>Have <b>${g.total.have}</b></span><span>Need <b>${g.total.need}</b></span>` +
              `<span>Net <b class="${netCls(g.total.net)}">${fmt(g.total.net)}</b></span></div></div>`;
    }
    grid.innerHTML = html;
    wireTiles(grid, scroll);
    scroll.appendChild(grid);
  }

  function renderMaterialTab(modal, tab) {
    const result = gatherMaterialTab(tab);
    const scroll = document.createElement('div');
    scroll.className = 'gcr-scroll';
    modal.appendChild(scroll);
    if (result.error) return emptyNote(scroll, result.error);
    const groups = result.groups.filter(g => (!matShortfallsOnly || !g.ok) &&
      (!tab.days || !matDayPairs.size || [...matDayPairs].some(d => (g.dayNums || []).includes(d))));
    if (!groups.length) {
      return emptyNote(scroll, !result.groups.length
        ? `None of your active entries need ${tab.label.toLowerCase()}.`
        : tab.days && matDayPairs.size
          ? `Nothing${matShortfallsOnly ? ' short' : ''} here is farmed on the chosen days.`
          : `No ${tab.label.toLowerCase()} are short right now.`);
    }
    const grid = document.createElement('div');
    // Weapon materials and gems come in fours: keep each family on one row.
    grid.className = 'gcr-wgrid' + (tab.key === 'weapon' || tab.key === 'gems' ? ' four' : '');
    let html = '', lastSection = null;
    for (const g of groups) {
      if (g.section && g.section !== lastSection) {
        html += `<div class="gcr-wsection">${escapeHtml(g.section)}</div>`;
        lastSection = g.section;
      }
      let pills = '';
      pills += g.ok ? '<span class="gcr-wpill ok">✓ covered</span>'
                    : `<span class="gcr-wpill short">${tab.tiered ? 'short' : `${g.rows.length - g.covered} short`}</span>`;
      // One line: a long domain name is cut with "…" so the days stay visible.
      const sub = g.days
        ? `<span class="gcr-wsub" title="${escapeHtml(`${g.where}${g.where ? ' · ' : ''}${g.daysFull}`)}">` +
          `${g.where ? `<span class="w">${escapeHtml(g.where)}</span><span class="d">·</span>` : ''}<span class="d">${g.days}</span></span>`
        : '';
      // Tiered families show each tier's shortfall under its tile, so the
      // footer is only needed once a family is covered.
      let total = '';
      if (tab.tiered) {
        if (g.ok) total = `<span class="gcr-wok">✓ Covered${g.crafted ? ' with crafting' : ''}</span>`;
      } else {
        total = `<span><b>${g.covered}</b> of <b>${g.rows.length}</b> covered</span>`;
      }
      const tiles = g.rows.map(r => tileHtml(r, { rarity: true, colour: true, shortLine: tab.tiered && !g.ok })).join('');
      html += `<div class="gcr-wboss${g.ok ? ' covered' : ''}">` +
              `<div class="gcr-whead"><span class="gcr-wname">${escapeHtml(g.label)}${sub}</span>${pills}</div>` +
              `<div class="gcr-wtiles">${tiles}</div>${total ? `<div class="gcr-wtotal">${total}</div>` : ''}</div>`;
    }
    grid.innerHTML = html;
    wireTiles(grid, scroll);
    scroll.appendChild(grid);
  }

  // ============================================================
  // Resin Plan (a tab of the Materials window)
  // ============================================================
  // Game data check (2026-12-09): these tables are copied from the site's
  // planner code, not the game. If the Resin Plan ever disagrees with the
  // "~N resin" on the cards, compare them with the site's current code.
  // Expected drops per run, copied from Genshin Center's own resin estimate
  // (the "~N resin" on each card), so the plan agrees with the cards:
  //  - talent / weapon domains: lowest-tier equivalents per run (a tier is
  //    worth 3 of the one below), by [domain level][highest tier needed - 2]
  //  - world bosses: boss materials per 40-resin claim, by world level
  const RP_TALENT = [[3.18, 3.18, 3.18], [2.55, 5.55, 5.55], [1.8, 7.8, 7.8], [2.2, 8.11, 10.18]];
  const RP_WEAPON = [[4.84, 4.84, 4.84, 4.84], [2.68, 8.68, 8.68, 8.68], [2.22, 10.56, 12.54, 12.54], [2.21, 9.41, 15.17, 17.06]];
  const RP_BOSS = [1.57, 1.65, 1.66, 1.87, 2, 2.19, 2.38, 2.55, 2.55, 3];
  //  - ley lines, by world level: character EXP per Blossom of Revelation run,
  //    Mora per Blossom of Wealth run
  const RP_LEY_EXP = [25000, 38500, 52500, 67500, 82500, 102500, 122500, 122500, 122500, 122500];
  const RP_LEY_MORA = [12000, 20000, 28000, 36000, 44000, 52000, 60000, 60000, 60000, 60000];
  const RP_KEY = 'gc-resin-plan-v1';
  const RP_CAP = 200;                 // Original Resin cap
  const RP_REGEN = 8 * 60 * 1000;     // one Original Resin every 8 minutes
  const RP_CONDENSED_MAX = 5;
  // Resin items: Condensed, Transient and Fragile Resin each pay for one
  // triple claim in a domain or at a ley line, and the game offers them in
  // that order (all Condensed, then Transient, then Fragile). World bosses
  // take Original Resin only, so Transient/Fragile get turned into 60
  // Original there.
  const RP_ITEMS = [['c', 'condensed', 'Condensed'], ['t', 'transient', 'Transient'], ['f', 'fragile', 'Fragile']];
  // The resin item the game would offer next, honouring Fragile's Keep switch.
  function rpNextItem(s) {
    for (const [k, key, name] of RP_ITEMS) {
      if (k === 'f' && !s.useFragile) continue;
      if (s[key] > 0) return { k, key, name };
    }
    return null;
  }
  // Recurring double-reward weeks. Each gives 3 doubled claims a day, paid
  // with Original Resin only (Transient/Fragile count once turned into
  // Original; Condensed never does). They run Monday 04:00 to the next
  // Monday 04:00 server time, so a chip picked mid-week ends that Monday.
  const RP_EVENTS = [
    { key: 'ley', label: 'Ley Line Overflow', kind: 'ley' },
    { key: 'abundance', label: 'Overflowing Abundance', kind: 'domain' },
    { key: 'favor', label: 'Overflowing Favor', kind: 'artifact' }
  ];
  const RP_EVENT_DOUBLES = 3;

  // Date of the current server day (after the 04:00 reset), as YYYY-MM-DD.
  function serverDayKey(plusDays) {
    let tz = 0;
    try { tz = parseInt(localStorage.getItem('tz') || '0', 10) || 0; } catch (e) { /* ignore */ }
    const off = [-9, -3, 4][tz] ?? -9;
    return new Date(Date.now() + off * 3600e3 + (plusDays || 0) * 864e5).toISOString().slice(0, 10);
  }

  function rpLoad() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem(RP_KEY) || '{}') || {}; } catch (e) { s = {}; }
    const num = (v, d) => (Number.isFinite(+v) && +v >= 0 ? Math.floor(+v) : d);
    const out = {
      original: num(s.original, 0), at: Number.isFinite(+s.at) ? +s.at : Date.now(),
      condensed: Math.min(RP_CONDENSED_MAX, num(s.condensed, 0)),
      transient: num(s.transient, 0), fragile: num(s.fragile, 0),
      useFragile: s.useFragile === true, first: s.first === 'condensed' ? 'condensed' : 'original',
      day: typeof s.day === 'string' ? s.day : '', log: Array.isArray(s.log) ? s.log : [],
      event: s.event && RP_EVENTS.some(e => e.key === s.event.key) && typeof s.event.until === 'string' ? s.event : null
    };
    // Ticks belong to one server day; a new day starts clean.
    const today = serverDayKey(0);
    if (out.day !== today) { out.day = today; out.log = []; }
    if (out.event && today >= out.event.until) out.event = null; // the week is over
    rpSettle(out);
    return out;
  }
  function rpSave(s) { try { localStorage.setItem(RP_KEY, JSON.stringify(s)); } catch (e) { /* ignore */ } }
  // The server day (YYYY-MM-DD) of the next Monday 04:00 reset: the end of
  // an event picked today.
  function rpEventUntil() {
    const wd = serverWeekday();
    return serverDayKey(((1 - wd + 7) % 7) || 7);
  }
  // Is the event on during plan day d (0 = today)?
  function rpEventOn(s, d) { return !!(s.event && serverDayKey(d) < s.event.until); }
  // Doubled claims already used today (20 resin each).
  function rpDoublesUsed(s) { return s.log.filter(e => e.dbl).reduce((n, e) => n + e.amount / 20, 0); }

  // Bring Original Resin up to date. It regenerates only while under the cap;
  // above it (after a refill) it waits until spending takes it back under.
  function rpSettle(s) {
    const now = Date.now();
    if (s.original >= RP_CAP) { s.at = now; return; }
    const gained = Math.floor((now - s.at) / RP_REGEN);
    if (gained <= 0) return;
    if (s.original + gained >= RP_CAP) { s.original = RP_CAP; s.at = now; } else { s.original += gained; s.at += gained * RP_REGEN; }
  }
  function rpFullIn(s) {
    if (s.original >= RP_CAP) return 'full';
    const ms = (RP_CAP - s.original) * RP_REGEN - (Date.now() - s.at);
    const h = Math.floor(ms / 3600e3), m = Math.ceil((ms % 3600e3) / 60e3);
    return `full in ${h ? `${h}h ` : ''}${m}m`;
  }

  // The planner's own options (world level, domain level, daily resin and
  // which activities count towards resin).
  function plannerOptions() {
    const h = SITE.hub('options', 'setOptions');
    return h ? h.options : null;
  }


  // Everything still to farm, per active card, in priority order.
  function gatherResinTasks() {
    const opt = plannerOptions();
    if (!opt) return { error: 'Could not read the planner’s options (world level, domain level, daily resin).' };
    const list = document.querySelector('[class*="Farm_itemList"]');
    if (!list) return { error: 'The planner list isn’t on the page.' };
    refreshLiveProps();
    const db = fullMaterialDb();
    const names = materialNames();
    const wl = Math.max(0, Math.min(9, +opt.worldLevel || 0));
    const dl = Math.max(0, Math.min(3, +opt.domainLevel || 0));
    const cards = [];
    for (const w of list.querySelectorAll('[class*="ItemPanel_itemWrapper"]')) {
      const p = findItemProps(w);
      if (!p || typeof p.index !== 'number') continue;
      const nameEl = w.querySelector('[class*="ItemPanel_itemName"] p');
      cards.push({ p, w, name: nameEl ? nameEl.textContent.trim() : (w.innerText || '').split('\n')[0] });
    }
    cards.sort((a, b) => a.p.index - b.p.index);
    const ents = [];
    for (const { p, w, name } of cards) {
      if (p.paused || !Array.isArray(p.materials)) continue;
      const acq = Array.isArray(p.acquiredMaterials) ? p.acquiredMaterials : [];
      const fams = {};
      let boss = null;
      p.materials.forEach((m, i) => {
        const mat = m && m.material;
        if (!mat || isUnknownMat(mat.id)) return;
        const a = Array.isArray(acq[i]) ? acq[i] : [0, 0];
        const rem = m.amount - (+a[0] || 0) - (+a[1] || 0);
        if (!(rem > 0)) return;
        const full = db[mat.id] || mat;
        if ((mat.filter === 8 || mat.filter === 5) && opt.resinDomains) {
          const f = fams[full.family] || (fams[full.family] = { units: 0, max: 0, top: null, m: full, weapon: mat.filter === 5 });
          f.units += Math.pow(3, mat.stars - 2) * rem;
          if (mat.stars > f.max) { f.max = mat.stars; f.top = full; }
        }
        if (mat.filter === 6 && opt.resinBoss) boss = { m: full, rem };
      });
      const tasks = [];
      for (const f of Object.values(fams)) {
        const per = (f.weapon ? RP_WEAPON : RP_TALENT)[dl][Math.max(0, f.max - 2)] || 1;
        tasks.push({
          key: `d:${p.index}:${f.m.family}`, kind: 'domain', who: name,
          label: names[f.m.subcategory] || String(f.m.subcategory),
          sub: f.weapon ? 'Weapon materials' : 'Talent books',
          where: names[(f.m.source || [])[0]] || '', days: Array.isArray(f.m.days) ? f.m.days : [],
          img: (f.top || f.m).img, dlgImg: (f.top || f.m).img, dlgName: matLabel(f.top || f.m, names),
          stars: f.max, left: Math.ceil(f.units / per)
        });
      }
      // Ley lines, counted the way the site's own resin estimate counts them:
      // requiredExpAndMora = [EXP, Mora, Mora covered, ..., EXP still needed].
      const rq = Array.isArray(p.requiredExpAndMora) ? p.requiredExpAndMora : null;
      if (rq && opt.resinExpBooks && p.type === 0 && +rq[6] > 0) {
        tasks.push({
          key: `l:${p.index}:exp`, kind: 'ley', who: name, label: 'Blossom of Revelation', sub: 'Character EXP',
          img: 'HerosWit', dlgImg: 'HerosWit', dlgName: 'Hero’s Wit', stars: 4,
          left: Math.ceil(+rq[6] / RP_LEY_EXP[wl])
        });
      }
      if (rq && opt.resinMora && (+rq[1] - (+rq[2] || 0)) > 0) {
        tasks.push({
          key: `l:${p.index}:mora`, kind: 'ley', who: name, label: 'Blossom of Wealth', sub: 'Mora',
          img: 'Mora', dlgImg: 'Mora', dlgName: 'Mora', stars: 3,
          left: Math.ceil((+rq[1] - (+rq[2] || 0)) / RP_LEY_MORA[wl])
        });
      }
      if (boss) {
        const src = (names[(boss.m.source || [])[0]] || '').replace(/^(Dropped by )?(Lv\. ?\d+\+ )?/, '');
        tasks.push({
          key: `b:${p.index}:${boss.m.id}`, kind: 'boss', who: name, label: src || matLabel(boss.m, names),
          sub: 'World boss', img: boss.m.img, dlgImg: boss.m.img, dlgName: matLabel(boss.m, names),
          stars: boss.m.stars || 4, left: Math.ceil(boss.rem / RP_BOSS[wl])
        });
      }
      // Artifact domains (option): unfinished artifact goals share leftover resin.
      if (S.matResinArtifacts && window.__gcArtifacts && typeof window.__gcArtifacts.activeBuild === 'function') {
        const key = w.getAttribute('data-gc-art-key');
        const b = key ? window.__gcArtifacts.activeBuild(key) : null;
        if (b && b.sets && b.sets.a) {
          const done = ['flower', 'plume', 'sands', 'goblet', 'circlet'].filter(k => b.done && b.done[k]).length;
          if (done < 5) {
            tasks.push({
              key: `a:${key}`, kind: 'artifact', who: name, artKey: key,
              label: b.sets.mode === '2+2' ? `${b.sets.a} / ${b.sets.b || '?'}` : b.sets.a,
              sub: `Artifacts · ${done}/5 done`, img: null, stars: 5, left: Infinity
            });
          }
        }
      }
      if (tasks.length) ents.push({ name, tasks });
    }
    // Overflowing Favor with no artifact goals to point at: a plain row.
    const favorTask = { key: 'a:event', kind: 'artifact', who: '', artKey: null, label: 'Artifact domain',
      sub: 'Artifacts', img: null, stars: 5, left: Infinity };
    const leyTask = { key: 'l:event', kind: 'ley', who: '', label: 'Ley Line Outcrop',
      sub: 'Blossom of Revelation or Wealth', img: null, glyph: '✦', stars: 4, left: Infinity };
    return { ents, wl, dl, daily: Math.max(0, +opt.dailyResin || 180), favorTask, leyTask };
  }

  // Seven server days. Strict priority: each day, the top entry's open
  // domains first, otherwise its world boss; leftover passes down the list.
  // Artifact domains (if on) take whatever is left at the end of the day.
  // Condensed Resin only works in domains; world bosses take Original only.
  function planResin(data, s) {
    const today = serverWeekday();
    const days = [];
    for (let d = 0; d < 7; d++) {
      const wd = (today + d) % 7;
      const pool = d === 0
        ? { o: s.original, c: s.condensed, t: s.transient, f: s.useFragile ? s.fragile : 0 }
        : { o: data.daily, c: 0, t: 0, f: 0 };
      const start = Object.assign({}, pool);
      const rows = [];
      const items = () => pool.c + pool.t + pool.f;
      // One resin item, in the game's order.
      const takeItem = (rec) => { const k = pool.c ? 'c' : pool.t ? 't' : 'f'; pool[k] -= 1; rec[k] += 1; };
      // Turn Transient (then Fragile) into 60 Original until `need` is met.
      const convertFor = (need, rec) => {
        while (pool.o < need && (pool.t || pool.f)) {
          const k = pool.t ? 't' : 'f';
          pool[k] -= 1; pool.o += 60; rec.cv[k] += 1;
        }
      };
      const claimDomain = (t, max) => {
        // Returns { runs, o, c, t, f } taken for up to `max` runs.
        let need = max;
        const rec = { o: 0, c: 0, t: 0, f: 0 };
        const useI = () => { const k = Math.min(items(), Math.floor(need / 3)); for (let i = 0; i < k; i++) takeItem(rec); need -= 3 * k; };
        const useO = () => { const k = Math.min(Math.floor(pool.o / 20), need); rec.o += k; pool.o -= 20 * k; need -= k; };
        if (s.first === 'condensed' && d === 0) { useI(); useO(); } else { useO(); useI(); }
        if (need > 0 && need < 3 && items() > 0) { takeItem(rec); need = 0; } // last 1-2 runs on a resin item
        return Object.assign(rec, { runs: max - Math.max(0, need) });
      };
      const room = () => pool.o >= 20 || items() > 0;
      const row = (t, r, extra) => rows.push(Object.assign({ t, runs: r.runs, o: r.o, c: r.c, tr: r.t, fr: r.f }, extra || {}));
      // Event week: the doubled claims come first, Original Resin only, to
      // the highest-priority entries that can use them.
      if (rpEventOn(s, d)) {
        const ev = RP_EVENTS.find(x => x.key === s.event.key);
        let dbl = Math.max(0, RP_EVENT_DOUBLES - (d === 0 ? rpDoublesUsed(s) : 0));
        const fits = (t) => t.kind === ev.kind && t.left > 0 &&
          (t.kind !== 'domain' || wd === 0 || t.days.includes(wd));
        const cands = [];
        for (const e of data.ents) cands.push(...e.tasks.filter(fits));
        // Ley lines and artifacts also get a plain row, so every doubled
        // reward is planned even when nothing tracked needs it.
        if (ev.kind === 'artifact') cands.push(data.favorTask);
        if (ev.kind === 'ley') cands.push(data.leyTask);
        for (const t of cands) {
          if (dbl <= 0) break;
          const cv = { t: 0, f: 0 };
          const want = Math.min(dbl, Math.ceil(t.left / 2));
          convertFor(20 * want, { cv });
          const n = Math.min(want, Math.floor(pool.o / 20));
          if (n <= 0) continue;
          dbl -= n; pool.o -= 20 * n;
          if (t.left !== Infinity) t.left = Math.max(0, t.left - 2 * n);
          rows.push({ t, runs: n, o: n, c: 0, tr: 0, fr: 0, dbl: true, cv });
        }
      }
      for (const e of data.ents) {
        if (!room()) break;
        const open = e.tasks.filter(t => t.kind === 'domain' && t.left > 0 && (wd === 0 || t.days.includes(wd)));
        if (open.length) {
          for (const t of open) {
            if (!room()) break;
            const r = claimDomain(t, t.left);
            if (r.runs <= 0) continue;
            t.left -= r.runs;
            row(t, r);
          }
        } else {
          // No domain of theirs open today: world boss (Original only, so
          // Transient/Fragile get converted), then ley lines.
          for (const t of e.tasks.filter(x => x.kind === 'boss' && x.left > 0)) {
            const cv = { t: 0, f: 0 };
            convertFor(40 * t.left, { cv });
            const n = Math.min(t.left, Math.floor(pool.o / 40));
            if (n <= 0) continue;
            t.left -= n; pool.o -= 40 * n;
            rows.push({ t, runs: n, o: n * 2, c: 0, tr: 0, fr: 0, cv });
          }
          for (const t of e.tasks.filter(x => x.kind === 'ley' && x.left > 0)) {
            if (!room()) break;
            const r = claimDomain(t, t.left);
            if (r.runs <= 0) continue;
            t.left -= r.runs;
            row(t, r);
          }
        }
      }
      // Artifacts: leftover, top priority first.
      for (const e of data.ents) {
        if (!room()) break;
        for (const t of e.tasks.filter(x => x.kind === 'artifact')) {
          if (!room()) break;
          const r = claimDomain(t, Math.floor(pool.o / 20) + items() * 3);
          if (r.runs > 0) row(t, r);
        }
      }
      const itemsAt = (x) => x.c + x.t + x.f;
      days.push({ d, wd, rows, start, ev: rpEventOn(s, d), used: (start.o - pool.o) + 60 * (itemsAt(start) - itemsAt(pool)),
        budget: start.o + 60 * itemsAt(start) });
    }
    return days;
  }

  let rpNotice = null;
  function rpSpend(task, how) {
    const s = rpLoad();
    let claims = 1, pool = 'o', amount = 20;
    if (how === 'o40') { claims = 2; amount = 40; }
    if (how === 'item') {
      const it = rpNextItem(s);
      if (!it) { rpNotice = s.fragile > 0 ? 'No Condensed or Transient Resin left (Fragile is set to Keep).' : 'No Condensed, Transient or Fragile Resin left.'; renderMaterials(); return; }
      claims = 3; pool = it.k; amount = 1;
    }
    if (task.kind === 'boss') { claims = 1; pool = 'o'; amount = 40; }
    // Event-doubled claims: 20 resin = 1 bonus (2 claims' worth), 40 = 2.
    const dbl = how === 'e20' || how === 'e40';
    if (dbl) {
      amount = how === 'e40' ? 40 : 20; claims = amount / 10;
      const left = RP_EVENT_DOUBLES - rpDoublesUsed(s);
      if (amount / 20 > left) { rpNotice = left ? `Only ${left} doubled reward left today.` : 'No doubled rewards left today.'; renderMaterials(); return; }
    }
    if (pool !== 'o') {
      s[RP_ITEMS.find(x => x[0] === pool)[1]] -= 1;
    } else {
      const wasFull = s.original >= RP_CAP;
      while (s.original < amount && s.transient > 0) { s.transient -= 1; s.original += 60; }
      while (s.original < amount && s.useFragile && s.fragile > 0) { s.fragile -= 1; s.original += 60; }
      if (s.original < amount) { rpNotice = `Not enough resin: this needs ${amount}.`; rpSave(s); renderMaterials(); return; }
      s.original -= amount;
      if (wasFull && s.original < RP_CAP) s.at = Date.now();
    }
    s.log.push(dbl ? { task: task.key, pool, amount, claims, dbl: true } : { task: task.key, pool, amount, claims });
    rpSave(s);
    rpNotice = null;
    renderMaterials();
    // Open the item box so the drops can be added straight away.
    if (task.kind === 'artifact') {
      if (task.artKey && window.__gcArtifacts && typeof window.__gcArtifacts.open === 'function') window.__gcArtifacts.open(task.artKey);
    } else if (task.dlgImg) {
      openMaterialDialog(task.dlgImg, task.dlgName);
    }
  }
  function rpUndo(task, dbl) {
    const s = rpLoad();
    for (let i = s.log.length - 1; i >= 0; i--) {
      const e = s.log[i];
      if (e.task !== task.key || !e.dbl !== !dbl) continue;
      if (e.pool === 'c') s.condensed = Math.min(RP_CONDENSED_MAX, s.condensed + 1);
      else if (e.pool === 't') s.transient += 1;
      else if (e.pool === 'f') s.fragile += 1;
      else s.original += e.amount;
      s.log.splice(i, 1);
      break;
    }
    rpSave(s);
    renderMaterials();
  }

  function renderResinPlan(modal) {
    const scroll = document.createElement('div');
    scroll.className = 'gcr-scroll';
    modal.appendChild(scroll);
    const s = rpLoad();
    rpSave(s);

    // ---- counter ----
    const bar = document.createElement('div');
    bar.className = 'rp-counter';
    const field = (label, key, max, extra) => {
      const w = document.createElement('span');
      w.className = 'rp-res';
      if (key === 'original') {
        const i = document.createElement('i');
        i.className = 'rp-icon';
        w.appendChild(i);
      }
      w.appendChild(document.createTextNode(label));
      const inp = document.createElement('input');
      inp.type = 'number';
      inp.min = '0';
      if (max) inp.max = String(max);
      inp.value = String(s[key]);
      inp.setAttribute('data-rp', key);
      inp.addEventListener('focus', () => inp.select());
      inp.addEventListener('keyup', (e) => { if (e.key === 'Enter') inp.blur(); });
      inp.addEventListener('change', () => {
        const t = rpLoad();
        let v = Math.max(0, Math.floor(+inp.value || 0));
        if (key === 'condensed') v = Math.min(RP_CONDENSED_MAX, v);
        t[key] = v;
        if (key === 'original') t.at = Date.now();
        rpSave(t);
        renderMaterials();
      });
      w.appendChild(inp);
      if (max) { const m = document.createElement('span'); m.className = 'rp-max'; m.textContent = `/ ${max}`; w.appendChild(m); }
      if (extra) w.appendChild(extra);
      return w;
    };
    const fullIn = document.createElement('small');
    fullIn.className = 'rp-full';
    fullIn.textContent = `+1 every 8 min · ${rpFullIn(s)}`;
    // Conversions, as in game: 60 Original -> 1 Condensed (max 5);
    // Transient or Fragile Resin -> 60 Original (may go above 200).
    const convert = (label, title, can, fn) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'rp-conv';
      b.textContent = label;
      b.title = title;
      b.disabled = !can;
      b.addEventListener('click', () => {
        const t = rpLoad();
        const wasFull = t.original >= RP_CAP;
        fn(t);
        // Below the cap again: regeneration starts from now.
        if (wasFull && t.original < RP_CAP) t.at = Date.now();
        rpSave(t);
        renderMaterials();
      });
      return b;
    };
    const both = (...nodes) => { const w = document.createElement('span'); w.className = 'rp-extra'; nodes.forEach(n => w.appendChild(n)); return w; };
    bar.appendChild(field('Original', 'original', RP_CAP, fullIn));
    bar.appendChild(field('Condensed', 'condensed', RP_CONDENSED_MAX,
      convert('＋ Make', s.condensed >= RP_CONDENSED_MAX ? 'Condensed Resin is full (5)' : s.original < 60 ? 'Needs 60 Original Resin' : 'Make 1 Condensed Resin from 60 Original Resin',
        s.original >= 60 && s.condensed < RP_CONDENSED_MAX, (t) => { t.original -= 60; t.condensed += 1; })));
    bar.appendChild(field('Transient', 'transient', null,
      convert('Use +60', s.transient > 0 ? 'Use 1 Transient Resin: +60 Original Resin' : 'No Transient Resin',
        s.transient > 0, (t) => { t.transient -= 1; t.original += 60; })));
    const seg = (choices, value, onPick, disabledTitle) => {
      const g = document.createElement('span');
      g.className = 'rp-seg';
      for (const [v, text, off] of choices) {
        const b = document.createElement('b');
        b.textContent = text;
        if (v === value) b.className = 'on';
        if (off) { b.classList.add('off'); b.title = disabledTitle || ''; } else b.addEventListener('click', () => onPick(v));
        g.appendChild(b);
      }
      return g;
    };
    const setOpt = (k, v) => { const t = rpLoad(); t[k] = v; rpSave(t); renderMaterials(); };
    bar.appendChild(field('Fragile', 'fragile', null, both(
      convert('Use +60', s.fragile > 0 ? 'Use 1 Fragile Resin: +60 Original Resin' : 'No Fragile Resin',
        s.fragile > 0, (t) => { t.fragile -= 1; t.original += 60; }),
      seg([[true, 'Plan it'], [false, 'Keep']], s.useFragile, (v) => setOpt('useFragile', v)))));
    const first = document.createElement('span');
    first.className = 'rp-res';
    first.appendChild(document.createTextNode('Spend first'));
    first.appendChild(seg([['original', 'Original'], ['condensed', 'Resin items']], s.first, (v) => setOpt('first', v)));
    first.title = 'Resin items: Condensed, then Transient, then Fragile (if set to Plan it), one triple claim each';
    bar.appendChild(first);
    const order = document.createElement('span');
    order.className = 'rp-res';
    order.appendChild(document.createTextNode('Order'));
    order.appendChild(seg([['priority', 'Priority'], ['spread', 'Spread', true]], 'priority', () => {},
      'Coming later: share each day’s resin across entries'));
    bar.appendChild(order);
    scroll.appendChild(bar);

    // Double-reward week: pick it once; it runs to the next Monday reset.
    const evBar = document.createElement('div');
    evBar.className = 'rp-events';
    evBar.appendChild(document.createTextNode('Event'));
    const chips = document.createElement('span');
    chips.className = 'rp-chips';
    for (const ev of [{ key: null, label: 'None' }, ...RP_EVENTS]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = ev.label;
      if ((s.event ? s.event.key : null) === ev.key) b.className = 'on';
      b.addEventListener('click', () => {
        const t = rpLoad();
        t.event = ev.key ? { key: ev.key, until: rpEventUntil() } : null;
        rpSave(t);
        renderMaterials();
      });
      chips.appendChild(b);
    }
    evBar.appendChild(chips);
    if (s.event) {
      const end = new Date(s.event.until + 'T12:00:00Z').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
      const left = Math.max(0, RP_EVENT_DOUBLES - rpDoublesUsed(s));
      const info = document.createElement('small');
      info.textContent = `Doubled today: ${left}/${RP_EVENT_DOUBLES} left · ends ${end}, 04:00 server`;
      evBar.appendChild(info);
    }
    scroll.appendChild(evBar);
    if (rpNotice) {
      const n = document.createElement('div');
      n.className = 'rp-notice';
      n.textContent = rpNotice;
      scroll.appendChild(n);
    }

    // ---- plan ----
    const data = gatherResinTasks();
    if (data.error) return emptyNote(scroll, data.error);
    const days = planResin(data, s);
    // Ticks done today, per task (claims and how many ticks).
    const done = {};
    const dkey = (k, dbl) => (dbl ? `${k}#x2` : k);
    for (const e of s.log) {
      const k = dkey(e.task, e.dbl);
      const x = done[k] || (done[k] = { claims: 0, ticks: 0 });
      x.claims += e.claims; x.ticks++;
    }
    const allTasks = new Map();
    for (const e of data.ents) for (const t of e.tasks) allTasks.set(t.key, t);
    allTasks.set(data.favorTask.key, data.favorTask);
    allTasks.set(data.leyTask.key, data.leyTask);

    const grid = document.createElement('div');
    grid.className = 'rp-days';
    for (const day of days) {
      const card = document.createElement('div');
      card.className = 'gcr-wboss rp-day' + (day.d === 0 ? ' today' : '');
      const date = new Date(serverDayKey(day.d) + 'T12:00:00Z');
      const { used, budget } = day;
      card.innerHTML = `<div class="gcr-whead"><span class="gcr-wname">${DAY_NAMES[day.wd]}${day.d === 0 ? ' · Today' : ''}` +
        `<span class="rp-date">${date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })}</span>` +
        `${day.ev ? '<span class="rp-x2" title="Double-reward event">×2</span>' : ''}</span>` +
        `<span class="gcr-wpill ${budget - used < 20 ? 'ok' : 'short'}">${used} / ${budget}</span></div>`;
      const rowsEl = document.createElement('div');
      rowsEl.className = 'rp-rows';
      const rows = day.rows.slice();
      // Today: also list tasks ticked today that have nothing more planned.
      if (day.d === 0) {
        for (const k of Object.keys(done)) {
          const dbl = k.endsWith('#x2');
          const base = dbl ? k.slice(0, -3) : k;
          if (rows.some(r => r.t.key === base && !r.dbl === !dbl)) continue;
          const t = allTasks.get(base);
          if (t) rows.push({ t, runs: 0, o: 0, c: 0, dbl });
        }
      }
      for (const r of rows) rowsEl.appendChild(resinRow(r, day.d === 0 ? done[dkey(r.t.key, r.dbl)] : null, day.d === 0));
      if (!rows.length) rowsEl.innerHTML = '<div class="rp-empty">Nothing to farm</div>';
      card.appendChild(rowsEl);
      grid.appendChild(card);
    }
    scroll.appendChild(grid);
    if (!data.ents.length) emptyNote(scroll, 'Nothing left to farm with resin for your active entries (with your “Average Estimated Resin” choices).');
  }

  function resinRow(r, doneToday, isToday) {
    const t = r.t;
    const row = document.createElement('div');
    row.className = 'rp-row';
    const ic = document.createElement('i');
    if (t.img) {
      ic.style.backgroundImage = `url('/images/mats/${t.img}.png'), linear-gradient(160deg, ${RARITY_BG[t.stars] || RARITY_BG[4]})`;
    } else {
      ic.className = 'rp-art';
      ic.textContent = t.glyph || '✿';
    }
    row.appendChild(ic);
    const mid = document.createElement('div');
    const title = t.kind === 'domain' ? `${t.label}${t.where ? ` · ${t.where}` : ''}` : t.label;
    const sub = `${t.sub}${t.who ? ` · ${t.who}` : ''}` + (t.kind === 'domain' && t.days.length
      ? ` · ${t.days.filter(d => d !== 0).map(d => DAY_NAMES[d]).join('/')}` : '');
    mid.innerHTML = `<div class="t">${escapeHtml(title)}</div><div class="s">${escapeHtml(sub)}</div>`;
    row.appendChild(mid);
    const right = document.createElement('div');
    right.className = 'r';
    const conv = r.cv && (r.cv.t || r.cv.f)
      ? ` (${[r.cv.t ? `${r.cv.t} Transient` : '', r.cv.f ? `${r.cv.f} Fragile` : ''].filter(Boolean).join(' + ')} → Original)` : '';
    const cost = (t.kind === 'boss' ? `${r.runs * 40} resin`
      : [r.c ? `${r.c} Condensed` : '', r.tr ? `${r.tr} Transient` : '', r.fr ? `${r.fr} Fragile` : '',
        r.o ? `${r.o * 20} resin` : ''].filter(Boolean).join(' + ')) + conv;
    const doneTxt = doneToday ? `<span class="rp-done">✓ ${doneToday.claims} done</span>` : '';
    right.innerHTML = `${r.dbl ? '<span class="rp-x2">Doubled</span>' : ''}${r.runs ? `×${r.runs}` : ''}${doneTxt}<small>${escapeHtml(cost)}</small>`;
    if (r.dbl) row.classList.add('dbl');
    if (isToday) {
      const ticks = document.createElement('div');
      ticks.className = 'rp-ticks';
      const btn = (text, title, fn) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = text;
        b.title = title;
        b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
        ticks.appendChild(b);
      };
      if (r.dbl) {
        // Event claims: Original Resin only, no Condensed.
        btn('✓×1', '20 Original Resin · doubled (uses 1 of today’s 3)', () => rpSpend(t, 'e20'));
        btn('✓×2', '40 Original Resin · doubled (uses 2 of today’s 3)', () => rpSpend(t, 'e40'));
      } else if (t.kind === 'boss') {
        btn('✓', 'Claim with 40 Original Resin', () => rpSpend(t, 'o40'));
      } else {
        btn('✓×1', '20 Original Resin', () => rpSpend(t, 'o20'));
        btn('✓×2', '40 Original Resin (double rewards)', () => rpSpend(t, 'o40'));
        const rs = rpLoad(), it = rpNextItem(rs);
        btn('✓×3', it ? `1 ${it.name} Resin (triple rewards)`
          : rs.fragile > 0 ? 'No Condensed or Transient Resin (Fragile is set to Keep)' : 'No Condensed, Transient or Fragile Resin to use', () => rpSpend(t, 'item'));
      }
      if (doneToday) btn('↶', 'Undo the last tick and refund it', () => rpUndo(t, r.dbl));
      right.appendChild(ticks);
    }
    row.appendChild(right);
    return row;
  }

  // Keep the Original count and "full in" ticking while the tab is open.
  CLOCK.every(30000, function resinCounter() {
    if (!matOverlay || matTab !== 'resin') return;
    const inp = matOverlay.querySelector('input[data-rp="original"]');
    if (!inp || document.activeElement === inp) return;
    const s = rpLoad();
    if (String(s.original) !== inp.value) { rpSave(s); inp.value = String(s.original); }
    const f = matOverlay.querySelector('.rp-full');
    if (f) f.textContent = `+1 every 8 min · ${rpFullIn(s)}`;
  });

  // ============================================================
  // Craft for this character (⚗ on each card)
  // ============================================================
  // The ascend window crafts as part of levelling up. This does only the
  // crafting part, without changing levels: it uses the planner's own
  // per-card allocation (acquiredMaterials[i] = [from inventory, from
  // crafting]), so it crafts exactly what the card already counts as
  // "crafted", then writes the inventory change (lower tiers out, crafted
  // tier in, Mora out, any crafting-bonus extras in).
  const CRAFT_FILTERS = new Set([2, 3, 5, 7, 8]); // common, elite, weapon, gems, talent books
  const CRAFT_UNDO_KEY = 'gc-craft-undo-v1';
  let craftPane = null;

  function plannerHub() {
    return SITE.hub('inventory', 'materials', 'setInventory');
  }


  // Every active card's props, keyed by selection index.
  function liveCards() {
    const list = document.querySelector('[class*="Farm_itemList"]');
    const out = new Map();
    if (!list) return out;
    refreshLiveProps();
    for (const w of list.querySelectorAll('[class*="ItemPanel_itemWrapper"]')) {
      const p = findItemProps(w);
      if (p && typeof p.index === 'number') out.set(p.index, { p, w });
    }
    return out;
  }

  // What to craft for one card. Returns { families: [{ tiers: [{ id, mat,
  // craft, delta }] }], delta: {id: +/-n}, mora, name } or { error }.
  function craftPlan(index) {
    const hub = plannerHub();
    if (!hub) return { error: 'Could not reach the planner’s data.' };
    const cards = liveCards();
    const me = cards.get(index);
    if (!me) return { error: 'That card isn’t on the page.' };
    const mats = hub.materials;
    const inv = hub.inventory || {};
    // Inventory already handed to other cards stays theirs.
    const allocOthers = {};
    for (const [i, { p }] of cards) {
      if (i === index || p.paused || !Array.isArray(p.materials)) continue;
      const acq = Array.isArray(p.acquiredMaterials) ? p.acquiredMaterials : [];
      p.materials.forEach((m, k) => {
        const id = m && m.material && m.material.id;
        if (id) allocOthers[id] = (allocOthers[id] || 0) + (+(acq[k] || [])[0] || 0);
      });
    }
    const p = me.p;
    const acq = Array.isArray(p.acquiredMaterials) ? p.acquiredMaterials : [];
    const fromInv = {}, crafted = {};
    (p.materials || []).forEach((m, k) => {
      const id = m && m.material && m.material.id;
      if (!id) return;
      fromInv[id] = (fromInv[id] || 0) + (+(acq[k] || [])[0] || 0);
      crafted[id] = (crafted[id] || 0) + (+(acq[k] || [])[1] || 0);
    });
    const done = new Set();
    const families = [];
    const delta = {};
    let mora = 0;
    for (const id of Object.keys(crafted)) {
      const m0 = mats[id];
      if (!m0 || !CRAFT_FILTERS.has(m0.filter) || +id >= 99980 || done.has(m0.family)) continue;
      done.add(m0.family);
      // The family's tiers, lowest first, by the site's prev/next links.
      let low = m0;
      for (let g = 0; g < 6 && low.prev && mats[low.prev]; g++) low = mats[low.prev];
      const tiers = [];
      for (let m = low, g = 0; m && g < 6; m = m.next ? mats[m.next] : null, g++) tiers.push(m);
      if (!tiers.some(t => crafted[t.id] > 0)) continue;
      // Top-down: craft what the card counts as crafted at each tier, plus
      // whatever the tier above needs that this tier's free stock can't give.
      let demand = 0;
      const rows = [];
      for (let i = tiers.length - 1; i >= 0; i--) {
        const t = tiers[i];
        const free = Math.max(0, (inv[t.id] || 0) - (allocOthers[t.id] || 0) - (fromInv[t.id] || 0));
        let total = (crafted[t.id] || 0) + Math.max(0, demand - free);
        if (i === 0) total = 0; // the lowest tier can't be crafted
        rows.unshift({ id: t.id, mat: t, craft: total, consumed: demand });
        demand = 3 * total;
      }
      const lowest = rows[0];
      const freeLow = Math.max(0, (inv[lowest.id] || 0) - (allocOthers[lowest.id] || 0) - (fromInv[lowest.id] || 0));
      if (lowest.consumed > freeLow) return { error: `Not enough ${matLabel(lowest.mat, materialNames())} to craft this.` };
      for (const r of rows) {
        r.delta = r.craft - r.consumed;
        if (r.delta) delta[r.id] = (delta[r.id] || 0) + r.delta;
        mora += r.craft * (+r.mat.cost || 0);
      }
      families.push({ family: m0.family, tiers: rows });
    }
    const ignoreMora = !!(hub.options && hub.options.ignoreMora);
    const nameEl = me.w.querySelector('[class*="ItemPanel_itemName"] p');
    return { hub, index, families, delta, mora: ignoreMora ? 0 : mora, ignoreMora,
             name: nameEl ? nameEl.textContent.trim() : 'this entry' };
  }

  // Per-card amount still missing, to spot cards whose coverage drops.
  function remainingByCard() {
    const out = {};
    for (const [i, { p, w }] of liveCards()) {
      if (p.paused || !Array.isArray(p.materials)) continue;
      const acq = Array.isArray(p.acquiredMaterials) ? p.acquiredMaterials : [];
      let rem = 0;
      p.materials.forEach((m, k) => {
        if (!m || !m.material || m.material.id === 10000 || m.material.filter === 1) return;
        const a = acq[k] || [0, 0];
        rem += Math.max(0, m.amount - (+a[0] || 0) - (+a[1] || 0));
      });
      const nameEl = w.querySelector('[class*="ItemPanel_itemName"] p');
      out[i] = { rem, name: nameEl ? nameEl.textContent.trim() : `#${i}` };
    }
    return out;
  }

  function craftToast(msg, bad) { notify(msg, bad); }

  function writeInventory(hub, changes) {
    const before = hub.inventory || {};
    const next = Object.assign({}, before);
    for (const [id, v] of Object.entries(changes)) next[id] = Math.max(0, Math.round(v));
    // Integrity: nothing but the named materials may differ.
    for (const k of new Set([...Object.keys(before), ...Object.keys(next)])) {
      if (k in changes) continue;
      if ((before[k] || 0) !== (next[k] || 0)) return 'integrity check failed';
    }
    hub.setInventory(next, true);
    return null;
  }

  function applyCraft() {
    if (!craftPane) return;
    const shown = craftPane.plan;
    const again = craftPlan(shown.index);
    if (again.error) { craftPane.error = again.error; renderCraftPane(); return; }
    if (JSON.stringify(again.delta) !== JSON.stringify(shown.delta) || again.mora !== shown.mora) {
      craftPane.plan = again;
      craftPane.error = 'The planner changed while this was open. Check the list and apply again.';
      renderCraftPane();
      return;
    }
    const inv = again.hub.inventory || {};
    if (!again.ignoreMora && (inv[10000] || 0) < again.mora) {
      craftPane.error = `Not enough Mora: crafting costs ${again.mora.toLocaleString()}.`;
      renderCraftPane();
      return;
    }
    const changes = {};
    const add = (id, n) => { if (!n) return; changes[id] = (id in changes ? changes[id] : (inv[id] || 0)) + n; };
    for (const [id, d] of Object.entries(again.delta)) add(id, d);
    for (const [id, n] of Object.entries(craftPane.bonus)) add(id, n);
    if (again.mora) add(10000, -again.mora);
    const beforeVals = {};
    for (const id of Object.keys(changes)) beforeVals[id] = inv[id] || 0;
    const remBefore = remainingByCard();
    const err = writeInventory(again.hub, changes);
    if (err) { craftPane.error = `Aborted — ${err}. Nothing was changed.`; renderCraftPane(); return; }
    try {
      localStorage.setItem(CRAFT_UNDO_KEY, JSON.stringify({ at: Date.now(), name: again.name, before: beforeVals, after: changes }));
    } catch (e) { /* ignore */ }
    const name = again.name;
    closeCraftPane();
    // After the planner re-allocates, say if anyone else lost coverage.
    setTimeout(() => {
      const remAfter = remainingByCard();
      const worse = Object.keys(remAfter).filter(i => +i !== shown.index && remBefore[i] && remAfter[i].rem > remBefore[i].rem)
        .map(i => remAfter[i].name);
      craftToast(`Crafted for ${name}.` + (worse.length ? ` Now short on something: ${worse.join(', ')}.` : '') +
        ' Undo from ☰ Toolkit → Undo crafting.', worse.length > 0);
    }, 900);
  }

  function craftUndoRecord() {
    try {
      const u = JSON.parse(localStorage.getItem(CRAFT_UNDO_KEY) || 'null');
      return u && u.before && u.after ? u : null;
    } catch (e) { return null; }
  }
  function undoCraft() {
    const u = craftUndoRecord();
    if (!u) { craftToast('No crafting to undo.'); return; }
    const hub = plannerHub();
    if (!hub) { craftToast('Could not reach the planner’s data. Nothing was done.', true); return; }
    const inv = hub.inventory || {};
    const changes = {};
    let edited = 0;
    for (const [id, after] of Object.entries(u.after)) {
      if ((inv[id] || 0) !== Math.max(0, Math.round(after))) { edited++; continue; }
      changes[id] = u.before[id] || 0;
    }
    if (!Object.keys(changes).length) { craftToast('Nothing to undo: those amounts were changed since.'); return; }
    const err = writeInventory(hub, changes);
    if (err) { craftToast(`Aborted — ${err}. Nothing was changed.`, true); return; }
    try { localStorage.removeItem(CRAFT_UNDO_KEY); } catch (e) { /* ignore */ }
    craftToast(`Undid crafting for ${u.name}.` + (edited ? ` (${edited} amount${edited === 1 ? '' : 's'} changed since, left as is)` : ''));
  }

  function renderCraftPane() {
    if (!craftPane) return;
    const { plan, body, ok } = craftPane;
    const names = materialNames();
    body.innerHTML = '';
    const note = (cls, text) => { const d = document.createElement('div'); d.className = cls; d.textContent = text; body.appendChild(d); };
    if (plan.error) { note('gcc-err', plan.error); ok.disabled = true; return; }
    if (!plan.families.length) {
      note('gcc-empty', `Nothing to craft for ${plan.name}: no material on its card is counted as crafted right now.`);
      ok.disabled = true;
      return;
    }
    // Laid out like the site's Ascend window: a tile per crafted material
    // with the count above it, then picture-and-number boxes for bonuses.
    const tile = (m, count) => {
      const w = document.createElement('div');
      w.className = nc('MaterialDisplay_materialWrapper');
      w.title = matLabel(m, names);
      w.innerHTML = `${count === null ? '' : `<p>${count}</p>`}<div><div><div class="${nc('Material_materialImgWrapper')}" ` +
        `style="background:linear-gradient(160deg, ${RARITY_BG[m.stars] || RARITY_BG[2]})"><div class="${nc('Material_materialImg')}">` +
        `<div class="containedImage" style="background-image:url('/images/mats/${m.img}.png')"></div></div></div></div></div>`;
      return w;
    };
    const section = (title) => {
      const sec = document.createElement('div');
      sec.className = cls('gcc-asec', 'Ascension_section');
      sec.innerHTML = `<div class="${nc('Ascension_sectionName')}"><p>${title}</p></div>`;
      body.appendChild(sec);
      return sec;
    };
    const craftSec = section('Craft');
    const craftList = document.createElement('div');
    craftList.className = cls('gcc-mlist', 'Ascension_materialList');
    for (const f of plan.families) for (const r of f.tiers) if (r.craft) craftList.appendChild(tile(r.mat, r.craft));
    craftSec.appendChild(craftList);

    // Bonus boxes: as the site does, for enemy drops, weapon materials and
    // talent books only (gems never give crafting bonuses) — each crafted
    // material and the tiers below it.
    const bonusIds = [];
    for (const f of plan.families) {
      if (![2, 3, 5, 8].includes(f.tiers[0].mat.filter)) continue;
      const top = Math.max(...f.tiers.map((r, i) => (r.craft ? i : -1)));
      for (let i = 0; i <= top; i++) bonusIds.push(f.tiers[i]);
    }
    if (bonusIds.length) {
      const bon = section('Crafting bonus');
      const grid = document.createElement('div');
      grid.className = 'gcc-bonus';
      for (const r of bonusIds) {
        const pair = document.createElement('div');
        pair.className = cls('gcc-pair', 'MaterialInput_materialPair');
        const pic = tile(r.mat, null);
        pic.className = nc('MaterialInput_materialWrapper');
        pair.appendChild(pic);
        const iw = document.createElement('div');
        iw.className = nc('MaterialInput_inputWrapper');
        iw.innerHTML = `<div class="${nc('Input_input')} ${nc('Input_top')}"><div class="${nc('Input_glow')}"></div>` +
          `<div class="${nc('Input_innerborder')} ${nc('Input_top')}"></div></div>`;
        const input = document.createElement('input');
        input.className = nc('Input_inner');
        input.type = 'number';
        input.min = '0';
        input.value = String(craftPane.bonus[r.id] || 0);
        input.addEventListener('focus', () => input.select());
        input.addEventListener('change', () => {
          const n = Math.max(0, Math.floor(+input.value || 0));
          if (n) craftPane.bonus[r.id] = n; else delete craftPane.bonus[r.id];
          renderCraftPane();
        });
        iw.firstChild.appendChild(input);
        pair.appendChild(iw);
        grid.appendChild(pair);
      }
      bon.appendChild(grid);
    }

    // Inventory before -> after
    const inv = plan.hub.inventory || {};
    const totals = Object.assign({}, plan.delta);
    for (const [id, n] of Object.entries(craftPane.bonus)) totals[id] = (totals[id] || 0) + n;
    const ch = section('Inventory change');
    const list = document.createElement('div');
    list.className = 'gcc-list';
    const rows = Object.entries(totals).filter(([, d]) => d);
    for (const f of plan.families) {
      for (const r of f.tiers) {
        const d = totals[r.id];
        if (!d) continue;
        const now = inv[r.id] || 0;
        list.insertAdjacentHTML('beforeend', `<span class="n">${escapeHtml(matLabel(r.mat, names))}</span>` +
          `<span class="o">${now.toLocaleString()}</span><span class="w ${d > 0 ? 'up' : 'down'}">→ ${(now + d).toLocaleString()}</span>`);
      }
    }
    if (plan.mora) {
      const now = inv[10000] || 0;
      list.insertAdjacentHTML('beforeend', `<span class="n">Mora</span><span class="o">${now.toLocaleString()}</span>` +
        `<span class="w ${now >= plan.mora ? 'down' : 'bad'}">→ ${(now - plan.mora).toLocaleString()}</span>`);
    }
    ch.appendChild(list);
    body.appendChild(ch);
    if (!rows.length && !plan.mora) note('gcc-empty', 'No change.');
    if (craftPane.error) note('gcc-err', craftPane.error);
    const short = !plan.ignoreMora && (inv[10000] || 0) < plan.mora;
    if (short) note('gcc-err', `Not enough Mora: crafting costs ${plan.mora.toLocaleString()}.`);
    ok.disabled = short;
  }

  function onCraftKey(e) { if (craftPane && e.key === 'Escape') { e.stopImmediatePropagation(); closeCraftPane(); } }
  function closeCraftPane() {
    if (!craftPane) return;
    craftPane.root.remove();
    window.removeEventListener('keydown', onCraftKey, true);
    craftPane = null;
  }
  function openCraftPane(index) {
    closeCraftPane();
    const plan = craftPlan(index);
    const root = document.createElement('div');
    root.className = 'gcc-root';
    root.innerHTML = `<div class="gcc-win"><div class="gcc-head"><h2></h2></div><div class="gcc-body"></div>
      <div class="gcc-foot"></div></div>`;
    root.querySelector('h2').innerHTML = `<i class="gcc-alch"></i>Craft for ${escapeHtml(plan.name || 'this entry')}`;
    const foot = root.querySelector('.gcc-foot');
    const btn = (color, icon, title, fn) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.title = title;
      b.className = nc('ColorButton_button');
      b.innerHTML = `<div class="${nc('ColorButton_glow')}"></div><div class="${nc('ColorButton_innerborder')}"></div>` +
        `<div class="${nc('ColorButton_inner')}" style="background-color:${color}"></div>` +
        `<div class="${nc('ColorButton_img')}"><div class="containedImage" style="background-image:url('${icon}')"></div></div>`;
      b.addEventListener('click', fn);
      foot.appendChild(b);
      return b;
    };
    btn('rgb(252, 68, 69)', '/images/general/cross.png', 'Cancel (Esc)', closeCraftPane);
    const ok = btn('rgb(20, 167, 108)', '/images/general/confirm.png', 'Craft', () => { if (!ok.disabled) applyCraft(); });
    root.addEventListener('mousedown', (e) => { if (e.target === root) closeCraftPane(); });
    document.body.appendChild(root);
    root.style.paddingBottom = `${bottomReserve()}px`;
    window.addEventListener('keydown', onCraftKey, true);
    craftPane = { root, body: root.querySelector('.gcc-body'), ok, plan, bonus: {}, error: null };
    renderCraftPane();
  }

  // The ⚗ button, next to the card's own Ascend button.
  function ensureCraftButtons() {
    const list = document.querySelector('[class*="Farm_itemList"]');
    if (!list) return;
    // No tree read here: the card's data is only needed when it's clicked.
    for (const w of list.querySelectorAll('[class*="ItemPanel_itemWrapper"]')) {
      const item = w.querySelector('[class*="ItemPanel_item_"]') || w.querySelector('[class*="ItemPanel_item"]');
      if (!item || item.querySelector('[data-gc-craft-btn]')) continue;
      const asc = item.querySelector('[class*="ItemPanel_ascendButton"]');
      if (!asc) continue;
      const wrap = document.createElement('div');
      wrap.className = asc.className.replace(/\S*ascendButton\S*/, '').trim() + ' gc-craft-btn';
      wrap.setAttribute('data-gc-craft-btn', '1');
      wrap.title = 'Craft for this character (no level change)';
      const b = document.createElement('button');
      b.type = 'button';
      b.className = nc('CircleButton_button');
      b.innerHTML = `<div class="${nc('CircleButton_glow')}"></div><div class="${nc('CircleButton_innerborder')}"></div>` +
        `<div class="${nc('CircleButton_inner')}"></div><div class="${nc('CircleButton_img')}">` +
        '<div class="containedImage" style="background-image:url(\'/images/general/alchemy.png\')"></div></div>';
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        const p = findItemProps(w);
        if (p && typeof p.index === 'number') openCraftPane(p.index);
      });
      wrap.appendChild(b);
      item.appendChild(wrap);
    }
  }
  if (S.craft) {
    part('Craft', () => {
      CLOCK.every(1500, ensureCraftButtons, { onChange: true });
      setTimeout(ensureCraftButtons, 800);
      window.__gcCraft = tag({ open: openCraftPane, undo: undoCraft, canUndo: () => !!craftUndoRecord() });
    });
  }

  function renderMaterials() {
    if (!matOverlay) return;
    hideSiteTip();
    const modal = matOverlay.querySelector('.gcr-modal');
    modal.innerHTML = '';
    const tabs = matTabsOn();
    let tab = tabs.find(t => t.key === matTab) || tabs[0];
    if (!tab) { closeMaterials(); return; }
    matTab = tab.key;

    const head = document.createElement('div');
    head.className = 'gcr-head gcr-mhead';
    const strip = document.createElement('div');
    strip.className = 'gcr-mtabs';
    for (const t of tabs) {
      const b = document.createElement('button');
      b.className = 'gcr-tab' + (t === tab ? ' on' : '');
      b.textContent = t.label;
      b.addEventListener('click', () => {
        matTab = t.key;
        try { localStorage.setItem(MAT_TAB_KEY, t.key); } catch (e) { /* ignore */ }
        renderMaterials();
      });
      strip.appendChild(b);
    }
    head.appendChild(strip);
    const x = document.createElement('button');
    x.className = 'gcr-x gcr-close';
    x.textContent = 'Close';
    x.title = 'Close (Esc)';
    x.addEventListener('click', closeMaterials);
    head.appendChild(x);
    modal.appendChild(head);
    const on = strip.querySelector('.gcr-tab.on');
    if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });

    if (tab.key !== 'resin') {
      const filters = document.createElement('div');
      filters.className = 'gcr-filters';
      const only = document.createElement('button');
      only.className = 'gcr-chip' + (matShortfallsOnly ? ' on' : '');
      only.textContent = 'Only shortfalls';
      only.addEventListener('click', () => { matShortfallsOnly = !matShortfallsOnly; renderMaterials(); });
      const chips = [only];
      if (tab.days && S.matDayChips) {
        const wd = serverWeekday();
        for (const [d, label] of [[1, 'Mon/Thu'], [2, 'Tue/Fri'], [3, 'Wed/Sat']]) {
          const c = document.createElement('button');
          c.className = 'gcr-chip' + (matDayPairs.has(d) ? ' on' : '') + (wd === d || wd === d + 3 ? ' today' : '');
          c.textContent = label;
          c.title = (wd === d || wd === d + 3 ? 'Open today. ' : '') + 'Show only families farmable on these days';
          c.addEventListener('click', () => { if (matDayPairs.has(d)) matDayPairs.delete(d); else matDayPairs.add(d); renderMaterials(); });
          chips.push(c);
        }
      }
      filters.appendChild(filterRow('SHOW', chips));
      modal.appendChild(filters);
    }

    if (tab.key === 'weekly') renderWeekly(modal);
    else if (tab.key === 'resin') renderResinPlan(modal);
    else renderMaterialTab(modal, tab);

    const foot = document.createElement('div');
    foot.className = 'gcr-foot';
    const note = document.createElement('span');
    note.innerHTML = tab.key === 'weekly'
      ? 'Net is per boss — Dream Solvent converts between that boss’s materials.'
      : tab.key === 'resin'
        ? 'Runs use the planner’s World Level, Domain Level, Daily Resin and “Average Estimated Resin” options. A tick spends the resin and opens the item box so you can add the drops.'
      : tab.tiered
        ? 'Counts match your cards: (inventory + crafted) / needed. <i class="gcr-alch"></i> = crafted from the tier below.'
        : 'Counts match your cards: inventory / needed.';
    foot.appendChild(note);
    const refresh = document.createElement('button');
    refresh.className = 'gcr-btn';
    refresh.style.marginLeft = 'auto';
    refresh.textContent = 'Refresh';
    refresh.addEventListener('click', renderMaterials);
    foot.appendChild(refresh);
    modal.appendChild(foot);
  }

  function openMaterials() {
    if (matOverlay) return;
    if (!matTabsOn().length) return;
    matOverlay = document.createElement('div');
    matOverlay.className = 'gcr-overlay gcr-mat-overlay';
    applyTheme(matOverlay);
    const modal = document.createElement('div');
    modal.className = 'gcr-modal';
    matOverlay.appendChild(modal);
    matOverlay.addEventListener('click', (e) => { if (e.target === matOverlay) closeMaterials(); });
    document.body.appendChild(matOverlay);
    applyOverlayOffset(matOverlay);
    document.addEventListener('keydown', onMaterialsKey, true);
    renderMaterials();
  }
  function closeMaterials() {
    if (!matOverlay) return;
    hideSiteTip();
    matOverlay.remove();
    matOverlay = null;
    document.removeEventListener('keydown', onMaterialsKey, true);
  }
  function onMaterialsKey(e) { if (e.key === 'Escape') { e.stopPropagation(); closeMaterials(); } }
  function toggleMaterials() { if (matOverlay) closeMaterials(); else openMaterials(); }

  // ============================================================
  // Roster window (toolbar + Filters panel + rich rows)
  // ============================================================
  let filtersOpen = false;
  const SORTS = {
    characters: [['name', 'Name'], ['element', 'Element'], ['cons', 'Constellation'], ['level', 'Level'], ['mats', 'Progress']],
    weapons: [['name', 'Name'], ['level', 'Level'], ['mats', 'Progress']]
  };
  const DAY_STRIP = [1, 2, 3, 4, 5, 6, 0];
  const ICON = {
    element: e => `/images/general/elements/${e}.png`,
    weapon: w => `/images/general/billets/${w}.png`
  };

  function searchOk(r, q) { return !q || r.name.toLowerCase().includes(q); }

  // Active filters as removable pills: [label, remove()]
  function activePills(v, tab) {
    const out = [];
    const f = v.f;
    if (v.q) out.push([`“${v.q}”`, () => { v.q = ''; }]);
    for (const s of f.status) out.push([s === 'active' ? 'Active only' : 'Paused', () => f.status.delete(s)]);
    if (f.owned) for (const o of f.owned) out.push([o === 'owned' ? 'Owned' : 'Planned only', () => f.owned.delete(o)]);
    if (f.element) for (const e of f.element) out.push([titleCase(e), () => f.element.delete(e)]);
    const wset = tab === 'characters' ? f.weapon : f.wtype;
    for (const w of wset) out.push([titleCase(w), () => wset.delete(w)]);
    for (const n of f.rarity) out.push([`${n}★`, () => f.rarity.delete(n)]);
    for (const d of f.days) out.push([`Farmable ${DAY_SHORT[d]}`, () => f.days.delete(d)]);
    if (f.materials.size) {
      const idx = buildMaterialIndex();
      for (const k of f.materials) {
        const g = idx.groups.get(k);
        out.push([`Needs ${g ? g.label : k}`, () => f.materials.delete(k)]);
      }
    }
    return out;
  }

  function optChip(content, on, onClick, title, icon) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'gcr-opt' + (on ? ' on' : '') + (icon ? ' icon' : '') + (icon && icon.includes('/billets/') ? ' wt' : '');
    if (icon) {
      const i = document.createElement('i');
      i.style.backgroundImage = `url('${icon}')`;
      b.appendChild(i);
    } else b.textContent = content;
    if (title) b.title = title;
    b.addEventListener('click', (e) => { e.stopPropagation(); onClick(); render(); });
    return b;
  }
  const toggleIn = (set, val) => () => { if (set.has(val)) set.delete(val); else set.add(val); };

  function buildFilterPanel(v, tab) {
    const p = document.createElement('div');
    p.className = 'gcr-fpanel';
    p.addEventListener('click', e => e.stopPropagation());
    const sec = (title, nodes) => {
      const h = document.createElement('h4');
      h.textContent = title;
      p.appendChild(h);
      const w = document.createElement('div');
      w.className = 'gcr-opts';
      nodes.forEach(n => w.appendChild(n));
      p.appendChild(w);
    };
    const show = STATUSES.map(s => optChip(titleCase(s), v.f.status.has(s), toggleIn(v.f.status, s)));
    if (tab === 'characters') {
      show.push(optChip('Owned', v.f.owned.has('owned'), toggleIn(v.f.owned, 'owned')));
      show.push(optChip('Planned only', v.f.owned.has('planned'), toggleIn(v.f.owned, 'planned'), 'Not obtained in-game yet'));
    }
    sec('Show', show);
    if (tab === 'characters') {
      sec('Element', ELEMENTS.map(e => optChip(titleCase(e), v.f.element.has(e), toggleIn(v.f.element, e), titleCase(e), ICON.element(e))));
      sec('Weapon', WEAPON_TYPES.map(w => optChip(titleCase(w), v.f.weapon.has(w), toggleIn(v.f.weapon, w), titleCase(w), ICON.weapon(w))));
    } else {
      sec('Type', WEAPON_TYPES.map(w => optChip(titleCase(w), v.f.wtype.has(w), toggleIn(v.f.wtype, w), titleCase(w), ICON.weapon(w))));
    }
    const rar = [...new Set((data[tab] || []).map(r => r.rarity).filter(Boolean))].sort((a, b) => b - a);
    if (rar.length) sec('Rarity', rar.map(n => optChip(`${n}★`, v.f.rarity.has(n), toggleIn(v.f.rarity, n))));
    const today = serverWeekday();
    sec('Farmable on', FILTER_DAYS.map(d => optChip(d === today ? `Today (${DAY_SHORT[d]})` : DAY_SHORT[d],
      v.f.days.has(d), toggleIn(v.f.days, d), DAY_LONG[d])));
    if (S.rosterMatFilter) {
      const h = document.createElement('h4');
      h.textContent = 'Needs material';
      p.appendChild(h);
      const picker = buildMaterialPicker(v, tab);
      picker.classList.add('gcr-inpanel');
      p.appendChild(picker);
    }
    const foot = document.createElement('div');
    foot.className = 'gcr-ffoot';
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.textContent = 'Clear all';
    clear.addEventListener('click', (e) => { e.stopPropagation(); clearFilters(v); v.q = ''; render(); });
    const done = document.createElement('button');
    done.type = 'button';
    done.textContent = 'Done';
    done.addEventListener('click', (e) => { e.stopPropagation(); filtersOpen = false; render(); });
    foot.appendChild(clear);
    foot.appendChild(done);
    p.appendChild(foot);
    return p;
  }

  function whoCell(r) {
    const stars = r.rarity ? `<span class="gcr-stars">${'★'.repeat(r.rarity)}</span>` : '';
    let meta = stars;
    if (r.kind === 'char') {
      if (r.element && ELEMENTS.includes(r.element)) meta += `<i title="${titleCase(r.element)}" style="background-image:url('${ICON.element(r.element)}')"></i>`;
      if (r.weapon && WEAPON_TYPES.includes(r.weapon)) meta += `<i class="w" title="${titleCase(r.weapon)}" style="background-image:url('${ICON.weapon(r.weapon)}')"></i>`;
      if (r.constellation !== null && r.constellation !== undefined) meta += `<span class="gcr-badge${r.constellation >= 6 ? ' max' : ''}">C${r.constellation}</span>`;
      if (r.obtained === false) meta += '<span class="gcr-badge plan" title="Not obtained in-game yet">planned</span>';
    } else {
      if (r.wtype && WEAPON_TYPES.includes(r.wtype)) meta += `<i class="w" title="${titleCase(r.wtype)}" style="background-image:url('${ICON.weapon(r.wtype)}')"></i>`;
      if (r.refine !== null && r.refine !== undefined) meta += `<span class="gcr-badge${r.refine >= 5 ? ' max' : ''}">R${r.refine}</span>`;
    }
    const bg = RARITY_BG[r.rarity] || RARITY_BG[4];
    const img = r.img ? `url('${r.img}'),` : '';
    return `<div class="gcr-who"><div class="gcr-por" style="background-image:${img}linear-gradient(160deg, ${bg})"></div>` +
      `<div class="gcr-whotxt"><div class="gcr-name">${escapeHtml(r.name)}${r.paused ? ' <span class="gcr-badge">paused</span>' : ''}</div>` +
      `<div class="gcr-meta">${meta}</div></div></div>`;
  }
  function lvCell(lvl) {
    if (!lvl || lvl.current === null) return '<span class="gcr-dim">—</span>';
    const star = lvl.ascended ? '★' : '';
    const pct = lvl.target ? Math.max(0, Math.min(100, Math.round(100 * (lvl.current - 1) / Math.max(1, lvl.target - 1)))) : 100;
    const to = (lvl.target === null || lvl.target === lvl.current) ? '' : `<small>→</small>${lvl.target}`;
    return `<div class="gcr-lv">${lvl.current}${star}${to}</div><div class="gcr-mini"><div style="width:${pct}%"></div></div>`;
  }
  function talCell(t) {
    const one = (x) => {
      if (!x || x.current === null) return '<span>—</span>';
      // Constellation-boosted talents show +3 in the card's blue (display only).
      const b = S.rosterBoost ? (x.boost || 0) : 0;
      const c = b ? ' class="gcr-boost" title="Includes +3 from constellations"' : '';
      return (x.target === null || x.target === x.current) ? `<span${c}>${x.current + b}</span>` : `<span${c}>${x.current + b}<small>→</small>${x.target + b}</span>`;
    };
    return `<div class="gcr-tal" title="Attack / Skill / Burst">${one(t.attack)}${one(t.skill)}${one(t.burst)}</div>`;
  }
  function stripCell(days, what) {
    if (!days || !days.length) return '<span class="gcr-dim">—</span>';
    const today = serverWeekday();
    return `<div class="gcr-strip" title="${escapeHtml(what)}: ${days.filter(d => d !== 0).map(d => DAY_LONG[d]).join(', ')} and Sunday">` +
      DAY_STRIP.map(d => `<span class="${days.includes(d) || d === 0 ? 'open' : ''}${d === today ? ' today' : ''}">${DAY_SHORT[d]}</span>`).join('') + '</div>';
  }
  function progCell(r) {
    const m = r.mats;
    const pct = m ? Math.min(100, m.pct) : null;
    const resin = r.resin ? `<span class="gcr-resin"><i></i>${escapeHtml(r.resin)}</span>` : '';
    return `<div class="gcr-prog"><div class="row"><span>${pct === null ? '—' : `<b>${pct}%</b> of materials`}</span>${resin}</div>` +
      `<div class="gcr-mini wide"><div style="width:${pct === null ? 0 : Math.max(pct, pct > 0 ? 2 : 0)}%"></div></div></div>`;
  }

  function render() {
    if (!overlay) return;
    hideSiteTip();
    const modal = overlay.querySelector('.gcr-modal');
    const keep = modal.querySelector('.gcr-scroll');
    const keepScroll = keep ? keep.scrollTop : 0;
    const searchFocused = document.activeElement && document.activeElement.classList.contains('gcr-search');
    const caret = searchFocused ? document.activeElement.selectionStart : null;
    modal.innerHTML = '';
    modal.classList.add('gcr-roster2');
    modal.classList.toggle('gcr-fopen', filtersOpen); // room for the Filters panel

    const v = view[activeTab];
    if (typeof v.q !== 'string') v.q = '';
    const all = data[activeTab] || [];
    const filtered = rowsFor(activeTab);
    const rows = filtered.filter(r => searchOk(r, v.q.toLowerCase()));

    // ---- Toolbar ----
    const head = document.createElement('div');
    head.className = 'gcr-head gcr-tool';
    for (const [tab, label] of [['characters', 'Characters'], ['weapons', 'Weapons']]) {
      const b = document.createElement('button');
      b.className = 'gcr-tab' + (activeTab === tab ? ' on' : '');
      b.innerHTML = `${label}<span class="gcr-tabn">${(data[tab] || []).length}</span>`;
      b.addEventListener('click', () => { activeTab = tab; filtersOpen = false; render(); });
      head.appendChild(b);
    }
    const sw = document.createElement('div');
    sw.className = 'gcr-searchwrap';
    const search = document.createElement('input');
    search.type = 'text';
    search.className = 'gcr-search';
    search.placeholder = 'Search by name';
    search.value = v.q;
    search.addEventListener('input', () => { v.q = search.value; render(); });
    sw.appendChild(search);
    head.appendChild(sw);
    const pills = activePills(v, activeTab);
    const fb = document.createElement('button');
    fb.className = 'gcr-fbtn' + (filtersOpen ? ' on' : '');
    const fcount = pills.filter(p => !p[0].startsWith('“')).length;
    fb.innerHTML = `Filters${fcount ? `<b>${fcount}</b>` : ''}`;
    fb.addEventListener('click', (e) => { e.stopPropagation(); filtersOpen = !filtersOpen; render(); });
    head.appendChild(fb);
    const sortWrap = document.createElement('label');
    sortWrap.className = 'gcr-sortwrap';
    sortWrap.innerHTML = '<span>Sort</span>';
    const sel = document.createElement('select');
    sel.className = 'gcr-sortsel';
    for (const [k, label] of SORTS[activeTab]) {
      const o = document.createElement('option');
      o.value = k;
      o.textContent = label;
      if (v.sortKey === k) o.selected = true;
      sel.appendChild(o);
    }
    if (!SORTS[activeTab].some(s => s[0] === v.sortKey)) { v.sortKey = 'name'; v.sortDir = 1; sel.value = 'name'; }
    sel.addEventListener('change', () => {
      v.sortKey = sel.value;
      v.sortDir = ['name', 'element'].includes(sel.value) ? 1 : -1;
      render();
    });
    sortWrap.appendChild(sel);
    const dir = document.createElement('button');
    dir.type = 'button';
    dir.className = 'gcr-sortdir';
    dir.textContent = v.sortDir === 1 ? '▲' : '▼';
    dir.title = v.sortDir === 1 ? 'Ascending' : 'Descending';
    dir.addEventListener('click', (e) => { e.preventDefault(); v.sortDir *= -1; render(); });
    sortWrap.appendChild(dir);
    head.appendChild(sortWrap);
    const x = document.createElement('button');
    x.className = 'gcr-x gcr-close';
    x.textContent = 'Close';
    x.title = 'Close (Esc)';
    x.addEventListener('click', closeModal);
    head.appendChild(x);
    modal.appendChild(head);

    // ---- Active filters ----
    const bar = document.createElement('div');
    bar.className = 'gcr-pills';
    if (pills.length) {
      const l = document.createElement('span');
      l.className = 'lbl';
      l.textContent = 'Showing';
      bar.appendChild(l);
      for (const [label, remove] of pills) {
        const s = document.createElement('span');
        s.className = 'gcr-pill';
        s.textContent = label;
        const i = document.createElement('button');
        i.type = 'button';
        i.textContent = '✕';
        i.title = 'Remove';
        i.addEventListener('click', () => { remove(); render(); });
        s.appendChild(i);
        bar.appendChild(s);
      }
      const c = document.createElement('button');
      c.type = 'button';
      c.className = 'gcr-clearall';
      c.textContent = 'show all';
      c.title = 'Remove every filter on this tab, including the default active-only filter';
      c.addEventListener('click', () => { clearFilters(v); v.q = ''; render(); });
      bar.appendChild(c);
    } else {
      bar.innerHTML = '<span class="lbl">Showing everything</span>';
    }
    modal.appendChild(bar);
    if (filtersOpen) modal.appendChild(buildFilterPanel(v, activeTab));

    // ---- Table ----
    const scroll = document.createElement('div');
    scroll.className = 'gcr-scroll';
    if (rows.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'gcr-empty';
      const pausedAll = all.length > 0 && all.every(r => r.paused);
      if (all.length === 0) empty.textContent = `No ${activeTab} found on the planner.`;
      else if (pausedAll && v.f.status.size === 1 && v.f.status.has('active')) empty.textContent = `All ${all.length} ${activeTab} are paused. Remove “Active only” to see them.`;
      else empty.textContent = 'Nothing matches the current search and filters.';
      scroll.appendChild(empty);
    } else {
      const isChar = activeTab === 'characters';
      const table = document.createElement('table');
      table.className = 'gcr-table gcr-t2';
      const headers = isChar
        ? [['Character', 'name'], ['Level', 'level'], ['Talents', null], ['Books', null], ['Progress', 'mats']]
        : [['Weapon', 'name'], ['Level', 'level'], ['Materials', null], ['Progress', 'mats']];
      const thead = document.createElement('thead');
      const htr = document.createElement('tr');
      for (const [label, key] of headers) {
        const th = document.createElement('th');
        if (key) {
          if (v.sortKey === key) { th.classList.add('sorted'); th.innerHTML = `${label} <span class="gcr-arrow">${v.sortDir === 1 ? '▲' : '▼'}</span>`; }
          else th.textContent = label;
          th.addEventListener('click', () => {
            if (v.sortKey === key) v.sortDir *= -1;
            else { v.sortKey = key; v.sortDir = key === 'name' ? 1 : -1; }
            render();
          });
        } else { th.textContent = label; th.className = 'nosort'; }
        htr.appendChild(th);
      }
      if (S.rosterRowActions) { const th = document.createElement('th'); th.className = 'nosort'; htr.appendChild(th); }
      thead.appendChild(htr);
      table.appendChild(thead);
      const tbody = document.createElement('tbody');
      for (const r of rows) {
        const tr = document.createElement('tr');
        tr.className = 'gcr-row' + (r.paused ? ' paused' : '');
        tr.title = 'Click to jump to this card';
        tr.addEventListener('click', () => jumpTo(r));
        const cells = isChar
          ? [whoCell(r), lvCell(r.level), talCell(r.talents || {}), stripCell(r.days, 'Talent books'), progCell(r)]
          : [whoCell(r), lvCell(r.level), stripCell(r.days, 'Weapon materials'), progCell(r)];
        const labels = isChar ? ['', 'Level', 'Talents', 'Books', 'Progress'] : ['', 'Level', 'Materials', 'Progress'];
        cells.forEach((html, i) => {
          const td = document.createElement('td');
          td.innerHTML = html;
          if (labels[i]) td.setAttribute('data-label', labels[i]);
          tr.appendChild(td);
        });
        if (S.rosterRowActions) {
          const td = document.createElement('td');
          td.className = 'gcr-acts';
          const act = (img, title, fn) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'gcr-ibtn';
            b.title = title;
            b.style.backgroundImage = `url('/images/general/${img}.png')`;
            b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
            td.appendChild(b);
          };
          act('edit', 'Edit', () => openCardDialog(r, 'edit'));
          act('ascend', 'Ascend', () => openCardDialog(r, 'ascend'));
          act(r.paused ? 'poweroff' : 'poweron', r.paused ? 'Resume' : 'Pause', () => togglePause(r));
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      }
      table.appendChild(tbody);
      scroll.appendChild(table);
    }
    modal.appendChild(scroll);
    scroll.scrollTop = keepScroll;

    // ---- Footer ----
    const foot = document.createElement('div');
    foot.className = 'gcr-foot';
    const hiddenPaused = v.f.status.size === 1 && v.f.status.has('active') ? all.filter(r => r.paused).length : 0;
    const info = document.createElement('span');
    info.textContent = `${rows.length} shown` + (hiddenPaused ? ` · ${hiddenPaused} paused hidden` : '') + ` · ${all.length} total`;
    foot.appendChild(info);
    if (getInactivePanelMode() === 'Hide') {
      const lh = document.createElement('button');
      lh.className = 'gcr-btn';
      lh.textContent = 'Load hidden';
      lh.title = 'Temporarily reveal entries hidden by your panel settings';
      lh.addEventListener('click', loadHidden);
      foot.appendChild(lh);
    } else if (restoreHideMode) {
      const note = document.createElement('span');
      note.style.opacity = '0.7';
      note.textContent = '· hidden entries loaded; "Hide" restores on close';
      foot.appendChild(note);
    }
    const openPanels = document.createElement('button');
    openPanels.className = 'gcr-btn';
    openPanels.style.marginLeft = 'auto';
    openPanels.textContent = `▦ Open ${rows.length} panel${rows.length === 1 ? '' : 's'}`;
    openPanels.title = 'Show these entries as real planner cards, in this order';
    openPanels.disabled = rows.length === 0;
    openPanels.addEventListener('click', () => openPanelView(rows, filterLabel(activeTab)));
    if (S.rosterPanelView) foot.appendChild(openPanels);
    const refresh = document.createElement('button');
    refresh.className = 'gcr-btn';
    if (!S.rosterPanelView) refresh.style.marginLeft = 'auto';
    refresh.textContent = 'Refresh';
    refresh.addEventListener('click', () => { data = scrapeAll(); render(); });
    foot.appendChild(refresh);
    modal.appendChild(foot);

    if (searchFocused) {
      const s = modal.querySelector('.gcr-search');
      s.focus();
      if (caret !== null) s.setSelectionRange(caret, caret);
    }
  }

  function openModal() {
    if (overlay) return;
    data = scrapeAll();
    overlay = document.createElement('div');
    overlay.className = 'gcr-overlay';
    applyTheme(overlay);
    const modal = document.createElement('div');
    modal.className = 'gcr-modal';
    overlay.appendChild(modal);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) closeModal(); });
    // A click anywhere else in the window closes the Filters panel.
    modal.addEventListener('click', (e) => {
      if (!filtersOpen || (e.target.closest && e.target.closest('.gcr-fpanel, .gcr-fbtn'))) return;
      filtersOpen = false;
      render();
    }, true);
    document.body.appendChild(overlay);
    applyOverlayOffset(overlay);
    document.addEventListener('keydown', onModalKey, true);
    render();
  }
  function closeModal() {
    if (!overlay) return;
    hideSiteTip();
    overlay.remove();
    overlay = null;
    document.removeEventListener('keydown', onModalKey, true);
    if (restoreHideMode) { setInactivePanelMode(restoreHideMode); restoreHideMode = null; }
  }
  function onModalKey(e) {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    if (filtersOpen) { filtersOpen = false; render(); } else closeModal();
  }
  function toggleModal() { if (overlay) closeModal(); else openModal(); }

  // ============================================================
  // Trigger: cooperate with the sections script when it's present
  // ============================================================
  function cloneButtonFrom(existing, partPrefixes, labelText) {
    const btn = document.createElement('button');
    btn.className = existing.className;
    for (const prefix of partPrefixes) {
      const src = existing.querySelector(`[class*="${prefix}"]`);
      if (!src) continue;
      const clone = document.createElement('div');
      clone.className = src.className;
      if (labelText && prefix.endsWith('label')) clone.textContent = labelText;
      btn.appendChild(clone);
    }
    return btn;
  }
  // With the second row off, Roster / Materials buttons go on the site's own
  // rows instead: a RectButton on the wide layout, a BigIconButton on phones.
  function ensureOwnButton(attr, label, glyph, title, onClick) {
    const row = document.querySelector('[class*="Farm_centeredRectButtons"]');
    if (row) {
      const existing = row.querySelector('[class*="RectButton_button"]');
      if (existing && !row.querySelector(`[${attr}]`)) {
        const btn = cloneButtonFrom(existing, ['RectButton_inner', 'RectButton_border', 'RectButton_label'], label);
        btn.setAttribute(attr, 'true');
        btn.addEventListener('click', onClick);
        row.appendChild(btn);
      }
    }
    const irow = document.querySelector('[class*="Farm_centeredButtons"]');
    if (irow) {
      const existing = irow.querySelector('[class*="BigIconButton_button"]');
      if (existing && !irow.querySelector(`[${attr}-icon]`)) {
        const btn = cloneButtonFrom(existing, ['BigIconButton_inner', 'BigIconButton_image', 'BigIconButton_border'], null);
        btn.setAttribute(`${attr}-icon`, 'true');
        btn.title = title;
        const img = btn.querySelector('[class*="BigIconButton_image"]');
        if (img) {
          img.style.display = 'flex'; img.style.alignItems = 'center'; img.style.justifyContent = 'center';
          img.style.fontSize = '26px'; img.style.lineHeight = '1'; img.textContent = glyph;
        }
        btn.addEventListener('click', onClick);
        irow.appendChild(btn);
      }
    }
  }
  function removeOwnButton(attr) {
    document.querySelectorAll(`[${attr}], [${attr}-icon]`).forEach(el => el.remove());
  }
  function syncTrigger() {
    // Safety net: if the panel view's overlay vanished for any reason,
    // put the borrowed cards back rather than stranding them.
    if (panelView && !panelView.overlay.isConnected) {
      console.warn('[gc-roster] panel view overlay lost — restoring borrowed cards');
      closePanelView(false);
    }
    // Toolkit: the second row carries the Roster / Materials buttons; with that
    // row off, put them on the site's own row instead (unless switched off).
    if (S.row || !S.rowRoster) removeOwnButton('data-gcr-btn');
    else ensureOwnButton('data-gcr-btn', '▤ Roster', '▤', 'Roster tables', toggleModal);
    if (S.row || !S.rowMaterials) removeOwnButton('data-gcm-mat-btn');
    else ensureOwnButton('data-gcm-mat-btn', '❖ Materials', '❖', 'Materials', toggleMaterials);
  }

  const menuObserver = new MutationObserver((mutations) => {
    for (const m of mutations) {
      for (const node of m.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (!node.classList || !node.classList.contains('gc-menu')) continue;
        if (node.querySelector('[data-gcr-menu-entry]')) continue;
        const text = node.textContent || '';
        if (!/Add Section|Export section data/i.test(text)) continue;
        const sep = document.createElement('div');
        sep.className = 'gc-menu-sep';
        node.appendChild(sep);
        const add = (label, fn) => {
          const entry = document.createElement('button');
          entry.setAttribute('data-gcr-menu-entry', 'true');
          entry.textContent = label;
          entry.addEventListener('click', () => setTimeout(fn, 0));
          node.appendChild(entry);
        };
        if (S.roster) add('▤ Roster tables', toggleModal);
        if (S.materials && matTabsOn().length) add('❖ Materials', toggleMaterials);
      }
    }
  });
  part('Roster and Materials buttons', () => {
    menuObserver.observe(document.body, { childList: true, subtree: true });
    syncTrigger();
    CLOCK.every(1500, syncTrigger, { onChange: true });
  });

  // Alt+R (roster) and Alt+M (materials). Match the physical key: on macOS
  // Option+R produces e.key '®', not 'r'.
  const HOTKEY_M = S.materialsHotkey ? { key: 'm', alt: true, ctrl: false, shift: false } : null;
  const hotkeys = [[HOTKEY, () => toggleModal()], [HOTKEY_M, () => toggleMaterials()]].filter(h => h[0]);
  if (hotkeys.length) {
    document.addEventListener('keydown', (e) => {
      const tg = (e.target && e.target.tagName || '').toLowerCase();
      if (tg === 'input' || tg === 'textarea' || tg === 'select' || (e.target && e.target.isContentEditable)) return;
      for (const [hk, fn] of hotkeys) {
        const want = 'Key' + hk.key.toUpperCase();
        if (e.code ? e.code !== want : (!e.key || e.key.toLowerCase() !== hk.key)) continue;
        if (!!hk.alt !== e.altKey) continue;
        if (!!hk.ctrl !== (e.ctrlKey || e.metaKey)) continue;
        if (!!hk.shift !== e.shiftKey) continue;
        e.preventDefault();
        fn();
        return;
      }
    });
  }

  if (S.materials) {
    window.__gcMaterials = tag({
      showButton: !!S.rowMaterials && matTabsOn().length > 0,
      open: openMaterials,
      close: closeMaterials,
      toggle: toggleMaterials
    });
  }

  if (S.roster) window.__gcRoster = tag({
    showButton: !!S.rowRoster,
    open: openModal,
    close: closeModal,
    scrape: () => scrapeAll(),
    // Dump a weapon panel's raw props so the refinement field can be pinned down
    dumpWeaponProps: () => {
      const list = document.querySelector('[class*="Farm_itemList"]');
      if (!list) return 'planner list not found';
      refreshLiveProps();
      for (const w of list.querySelectorAll('[class*="ItemPanel_itemWrapper"]')) {
        const img = w.querySelector('[class*="ItemPanel_itemImage"] [class*="containedImage"]');
        const bg = img ? (img.style.backgroundImage || '') : '';
        if (!/\/images\/weapons\//i.test(bg)) continue;
        const p = findItemProps(w);
        if (!p) return 'no React props found on weapon panels';
        return { item: p.item, current: p.current, desired: p.desired, type: p.type, paused: p.paused };
      }
      return 'no weapon panels on the planner';
    }
  });

  console.log('[gc-roster] module ready' + (HOTKEY ? ' (Alt+R)' : '') + (HOTKEY_M ? ' (Alt+M)' : ''));
  }

  // ============================================================
  // 6. Module: Artifact Goals
  //    (was genshincenter.artifacts.user.js 0.2.0; same storage keys)
  // ============================================================
  function moduleArtifacts(S) {

  // ============================================================
  // Reference data
  // ============================================================
  const SLOTS = [
    { key: 'flower',  label: 'Flower',  fixed: 'HP' },
    { key: 'plume',   label: 'Plume',   fixed: 'ATK' },
    { key: 'sands',   label: 'Sands',   mains: ['ATK%', 'HP%', 'DEF%', 'Elemental Mastery', 'Energy Recharge'] },
    { key: 'goblet',  label: 'Goblet',  mains: ['Pyro DMG', 'Hydro DMG', 'Electro DMG', 'Cryo DMG', 'Anemo DMG', 'Geo DMG', 'Dendro DMG', 'Physical DMG', 'ATK%', 'HP%', 'DEF%', 'Elemental Mastery'] },
    { key: 'circlet', label: 'Circlet', mains: ['CRIT Rate', 'CRIT DMG', 'ATK%', 'HP%', 'DEF%', 'Elemental Mastery', 'Healing Bonus'] }
  ];
  const MAIN_SLOTS = SLOTS.filter(s => !s.fixed);
  // Short stat names for chips and the card panel; full names on hover.
  const SHORT = { 'CRIT Rate': 'CR', 'CRIT DMG': 'CD', 'Elemental Mastery': 'EM', 'Energy Recharge': 'ER',
    'Healing Bonus': 'Heal', 'Physical DMG': 'Phys' };
  const short = (v) => SHORT[v] || String(v).replace(/ DMG$/, '');

  const SUBSTATS = [
    'CRIT Rate', 'CRIT DMG', 'ATK%', 'HP%', 'DEF%',
    'Elemental Mastery', 'Energy Recharge', 'ATK', 'HP', 'DEF'
  ];

  // 4★ and 5★ sets. The site has no artifact data to read, so this list is
  // maintained by hand. The set picker also accepts any typed name, so a
  // brand-new set works before this list is updated.
  // Last checked 2026-12-09: complete through Version 7.3 (Epochal Advent,
  // Empyrean Sojourn). New sets usually arrive with a new region or its
  // later patches; add them here.
  const ARTIFACT_SETS = [
    'A Day Carved From Rising Winds', 'Archaic Petra', 'Aubade of Morningstar and Moon',
    'Berserker', 'Blizzard Strayer', 'Bloodstained Chivalry', 'Brave Heart',
    'Celestial Gift', 'Crimson Witch of Flames', 'Deepwood Memories', "Defender's Will",
    'Desert Pavilion Chronicle', 'Disenchantment in Deep Shadow', 'Echoes of an Offering',
    'Empyrean Sojourn', 'Epochal Advent',
    'Emblem of Severed Fate', 'Finale of the Deep Galleries', 'Flower of Paradise Lost',
    'Fragment of Harmonic Whimsy', 'Gambler', 'Gilded Dreams', "Gladiator's Finale",
    'Golden Troupe', 'Heart of Depth', 'Heart of the Furnace', 'Husk of Opulent Dreams',
    'Instructor', 'Lavawalker', "Long Night's Oath", 'Maiden Beloved', 'Marechaussee Hunter',
    'Martial Artist', "Night of the Sky's Unveiling", 'Nighttime Whispers in the Echoing Woods',
    'Noblesse Oblige', "Nymph's Dream", 'Obsidian Codex', 'Ocean-Hued Clam', 'Pale Flame',
    'Prayers for Destiny', 'Prayers for Illumination', 'Prayers for Wisdom', 'Prayers to Springtime',
    'Resolution of Sojourner', 'Retracing Bolide', 'Scarlet Proof', 'Scholar',
    'Scroll of the Hero of Cinder City', "Shimenawa's Reminiscence", "Silken Moon's Serenade",
    'Song of Days Past', 'Tenacity of the Millelith', 'The Exile', 'Thundering Fury',
    'Thundersoother', 'Tiny Miracle', 'Unfinished Reverie', 'Vermillion Hereafter',
    'Viridescent Venerer', "Vourukasha's Glow", "Wanderer's Troupe"
  ].sort((a, b) => a.localeCompare(b));

  // ============================================================
  // Data model
  //   characters[charKey] = { activeBuild: id, builds: [Build] }
  //   Build = { id, name, sets:{mode:'4pc'|'2+2', a, b},
  //             mains:{sands:[],goblet:[],circlet:[]}  (ranked, best first)
  //             subs:[] (ranked), done:{flower..circlet}, notes }
  // ============================================================
  const STORAGE_KEY = 'gc-artifacts-v2';
  const LEGACY_KEY = 'gc-artifacts-v1';   // 0.1.x; read once for migration, never written
  const DEFAULT_PROFILE = '__default';

  function newId() {
    return 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }
  function uniqStrings(x, allowed) {
    const out = [];
    if (!Array.isArray(x)) return out;
    for (const v of x) {
      if (typeof v !== 'string' || !v || out.includes(v)) continue;
      if (allowed && !allowed.includes(v)) continue;
      out.push(v);
    }
    return out;
  }
  function blankBuild(name) {
    const done = {};
    for (const s of SLOTS) done[s.key] = false;
    const mains = {};
    for (const s of MAIN_SLOTS) mains[s.key] = [];
    return { id: newId(), name: name || 'Build 1', sets: { mode: '4pc', a: '', b: '' }, mains, subs: [], done, notes: '' };
  }
  function sanitizeBuild(b) {
    const out = blankBuild();
    if (!b || typeof b !== 'object') return out;
    if (typeof b.id === 'string' && b.id) out.id = b.id;
    if (typeof b.name === 'string') out.name = b.name.slice(0, 60);
    const s = b.sets || {};
    out.sets.mode = s.mode === '2+2' ? '2+2' : '4pc';
    out.sets.a = typeof s.a === 'string' ? s.a : '';
    out.sets.b = typeof s.b === 'string' ? s.b : '';
    for (const def of MAIN_SLOTS) out.mains[def.key] = uniqStrings(b.mains && b.mains[def.key], def.mains);
    out.subs = uniqStrings(b.subs, SUBSTATS);
    for (const def of SLOTS) out.done[def.key] = !!(b.done && b.done[def.key]);
    out.notes = typeof b.notes === 'string' ? b.notes : '';
    return out;
  }
  function sanitizeCharacter(c) {
    if (!c || typeof c !== 'object' || !Array.isArray(c.builds)) return null;
    const builds = [];
    const ids = new Set();
    for (const raw of c.builds) {
      const b = sanitizeBuild(raw);
      while (ids.has(b.id)) b.id = newId();
      ids.add(b.id);
      builds.push(b);
    }
    if (!builds.length) return null;
    const activeBuild = ids.has(c.activeBuild) ? c.activeBuild : builds[0].id;
    return { activeBuild, builds };
  }
  function sanitizeProfileState(p) {
    const characters = {};
    const raw = (p && p.characters && typeof p.characters === 'object') ? p.characters : {};
    for (const k of Object.keys(raw)) {
      const c = sanitizeCharacter(raw[k]);
      if (c) characters[k] = c;
    }
    return { characters };
  }

  // 0.1.x stored one flat goal per character. Turn each non-empty one into a
  // single build named "Build 1".
  function migrateLegacyCharacter(c) {
    if (!c || typeof c !== 'object') return null;
    const slots = c.slots || {};
    const b = blankBuild('Build 1');
    let any = false;
    const set = typeof c.set === 'string' ? c.set : '';
    if (set === 'Multiple / mixed (2+2)') { b.sets.mode = '2+2'; any = true; }
    else if (set) { b.sets.a = set; any = true; }
    const subs = [];
    for (const def of SLOTS) {
      const s = slots[def.key] || {};
      if (s.done) { b.done[def.key] = true; any = true; }
      if (def.mains && typeof s.main === 'string' && def.mains.includes(s.main)) { b.mains[def.key] = [s.main]; any = true; }
      for (const x of (Array.isArray(s.subs) ? s.subs : [])) {
        if (SUBSTATS.includes(x) && !subs.includes(x)) { subs.push(x); any = true; }
      }
    }
    b.subs = subs;
    if (typeof c.notes === 'string' && c.notes) { b.notes = c.notes; any = true; }
    return any ? { activeBuild: b.id, builds: [b] } : null;
  }

  function loadAll() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const profiles = {};
        if (parsed && parsed.profiles && typeof parsed.profiles === 'object') {
          for (const k of Object.keys(parsed.profiles)) profiles[k] = sanitizeProfileState(parsed.profiles[k]);
        }
        return { version: 2, profiles };
      }
      const legacy = localStorage.getItem(LEGACY_KEY);
      if (legacy) {
        const parsed = JSON.parse(legacy);
        const profiles = {};
        let n = 0;
        for (const pk of Object.keys((parsed && parsed.profiles) || {})) {
          const chars = (parsed.profiles[pk] && parsed.profiles[pk].characters) || {};
          profiles[pk] = { characters: {} };
          for (const ck of Object.keys(chars)) {
            const m = migrateLegacyCharacter(chars[ck]);
            if (m) { profiles[pk].characters[ck] = m; n++; }
          }
        }
        console.log(`[gc-artifacts] migrated ${n} character(s) from 0.1.x data (old data left in place under "${LEGACY_KEY}")`);
        const data = { version: 2, profiles };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
        return data;
      }
    } catch (e) {
      console.error('[gc-artifacts] load failed, starting fresh', e);
    }
    return { version: 2, profiles: {} };
  }

  let allData = loadAll();
  let currentProfileKey = DEFAULT_PROFILE;
  let state = null;

  function saveState() {
    try {
      allData.profiles[currentProfileKey] = state;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(allData));
    } catch (e) { console.error('[gc-artifacts] save failed', e); }
  }

  function detectProfileKey() {
    const el = document.querySelector('[class*="Header_accBtn"] [class*="Header_number"]');
    const name = el ? el.textContent.trim() : '';
    return name || DEFAULT_PROFILE;
  }
  function switchToProfile(key) {
    if (state && key === currentProfileKey) return;
    if (editor) closeEditor();
    currentProfileKey = key;
    if (!allData.profiles[key]) allData.profiles[key] = { characters: {} };
    state = allData.profiles[key];
    console.log(`[gc-artifacts] active profile: "${key}"`);
  }

  function activeBuildOf(c) {
    if (!c) return null;
    return c.builds.find(b => b.id === c.activeBuild) || c.builds[0] || null;
  }
  function doneCount(build) {
    return build ? SLOTS.reduce((n, d) => n + (build.done[d.key] ? 1 : 0), 0) : 0;
  }
  function setsText(build) {
    const s = build.sets;
    if (s.mode === '2+2') {
      if (!s.a && !s.b) return '';
      return `2pc ${s.a || '?'} + 2pc ${s.b || '?'}`;
    }
    return s.a ? `4pc ${s.a}` : '';
  }

  // ============================================================
  // Native look: resolve the site's hashed CSS-module class names at runtime
  // (e.g. "Window_modal" -> "Window_modal__2s0yi") so the pop-up uses the
  // site's own styles. Our .gca-* rules carry the same values as a fallback
  // and override only where we need something different.
  // ============================================================
  // ============================================================
  // Styles
  // ============================================================
  const css = `
    /* ---- card panel ---- */
    /* The card has a positioned layer over its lower part; without this the
       panel is painted underneath it and real clicks land on the card. */
    [data-gc-art-panel] { position: relative; z-index: 1; }
    .gc-art-summary {
      display: flex; align-items: center; gap: 8px; width: 100%; box-sizing: border-box;
      font-family: 'Montserrat', sans-serif; font-size: 11px; font-weight: 700; letter-spacing: 0.4px;
      padding: 3px 4px 3px 8px; background: rgba(22, 32, 58, 0.85); color: #ece5d8;
      border-top: 1px solid rgba(0,0,0,0.25); border-bottom: 3px solid rgba(255,255,255,0.15);
      cursor: pointer; user-select: none;
    }
    .gc-art-summary:hover { filter: brightness(1.2); }
    .gc-art-summary .gc-art-arrow { display: inline-block; transition: transform 0.2s; font-size: 0.8em; }
    .gc-art-summary.collapsed .gc-art-arrow { transform: rotate(-90deg); }
    .gc-art-summary .gc-art-build { font-weight: 400; color: #ffd7a0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
    .gc-art-summary .gc-art-count { margin-left: auto; font-weight: 400; opacity: 0.8; white-space: nowrap; }
    .gc-art-summary .gc-art-edit {
      background: rgba(219,207,184,0.25); color: #ece5d8; border: none; border-radius: 10px;
      font: 700 11px 'Montserrat', sans-serif; padding: 1px 8px; cursor: pointer; white-space: nowrap;
    }
    .gc-art-summary .gc-art-edit:hover { background: rgba(219,207,184,0.45); }
    .gc-art-body {
      width: 100%; box-sizing: border-box; background: rgba(16, 24, 44, 0.9); color: #ece5d8;
      font-family: 'Montserrat', sans-serif; font-size: 11px; padding: 6px 8px 8px;
      border-bottom: 1px solid rgba(0,0,0,0.25);
    }
    .gc-art-body.gc-art-hidden { display: none; }
    .gc-art-set { font-weight: 700; margin-bottom: 5px; color: #ffd7a0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .gc-art-tiles { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 4px; }
    .gc-art-tile { display: block; border-radius: 5px; background: rgba(0,0,0,0.3); padding: 4px 2px 5px; text-align: center;
      border: 1px solid transparent; font-family: inherit; color: inherit; min-width: 0; }
    button.gc-art-tile { cursor: pointer; }
    button.gc-art-tile:hover { filter: brightness(1.25); }
    .gc-art-tile.done { background: rgba(20,167,108,0.22); border-color: rgba(20,167,108,0.6); }
    .gc-art-tile .n { display: flex; align-items: center; justify-content: center; gap: 3px; font: 700 10px Montserrat, sans-serif; color: rgba(236,229,216,0.6); }
    .gc-art-tile .n b { display: inline-block; width: 12px; height: 12px; box-sizing: border-box; border-radius: 50%;
      border: 1.5px solid rgba(236,229,216,0.35); font-size: 8px; line-height: 9px; color: transparent; }
    .gc-art-tile.done .n b { background: #14a76c; border-color: #14a76c; color: #fff; }
    .gc-art-tile .m { display: block; margin-top: 2px; font: 700 11px Montserrat, sans-serif; color: #cfe4ff;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .gc-art-tile .m small { display: block; font: 600 9px Montserrat, sans-serif; color: rgba(207,228,255,0.6); }
    .gc-art-subs { margin-top: 6px; opacity: 0.85; }
    .gc-art-subs b { color: #ffd780; margin-right: 3px; }
    .gc-art-empty { opacity: 0.5; font-style: italic; }
    .gc-art-notes { margin-top: 4px; opacity: 0.7; font-style: italic; white-space: pre-wrap; }

    /* ---- pop-up (fallback values mirror the site's Window/Edit/Select styles) ---- */
    .gca-root { position: fixed; inset: 0; z-index: 10000; font-family: Montserrat, Helvetica, Arial, sans-serif; color: #ccc; font-size: 16px; }
    .gca-root * { box-sizing: border-box; }
    .gca-root p, .gca-root h3 { margin: 0; }
    .gca-root { display: flex; align-items: center; justify-content: center; background: rgba(10,10,20,0.85); }
    .gca-btns { display: flex; width: 100%; justify-content: space-evenly; padding: 10px 0; }
    .gca-row { display: flex; gap: 6px; width: 100%; align-items: center; justify-content: center; flex-wrap: wrap; margin-top: 8px; }
    .gca-hint { font-size: 12px; opacity: 0.6; text-align: center; margin-top: 4px; }

    .gca-select {
      position: relative; background-color: #ece5d8; box-shadow: 0 0 4px rgba(0,0,0,0.8); border-radius: 40px;
      padding: 5px 34px 5px 14px; font-size: 16px; color: #000; font-weight: 600; width: 100%; cursor: pointer;
      text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-height: 31px; line-height: 21px;
    }
    .gca-select::after {
      content: ""; position: absolute; top: 50%; right: 12px; transform: translateY(-25%);
      border: 7px solid transparent; border-top-color: #000; pointer-events: none;
    }
    .gca-select.gca-placeholder { color: rgba(0,0,0,0.5); }
    .gca-select-wrap { position: relative; width: 100%; }
    .gca-bg { position: fixed; inset: 0; z-index: 10001; }
    .gca-options {
      position: fixed; z-index: 10002; background-color: #282d41; border-radius: 5px; box-shadow: 0 0 4px rgba(0,0,0,0.8);
      overflow: hidden; display: flex; flex-direction: column; top: auto;
    }
    .gca-options-list { overflow-y: auto; }
    .gca-option { position: relative; font-size: 16px; font-weight: 600; padding: 10px 44px 10px 15px; cursor: pointer; line-height: 19px; color: #ccc; }
    .gca-option:not(:last-child) { border-bottom: 1px solid rgba(255,255,255,0.2); }
    .gca-option.gca-hl { background-color: #4c98ff; color: #000; }
    .gca-search { margin: 8px; padding: 6px 10px; border-radius: 3px; border: none; background: #ece5d8; color: #1e1e28; font: 600 15px Montserrat, sans-serif; outline: none; }
    .gca-search:focus { box-shadow: 0 0 7px #aaa; }

    .gca-cbtn { position: relative; display: flex; align-items: center; justify-content: center; height: 44px; width: 44px; border-radius: 100%; background-color: rgba(219,207,184,0.6); border: none; padding: 0; cursor: pointer; }
    .gca-cbtn .gca-cimg { width: 30px; height: 30px; z-index: 1; pointer-events: none; }
    .gca-ib { background: none; border: none; color: #ccc; cursor: pointer; font-size: 12px; padding: 3px 6px; border-radius: 3px; line-height: 1; }
    .gca-ib:hover { background: rgba(255,255,255,0.14); }

    /* ---- compact editor ---- */
    .gca2-win { width: min(540px, calc(100vw - 16px)); max-height: calc(100vh - 16px); display: flex; flex-direction: column;
      background: #1e2231; border-radius: 8px; box-shadow: 0 0 10px rgba(0,0,0,0.9); border: 1px solid rgba(255,255,255,0.08); overflow: hidden; color: #ece5d8; }
    .gca2-head { display: flex; align-items: baseline; gap: 8px; padding: 8px 12px; font-weight: 800; font-size: 18px; color: #ece5d8; text-shadow: 0 1px 2px #000; flex: none; }
    .gca2-head small { font-size: 12px; font-weight: 700; opacity: 0.85; }
    .gca2-body { padding: 10px 12px 4px; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; min-height: 0; }
    .gca2-win .gca-btns { padding: 8px 0 10px; flex: none; }
    .gca2-builds { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .gca2-chip { font: 600 12px Montserrat, sans-serif; padding: 4px 10px; border-radius: 14px; border: 1px solid rgba(56,166,194,0.5);
      background: rgba(0,0,0,0.25); color: #ccc; cursor: pointer; white-space: nowrap; }
    .gca2-chip.on { background: #38a6c2; color: #000; border-color: #38a6c2; }
    .gca2-chip.add { border-style: dashed; }
    .gca2-star { color: #ffd780; margin-right: 3px; }
    .gca2-chip.on .gca2-star { color: #000; }
    .gca2-tools { margin-left: auto; display: flex; gap: 4px; }
    .gca2-ib { min-width: 26px; height: 26px; border-radius: 13px; border: none; background: rgba(219,207,184,0.18); color: #ece5d8;
      font: 700 12px Montserrat, sans-serif; cursor: pointer; display: flex; align-items: center; justify-content: center; padding: 0 6px; }
    .gca2-ib:hover { background: rgba(219,207,184,0.35); }
    .gca2-ib.armed { background: rgba(252,68,69,0.9); color: #fff; }
    .gca2-name { display: flex; gap: 8px; align-items: center; }
    .gca2-input { flex: 1; min-width: 0; font: 700 14px Montserrat, sans-serif; border: none; border-radius: 4px; background: #ece5d8; color: #1e1e28; padding: 5px 8px; outline: none; }
    .gca2-oncard { display: flex; align-items: center; gap: 5px; white-space: nowrap; background: none; border: none; cursor: pointer;
      font: 600 11px Montserrat, sans-serif; color: rgba(236,229,216,0.75); padding: 0; }
    .gca2-oncard b { display: inline-block; width: 15px; height: 15px; box-sizing: border-box; border-radius: 3px; border: 1px solid rgba(56,166,194,0.6);
      background: rgba(0,0,0,0.4); color: #000; font-size: 11px; line-height: 13px; text-align: center; }
    .gca2-oncard.on b { background: #38a6c2; border-color: #38a6c2; }
    .gca2-sec { display: grid; grid-template-columns: 92px minmax(0, 1fr); gap: 6px 8px; align-items: center; padding: 8px; border-radius: 6px; background: rgba(0,0,0,0.22); }
    .gca2-lbl { font: 700 12px Montserrat, sans-serif; color: #ffd780; text-shadow: 0 1px 1px #000; }
    .gca2-set { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; min-width: 0; }
    .gca2-seg { display: inline-flex; border-radius: 12px; overflow: hidden; border: 1px solid rgba(56,166,194,0.5); flex: none; }
    .gca2-seg button { padding: 3px 9px; font: 600 12px Montserrat, sans-serif; color: #ccc; background: none; border: none; cursor: pointer; }
    .gca2-seg button.on { background: #38a6c2; color: #000; }
    .gca2-pick { flex: 1 1 150px; min-width: 150px; display: flex; align-items: center; gap: 2px; }
    .gca2-pick .gca-select { font-size: 13px; min-height: 26px; line-height: 18px; padding: 4px 30px 4px 12px; }
    .gca2-pick .gca-select::after { border-width: 6px; right: 10px; }
    .gca2-slot { display: flex; align-items: center; gap: 6px; min-width: 0; }
    .gca2-tick { flex: none; width: 22px; height: 22px; box-sizing: border-box; border-radius: 50%; border: 2px solid rgba(236,229,216,0.35);
      background: none; display: flex; align-items: center; justify-content: center; font-size: 12px; color: transparent; cursor: pointer; padding: 0; }
    .gca2-tick.done { background: #14a76c; border-color: #14a76c; color: #fff; }
    .gca2-slotname { font: 700 12px Montserrat, sans-serif; }
    .gca2-opts { display: flex; flex-wrap: wrap; gap: 4px; min-width: 0; }
    .gca2-o { position: relative; font: 600 11px Montserrat, sans-serif; padding: 3px 8px; border-radius: 11px; border: none;
      background: rgba(255,255,255,0.07); color: rgba(236,229,216,0.7); cursor: pointer; white-space: nowrap; }
    .gca2-o:hover { background: rgba(255,255,255,0.14); }
    .gca2-o.sel { background: #ece5d8; color: #1e1e28; font-weight: 700; padding-left: 20px; }
    .gca2-o.sel i { position: absolute; left: 3px; top: 50%; transform: translateY(-50%); width: 14px; height: 14px; border-radius: 50%;
      background: #38a6c2; color: #000; font: 700 9px/14px Montserrat, sans-serif; font-style: normal; text-align: center; }
    .gca2-o.grab { cursor: grab; touch-action: none; user-select: none; }
    .gca2-o.drag { z-index: 2; cursor: grabbing; box-shadow: 0 2px 8px rgba(0,0,0,0.7); pointer-events: none; }
    .gca2-o.over { box-shadow: 0 0 0 2px #ffd780; }
    .gca2-o.fixed { background: none; color: rgba(236,229,216,0.55); padding-left: 0; cursor: default; }
    .gca2-o.more { background: none; border: 1px dashed rgba(236,229,216,0.3); }
    .gca2-hint { grid-column: 2; font: 600 10px Montserrat, sans-serif; color: rgba(236,229,216,0.45); margin-top: -3px; }
    .gca2-body > .gca2-hint { text-align: center; }
    .gca2-notes { width: 100%; box-sizing: border-box; font: 600 12px Montserrat, sans-serif; border: none; border-radius: 4px; outline: none;
      background: rgba(236,229,216,0.9); color: #1e1e28; padding: 5px 8px; resize: vertical; min-height: 28px; flex: none; }
    @media (max-width: 480px) { .gca2-sec { grid-template-columns: 74px minmax(0, 1fr); } }
  `;
  const styleEl = document.createElement('style');
  styleEl.textContent = css;
  document.head.appendChild(styleEl);

  // ============================================================
  // Small DOM helpers
  // ============================================================
  function el(tag, className, text) {
    const e = document.createElement(tag);
    if (className) e.className = className;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  // ============================================================
  // Character identification
  // ============================================================
  const CHAR_KEY_ATTR = 'data-gc-art-key';

  function identifyCharacters() {
    const list = document.querySelector('[class*="Farm_itemList"]');
    if (!list) return [];
    const counts = {};
    const results = [];
    for (const w of list.querySelectorAll('[class*="ItemPanel_itemWrapper"]')) {
      const img = w.querySelector('[class*="ItemPanel_itemImage"] [class*="containedImage"]');
      const bg = img ? (img.style.backgroundImage || '') : '';
      if (!bg.includes('/char/')) continue; // artifacts are a character-only concept
      const nameEl = w.querySelector('[class*="ItemPanel_itemName"] p');
      if (!nameEl) continue;
      const name = nameEl.textContent.trim();
      const base = `char:${name}`;
      counts[base] = (counts[base] || 0) + 1;
      const key = counts[base] === 1 ? base : `${base}#${counts[base]}`;
      w.setAttribute(CHAR_KEY_ATTR, key);
      results.push({ wrapper: w, key, name });
    }
    return results;
  }

  // ============================================================
  // Card panel
  // ============================================================
  const expanded = new Set();

  function toggleDoneFromCard(charKey, slotKey) {
    const b = activeBuildOf(state.characters[charKey]);
    if (!b) return;
    b.done[slotKey] = !b.done[slotKey];
    saveState();
    refreshPanel(charKey);
  }

  function buildPanel(charKey) {
    const c = state.characters[charKey] || null;
    const b = activeBuildOf(c);
    const isOpen = !!b && expanded.has(charKey);

    const container = el('div');
    container.setAttribute('data-gc-art-panel', charKey);

    const summary = el('div', 'gc-art-summary' + (isOpen ? '' : ' collapsed'));
    summary.appendChild(el('span', 'gc-art-arrow', '▾'));
    summary.appendChild(el('span', '', 'Artifacts'));
    if (b) {
      const extra = c.builds.length > 1 ? `  (${c.builds.length} builds)` : '';
      summary.appendChild(el('span', 'gc-art-build', b.name + extra));
    }
    summary.appendChild(el('span', 'gc-art-count', b ? `${doneCount(b)}/5` : 'no builds'));
    const edit = el('button', 'gc-art-edit', b ? '✎ Edit' : '+ Add');
    edit.setAttribute('data-gc-art-edit', '1');
    edit.addEventListener('click', (e) => { e.stopPropagation(); openEditor(charKey); });
    summary.appendChild(edit);
    summary.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!b) { openEditor(charKey); return; }
      if (expanded.has(charKey)) expanded.delete(charKey); else expanded.add(charKey);
      refreshPanel(charKey);
    });
    container.appendChild(summary);

    if (!b) return container;

    const body = el('div', 'gc-art-body' + (isOpen ? '' : ' gc-art-hidden'));
    const st = setsText(b);
    const setLine = el('div', 'gc-art-set');
    setLine.innerHTML = st ? escapeHtml(st) : '<span class="gc-art-empty">Set: — not set —</span>';
    body.appendChild(setLine);

    // One tile per slot: tick, slot, first main stat (second as "or …",
    // more as "+n"; the full list on hover). Clicking a tile ticks it.
    const tiles = el('div', 'gc-art-tiles');
    for (const def of SLOTS) {
      const done = !!b.done[def.key];
      const t = el(S.artCardChecks ? 'button' : 'div', 'gc-art-tile' + (done ? ' done' : ''));
      t.setAttribute('data-gc-art-check', def.key);
      const mains = def.fixed ? [def.fixed] : b.mains[def.key];
      t.title = `${def.label}: ${mains.length ? mains.join(' › ') : 'not set'}` +
        (S.artCardChecks ? (done ? ' · click to unmark' : ' · click to mark done') : '');
      const more = mains.length === 2 ? `or ${short(mains[1])}` : mains.length > 2 ? `+${mains.length - 1}` : '';
      t.innerHTML = `<span class="n"><b>✔</b>${def.label}</span>` +
        `<span class="m">${mains.length ? escapeHtml(short(mains[0])) : '—'}<small>${more ? escapeHtml(more) : '&nbsp;'}</small></span>`;
      if (S.artCardChecks) {
        t.type = 'button';
        t.addEventListener('click', (e) => { e.stopPropagation(); toggleDoneFromCard(charKey, def.key); });
      }
      tiles.appendChild(t);
    }
    body.appendChild(tiles);
    const subs = el('div', 'gc-art-subs');
    subs.innerHTML = '<b>Subs</b> ' + (b.subs.length ? escapeHtml(b.subs.map(short).join(' › ')) : '<span class="gc-art-empty">not set</span>');
    subs.title = b.subs.join(' › ');
    body.appendChild(subs);
    if (b.notes) body.appendChild(el('div', 'gc-art-notes', b.notes));

    container.appendChild(body);
    return container;
  }

  function findInsertPoint(wrapper) {
    const bar = wrapper.querySelector('[class*="ItemPanel_nameBar"]');
    return (bar && bar.parentElement) || wrapper;
  }

  function signature(charKey) {
    const c = state.characters[charKey];
    return (expanded.has(charKey) ? '1' : '0') + '|' + (c ? JSON.stringify(c) : 'none');
  }

  function placePanel(wrapper, key) {
    const inner = findInsertPoint(wrapper);
    const panel = inner.querySelector(':scope > [data-gc-art-panel]');
    const sig = signature(key);
    if (panel && panel.getAttribute('data-sig') === sig && panel.getAttribute('data-gc-art-panel') === key) return;
    const fresh = buildPanel(key);
    fresh.setAttribute('data-sig', sig);
    if (panel) panel.replaceWith(fresh); else inner.appendChild(fresh);
  }

  function applyPanels() {
    for (const ch of identifyCharacters()) placePanel(ch.wrapper, ch.key);
  }

  // Redraw one card's panel wherever its wrapper currently is — including
  // while the roster's panel view has borrowed it out of the planner list.
  function refreshPanel(charKey) {
    const w = document.querySelector(`[${CHAR_KEY_ATTR}="${CSS.escape(charKey)}"]`);
    if (w) placePanel(w, charKey);
    scheduleApply();
  }

  // ============================================================
  // Custom select (styled like the site's Select)
  // ============================================================
  let openPanel = null; // { close, panel }

  function closeOpenPanel() {
    if (openPanel) { const p = openPanel; openPanel = null; p.close(); }
  }

  // opts: { value, options:[{value,label}], placeholder, onChange, searchable, allowCustom, testId }
  function makeSelect(opts) {
    const wrap = el('div', cls('gca-select-wrap', 'Select_selectWrapper'));
    const pillEl = el('div', cls('gca-select', 'Select_select'));
    const cur = opts.options.find(o => o.value === opts.value);
    const label = cur ? cur.label : (opts.value && opts.allowCustom ? opts.value : '');
    pillEl.textContent = label || opts.placeholder || 'Select…';
    if (!label) pillEl.classList.add('gca-placeholder');
    if (opts.testId) pillEl.setAttribute('data-gca-select', opts.testId);
    pillEl.tabIndex = 0;
    wrap.appendChild(pillEl);

    const open = () => {
      closeOpenPanel();
      const root = editor && editor.root;
      if (!root) return;
      const bg = el('div', cls('gca-bg', 'Select_background'));
      const panel = el('div', cls('gca-options', 'Select_options'));
      const r = pillEl.getBoundingClientRect();
      const width = Math.min(Math.max(r.width, 220), window.innerWidth - 16);
      const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
      const below = window.innerHeight - r.bottom - 12;
      const above = r.top - 12;
      const maxH = Math.max(160, Math.min(340, Math.max(below, above)));
      panel.style.left = left + 'px';
      panel.style.width = width + 'px';
      panel.style.maxHeight = maxH + 'px';
      if (below >= Math.min(220, maxH) || below >= above) panel.style.top = (r.bottom + 4) + 'px';
      else panel.style.bottom = (window.innerHeight - r.top + 4) + 'px';

      let search = null;
      if (opts.searchable) {
        search = el('input', 'gca-search');
        search.type = 'text';
        search.placeholder = opts.allowCustom ? 'Search or type a name…' : 'Search…';
        search.setAttribute('data-gca-search', '1');
        panel.appendChild(search);
      }
      const list = el('div', 'gca-options-list');
      panel.appendChild(list);

      let items = [];
      let hl = -1;
      const hlClass = nc('Select_highlighted');
      const setHl = (i) => {
        hl = i;
        items.forEach((it, j) => {
          it.node.classList.toggle('gca-hl', j === hl);
          if (hlClass) it.node.classList.toggle(hlClass, j === hl);
        });
        if (items[hl]) items[hl].node.scrollIntoView({ block: 'nearest' });
      };
      const close = () => {
        bg.remove(); panel.remove();
        if (openPanel && openPanel.panel === panel) openPanel = null;
      };
      const choose = (v) => { close(); opts.onChange(v); };
      const fill = () => {
        list.innerHTML = '';
        items = [];
        const typed = search ? search.value.trim() : '';
        const q = typed.toLowerCase();
        const shown = opts.options.filter(o => !q || o.label.toLowerCase().includes(q));
        if (opts.allowCustom && q && !opts.options.some(o => o.label.toLowerCase() === q)) {
          shown.push({ value: typed, label: `Use "${typed}"` });
        }
        const selClass = nc('Select_selected');
        for (const o of shown) {
          const node = el('div', cls('gca-option', 'Select_option'));
          if (o.value === opts.value && selClass) node.classList.add(selClass);
          node.appendChild(el('p', '', o.label));
          node.setAttribute('data-gca-option', o.value);
          const idx = items.length;
          node.addEventListener('mouseenter', () => setHl(idx));
          node.addEventListener('mousedown', (e) => { e.preventDefault(); choose(o.value); });
          list.appendChild(node);
          items.push({ node, value: o.value });
        }
        if (!shown.length) list.appendChild(el('div', 'gca-option', 'No matches'));
        const sel = items.findIndex(it => it.value === opts.value);
        setHl(sel >= 0 && !q ? sel : (items.length ? 0 : -1));
      };
      const onKey = (e) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); setHl(Math.min(items.length - 1, hl + 1)); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); setHl(Math.max(0, hl - 1)); }
        else if (e.key === 'Enter') { e.preventDefault(); if (items[hl]) choose(items[hl].value); }
      };
      if (search) { search.addEventListener('input', fill); search.addEventListener('keydown', onKey); }
      else panel.addEventListener('keydown', onKey);
      bg.addEventListener('mousedown', (e) => { e.preventDefault(); closeOpenPanel(); });

      root.appendChild(bg);
      root.appendChild(panel);
      openPanel = { close, panel };
      fill();
      if (search) search.focus(); else { panel.tabIndex = -1; panel.focus(); }
    };
    pillEl.addEventListener('click', open);
    pillEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') { e.preventDefault(); open(); }
    });
    return wrap;
  }

  // ============================================================
  // Pop-up editor
  // ============================================================
  let editor = null; // { root, content, draft, selId, charKey, deleteArmed, deleteTimer }

  function colorButton(color, img, onClick, testId) {
    const b = el('button', cls('gca-cbtn', 'ColorButton_button'));
    b.type = 'button';
    if (testId) b.setAttribute('data-gca-btn', testId);
    b.appendChild(el('div', nc('ColorButton_glow')));
    b.appendChild(el('div', nc('ColorButton_innerborder')));
    const inner = el('div', nc('ColorButton_inner'));
    inner.style.backgroundColor = color;
    b.appendChild(inner);
    const imgWrap = el('div', cls('gca-cimg', 'ColorButton_img'));
    const ci = el('div', 'containedImage');
    ci.style.cssText = `width:100%;height:100%;background-image:url("${img}");background-size:contain;background-repeat:no-repeat;background-position:center;`;
    imgWrap.appendChild(ci);
    b.appendChild(imgWrap);
    b.addEventListener('click', onClick);
    return b;
  }
  // The character's element (from the card's own props), e.g. "Pyro".
  function charElement(charKey) {
    const w = document.querySelector(`[${CHAR_KEY_ATTR}="${CSS.escape(charKey)}"]`);
    if (!w) return '';
    const k = Object.keys(w).find(x => x.startsWith('__reactFiber$'));
    let f = k ? w[k] : null;
    for (let i = 0; i < 10 && f; i++, f = f.return) {
      const p = f.memoizedProps;
      if (p && p.item && p.current) {
        const e = typeof p.item.element === 'string' ? p.item.element : '';
        return e ? e[0].toUpperCase() + e.slice(1).toLowerCase() : '';
      }
    }
    return '';
  }

  function uniqueBuildName(builds, base) {
    const names = new Set(builds.map(b => b.name));
    if (!names.has(base)) return base;
    for (let n = 2; ; n++) if (!names.has(`${base} ${n}`)) return `${base} ${n}`;
  }

  // A stat chip. Picked ones carry their rank.
  function statChip(v, list, testId) {
    const i = list.indexOf(v);
    const c = el('button', 'gca2-o' + (i >= 0 ? ' sel' : ''));
    c.type = 'button';
    c.title = v;
    c.setAttribute('data-gca-opt', `${testId}:${v}`);
    if (i >= 0) c.appendChild(el('i', '', String(i + 1)));
    c.appendChild(document.createTextNode(short(v)));
    return c;
  }

  // Picked substats: drag onto another to move it there; a plain click
  // removes it. Pointer events, so it works with touch too.
  function dragToRank(chip, list, idx) {
    chip.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const box = chip.parentElement;
      const sx = e.clientX, sy = e.clientY;
      let dragging = false, target = -1;
      const over = (x, y) => {
        const hit = document.elementFromPoint(x, y);
        const c = hit && hit.closest && hit.closest('.gca2-o.sel');
        return c && c.parentElement === box && c !== chip ? +c.getAttribute('data-i') : -1;
      };
      const move = (ev) => {
        if (!dragging && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
        if (!dragging) { dragging = true; chip.classList.add('drag'); }
        ev.preventDefault();
        chip.style.transform = `translate(${ev.clientX - sx}px, ${ev.clientY - sy}px)`;
        target = over(ev.clientX, ev.clientY);
        box.querySelectorAll('.gca2-o.sel').forEach(c => c.classList.toggle('over', +c.getAttribute('data-i') === target));
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
        if (!dragging) list.splice(idx, 1);
        else if (target >= 0 && target !== idx) { const [v] = list.splice(idx, 1); list.splice(target, 0, v); }
        renderEditor();
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    });
  }

  function renderEditor() {
    if (!editor) return;
    closeOpenPanel();
    const { content, draft } = editor;
    const scroll = content.scrollTop;
    content.innerHTML = '';
    const rerender = () => renderEditor();
    const b = draft.builds.find(x => x.id === editor.selId) || null;

    // ---- Builds: chips (★ = shown on the card), duplicate, delete ----
    const builds = el('div', 'gca2-builds');
    for (const x of draft.builds) {
      const chip = el('button', 'gca2-chip' + (x.id === editor.selId ? ' on' : ''));
      chip.type = 'button';
      chip.setAttribute('data-gca-build', x.id);
      if (x.id === draft.activeBuild) { const st = el('span', 'gca2-star', '★'); st.title = 'Shown on the card'; chip.appendChild(st); }
      chip.appendChild(document.createTextNode(x.name || 'Untitled'));
      chip.addEventListener('click', () => { editor.selId = x.id; editor.deleteArmed = false; rerender(); });
      builds.appendChild(chip);
    }
    const add = el('button', 'gca2-chip add', '+ New');
    add.type = 'button';
    add.setAttribute('data-gca-btn', 'new');
    add.addEventListener('click', () => {
      const nb = blankBuild(uniqueBuildName(draft.builds, 'Build ' + (draft.builds.length + 1)));
      draft.builds.push(nb);
      if (!draft.activeBuild) draft.activeBuild = nb.id;
      editor.selId = nb.id; editor.deleteArmed = false; rerender();
    });
    builds.appendChild(add);
    if (b) {
      const tools = el('span', 'gca2-tools');
      const dup = el('button', 'gca2-ib', '⧉');
      dup.type = 'button'; dup.title = 'Duplicate this build'; dup.setAttribute('data-gca-btn', 'duplicate');
      dup.addEventListener('click', () => {
        const copy = JSON.parse(JSON.stringify(b));
        copy.id = newId();
        // A copied loadout is a new set of pieces to farm: start it unmarked.
        for (const def of SLOTS) copy.done[def.key] = false;
        copy.name = uniqueBuildName(draft.builds, (b.name || 'Build') + ' (copy)');
        draft.builds.splice(draft.builds.indexOf(b) + 1, 0, copy);
        editor.selId = copy.id; editor.deleteArmed = false; rerender();
      });
      const del = el('button', 'gca2-ib' + (editor.deleteArmed ? ' armed' : ''), editor.deleteArmed ? 'Delete?' : '🗑');
      del.type = 'button';
      del.title = editor.deleteArmed ? 'Click again to delete this build' : 'Delete this build';
      del.setAttribute('data-gca-btn', 'delete');
      del.addEventListener('click', () => {
        if (!editor.deleteArmed) {
          editor.deleteArmed = true;
          clearTimeout(editor.deleteTimer);
          editor.deleteTimer = setTimeout(() => {
            if (editor && editor.deleteArmed) { editor.deleteArmed = false; renderEditor(); }
          }, 3000);
          rerender();
          return;
        }
        const i = draft.builds.indexOf(b);
        draft.builds.splice(i, 1);
        if (draft.activeBuild === b.id) draft.activeBuild = draft.builds[0] ? draft.builds[0].id : null;
        const next = draft.builds[Math.min(i, draft.builds.length - 1)];
        editor.selId = next ? next.id : null;
        editor.deleteArmed = false;
        rerender();
      });
      tools.appendChild(dup);
      tools.appendChild(del);
      builds.appendChild(tools);
    }
    content.appendChild(builds);
    if (!b) {
      content.appendChild(el('div', 'gca2-hint', 'No builds. Confirm to remove artifact goals for this character, or add a build.'));
      content.scrollTop = scroll;
      return;
    }

    // ---- Name + shown on card ----
    const nameRow = el('div', 'gca2-name');
    const name = el('input', 'gca2-input');
    name.type = 'text';
    name.maxLength = 60;
    name.value = b.name;
    name.placeholder = 'Build name, e.g. Main DPS';
    name.setAttribute('data-gca-input', 'name');
    name.addEventListener('input', () => { b.name = name.value; });
    name.addEventListener('change', rerender);
    nameRow.appendChild(name);
    const isActive = draft.activeBuild === b.id;
    const onCard = el('button', 'gca2-oncard' + (isActive ? ' on' : ''));
    onCard.type = 'button';
    onCard.setAttribute('data-gca-check', 'active');
    onCard.innerHTML = `<b>${isActive ? '✓' : ''}</b>Show on card`;
    onCard.addEventListener('click', () => { draft.activeBuild = b.id; rerender(); });
    nameRow.appendChild(onCard);
    content.appendChild(nameRow);

    // ---- Set ----
    const secS = el('div', 'gca2-sec');
    secS.appendChild(el('span', 'gca2-lbl', 'Set'));
    const setBox = el('div', 'gca2-set');
    const seg = el('span', 'gca2-seg');
    for (const [mode, text, id] of [['4pc', '4-pc', 'mode-4pc'], ['2+2', '2 + 2', 'mode-22']]) {
      const m = el('button', b.sets.mode === mode ? 'on' : '', text);
      m.type = 'button';
      m.setAttribute('data-gca-btn', id);
      m.addEventListener('click', () => { b.sets.mode = mode; rerender(); });
      seg.appendChild(m);
    }
    setBox.appendChild(seg);
    const setOpts = ARTIFACT_SETS.map(x => ({ value: x, label: x }));
    const picker = (key, ph) => {
      const w = el('div', 'gca2-pick');
      w.appendChild(makeSelect({
        value: b.sets[key], placeholder: ph, testId: 'set-' + key, searchable: true, allowCustom: true,
        options: setOpts, onChange: (v) => { b.sets[key] = v; rerender(); }
      }));
      if (b.sets[key]) {
        const clr = el('button', 'gca-ib', '✕');
        clr.type = 'button';
        clr.title = 'Clear';
        clr.addEventListener('click', () => { b.sets[key] = ''; rerender(); });
        w.appendChild(clr);
      }
      return w;
    };
    if (b.sets.mode === '4pc') setBox.appendChild(picker('a', '4-pc set…'));
    else { setBox.appendChild(picker('a', 'First 2-pc set…')); setBox.appendChild(picker('b', 'Second 2-pc set…')); }
    secS.appendChild(setBox);
    content.appendChild(secS);

    // ---- Slots: done tick + main stats, click in order of preference ----
    const secM = el('div', 'gca2-sec');
    for (const def of SLOTS) {
      const lab = el('div', 'gca2-slot');
      const tick = el('button', 'gca2-tick' + (b.done[def.key] ? ' done' : ''), '✔');
      tick.type = 'button';
      tick.title = b.done[def.key] ? 'Done · click to unmark' : 'Mark done';
      tick.setAttribute('data-gca-check', 'done-' + def.key);
      tick.addEventListener('click', () => { b.done[def.key] = !b.done[def.key]; rerender(); });
      lab.appendChild(tick);
      lab.appendChild(el('span', 'gca2-slotname', def.label));
      secM.appendChild(lab);
      const opts = el('div', 'gca2-opts');
      if (def.fixed) {
        opts.appendChild(el('span', 'gca2-o fixed', def.fixed));
      } else {
        const list = b.mains[def.key];
        let shown = def.mains;
        // Goblet: the character's own element first; the rest behind "Other".
        const trim = def.key === 'goblet' && editor.element;
        if (trim && !editor.gobletAll) {
          const own = `${editor.element} DMG`;
          shown = def.mains.filter(m => !/ DMG$/.test(m) || m === own || m === 'Physical DMG' || list.includes(m));
        }
        for (const v of shown) {
          const c = statChip(v, list, 'main-' + def.key);
          c.addEventListener('click', () => {
            const i = list.indexOf(v);
            if (i >= 0) list.splice(i, 1); else list.push(v);
            rerender();
          });
          opts.appendChild(c);
        }
        if (trim) {
          const more = el('button', 'gca2-o more', editor.gobletAll ? 'Fewer ▴' : 'Other ▾');
          more.type = 'button';
          more.addEventListener('click', () => { editor.gobletAll = !editor.gobletAll; rerender(); });
          opts.appendChild(more);
        }
      }
      secM.appendChild(opts);
    }
    secM.appendChild(el('span', 'gca2-hint', 'Click in order of preference · numbers show rank · any picked counts'));
    content.appendChild(secM);

    // ---- Substats: picked ones in rank order (drag to reorder), then the rest ----
    const secU = el('div', 'gca2-sec');
    secU.appendChild(el('span', 'gca2-lbl', 'Substats'));
    const subs = el('div', 'gca2-opts');
    b.subs.forEach((v, i) => {
      const c = statChip(v, b.subs, 'subs');
      c.setAttribute('data-i', String(i));
      c.classList.add('grab');
      dragToRank(c, b.subs, i);
      subs.appendChild(c);
    });
    for (const v of SUBSTATS.filter(x => !b.subs.includes(x))) {
      const c = statChip(v, b.subs, 'subs');
      c.addEventListener('click', () => { b.subs.push(v); rerender(); });
      subs.appendChild(c);
    }
    secU.appendChild(subs);
    if (b.subs.length > 1) secU.appendChild(el('span', 'gca2-hint', 'Drag to reorder · click to remove'));
    content.appendChild(secU);

    // ---- Notes ----
    const ta = el('textarea', 'gca2-notes');
    ta.value = b.notes;
    ta.placeholder = 'Notes, e.g. Farm goblet first';
    ta.rows = 1;
    ta.setAttribute('data-gca-input', 'notes');
    ta.addEventListener('input', () => { b.notes = ta.value; });
    content.appendChild(ta);

    content.scrollTop = scroll;
  }

  // The site's ad bars are fixed to the bottom at z-index 99999 and would
  // cover the Cancel/Confirm buttons. Measure them and keep the dialog above.
  function fitModal() {
    if (!editor) return;
    // Ad bars animate in and change height; keep the largest seen while open.
    const reserve = editor.reserve = Math.max(editor.reserve || 0, bottomReserve());
    editor.root.style.paddingBottom = `${reserve}px`;
    editor.modal.style.maxHeight = `calc(100vh - ${reserve + 16}px)`;
  }

  function onEditorKey(e) {
    if (!editor || e.key !== 'Escape') return;
    e.stopImmediatePropagation();
    e.preventDefault();
    if (openPanel) closeOpenPanel(); else closeEditor();
  }

  function openEditor(charKey) {
    if (editor) closeEditor();
    const wrapper = document.querySelector(`[${CHAR_KEY_ATTR}="${CSS.escape(charKey)}"]`);
    const nameEl = wrapper && wrapper.querySelector('[class*="ItemPanel_itemName"] p');
    const title = nameEl ? nameEl.textContent.trim() : charKey.replace(/^char:/, '').replace(/#\d+$/, '');
    const bar = wrapper && wrapper.querySelector('[class*="ItemPanel_nameBar"]');

    const existing = state.characters[charKey];
    const draft = existing ? JSON.parse(JSON.stringify(existing)) : { activeBuild: null, builds: [] };
    if (!draft.builds.length) {
      const nb = blankBuild('Build 1');
      draft.builds.push(nb);
      draft.activeBuild = nb.id;
    }

    const root = el('div', 'gca-root');
    root.setAttribute('data-gca-root', charKey);
    const modal = el('div', 'gca2-win');
    const head = el('div', 'gca2-head');
    head.appendChild(el('span', '', title));
    head.appendChild(el('small', '', '· Artifacts'));
    if (bar && bar.style.background) head.style.background = bar.style.background;
    const content = el('div', 'gca2-body');
    const btns = el('div', 'gca-btns');
    btns.appendChild(colorButton('rgb(252, 68, 69)', '/images/general/cross.png', () => closeEditor(), 'cancel'));
    btns.appendChild(colorButton('rgb(20, 167, 108)', '/images/general/confirm.png', () => confirmEditor(), 'confirm'));
    modal.appendChild(head);
    modal.appendChild(content);
    modal.appendChild(btns);
    root.appendChild(modal);
    document.body.appendChild(root);
    content.addEventListener('scroll', closeOpenPanel);
    window.addEventListener('keydown', onEditorKey, true);

    editor = { root, modal, content, draft, selId: draft.activeBuild, charKey, deleteArmed: false, deleteTimer: null,
      element: charElement(charKey), gobletAll: false };
    fitModal();
    window.addEventListener('resize', fitModal);
    editor.fitTimer = setInterval(fitModal, 500); // ad bars can appear or grow while open
    renderEditor();
  }

  function closeEditor() {
    if (!editor) return;
    closeOpenPanel();
    clearTimeout(editor.deleteTimer);
    clearInterval(editor.fitTimer);
    editor.root.remove();
    editor = null;
    window.removeEventListener('keydown', onEditorKey, true);
    window.removeEventListener('resize', fitModal);
  }

  function confirmEditor() {
    if (!editor) return;
    const { draft, charKey } = editor;
    draft.builds.forEach((b, i) => { b.name = (b.name || '').trim() || `Build ${i + 1}`; });
    const clean = sanitizeCharacter(draft);
    if (clean) state.characters[charKey] = clean;
    else delete state.characters[charKey];
    saveState();
    closeEditor();
    refreshPanel(charKey);
  }

  // ============================================================
  // Apply scheduling + observer
  // ============================================================
  let applyPending = false;
  let suppressUntil = 0;
  function scheduleApply() {
    if (applyPending) return;
    applyPending = true;
    setTimeout(() => {
      applyPending = false;
      try { applyPanels(); suppressUntil = Date.now() + 200; }
      catch (e) { console.error('[gc-artifacts] apply error', e); }
    }, 100);
  }

  switchToProfile(detectProfileKey());
  CLOCK.every(2000, function artifactsProfile() {
    const key = detectProfileKey();
    if (key !== currentProfileKey) { switchToProfile(key); scheduleApply(); }
  }, { onChange: true });

  const observer = new MutationObserver((mutations) => {
    if (Date.now() < suppressUntil) return;
    for (const m of mutations) {
      for (const node of m.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.matches && (node.matches('[data-gc-art-panel]') || node.matches('.gca-root'))) continue;
        if (node.closest && (node.closest('[data-gc-art-panel]') || node.closest('.gca-root'))) continue;
        if (node.matches && (node.matches('[class*="ItemPanel_itemWrapper"]') || node.matches('[class*="Farm_itemList"]'))) {
          scheduleApply(); return;
        }
        if (node.querySelector && node.querySelector('[class*="ItemPanel_itemWrapper"]')) {
          scheduleApply(); return;
        }
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });

  scheduleApply();
  setTimeout(scheduleApply, 600);
  setTimeout(scheduleApply, 1500);
  setTimeout(scheduleApply, 3000);

  // SPA nav
  let lastUrl = location.href;
  CLOCK.every(1000, function artifactsNav() {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      setTimeout(scheduleApply, 400);
      setTimeout(scheduleApply, 1200);
    }
  }, { onChange: true });

  // ============================================================
  // Debug / integration handle
  // ============================================================
  window.__gcArtifacts = tag({
    version: '0.2.0',
    state: () => state,
    profiles: () => allData,
    profileKey: () => currentProfileKey,
    sets: () => ARTIFACT_SETS,
    open: (charKey) => openEditor(charKey),
    close: () => closeEditor(),
    activeBuild: (charKey) => activeBuildOf(state.characters[charKey]),
    reapply: () => scheduleApply()
  });

  console.log('[gc-artifacts] v0.2.0 loaded');
  }

  // ============================================================
  // 6. Module: Section Organizer (+ second row, scroll-wheel, panel collapse)
  //    (was genshincenter.sectionorganizer.user.js 2.1.0; same storage keys)
  // ============================================================
  function moduleSections(S) {

  const SECTION_DATA_ATTR = 'data-gc-section';
  const ITEM_KEY_ATTR = 'data-gc-key';

  const DEFAULT_COLORS = [
    '#e57373', '#f06292', '#ba68c8', '#9575cd',
    '#7986cb', '#64b5f6', '#4dd0e1', '#4db6ac',
    '#81c784', '#aed581', '#ffd54f', '#ffb74d',
    '#ff8a65', '#a1887f', '#90a4ae'
  ];

  const STORAGE_KEY = 'gc-section-organizer-v2';

  // ---- User config ----
  // Scroll-wheel adjusts inventory quantity boxes.
  //   false = only when the box is focused (clicked into)
  //   true  = also when merely hovering the box (lets you scroll-edit
  //           without clicking, but you can't scroll the page past a box)
  const SCROLL_ADJUST_ON_HOVER = S.wheelHover === 'hover';
  const LEGACY_STORAGE_KEY = 'gc-section-organizer-v1';
  const DEFAULT_PROFILE = '__default';

  // ---------- State (per-profile) ----------
  // v2 storage shape: { profiles: { "<profileName>": { sections, assignments } } }
  function defaultState() {
    return { sections: [], assignments: {} };
  }
  const HEX_COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;
  function sanitizeSection(s) {
    if (!s || typeof s !== 'object') return null;
    if (typeof s.id !== 'string' || !s.id) return null;
    return {
      id: s.id,
      name: (typeof s.name === 'string' && s.name.trim()) ? s.name.trim() : 'Unnamed',
      color: (typeof s.color === 'string' && HEX_COLOR_RE.test(s.color)) ? s.color : DEFAULT_COLORS[0],
      collapsed: !!s.collapsed
    };
  }
  function sanitizeProfileState(p) {
    const sections = (Array.isArray(p && p.sections) ? p.sections : [])
      .map(sanitizeSection)
      .filter(Boolean);
    const assignments = {};
    const validIds = new Set(sections.map(s => s.id));
    const rawAssign = (p && p.assignments && typeof p.assignments === 'object') ? p.assignments : {};
    for (const k of Object.keys(rawAssign)) {
      // Drop assignments pointing at sections that don't exist
      if (typeof rawAssign[k] === 'string' && validIds.has(rawAssign[k])) {
        assignments[k] = rawAssign[k];
      }
    }
    return { sections, assignments };
  }
  function sanitizeUi(u) {
    const panelCollapsed = {};
    const raw = (u && u.panelCollapsed && typeof u.panelCollapsed === 'object') ? u.panelCollapsed : {};
    for (const k of Object.keys(raw)) {
      if (raw[k] === true) panelCollapsed[k] = true;
    }
    return { panelCollapsed };
  }

  function loadAllProfiles() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const profiles = {};
        if (parsed.profiles && typeof parsed.profiles === 'object') {
          for (const k of Object.keys(parsed.profiles)) {
            profiles[k] = sanitizeProfileState(parsed.profiles[k]);
          }
        }
        return { profiles, ui: sanitizeUi(parsed.ui) };
      }
      // Migrate legacy v1 (flat, profile-unaware) data into the default bucket.
      const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (legacyRaw) {
        const legacy = sanitizeProfileState(JSON.parse(legacyRaw));
        console.log('[gc-sections] migrated v1 data to per-profile storage');
        return { profiles: { [DEFAULT_PROFILE]: legacy }, ui: sanitizeUi(null) };
      }
    } catch (e) {
      console.error('[gc-sections] load failed, starting fresh', e);
    }
    return { profiles: {}, ui: sanitizeUi(null) };
  }

  let allProfiles = loadAllProfiles();
  let currentProfileKey = DEFAULT_PROFILE;
  let state = null; // set by switchToProfile below

  function saveState() {
    try {
      allProfiles.profiles[currentProfileKey] = state;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(allProfiles));
    } catch (e) { console.error('[gc-sections] save failed', e); }
  }

  // The site shows the active profile name in the header account button.
  function detectProfileKey() {
    const el = document.querySelector('[class*="Header_accBtn"] [class*="Header_number"]');
    const name = el ? el.textContent.trim() : '';
    return name || DEFAULT_PROFILE;
  }

  function isEmptyState(s) {
    return !s || (s.sections.length === 0 && Object.keys(s.assignments).length === 0);
  }

  function switchToProfile(key) {
    if (state && key === currentProfileKey) return;
    if (state) saveState(); // persist outgoing profile first
    const previousKey = currentProfileKey;
    currentProfileKey = key;

    if (!allProfiles.profiles[key]) {
      allProfiles.profiles[key] = defaultState();
    }

    // Migration/race cleanup: data can land in the __default bucket when the
    // header hasn't hydrated yet (or from a v1 upgrade). When we move from
    // __default to a named profile, reconcile:
    //  - default has data, destination empty  -> adopt data into destination
    //  - default empty                        -> prune the cruft bucket
    //  - both have data                       -> keep both, warn (no data loss)
    if (previousKey === DEFAULT_PROFILE && key !== DEFAULT_PROFILE) {
      const def = allProfiles.profiles[DEFAULT_PROFILE];
      const dest = allProfiles.profiles[key];
      if (!isEmptyState(def) && isEmptyState(dest)) {
        allProfiles.profiles[key] = def;
        delete allProfiles.profiles[DEFAULT_PROFILE];
        console.log(`[gc-sections] adopted default-bucket data into profile "${key}"`);
      } else if (isEmptyState(def)) {
        delete allProfiles.profiles[DEFAULT_PROFILE];
      } else {
        console.warn(`[gc-sections] both default bucket and profile "${key}" contain data; keeping both. Use __gcSections.profiles() to inspect.`);
      }
    }

    state = allProfiles.profiles[key];
    saveState();
    console.log(`[gc-sections] active profile: "${key}"`);
  }
  switchToProfile(detectProfileKey());

  // Poll for profile switches (the header updates when the user changes
  // profile in account settings — no reliable event to hook).
  CLOCK.every(2000, function sectionsProfile() {
    const key = detectProfileKey();
    if (key !== currentProfileKey) {
      switchToProfile(key);
      scheduleRender(true);
    }
  }, { onChange: true });

  function genId() {
    return 'sec-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
  }
  function pickColor() {
    const used = new Set(state.sections.map(s => s.color));
    for (const c of DEFAULT_COLORS) if (!used.has(c)) return c;
    return DEFAULT_COLORS[state.sections.length % DEFAULT_COLORS.length];
  }
  function getSectionById(id) {
    return state.sections.find(s => s.id === id);
  }

  // ---------- Styles ----------
  const css = `
    /* ---- Section title bar (styled after the site's card name bars) ---- */
    .gc-section-header {
      width: 100%;
      box-sizing: border-box;
      /* Span the full row regardless of whether the parent is grid or flex */
      grid-column: 1 / -1;
      flex-basis: 100%;
      /* A flat bar tinted 16% toward the section colour */
      background: color-mix(in srgb, var(--sec-color, #888) 16%, rgb(30, 34, 49));
      border-radius: 6px 6px 0 0;
      border-bottom: 1px solid color-mix(in srgb, var(--sec-color, #888) 45%, transparent);
      padding: 4px 8px 4px 0;
      margin: 0;
      min-height: 38px;
      display: flex;
      align-items: center;
      gap: 8px;
      font-family: 'Montserrat', sans-serif;
      color: #ece5d8;
    }
    .gc-section-header[data-collapsed="true"] { border-radius: 6px; border-bottom: none; }
    /* Collapse arrow: the site's own (same as the Options panel) */
    .gc-section-toggle {
      cursor: pointer;
      user-select: none;
      flex-shrink: 0;
      width: 18px; height: 18px;
      margin-left: 10px;
      background: url("/images/general/wup.png") center / contain no-repeat;
      transition: transform 0.2s;
    }
    .gc-section-header[data-collapsed="true"] .gc-section-toggle { transform: rotate(180deg); }
    .gc-section-name {
      flex: 0 1 auto;
      min-width: 0;
      cursor: pointer;
      font-size: 15px;
      font-weight: 700;
      color: #ece5d8;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .gc-section-count {
      flex-shrink: 0;
      font-size: 11px;
      font-weight: 600;
      color: rgba(236, 229, 216, 0.65);
      background: rgba(0, 0, 0, 0.22);
      border-radius: 9px;
      padding: 2px 8px;
      white-space: nowrap;
    }
    .gc-section-count b { color: #ffb86b; font-weight: 700; }
    .gc-section-avatars { display: flex; gap: 3px; min-width: 0; overflow: hidden; cursor: pointer; }
    .gc-section-avatars i { width: 24px; height: 24px; flex: none; border-radius: 50%; background: #2b3047 center / cover no-repeat;
      border: 1px solid rgba(255, 255, 255, 0.15); }
    .gc-section-avatars i.p { opacity: 0.4; filter: grayscale(1); }
    /* Generic small button (also used by the export/import dialog) */
    .gc-btn {
      background: rgba(255, 255, 255, 0.08);
      border: 1px solid rgba(255, 255, 255, 0.18);
      border-radius: 4px;
      padding: 3px 8px;
      font-size: 11px;
      cursor: pointer;
      font-family: 'Montserrat', sans-serif;
      color: #ece5d8;
      font-weight: 600;
      transition: background 0.15s, border-color 0.15s;
    }
    .gc-btn:hover { background: rgba(255, 255, 255, 0.18); border-color: rgba(255, 255, 255, 0.35); }
    .gc-btn:disabled { opacity: 0.3; cursor: default; }
    .gc-btn:disabled:hover { background: rgba(255, 255, 255, 0.08); border-color: rgba(255, 255, 255, 0.18); }
    .gc-btn-danger:hover { background: rgba(220, 80, 80, 0.35); border-color: rgba(255, 120, 120, 0.6); color: #ffd5d5; }
    /* Title-bar buttons: the pause/resume toggle and ⋯ */
    .gc-section-controls { display: flex; gap: 6px; flex-shrink: 0; margin-left: auto; }
    .gc-section-header .gc-btn {
      display: inline-flex; align-items: center; justify-content: center;
      width: 28px; height: 28px; padding: 0;
      border-radius: 50%; border: none;
      background: rgba(0, 0, 0, 0.25);
      color: #ece5d8;
      font-family: "Segoe UI Symbol", "Noto Sans Symbols 2", 'Montserrat', sans-serif;
      font-size: 13px; font-weight: 700; line-height: 1;
    }
    .gc-section-header .gc-btn:hover:not(:disabled) { background: rgba(0, 0, 0, 0.45); border: none; }
    .gc-section-header .gc-btn:disabled { opacity: 0.35; }
    .gc-color-swatch {
      width: 16px; height: 16px;
      border-radius: 3px;
      border: 1px solid rgba(255,255,255,0.35);
      cursor: pointer;
      flex-shrink: 0;
      box-shadow: 0 0 0 1px rgba(0,0,0,0.3);
    }

    /* Space between sections so neighbouring boxes don't touch */
    .gc-has-boxes > [data-gc-section-header] ~ [data-gc-section-header] { margin-top: 14px; }

    /* ---- Unassigned: the same bar in grey, no buttons and no box ---- */
    .gc-section-header.gc-unassigned-header {
      --sec-color: #8a8f9e;
      background: color-mix(in srgb, #8a8f9e 8%, rgb(30, 34, 49));
      border: 1px solid rgba(138, 143, 158, 0.45);
      border-radius: 6px;
      padding-left: 12px;
      margin: 14px 0 0;
    }
    .gc-unassigned-header .gc-section-name { cursor: default; }

    /* ---- Section box: drawn BEHIND the section's cards ----
       The cards stay direct children of the site's list (React owns them);
       the box is a separate element sized to cover title bar + cards. */
    .gc-has-boxes { position: relative; }
    .gc-has-boxes > :not(.gc-section-box) { position: relative; z-index: 1; }
    .gc-sec-outline .gc-section-header:not(.gc-unassigned-header) { background: rgba(30, 34, 49, 0.55); }
    .gc-sec-outline .gc-section-header .gc-section-name { color: var(--sec-color, #ece5d8); }
    .gc-sec-outline .gc-section-box { background: transparent; }
    .gc-section-box {
      position: absolute;
      z-index: 0;
      pointer-events: none;
      border-radius: 7px;
      /* The body: 8% toward the section colour, framed in it */
      background: color-mix(in srgb, var(--sec-color, #888) 8%, rgb(30, 34, 49));
      border: 1.5px solid var(--sec-color, #888);
      box-shadow: 0 0 6px rgba(0, 0, 0, 0.6);
    }

    /* ---- Per-card section button (name bar, right, beside pause) ---- */
    .gc-sec-btn { left: auto !important; right: 80px; }
    .gc-sec-dot { width: 14px; height: 14px; margin: auto; border-radius: 50%; background: var(--dot, #8a8f9e);
      box-shadow: 0 0 0 2px rgba(0, 0, 0, 0.5); position: relative; top: 50%; transform: translateY(-50%); }
    .gc-menu {
      position: absolute;
      background: rgba(22, 32, 58, 0.97);
      border: 1px solid rgba(255, 255, 255, 0.2);
      border-radius: 6px;
      box-shadow: 0 6px 18px rgba(0,0,0,0.5);
      z-index: 10000;
      min-width: 180px;
      max-height: 320px;
      overflow-y: auto;
      overflow-x: hidden;
      font-family: 'Montserrat', sans-serif;
      font-size: 13px;
      padding: 4px 0;
      color: #ece5d8;
    }
    .gc-menu button {
      display: flex;
      align-items: center;
      gap: 8px;
      width: 100%;
      box-sizing: border-box;
      text-align: left;
      padding: 8px 12px;
      background: none;
      border: none;
      cursor: pointer;
      font: inherit;
      color: #ece5d8;
    }
    .gc-menu button:hover { background: rgba(255, 255, 255, 0.1); }
    .gc-menu button:disabled { cursor: default; color: rgba(236, 229, 216, 0.45); font-style: italic; }
    .gc-menu button:disabled:hover { background: none; }
    .gc-menu-sep {
      height: 1px;
      background: rgba(255, 255, 255, 0.15);
      margin: 4px 0;
    }
    .gc-tools-menu { min-width: 220px; max-height: min(620px, calc(100vh - 24px)); }
    .gc-menu-head { padding: 6px 12px 2px; font: 700 10.5px Montserrat, sans-serif; letter-spacing: 0.6px;
      text-transform: uppercase; color: #ffd780; opacity: 0.8; }
    /* Phones: names under the round buttons */
    .gc-phone-row [data-gc-cap] { position: relative; overflow: visible !important; margin-bottom: 15px !important; }
    .gc-phone-row [data-gc-cap]::after { content: attr(data-gc-cap); position: absolute; top: calc(100% + 3px); left: 50%; transform: translateX(-50%);
      font: 600 10.5px/1.1 Montserrat, sans-serif; color: rgba(236, 229, 216, 0.85); white-space: nowrap; pointer-events: none;
      text-shadow: 0 1px 2px #000; }
    .gc-color-grid {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      gap: 6px;
      padding: 8px;
    }
    .gc-color-grid .gc-color-swatch { width: 24px; height: 24px; border-radius: 50%; padding: 0; }
    .gc-color-grid .gc-color-swatch.on { box-shadow: 0 0 0 2px #fff; }
    .gc-sec-menu { min-width: 210px; max-height: calc(100vh - 24px); }
    .gc-sec-namerow { padding: 6px 10px 2px; }
    .gc-sec-input { width: 100%; box-sizing: border-box; font: 700 13px Montserrat, sans-serif; border: none; border-radius: 4px;
      background: #ece5d8; color: #1e1e28; padding: 5px 8px; outline: none; }
    .gc-menu button.gc-danger { color: #ff8a8a; }
    .gc-menu button.gc-danger.armed { background: rgba(252, 68, 69, 0.85); color: #fff; }
    .gc-menu-dot { width: 10px; height: 10px; border-radius: 50%; flex: none; }
    .gc-menu-check { margin-left: auto; color: #38a6c2; }
    .gc-menu button.gc-menu-dim { color: rgba(236, 229, 216, 0.65); }
    /* --- Panel collapse (Summary / Schedule) --- */
    .gc-cat-toggle { cursor: pointer; user-select: none; }
    .gc-cat-toggle:hover { text-decoration: underline dotted; text-underline-offset: 3px; }
    .gc-cat-toggle.gc-cat-dim { opacity: 0.55; }
    .gc-cat-arrow {
      display: inline-block;
      margin-left: 6px;
      font-size: 0.75em;
      transition: transform 0.2s;
      transform-origin: 50% 50%;
    }
    .gc-cat-arrow.gc-cat-closed { transform: rotate(-90deg); }
    .gc-panel-hidden { display: none !important; }
    .gc-fade-in { animation: gcFadeIn 0.18s ease; }
    @keyframes gcFadeIn { from { opacity: 0; } to { opacity: 1; } }
    /* --- Modal (export/import) --- */
    .gc-modal-overlay {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.55);
      z-index: 20000;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .gc-modal {
      background: rgba(22, 32, 58, 0.98);
      border: 1px solid rgba(255, 255, 255, 0.2);
      border-radius: 8px;
      box-shadow: 0 8px 30px rgba(0,0,0,0.6);
      padding: 16px;
      width: min(560px, 92vw);
      font-family: 'Montserrat', sans-serif;
      color: #ece5d8;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .gc-modal h3 { margin: 0; font-size: 15px; }
    .gc-modal p { margin: 0; font-size: 12px; color: rgba(236,229,216,0.7); }
    .gc-modal textarea {
      width: 100%;
      box-sizing: border-box;
      height: 160px;
      resize: vertical;
      background: rgba(0, 0, 0, 0.35);
      border: 1px solid rgba(255, 255, 255, 0.2);
      border-radius: 4px;
      color: #ece5d8;
      font-family: monospace;
      font-size: 11px;
      padding: 8px;
    }
    .gc-modal-buttons {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
    }
    .gc-modal-buttons .gc-btn { font-size: 12px; padding: 6px 14px; }
  `;
  const styleEl = document.createElement('style');
  styleEl.textContent = css;
  document.head.appendChild(styleEl);

  // ---------- DOM helpers ----------
  function getItemList() {
    return document.querySelector('[class*="Farm_itemList"]');
  }

  function identifyItems() {
    const list = getItemList();
    if (!list) return [];
    const wrappers = Array.from(list.querySelectorAll('[class*="ItemPanel_itemWrapper"]'));
    const counts = {};
    const results = [];
    let migrated = false;
    for (const w of wrappers) {
      const nameEl = w.querySelector('[class*="ItemPanel_itemName"] p');
      if (!nameEl) continue;
      const name = nameEl.textContent.trim();
      const img = w.querySelector('[class*="ItemPanel_itemImage"] [class*="containedImage"]');
      let type = 'item';
      if (img) {
        const bg = img.style.backgroundImage || '';
        if (bg.includes('/char/')) type = 'char';
        else if (bg.includes('/weapons/')) type = 'weapon';
      }
      const baseKey = `${type}:${name}`;
      counts[baseKey] = (counts[baseKey] || 0) + 1;
      const legacy = counts[baseKey] === 1 ? baseKey : `${baseKey}#${counts[baseKey]}`;
      // Cards are keyed by their planner entry id (the site's own React key),
      // so two copies of the same weapon stay told apart whatever the order.
      // Custom characters have no id (the site keys them by position), so
      // they keep the name-based key.
      const id = entryIdOf(w);
      let key = legacy;
      if (id !== null) {
        key = `e:${id}`;
        if (state.assignments[key] === undefined && state.assignments[legacy] !== undefined) {
          state.assignments[key] = state.assignments[legacy];   // one-time move from the old name key
          delete state.assignments[legacy];
          migrated = true;
        }
      }
      w.setAttribute(ITEM_KEY_ATTR, key);
      results.push({ wrapper: w, slot: w.parentElement, key, name, type });
    }
    if (migrated) saveState();
    return results;
  }
  // The planner entry id the site keys this card with, or null (custom).
  function entryIdOf(wrapper) {
    let f = getFiber(wrapper);
    for (let d = 0; f && d < 6; d++, f = f.return) {
      if (f.key == null) continue;
      const k = String(f.key);
      // Numbers when not signed in; cuid text ids (cm…) when signed in.
      // Custom cards are keyed "custom<n>" by position: no id.
      return /^(\d+|c[a-z0-9]{15,40})$/.test(k) ? k : null;
    }
    return null;
  }

  // ---------- Section header element ----------
  function moveSection(secId, dir) {
    const idx = state.sections.findIndex(s => s.id === secId);
    if (idx === -1) return;
    const target = idx + dir;
    if (target < 0 || target >= state.sections.length) return;
    const [sec] = state.sections.splice(idx, 1);
    state.sections.splice(target, 0, sec);
    saveState();
    scheduleRender(true);
  }

  // Card portrait (or weapon picture) of an item, for the collapsed preview.
  function itemPicture(wrapper) {
    const img = wrapper.querySelector('[class*="ItemPanel_itemImage"] [class*="containedImage"]');
    return img ? (img.style.backgroundImage || '') : '';
  }
  function countText(total, paused) {
    return `${total} item${total === 1 ? '' : 's'}` + (paused ? ` · <b>${paused} paused</b>` : '');
  }

  // Title bar: arrow, name, count (+ who's inside when collapsed), one
  // pause/resume toggle and a ⋯ menu for everything else.
  function createSectionHeader(sec, groupItems) {
    const h = document.createElement('div');
    h.className = 'gc-section-header';
    h.setAttribute('data-gc-section-header', sec.id);
    h.setAttribute('data-collapsed', sec.collapsed ? 'true' : 'false');
    h.style.setProperty('--sec-color', sec.color);

    const toggleCollapse = () => {
      sec.collapsed = !sec.collapsed;
      saveState();
      scheduleRender(true);
    };

    const toggle = document.createElement('span');
    toggle.className = 'gc-section-toggle';
    toggle.title = sec.collapsed ? 'Expand' : 'Collapse';
    toggle.setAttribute('role', 'button');
    toggle.setAttribute('aria-label', toggle.title);
    toggle.addEventListener('click', toggleCollapse);
    h.appendChild(toggle);

    const name = document.createElement('div');
    name.className = 'gc-section-name';
    name.textContent = sec.name;
    name.title = sec.collapsed ? 'Click to expand' : 'Click to collapse';
    name.addEventListener('click', toggleCollapse);
    h.appendChild(name);

    const paused = groupItems.filter(it => isItemPaused(it.wrapper)).length;
    const count = document.createElement('span');
    count.className = 'gc-section-count';
    count.innerHTML = countText(groupItems.length, paused);
    h.appendChild(count);

    if (sec.collapsed && groupItems.length && S.secPortraits) {
      const av = document.createElement('span');
      av.className = 'gc-section-avatars';
      av.addEventListener('click', toggleCollapse);
      for (const it of groupItems) {
        const i = document.createElement('i');
        i.setAttribute('data-gc-av', it.key);
        i.title = it.name;
        i.style.backgroundImage = itemPicture(it.wrapper);
        if (isItemPaused(it.wrapper)) i.className = 'p';
        av.appendChild(i);
      }
      h.appendChild(av);
    }

    const controls = document.createElement('div');
    controls.className = 'gc-section-controls';
    const anyActive = groupItems.length > paused;
    const pr = document.createElement('button');
    pr.type = 'button';
    pr.className = 'gc-btn gc-sec-pause';
    pr.textContent = anyActive ? '⏸' : '▶';
    pr.title = anyActive ? 'Pause everything in this section' : 'Resume everything in this section';
    pr.disabled = !groupItems.length;
    pr.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleSectionPause(sec.id, pr.textContent === '⏸');
    });
    controls.appendChild(pr);
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'gc-btn gc-sec-more';
    more.textContent = '⋯';
    more.title = 'Rename, colour, move, pause, delete';
    more.addEventListener('click', (e) => { e.stopPropagation(); showSectionMenu(e, sec); });
    controls.appendChild(more);
    h.appendChild(controls);
    return h;
  }

  function createUnassignedHeader(itemCount) {
    const h = document.createElement('div');
    h.className = 'gc-section-header gc-unassigned-header';
    h.setAttribute('data-gc-unassigned-header', 'true');

    const name = document.createElement('div');
    name.className = 'gc-section-name';
    name.textContent = 'Unassigned';
    name.style.cursor = 'default';
    h.appendChild(name);

    const count = document.createElement('span');
    count.className = 'gc-section-count';
    count.textContent = `${itemCount} item${itemCount === 1 ? '' : 's'}`;
    h.appendChild(count);

    return h;
  }

  // The section's ⋯ menu: name box, colours, move, pause/resume, delete.
  // Delete asks for a second click inside the menu (no browser pop-ups).
  function showSectionMenu(e, sec, focusName) {
    closeMenu();
    const menu = document.createElement('div');
    menu.className = 'gc-menu gc-sec-menu';
    const anchor = e.currentTarget;
    const rename = () => {
      const v = input.value.trim();
      if (v && v !== sec.name) { sec.name = v; saveState(); scheduleRender(true); }
    };
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 40;
    input.value = sec.name;
    input.className = 'gc-sec-input';
    input.setAttribute('aria-label', 'Section name');
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') { ev.preventDefault(); rename(); closeMenu(); }
    });
    input.addEventListener('change', rename);
    const nameRow = document.createElement('div');
    nameRow.className = 'gc-sec-namerow';
    nameRow.appendChild(input);
    menu.appendChild(nameRow);

    const grid = document.createElement('div');
    grid.className = 'gc-color-grid';
    for (const color of DEFAULT_COLORS) {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'gc-color-swatch' + (color === sec.color ? ' on' : '');
      sw.style.background = color;
      sw.title = 'Use this colour';
      sw.addEventListener('click', () => { rename(); closeMenu(); sec.color = color; saveState(); scheduleRender(true); });
      grid.appendChild(sw);
    }
    menu.appendChild(grid);

    const sep = () => { const d = document.createElement('div'); d.className = 'gc-menu-sep'; menu.appendChild(d); };
    const item = (label, fn, disabled, cls2) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.disabled = !!disabled;
      if (cls2) b.className = cls2;
      b.addEventListener('click', (ev) => { ev.stopPropagation(); fn(b); });
      menu.appendChild(b);
      return b;
    };
    const idx = state.sections.findIndex(x => x.id === sec.id);
    sep();
    item('▲ Move up', () => { rename(); closeMenu(); moveSection(sec.id, -1); }, idx <= 0);
    item('▼ Move down', () => { rename(); closeMenu(); moveSection(sec.id, 1); }, idx >= state.sections.length - 1);
    sep();
    item('⏸ Pause all', () => { rename(); closeMenu(); toggleSectionPause(sec.id, true); });
    item('▶ Resume all', () => { rename(); closeMenu(); toggleSectionPause(sec.id, false); });
    sep();
    let armed = false;
    item('✕ Delete section', (b) => {
      if (!armed) {
        armed = true;
        b.textContent = '✕ Click again to delete';
        b.classList.add('armed');
        b.title = 'Its cards become unassigned';
        return;
      }
      closeMenu();
      state.sections = state.sections.filter(x => x.id !== sec.id);
      for (const k in state.assignments) {
        if (state.assignments[k] === sec.id) delete state.assignments[k];
      }
      saveState();
      scheduleRender(true);
    }, false, 'gc-danger');

    openMenu(menu, { currentTarget: anchor });
    // Open towards the left, under the ⋯ button.
    requestAnimationFrame(() => {
      const r = anchor.getBoundingClientRect();
      const mr = menu.getBoundingClientRect();
      menu.style.left = Math.max(8, r.right - mr.width) + window.scrollX + 'px';
      if (focusName) { input.focus(); input.select(); }
    });
  }

  // "+ Section": add it straight away and open its menu with the name
  // selected, so typing renames it.
  function handleAddSection() {
    const sec = { id: genId(), name: `Section ${state.sections.length + 1}`, color: pickColor(), collapsed: false };
    state.sections.push(sec);
    saveState();
    reorderAndRender();
    const h = document.querySelector(`[data-gc-section-header="${CSS.escape(sec.id)}"]`);
    const more = h && h.querySelector('.gc-sec-more');
    if (!more) return;
    h.scrollIntoView({ block: 'center' });
    showSectionMenu({ currentTarget: more }, sec, true);
  }

  // ---------- Tools: export / import / collapse / expand ----------
  function setAllCollapsed(collapsed) {
    for (const sec of state.sections) sec.collapsed = collapsed;
    saveState();
    scheduleRender(true);
  }

  // Modal with a textarea — used by export/import because prompt() caps
  // input around ~2000 chars and silently truncates larger pastes.
  // ---------- Planner order sync ----------
  // Writes to the site's own roster order. Safety rules, all enforced below:
  //  * Reorder by PERMUTING INDICES only — entries are never rebuilt from a
  //    key lookup, so membership cannot change. (An earlier id-keyed rebuild
  //    silently collapsed entries that shared a blank id.)
  //  * Verify the index list is a true permutation of 0..n-1 before writing.
  //  * Assert array length is identical before and after.
  //  * Store the applied permutation so undo survives a page refresh.
  const ORDER_BACKUP_KEY = 'gc-section-order-backup';

  const getFiber = (el) => SITE.fiberOf(el);
  // React double-buffers fibers: the fiber linked from a DOM node can be the
  // stale copy, whose props (selection, index) lag one render behind. The
  // container's root always points at the committed tree, so walk from there.
  function liveRootFiber() {
    return SITE.rootFiber();
  }

  function isCardProps(p) {
    return !!(p && typeof p === 'object' && typeof p.index === 'number' && p.item && p.current);
  }
  // One DFS over the committed tree: finds the hub and maps each card
  // wrapper element -> its selection index.
  function scanLiveTree() {
    const out = { hub: null, indexByWrapper: new Map() };
    const root = liveRootFiber();
    if (!root) return out;
    const stack = [[root, null]];
    let steps = 0;
    while (stack.length && steps < 400000) {
      const [f, inherited] = stack.pop(); steps++;
      const p = f.memoizedProps;
      if (!out.hub && p && typeof p === 'object' && Array.isArray(p.selection) && typeof p.setSelection === 'function') out.hub = p;
      const cardProps = isCardProps(p) ? p : inherited;
      const el = f.stateNode;
      if (cardProps && typeof f.type === 'string' && el && el.nodeType === 1 &&
          String(el.className).includes('ItemPanel_itemWrapper')) {
        out.indexByWrapper.set(el, cardProps.index);
      }
      if (f.sibling) stack.push([f.sibling, inherited]);
      if (f.child) stack.push([f.child, cardProps]);
    }
    return out;
  }
  let LIVE_SCAN = null;
  function findSelectionHub() {
    LIVE_SCAN = scanLiveTree();
    if (LIVE_SCAN.hub) return LIVE_SCAN.hub;
    // Fallback: old walk-up from a card (may be one render stale).
    const card = document.querySelector('[class*="ItemPanel_itemWrapper"]');
    if (!card) return null;
    let n = getFiber(card), d = 0;
    while (n && d < 30) {
      const p = n.memoizedProps;
      if (p && typeof p === 'object' && Array.isArray(p.selection) && typeof p.setSelection === 'function') return p;
      n = n.return; d++;
    }
    return null;
  }
  // Each card's component props carry `index` — its slot in the selection
  // array. This is the mapping; no name or id matching is involved.
  // Uses the scan made by the preceding findSelectionHub() call.
  function cardSelectionIndex(wrapper) {
    if (LIVE_SCAN && LIVE_SCAN.indexByWrapper.has(wrapper)) return LIVE_SCAN.indexByWrapper.get(wrapper);
    let n = getFiber(wrapper), d = 0;
    while (n && d < 30) {
      const p = n.memoizedProps;
      if (isCardProps(p)) return p.index;
      n = n.return; d++;
    }
    return null;
  }

  function isPermutation(order, n) {
    if (!Array.isArray(order) || order.length !== n) return false;
    const seen = new Uint8Array(n);
    for (const i of order) {
      if (typeof i !== 'number' || !Number.isInteger(i) || i < 0 || i >= n) return false;
      if (seen[i]) return false;
      seen[i] = 1;
    }
    return true;
  }

  async function syncOrderToPlanner() {
    const hub = findSelectionHub();
    if (!hub) {
      notifyBad('Could not reach the planner\u2019s roster state.\nThe site may have changed; order sync is unavailable.');
      return;
    }
    if (state.sections.length === 0) {
      notifyBad('No sections to sync. Create a section and assign some items first.');
      return;
    }

    // Every entry must be visible, or we can't map hidden ones to a slot.
    let restoreMode = null;
    if (getInactivePanelMode() === 'Hide') {
      if (!setInactivePanelMode('End')) {
        notifyBad('Could not temporarily change "Inactive Panel Options".\nSet it to Priority or End and try again.');
        return;
      }
      restoreMode = 'Hide';
      await new Promise(r => setTimeout(r, 300));
    }

    const finish = () => { if (restoreMode) setInactivePanelMode(restoreMode); };

    const n = hub.selection.length;
    const items = identifyItems();

    if (items.length !== n) {
      finish();
      notifyBad(`Aborted — safety check failed.\n\nThe planner holds ${n} entries but only ${items.length} are on screen. ` +
            'Nothing was changed.');
      return;
    }

    // Map each visible card to its slot in the selection array.
    const entries = [];
    for (const it of items) {
      const idx = cardSelectionIndex(it.wrapper);
      if (idx === null) {
        finish();
        notifyBad('Aborted — could not read a card\u2019s planner position. Nothing was changed.');
        return;
      }
      entries.push({ key: it.key, idx });
    }

    // Group slots by section, keeping each group's existing relative order.
    const bySection = new Map(state.sections.map(s => [s.id, []]));
    const unassigned = [];
    for (const e of entries) {
      const sid = state.assignments[e.key];
      if (sid && bySection.has(sid)) bySection.get(sid).push(e.idx);
      else unassigned.push(e.idx);
    }
    const newOrder = [];
    for (const s of state.sections) newOrder.push(...bySection.get(s.id));
    newOrder.push(...unassigned);

    if (!isPermutation(newOrder, n)) {
      finish();
      notifyBad('Aborted — the computed order failed its integrity check. Nothing was changed.');
      return;
    }

    const summary = state.sections
      .map(s => `  ${s.name}: ${bySection.get(s.id).length}`)
      .join('\n') + `\n  (unassigned): ${unassigned.length}`;
    const go = await askConfirm({
      title: `Reorder all ${n} planner entries to match your sections?`,
      body: `${summary}\n\nThis changes the site’s own order (what Manage Priority controls). You can revert with “Undo order sync”.`,
      ok: 'Reorder'
    });
    // The planner could have changed while the box was open: check again.
    if (!go || !Array.isArray(hub.selection) || hub.selection.length !== n) {
      finish();
      if (go) notifyBad('The planner changed while you were deciding. Nothing was changed; try again.');
      return;
    }

    const next = newOrder.map(i => hub.selection[i]);
    if (next.length !== n || next.some(e => e === undefined)) {
      finish();
      notifyBad('Aborted — the reordered list did not match the original length. Nothing was changed.');
      return;
    }

    try {
      localStorage.setItem(ORDER_BACKUP_KEY, JSON.stringify({
        at: new Date().toISOString(), profile: currentProfileKey, order: newOrder
      }));
    } catch (e) { console.warn('[gc-sections] could not save undo data', e); }

    hub.setSelection(next);
    finish();
    console.log(`[gc-sections] order sync applied to ${n} entries`);
    setTimeout(() => scheduleRender(true), 250);
  }

  async function undoOrderSync() {
    const hub = findSelectionHub();
    if (!hub) { notifyBad('Could not reach the planner\u2019s roster state.'); return; }
    let saved;
    try { saved = JSON.parse(localStorage.getItem(ORDER_BACKUP_KEY) || 'null'); }
    catch (e) { saved = null; }
    if (!saved || !Array.isArray(saved.order)) { notifyBad('No order sync to undo.'); return; }

    const n = hub.selection.length;
    if (saved.order.length !== n) {
      notifyBad(`Cannot undo — the planner now holds ${n} entries but the saved order covers ${saved.order.length}. ` +
            'Entries were added or removed since the sync, so reverting could misplace them.');
      return;
    }
    if (!isPermutation(saved.order, n)) { notifyBad('Cannot undo — saved order failed its integrity check.'); return; }

    // current[j] === previous[order[j]], so previous[i] === current[inverse[i]]
    const inverse = new Array(n);
    for (let j = 0; j < n; j++) inverse[saved.order[j]] = j;
    if (!isPermutation(inverse, n)) { notifyBad('Cannot undo — inverse order failed its integrity check.'); return; }

    const restored = inverse.map(j => hub.selection[j]);
    if (restored.length !== n || restored.some(e => e === undefined)) {
      notifyBad('Cannot undo — restored list length mismatch. Nothing was changed.');
      return;
    }
    const withSections = !!(saved.assignments && typeof saved.assignments === 'object');
    if (!(await askConfirm({ title: withSections ? 'Undo priority change?' : 'Undo order sync?',
      body: `Put all ${n} planner entries back in the order from before${withSections ? ', with their previous sections and section order' : ' the last sync'}.`,
      ok: 'Undo' }))) return;
    if (!Array.isArray(hub.selection) || hub.selection.length !== n) { notifyBad('The planner changed while you were deciding. Nothing was changed.'); return; }

    hub.setSelection(restored);
    if (withSections) {
      state.assignments = saved.assignments;
      if (Array.isArray(saved.sections)) {
        const byId = new Map(state.sections.map(x => [x.id, x]));
        const ordered = saved.sections.map(id => byId.get(id)).filter(Boolean);
        state.sections = ordered.concat(state.sections.filter(x => !saved.sections.includes(x.id)));
      }
      saveState();
    }
    localStorage.removeItem(ORDER_BACKUP_KEY);
    console.log(`[gc-sections] order sync undone for ${n} entries`);
    setTimeout(() => scheduleRender(true), 250);
  }

  function hasOrderBackup() {
    try { return !!JSON.parse(localStorage.getItem(ORDER_BACKUP_KEY) || 'null'); }
    catch (e) { return false; }
  }

  // ☰ Toolkit: every tool, grouped under small headings. Order sync stays
  // here only (it rewrites the site's own order, so it shouldn't be one stray
  // tap away on the row).
  function showToolsMenu(e) {
    closeMenu();
    const menu = document.createElement('div');
    menu.className = 'gc-menu gc-tools-menu';
    let group = null;
    const head = (text) => { group = text; };
    const addItem = (label, handler, disabled) => {
      if (group) {
        if (menu.children.length) { const sep = document.createElement('div'); sep.className = 'gc-menu-sep'; menu.appendChild(sep); }
        const h = document.createElement('div');
        h.className = 'gc-menu-head';
        h.textContent = group;
        menu.appendChild(h);
        group = null;
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = label;
      btn.disabled = !!disabled;
      btn.addEventListener('click', () => { closeMenu(); handler(); });
      menu.appendChild(btn);
    };

    head('Open');
    if (materialsOpenable()) addItem('❖ Materials', () => window.__gcMaterials.toggle());
    if (goalsOpenable()) addItem('🎯 Set Goals', () => window.__gcGoals.open());
    if (rosterAvailable()) addItem('▤ Roster', openRoster);
    if (S.sections) addItem('⇅ Priority by section', openPriority);
    if (window.__gcMissing) addItem('◌ Missing characters & weapons', () => window.__gcMissing.open());

    head('View');
    if (S.sections) {
      const n = state.sections.length;
      const shut = state.sections.filter(s => s.collapsed).length;
      addItem('⊟ Collapse all sections', () => setAllCollapsed(true), !n || shut === n);
      addItem('⊞ Expand all sections', () => setAllCollapsed(false), !n || shut === 0);
    }
    addItem('⏸ Pause all cards', () => toggleAllPause(true));
    addItem('▶ Resume all cards', () => toggleAllPause(false));

    head('Sections');
    if (S.sections) addItem('＋ Add a section', handleAddSection);
    if (S.sections && S.orderSync) {
      addItem('⇅ Sync order to planner', syncOrderToPlanner, state.sections.length === 0);
      if (hasOrderBackup()) addItem('↶ Undo order sync', undoOrderSync);
    }

    head('Undo');
    if (goalsAvailable()) addItem('↶ Undo goal change', () => window.__gcGoals.undo(), !window.__gcGoals.canUndo());
    if (window.__gcCraft && typeof window.__gcCraft.undo === 'function') addItem('↶ Undo crafting', () => window.__gcCraft.undo(), !window.__gcCraft.canUndo());

    head('Toolkit');
    addItem('⚙ Script Options', () => window.__gcToolkit && window.__gcToolkit.openOptions());
    addItem('⇩ Backup & restore', () => window.__gcToolkit && window.__gcToolkit.backup());
    if (S.sections) {
      const info = document.createElement('button');
      info.type = 'button';
      info.textContent = `Profile: ${currentProfileKey === DEFAULT_PROFILE ? '(default)' : currentProfileKey}`;
      info.disabled = true;
      menu.appendChild(info);
    }
    openMenu(menu, e);
  }

  // Clones one of the site's existing buttons so our "+ Add Section" button
  // matches the visual style of "Add Character" / "Add Weapon" / etc.
  function cloneButtonFrom(existing, partPrefixes, labelText) {
    const btn = document.createElement('button');
    btn.className = existing.className;
    for (const prefix of partPrefixes) {
      const src = existing.querySelector(`[class*="${prefix}"]`);
      if (!src) continue;
      const clone = document.createElement('div');
      clone.className = src.className;
      if (labelText && prefix.endsWith('label')) {
        clone.textContent = labelText;
      }
      btn.appendChild(clone);
    }
    return btn;
  }

  // ---------- Second button row ----------
  // Measured on the live site:
  //   Farm_listWrapper   (flex COLUMN)
  //     Farm_buttons     (flex ROW, no wrap)
  //       Farm_centeredRectButtons  — desktop: 4 fixed 202px RectButtons
  //       Farm_centeredButtons      — phone:   5 fixed 50px BigIconButtons
  // A sibling of the button row would land inside Farm_buttons and sit BESIDE
  // it as a column (v2.0.0's bug). So our row is a sibling of Farm_buttons
  // instead, inside the column wrapper, which makes it a true second row. It
  // copies Farm_buttons' class (same centring) and holds a copy of each site
  // row; the site's own responsive CSS hides whichever one doesn't apply.
  function rosterAvailable() {
    return !!(window.__gcRoster && typeof window.__gcRoster.open === 'function');
  }
  function openRoster() {
    if (rosterAvailable()) window.__gcRoster.open();
  }

  // Goal Presets script (separate file): Max Goals / Next Goals buttons.
  function goalsAvailable() {
    return !!(window.__gcGoals && typeof window.__gcGoals.open === 'function');
  }

  // Every Toolkit tool, once. The row shows the pinned ones; the ☰ Toolkit
  // menu lists them all, pinned or not, so unpinning never hides a tool.
  // `cap` is the short name under the round button on phones.
  function goalsOpenable() { return goalsAvailable() && window.__gcGoals.showPane; }
  function materialsOpenable() { return !!(window.__gcMaterials && typeof window.__gcMaterials.toggle === 'function'); }
  function rowActions() {
    const a = [];
    if (S.sections && S.rowAddSection) a.push({ key: 'add', label: '＋ Section', glyph: '＋', cap: 'Section', title: 'Add a section', run: handleAddSection });
    if (materialsOpenable() && window.__gcMaterials.showButton) a.push({ key: 'materials', label: '❖ Materials', glyph: '❖', cap: 'Materials', title: 'Materials (Alt+M)', run: () => window.__gcMaterials.toggle() });
    if (goalsOpenable() && S.rowGoals) a.push({ key: 'setgoals', label: '🎯 Set Goals', glyph: '🎯', cap: 'Goals', title: 'Set goals on active characters/weapons', run: () => window.__gcGoals.open() });
    if (rosterAvailable() && window.__gcRoster.showButton !== false) a.push({ key: 'roster', label: '▤ Roster', glyph: '▤', cap: 'Roster', title: 'Roster tables (Alt+R)', run: openRoster });
    if (S.sections && S.pinPriority) a.push({ key: 'priority', label: '⇅ Priority', glyph: '⇅', cap: 'Priority', title: 'Priority by section: drag cards between sections', run: openPriority });
    if (S.pinPauseAll) {
      a.push({ key: 'pauseall',  label: '⏸ Pause all',  glyph: '⏸', cap: 'Pause all', title: 'Pause all cards',  run: () => toggleAllPause(true) });
      a.push({ key: 'resumeall', label: '▶ Resume all', glyph: '▶', cap: 'Resume all', title: 'Resume all cards', run: () => toggleAllPause(false) });
    }
    if (S.sections && S.pinCollapse) {
      a.push({ key: 'collapse', label: '⊟ Collapse all', glyph: '⊟', cap: 'Collapse', title: 'Collapse all sections', run: () => setAllCollapsed(true) });
      a.push({ key: 'expand',   label: '⊞ Expand all',   glyph: '⊞', cap: 'Expand', title: 'Expand all sections',   run: () => setAllCollapsed(false) });
    }
    if (S.rowMissing && window.__gcMissing) a.push({ key: 'missing', label: '◌ Missing', glyph: '◌', cap: 'Missing', title: 'Characters and weapons with no card', run: () => window.__gcMissing.open() });
    // `tools` keeps data-gc-tools-btn / data-gc-tools-icon-btn.
    a.push({ key: 'tools', label: '☰ Toolkit', glyph: '☰', cap: 'Toolkit', title: 'Every Toolkit tool', run: (e) => showToolsMenu(e) });
    return a;
  }

  // Site RectButtons size their inner/border layers to a fixed 202px. Ours are
  // narrower so seven fit in the same width, so those layers must fill the
  // button instead — otherwise they overlap their neighbours.
  function buildRectButton(proto, action) {
    const btn = cloneButtonFrom(proto, ['RectButton_inner', 'RectButton_border', 'RectButton_label'], action.label);
    btn.setAttribute(action.key === 'tools' ? 'data-gc-tools-btn' : `data-gc-${action.key}-btn`, 'true');
    btn.title = action.title;
    btn.style.height = '40px';
    const part = (p) => btn.querySelector(`[class*="${p}"]`);
    const inner = part('RectButton_inner'), border = part('RectButton_border'), label = part('RectButton_label');
    if (inner) Object.assign(inner.style, { width: 'auto', height: 'auto', left: '1px', right: '1px', top: '2px', bottom: '2px' });
    if (border) Object.assign(border.style, { width: 'auto', height: 'auto', left: '0', right: '0', top: '0', bottom: '0', boxSizing: 'border-box' });
    if (label) Object.assign(label.style, {
      width: 'auto', left: '4px', right: '4px', top: '50%', transform: 'translateY(-50%)',
      textAlign: 'center', fontSize: '13px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'
    });
    btn.addEventListener('click', action.run);
    return btn;
  }

  // Site icon buttons draw an image; ours draw a glyph, which would inherit the
  // site's light-grey text colour and look washed out on the cream button.
  function buildIconButton(proto, action) {
    const btn = cloneButtonFrom(proto, ['BigIconButton_inner', 'BigIconButton_image', 'BigIconButton_border'], null);
    btn.setAttribute(action.key === 'tools' ? 'data-gc-tools-icon-btn' : `data-gc-${action.key}-icon-btn`, 'true');
    btn.title = action.title;
    btn.setAttribute('aria-label', action.title);
    if (S.rowCaptions && action.cap) btn.setAttribute('data-gc-cap', action.cap);
    btn.style.flexShrink = '0';
    const img = btn.querySelector('[class*="BigIconButton_image"]');
    if (img) {
      Object.assign(img.style, {
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: '22px', lineHeight: '1', color: '#3a2e1f'
      });
      img.textContent = action.glyph;
    }
    btn.addEventListener('click', action.run);
    return btn;
  }

  // Desktop: match the site row's width exactly and split it evenly. Re-run on
  // every pass so a resize (or a phone→desktop switch) is picked up.
  function layoutRectRow(row, siteRect) {
    const w = siteRect.getBoundingClientRect().width;
    if (!w || !row.children.length) return; // site row hidden: phone layout
    row.style.width = w + 'px';
    const bw = Math.floor(w / row.children.length) - 4; // 2px margin each side, as the site's
    // More buttons -> narrower buttons. Use the largest label size (13, 12,
    // then 11px) at which the WIDEST label still fits, measured with the
    // label's real font, so no label gets cut off with "…".
    const labels = Array.from(row.children).map(b => b.querySelector('[class*="RectButton_label"]')).filter(Boolean);
    const room = bw - 8; // label sits 4px in from each side
    let fs = 11;
    if (labels.length) {
      const cs = window.getComputedStyle(labels[0]);
      const ctx = (layoutRectRow.canvas || (layoutRectRow.canvas = document.createElement('canvas'))).getContext('2d');
      for (const size of [13, 12, 11]) {
        ctx.font = `${cs.fontWeight} ${size}px ${cs.fontFamily}`;
        const widest = Math.max(...labels.map(l => ctx.measureText(l.textContent).width));
        if (widest <= room || size === 11) { fs = size; break; }
      }
    }
    for (const b of row.children) b.style.width = bw + 'px';
    for (const l of labels) l.style.fontSize = fs + 'px';
  }

  // Phones: a short name under each of the site's round buttons, from the
  // button's own (translated) tooltip. English names are shortened; other
  // languages get the tooltip when it's short enough to fit.
  const SITE_CAPS = { 'Add Character': 'Character', 'Add Weapon': 'Weapon', 'Manage Inventory': 'Inventory',
    'Manage Priority': 'Priority', 'Options': 'Options' };
  function captionSiteIcons() {
    if (!S.rowCaptions) return;
    const siteButtons = document.querySelector('[class*="Farm_buttons"]:not([data-gc-row2])');
    if (!siteButtons) return;
    // The site shows round buttons only on narrow screens (its wide row is
    // then 0px wide); the gear is round on both, so label only in that layout.
    const rect = siteButtons.querySelector('[class*="Farm_centeredRectButtons"]');
    document.documentElement.classList.toggle('gc-phone-row', !rect || rect.getBoundingClientRect().width === 0);
    for (const b of siteButtons.querySelectorAll('[class*="BigIconButton_button"]')) {
      if (b.hasAttribute('data-gc-cap')) continue;
      const t = (b.title || '').trim();
      const cap = SITE_CAPS[t] || (t && t.length <= 12 ? t : '');
      if (cap) b.setAttribute('data-gc-cap', cap);
    }
  }

  function ensureButtonRows() {
    captionSiteIcons();
    if (!S.row) { document.querySelectorAll('[data-gc-row2]').forEach(el => el.remove()); return; }
    const siteButtons = document.querySelector('[class*="Farm_buttons"]:not([data-gc-row2])');
    if (!siteButtons) return;
    const siteRect = siteButtons.querySelector('[class*="Farm_centeredRectButtons"]');
    const siteIcons = siteButtons.querySelector('[class*="Farm_centeredButtons"]');
    const rectProto = siteRect && siteRect.querySelector('[class*="RectButton_button"]');
    const iconProto = siteIcons && siteIcons.querySelector('[class*="BigIconButton_button"]');
    if (!rectProto && !iconProto) return;

    let wrap = siteButtons.nextElementSibling;
    if (!wrap || !wrap.hasAttribute('data-gc-row2')) {
      // First pass, or React rebuilt the site's buttons: drop any stranded copy.
      document.querySelectorAll('[data-gc-row2]').forEach(el => el.remove());
      wrap = document.createElement('div');
      wrap.className = siteButtons.className;
      wrap.setAttribute('data-gc-row2', 'true');
      wrap.style.marginTop = '6px';
      siteButtons.insertAdjacentElement('afterend', wrap);
    }

    // Rebuild only when the set of actions changes (e.g. the roster script
    // finished loading after our first pass).
    const actions = rowActions();
    if (!actions.length) { wrap.remove(); return; }
    const sig = actions.map(a => a.key).join(',');
    if (wrap.getAttribute('data-sig') !== sig) {
      wrap.innerHTML = '';
      wrap.setAttribute('data-sig', sig);
      if (rectProto) {
        const row = document.createElement('div');
        row.className = siteRect.className;
        row.setAttribute('data-gc-row2-rect', 'true');
        for (const a of actions) row.appendChild(buildRectButton(rectProto, a));
        wrap.appendChild(row);
      }
      if (iconProto) {
        const row = document.createElement('div');
        row.className = siteIcons.className;
        row.setAttribute('data-gc-row2-icons', 'true');
        Object.assign(row.style, { width: 'auto', maxWidth: '100%', flexWrap: 'wrap', justifyContent: 'center', gap: '4px' });
        for (const a of actions) row.appendChild(buildIconButton(iconProto, a));
        wrap.appendChild(row);
      }
    }

    const rectRow = wrap.querySelector('[data-gc-row2-rect]');
    if (rectRow && siteRect) layoutRectRow(rectRow, siteRect);
  }

  // Re-check periodically: React can re-render the site's buttons without
  // touching the item list, and the window can be resized. Cheap and idempotent.
  CLOCK.every(1500, ensureButtonRows, { onChange: true });
  window.addEventListener('resize', captionSiteIcons, { passive: true });
  document.documentElement.classList.toggle('gc-sec-outline', !!S.sections && S.secStyle === 'outline');

  // ---------- Manage Priority -> Priority by section ----------
  // The site's button is found by its own translated label, so this works in
  // any language and does nothing if the site renames it. If our window can't
  // open (its safety checks fail), the site's own window opens instead.
  let sitePrioBypass = false;
  const sitePrioLabel = () => String(SITE.strings('general')['Manage Priority'] || 'Manage Priority').trim();
  function isSitePrioButton(b) {
    if (!b || b.closest('[data-gc-row2]') || !b.closest('[class*="Farm_buttons"]')) return false;
    const lab = b.querySelector('[class*="RectButton_label"]');
    const txt = ((lab && lab.textContent) || b.title || '').trim();
    return txt === sitePrioLabel();
  }
  function openSitePriority() {
    const all = [...document.querySelectorAll('[class*="Farm_buttons"]:not([data-gc-row2]) button')].filter(isSitePrioButton);
    const b = all.find(x => x.getBoundingClientRect().width > 0) || all[0];
    if (!b) { notifyBad('Couldn’t find the site’s Manage Priority button.'); return; }
    sitePrioBypass = true;
    try { b.click(); } finally { sitePrioBypass = false; }
  }
  // ---------- Card buttons: ☰ menu, which ones stay, and where they sit ----------
  // The site's buttons stay in the page (hidden ones by CSS) and the menu
  // presses them, so the site's own behaviour, like its delete
  // confirmation, still applies.
  const TWO_ROW = S.cardLayout === 'tworow';
  const CARD_BTNS = [
    { k: 'edit', opt: 'cardShowEdit', sel: '[class*="ItemPanel_editButton"]', label: '✎ Edit levels and goals' },
    { k: 'ascend', opt: 'cardShowAscend', sel: '[class*="ItemPanel_ascendButton"]', label: '✦ Ascend' },
    { k: 'craft', opt: 'cardShowCraft', sel: '[data-gc-craft-btn]', label: '⚗ Craft' },
    { k: 'section', opt: 'cardShowSection', sel: '[data-gc-sec-btn]' },
    { k: 'pause', opt: 'cardShowPause', sel: '[class*="ItemPanel_pauseButton"]' },
    { k: 'remove', opt: 'cardShowRemove', sel: '[class*="ItemPanel_trashButton"]' }
  ];
  const cardHidden = (b) => !!S.cardMenu && !S[b.opt];
  if (S.cardMenu || TWO_ROW) {
    const st = document.createElement('style');
    st.textContent = CARD_BTNS.filter(cardHidden).map(b => `[class*="ItemPanel_item"] > ${b.sel}`).join(',\n') +
      (CARD_BTNS.some(cardHidden) ? ' { display: none !important; }' : '') + `
      .gc-cmenu-btn .gc-cmenu-ring { position: absolute; inset: 0; border-radius: 50%; box-shadow: 0 0 0 2px var(--secc, transparent); pointer-events: none; z-index: 2; }
      .gc-cmenu-btn .gc-cmenu-ic { font: 700 17px/18px Montserrat, sans-serif; color: #4a3b2a; text-align: center; width: 18px; }
      .gc-menu .gc-menu-red { color: #ff8a8a; }`;
    document.head.appendChild(st);
    if (TWO_ROW) document.documentElement.classList.add('gc-two-row');
  }
  function cardMenuFor(e, wrapper) {
    const item = wrapper.querySelector('[class*="ItemPanel_item_"]') || wrapper;
    closeMenu();
    const menu = document.createElement('div');
    menu.className = 'gc-menu';
    const add = (label, fn, cls) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      if (cls) b.className = cls;
      b.addEventListener('click', () => { closeMenu(); fn(); });
      menu.appendChild(b);
    };
    const press = (sel) => { const el = item.querySelector(sel); const b = el && (el.querySelector('button') || el); if (b) b.click(); };
    for (const b of CARD_BTNS.filter(cardHidden)) {
      if (!item.querySelector(b.sel)) continue;
      if (b.label) add(b.label, () => press(b.sel));
      else if (b.k === 'pause') add(isItemPaused(wrapper) ? '▶ Resume this card' : '⏸ Pause this card', () => press(b.sel));
    }
    const key = wrapper.getAttribute(ITEM_KEY_ATTR);
    if (S.sections && key && cardHidden(CARD_BTNS[3])) {
      if (menu.children.length) { const sep = document.createElement('div'); sep.className = 'gc-menu-sep'; menu.appendChild(sep); }
      const h = document.createElement('div');
      h.className = 'gc-menu-head';
      h.textContent = 'Section';
      menu.appendChild(h);
      const cur = state.assignments[key];
      const pick = (id) => {
        if (id) state.assignments[key] = id; else delete state.assignments[key];
        saveState();
        scheduleRender(true);
      };
      for (const sec of state.sections) {
        const b = document.createElement('button');
        b.type = 'button';
        const dot = document.createElement('i');
        dot.className = 'gc-menu-dot';
        dot.style.background = sec.color;
        b.appendChild(dot);
        b.appendChild(document.createTextNode(sec.name));
        if (sec.id === cur) { const ck = document.createElement('b'); ck.className = 'gc-menu-check'; ck.textContent = '✓'; b.appendChild(ck); }
        b.addEventListener('click', () => { closeMenu(); pick(sec.id); });
        menu.appendChild(b);
      }
      add(cur ? 'No section' : 'No section ✓', () => pick(null), 'gc-menu-dim');
    }
    if (cardHidden(CARD_BTNS[5]) && item.querySelector(CARD_BTNS[5].sel)) {
      const sep = document.createElement('div');
      sep.className = 'gc-menu-sep';
      menu.appendChild(sep);
      const nm = item.querySelector('[class*="ItemPanel_nameBar"]');
      add(`🗑 Remove ${(nm && nm.textContent.trim()) || 'this card'}`, () => {
        trashBypass = true;
        try { press(CARD_BTNS[5].sel); } finally { trashBypass = false; }
      }, 'gc-menu-red');
    }
    openMenu(menu, e);
  }
  // Put the visible buttons side by side, with no gaps where hidden ones
  // were. Standard: Edit/Ascend/Craft on the left; Section, Pause and
  // ☰ (with 🗑 at the edge, a little apart) on the right. Two rows: all on
  // the right, since the picture sits on the left.
  function layoutCardButtons() {
    const list = document.querySelector('[class*="Farm_itemList"]');
    if (!list) return;
    for (const w of list.querySelectorAll('[class*="ItemPanel_itemWrapper"]')) {
      const item = w.querySelector('[class*="ItemPanel_item_"]');
      if (!item) continue;
      const proto = item.querySelector('[class*="ItemPanel_ascendButton"]') || item.querySelector('[class*="ItemPanel_editButton"]');
      let mb = item.querySelector(':scope > [data-gc-cmenu-btn]');
      const wantMenu = S.cardMenu && CARD_BTNS.some(b => cardHidden(b) && item.querySelector(b.sel));
      if (mb && !wantMenu) { mb.remove(); mb = null; }
      if (!mb && wantMenu && proto) {
        mb = document.createElement('div');
        mb.className = proto.className.replace(/\S*(ascendButton|editButton)\S*/g, '').trim() + ' gc-cmenu-btn';
        mb.setAttribute('data-gc-cmenu-btn', '1');
        mb.title = 'More for this card';
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('aria-label', 'More for this card');
        b.className = nc('CircleButton_button');
        b.innerHTML = `<div class="${nc('CircleButton_glow')}"></div><div class="${nc('CircleButton_innerborder')}"></div>` +
          `<div class="${nc('CircleButton_inner')}"></div><div class="${nc('CircleButton_img')}"><div class="gc-cmenu-ic">☰</div></div><i class="gc-cmenu-ring"></i>`;
        b.addEventListener('click', (e) => { e.stopPropagation(); cardMenuFor(e, e.currentTarget.closest('[class*="ItemPanel_itemWrapper"]')); });
        mb.appendChild(b);
        item.appendChild(mb);
      }
      if (mb) {
        const sid = w.getAttribute(SECTION_DATA_ATTR);
        const sec = sid ? getSectionById(sid) : null;
        mb.style.setProperty('--secc', sec ? sec.color : 'transparent');
      }
      const vis = (sel) => { const el = item.querySelector(`:scope > ${sel}`); return el && getComputedStyle(el).display !== 'none' ? el : null; };
      const place = (el, side, x) => {
        el.style.setProperty(side, `${x}px`, 'important');
        el.style.setProperty(side === 'left' ? 'right' : 'left', 'auto', 'important');
        if (TWO_ROW) el.style.setProperty('top', 'var(--gc-btn-top, 15px)', 'important');
      };
      const by = Object.fromEntries(CARD_BTNS.map(b => [b.k, vis(b.sel)]));
      const right = [mb, by.remove, by.pause, by.section].concat(TWO_ROW ? [by.craft, by.ascend, by.edit] : []).filter(Boolean);
      let x = 4;
      for (const el of right) {
        place(el, 'right', x);
        x += 38 + (el === by.remove && (by.pause || by.section) ? 12 : 0);
      }
      if (!TWO_ROW) {
        x = 4;
        for (const el of [by.edit, by.ascend, by.craft].filter(Boolean)) { place(el, 'left', x); x += 38; }
      }
      item.style.setProperty('--gc-btn-count', String(right.length));
    }
  }
  if (S.cardMenu || TWO_ROW) {
    CLOCK.every(800, layoutCardButtons, { onChange: true, name: 'card buttons' });
    setTimeout(layoutCardButtons, 900);
  }

  if (S.sections && S.priorityTakeover) {
    document.addEventListener('click', async (e) => {
      if (sitePrioBypass) return;
      const b = e.target.closest && e.target.closest('button');
      if (!isSitePrioButton(b)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      await openPriority();
      if (!prio) openSitePriority();
    }, true);
  }

  // ---------- Per-item badge ----------
  // A round button on the card's name bar (right side, beside pause) with
  // the section's colour; click to move the card. Built from a copy of the
  // card's own Ascend/Edit button so it looks and hides like the others.
  function ensureItemBadge(itemInfo) {
    const { wrapper, key } = itemInfo;
    const proto = wrapper.querySelector('[class*="ItemPanel_ascendButton"]') || wrapper.querySelector('[class*="ItemPanel_editButton"]');
    let btn = wrapper.querySelector('[data-gc-sec-btn]');
    if (!btn && proto) {
      btn = proto.cloneNode(true);
      btn.className = proto.className.replace(/\S*(ascendButton|editButton)\S*/g, '').trim() + ' gc-sec-btn';
      btn.setAttribute('data-gc-sec-btn', '1');
      const img = btn.querySelector('.containedImage');
      if (img) img.outerHTML = '<div class="gc-sec-dot"></div>';
      const b = btn.querySelector('button') || btn;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        // Read the key at click time: identifyItems() can renumber keys.
        const w = e.currentTarget.closest('[class*="ItemPanel_itemWrapper"]');
        const liveKey = w && w.getAttribute(ITEM_KEY_ATTR);
        if (liveKey) showSectionPickerMenu(e, liveKey);
      });
      proto.parentElement.appendChild(btn);
    }
    const secId = state.assignments[key];
    const sec = secId ? getSectionById(secId) : null;
    if (sec) wrapper.setAttribute(SECTION_DATA_ATTR, sec.id); else wrapper.removeAttribute(SECTION_DATA_ATTR);
    if (btn) {
      btn.style.setProperty('--dot', sec ? sec.color : '#8a8f9e');
      btn.title = sec ? `Section: ${sec.name} (click to move)` : 'No section (click to add)';
    }
  }

  // Keep pause state on the title bars current (count, toggle, preview),
  // since a card's own pause button doesn't re-render the sections.
  function updateBadgePausedStates() {
    const byKey = buildKeyWrapperMap();
    for (const h of document.querySelectorAll('[data-gc-section-header]')) {
      const id = h.getAttribute('data-gc-section-header');
      let total = 0, paused = 0;
      for (const [k, w] of byKey) {
        if (state.assignments[k] !== id) continue;
        total++;
        const p = isItemPaused(w);
        if (p) paused++;
        const av = h.querySelector(`[data-gc-av="${CSS.escape(k)}"]`);
        if (av && av.classList.contains('p') !== p) av.classList.toggle('p', p);
      }
      const c = h.querySelector('.gc-section-count');
      const txt = countText(total, paused);
      if (c && c.innerHTML !== txt) c.innerHTML = txt;
      const pr = h.querySelector('.gc-sec-pause');
      const want = total > paused ? '⏸' : '▶';
      if (pr && pr.textContent !== want) {
        pr.textContent = want;
        pr.title = want === '⏸' ? 'Pause everything in this section' : 'Resume everything in this section';
      }
    }
  }
  if (S.sections) CLOCK.every(600, updateBadgePausedStates, { onChange: true });

  // ---------- Panel collapse (Summary / Schedule) ----------
  // Global (profile-independent) UI preference. React re-renders these
  // panels freely, so this is applied idempotently from a poll: click
  // handlers and classes are re-attached whenever React replaces nodes.
  function isPanelCollapsed(key) {
    return allProfiles.ui.panelCollapsed[key] === true;
  }
  function setPanelCollapsed(key, collapsed) {
    if (collapsed) allProfiles.ui.panelCollapsed[key] = true;
    else delete allProfiles.ui.panelCollapsed[key];
    saveState();
  }

  // Make a header toggle `key`. Idempotent: dataset marker prevents
  // duplicate listeners; if React recreated the node the marker is gone
  // and everything is re-attached.
  function setupPanelToggle(header, key, withArrow) {
    if (!header) return;
    if (header.getAttribute('data-gc-panel-key') !== key) {
      header.setAttribute('data-gc-panel-key', key);
      header.classList.add('gc-cat-toggle');
      header.addEventListener('click', (e) => {
        e.stopPropagation();
        const k = header.getAttribute('data-gc-panel-key');
        setPanelCollapsed(k, !isPanelCollapsed(k));
        applyPanelCollapses();
      });
    }
    if (withArrow && !header.querySelector(':scope > .gc-cat-arrow')) {
      const arrow = document.createElement('span');
      arrow.className = 'gc-cat-arrow';
      arrow.textContent = '▼';
      header.appendChild(arrow);
    }
    const collapsed = isPanelCollapsed(key);
    const arrow = header.querySelector(':scope > .gc-cat-arrow');
    if (arrow) arrow.classList.toggle('gc-cat-closed', collapsed);
    header.classList.toggle('gc-cat-dim', collapsed);
    return collapsed;
  }

  // Show/hide a content element, fading in on expand.
  function setPanelContentVisible(el, visible) {
    if (!el) return;
    const hidden = el.classList.contains('gc-panel-hidden');
    if (visible && hidden) {
      el.classList.remove('gc-panel-hidden');
      el.classList.add('gc-fade-in');
      setTimeout(() => el.classList.remove('gc-fade-in'), 250);
    } else if (!visible && !hidden) {
      el.classList.add('gc-panel-hidden');
    }
  }

  function elementSiblingsAfter(node) {
    const out = [];
    let n = node ? node.nextElementSibling : null;
    while (n) { out.push(n); n = n.nextElementSibling; }
    return out;
  }

  function applyPanelCollapses() {
    // Summary top-level categories (Misc / Common / Gems / Domains / ...)
    for (const cat of document.querySelectorAll('[class*="Summary_category"]')) {
      const h3 = cat.querySelector(':scope > h3');
      if (!h3) continue;
      const label = (h3.childNodes[0] && h3.childNodes[0].textContent || h3.textContent).trim();
      if (!label) continue;
      const collapsed = setupPanelToggle(h3, 'sum:' + label, true);
      for (const sib of elementSiblingsAfter(h3)) setPanelContentVisible(sib, !collapsed);
    }
    // Day groups inside the Domains category
    for (const day of document.querySelectorAll('[class*="Summary_domainCategory"]')) {
      const h3 = day.querySelector(':scope > h3');
      if (!h3) continue;
      const label = (h3.childNodes[0] && h3.childNodes[0].textContent || h3.textContent).trim();
      if (!label) continue;
      const collapsed = setupPanelToggle(h3, 'dom:' + label, true);
      for (const sib of elementSiblingsAfter(h3)) setPanelContentVisible(sib, !collapsed);
    }
    // Schedule: "Today" panel — fixed key (the header text changes as you
    // page through days). No arrow: header row is horizontally busy.
    const dayToggleH3 = document.querySelector('[class*="Schedule_dayToggle"] h3');
    if (dayToggleH3) {
      const collapsed = setupPanelToggle(dayToggleH3, 'sched:today', false);
      const topBar = dayToggleH3.closest('[class*="Schedule_topBar"]');
      const panel = topBar && topBar.parentElement;
      const content = panel && panel.querySelector('[class*="Schedule_content"]');
      setPanelContentVisible(content, !collapsed);
    }
    // Schedule: Tasks panel — fixed key, no arrow.
    const tasksTopBar = document.querySelector('[class*="Schedule_taskTopBar"]');
    if (tasksTopBar) {
      const h3 = tasksTopBar.querySelector(':scope > h3');
      if (h3) {
        const collapsed = setupPanelToggle(h3, 'sched:tasks', false);
        for (const sib of elementSiblingsAfter(tasksTopBar)) setPanelContentVisible(sib, !collapsed);
      }
    }
  }
  if (S.panelCollapse) {
    CLOCK.every(700, applyPanelCollapses, { onChange: true });
    setTimeout(applyPanelCollapses, 800);
  }

  // ---------- Scroll-to-adjust inventory quantity boxes ----------
  // React ignores direct .value assignment; set via the native setter and
  // dispatch an input event so the site's state updates.
  const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype, 'value'
  ).set;

  function setReactInputValue(input, value) {
    nativeInputValueSetter.call(input, String(value));
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // Is this element a quantity box in the inventory UI (and not some other
  // number field on the page)? The inventory modal/screen is the only place
  // the site exposes editable material counts.
  function isInventoryQtyInput(el) {
    if (!el || el.tagName !== 'INPUT') return false;
    const type = (el.getAttribute('type') || 'text').toLowerCase();
    if (type !== 'number' && type !== 'text') return false;
    // Must sit within an inventory container. Matches the site's Inventory_*
    // component classes; falls back to a Material_* ancestor which is how
    // inventory count fields are grouped.
    return !!el.closest('[class*="Inventory_"], [class*="ManageInventory"], [class*="inventory"]');
  }

  function handleInventoryWheel(e) {
    const el = e.target;
    if (!isInventoryQtyInput(el)) return;

    // Focus gate: unless hover mode is on, only act on the focused field.
    if (!SCROLL_ADJUST_ON_HOVER && document.activeElement !== el) return;

    e.preventDefault(); // stop the page/panel from scrolling instead

    const step = e.shiftKey ? 10 : 1;
    const dir = e.deltaY < 0 ? 1 : -1; // wheel up = increase
    const current = parseFloat(el.value);
    let next = (isNaN(current) ? 0 : current) + dir * step;

    // Respect min/max if the input declares them; otherwise floor at 0
    // (negative material counts are meaningless).
    const min = el.hasAttribute('min') ? parseFloat(el.getAttribute('min')) : 0;
    const max = el.hasAttribute('max') ? parseFloat(el.getAttribute('max')) : Infinity;
    if (!isNaN(min)) next = Math.max(min, next);
    if (!isNaN(max)) next = Math.min(max, next);

    setReactInputValue(el, next);
  }

  // Passive:false so preventDefault works; capture so we see it before the
  // site's own handlers.
  if (S.wheel) document.addEventListener('wheel', handleInventoryWheel, { passive: false, capture: true });

  // ---------- Reorder + render ----------
  function reorderAndRender() {
    const list = getItemList();
    if (!list) return;
    // Toolkit: with sections off, keep only the button row up to date.
    if (!S.sections) { ensureButtonRows(); return; }
    const items = identifyItems();

    // Remove our previously injected elements (we re-create fresh each render)
    list.querySelectorAll(
      ':scope > [data-gc-section-header], :scope > [data-gc-unassigned-header], :scope > [data-gc-add-bar]'
    ).forEach(el => el.remove());

    // Ensure each item has its badge
    for (const it of items) ensureItemBadge(it);

    // Group items by section, preserving the original DOM order within each group
    const groups = new Map();
    for (const sec of state.sections) groups.set(sec.id, []);
    const unassigned = [];
    for (const it of items) {
      const secId = state.assignments[it.key];
      if (secId && groups.has(secId)) groups.get(secId).push(it);
      else unassigned.push(it);
    }

    // Inject "+ Add Section" into the site's existing button row(s)
    ensureButtonRows();

    // Build new ordering
    const fragment = document.createDocumentFragment();

    for (const sec of state.sections) {
      const groupItems = groups.get(sec.id) || [];
      fragment.appendChild(createSectionHeader(sec, groupItems));
      for (const it of groupItems) {
        it.slot.style.display = sec.collapsed ? 'none' : '';
        fragment.appendChild(it.slot);
      }
    }

    if (unassigned.length > 0 && state.sections.length > 0) {
      fragment.appendChild(createUnassignedHeader(unassigned.length));
    }
    for (const it of unassigned) {
      it.slot.style.display = '';
      fragment.appendChild(it.slot);
    }

    list.appendChild(fragment);
    layoutSectionBoxes();
  }

  // ---------- Section boxes ----------
  // A box per section, drawn BEHIND its title bar and cards. The cards must
  // stay direct children of the site's list: React owns them, and moving them
  // into a wrapper would make React's next update fail to find them. So the
  // box is a separate absolutely-positioned element measured to cover them.
  const BOX_PAD = 6; // the site's grid gap is 12px, so 6px each side is the room there is
  function layoutSectionBoxes() {
    const list = getItemList();
    if (!list) return;
    const old = Array.from(list.querySelectorAll(':scope > .gc-section-box'));
    if (!S.sections || !state.sections.length) {
      old.forEach(e => e.remove());
      list.classList.remove('gc-has-boxes');
      return;
    }
    list.classList.add('gc-has-boxes');
    const groups = [];
    let cur = null;
    for (const k of list.children) {
      if (k.classList.contains('gc-section-box')) continue;
      if (k.hasAttribute('data-gc-section-header')) { cur = { head: k, members: [] }; groups.push(cur); continue; }
      if (k.hasAttribute('data-gc-unassigned-header')) { cur = null; continue; }
      // Collapsed members are display:none; cards borrowed by the roster's
      // panel view leave an empty slot with no height. Neither counts.
      if (cur && k.style.display !== 'none' && k.offsetHeight) cur.members.push(k);
    }
    const lr = list.getBoundingClientRect();
    groups.forEach((g, i) => {
      let top = Infinity, bottom = -Infinity;
      for (const e of [g.head, ...g.members]) {
        const r = e.getBoundingClientRect();
        if (r.top < top) top = r.top;
        if (r.bottom > bottom) bottom = r.bottom;
      }
      let box = old[i];
      if (!box) {
        box = document.createElement('div');
        box.className = 'gc-section-box';
        list.appendChild(box);
      }
      box.style.setProperty('--sec-color', g.head.style.getPropertyValue('--sec-color'));
      box.style.left = `${-BOX_PAD}px`;
      box.style.width = `${lr.width + BOX_PAD * 2}px`;
      box.style.top = `${top - lr.top - BOX_PAD}px`;
      box.style.height = `${bottom - top + BOX_PAD * 2}px`;
    });
    old.slice(groups.length).forEach(e => e.remove());
  }
  // Re-measure whenever the list changes size (cards added/removed, artifact
  // panels opening, window resizing), plus a slow safety net.
  if (S.sections) {
    let boxQueued = false;
    const queueBoxes = () => {
      if (boxQueued) return;
      boxQueued = true;
      requestAnimationFrame(() => { boxQueued = false; try { layoutSectionBoxes(); } catch (e) { /* ignore */ } });
    };
    window.addEventListener('resize', queueBoxes);
    let observedList = null;
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(queueBoxes) : null;
    CLOCK.every(1000, function sectionBoxes() {
      const list = getItemList();
      if (ro && list && list !== observedList) { if (observedList) ro.unobserve(observedList); ro.observe(list); observedList = list; }
      layoutSectionBoxes();
    }, { onChange: true });
  }

  // ---------- Pause / Resume ----------
  function getPauseButton(wrapper) {
    return wrapper.querySelector('[class*="ItemPanel_pauseButton"] button');
  }

  // The pause button's title ("Active"/"Paused", localized) flips the
  // instant React re-renders. The icon's opacity animates over ~0.3s (and
  // stalls in background tabs), so it's only a fallback.
  function pauseTitles() {
    return SITE.strings('general');
  }

  function isItemPaused(wrapper) {
    const btn = wrapper.querySelector('[class*="ItemPanel_pauseButton"]');
    const title = btn ? (btn.getAttribute('title') || '').trim() : '';
    if (title) {
      const t = pauseTitles();
      if (t.Paused && title === t.Paused) return true;
      if (t.Active && title === t.Active) return false;
      if (title === 'Paused') return true;
      if (title === 'Active') return false;
    }
    const offImg = wrapper.querySelector('[class*="PowerButton_off"]');
    if (!offImg) return false;
    const opacity = parseFloat(window.getComputedStyle(offImg).opacity || '0');
    return opacity >= 0.5;
  }

  // Build a key -> live wrapper map in one pass. Much cheaper than
  // re-scanning the whole list for every lookup.
  function buildKeyWrapperMap() {
    identifyItems(); // tags any freshly-rendered nodes
    const map = new Map();
    const wrappers = document.querySelectorAll('[class*="ItemPanel_itemWrapper"]');
    for (const w of wrappers) {
      const k = w.getAttribute(ITEM_KEY_ATTR);
      if (k) map.set(k, w);
    }
    return map;
  }

  // ---- Site's "Inactive Panel Options" radio (Priority / End / Hide) ----
  function findInactivePanelRadio() {
    const radios = document.querySelectorAll('[class*="Radio_radio"]');
    for (const r of radios) {
      const label = r.querySelector('[class*="Radio_radioLabel"]');
      if (label && label.textContent.trim() === 'Inactive Panel Options') return r;
    }
    return null;
  }
  function getInactivePanelMode() {
    const radio = findInactivePanelRadio();
    if (!radio) return null;
    const options = radio.querySelectorAll('[class*="Radio_option"]');
    // Primary: look for the visible Radio_selected indicator
    for (const opt of options) {
      const sel = opt.querySelector('[class*="Radio_selected"]');
      if (sel && window.getComputedStyle(sel).visibility !== 'hidden') {
        return opt.textContent.trim();
      }
    }
    // Fallback: text color (selected is black, others are grey)
    for (const opt of options) {
      const color = (opt.style.color || '').replace(/\s+/g, '');
      if (color === 'rgb(0,0,0)') return opt.textContent.trim();
    }
    return null;
  }
  function setInactivePanelMode(mode) {
    const radio = findInactivePanelRadio();
    if (!radio) return false;
    const options = radio.querySelectorAll('[class*="Radio_option"]');
    for (const opt of options) {
      if (opt.textContent.trim() === mode) {
        opt.click();
        return true;
      }
    }
    return false;
  }

  // Core pause/resume driver.
  // `selectKeys` is called with the list of identified items AFTER any
  // Hide-mode workaround has run — this ordering matters: in Hide mode,
  // paused items aren't in the DOM at all, so gathering keys before
  // revealing them would silently exclude exactly the items a resume
  // needs to reach.
  async function togglePauseDriver(selectKeys, targetPaused, label) {
    // When resuming, paused items may be invisible (Hide mode). Temporarily
    // expose them so we can see and click them, then restore the user's
    // original preference afterwards.
    let restoreMode = null;
    if (!targetPaused) {
      const currentMode = getInactivePanelMode();
      if (currentMode === 'Hide') {
        if (setInactivePanelMode('End')) {
          restoreMode = 'Hide';
          // Give the site time to re-render with the now-visible items
          await new Promise(r => setTimeout(r, 250));
        } else {
          console.warn('[gc-sections] could not switch Inactive Panel mode; paused items may not be reachable');
        }
      }
    }

    // NOW gather keys — hidden items (if any) are visible at this point.
    let keyMap = buildKeyWrapperMap();
    const allTargetKeys = selectKeys(Array.from(keyMap.keys()));

    if (allTargetKeys.length === 0) {
      if (restoreMode) setInactivePanelMode(restoreMode);
      notifyBad('No matching items found.\nClick the "+ Add to Section" badge on a character or weapon to assign it to a section.');
      return;
    }

    // Snapshot which items actually need toggling. Pre-filtering means items
    // already in the target state aren't touched (avoids toggling them the
    // wrong way).
    const keysToClick = [];
    for (const key of allTargetKeys) {
      const wrapper = keyMap.get(key);
      if (!wrapper) continue; // assigned but not in DOM (deleted on site?)
      if (isItemPaused(wrapper) !== targetPaused) keysToClick.push(key);
    }

    console.log(`[gc-sections] ${label}: ${targetPaused ? 'pausing' : 'resuming'} ${keysToClick.length} of ${allTargetKeys.length} item(s)`);

    let clicked = 0;
    for (const key of keysToClick) {
      // Prefer the cached wrapper; if React replaced the node since we
      // built the map (isConnected === false), rebuild once and retry.
      let wrapper = keyMap.get(key);
      if (!wrapper || !wrapper.isConnected) {
        keyMap = buildKeyWrapperMap();
        wrapper = keyMap.get(key);
      }
      if (!wrapper) {
        console.warn(`[gc-sections] could not find live wrapper for ${key}`);
        continue;
      }
      const btn = getPauseButton(wrapper);
      if (!btn) {
        console.warn(`[gc-sections] no pause button found for ${key}`);
        continue;
      }
      btn.click();
      clicked++;
      // Yield so React can process the state update before the next click
      await new Promise(r => setTimeout(r, 40));
    }

    // Restore the user's "Hide" setting if we changed it
    if (restoreMode) {
      await new Promise(r => setTimeout(r, 100));
      setInactivePanelMode(restoreMode);
    }

    console.log(`[gc-sections] ${label}: done. Clicked ${clicked}/${keysToClick.length}.`);
  }

  async function toggleSectionPause(secId, targetPaused) {
    await togglePauseDriver(
      (allKeys) => allKeys.filter(k => state.assignments[k] === secId),
      targetPaused,
      'section'
    );
  }

  async function toggleAllPause(targetPaused) {
    await togglePauseDriver(
      (allKeys) => allKeys,
      targetPaused,
      'master'
    );
  }

  // ---------- Popup menus ----------
  let activeMenu = null;
  function closeMenu() {
    if (!activeMenu) return;
    activeMenu.remove();
    activeMenu = null;
    document.removeEventListener('click', onDocClick, true);
    document.removeEventListener('keydown', onMenuKey, true);
  }
  function onDocClick(e) {
    if (activeMenu && !activeMenu.contains(e.target)) closeMenu();
  }
  function onMenuKey(e) {
    if (e.key === 'Escape') closeMenu();
  }
  function positionMenu(menu, anchorEvent) {
    const rect = anchorEvent.currentTarget.getBoundingClientRect();
    // Measure first and keep it on screen from the start: a menu that pokes
    // past the right edge, even for a frame, widens the page on phones.
    const vw = document.documentElement.clientWidth || window.innerWidth;
    menu.style.left = '0px';
    const w = menu.offsetWidth;
    menu.style.left = (Math.max(8, Math.min(rect.left, vw - w - 8)) + window.scrollX) + 'px';
    menu.style.top = (rect.bottom + window.scrollY + 4) + 'px';
  }
  function openMenu(menu, anchorEvent) {
    document.body.appendChild(menu);
    positionMenu(menu, anchorEvent);
    activeMenu = menu;
    setTimeout(() => {
      document.addEventListener('click', onDocClick, true);
      document.addEventListener('keydown', onMenuKey, true);
    }, 0);
  }

  function showSectionPickerMenu(e, itemKey) {
    closeMenu();
    const menu = document.createElement('div');
    menu.className = 'gc-menu';
    const cur = state.assignments[itemKey];
    const pick = (id) => {
      closeMenu();
      if (id) state.assignments[itemKey] = id; else delete state.assignments[itemKey];
      saveState();
      scheduleRender(true);
    };
    for (const sec of state.sections) {
      const btn = document.createElement('button');
      const dot = document.createElement('i');
      dot.className = 'gc-menu-dot';
      dot.style.background = sec.color;
      btn.appendChild(dot);
      btn.appendChild(document.createTextNode(sec.name));
      if (sec.id === cur) { const ck = document.createElement('b'); ck.className = 'gc-menu-check'; ck.textContent = '✓'; btn.appendChild(ck); }
      btn.addEventListener('click', () => pick(sec.id));
      menu.appendChild(btn);
    }
    if (!state.sections.length) {
      const note = document.createElement('button');
      note.textContent = 'No sections yet: use + Section first';
      note.disabled = true;
      menu.appendChild(note);
    }
    const sep = document.createElement('div');
    sep.className = 'gc-menu-sep';
    menu.appendChild(sep);
    const none = document.createElement('button');
    none.className = 'gc-menu-dim';
    none.textContent = 'No section';
    if (!cur) { const ck = document.createElement('b'); ck.className = 'gc-menu-check'; ck.textContent = '✓'; none.appendChild(ck); }
    none.addEventListener('click', () => pick(null));
    menu.appendChild(none);
    openMenu(menu, e);
  }

  // ---------- Render scheduling ----------
  let renderPending = false;
  let suppressUntil = 0;
  function scheduleRender(immediate) {
    if (renderPending) return;
    renderPending = true;
    setTimeout(() => {
      renderPending = false;
      try {
        reorderAndRender();
        suppressUntil = Date.now() + 250;
      } catch (e) {
        console.error('[gc-sections] render error', e);
      }
    }, immediate ? 0 : 120);
  }

  // ---------- MutationObserver ----------
  function shouldReact(mutations) {
    if (Date.now() < suppressUntil) return false;
    for (const m of mutations) {
      for (const node of m.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.matches && (
          node.matches('[data-gc-section-header]') ||
          node.matches('[data-gc-unassigned-header]') ||
          node.matches('[data-gc-add-bar]') ||
          node.matches('[data-gc-add-section-btn]') ||
          node.matches('[data-gc-add-section-icon-btn]') ||
          node.matches('[data-gc-master-pause-btn]') ||
          node.matches('[data-gc-master-resume-btn]') ||
          node.matches('[data-gc-master-pause-icon-btn]') ||
          node.matches('[data-gc-master-resume-icon-btn]') ||
          node.matches('[data-gc-tools-btn]') ||
          node.matches('[data-gc-tools-icon-btn]') ||
          node.matches('[data-gc-sec-btn]') ||
          node.matches('.gc-menu')
        )) continue;
        if (node.matches && node.matches('[class*="Farm_itemList"]')) return true;
        if (node.matches && node.matches('[class*="ItemPanel_itemWrapper"]')) return true;
        if (node.querySelector && node.querySelector('[class*="ItemPanel_itemWrapper"]')) return true;
      }
      for (const node of m.removedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.matches && (
          node.matches('[data-gc-section-header]') ||
          node.matches('[data-gc-unassigned-header]') ||
          node.matches('[data-gc-add-bar]')
        )) continue;
        if (node.matches && node.matches('[class*="ItemPanel_itemWrapper"]')) return true;
      }
    }
    return false;
  }
  const observer = new MutationObserver(mutations => {
    if (shouldReact(mutations)) scheduleRender(false);
  });
  observer.observe(document.body, { childList: true, subtree: true });

  // Initial passes (page may still be hydrating)
  scheduleRender(false);
  setTimeout(() => scheduleRender(false), 500);
  setTimeout(() => scheduleRender(false), 1500);
  setTimeout(() => scheduleRender(false), 3000);

  // SPA navigation detection
  let lastUrl = location.href;
  CLOCK.every(1000, function sectionsNav() {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      setTimeout(() => scheduleRender(false), 300);
      setTimeout(() => scheduleRender(false), 1200);
    }
  }, { onChange: true });

  // Expose a tiny debug handle
  // ============================================================
  // Priority by section
  // ============================================================
  // One box per section (plus Unassigned), holding its cards in priority
  // order. Dragging a card into another box changes its section and its
  // place in the site's order at once; dragging a box's grip reorders the
  // sections. Saving writes the site's order (what Manage Priority
  // controls) and the section assignments together; "Undo" reverts both.
  let prio = null;
  const pel = (tag, cl, text) => { const e = document.createElement(tag); if (cl) e.className = cl; if (text != null) e.textContent = text; return e; };

  async function openPriority() {
    if (prio) return;
    if (!findSelectionHub()) { notifyBad('Could not reach the planner’s data. The site may have changed.'); return; }
    // Every card must be on the page to be placed, so show inactive ones.
    let restoreMode = null;
    if (getInactivePanelMode() === 'Hide') {
      if (!setInactivePanelMode('End')) {
        notifyBad('Could not show inactive cards. Set "Inactive Panel Options" to Priority or End and try again.');
        return;
      }
      restoreMode = 'Hide';
      await new Promise(r => setTimeout(r, 350));
    }
    const restore = () => { if (restoreMode) setInactivePanelMode(restoreMode); };
    const hub = findSelectionHub();
    const n = hub ? hub.selection.length : 0;
    const items = identifyItems();
    if (!hub || items.length !== n) {
      restore();
      notifyBad(`The planner holds ${n} entries but ${items.length} are on the page, so they can’t all be placed safely. Nothing was opened.`);
      return;
    }
    const entries = [];
    for (const it of items) {
      const idx = cardSelectionIndex(it.wrapper);
      if (idx === null) { restore(); notifyBad('Could not read a card’s place in the planner. Nothing was opened.'); return; }
      const sid = state.assignments[it.key];
      entries.push({ idx, key: it.key, name: it.name, type: it.type, pic: itemPicture(it.wrapper),
        paused: isItemPaused(it.wrapper), sec: sid && getSectionById(sid) ? sid : null });
    }
    if (!isPermutation(entries.map(e => e.idx), n)) { restore(); notifyBad('Card positions failed a safety check. Nothing was opened.'); return; }
    entries.sort((a, b) => a.idx - b.idx);
    for (const e of entries) e.orig = e.sec;
    const groups = state.sections.map(x => ({ id: x.id, name: x.name, color: x.color, collapsed: false, items: entries.filter(e => e.sec === x.id) }));
    const unassigned = { id: null, name: 'Unassigned', color: '#8a8f9e', collapsed: false, items: entries.filter(e => !e.sec) };
    const startOrder = [...groups, unassigned].flatMap(g => g.items).map(e => e.idx).join(',');
    const mixed = startOrder !== entries.map(e => e.idx).join(',');

    const root = pel('div', 'gcp-root');
    const win = pel('div', 'gcp-win');
    const head = pel('div', 'gcp-head', '⇅ Priority');
    head.appendChild(pel('small', '', '· drag cards between sections, drag ⠿ to move a section'));
    const siteLink = pel('button', 'gcp-site', 'Site’s Manage Priority ↗');
    siteLink.type = 'button';
    siteLink.title = 'Close this and open the site’s own Manage Priority window';
    siteLink.addEventListener('click', async () => { await closePriority(false); if (!prio) openSitePriority(); });
    head.appendChild(siteLink);
    const note = pel('div', 'gcp-note', mixed ? 'Your planner’s order currently mixes sections. Saving puts it in the order shown here.' : '');
    if (!mixed) note.style.display = 'none';
    const body = pel('div', 'gcp-body');
    const foot = pel('div', 'gcp-foot');
    const sum = pel('span', 's');
    const cancel = pel('button', 'gcp-btn no', 'Cancel'); cancel.type = 'button';
    const save = pel('button', 'gcp-btn yes', 'Save'); save.type = 'button';
    foot.appendChild(sum); foot.appendChild(cancel); foot.appendChild(save);
    win.appendChild(head); win.appendChild(note); win.appendChild(body); win.appendChild(foot);
    root.appendChild(win);
    document.body.appendChild(root);
    prio = { n, groups, unassigned, startOrder, mixed, startSections: state.sections.map(x => x.id).join(','), root, body, sum, save, restore };
    cancel.addEventListener('click', () => closePriority(false));
    save.addEventListener('click', savePriority);
    root.addEventListener('mousedown', (e) => { if (e.target === root) closePriority(false); });
    document.addEventListener('keydown', prioKey, true);
    root.style.paddingBottom = `${bottomReserve()}px`;
    renderPriority();
  }
  function prioKey(e) { if (prio && e.key === 'Escape') { e.stopImmediatePropagation(); closePriority(false); } }
  const prioBoxes = () => [...prio.groups, prio.unassigned];
  function prioDirty() {
    const order = prioBoxes().flatMap(g => g.items).map(e => e.idx).join(',');
    const moved = prioBoxes().reduce((n, g) => n + g.items.filter(e => (e.orig || null) !== g.id).length, 0);
    const secOrder = prio.groups.map(g => g.id).join(',') !== prio.startSections;
    return { order: order !== prio.startOrder, moved, secOrder, any: order !== prio.startOrder || moved > 0 || secOrder };
  }
  async function closePriority(saved) {
    if (!prio) return;
    if (!saved && prioDirty().any &&
        !(await askConfirm({ title: 'Discard your changes?', body: 'Nothing has been saved yet.', ok: 'Discard', danger: true }))) return;
    document.removeEventListener('keydown', prioKey, true);
    prio.root.remove();
    prio.restore();
    prio = null;
  }

  function renderPriority() {
    const { body } = prio;
    const sc = body.scrollTop;
    body.innerHTML = '';
    let num = 0;
    prioBoxes().forEach((g, gi) => {
      const box = pel('div', 'gcp-box' + (g.collapsed ? ' col' : '') + (g.id ? '' : ' un'));
      box.style.setProperty('--c', g.color);
      box.dataset.g = String(gi);
      const h = pel('div', 'gcp-bhead');
      if (g.id) {
        const grip = pel('span', 'gcp-grip sec', '⠿');
        grip.title = 'Drag to move this section';
        grip.addEventListener('pointerdown', (e) => startDrag(e, { section: gi }));
        h.appendChild(grip);
      }
      const tog = pel('button', 'gcp-tog'); tog.type = 'button'; tog.title = g.collapsed ? 'Expand' : 'Collapse';
      tog.addEventListener('click', () => { g.collapsed = !g.collapsed; renderPriority(); });
      h.appendChild(tog);
      const dot = pel('i', 'gcp-dot'); h.appendChild(dot);
      h.appendChild(pel('span', 'gcp-bname', g.name));
      h.appendChild(pel('span', 'gcp-bcount', `${g.items.length}`));
      box.appendChild(h);
      const list = pel('div', 'gcp-items');
      if (g.collapsed) num += g.items.length;
      else {
        for (const e of g.items) {
          num++;
          const row = pel('div', 'gcp-row' + (e.paused ? ' paused' : ''));
          row.dataset.idx = String(e.idx);
          const grip = pel('span', 'gcp-grip', '⠿');
          row.appendChild(grip);
          row.appendChild(pel('span', 'gcp-num', String(num)));
          const pic = pel('span', 'gcp-pic');
          if (e.pic) pic.style.backgroundImage = e.pic;
          row.appendChild(pic);
          const nm = pel('span', 'gcp-nm', e.name);
          if (e.paused) nm.appendChild(pel('em', 'pz', 'paused'));
          if ((e.orig || null) !== g.id) nm.appendChild(pel('em', 'mv', 'moved'));
          row.appendChild(nm);
          row.appendChild(pel('span', 'gcp-kind', e.type === 'weapon' ? 'Weapon' : e.type === 'char' ? 'Character' : ''));
          row.addEventListener('pointerdown', (ev) => startDrag(ev, { entry: e, from: gi }));
          list.appendChild(row);
        }
        if (!g.items.length) list.appendChild(pel('div', 'gcp-empty', 'Drop cards here'));
      }
      box.appendChild(list);
      body.appendChild(box);
    });
    body.scrollTop = sc;
    const d = prioDirty();
    const bits = [];
    if (d.moved) bits.push(`${d.moved} card${d.moved === 1 ? '' : 's'} change section`);
    if (d.order) bits.push('order changes');
    if (d.secOrder) bits.push('sections reordered');
    if (!bits.length && prio.mixed) bits.push('saving groups the order by section');
    prio.sum.textContent = bits.length ? bits.join(' · ') : 'No changes yet';
    prio.save.disabled = !d.any && !prio.mixed;
  }

  // Drag with pointer events (mouse anywhere on a row; touch on the ⠿ grip so
  // the list still scrolls). A floating copy follows the pointer and a line
  // shows where it will land.
  function startDrag(e, what) {
    if (!prio || e.button !== 0) return;
    if (e.pointerType !== 'mouse' && !e.target.closest('.gcp-grip')) return;
    const src = e.currentTarget.closest(what.section !== undefined ? '.gcp-box' : '.gcp-row');
    const body = prio.body;
    const sx = e.clientX, sy = e.clientY;
    let dragging = false, ghost = null, line = null, target = null, raf = 0, lastY = sy;
    e.preventDefault();
    const begin = () => {
      dragging = true;
      const r = src.getBoundingClientRect();
      ghost = (what.section !== undefined ? src.querySelector('.gcp-bhead') : src).cloneNode(true);
      ghost.classList.add('gcp-ghost');
      ghost.style.width = `${r.width}px`;
      ghost.style.setProperty('--c', getComputedStyle(src.closest('.gcp-box')).getPropertyValue('--c'));
      document.body.appendChild(ghost);
      src.classList.add('gcp-src');
      if (what.section !== undefined) body.classList.add('gcp-secdrag');   // boxes shrink to their headers
      line = pel('div', 'gcp-line');
      document.body.appendChild(line);
    };
    const place = (x, y) => {
      ghost.style.left = `${x + 8}px`;
      ghost.style.top = `${y - 14}px`;
      target = null;
      line.style.display = 'none';
      const show = (rect, atTop) => {
        line.style.display = 'block';
        line.style.left = `${rect.left}px`;
        line.style.width = `${rect.width}px`;
        line.style.top = `${(atTop ? rect.top : rect.bottom) - 2}px`;
      };
      if (what.section !== undefined) {
        // Between section boxes (Unassigned stays last).
        const boxes = [...body.querySelectorAll('.gcp-box:not(.un)')];
        let at = boxes.length;
        for (let i = 0; i < boxes.length; i++) {
          const r = boxes[i].getBoundingClientRect();
          if (y < r.top + r.height / 2) { at = i; break; }
        }
        target = { at };
        const ref = boxes[Math.min(at, boxes.length - 1)];
        if (ref) show(ref.getBoundingClientRect(), at < boxes.length);
        return;
      }
      const hit = document.elementFromPoint(x, y);
      const row = hit && hit.closest('.gcp-row');
      const box = hit && hit.closest('.gcp-box');
      if (row && row !== src && body.contains(row)) {
        const r = row.getBoundingClientRect();
        const gi = +row.closest('.gcp-box').dataset.g;
        const g = prioBoxes()[gi];
        let pos = g.items.findIndex(it => String(it.idx) === row.dataset.idx);
        const after = y > r.top + r.height / 2;
        if (after) pos++;
        target = { g: gi, pos };
        show(r, !after);
      } else if (box && body.contains(box)) {
        const gi = +box.dataset.g;
        target = { g: gi, pos: prioBoxes()[gi].items.length };
        const rows = box.querySelectorAll('.gcp-row');
        const ref = rows.length ? rows[rows.length - 1] : box.querySelector('.gcp-bhead');
        show(ref.getBoundingClientRect(), false);
      }
    };
    const scroll = () => {
      raf = 0;
      if (!dragging) return;
      const r = body.getBoundingClientRect();
      const edge = 48;
      let dy = 0;
      if (lastY < r.top + edge) dy = -Math.ceil((r.top + edge - lastY) / 4);
      else if (lastY > r.bottom - edge) dy = Math.ceil((lastY - (r.bottom - edge)) / 4);
      if (dy) { body.scrollTop += dy; raf = requestAnimationFrame(scroll); }
    };
    const move = (ev) => {
      if (!dragging) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
        begin();
      }
      ev.preventDefault();
      lastY = ev.clientY;
      place(ev.clientX, ev.clientY);
      if (!raf) raf = requestAnimationFrame(scroll);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (raf) cancelAnimationFrame(raf);
      if (!dragging) return;
      ghost.remove(); line.remove();
      body.classList.remove('gcp-secdrag');
      if (!prio || !target) { if (prio) renderPriority(); return; }
      if (what.section !== undefined) {
        const [g] = prio.groups.splice(what.section, 1);
        const at = target.at > what.section ? target.at - 1 : target.at;
        prio.groups.splice(at, 0, g);
      } else {
        const from = prioBoxes()[what.from];
        const i = from.items.indexOf(what.entry);
        from.items.splice(i, 1);
        let pos = target.pos;
        if (target.g === what.from && i < pos) pos--;
        prioBoxes()[target.g].items.splice(pos, 0, what.entry);
      }
      renderPriority();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  async function savePriority() {
    if (!prio) return;
    const hub = findSelectionHub();
    const n = prio.n;
    if (!hub || !Array.isArray(hub.selection) || hub.selection.length !== n) {
      notifyBad('The planner changed while this was open. Nothing was saved; close and open Priority again.');
      return;
    }
    const flat = prioBoxes().flatMap(g => g.items.map(e => ({ idx: e.idx, sec: g.id })));
    const order = flat.map(x => x.idx);
    if (!isPermutation(order, n)) { notifyBad('Aborted: the new order failed its safety check. Nothing was saved.'); return; }
    const next = order.map(i => hub.selection[i]);
    if (next.some(x => x === undefined)) { notifyBad('Aborted: the new order didn’t match the planner. Nothing was saved.'); return; }
    try {
      localStorage.setItem(ORDER_BACKUP_KEY, JSON.stringify({
        at: new Date().toISOString(), profile: currentProfileKey, order,
        assignments: JSON.parse(JSON.stringify(state.assignments)), sections: state.sections.map(x => x.id)
      }));
    } catch (e) { console.warn('[gc-sections] could not save undo data', e); }
    // Section order first, then the site's order.
    const byId = new Map(state.sections.map(x => [x.id, x]));
    state.sections = prio.groups.map(g => byId.get(g.id)).filter(Boolean)
      .concat(state.sections.filter(x => !prio.groups.some(g => g.id === x.id)));
    const newSec = flat.map(x => x.sec);               // section by new position
    hub.setSelection(next);
    await new Promise(r => setTimeout(r, 450));
    // Re-read the cards in their new places and assign sections by position.
    const hub2 = findSelectionHub();
    const items = identifyItems();
    if (hub2 && items.length === n) {
      const assignments = {};
      for (const it of items) {
        const idx = cardSelectionIndex(it.wrapper);
        if (idx !== null && newSec[idx]) assignments[it.key] = newSec[idx];
      }
      state.assignments = assignments;
    } else {
      notifyBad('The order was saved, but the cards couldn’t be re-read to update their sections. Check them, or use Undo.');
    }
    saveState();
    closePriority(true);
    scheduleRender(true);
    notify('Priority and sections saved.', false, { label: 'Undo', fn: undoOrderSync });
  }

  const prioCss = `
    .gcp-root { position: fixed; inset: 0; z-index: 10000; background: rgba(10,10,20,0.8); display: flex; align-items: center; justify-content: center;
      font-family: Montserrat, sans-serif; color: #ece5d8; box-sizing: border-box; }
    .gcp-win { width: min(560px, calc(100vw - 16px)); max-height: calc(100% - 16px); display: flex; flex-direction: column; background: #1e2231;
      border-radius: 8px; border: 1px solid rgba(255,255,255,0.08); box-shadow: 0 0 10px rgba(0,0,0,0.9); overflow: hidden; }
    .gcp-head { display: flex; align-items: baseline; gap: 10px; padding: 9px 14px; flex: none; font: 800 17px Montserrat, sans-serif; text-shadow: 0 1px 2px #000;
      background: linear-gradient(160deg, rgba(105,84,83,0.565) 0%, rgba(161,112,78,0.565) 39%, rgba(228,171,82,0.565) 100%); }
    .gcp-head small { font: 600 12px Montserrat, sans-serif; opacity: 0.85; }
    .gcp-site { margin-left: auto; align-self: center; flex: none; font: 600 12px Montserrat, sans-serif; color: #ece5d8; opacity: 0.8;
      background: rgba(0,0,0,0.25); border: 1px solid rgba(255,255,255,0.25); border-radius: 12px; padding: 3px 10px; cursor: pointer; text-shadow: none; }
    .gcp-site:hover { opacity: 1; }
    .gcp-note { padding: 7px 14px; font: 600 12px Montserrat, sans-serif; color: #ffb86b; background: rgba(255,184,107,0.1); flex: none; }
    .gcp-body { overflow-y: auto; padding: 10px 12px; display: flex; flex-direction: column; gap: 10px; min-height: 0; }
    .gcp-box { border: 1.5px solid var(--c); border-radius: 7px; background: color-mix(in srgb, var(--c) 8%, rgb(30,34,49)); }
    .gcp-box.un { border-color: rgba(138,143,158,0.6); }
    .gcp-bhead { display: flex; align-items: center; gap: 8px; padding: 5px 8px; border-radius: 6px 6px 0 0;
      background: color-mix(in srgb, var(--c) 16%, rgb(30,34,49)); font: 700 14px Montserrat, sans-serif; }
    .gcp-box.col .gcp-bhead, .gcp-secdrag .gcp-bhead { border-radius: 6px; }
    .gcp-tog { width: 16px; height: 16px; border: none; padding: 0; cursor: pointer; background: url('/images/general/wup.png') center / contain no-repeat; flex: none; }
    .gcp-box.col .gcp-tog { transform: rotate(180deg); }
    .gcp-dot { width: 9px; height: 9px; border-radius: 50%; background: var(--c); flex: none; }
    .gcp-bname { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .gcp-bcount { font: 600 11px Montserrat, sans-serif; color: rgba(236,229,216,0.65); background: rgba(0,0,0,0.22); border-radius: 9px; padding: 1px 8px; }
    .gcp-items { padding: 4px 6px 6px; display: flex; flex-direction: column; gap: 3px; }
    .gcp-box.col .gcp-items, .gcp-secdrag .gcp-items { display: none; }
    .gcp-row { display: grid; grid-template-columns: 14px 24px 30px minmax(0, 1fr) auto; gap: 8px; align-items: center; padding: 4px 8px 4px 4px;
      border-radius: 5px; background: rgba(0,0,0,0.25); cursor: grab; user-select: none; }
    .gcp-row:hover { background: rgba(255,255,255,0.06); }
    .gcp-row.paused { opacity: 0.55; }
    .gcp-grip { color: rgba(236,229,216,0.35); font-size: 14px; text-align: center; touch-action: none; cursor: grab; }
    .gcp-grip.sec { font-size: 16px; padding: 0 2px; }
    .gcp-num { font: 700 12px Montserrat, sans-serif; color: rgba(236,229,216,0.55); text-align: right; }
    .gcp-pic { width: 30px; height: 30px; border-radius: 5px; background: rgba(255,255,255,0.06) center / cover no-repeat; }
    .gcp-nm { font: 700 13px Montserrat, sans-serif; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .gcp-nm em { font: 700 9px/15px Montserrat, sans-serif; font-style: normal; margin-left: 6px; padding: 0 6px; border-radius: 8px; vertical-align: middle; }
    .gcp-nm em.pz { background: rgba(255,184,107,0.2); color: #ffb86b; }
    .gcp-nm em.mv { background: rgba(56,166,194,0.25); color: #8fd6e8; }
    .gcp-kind { font: 600 10px Montserrat, sans-serif; color: rgba(236,229,216,0.45); }
    .gcp-empty { padding: 10px; text-align: center; font: 600 12px Montserrat, sans-serif; color: rgba(236,229,216,0.45);
      border: 1.5px dashed rgba(236,229,216,0.2); border-radius: 5px; }
    .gcp-src { opacity: 0.3; }
    .gcp-ghost { position: fixed; z-index: 10070; pointer-events: none; box-shadow: 0 4px 16px rgba(0,0,0,0.7); opacity: 0.95; border-radius: 6px;
      background: #2b3047; font-family: Montserrat, sans-serif; color: #ece5d8; }
    .gcp-line { position: fixed; z-index: 10071; height: 4px; border-radius: 2px; background: #ffd780; pointer-events: none; display: none;
      box-shadow: 0 0 6px rgba(255,215,128,0.8); }
    .gcp-foot { display: flex; align-items: center; gap: 10px; padding: 9px 14px; border-top: 1px solid rgba(255,255,255,0.08); background: rgba(0,0,0,0.2); flex: none; }
    .gcp-foot .s { font: 600 12px Montserrat, sans-serif; color: rgba(236,229,216,0.65); min-width: 0; }
    .gcp-btn { font: 700 13px Montserrat, sans-serif; padding: 7px 16px; border-radius: 16px; border: none; cursor: pointer; white-space: nowrap; }
    .gcp-btn.no { margin-left: auto; background: rgba(219,207,184,0.18); color: #ece5d8; }
    .gcp-btn.yes { background: rgb(20,167,108); color: #fff; }
    .gcp-btn.yes:disabled { opacity: 0.35; cursor: default; }
    @media (max-width: 600px) { .gcp-head small { display: none; } .gcp-kind { display: none; } }
  `;
  {
    const st = document.createElement('style');
    st.textContent = prioCss;
    document.head.appendChild(st);
  }

  window.__gcSections = tag({
    openPriority,
    state: () => state,
    // { selectionIndex: sectionId } for every card on the page in a section.
    membership: () => {
      if (!findSelectionHub()) return null;
      const out = {};
      for (const it of identifyItems()) {
        const idx = cardSelectionIndex(it.wrapper);
        const sid = state.assignments[it.key];
        if (idx !== null && sid) out[idx] = sid;
      }
      return out;
    },
    profiles: () => allProfiles,
    profile: () => currentProfileKey,
    reset: () => {
      state = defaultState();
      allProfiles.profiles[currentProfileKey] = state;
      saveState();
      scheduleRender(true);
    },
    rerender: () => scheduleRender(true)
  });
  }


  // ============================================================
  // 7. Start-up
  // ============================================================
  const run = (name, fn) => {
    try { fn(ON); } catch (e) { console.error(`[gc-toolkit] ${name} failed to start`, e); }
  };
  if (ON.goalsPane) run('Goal Presets', moduleGoals);
  // The Materials window lives in the roster module (shared dialog/tooltip helpers).
  if (ON.roster || ON.materials || ON.craft) run('Roster / Materials / Crafting', moduleRoster);
  if (ON.artifacts) run('Artifact Goals', moduleArtifacts);
  // Section Organizer also owns the second row, scroll-wheel editing and
  // panel collapsing, so it runs when any of those is on.
  if (ON.sections || ON.row || ON.wheel || ON.panelCollapse || ON.cardMenu || ON.cardLayout === 'tworow') run('Section Organizer', moduleSections);

  // selfTest(): re-run the site checks and list each (ok / PROBLEM / n/a).
  const selfTest = () => {
    const h = SITE.check();
    const rows = h.results.map(r => ({ check: r.what, status: r.ok === null ? 'n/a' : r.ok ? 'ok' : 'PROBLEM', affects: r.affects }));
    try { console.table(rows); } catch (e) { /* ignore */ }
    return rows;
  };
  window.__gcToolkit = { clock: CLOCK, version: VERSION, settings: () => Object.assign({}, SETTINGS), effective: () => Object.assign({}, ON), openOptions: openPanel, backup: openBackup, selfTest, site: SITE };
  console.log(`[gc-toolkit] v${VERSION} loaded — on: ${ALL_OPTIONS.filter(o => ON[o.key] === true).map(o => o.key).join(', ')}`);
})();
