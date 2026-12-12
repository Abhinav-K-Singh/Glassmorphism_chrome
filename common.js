/* Shared by the new tab page and the toolbar popup. */
(function (g) {
  "use strict";

  var DEFAULTS = {
    name: "", welcomeSeen: false, theme: "system", hour12: true, unit: "C", wall: "dusk", wallVideo: false, blur: 18, glassOpacity: 100,
    place: "Lucknow, Uttar Pradesh", geo: null,
    order: [], hidden: [], positions: {}, customWidgets: [], widgetSettings: {},
    tasks: [
      { text: "Plan the week and block focus time", done: false },
      { text: "Review open pull requests", done: false }
    ],
    notes: "",
    favorites: [
      { name: "Gmail", url: "https://mail.google.com/" },
      { name: "GitHub", url: "https://github.com/" },
      { name: "YouTube", url: "https://www.youtube.com/" },
      { name: "Calendar", url: "https://calendar.google.com/" },
      { name: "Maps", url: "https://www.google.com/maps" }
    ],
    bookmarks: [
      { group: "Work", items: [
        { name: "Docs", url: "https://docs.google.com/" },
        { name: "Drive", url: "https://drive.google.com/" }
      ] },
      { group: "Reading", items: [
        { name: "Hacker News", url: "https://news.ycombinator.com/" },
        { name: "Wikipedia", url: "https://www.wikipedia.org/" }
      ] }
    ]
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  var hasChrome = typeof chrome !== "undefined" && chrome.storage && chrome.storage.local;

  /* chrome.storage.local in the extension; localStorage when the page is opened as a plain file. */
  var store = {
    get: function (keys) {
      return new Promise(function (resolve) {
        if (hasChrome) { chrome.storage.local.get(keys, function (r) { resolve(r || {}); }); return; }
        var out = {};
        [].concat(keys).forEach(function (k) {
          try { var v = localStorage.getItem(k); if (v != null) out[k] = JSON.parse(v); } catch (e) {}
        });
        resolve(out);
      });
    },
    set: function (obj) {
      return new Promise(function (resolve) {
        if (hasChrome) { chrome.storage.local.set(obj, function () { resolve(!chrome.runtime.lastError); }); return; }
        try { Object.keys(obj).forEach(function (k) { localStorage.setItem(k, JSON.stringify(obj[k])); }); resolve(true); }
        catch (e) { resolve(false); }
      });
    }
  };

  async function loadState() {
    var r = await store.get(["glasspane", "glasspane.wall"]);
    var s = clone(DEFAULTS);
    if (r.glasspane) Object.assign(s, r.glasspane);
    s.layoutVersion = r.glasspane && r.glasspane.layoutVersion ? r.glasspane.layoutVersion : 0;
    s.wallData = r["glasspane.wall"] || null;
    return s;
  }
  function saveState(s) { var c = Object.assign({}, s); delete c.wallData; return store.set({ glasspane: c }); }
  function saveWall(data) { return store.set({ "glasspane.wall": data || null }); }

  function openWallDb() {
    return new Promise(function (resolve, reject) {
      if (!g.indexedDB) { reject(new Error("Wallpaper storage is unavailable")); return; }
      var request = g.indexedDB.open("glasspane-wallpaper", 1);
      request.onupgradeneeded = function () { request.result.createObjectStore("media"); };
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { reject(request.error || new Error("Could not open wallpaper storage")); };
    });
  }
  async function saveWallVideo(blob) {
    var db = await openWallDb();
    return new Promise(function (resolve, reject) {
      var tx = db.transaction("media", "readwrite");
      var request = blob ? tx.objectStore("media").put(blob, "video") : tx.objectStore("media").delete("video");
      request.onerror = function () { reject(request.error || new Error("Could not save wallpaper video")); };
      tx.oncomplete = function () { db.close(); resolve(true); };
      tx.onerror = function () { db.close(); reject(tx.error || new Error("Could not save wallpaper video")); };
      tx.onabort = function () { db.close(); reject(tx.error || new Error("Could not save wallpaper video")); };
    });
  }
  async function loadWallVideo() {
    var db = await openWallDb();
    return new Promise(function (resolve, reject) {
      var tx = db.transaction("media", "readonly");
      var request = tx.objectStore("media").get("video");
      request.onsuccess = function () { resolve(request.result || null); };
      request.onerror = function () { reject(request.error || new Error("Could not read wallpaper video")); };
      tx.oncomplete = function () { db.close(); };
      tx.onerror = function () { db.close(); reject(tx.error || new Error("Could not read wallpaper video")); };
    });
  }

  var $ = function (s, r) { return (r || document).querySelector(s); };
  function h(tag, attrs) {
    var e = document.createElement(tag);
    attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (k === "class") e.className = v;
      else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), v);
      else if (v === true) e.setAttribute(k, "");
      else if (v !== false && v != null) e.setAttribute(k, v);
    });
    for (var i = 2; i < arguments.length; i++) {
      [].concat(arguments[i]).forEach(function (c) {
        if (c == null || c === false) return;
        e.append(c.nodeType ? c : document.createTextNode(c));
      });
    }
    return e;
  }

  var PATHS = {
    plus: '<path d="M12 5v14M5 12h14"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    sliders: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    layout: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
    left: '<path d="M15 6l-6 6 6 6"/>',
    right: '<path d="M9 6l6 6-6 6"/>',
    eyeoff: '<path d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8M9.9 5.2A9.6 9.6 0 0112 5c5 0 8.5 4.2 9.5 7-.4 1.1-1.2 2.4-2.4 3.6M6.1 6.1C4.2 7.5 2.9 9.6 2.5 12c1 2.8 4.5 7 9.5 7 1.5 0 2.8-.3 4-.9"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4-4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z"/>',
    star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.2 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.2 5.9-.9L12 3.5z"/>',
    book: '<path d="M4 5.5A2.5 2.5 0 016.5 3H20v17H6.5A2.5 2.5 0 014 17.5v-12z"/><path d="M4 17.5A2.5 2.5 0 016.5 15H20M8 7h8M8 10h8"/>',
    note: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v5h5M9 12h6M9 16h6"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 010 18M12 3a14 14 0 000 18"/>',
    cloud: '<path d="M7 18h10a4 4 0 000-8h-.5A6 6 0 005 9.5 4.25 4.25 0 007 18z"/>',
    mapPin: '<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1116 0z"/><circle cx="12" cy="10" r="2.5"/>',
    ext: '<path d="M14 5h5v5M19 5l-8 8M18 14v4a1 1 0 01-1 1H6a1 1 0 01-1-1V7a1 1 0 011-1h4"/>',
    refresh: '<path d="M20 12a8 8 0 10-2.3 5.7M20 5v5h-5"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M5 7l1 14h12l1-14M9 7V4h6v3"/>'
  };
  function icon(name) {
    var s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 24 24");
    s.setAttribute("class", "i");
    s.setAttribute("aria-hidden", "true");
    s.innerHTML = PATHS[name];
    return s;
  }
  function hue(str) { var n = 0; for (var i = 0; i < str.length; i++) n += str.charCodeAt(i) * (i + 3); return n % 360; }
  function normUrl(s) {
    s = (s || "").trim();
    if (!s) return null;
    if (!/^https?:\/\//i.test(s)) s = "https://" + s;
    try {
      var u = new URL(s);
      if (!/^https?:$/.test(u.protocol) || u.hostname.indexOf(".") < 0) return null;
      return u.href;
    } catch (e) { return null; }
  }
  function applyTheme(theme) {
    var root = document.documentElement;
    if (!theme || theme === "system") root.removeAttribute("data-theme"); else root.setAttribute("data-theme", theme);
  }

  g.GP = { DEFAULTS: DEFAULTS, WIDGET_IDS: ["search", "clock", "greeting", "favorites", "bookmarks", "tasks", "notes", "weather", "map"], store: store, loadState: loadState, saveState: saveState, saveWall: saveWall, saveWallVideo: saveWallVideo, loadWallVideo: loadWallVideo, $: $, h: h, icon: icon, hue: hue, normUrl: normUrl, applyTheme: applyTheme };
})(window);
