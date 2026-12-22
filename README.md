# Tampermonkey scripts

Userscripts for [Tampermonkey](https://www.tampermonkey.net/). To install one, open its **Install** link with Tampermonkey enabled. Each script updates itself from this repository.

## Genshin Center

### Toolkit
[Install](https://raw.githubusercontent.com/Azrane/tampermonkey-scripts/main/genshincenter.toolkit.user.js) · `genshincenter.toolkit.user.js`

Everything for the [Genshin Center planner](https://genshin-center.com/planner) in one script. Each part can be switched on or off in **Script Options**: open it from the **☰ Toolkit** menu at the end of the second button row, or under the site's More Options. Its **Help & about** page has a site check and a *Report a problem* link.

- **Sections**: group cards into coloured, collapsible sections with a pause/resume toggle and a ⋯ menu; move a card with the coloured dot on its name bar.
- **Roster**: a sortable, filterable table of every character and weapon card.
- **Materials window**: weekly bosses, crafting by family, local specialties and the **Resin Plan** (a week of resin use in priority order, with a resin counter and double-reward event weeks).
- **Set Goals**: pick goals for many cards at once.
- **Artifact Goals**: builds per character (set, main stats, substats) with a compact panel on each card.
- **Craft for a character**: craft what a card counts as crafted without ascending it.
- Second button row, scroll-wheel inventory editing, collapsible sidebar panels, an AR 60 ley line Mora option.
- **Genshin Planner app**: on the **Backup & restore** page, export the open profile for the Genshin Planner Windows app, or import its export back. Cards (custom characters and weapons included), priority, pause, inventory, planner options and the Toolkit's own data. Importing shows what will change first, never removes cards, and can be undone. Toolkit data stays in your browser; nothing new is sent to Genshin Center beyond the planner changes themselves.

### Missing Characters & Weapons
[Install](https://raw.githubusercontent.com/Azrane/tampermonkey-scripts/main/genshincenter.missing.user.js) · `genshincenter.missing.user.js`

A **Missing** button lists the characters and weapons that have no card in your planner. **+ Add** opens the site's own Add window for it; **Hide** stops listing it. With the Toolkit installed it's also in the **☰ Toolkit** menu (so it works on phones), and its settings are on the **Missing list** page of Script Options.

## Seelie.me

### Export Inventory (GOOD)
[Install](https://raw.githubusercontent.com/Azrane/tampermonkey-scripts/main/seelie.goodexport.user.js) · `seelie.goodexport.user.js`

Adds **Export (GOOD)** to seelie.me's inventory menu, to move your materials into Genshin Center.

## Maps

- **Genshin Impact Map: Mark Anything as Found** · `genshinimpactmap.markanything.user.js`
- **MapGenie: Show Only Marked Locations** · `mapgenie.io.onlymarkedlocations.user.js`

## History

The separate Section Organizer, Roster Tables, Artifact Goals and Goal Presets scripts were merged into the Toolkit and removed. The Toolkit still reads their saved data, and warns if one of them is still installed. Changes are described in each commit; versions are in each script's `@version` line.
