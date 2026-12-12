(async function () {
  "use strict";
  var GP = window.GP, $ = GP.$;

  var state = await GP.loadState();
  GP.applyTheme(state.theme);

  var tab = null;
  try {
    if (typeof chrome !== "undefined" && chrome.tabs && chrome.tabs.query) {
      var tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      tab = tabs && tabs[0];
    }
  } catch (e) {}

  var url = tab ? GP.normUrl(tab.url || "") : null;
  var msg = $("#msg"), form = $("#form");
  if (!url || !/^https?:/i.test(tab.url || "")) {
    msg.textContent = "This page can't be added. Open a regular website and try again.";
    msg.hidden = false;
    return;
  }

  var title = (tab.title || new URL(url).hostname.replace(/^www\./, "")).trim().slice(0, 30);
  $("#name").value = title;
  $("#addr").textContent = url;
  form.hidden = false;

  var dest = "fav";
  function setDest(d) {
    dest = d;
    $("#toFav").setAttribute("aria-pressed", String(d === "fav"));
    $("#toBm").setAttribute("aria-pressed", String(d === "bm"));
    $("#groupRow").hidden = d !== "bm";
  }
  $("#toFav").addEventListener("click", function () { setDest("fav"); });
  $("#toBm").addEventListener("click", function () { setDest("bm"); $("#group").focus(); });

  var dl = $("#groups");
  state.bookmarks.forEach(function (g) { var o = document.createElement("option"); o.value = g.group; dl.append(o); });

  form.addEventListener("submit", async function (e) {
    e.preventDefault();
    var name = $("#name").value.trim() || title;
    var fresh = await GP.loadState(); /* re-read so nothing added in the meantime is lost */
    if (dest === "fav") {
      fresh.favorites.push({ name: name, url: url });
    } else {
      var grp = $("#group").value.trim() || "Unsorted";
      var g = fresh.bookmarks.filter(function (x) { return x.group.toLowerCase() === grp.toLowerCase(); })[0];
      if (!g) { g = { group: grp, items: [] }; fresh.bookmarks.push(g); }
      g.items.push({ name: name, url: url });
    }
    var ok = await GP.saveState(fresh);
    form.hidden = true;
    msg.textContent = ok ? "Added to " + (dest === "fav" ? "Favorites" : "Bookmarks") + "." : "Could not save. Storage may be full.";
    msg.hidden = false;
    if (ok) setTimeout(function () { window.close(); }, 900);
  });
})();
