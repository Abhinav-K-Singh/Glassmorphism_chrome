# Customizable New Tab Dashboard

A Chrome extension (Manifest V3) that replaces the new tab page with a customizable dashboard. The Search widget is movable and resizable like the other widgets; the floating button opens the widget library for adding more.

The root `index.html` is the dashboard entry point for static hosting such as GitHub Pages. Chrome's extension manifest opens `newtab.html`, which redirects to the same dashboard.

## Install (unpacked)

1. Unzip this folder somewhere permanent.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the unzipped folder (the one that contains `manifest.json`).
4. The dashboard will open when you click Chrome's **New Tab** button. To open it when Chrome starts, go to **Settings > On startup > Open a specific page or set of pages**, then add `chrome-extension://<extension-id>/index.html` (copy the extension ID from `chrome://extensions`).

On first use, enter a name for a personalized time-aware greeting or skip the prompt and set a name later. The left sidebar has **My widgets** and **Add widgets** views, with Edit layout and Settings above them. Remove a widget from the dashboard using its **Remove** action; it remains available to add again from the library. In the library, expand a category to browse widgets. Use **Create a widget** to make a Tasks, Notes, Site collection, or Shortcut links widget and place it in an existing or new section. Shortcut links appear as compact clickable pills and open in a new tab; add or remove links from the widget. They show the site favicon by default; in **Edit layout**, toggle each link between its favicon and a text initial. Custom widgets can also be permanently deleted from the sidebar. Widgets and site links use icons to keep the canvas compact. Turn on **Edit layout**, then drag a widget from its surface (not a handle); widgets may overlap, and the front/back controls adjust stacking order. Each widget has a settings button in its top-right corner while editing. The Settings panel uses collapsible sections to keep controls compact; each widget's appearance controls are grouped into Surface, Text & typography, and Interaction. Settings include global glass blur/opacity and per-widget blur, opacity, text color, font size, heading visibility, click/interaction behavior, a transparent background option, and several system font choices (Arial, Segoe UI, Trebuchet, Georgia, Times New Roman, Cascadia Code, and Courier New). Dropdown option colors adapt to the selected theme for contrast. The greeting is translucent text rather than a full card; its name editor appears in Edit layout or Settings.

Click the toolbar icon on any website to add that page to Favorites or Bookmarks. In Settings, upload a photo or an MP4/WebM video for your wallpaper. Uploaded videos loop silently and are stored locally in this browser.

## What it stores and sends

- Settings, tasks, notes, custom widgets, favorites, bookmarks and photos are saved with `chrome.storage.local`; video wallpaper files use IndexedDB. Apart from the network requests below, this data stays on this device. There is no account and no server.
- Search uses `chrome.search`, so it follows your default search engine.
- Site icons are loaded from each link's `/favicon.ico` address when the link is displayed; those requests go to the corresponding website and may reveal your IP address to it.
- Weather and the map's coordinates come from Open-Meteo, which receives the place name you typed (to find coordinates) and then those coordinates. No key is needed. Map tiles are shown from OpenStreetMap in an embedded frame.

## Permissions

| Permission | Why |
| --- | --- |
| `storage` | Save your data on this device |
| `search` | Run searches from the new tab page with your default engine |
| `activeTab` | Read the current tab's title and address when you click the toolbar icon |
| `api.open-meteo.com`, `geocoding-api.open-meteo.com` | Weather and place lookup |

## Files

| File | Purpose |
| --- | --- |
| `manifest.json` | Extension definition |
| `newtab.html`, `newtab.css`, `newtab.js` | The dashboard |
| `common.js` | Defaults, storage and helpers shared with the popup |
| `popup.html`, `popup.css`, `popup.js` | Toolbar "add this page" popup |
| `icons/` | Extension icons |

## Ideas for your own changes

- Edit `DEFAULTS` in `common.js` for starting favorites, bookmarks and place.
- Add a widget to `WIDGETS` in `newtab.js` and list its id in `GP.WIDGET_IDS` in `common.js`.
- Change the look in the `:root` tokens at the top of `newtab.css`.
