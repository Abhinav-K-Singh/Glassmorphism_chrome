(async function () {
  "use strict";
  var GP = window.GP;
  var $ = GP.$, h = GP.h, icon = GP.icon, hue = GP.hue, normUrl = GP.normUrl, store = GP.store;
  var $$ = function (selector, root) { return Array.prototype.slice.call((root || document).querySelectorAll(selector)); };

  var state = await GP.loadState();
  var customWidgets = [];
  (Array.isArray(state.customWidgets) ? state.customWidgets : []).forEach(function (item) {
    if (!item || typeof item.id !== "string" || !/^custom-[a-z0-9-]{1,60}$/.test(item.id)) return;
    if (customWidgets.some(function (widget) { return widget.id === item.id; })) return;
    var title = typeof item.title === "string" ? item.title.trim().slice(0, 32) : "";
    if (!title) return;
    var type = ["tasks", "notes", "sites", "shortcuts"].indexOf(item.type) >= 0 ? item.type : "notes";
    var category = typeof item.category === "string" ? item.category.trim().slice(0, 24) : "";
    var tasks = Array.isArray(item.tasks) ? item.tasks.slice(0, 100).map(function (task) {
      return task && typeof task.text === "string" ? { text: task.text.trim().slice(0, 140), done: !!task.done } : null;
    }).filter(function (task) { return task && task.text; }) : [];
    var sites = Array.isArray(item.sites) ? item.sites.slice(0, 100).map(function (site) {
      var url = site && typeof site.url === "string" ? normUrl(site.url) : null;
      var name = site && typeof site.name === "string" ? site.name.trim().slice(0, 30) : "";
      if (!url || !name) return null;
      return type === "shortcuts"
        ? { name: name, url: url, showIcon: site.showIcon !== false }
        : { name: name, url: url };
    }).filter(Boolean) : [];
    customWidgets.push({
      id: item.id,
      title: title,
      type: type,
      category: category || (item.type ? (type === "sites" || type === "shortcuts" ? "Links" : "Productivity") : "Custom"),
      content: typeof item.content === "string" ? item.content.slice(0, 3000) : "",
      tasks: tasks,
      sites: sites
    });
  });
  state.customWidgets = customWidgets;
  var knownWidgets = GP.WIDGET_IDS.concat(customWidgets.map(function (widget) { return widget.id; }));
  state.widgetSettings = state.widgetSettings && typeof state.widgetSettings === "object" && !Array.isArray(state.widgetSettings) ? state.widgetSettings : {};
  Object.keys(state.widgetSettings).forEach(function (id) {
    if (knownWidgets.indexOf(id) < 0) delete state.widgetSettings[id];
  });
  var widgetFontFamilies = {
    system: "Arial, sans-serif",
    modern: "'Segoe UI', Tahoma, Geneva, Verdana, sans-serif",
    rounded: "'Trebuchet MS', Arial, sans-serif",
    serif: "Georgia, serif",
    classic: "'Times New Roman', Times, serif",
    mono: "'Cascadia Code', Consolas, monospace",
    typewriter: "'Courier New', Courier, monospace"
  };
  function getWidgetSettings(id) {
    var settings = state.widgetSettings[id];
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) settings = {};
    var opacity = Number(settings.opacity);
    var blur = Number(settings.blur);
    var fontSize = Number(settings.fontSize);
    var fontFamilies = ["default", "system", "modern", "rounded", "serif", "classic", "mono", "typewriter"];
    var textColor = typeof settings.textColor === "string" && /^#[0-9a-f]{6}$/i.test(settings.textColor)
      ? settings.textColor.toLowerCase() : null;
    state.widgetSettings[id] = {
      opacity: settings.opacity == null || !Number.isFinite(opacity) ? 100 : Math.max(10, Math.min(100, opacity)),
      showHeading: typeof settings.showHeading === "boolean" ? settings.showHeading : id !== "search" && id !== "greeting",
      blur: settings.blur == null || !Number.isFinite(blur) ? null : Math.max(0, Math.min(36, blur)),
      fontSize: settings.fontSize == null || !Number.isFinite(fontSize) ? 15 : Math.max(10, Math.min(24, fontSize)),
      fontFamily: fontFamilies.indexOf(settings.fontFamily) >= 0 ? settings.fontFamily : "default",
      textColor: textColor,
      interactive: settings.interactive !== false,
      transparent: settings.transparent === true
    };
    return state.widgetSettings[id];
  }
  var previousLayoutVersion = Number(state.layoutVersion) || 0;
  var layoutMigration = previousLayoutVersion < 1;
  var positionMigration = previousLayoutVersion < 2;
  var widgetMigration = previousLayoutVersion < 3;
  var legacySizes = state.sizes || {};
  var savedOrder = Array.isArray(state.order) ? state.order : [];
  state.order = layoutMigration ? [] : savedOrder.filter(function (id, index, list) {
    return knownWidgets.indexOf(id) >= 0 && list.indexOf(id) === index;
  });
  state.hidden = layoutMigration ? [] : (Array.isArray(state.hidden) ? state.hidden.filter(function (id) { return knownWidgets.indexOf(id) >= 0; }) : []);
  var savedPositions = !positionMigration && state.positions && typeof state.positions === "object" ? state.positions : {};
  state.positions = {};
  knownWidgets.forEach(function (id) {
    var p = savedPositions[id];
    if (!p || typeof p !== "object") return;
    var x = Number(p.x), y = Number(p.y), w = Number(p.w), height = Number(p.h), z = Number(p.z);
    if (![x, y, w, height].every(Number.isFinite)) return;
    state.positions[id] = {
      x: Math.max(0, x), y: Math.max(0, y), w: Math.max(2, w), h: Math.max(2, height),
      z: Number.isFinite(z) ? z : 1
    };
  });
  var layoutNeedsSave = positionMigration || layoutMigration || widgetMigration;
  var editing = false;
  var lastSaved = "";
  var wallVideoUrl = null;
  function releaseWallVideoUrl() {
    if (wallVideoUrl) URL.revokeObjectURL(wallVideoUrl);
    wallVideoUrl = null;
  }

  /* ---------- saving ---------- */
  var toastTimer;
  function toast(msg) {
    var t = $("#toast"); t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, 3200);
  }
  async function save() {
    var c = Object.assign({}, state); delete c.wallData;
    lastSaved = JSON.stringify(c);
    var ok = await GP.saveState(state);
    if (!ok) toast("Could not save your changes. Storage may be full.");
  }

  if (state.wallVideo) {
    try {
      var savedVideo = await GP.loadWallVideo();
      if (savedVideo) wallVideoUrl = URL.createObjectURL(savedVideo);
      else state.wallVideo = false;
    } catch (e) {
      state.wallVideo = false;
      toast("Could not load the saved video wallpaper. The default background is being used.");
    }
    if (!state.wallVideo) save();
  }

  /* Pick up changes made elsewhere, such as pages added from the toolbar popup. */
  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area !== "local" || !changes.glasspane) return;
      var nv = changes.glasspane.newValue || {};
      if (JSON.stringify(nv) === lastSaved) return;
      Object.assign(state, nv);
      lastSaved = JSON.stringify(nv);
      var a = document.activeElement;
      var typing = a && a.closest && a.closest("#grid") && /INPUT|TEXTAREA/.test(a.tagName);
      if (!typing) renderGrid();
    });
  }

  var WALLS = {
    dusk: { name: "Dusk", css: "radial-gradient(60% 55% at 18% 14%, #7b5cff 0%, transparent 62%), radial-gradient(55% 55% at 86% 18%, #ff7aa8 0%, transparent 64%), radial-gradient(75% 60% at 50% 105%, #1fb6ff 0%, transparent 66%), #141b3d" },
    fjord: { name: "Fjord", css: "radial-gradient(70% 55% at 80% 10%, #6fe3d0 0%, transparent 60%), radial-gradient(60% 60% at 10% 70%, #2e6fd6 0%, transparent 64%), linear-gradient(160deg, #0d3b4f, #0a1d33)" },
    ember: { name: "Ember", css: "radial-gradient(60% 55% at 20% 20%, #ffb347 0%, transparent 60%), radial-gradient(60% 60% at 85% 75%, #e8456b 0%, transparent 62%), linear-gradient(200deg, #3a1230, #1b0f26)" },
    moss: { name: "Moss", css: "radial-gradient(60% 55% at 85% 15%, #d6e86a 0%, transparent 58%), radial-gradient(70% 60% at 15% 80%, #2f9e6e 0%, transparent 62%), linear-gradient(170deg, #17352b, #0d1f1b)" }
  };

  function applyAppearance() {
    GP.applyTheme(state.theme);
    var blur = Number(state.blur);
    if (state.blur == null || !Number.isFinite(blur)) blur = 18;
    state.blur = Math.max(4, Math.min(36, blur));
    var glassOpacity = Number(state.glassOpacity);
    if (state.glassOpacity == null || !Number.isFinite(glassOpacity)) glassOpacity = 100;
    state.glassOpacity = Math.max(25, Math.min(120, glassOpacity));
    document.documentElement.style.setProperty("--blur", state.blur + "px");
    document.documentElement.style.setProperty("--glass-opacity-factor", String(state.glassOpacity / 100));
    var wall = $("#wall");
    var video = $("#wallVideo");
    wall.dataset.customWallpaper = String(!!(state.wallData || (state.wallVideo && wallVideoUrl)));
    if (state.wallVideo && wallVideoUrl) {
      wall.style.background = "none";
      video.hidden = false;
      if (video.src !== wallVideoUrl) {
        video.src = wallVideoUrl;
        video.play().catch(function () { toast("Video wallpaper could not autoplay in this browser."); });
      }
    } else {
      video.pause();
      video.hidden = true;
      if (video.hasAttribute("src")) { video.removeAttribute("src"); video.load(); }
      if (state.wallData) wall.style.background = 'url("' + state.wallData + '") center / cover no-repeat';
      else wall.style.background = (WALLS[state.wall] || WALLS.dusk).css;
    }
  }

  /* ---------- clock + search ---------- */
  function tick() {
    var now = new Date();
    var parts = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", hour12: state.hour12 }).formatToParts(now);
    var hh = "", mm = "", ap = "";
    parts.forEach(function (p) { if (p.type === "hour") hh = p.value; if (p.type === "minute") mm = p.value; if (p.type === "dayPeriod") ap = p.value; });
    var clock = $(".widget-clock");
    if (clock) {
      clock.textContent = hh + ":" + mm;
      if (state.hour12 && ap) clock.append(h("small", {}, ap));
    }
    var date = $(".widget-date");
    if (date) date.textContent = new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(now);
    var part = greetingPart(now);
    var greeting = $(".widget-greeting");
    if (greeting) greeting.textContent = state.name ? part + ", " + state.name : part;
    var welcomePhrase = $("#welcomePhrase");
    if (welcomePhrase && !$("#welcome").hidden) welcomePhrase.textContent = part + ",";
  }

  function greetingPart(now) {
    var hr = now.getHours();
    return hr < 5 ? "Good night" : hr < 12 ? "Good morning" : hr < 17 ? "Good afternoon" : hr < 22 ? "Good evening" : "Good night";
  }

  function submitSearch(e) {
    e.preventDefault();
    var q = $("#q").value.trim();
    if (!q) return;
    if (typeof chrome !== "undefined" && chrome.search && chrome.search.query) {
      chrome.search.query({ text: q, disposition: "CURRENT_TAB" });
    } else {
      window.location.href = "https://www.google.com/search?q=" + encodeURIComponent(q);
    }
  }
  document.addEventListener("keydown", function (e) {
    var tag = (document.activeElement && document.activeElement.tagName) || "";
    if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(tag)) {
      var searchInput = $("#q");
      if (searchInput) { e.preventDefault(); searchInput.focus(); }
    }
    if (e.key === "Escape") {
      if (!$("#welcome").hidden) finishWelcome("");
      if (!$("#sheet").hidden) closeSheet();
      if (!$("#widgetPanel").hidden) setWidgetPanel(false);
    }
  });

  /* ---------- widgets ---------- */
  function linkForm(onAdd, withGroup) {
    var name = h("input", { class: "field", placeholder: "Name", "aria-label": "Name", maxlength: "30" });
    var url = h("input", { class: "field", placeholder: "example.com", "aria-label": "Address", inputmode: "url" });
    var group = withGroup ? h("input", { class: "field", placeholder: "Group", "aria-label": "Group", list: "groups", maxlength: "24" }) : null;
    return h("form", { class: "row wrap", onsubmit: function (e) {
      e.preventDefault();
      var u = normUrl(url.value);
      if (!name.value.trim() || !u) { toast("Add a name and a valid address, such as example.com"); return; }
      onAdd(name.value.trim(), u, group ? group.value.trim() : "");
    } }, name, url, group, h("button", { class: "btn primary", type: "submit" }, icon("plus"), "Add"));
  }

  function siteIcon(name, url) {
    var wrap = h("span", { class: "site-icon", "aria-hidden": "true" }, icon("globe"));
    var safeUrl = normUrl(url);
    if (!safeUrl) return wrap;
    var origin = new URL(safeUrl).origin;
    var image = h("img", { alt: "", loading: "lazy", src: origin + "/favicon.ico" });
    image.addEventListener("error", function () { image.replaceWith(icon("globe")); }, { once: true });
    wrap.replaceChildren(image);
    return wrap;
  }

  function favoritesBody(meta, size) {
    var wrap = h("div", { class: "tiles" });
    var columns = Math.max(1, Math.floor((size.w - 24) / 92));
    var rows = Math.max(1, Math.floor((size.h - 90) / 104));
    var maxVisible = columns * rows;
    state.favorites.slice(0, maxVisible).forEach(function (f) {
      wrap.append(h("div", { class: "tile-wrap" },
        h("a", { class: "tile site-tile", href: f.url, title: f.name, "aria-label": "Open " + f.name },
          siteIcon(f.name, f.url)),
        h("button", { class: "x", type: "button", title: "Remove " + f.name, "aria-label": "Remove " + f.name, onclick: function () {
          state.favorites = state.favorites.filter(function (x) { return x !== f; }); save(); renderGrid();
        } }, icon("x"))));
    });
    if (state.favorites.length > maxVisible) wrap.append(h("p", { class: "hint clipped-count" }, state.favorites.length - maxVisible + " more - resize to see them"));
    var form = linkForm(function (n, u) { state.favorites.push({ name: n, url: u }); save(); renderGrid(); }, false);
    form.hidden = true;
    var addBtn = h("button", { class: "tile add", type: "button", onclick: function () { form.hidden = !form.hidden; if (!form.hidden) form.querySelector("input").focus(); } }, icon("plus"), h("span", { class: "tile-name" }, "Add"));
    wrap.append(h("div", { class: "tile-wrap" }, addBtn));
    return [wrap, form];
  }

  function bookmarksBody(meta, size) {
    var out = [];
    var dl = h("datalist", { id: "groups" });
    state.bookmarks.forEach(function (g) { dl.append(h("option", { value: g.group })); });
    out.push(dl);
    var maxVisible = Math.max(1, Math.floor((size.h - 100) / 54) * Math.max(1, Math.floor(size.w / 180)));
    var shown = 0;
    var total = state.bookmarks.reduce(function (n, group) { return n + group.items.length; }, 0);
    state.bookmarks.forEach(function (g) {
      var items = g.items.slice(0, Math.max(0, maxVisible - shown));
      if (!items.length) return;
      var chips = h("div", { class: "chips" });
      items.forEach(function (b) {
        chips.append(h("span", { class: "chip-wrap" },
          h("a", { class: "chip site-chip", href: b.url, title: b.name, "aria-label": "Open " + b.name },
            siteIcon(b.name, b.url)),
          h("button", { class: "x", type: "button", title: "Remove " + b.name, "aria-label": "Remove " + b.name, onclick: function () {
            g.items = g.items.filter(function (x) { return x !== b; });
            state.bookmarks = state.bookmarks.filter(function (x) { return x.items.length; });
            save(); renderGrid();
          } }, icon("x"))));
      });
      shown += items.length;
      out.push(h("div", { class: "group" }, h("p", { class: "group-label" }, g.group), chips));
    });
    if (total > shown) out.push(h("p", { class: "hint clipped-count" }, total - shown + " more bookmarks - resize to see them"));
    out.push(linkForm(function (n, u, grp) {
      grp = grp || "Unsorted";
      var g = state.bookmarks.filter(function (x) { return x.group.toLowerCase() === grp.toLowerCase(); })[0];
      if (!g) { g = { group: grp, items: [] }; state.bookmarks.push(g); }
      g.items.push({ name: n, url: u }); save(); renderGrid();
    }, true));
    return out;
  }

  function tasksBody(meta, size) {
    var done = state.tasks.filter(function (t) { return t.done; }).length;
    var maxVisible = Math.max(1, Math.floor((size.h - 90) / 36));
    var remaining = Math.max(0, state.tasks.length - maxVisible);
    meta.textContent = state.tasks.length ? done + " of " + state.tasks.length + " done" + (remaining ? " · " + remaining + " more" : "") : "";
    var list = h("ul", { class: "tasks" });
    state.tasks.slice(0, maxVisible).forEach(function (t) {
      list.append(h("li", { class: "task" + (t.done ? " done" : "") },
        h("button", { class: "check", type: "button", "aria-pressed": String(t.done), "aria-label": (t.done ? "Mark not done: " : "Mark done: ") + t.text, onclick: function () { t.done = !t.done; save(); renderGrid(); } }, icon("check")),
        h("span", { class: "task-text" }, t.text),
        h("button", { class: "x", type: "button", title: "Delete task", "aria-label": "Delete task: " + t.text, onclick: function () {
          state.tasks = state.tasks.filter(function (x) { return x !== t; }); save(); renderGrid();
        } }, icon("x"))));
    });
    var input = h("input", { class: "field", placeholder: "Add a task", "aria-label": "New task", maxlength: "140" });
    var form = h("form", { class: "row", onsubmit: function (e) {
      e.preventDefault();
      var v = input.value.trim(); if (!v) return;
      state.tasks.push({ text: v, done: false }); save(); renderGrid();
      var again = $('[data-id="tasks"] input'); if (again) again.focus();
    } }, input, h("button", { class: "btn primary", type: "submit", "aria-label": "Add task" }, icon("plus")));
    var shown = state.tasks.length ? list : h("p", { class: "hint" }, "Nothing to do. Add the first task below.");
    return [shown, form];
  }

  function notesBody(meta) {
    var ta = h("textarea", { class: "field notes", placeholder: "Write anything. It saves as you type.", "aria-label": "Notes" });
    ta.value = state.notes;
    function count() { meta.textContent = ta.value.length ? ta.value.length + " characters" : ""; }
    var timer;
    ta.addEventListener("input", function () { state.notes = ta.value; count(); clearTimeout(timer); timer = setTimeout(save, 300); });
    ta.addEventListener("blur", function () { clearTimeout(timer); save(); });
    count();
    return [ta];
  }

  /* ---------- place, weather, map (Open-Meteo, no key needed) ---------- */
  var WX_TEXT = { 0: "Clear sky", 1: "Mostly clear", 2: "Partly cloudy", 3: "Overcast", 45: "Fog", 48: "Freezing fog",
    51: "Light drizzle", 53: "Drizzle", 55: "Heavy drizzle", 56: "Freezing drizzle", 57: "Freezing drizzle",
    61: "Light rain", 63: "Rain", 65: "Heavy rain", 66: "Freezing rain", 67: "Freezing rain",
    71: "Light snow", 73: "Snow", 75: "Heavy snow", 77: "Snow grains", 80: "Rain showers", 81: "Rain showers", 82: "Violent rain showers",
    85: "Snow showers", 86: "Heavy snow showers", 95: "Thunderstorm", 96: "Thunderstorm with hail", 99: "Thunderstorm with hail" };
  function deg(c) { return state.unit === "F" ? Math.round(c * 9 / 5 + 32) : Math.round(c); }
  function fmtHour(hr) { return state.hour12 ? ((hr % 12) || 12) + " " + (hr < 12 ? "AM" : "PM") : String(hr).padStart(2, "0") + ":00"; }

  async function geocode(place) {
    if (state.geo && state.geo.place === place) return state.geo;
    var parts = place.split(",");
    var base = parts[0].trim();
    var rest = parts.slice(1).join(",").trim().toLowerCase();
    var r = await fetch("https://geocoding-api.open-meteo.com/v1/search?name=" + encodeURIComponent(base) + "&count=5&language=en&format=json");
    if (!r.ok) throw new Error("lookup failed");
    var j = await r.json();
    if (!j.results || !j.results.length) throw new Error("not found");
    var pick = j.results[0];
    if (rest) {
      var m = j.results.filter(function (x) { return ((x.admin1 || "") + " " + (x.country || "")).toLowerCase().indexOf(rest) >= 0; })[0];
      if (m) pick = m;
    }
    state.geo = { place: place, lat: pick.latitude, lon: pick.longitude, label: [pick.name, pick.admin1].filter(Boolean).join(", ") };
    save();
    return state.geo;
  }

  async function getWeather(geo) {
    var key = geo.lat + "," + geo.lon;
    var cached = (await store.get("glasspane.wx"))["glasspane.wx"];
    if (cached && cached.key === key && Date.now() - cached.at < 15 * 60 * 1000) return cached.data;
    var url = "https://api.open-meteo.com/v1/forecast?latitude=" + geo.lat + "&longitude=" + geo.lon +
      "&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code&hourly=temperature_2m" +
      "&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=4";
    var r = await fetch(url);
    if (!r.ok) throw new Error("weather failed");
    var data = await r.json();
    store.set({ "glasspane.wx": { key: key, at: Date.now(), data: data } });
    return data;
  }

  function weatherBody() {
    var box = h("div", { class: "wx-layout" }, h("p", { class: "hint" }, "Loading weather"));
    (async function () {
      try {
        var geo = await geocode(state.place);
        var d = await getWeather(geo);
        var c = d.current;
        var now = c.time.slice(0, 13);
        var idx = Math.max(0, d.hourly.time.findIndex(function (t) { return t.slice(0, 13) >= now; }));
        var hours = h("div", { class: "wx-hours" });
        [0, 2, 4, 6, 8].forEach(function (off, i) {
          var t = d.hourly.time[idx + off]; if (!t) return;
          hours.append(h("div", {}, i === 0 ? "Now" : fmtHour(parseInt(t.slice(11, 13), 10)), h("b", {}, deg(d.hourly.temperature_2m[idx + off]) + "°")));
        });
        var days = h("div", { class: "wx-days" });
        for (var i = 1; i < d.daily.time.length; i++) {
          var wd = new Date(d.daily.time[i] + "T12:00:00").toLocaleDateString(undefined, { weekday: "short" });
          days.append(h("div", {}, h("span", {}, wd), h("span", {}, "High " + deg(d.daily.temperature_2m_max[i]) + "°  Low " + deg(d.daily.temperature_2m_min[i]) + "°")));
        }
        box.replaceChildren(
          h("div", { class: "wx-main" },
            h("div", {}, h("div", { class: "wx-temp" }, deg(c.temperature_2m) + "°" + state.unit), h("div", { class: "wx-cond" }, WX_TEXT[c.weather_code] || "Unknown"), h("div", { class: "meta" }, geo.label)),
            h("div", { class: "meta", style: "text-align:right" },
              h("div", {}, "High " + deg(d.daily.temperature_2m_max[0]) + "°  Low " + deg(d.daily.temperature_2m_min[0]) + "°"),
              h("div", {}, "Humidity " + c.relative_humidity_2m + "%"),
              h("div", {}, "Wind " + Math.round(c.wind_speed_10m) + " km/h"))),
          hours, days);
      } catch (e) {
        var msg = e && e.message === "not found" ? "No place found for \"" + state.place + "\". Change it in the Map card." : "Could not load the weather. Check your connection.";
        box.replaceChildren(h("p", { class: "hint" }, msg),
          h("button", { class: "btn", type: "button", onclick: function () { renderGrid(); } }, icon("refresh"), "Try again"));
      }
    })();
    return [box];
  }

  function mapBody() {
    var frame = h("div", { class: "map" }, h("div", { class: "empty hint" }, "Loading map"));
    var place = h("input", { class: "field", value: state.place, "aria-label": "Place", placeholder: "City, region", maxlength: "80" });
    place.addEventListener("change", function () {
      var v = place.value.trim();
      if (v && v !== state.place) { state.place = v; state.geo = null; save(); renderGrid(); }
    });
    var link = h("a", { class: "btn primary", href: "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(state.place) }, icon("ext"), "Open in Maps");
    (async function () {
      try {
        var g = await geocode(state.place);
        var dx = 0.07, dy = 0.045;
        var src = "https://www.openstreetmap.org/export/embed.html?bbox=" + [g.lon - dx, g.lat - dy, g.lon + dx, g.lat + dy].join("%2C") + "&layer=mapnik&marker=" + g.lat + "%2C" + g.lon;
        frame.replaceChildren(h("iframe", { src: src, title: "Map of " + g.label, loading: "lazy", referrerpolicy: "no-referrer" }));
      } catch (e) {
        frame.replaceChildren(h("div", { class: "empty hint" }, "No map for \"" + state.place + "\". Try a city name."));
      }
    })();
    return [frame, h("div", { class: "row" }, place), h("div", { class: "row" }, link),
      h("p", { class: "hint" }, "This place also sets the weather. Map tiles come from OpenStreetMap.")];
  }

  function clockBody() {
    return [h("div", {},
      h("h1", { class: "clock widget-clock", "aria-label": "Current time" }),
      h("p", { class: "date widget-date" }))];
  }

  function searchBody() {
    var input = h("input", { id: "q", type: "search", placeholder: "Search the web", autocomplete: "off", "aria-label": "Search the web" });
    var form = h("form", { class: "search", id: "searchForm", role: "search", onsubmit: submitSearch },
      h("span", { class: "search-icon", "aria-hidden": "true" }, icon("search")),
      input,
      h("span", { class: "kbd", "aria-hidden": "true" }, "/"));
    return [form];
  }

  function greetingBody() {
    var greeting = h("p", { class: "greet widget-greeting", "aria-live": "polite" });
    var input = h("input", { class: "field", type: "text", value: state.name, maxlength: "30", autocomplete: "given-name", placeholder: "Your name", "aria-label": "Your greeting name" });
    var form = h("form", { class: "greeting-name-form", onsubmit: function (e) {
      e.preventDefault();
      var name = input.value.trim();
      if (!name) { toast("Enter a name to personalize your greeting."); input.focus(); return; }
      state.name = name;
      state.welcomeSeen = true;
      save(); renderGrid();
    } },
      input,
      h("button", { class: "btn primary", type: "submit" }, "Save"),
      h("button", { class: "btn", type: "button", "aria-label": "Cancel name editing", onclick: function () { form.hidden = true; } }, icon("x")));
    form.hidden = true;
    var controls = editing ? [
      h("button", { class: "greeting-name-toggle", type: "button", onclick: function () {
        form.hidden = !form.hidden;
        if (!form.hidden) input.focus();
      } }, state.name ? "Change name" : "Add your name"),
      form
    ] : [];
    return [h("div", { class: "greeting-content" }, greeting, controls)];
  }

  function customTasksBody(widget, meta, size) {
    var done = widget.tasks.filter(function (task) { return task.done; }).length;
    var maxVisible = Math.max(1, Math.floor((size.h - 108) / 36));
    var remaining = Math.max(0, widget.tasks.length - maxVisible);
    meta.textContent = widget.tasks.length ? done + " of " + widget.tasks.length + " done" + (remaining ? " · " + remaining + " more" : "") : "";
    var list = h("ul", { class: "tasks" });
    widget.tasks.slice(0, maxVisible).forEach(function (task) {
      list.append(h("li", { class: "task" + (task.done ? " done" : "") },
        h("button", {
          class: "check", type: "button", "aria-pressed": String(task.done),
          "aria-label": (task.done ? "Mark not done: " : "Mark done: ") + task.text,
          onclick: function () { task.done = !task.done; save(); renderGrid(); }
        }, icon("check")),
        h("span", { class: "task-text" }, task.text),
        h("button", {
          class: "x", type: "button", title: "Delete task", "aria-label": "Delete task: " + task.text,
          onclick: function () { widget.tasks = widget.tasks.filter(function (item) { return item !== task; }); save(); renderGrid(); }
        }, icon("x"))));
    });
    var input = h("input", { class: "field", maxlength: "140", placeholder: "Add a task", "aria-label": "New task" });
    var form = h("form", { class: "row", onsubmit: function (e) {
      e.preventDefault();
      var text = input.value.trim().slice(0, 140);
      if (!text) return;
      if (widget.tasks.length >= 100) { toast("This task list already has 100 tasks."); return; }
      widget.tasks.push({ text: text, done: false });
      save(); renderGrid();
      var nextInput = $('[data-id="' + widget.id + '"] input');
      if (nextInput) nextInput.focus();
    } }, input, h("button", { class: "btn primary", type: "submit", "aria-label": "Add task" }, icon("plus")));
    return [widget.tasks.length ? list : h("p", { class: "hint" }, "Add your first task below."), form];
  }

  function customNotesBody(widget) {
    var content = h("textarea", { class: "field notes", maxlength: "3000", placeholder: "Write something...", "aria-label": widget.title });
    content.value = widget.content;
    var timer;
    content.addEventListener("input", function () {
      widget.content = content.value;
      clearTimeout(timer);
      timer = setTimeout(save, 300);
    });
    content.addEventListener("blur", function () { clearTimeout(timer); save(); });
    return [content];
  }

  function customSitesBody(widget, meta, size) {
    var tiles = h("div", { class: "tiles site-tiles" });
    var maxVisible = Math.max(1, Math.floor((size.w - 24) / 88) * Math.max(1, Math.floor((size.h - 130) / 92)));
    widget.sites.slice(0, maxVisible).forEach(function (site) {
      tiles.append(h("div", { class: "tile-wrap site-tile-wrap" },
        h("a", { class: "tile site-tile", href: site.url, title: site.name, "aria-label": "Open " + site.name },
          siteIcon(site.name, site.url)),
        h("button", {
          class: "x", type: "button", title: "Remove " + site.name, "aria-label": "Remove " + site.name,
          onclick: function () { widget.sites = widget.sites.filter(function (item) { return item !== site; }); save(); renderGrid(); }
        }, icon("x"))));
    });
    if (widget.sites.length > maxVisible) tiles.append(h("p", { class: "hint clipped-count" }, widget.sites.length - maxVisible + " more sites - resize to see them"));
    if (!widget.sites.length) tiles.append(h("p", { class: "hint" }, "Add your first site below."));
    var name = h("input", { class: "field", maxlength: "30", placeholder: "Site name", "aria-label": "Site name" });
    var url = h("input", { class: "field", type: "url", placeholder: "https://example.com", "aria-label": "Site address" });
    var form = h("form", { class: "row wrap site-add-form", onsubmit: function (e) {
      e.preventDefault();
      var safeUrl = normUrl(url.value);
      if (!name.value.trim() || !safeUrl) { toast("Add a site name and a valid web address."); return; }
      if (widget.sites.length >= 100) { toast("This site collection already has 100 sites."); return; }
      widget.sites.push({ name: name.value.trim().slice(0, 30), url: safeUrl });
      save(); renderGrid();
    } }, name, url, h("button", { class: "btn primary", type: "submit", "aria-label": "Add site" }, icon("plus")));
    meta.textContent = widget.sites.length ? widget.sites.length + (widget.sites.length === 1 ? " site" : " sites") : "";
    return [tiles, form];
  }

  function customShortcutsBody(widget, meta) {
    var list = h("div", { class: "shortcut-list", "aria-label": "Shortcut links" });
    widget.sites.forEach(function (site) {
      var showIcon = site.showIcon !== false;
      var displayIcon = showIcon
        ? siteIcon(site.name, site.url)
        : h("span", { class: "shortcut-letter-icon", "aria-hidden": "true" }, site.name.charAt(0).toUpperCase());
      if (showIcon) displayIcon.classList.add("shortcut-site-icon");
      list.append(h("span", { class: "shortcut-wrap" },
        h("a", { class: "shortcut-pill", href: site.url, target: "_blank", rel: "noopener noreferrer", title: site.url },
          displayIcon,
          h("span", { class: "shortcut-name" }, site.name)),
        editing ? h("button", {
          class: "shortcut-icon-toggle", type: "button", "aria-pressed": String(showIcon),
          "aria-label": (showIcon ? "Use text initial for " : "Use site icon for ") + site.name,
          title: showIcon ? "Use text initial" : "Use site icon",
          onclick: function () { site.showIcon = !showIcon; save(); renderGrid(); }
        }, icon("globe")) : null,
        h("button", {
          class: "x", type: "button", title: "Remove " + site.name, "aria-label": "Remove " + site.name,
          onclick: function () { widget.sites = widget.sites.filter(function (item) { return item !== site; }); save(); renderGrid(); }
        }, icon("x"))));
    });
    if (!widget.sites.length) list.append(h("p", { class: "hint shortcut-empty" }, "Add a shortcut to get started."));
    var name = h("input", { class: "field", maxlength: "30", placeholder: "Shortcut name", "aria-label": "Shortcut name" });
    var url = h("input", { class: "field", type: "text", inputmode: "url", placeholder: "example.com", "aria-label": "Shortcut address" });
    var form = h("form", { class: "row wrap site-add-form", onsubmit: function (e) {
      e.preventDefault();
      var safeUrl = normUrl(url.value);
      if (!name.value.trim() || !safeUrl) { toast("Add a shortcut name and a valid web address."); return; }
      if (widget.sites.length >= 100) { toast("This shortcut list already has 100 links."); return; }
      widget.sites.push({ name: name.value.trim().slice(0, 30), url: safeUrl });
      save(); renderGrid();
    } }, name, url, h("button", { class: "btn primary", type: "submit", "aria-label": "Add shortcut" }, icon("plus")));
    form.hidden = true;
    if (editing) {
      list.append(h("button", { class: "shortcut-pill shortcut-add", type: "button", onclick: function () {
        form.hidden = !form.hidden;
        if (!form.hidden) name.focus();
      } }, icon("plus"), h("span", {}, "Add")));
    }
    return [list, form];
  }

  var WIDGETS = {
    search: { title: "Search", description: "Search with your default engine", category: "Essentials", icon: "search", body: searchBody },
    clock: { title: "Time", description: "Live clock and date", category: "Essentials", icon: "clock", body: clockBody },
    greeting: { title: "Greeting", description: "A personal welcome", category: "Essentials", icon: "sparkle", body: greetingBody },
    favorites: { title: "Favorites", description: "Your favorite links", category: "Links", icon: "star", body: favoritesBody },
    bookmarks: { title: "Bookmarks", description: "Saved links by group", category: "Links", icon: "book", body: bookmarksBody },
    tasks: { title: "Tasks", description: "Tasks that expand with size", category: "Productivity", icon: "check", body: tasksBody, meta: true },
    notes: { title: "Notes", description: "A quick scratchpad", category: "Productivity", icon: "note", body: notesBody, meta: true },
    weather: { title: "Weather", description: "Local forecast", category: "Explore", icon: "cloud", body: weatherBody },
    map: { title: "Map", description: "Map for your saved place", category: "Explore", icon: "mapPin", body: mapBody }
  };
  var WIDGET_CATEGORIES = [
    { id: "Essentials", title: "Essentials" },
    { id: "Productivity", title: "Productivity" },
    { id: "Links", title: "Links" },
    { id: "Explore", title: "Explore" },
    { id: "Custom", title: "Custom" }
  ];
  function widgetCategories() {
    var categories = WIDGET_CATEGORIES.slice();
    customWidgets.forEach(function (widget) {
      if (!categories.some(function (category) { return category.id === widget.category; })) {
        categories.push({ id: widget.category, title: widget.category });
      }
    });
    return categories;
  }
  function registerCustomWidget(widget) {
    WIDGETS[widget.id] = {
      title: widget.title,
      description: widget.type === "sites" ? "A collection of sites" : widget.type === "shortcuts" ? "Quick links in a compact row" : widget.type === "tasks" ? "A personal checklist" : "A personal note",
      category: widget.category,
      icon: widget.type === "sites" || widget.type === "shortcuts" ? "globe" : widget.type === "tasks" ? "check" : "note",
      body: function (meta, size) {
        if (widget.type === "tasks") return customTasksBody(widget, meta, size);
        if (widget.type === "sites") return customSitesBody(widget, meta, size);
        if (widget.type === "shortcuts") return customShortcutsBody(widget, meta);
        return customNotesBody(widget);
      }
    };
  }
  customWidgets.forEach(registerCustomWidget);

  /* ---------- freeform dashboard ---------- */
  function visibleIds() { return state.order.filter(function (id) { return state.hidden.indexOf(id) < 0; }); }
  function move(id, dir) {
    var layers = visibleIds().sort(function (a, b) { return state.positions[a].z - state.positions[b].z; });
    var i = layers.indexOf(id), other = layers[i + dir];
    if (other == null) return;
    var z = state.positions[id].z;
    state.positions[id].z = state.positions[other].z;
    state.positions[other].z = z;
    save(); renderGrid();
  }
  function hideW(id) { if (state.hidden.indexOf(id) < 0) state.hidden.push(id); save(); renderGrid(); }
  function showW(id) {
    if (!state.positions[id]) state.positions[id] = findFreePosition(id);
    if (state.order.indexOf(id) < 0) {
      state.order.push(id);
    }
    state.hidden = state.hidden.filter(function (x) { return x !== id; });
    save(); renderGrid();
  }

  function defaultDimensions(id) {
    var gridWidth = $("#grid").clientWidth || window.innerWidth;
    var width = gridWidth < 640 ? gridWidth : Math.min(480, (gridWidth - 24) / 2);
    if (id === "search") return { w: Math.min(gridWidth, 640), h: 72 };
    if (id === "clock") return { w: Math.min(gridWidth, 520), h: 180 };
    if (id === "greeting") return { w: Math.min(gridWidth, 520), h: 72 };
    if (id === "favorites") return { w: width, h: 300 };
    if (id === "bookmarks") return { w: width, h: 300 };
    if (id === "tasks") return { w: width, h: 280 };
    if (id === "notes") return { w: width, h: 260 };
    return { w: width, h: 360 };
  }
  function findFreePosition(id, dimensions) {
    dimensions = dimensions || defaultDimensions(id);
    var gridWidth = $("#grid").clientWidth || window.innerWidth;
    var width = Math.max(2, Math.round(dimensions.w));
    var height = Math.max(2, Math.round(dimensions.h));
    var center = Math.max(0, Math.round((gridWidth - width) / 2));
    var right = Math.max(0, gridWidth - width);
    var left = Math.min(right, Math.round(width + 24));
    var columns = id === "search" || id === "clock" || id === "greeting" ? [center, 0, right] : [0, left, right, center];
    var xs = columns.filter(function (x, index) { return columns.indexOf(x) === index; });
    var occupied = visibleIds().filter(function (other) { return other !== id && state.positions[other]; }).map(function (other) { return state.positions[other]; });
    var bottom = occupied.reduce(function (max, p) { return Math.max(max, p.y + p.h); }, 0);
    var limit = bottom + height + 40;
    for (var y = 0; y <= limit; y += 20) {
      for (var i = 0; i < xs.length; i++) {
        var x = xs[i];
        var collision = occupied.some(function (p) {
          return x < p.x + p.w + 16 && x + width + 16 > p.x && y < p.y + p.h + 16 && y + height + 16 > p.y;
        });
        if (!collision) {
          var maxZ = occupied.reduce(function (max, p) { return Math.max(max, p.z || 0); }, 0);
          return { x: x, y: y, w: width, h: height, z: maxZ + 1 };
        }
      }
    }
    return { x: 0, y: limit + 20, w: width, h: height, z: occupied.length + 1 };
  }
  function applyCardPosition(id, card) {
    var p = state.positions[id];
    card.dataset.sizeW = String(Math.round(p.w));
    card.dataset.sizeH = String(Math.round(p.h));
    card.dataset.compact = String(p.w < 360 || p.h < 260);
    card.dataset.tiny = String(p.w < 110 || p.h < 70);
    card.style.left = p.x + "px";
    card.style.top = p.y + "px";
    card.style.width = p.w + "px";
    card.style.height = p.h + "px";
    card.style.zIndex = String(p.z);
  }
  function raiseCard(id, card) {
    var maxZ = visibleIds().reduce(function (max, other) {
      return Math.max(max, state.positions[other] ? state.positions[other].z : 0);
    }, 0);
    state.positions[id].z = maxZ + 1;
    card.style.zIndex = String(state.positions[id].z);
  }
  function updateGridHeight() {
    var bottom = visibleIds().reduce(function (max, id) {
      var p = state.positions[id];
      return p ? Math.max(max, p.y + p.h) : max;
    }, 0);
    $("#grid").style.height = Math.max(Math.max(320, window.innerHeight - 190), bottom + 32) + "px";
  }
  function bindResize(id, card, handle) {
    var startX = 0, startY = 0, startWidth = 0, startHeight = 0, active = false;
    handle.addEventListener("pointerdown", function (e) {
      e.preventDefault();
      e.stopPropagation();
      active = true;
      startX = e.clientX;
      startY = e.clientY;
      startWidth = state.positions[id].w;
      startHeight = state.positions[id].h;
      raiseCard(id, card);
      card.classList.add("resizing");
      handle.setPointerCapture(e.pointerId);
    });
    handle.addEventListener("pointermove", function (e) {
      if (!active) return;
      var p = state.positions[id];
      p.w = Math.max(2, Math.round(startWidth + e.clientX - startX));
      p.h = Math.max(2, Math.round(startHeight + e.clientY - startY));
      applyCardPosition(id, card);
      updateGridHeight();
    });
    function finishResize() {
      if (!active) return;
      active = false;
      card.classList.remove("resizing");
      save();
      renderGrid();
    }
    handle.addEventListener("pointerup", finishResize);
    handle.addEventListener("pointercancel", finishResize);
    handle.addEventListener("keydown", function (e) {
      if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].indexOf(e.key) < 0) return;
      e.preventDefault();
      var p = state.positions[id];
      if (e.key === "ArrowRight") p.w++;
      if (e.key === "ArrowLeft") p.w = Math.max(2, p.w - 1);
      if (e.key === "ArrowDown") p.h++;
      if (e.key === "ArrowUp") p.h = Math.max(2, p.h - 1);
      applyCardPosition(id, card);
      updateGridHeight();
      save();
      renderGrid();
      var resizedHandle = $('[data-id="' + id + '"] .resize-handle');
      if (resizedHandle) resizedHandle.focus();
    });
  }
  function bindDrag(id, card, grid) {
    var startX = 0, startY = 0, dragLeft = 0, dragTop = 0, dragging = false;
    card.addEventListener("pointerdown", function (e) {
      if (e.button !== 0 || e.isPrimary === false || !e.target.closest) return;
      if (e.target.closest("button, a, input, textarea, select, iframe, [contenteditable='true'], .resize-handle")) return;
      e.preventDefault();
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      dragLeft = state.positions[id].x;
      dragTop = state.positions[id].y;
      raiseCard(id, card);
      card.classList.add("dragging");
      card.setPointerCapture(e.pointerId);
    });
    card.addEventListener("pointermove", function (e) {
      if (!dragging) return;
      var p = state.positions[id];
      var maxX = Math.max(0, grid.clientWidth - p.w);
      p.x = Math.min(maxX, Math.max(0, dragLeft + e.clientX - startX));
      p.y = Math.max(0, dragTop + e.clientY - startY);
      applyCardPosition(id, card);
      updateGridHeight();
    });
    function finishDrag() {
      if (!dragging) return;
      dragging = false;
      card.classList.remove("dragging");
      save();
      updateGridHeight();
    }
    card.addEventListener("pointerup", finishDrag);
    card.addEventListener("pointercancel", finishDrag);
    card.addEventListener("keydown", function (e) {
      if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].indexOf(e.key) < 0) return;
      e.preventDefault();
      var p = state.positions[id];
      var maxX = Math.max(0, grid.clientWidth - p.w);
      p.x = Math.min(maxX, Math.max(0, p.x + (e.key === "ArrowRight" ? 10 : e.key === "ArrowLeft" ? -10 : 0)));
      p.y = Math.max(0, p.y + (e.key === "ArrowDown" ? 10 : e.key === "ArrowUp" ? -10 : 0));
      applyCardPosition(id, card);
      updateGridHeight();
      save();
    });
  }
  function renderGrid() {
    var grid = $("#grid");
    var scrollY = window.scrollY;
    grid.replaceChildren();
    grid.classList.toggle("editing", editing);
    var ids = visibleIds();
    ids.forEach(function (id) {
      var w = WIDGETS[id];
      var size = state.positions[id];
      var widgetSettings = getWidgetSettings(id);
      var meta = h("span", { class: "meta" });
      var tools = null;
      if (editing) {
        tools = h("div", { class: "card-tools" },
          h("button", { class: "tool widget-settings-tool", type: "button", title: "Widget settings", "aria-label": "Customize " + w.title, onclick: function () { openSheet(id); } }, icon("sliders")),
          h("button", { class: "tool", type: "button", title: "Send backward", "aria-label": "Send " + w.title + " backward", onclick: function () { move(id, -1); } }, icon("left")),
          h("button", { class: "tool", type: "button", title: "Bring forward", "aria-label": "Bring " + w.title + " forward", onclick: function () { move(id, 1); } }, icon("right")),
          h("button", { class: "tool", type: "button", title: "Hide", "aria-label": "Hide " + w.title, onclick: function () { hideW(id); } }, icon("eyeoff")));
      }
      var body = w.body(meta, size);
      var widgetStyle = "--widget-opacity:" + widgetSettings.opacity / 100 +
        ";--widget-font-scale:" + widgetSettings.fontSize / 15;
      if (widgetSettings.blur != null) widgetStyle += ";--widget-blur:" + widgetSettings.blur + "px";
      if (widgetSettings.fontFamily !== "default") widgetStyle += ";--widget-font-family:" + widgetFontFamilies[widgetSettings.fontFamily];
      if (widgetSettings.textColor) {
        widgetStyle += ";--widget-text-color:" + widgetSettings.textColor +
          ";--widget-text-muted:color-mix(in srgb, " + widgetSettings.textColor + " 72%, transparent)";
      }
      var card = h("section", {
        class: "card", "data-id": id, tabindex: editing ? "0" : null,
        "data-show-heading": String(widgetSettings.showHeading),
        "data-interactive": String(widgetSettings.interactive),
        "data-transparent": String(widgetSettings.transparent),
        style: widgetStyle,
        "aria-label": editing ? w.title + " widget. Drag to move or use arrow keys." : null
      },
        h("div", { class: "card-head" }, h("h2", {}, w.title), editing ? tools : meta),
        h("div", { class: "card-body" }, body));
      applyCardPosition(id, card);
      if (editing) {
        bindDrag(id, card, grid);
        var resizeHandle = h("button", { class: "resize-handle", type: "button", title: "Resize freely; minimum size 2px", "aria-label": "Resize " + w.title });
        bindResize(id, card, resizeHandle);
        card.append(resizeHandle);
      }
      grid.append(card);
    });
    updateGridHeight();
    $("#emptyDashboard").hidden = ids.length > 0;
    renderWidgetPanel();
    tick();
    window.scrollTo(0, scrollY);
  }

  function updateWelcomePreview() {
    var name = $("#welcomeName").value.trim();
    $("#welcomeNamePreview").textContent = name || "your name";
  }
  function openWelcome() {
    var welcome = $("#welcome");
    welcome.hidden = false;
    welcome.classList.remove("is-closing");
    welcome.removeAttribute("aria-hidden");
    $("#welcomePhrase").textContent = greetingPart(new Date()) + ",";
    updateWelcomePreview();
    $("#welcomeName").focus();
  }
  function finishWelcome(name) {
    var welcome = $("#welcome");
    if (welcome.hidden || welcome.classList.contains("is-closing")) return;
    if (name) state.name = name.trim().slice(0, 30);
    state.welcomeSeen = true;
    save();
    renderGrid();
    welcome.setAttribute("aria-hidden", "true");
    welcome.classList.add("is-closing");
    var searchInput = $("#q");
    (searchInput || $("#btnWidgets")).focus();
    setTimeout(function () { welcome.hidden = true; }, 850);
  }
  $("#welcomeName").addEventListener("input", updateWelcomePreview);
  $("#welcomeForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var name = $("#welcomeName").value.trim();
    if (!name) { $("#welcomeName").focus(); return; }
    finishWelcome(name);
  });
  $("#skipWelcome").addEventListener("click", function () { finishWelcome(""); });

  async function initializeFreeformLayout() {
    var changed = layoutNeedsSave;
    if (widgetMigration && (layoutMigration || savedOrder.length > 0) && state.order.indexOf("search") < 0) {
      state.order.unshift("search");
      changed = true;
    }
    var gridWidth = $("#grid").clientWidth || window.innerWidth;
    visibleIds().forEach(function (id) {
      if (state.positions[id]) {
        var maxX = Math.max(0, gridWidth - Math.min(state.positions[id].w, gridWidth));
        if (state.positions[id].x > maxX) {
          state.positions[id].x = maxX;
          changed = true;
        }
        return;
      }
      var dimensions = defaultDimensions(id);
      var old = legacySizes[id];
      if (positionMigration && old && typeof old === "object") {
        var oldWidth = Number(old.w) || 6;
        var oldHeight = Number(old.h) || 3;
        dimensions = id === "greeting" ? defaultDimensions(id) : {
          w: oldWidth >= 10 ? gridWidth : Math.min(gridWidth, Math.max(260, (gridWidth - 24) / 2)),
          h: Math.max(160, oldHeight * 104)
        };
      }
      state.positions[id] = findFreePosition(id, dimensions);
      changed = true;
    });
    state.layoutVersion = 3;
    delete state.sizes;
    if (changed) await save();
  }
  await initializeFreeformLayout();
  window.addEventListener("resize", function () {
    var width = $("#grid").clientWidth;
    visibleIds().forEach(function (id) {
      var p = state.positions[id];
      p.x = Math.min(p.x, Math.max(0, width - Math.min(p.w, width)));
    });
    renderGrid();
  });

  function customDeleteButton(id, title, className) {
    return h("button", {
      class: className, type: "button", title: "Permanently delete " + title,
      "aria-label": "Permanently delete custom widget " + title,
      onclick: function () { deleteCustomWidget(id); }
    }, icon("trash"));
  }

  function renderWidgetPanel() {
    var library = $("#widgetLibrary");
    var activeList = $("#activeWidgetList");
    var visible = visibleIds();
    var added = state.order.filter(function (id) { return knownWidgets.indexOf(id) >= 0; });
    library.replaceChildren();
    activeList.replaceChildren();
    $("#widgetCount").textContent = visible.length + " on canvas";
    $("#activeWidgetCount").textContent = String(added.length);
    widgetCategories().forEach(function (category) {
      var activeIds = added.filter(function (id) { return WIDGETS[id].category === category.id; });
      if (activeIds.length) {
        var activeGroup = h("div", { class: "sidebar-widget-group" }, h("h3", {}, category.title));
        activeIds.forEach(function (id) {
          var widget = WIDGETS[id];
          var isHidden = state.hidden.indexOf(id) >= 0;
          var focusButton = h("button", {
            class: "sidebar-widget-name", type: "button", "aria-label": (isHidden ? "Show " : "Focus ") + widget.title,
            onclick: function () {
              if (isHidden) showW(id);
              var card = $('[data-id="' + id + '"]');
              if (!card) return;
              raiseCard(id, card);
              save();
              setWidgetPanel(false);
              card.scrollIntoView({ behavior: "smooth", block: "center" });
            }
          }, h("span", { class: "sidebar-widget-mark", "aria-hidden": "true" }, icon(widget.icon)),
          h("span", { class: "sidebar-widget-copy" }, h("b", {}, widget.title), h("small", {}, isHidden ? "Hidden" : "On dashboard")));
          activeGroup.append(h("div", { class: "sidebar-widget-row" },
            focusButton,
            h("button", {
              class: "sidebar-widget-toggle", type: "button",
              "aria-label": (isHidden ? "Show " : "Remove ") + widget.title + (isHidden ? " on dashboard" : " from dashboard"),
              onclick: function () { if (isHidden) showW(id); else removeFromDashboard(id); }
            }, isHidden ? "Show" : "Remove"),
            id.indexOf("custom-") === 0 ? customDeleteButton(id, widget.title, "sidebar-widget-delete") : null));
        });
        activeList.append(activeGroup);
      }

      var groupIds = knownWidgets.filter(function (id) { return WIDGETS[id].category === category.id; });
      if (!groupIds.length) return;
      var libraryGroup = h("details", {
        class: "widget-group",
        open: category.id === "Essentials"
      }, h("summary", {}, category.title));
      groupIds.forEach(function (id) {
        var widget = WIDGETS[id];
        var isAdded = state.order.indexOf(id) >= 0;
        var isVisible = visible.indexOf(id) >= 0;
        var option = h("button", {
          class: "widget-option", type: "button", disabled: isAdded && isVisible,
          "aria-label": isVisible ? "Added: " + widget.title : (isAdded ? "Show " : "Add ") + widget.title,
          onclick: function () { showW(id); }
        },
        h("span", { class: "widget-mark", "aria-hidden": "true" }, icon(widget.icon)),
        h("span", { class: "widget-option-copy" }, h("b", {}, widget.title), h("small", {}, widget.description)),
        h("span", { class: "widget-option-action", "aria-hidden": "true" }, isVisible ? "On" : isAdded ? "Show" : "+"));
        libraryGroup.append(id.indexOf("custom-") === 0 && !isAdded
          ? h("div", { class: "widget-library-row" }, option, customDeleteButton(id, widget.title, "sidebar-widget-delete"))
          : option);
      });
      library.append(libraryGroup);
    });
    if (!added.length) activeList.append(h("p", { class: "sidebar-empty" }, "Nothing here yet. Start with a widget that works for you."));
  }

  function deleteCustomWidget(id) {
    var widget = customWidgets.filter(function (item) { return item.id === id; })[0];
    if (!widget || !window.confirm('Permanently delete "' + widget.title + '" and all its saved content?')) return;
    customWidgets = customWidgets.filter(function (item) { return item.id !== id; });
    knownWidgets = knownWidgets.filter(function (widgetId) { return widgetId !== id; });
    state.customWidgets = customWidgets;
    state.order = state.order.filter(function (widgetId) { return widgetId !== id; });
    state.hidden = state.hidden.filter(function (widgetId) { return widgetId !== id; });
    delete state.positions[id];
    delete state.widgetSettings[id];
    delete WIDGETS[id];
    save();
    renderGrid();
    $("#activeWidgetHeading").focus();
    toast("Custom widget permanently deleted.");
  }

  function removeFromDashboard(id) {
    if (knownWidgets.indexOf(id) < 0 || state.order.indexOf(id) < 0) return;
    state.order = state.order.filter(function (widgetId) { return widgetId !== id; });
    state.hidden = state.hidden.filter(function (widgetId) { return widgetId !== id; });
    save();
    renderGrid();
    $("#tabMyWidgets").focus();
    toast("Widget removed. You can add it again from Add widgets.");
  }

  var btnWidgets = $("#btnWidgets");
  function setWidgetView(view) {
    var showLibrary = view === "add";
    $("#activeWidgetPanel").hidden = showLibrary;
    $("#addWidgetPanel").hidden = !showLibrary;
    $("#tabMyWidgets").setAttribute("aria-pressed", String(!showLibrary));
    $("#tabAddWidgets").setAttribute("aria-pressed", String(showLibrary));
  }
  $("#tabMyWidgets").addEventListener("click", function () { setWidgetView("mine"); });
  $("#tabAddWidgets").addEventListener("click", function () { setWidgetView("add"); });
  setWidgetView("mine");
  function setWidgetPanel(open) {
    $("#widgetPanel").hidden = !open;
    $("#widgetScrim").hidden = !open;
    document.body.classList.toggle("widget-panel-open", open);
    btnWidgets.setAttribute("aria-expanded", String(open));
    btnWidgets.setAttribute("aria-label", open ? "Close dashboard sidebar" : "Open dashboard sidebar");
    btnWidgets.replaceChildren(icon(open ? "x" : "plus"));
  }
  btnWidgets.addEventListener("click", function () { setWidgetPanel($("#widgetPanel").hidden); });
  $("#widgetScrim").addEventListener("click", function () { setWidgetPanel(false); });
  setWidgetPanel(false);

  var btnEdit = $("#btnEdit");
  function syncEditBtn() {
    btnEdit.replaceChildren(icon("layout"), editing ? "Done" : "Edit layout");
    btnEdit.setAttribute("aria-pressed", String(editing));
  }
  btnEdit.addEventListener("click", function () {
    editing = !editing;
    syncEditBtn();
    renderGrid();
    setWidgetPanel(false);
  });
  $("#btnSettings").append(icon("sliders"), "Settings");

  function makeCustomWidgetId() {
    return "custom-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  }
  var customWidgetDialog = $("#customWidgetDialog");
  var customWidgetForm = $("#customWidgetForm");
  var customWidgetTypeDefaults = { tasks: "Productivity", notes: "Productivity", sites: "Links", shortcuts: "Links" };
  $("#btnCreateWidget").replaceChildren(icon("plus"), "Create a widget");
  function selectedCustomWidgetType() {
    var selected = $('input[name="customWidgetType"]:checked', customWidgetForm);
    return selected ? selected.value : "tasks";
  }
  function updateCustomWidgetType(previousType) {
    var type = selectedCustomWidgetType();
    var section = $("#customWidgetSection");
    if (previousType && section.value === customWidgetTypeDefaults[previousType]) {
      section.value = customWidgetTypeDefaults[type];
    }
    $("#customTaskFields").hidden = type !== "tasks";
    $("#customNoteFields").hidden = type !== "notes";
    $("#customSiteFields").hidden = type !== "sites" && type !== "shortcuts";
    $("#customSiteFirstLabel").innerHTML = type === "shortcuts"
      ? 'First shortcut <span>(optional)</span>'
      : 'First site <span>(optional)</span>';
    $("#customSiteName").placeholder = type === "shortcuts" ? "Shortcut name" : "Site name";
  }
  function refreshCustomWidgetSections() {
    var section = $("#customWidgetSection");
    var current = section.value;
    var categories = widgetCategories();
    section.replaceChildren();
    categories.forEach(function (category) {
      section.append(h("option", { value: category.id }, category.title));
    });
    section.append(h("option", { value: "__new__" }, "Create a new section..."));
    section.value = categories.some(function (category) { return category.id === current; }) ? current : customWidgetTypeDefaults[selectedCustomWidgetType()];
  }
  function updateCustomWidgetSectionInput() {
    var isNew = $("#customWidgetSection").value === "__new__";
    var input = $("#customWidgetNewSection");
    input.hidden = !isNew;
    input.required = isNew;
  }
  customWidgetForm.querySelectorAll('input[name="customWidgetType"]').forEach(function (radio) {
    radio.addEventListener("change", function () {
      var previousType = customWidgetForm.getAttribute("data-widget-type");
      updateCustomWidgetType(previousType);
      customWidgetForm.setAttribute("data-widget-type", selectedCustomWidgetType());
    });
  });
  $("#customWidgetSection").addEventListener("change", updateCustomWidgetSectionInput);
  ["tasks", "notes", "sites", "shortcuts"].forEach(function (type) {
    $("#" + type + "TypeIcon").append(icon(type === "tasks" ? "check" : type === "notes" ? "note" : "globe"));
  });
  $("#btnCreateWidget").addEventListener("click", function () {
    customWidgetForm.reset();
    refreshCustomWidgetSections();
    customWidgetForm.querySelector('input[name="customWidgetType"][value="tasks"]').checked = true;
    $("#customWidgetSection").value = customWidgetTypeDefaults.tasks;
    customWidgetForm.setAttribute("data-widget-type", "tasks");
    updateCustomWidgetType();
    updateCustomWidgetSectionInput();
    customWidgetDialog.showModal();
    $("#customWidgetTitle").focus();
  });
  function closeCustomWidgetDialog() {
    if (customWidgetDialog.open) customWidgetDialog.close();
  }
  $("#closeCustomWidgetDialog").addEventListener("click", closeCustomWidgetDialog);
  $("#cancelCreateWidget").addEventListener("click", closeCustomWidgetDialog);
  customWidgetDialog.addEventListener("close", function () { $("#btnCreateWidget").focus(); });
  customWidgetForm.addEventListener("submit", function (e) {
    e.preventDefault();
    var title = $("#customWidgetTitle").value.trim().slice(0, 32);
    if (!title) { toast("Give your widget a name."); $("#customWidgetTitle").focus(); return; }
    var type = selectedCustomWidgetType();
    var section = $("#customWidgetSection").value;
    if (section === "__new__") {
      section = $("#customWidgetNewSection").value.trim().slice(0, 24);
      if (!section) { toast("Give your new section a name."); $("#customWidgetNewSection").focus(); return; }
      var matchingCategory = widgetCategories().filter(function (category) { return category.id.toLowerCase() === section.toLowerCase(); })[0];
      if (matchingCategory) section = matchingCategory.id;
    }
    var initialTask = $("#customTaskSeed").value.trim().slice(0, 140);
    var noteContent = $("#customNoteContent").value.slice(0, 3000);
    var siteName = $("#customSiteName").value.trim().slice(0, 30);
    var siteUrl = $("#customSiteUrl").value.trim();
    var sites = [];
    if ((type === "sites" || type === "shortcuts") && (siteName || siteUrl)) {
      var safeUrl = normUrl(siteUrl);
      if (!siteName || !safeUrl) {
        toast("Add both a site name and a valid web address.");
        (siteName ? $("#customSiteUrl") : $("#customSiteName")).focus();
        return;
      }
      sites.push({ name: siteName, url: safeUrl });
    }
    var widget = {
      id: makeCustomWidgetId(),
      title: title,
      type: type,
      category: section || customWidgetTypeDefaults[type],
      content: type === "notes" ? noteContent : "",
      tasks: type === "tasks" && initialTask ? [{ text: initialTask, done: false }] : [],
      sites: type === "sites" || type === "shortcuts" ? sites : []
    };
    customWidgets.push(widget);
    knownWidgets.push(widget.id);
    state.customWidgets = customWidgets;
    registerCustomWidget(widget);
    state.order.push(widget.id);
    state.positions[widget.id] = findFreePosition(widget.id);
    save();
    renderGrid();
    closeCustomWidgetDialog();
    toast("Widget added to your dashboard.");
  });

  /* ---------- settings sheet ---------- */
  function seg(options, current, onPick) {
    var el = h("div", { class: "seg", role: "group" });
    options.forEach(function (o) {
      el.append(h("button", { type: "button", "aria-pressed": String(o[0] === current), onclick: function () { onPick(o[0]); } }, o[1]));
    });
    return el;
  }
  var openSettingsSections = {};
  var selectedWidgetAppearanceId = null;
  var lastFocus = null;
  function settingsSection(id, title, content, defaultOpen, nested) {
    var section = h("details", {
      class: "settings-group" + (nested ? " settings-subgroup" : ""),
      open: Object.prototype.hasOwnProperty.call(openSettingsSections, id) ? openSettingsSections[id] : defaultOpen
    }, h("summary", {}, title), h("div", { class: "settings-group-content" }, content));
    section.addEventListener("toggle", function () { openSettingsSections[id] = section.open; });
    return section;
  }
  function renderSheet() {
    var sheet = $("#sheet");
    sheet.replaceChildren();
    var nameIn = h("input", { class: "field", id: "settingsName", value: state.name, "aria-label": "Your name", placeholder: "Your name", maxlength: "30" });
    nameIn.addEventListener("input", function () { state.name = nameIn.value.trim(); save(); tick(); });

    var walls = h("div", { class: "walls" });
    Object.keys(WALLS).forEach(function (k) {
      walls.append(h("button", { class: "wall-chip", type: "button", "aria-label": WALLS[k].name + " wallpaper", "aria-pressed": String(!state.wallData && !state.wallVideo && state.wall === k),
        style: "background:" + WALLS[k].css, onclick: async function () {
          try {
            await GP.saveWallVideo(null);
            if (!await GP.saveWall(null)) throw new Error("Could not clear previous wallpaper");
            releaseWallVideoUrl();
            state.wall = k; state.wallData = null; state.wallVideo = false;
            save(); applyAppearance(); renderSheet();
          } catch (e) { toast("Could not switch wallpaper. Please try again."); }
        } }, h("span", {}, WALLS[k].name)));
    });
    var file = h("input", { type: "file", accept: "image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm", hidden: true });
    file.addEventListener("change", function () {
      var f = file.files && file.files[0]; if (!f) return;
      if (f.type.indexOf("video/") === 0) {
        (async function () {
          try {
            await GP.saveWallVideo(f);
            var cleared = await GP.saveWall(null);
            if (!cleared) throw new Error("Could not update wallpaper");
            releaseWallVideoUrl();
            wallVideoUrl = URL.createObjectURL(f);
            state.wallData = null; state.wallVideo = true;
            save(); applyAppearance(); renderSheet();
          } catch (e) { toast("That video could not be saved. Check available browser storage and try a smaller file."); }
        })();
        return;
      }
      if (f.type.indexOf("image/") !== 0) { toast("Choose a supported photo or MP4/WebM video."); return; }
      var fr = new FileReader();
      fr.onload = function () {
        var img = new Image();
        img.onload = async function () {
          var max = 1920, s = Math.min(1, max / Math.max(img.width, img.height));
          var c = document.createElement("canvas"); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
          var imageData = c.toDataURL("image/jpeg", 0.85);
          var ok = await GP.saveWall(imageData);
          if (!ok) { toast("That photo could not be saved. Try a smaller one."); return; }
          try { await GP.saveWallVideo(null); } catch (e) { toast("The photo is set, but the previous video could not be cleared."); }
          releaseWallVideoUrl();
          state.wallData = imageData; state.wallVideo = false;
          save();
          applyAppearance(); renderSheet();
        };
        img.onerror = function () { toast("That file could not be read as an image."); };
        img.src = fr.result;
      };
      fr.onerror = function () { toast("That file could not be read as an image."); };
      fr.readAsDataURL(f);
    });
    var blur = h("input", { type: "range", min: "4", max: "36", value: String(state.blur), "aria-label": "Glass blur" });
    var blurValue = h("output", { class: "range-value", for: "glassBlur" }, state.blur + "px");
    blur.addEventListener("input", function () { state.blur = +blur.value; blurValue.value = state.blur + "px"; save(); applyAppearance(); });
    blur.id = "glassBlur";
    var opacity = h("input", { type: "range", min: "25", max: "120", step: "5", value: String(state.glassOpacity), "aria-label": "Glass opacity" });
    var opacityValue = h("output", { class: "range-value", for: "glassOpacity" }, state.glassOpacity + "%");
    opacity.addEventListener("input", function () {
      state.glassOpacity = +opacity.value;
      opacityValue.value = state.glassOpacity + "%";
      save();
      applyAppearance();
    });
    opacity.id = "glassOpacity";

    var widgetSelector = h("select", { class: "field", id: "widgetAppearanceSelector", "aria-label": "Widget to customize" });
    knownWidgets.forEach(function (id) {
      widgetSelector.append(h("option", { value: id }, WIDGETS[id].title));
    });
    widgetSelector.value = selectedWidgetAppearanceId && knownWidgets.indexOf(selectedWidgetAppearanceId) >= 0
      ? selectedWidgetAppearanceId
      : state.order.filter(function (id) { return knownWidgets.indexOf(id) >= 0; })[0] || knownWidgets[0];
    var widgetBlur = h("input", { type: "range", min: "0", max: "36", step: "1", id: "widgetBlur", "aria-label": "Selected widget background blur" });
    var widgetBlurValue = h("output", { class: "range-value", for: "widgetBlur" });
    var widgetBlurReset = h("button", { class: "btn widget-setting-reset", type: "button", onclick: function () {
      getWidgetSettings(widgetSelector.value).blur = null;
      var card = $('[data-id="' + widgetSelector.value + '"]');
      if (card) card.style.removeProperty("--widget-blur");
      syncWidgetAppearanceControls();
      save();
    } }, "Use global");
    var widgetOpacity = h("input", { type: "range", min: "10", max: "100", step: "1", id: "widgetOpacity", "aria-label": "Selected widget opacity" });
    var widgetOpacityValue = h("output", { class: "range-value", for: "widgetOpacity" });
    var widgetFontSize = h("input", { type: "range", min: "10", max: "24", step: "1", id: "widgetFontSize", "aria-label": "Selected widget font size" });
    var widgetFontSizeValue = h("output", { class: "range-value", for: "widgetFontSize" });
    var widgetFontFamily = h("select", { class: "field", id: "widgetFontFamily", "aria-label": "Selected widget font family" },
      h("option", { value: "default" }, "Dashboard default"),
      h("option", { value: "system" }, "Arial"),
      h("option", { value: "modern" }, "Modern (Segoe UI)"),
      h("option", { value: "rounded" }, "Rounded (Trebuchet)"),
      h("option", { value: "serif" }, "Serif (Georgia)"),
      h("option", { value: "classic" }, "Classic (Times New Roman)"),
      h("option", { value: "mono" }, "Monospace (Cascadia Code)"),
      h("option", { value: "typewriter" }, "Typewriter (Courier New)"));
    var widgetTextColor = h("input", { type: "color", class: "widget-color-input", id: "widgetTextColor", "aria-label": "Selected widget text color" });
    var widgetTextColorReset = h("button", { class: "btn widget-setting-reset", type: "button", onclick: function () {
      getWidgetSettings(widgetSelector.value).textColor = null;
      var card = $('[data-id="' + widgetSelector.value + '"]');
      if (card) {
        card.style.removeProperty("--widget-text-color");
        card.style.removeProperty("--widget-text-muted");
      }
      syncWidgetAppearanceControls();
      save();
    } }, "Use default");
    var widgetHeading = h("input", { type: "checkbox", id: "widgetHeading", "aria-label": "Show widget heading" });
    var widgetInteractive = h("input", { type: "checkbox", id: "widgetInteractive", "aria-label": "Allow widget interactions outside edit layout" });
    var widgetTransparent = h("input", { type: "checkbox", id: "widgetTransparent", "aria-label": "Remove widget background" });
    var widgetBlurHint = h("p", { class: "hint" });
    function syncWidgetAppearanceControls() {
      var settings = getWidgetSettings(widgetSelector.value);
      var blurInherits = settings.blur == null;
      var textOnlyGreeting = widgetSelector.value === "greeting";
      widgetBlur.value = String(blurInherits ? state.blur : settings.blur);
      widgetBlurValue.value = widgetBlur.value + "px" + (blurInherits ? " global" : "");
      widgetBlur.disabled = textOnlyGreeting;
      widgetBlurReset.disabled = blurInherits || textOnlyGreeting;
      widgetOpacity.value = String(settings.opacity);
      widgetOpacityValue.value = settings.opacity + "%";
      widgetFontSize.value = String(settings.fontSize);
      widgetFontSizeValue.value = settings.fontSize + "px";
      widgetFontFamily.value = settings.fontFamily;
      widgetTextColor.value = settings.textColor || getComputedStyle(document.documentElement).getPropertyValue("--ink").trim() || "#f3f6fb";
      widgetTextColorReset.disabled = settings.textColor == null;
      widgetHeading.checked = settings.showHeading;
      widgetInteractive.checked = settings.interactive;
      widgetTransparent.checked = settings.transparent;
      widgetBlurHint.textContent = textOnlyGreeting
        ? "The greeting is text-only, so it has no glass background to blur."
        : "Background blur follows the global setting until changed here.";
    }
    widgetSelector.addEventListener("change", function () {
      selectedWidgetAppearanceId = widgetSelector.value;
      syncWidgetAppearanceControls();
    });
    widgetBlur.addEventListener("input", function () {
      getWidgetSettings(widgetSelector.value).blur = +widgetBlur.value;
      widgetBlurValue.value = widgetBlur.value + "px";
      var card = $('[data-id="' + widgetSelector.value + '"]');
      if (card) card.style.setProperty("--widget-blur", widgetBlur.value + "px");
      widgetBlurReset.disabled = false;
      save();
    });
    widgetOpacity.addEventListener("input", function () {
      var settings = getWidgetSettings(widgetSelector.value);
      settings.opacity = +widgetOpacity.value;
      widgetOpacityValue.value = settings.opacity + "%";
      var card = $('[data-id="' + widgetSelector.value + '"]');
      if (card) card.style.setProperty("--widget-opacity", String(settings.opacity / 100));
      save();
    });
    widgetFontSize.addEventListener("input", function () {
      var settings = getWidgetSettings(widgetSelector.value);
      settings.fontSize = +widgetFontSize.value;
      widgetFontSizeValue.value = settings.fontSize + "px";
      var card = $('[data-id="' + widgetSelector.value + '"]');
      if (card) card.style.setProperty("--widget-font-scale", String(settings.fontSize / 15));
      save();
    });
    widgetFontFamily.addEventListener("change", function () {
      var fontFamily = getWidgetSettings(widgetSelector.value).fontFamily = widgetFontFamily.value;
      var card = $('[data-id="' + widgetSelector.value + '"]');
      if (card && fontFamily === "default") card.style.removeProperty("--widget-font-family");
      else if (card) card.style.setProperty("--widget-font-family", widgetFontFamilies[fontFamily]);
      save();
    });
    widgetTextColor.addEventListener("input", function () {
      var textColor = getWidgetSettings(widgetSelector.value).textColor = widgetTextColor.value;
      var card = $('[data-id="' + widgetSelector.value + '"]');
      if (card) {
        card.style.setProperty("--widget-text-color", textColor);
        card.style.setProperty("--widget-text-muted", "color-mix(in srgb, " + textColor + " 72%, transparent)");
      }
      widgetTextColorReset.disabled = false;
      save();
    });
    widgetHeading.addEventListener("change", function () {
      getWidgetSettings(widgetSelector.value).showHeading = widgetHeading.checked;
      save();
      renderGrid();
    });
    widgetInteractive.addEventListener("change", function () {
      var settings = getWidgetSettings(widgetSelector.value);
      settings.interactive = widgetInteractive.checked;
      var card = $('[data-id="' + widgetSelector.value + '"]');
      if (card) card.dataset.interactive = String(settings.interactive);
      save();
    });
    widgetTransparent.addEventListener("change", function () {
      var settings = getWidgetSettings(widgetSelector.value);
      settings.transparent = widgetTransparent.checked;
      var card = $('[data-id="' + widgetSelector.value + '"]');
      if (card) card.dataset.transparent = String(settings.transparent);
      save();
    });
    syncWidgetAppearanceControls();

    var wl = h("div", { class: "sec" });
    knownWidgets.forEach(function (id) {
      var cb = h("input", { type: "checkbox", id: "w-" + id });
      cb.checked = visibleIds().indexOf(id) >= 0;
      cb.addEventListener("change", function () { if (cb.checked) showW(id); else hideW(id); });
      wl.append(h("label", { class: "check-row", for: "w-" + id }, cb, WIDGETS[id].title));
    });

    sheet.append(
      h("div", { class: "sheet-head" }, h("h2", {}, "Settings"), h("button", { class: "tool", type: "button", "aria-label": "Close settings", onclick: closeSheet }, icon("x"))),
      settingsSection("personalization", "Personalization", [
        h("div", { class: "sec" }, h("label", { class: "settings-control-label", for: "settingsName" }, "Greeting name"), nameIn),
        h("div", { class: "sec" }, h("span", { class: "settings-control-label" }, "Theme"), seg([["system", "System"], ["light", "Light"], ["dark", "Dark"]], state.theme, function (v) { state.theme = v; save(); applyAppearance(); renderSheet(); })),
        h("div", { class: "sec" }, h("span", { class: "settings-control-label" }, "Time format"), seg([["12", "12 hour"], ["24", "24 hour"]], state.hour12 ? "12" : "24", function (v) { state.hour12 = v === "12"; save(); tick(); renderGrid(); renderSheet(); })),
        h("div", { class: "sec" }, h("span", { class: "settings-control-label" }, "Temperature"), seg([["C", "Celsius"], ["F", "Fahrenheit"]], state.unit, function (v) { state.unit = v; save(); renderGrid(); renderSheet(); }))
      ], false),
      settingsSection("wallpaper", "Wallpaper", [
        walls,
        h("div", { class: "row" },
          h("button", { class: "btn", type: "button", onclick: function () { file.click(); } }, icon("plus"), "Upload photo/video"),
          state.wallData || state.wallVideo ? h("button", { class: "btn", type: "button", onclick: async function () {
            try {
              await GP.saveWallVideo(null);
              if (!await GP.saveWall(null)) throw new Error("Could not clear wallpaper");
              releaseWallVideoUrl();
              state.wallData = null; state.wallVideo = false;
              save(); applyAppearance(); renderSheet();
            } catch (e) { toast("Could not remove the wallpaper media. Please try again."); }
          } }, "Remove upload") : null),
        file,
        h("p", { class: "hint" }, "Photos are resized. MP4 and WebM videos loop silently as live wallpapers. Media stays in this browser only.")
      ], false),
      settingsSection("glass", "Glass", [
        h("div", { class: "sec" }, h("label", { class: "settings-control-label", for: "glassBlur" }, "Blur"), h("div", { class: "range-row" }, blur, blurValue)),
        h("div", { class: "sec" }, h("label", { class: "settings-control-label", for: "glassOpacity" }, "Opacity"), h("div", { class: "range-row" }, opacity, opacityValue))
      ], false),
      settingsSection("widgetAppearance", "Widget appearance", [
        h("label", { class: "widget-appearance-label", for: "widgetAppearanceSelector" }, "Select widget"),
        widgetSelector,
        settingsSection("widgetSurface", "Surface", [
          h("label", { class: "widget-appearance-label", for: "widgetBlur" }, "Background blur"),
          h("div", { class: "range-row" }, widgetBlur, widgetBlurValue, widgetBlurReset),
          h("label", { class: "widget-appearance-label", for: "widgetOpacity" }, "Widget opacity"),
          h("div", { class: "range-row" }, widgetOpacity, widgetOpacityValue),
          h("label", { class: "check-row" }, widgetTransparent, "Remove glass background"),
          widgetBlurHint
        ], true, true),
        settingsSection("widgetTypography", "Text & typography", [
          h("label", { class: "widget-appearance-label", for: "widgetFontFamily" }, "Font style"),
          widgetFontFamily,
          h("label", { class: "widget-appearance-label", for: "widgetFontSize" }, "Font size"),
          h("div", { class: "range-row" }, widgetFontSize, widgetFontSizeValue),
          h("label", { class: "widget-appearance-label", for: "widgetTextColor" }, "Text color"),
          h("div", { class: "range-row widget-color-row" }, widgetTextColor, widgetTextColorReset),
          h("label", { class: "check-row" }, widgetHeading, "Show widget heading")
        ], false, true),
        settingsSection("widgetInteraction", "Interaction", [
          h("label", { class: "check-row" }, widgetInteractive, "Allow clicks and controls outside Edit layout")
        ], false, true),
        h("p", { class: "hint" }, "Widget appearance settings are saved individually.")
      ], false),
      settingsSection("widgets", "Widgets", [
        wl,
        h("button", { class: "btn", type: "button", onclick: function () { state.order = []; state.hidden = []; state.positions = {}; save(); renderGrid(); renderSheet(); } }, "Clear dashboard")
      ], false)
    );
  }
  function openSheet(widgetId) {
    if (widgetId && knownWidgets.indexOf(widgetId) >= 0) {
      selectedWidgetAppearanceId = widgetId;
      openSettingsSections.widgetAppearance = true;
    }
    lastFocus = document.activeElement;
    renderSheet();
    $("#sheet").hidden = false;
    $("#scrim").hidden = false;
    var c = $("#sheet .tool");
    if (c) c.focus();
  }
  function closeSheet() { $("#sheet").hidden = true; $("#scrim").hidden = true; if (lastFocus && lastFocus.focus) lastFocus.focus(); }
  $("#btnSettings").addEventListener("click", openSheet);
  $("#scrim").addEventListener("click", closeSheet);

  /* ---------- boot ---------- */
  applyAppearance();
  syncEditBtn();
  tick();
  setInterval(tick, 1000);
  renderGrid();
  tick();
  if (!state.welcomeSeen && !state.name) openWelcome();
  else {
    if (!state.welcomeSeen) { state.welcomeSeen = true; save(); }
    var searchInput = $("#q");
    if (searchInput) searchInput.focus();
  }
})();
