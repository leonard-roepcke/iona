/*!
 * Moss & Night v2.0.0 — behaviors for the components in moss-night.css / core.css.
 * https://github.com/leonard-roepcke/website-style-library · MIT
 *
 * Load once per page, in <head>, WITHOUT defer/async:
 *   <script src=".../dist/moss-night.js"></script>
 * It sets day/night before first paint (no flash), then initialises components when the
 * DOM is ready and keeps watching for elements added later (React, Vue, Svelte, htmx…).
 * Public API: window.MN  (see docs/javascript.md)
 */
(function () {
  "use strict";
  if (window.MN && window.MN.version) return;

  var doc = document, root = doc.documentElement;
  var $$ = function (sel, el) { return Array.prototype.slice.call((el || doc).querySelectorAll(sel)); };
  var rmq = window.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : null;
  var reduced = function () { return !!(rmq && rmq.matches); };
  var emit = function (el, name, detail) { el.dispatchEvent(new CustomEvent(name, { bubbles: true, detail: detail || {} })); };
  var uid = function (p) { return (p || "mn") + "-" + Math.random().toString(36).slice(2, 9); };
  var resolve = function (t) { return typeof t === "string" ? doc.querySelector(t) : t; };
  function addToken(el, attr, id) { var v = (el.getAttribute(attr) || "").split(/\s+/).filter(Boolean); if (v.indexOf(id) < 0) v.push(id); el.setAttribute(attr, v.join(" ")); }
  function removeToken(el, attr, id) { var v = (el.getAttribute(attr) || "").split(/\s+/).filter(function (x) { return x && x !== id; }); if (v.length) el.setAttribute(attr, v.join(" ")); else el.removeAttribute(attr); }

  /* ------------------------------------------------------------------ screen-reader announcements */
  var liveEl = null;
  function announce(msg, assertive) {
    if (!doc.body) return;
    if (!liveEl) {
      liveEl = doc.createElement("div"); liveEl.className = "mn-sr-only"; liveEl.setAttribute("aria-live", "polite"); liveEl.setAttribute("aria-atomic", "true");
      doc.body.appendChild(liveEl);
    }
    liveEl.setAttribute("aria-live", assertive ? "assertive" : "polite");
    liveEl.textContent = "";
    setTimeout(function () { liveEl.textContent = msg; }, 60);
  }

  /* ------------------------------------------------------------------ icons */
  /* ------------------------------------------------------------------ icons */
  var I = {
    home: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    chart: "M4 20V11M10 20V4M16 20v-6M2 20h20",
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.3a6.5 6.5 0 0 1 3.5 5.7"/>',
    settings: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    plus: "M12 5v14M5 12h14",
    minus: "M5 12h14",
    check: "M5 12.5l4.5 4.5L19 7.5",
    x: "M6 6l12 12M18 6 6 18",
    "chevron-right": "m9 6 6 6-6 6",
    "chevron-left": "m15 6-6 6 6 6",
    "chevron-down": "m6 9 6 6 6-6",
    "chevron-up": "m6 15 6-6 6 6",
    "arrow-right": "M5 12h14M13 6l6 6-6 6",
    "arrow-left": "M19 12H5M11 6l-6 6 6 6",
    "arrow-up-right": "M7 17 17 7M8 7h9v9",
    menu: "M4 7h16M4 12h16M4 17h16",
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: "M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z",
    bell: "M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4",
    upload: "M12 16V4M7 9l5-5 5 5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3",
    download: "M12 4v12M7 11l5 5 5-5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3",
    file: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5",
    folder: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
    trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13M9 7V4h6v3",
    edit: "M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17zM14 7l3 3",
    more: '<circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/>',
    logout: "M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 8l-4 4 4 4M6 12h10",
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
    card: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>',
    receipt: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
    star: "M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z",
    heart: "M12 20s-7-4.4-9.3-8.8A5.2 5.2 0 0 1 12 5.6a5.2 5.2 0 0 1 9.3 5.6C19 15.6 12 20 12 20z",
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    filter: "M3 5h18l-7 8v6l-4 2v-8z",
    external: "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5",
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    alert: "M12 3 2 20h20zM12 10v4M12 17h.01",
    "check-circle": '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 3 3 5-6"/>',
    leaf: "M5 19C5 11 10 5 20 4c0 10-6 15-15 15zM5 19l8-8",
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    list: "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01",
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    zap: "M13 2 4 14h7l-1 8 9-12h-7z",
    shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
    book: "M4 19V5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2 2 2 0 0 0 2 2h13",
    inbox: "M3 13h5l1 3h6l1-3h5M5 5h14l2 8v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-5z",
    sparkle: "M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6",
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
    phone: '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/>',
    laptop: '<rect x="4" y="4" width="16" height="11" rx="1.5"/><path d="M2 19h20"/>',
    code: "m8 8-5 4 5 4M16 8l5 4-5 4M14 4l-4 16",
    layers: "m12 3 9 5-9 5-9-5zM3 13l9 5 9-5",
    dumbbell: "M6 7v10M3 9v6M18 7v10M21 9v6M6 12h12",
    coffee: "M4 8h13v5a6 6 0 0 1-6 6h-1a6 6 0 0 1-6-6zM17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 2v3M12 2v3",
    refresh: "M20 11a8 8 0 0 0-14.5-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.5 4.5L20 16M20 20v-4h-4"
  };
  function iconSVG(name, cls) {
    var d = I[name]; if (!d) return "";
    var inner = d.charAt(0) === "<" ? d : '<path d="' + d + '"/>';
    return '<svg class="mn-icon' + (cls ? " " + cls : "") + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + inner + "</svg>";
  }
  function initIcon(el) {
    var name = el.getAttribute("data-mn-icon");
    if (el.getAttribute("data-mn-icon-done") === name) return;
    if (!I[name] && window.console) console.warn("[moss-night] unknown icon:", name);
    el.innerHTML = iconSVG(name);
    el.setAttribute("data-mn-icon-done", name);
    if (el.hasAttribute("aria-label")) el.setAttribute("role", "img"); else el.setAttribute("aria-hidden", "true");
  }

  /* ------------------------------------------------------------------ theme (runs immediately: no flash) */
  var THEME_KEY = "mn-theme";
  var mq = window.matchMedia ? matchMedia("(prefers-color-scheme: dark)") : null;
  function storedTheme() { try { return localStorage.getItem(THEME_KEY); } catch (e) { return null; } }
  function isDark() { var t = root.getAttribute("data-theme"); return t ? t === "dark" : !!(mq && mq.matches); }
  function syncToggles() {
    $$("[data-mn-theme-toggle]").forEach(function (t) {
      if (t.tagName === "INPUT") t.checked = isDark(); else t.setAttribute("aria-pressed", String(isDark()));
    });
  }
  function applyTheme(mode) { if (mode === "dark" || mode === "light") root.setAttribute("data-theme", mode); else root.removeAttribute("data-theme"); }
  function setTheme(mode) {
    mode = mode === "dark" || mode === "light" ? mode : "auto";
    applyTheme(mode);
    try { localStorage.setItem(THEME_KEY, mode); } catch (e) {}
    syncToggles(); emit(root, "mn:theme", { theme: isDark() ? "dark" : "light", mode: mode });
  }
  // A theme forced in the HTML (<html data-theme="light">, e.g. a brand without dark mode) is respected.
  if (!root.hasAttribute("data-theme")) applyTheme(storedTheme());
  if (mq && mq.addEventListener) mq.addEventListener("change", function () { syncToggles(); emit(root, "mn:theme", { theme: isDark() ? "dark" : "light", mode: "auto" }); });
  window.addEventListener("storage", function (e) { if (e.key === THEME_KEY) { applyTheme(e.newValue); syncToggles(); } });
  function initThemeToggle(t) {
    if (t.tagName === "INPUT") {
      if (!t.getAttribute("role")) t.setAttribute("role", "switch");
      t.checked = isDark();
      t.addEventListener("change", function () { setTheme(t.checked ? "dark" : "light"); });
    } else {
      if (t.tagName === "BUTTON" && !t.getAttribute("type")) t.type = "button";
      t.setAttribute("aria-pressed", String(isDark()));
      t.addEventListener("click", function () { setTheme(isDark() ? "light" : "dark"); });
    }
  }

  /* ------------------------------------------------------------------ tabs */
  function initTabs(box) {
    var list = box.querySelector(".mn-tabs__list"); if (!list) return;
    if (!list.getAttribute("role")) list.setAttribute("role", "tablist");
    var tabs = $$('[role="tab"]', list);
    var ind = list.querySelector(".mn-tabs__ind");
    if (!ind) { ind = doc.createElement("span"); ind.className = "mn-tabs__ind"; ind.setAttribute("aria-hidden", "true"); list.appendChild(ind); }
    function panelOf(t) { var id = t.getAttribute("aria-controls"); return id ? doc.getElementById(id) : null; }
    function move() { var t = list.querySelector('[aria-selected="true"]') || tabs[0]; if (!t) return; ind.style.width = t.offsetWidth + "px"; ind.style.transform = "translateX(" + t.offsetLeft + "px)"; }
    function select(t, focus) {
      tabs.forEach(function (x) {
        var on = x === t; x.setAttribute("aria-selected", String(on)); x.tabIndex = on ? 0 : -1;
        var p = panelOf(x); if (p) p.hidden = !on;
      });
      if (focus) t.focus(); move(); emit(box, "mn:tab", { tab: t, index: tabs.indexOf(t) });
    }
    tabs.forEach(function (t) {
      if (t.tagName === "BUTTON" && !t.getAttribute("type")) t.type = "button";
      if (!t.id) t.id = uid("mn-tab");
      var p = panelOf(t);
      if (p) {
        p.setAttribute("role", "tabpanel"); p.setAttribute("aria-labelledby", t.id);
        if (!p.hasAttribute("tabindex")) p.tabIndex = 0;
        p.classList.add("mn-tabs__panel");
      }
      t.addEventListener("click", function () { select(t); });
      t.addEventListener("keydown", function (e) {
        var i = tabs.indexOf(t), n = null;
        if (e.key === "ArrowRight") n = tabs[(i + 1) % tabs.length];
        else if (e.key === "ArrowLeft") n = tabs[(i - 1 + tabs.length) % tabs.length];
        else if (e.key === "Home") n = tabs[0]; else if (e.key === "End") n = tabs[tabs.length - 1];
        if (n) { e.preventDefault(); select(n, true); }
      });
    });
    select(list.querySelector('[aria-selected="true"]') || tabs[0]);
    if (window.ResizeObserver) new ResizeObserver(move).observe(list);
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(move);
  }

  /* ------------------------------------------------------------------ dialogs */
  function openDialog(target) {
    var d = resolve(target); if (!d || d.open) return;
    d._mnOpener = doc.activeElement;
    if (typeof d.showModal === "function") d.showModal(); else d.setAttribute("open", "");
    root.classList.add("mn-no-scroll"); emit(d, "mn:open");
  }
  function closeDialog(target, value) {
    var d = resolve(target); if (!d) return;
    if (typeof d.close === "function") { if (d.open) d.close(value); }
    else { d.removeAttribute("open"); d.dispatchEvent(new Event("close")); }
  }
  function initDialog(d) {
    if (!d.hasAttribute("aria-labelledby") && !d.hasAttribute("aria-label")) {
      var h = d.querySelector("h1, h2, h3"); if (h) { if (!h.id) h.id = uid("mn-dlg"); d.setAttribute("aria-labelledby", h.id); }
    }
    var persistent = d.hasAttribute("data-mn-persistent"); // no backdrop / Escape close (e.g. unsaved form)
    d.addEventListener("cancel", function (e) { if (persistent) e.preventDefault(); });
    d.addEventListener("close", function () {
      if (!doc.querySelector("dialog.mn-modal[open], dialog.mn-drawer[open]")) root.classList.remove("mn-no-scroll");
      var o = d._mnOpener; d._mnOpener = null;
      if (o && o.focus && doc.contains(o) && (doc.activeElement === doc.body || !doc.activeElement)) o.focus();
      emit(d, "mn:close", { value: d.returnValue });
    });
    // Only a press that STARTS and ends on the backdrop closes — dragging a text selection out of the box doesn't.
    var downOnBackdrop = false;
    d.addEventListener("pointerdown", function (e) { downOnBackdrop = e.target === d; });
    d.addEventListener("click", function (e) {
      if (e.target === d && downOnBackdrop && !persistent) closeDialog(d, "backdrop");
      downOnBackdrop = false;
      if (d.classList.contains("mn-drawer") && e.target.closest("a[href]")) closeDialog(d);
    });
  }

  /* ------------------------------------------------------------------ menus + popovers */
  function closeMenus(except, restoreFocus) {
    $$(".mn-menu.is-open").forEach(function (m) { if (m !== except && m._mn) m._mn.close(restoreFocus && m.contains(doc.activeElement)); });
  }
  function initMenu(m) {
    var b = m.querySelector("[data-mn-menu-trigger]") || m.querySelector(":scope > button, :scope > [role=button], :scope > a") || m.querySelector("button");
    if (!b) return;
    var list = m.querySelector(".mn-menu__list"), panel = list || m.querySelector(".mn-popover");
    if (!panel) return;
    if (b.tagName === "BUTTON" && !b.getAttribute("type")) b.type = "button";
    if (!panel.id) panel.id = uid("mn-menu");
    b.setAttribute("aria-controls", panel.id); b.setAttribute("aria-expanded", "false");
    var items = function () { return list ? $$(".mn-menu__item:not([disabled]):not([aria-disabled='true'])", list) : []; };
    if (list) {
      b.setAttribute("aria-haspopup", "menu");
      if (!list.getAttribute("role")) list.setAttribute("role", "menu");
      if (!list.hasAttribute("aria-labelledby")) { if (!b.id) b.id = uid("mn-mbtn"); list.setAttribute("aria-labelledby", b.id); }
      $$(".mn-menu__item", list).forEach(function (i) { if (!i.getAttribute("role")) i.setAttribute("role", "menuitem"); i.tabIndex = -1; });
      $$(".mn-menu__sep", list).forEach(function (s) { s.setAttribute("role", "separator"); });
      $$(".mn-menu__head", list).forEach(function (s) { s.setAttribute("role", "presentation"); });
    }
    function open(focus) {
      closeMenus(m);
      m.classList.add("is-open"); b.setAttribute("aria-expanded", "true");
      var it = items();
      if (focus === "first" && it[0]) it[0].focus();
      else if (focus === "last" && it.length) it[it.length - 1].focus();
      else if (!list && focus) { var f = panel.querySelector("input, select, textarea, button, a[href], [tabindex]:not([tabindex='-1'])"); if (f) f.focus(); }
    }
    function close(returnFocus) {
      if (!m.classList.contains("is-open")) return;
      m.classList.remove("is-open"); b.setAttribute("aria-expanded", "false");
      if (returnFocus) b.focus();
    }
    m._mn = { open: open, close: close };
    b.addEventListener("click", function (e) {
      e.stopPropagation();
      if (m.classList.contains("is-open")) close(false);
      else open(e.detail === 0 ? "first" : null); // e.detail 0 = keyboard activation
    });
    b.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown") { e.preventDefault(); open("first"); }
      else if (e.key === "ArrowUp") { e.preventDefault(); open("last"); }
    });
    m.addEventListener("keydown", function (e) {
      var it = items(), i = it.indexOf(doc.activeElement);
      if (e.key === "Escape" && m.classList.contains("is-open")) { e.stopPropagation(); close(true); }
      else if (i < 0) return;
      else if (e.key === "ArrowDown") { e.preventDefault(); it[(i + 1) % it.length].focus(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); it[(i - 1 + it.length) % it.length].focus(); }
      else if (e.key === "Home") { e.preventDefault(); it[0].focus(); }
      else if (e.key === "End") { e.preventDefault(); it[it.length - 1].focus(); }
      else if (e.key === "Tab") close(false);
    });
    m.addEventListener("focusout", function (e) { if (e.relatedTarget && !m.contains(e.relatedTarget)) close(false); });
    if (list) list.addEventListener("click", function (e) { if (e.target.closest(".mn-menu__item")) close(true); });
  }
  doc.addEventListener("click", function (e) { if (!e.target.closest(".mn-menu")) closeMenus(); });

  /* ------------------------------------------------------------------ toasts */
  function toastBox() {
    var box = doc.querySelector(".mn-toasts");
    if (!box) { box = doc.createElement("div"); box.className = "mn-toasts"; box.setAttribute("role", "status"); box.setAttribute("aria-live", "polite"); doc.body.appendChild(box); }
    var bar = doc.querySelector(".mn-bottombar"), off = 0;
    if (bar && getComputedStyle(bar).display !== "none" && getComputedStyle(bar).position === "fixed") off = bar.offsetHeight + 12;
    box.style.setProperty("--mn-toast-offset", off + "px");
    return box;
  }
  function toast(msg, opts) {
    opts = opts || {};
    if (!doc.body) { doc.addEventListener("DOMContentLoaded", function () { toast(msg, opts); }); return { close: function () {}, el: null }; }
    var t = doc.createElement("div");
    t.className = "mn-toast" + (opts.type ? " mn-toast--" + opts.type : "");
    if (opts.type === "danger") t.setAttribute("role", "alert");
    var dot = doc.createElement("span"); dot.className = "mn-toast__dot"; dot.setAttribute("aria-hidden", "true");
    var m = doc.createElement("span"); m.className = "mn-toast__msg"; m.textContent = msg;
    t.appendChild(dot); t.appendChild(m);
    var timer = null, left = 0, started = 0;
    var close = function () {
      clearTimeout(timer); if (!t.parentNode) return;
      if (t.contains(doc.activeElement)) { var f = doc.querySelector("main") || doc.body; if (f !== doc.body && !f.hasAttribute("tabindex")) f.setAttribute("tabindex", "-1"); f.focus({ preventScroll: true }); }
      t.classList.add("is-leaving"); setTimeout(function () { t.remove(); }, reduced() ? 0 : 160);
    };
    var run = function () { if (left > 0) { started = Date.now(); timer = setTimeout(close, left); } };
    var pause = function () { if (timer) { clearTimeout(timer); timer = null; left -= Date.now() - started; } };
    if (opts.action) {
      var a = doc.createElement("button"); a.type = "button"; a.className = "mn-toast__action"; a.textContent = opts.action;
      a.addEventListener("click", function () { if (opts.onAction) opts.onAction(); close(); }); t.appendChild(a);
    }
    var x = doc.createElement("button"); x.type = "button"; x.className = "mn-toast__close"; x.setAttribute("aria-label", "Dismiss notification"); x.innerHTML = iconSVG("x");
    x.addEventListener("click", close); t.appendChild(x);
    // WCAG 2.2.1: the timer pauses while the pointer or focus is on the toast
    t.addEventListener("mouseenter", pause); t.addEventListener("mouseleave", run);
    t.addEventListener("focusin", pause); t.addEventListener("focusout", function (e) { if (!t.contains(e.relatedTarget)) run(); });
    t.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });
    toastBox().appendChild(t);
    left = opts.duration === 0 ? 0 : (opts.duration || (opts.action ? 8000 : 4000));
    run();
    return { close: close, el: t };
  }

  /* ------------------------------------------------------------------ buttons */
  // While busy, a button ignores clicks and Enter/Space (no double submits), but stays focusable.
  function busy(btn, on) {
    btn = resolve(btn); if (!btn) return;
    if (on === false) {
      btn.removeAttribute("aria-busy");
      if (btn.hasAttribute("data-mn-busy-set")) { btn.removeAttribute("aria-disabled"); btn.removeAttribute("data-mn-busy-set"); }
    } else {
      btn.setAttribute("aria-busy", "true");
      if (!btn.hasAttribute("aria-disabled")) { btn.setAttribute("aria-disabled", "true"); btn.setAttribute("data-mn-busy-set", ""); }
    }
  }
  doc.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest('[aria-busy="true"], .mn-btn.is-success');
    if (b) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  doc.addEventListener("submit", function (e) {
    var s = e.submitter; if (s && s.getAttribute("aria-busy") === "true") { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  // The original children stay in the DOM (framework-safe); a check is layered on top.
  function overlay(btn, html, cls, color) {
    var o = doc.createElement("span"); o.className = "mn-btn__done"; o.setAttribute("aria-hidden", "true"); o.innerHTML = html;
    if (color) o.style.color = color;
    btn.appendChild(o); btn.classList.add(cls);
    return o;
  }
  function success(btn, opts) {
    btn = resolve(btn); if (!btn || btn.classList.contains("is-success")) return;
    opts = opts || {};
    busy(btn, false);
    var w = btn.offsetWidth;
    btn.style.width = w + "px"; void btn.offsetWidth;
    var o = overlay(btn, iconSVG("check"), "is-success");
    btn.style.width = btn.offsetHeight + "px";
    announce(opts.label || "Done");
    var reset = opts.reset === undefined ? 2200 : opts.reset;
    if (reset !== false) setTimeout(function () {
      btn.style.width = w + "px"; btn.classList.remove("is-success"); o.remove();
      setTimeout(function () { btn.style.width = ""; }, reduced() ? 0 : 320);
    }, reset);
  }
  function initMorph(btn) {
    btn.addEventListener("click", function () {
      if (btn.form && btn.type === "submit" && !btn.form.checkValidity()) return;
      success(btn);
    });
  }
  function initHold(btn) {
    var timer = null, done = false;
    if (btn.tagName === "BUTTON" && !btn.getAttribute("type")) btn.type = "button";
    var ms = function () {
      var a = parseFloat(btn.getAttribute("data-mn-hold")); if (a > 0) return a;
      var v = getComputedStyle(btn).getPropertyValue("--mn-hold").trim();
      return v.indexOf("ms") > -1 ? parseFloat(v) : (parseFloat(v) || 1.2) * 1000;
    };
    var start = function () {
      if (timer || btn.disabled || btn.getAttribute("aria-disabled") === "true") return; done = false;
      var d = ms(); btn.style.setProperty("--mn-hold", d + "ms"); btn.classList.add("is-holding");
      timer = setTimeout(function () {
        timer = null; done = true; btn.classList.remove("is-holding");
        emit(btn, "mn:confirm");
        var txt = btn.getAttribute("data-mn-hold-done");
        announce(txt || "Confirmed");
        if (txt) {
          var o = overlay(btn, "", "is-confirmed", getComputedStyle(btn).color); o.textContent = txt;
          setTimeout(function () { btn.classList.remove("is-confirmed"); o.remove(); }, 1800);
        }
      }, d);
    };
    var stop = function () { if (timer) { clearTimeout(timer); timer = null; } btn.classList.remove("is-holding"); };
    btn.addEventListener("pointerdown", function (e) { if (e.button === 0 || e.pointerType !== "mouse") start(); });
    ["pointerup", "pointerleave", "pointercancel", "blur"].forEach(function (ev) { btn.addEventListener(ev, stop); });
    btn.addEventListener("keydown", function (e) { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); start(); } });
    btn.addEventListener("keyup", function (e) { if (e.key === " " || e.key === "Enter") { e.preventDefault(); stop(); } });
    btn.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    btn.addEventListener("click", function (e) { if (!done) { e.preventDefault(); e.stopImmediatePropagation(); } done = false; });
    if (!btn.hasAttribute("aria-describedby") && !btn.hasAttribute("aria-description")) btn.setAttribute("aria-description", "Press and hold to confirm");
    if (!btn.title) btn.title = "Press and hold";
  }

  /* ------------------------------------------------------------------ forms */
  function fieldOf(c) { return c.closest(".mn-field"); }
  function setError(c, msg) {
    if (!c) return;
    var f = fieldOf(c), e = f && f.querySelector(".mn-error");
    if (f && !e && msg) { e = doc.createElement("p"); e.className = "mn-error"; f.appendChild(e); }
    if (msg) c.setAttribute("aria-invalid", "true"); else c.removeAttribute("aria-invalid");
    if (e) {
      if (!e.id) e.id = uid("mn-err");
      e.textContent = msg || "";
      if (msg) addToken(c, "aria-describedby", e.id); else removeToken(c, "aria-describedby", e.id);
    }
  }
  function validateControl(c) {
    if (!c.willValidate) return true;
    var ok = c.checkValidity();
    setError(c, ok ? "" : (c.getAttribute("data-mn-error") || c.validationMessage));
    return ok;
  }
  function validateWithin(scope) {
    scope = resolve(scope); if (!scope) return true;
    var bad = null, count = 0;
    $$("input, select, textarea", scope).forEach(function (c) { if (c.closest("[hidden]")) return; if (!validateControl(c)) { count++; if (!bad) bad = c; } });
    if (bad) { bad.focus(); if (count > 1) announce(count + " fields need attention", true); }
    return !bad;
  }
  function initField(f) {
    // connect hint text to its control once (errors are connected by setError)
    var hint = f.querySelector(".mn-hint"), c = f.querySelector("input, select, textarea");
    if (hint && c) { if (!hint.id) hint.id = uid("mn-hint"); addToken(c, "aria-describedby", hint.id); }
    var err = f.querySelector(".mn-error"); if (err && !err.id) err.id = uid("mn-err");
  }
  function initValidate(form) {
    form.setAttribute("novalidate", "");
    form.addEventListener("submit", function (e) {
      if (!validateWithin(form)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
      if (form.getAttribute("data-mn-validate") === "prevent") e.preventDefault();
      emit(form, "mn:valid", { data: new FormData(form), submitter: e.submitter || null });
    });
    var recheck = function (e) { if (e.target.getAttribute && e.target.getAttribute("aria-invalid") === "true") validateControl(e.target); };
    form.addEventListener("input", recheck); form.addEventListener("change", recheck);
  }

  /* one-time code. data-mn-otp="alnum" allows letters too. */
  function initOtp(box) {
    var ins = $$("input", box); if (!ins.length) return;
    var alnum = box.getAttribute("data-mn-otp") === "alnum";
    var clean = function (v) { return alnum ? v.replace(/[^0-9a-z]/gi, "").toUpperCase() : v.replace(/\D/g, ""); };
    if (!box.getAttribute("role")) box.setAttribute("role", "group");
    if (!box.hasAttribute("aria-label") && !box.hasAttribute("aria-labelledby")) box.setAttribute("aria-label", "One-time code");
    var check = function () { var code = ins.map(function (x) { return x.value; }).join(""); if (code.length === ins.length) emit(box, "mn:complete", { code: code }); };
    var fill = function (from, chars) {
      chars.split("").slice(0, ins.length - from).forEach(function (ch, j) { ins[from + j].value = ch; });
      ins[Math.min(from + chars.length, ins.length - 1)].focus(); check();
    };
    ins.forEach(function (i, k) {
      i.setAttribute("inputmode", alnum ? "text" : "numeric");
      i.setAttribute("autocomplete", k === 0 ? "one-time-code" : "off");
      i.setAttribute("autocapitalize", "characters"); i.spellcheck = false;
      i.maxLength = k === 0 ? ins.length : 1; // first box accepts SMS autofill of the whole code
      if (!i.getAttribute("aria-label")) i.setAttribute("aria-label", (alnum ? "Character " : "Digit ") + (k + 1) + " of " + ins.length);
      i.addEventListener("input", function () {
        var v = clean(i.value);
        box.classList.remove("is-error");
        if (v.length > 1) { i.value = ""; fill(k, v); return; }
        i.value = v; if (v && ins[k + 1]) ins[k + 1].focus();
        check();
      });
      i.addEventListener("keydown", function (e) {
        if (e.key === "Backspace" && !i.value && ins[k - 1]) { ins[k - 1].focus(); ins[k - 1].value = ""; e.preventDefault(); }
        else if (e.key === "ArrowLeft" && ins[k - 1]) { e.preventDefault(); ins[k - 1].focus(); }
        else if (e.key === "ArrowRight" && ins[k + 1]) { e.preventDefault(); ins[k + 1].focus(); }
      });
      i.addEventListener("focus", function () { i.select(); });
    });
    box.addEventListener("paste", function (e) {
      var k = ins.indexOf(e.target); if (k < 0) return;
      var v = clean((e.clipboardData || window.clipboardData).getData("text") || "");
      if (!v) return; e.preventDefault(); box.classList.remove("is-error"); fill(k, v);
    });
  }
  function otpError(box, msg) {
    box = resolve(box); if (!box) return;
    box.classList.remove("is-error"); void box.offsetWidth; box.classList.add("is-error");
    var ins = $$("input", box); ins.forEach(function (i) { i.value = ""; }); if (ins[0]) ins[0].focus();
    announce(msg || "That code didn't work. Enter it again.", true);
  }

  function initDrop(z) {
    var input = z.querySelector('input[type="file"]'); if (!input) return;
    var list = z.querySelector(".mn-dropzone__files"), depth = 0;
    var show = function () {
      if (!list) { list = doc.createElement("ul"); list.className = "mn-dropzone__files"; z.appendChild(list); }
      list.innerHTML = "";
      Array.prototype.forEach.call(input.files || [], function (f) { var li = doc.createElement("li"); li.textContent = f.name; list.appendChild(li); });
      var n = (input.files || []).length; if (n) announce(n === 1 ? "1 file selected" : n + " files selected");
      emit(z, "mn:files", { files: input.files });
    };
    input.addEventListener("change", show);
    z.addEventListener("dragenter", function (e) { e.preventDefault(); depth++; z.classList.add("is-over"); });
    z.addEventListener("dragover", function (e) { e.preventDefault(); });
    z.addEventListener("dragleave", function () { if (--depth <= 0) { depth = 0; z.classList.remove("is-over"); } });
    z.addEventListener("drop", function (e) {
      e.preventDefault(); depth = 0; z.classList.remove("is-over");
      var files = e.dataTransfer && e.dataTransfer.files; if (!files || !files.length) return;
      if (!input.multiple && files.length > 1) { var dt = new DataTransfer(); dt.items.add(files[0]); files = dt.files; }
      try { input.files = files; } catch (err) {}
      show();
    });
  }

  /* keyboard shortcut to focus a search field: data-mn-shortcut="k" (Ctrl/⌘+K) or "/" */
  var isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  var shortcuts = [];
  function initShortcut(input) {
    var key = (input.getAttribute("data-mn-shortcut") || "k").toLowerCase();
    var kbd = input.parentNode && input.parentNode.querySelector(".mn-kbd");
    if (kbd && !kbd.textContent.trim()) { kbd.textContent = key === "/" ? "/" : (isMac ? "⌘" : "Ctrl ") + key.toUpperCase(); kbd.setAttribute("aria-hidden", "true"); }
    if (!input.hasAttribute("aria-keyshortcuts")) input.setAttribute("aria-keyshortcuts", key === "/" ? "/" : (isMac ? "Meta+" : "Control+") + key.toUpperCase());
    shortcuts.push({ key: key, input: input });
    input.addEventListener("keydown", function (e) { if (e.key === "Escape") input.blur(); });
  }
  doc.addEventListener("keydown", function (e) {
    if (!shortcuts.length || e.defaultPrevented) return;
    var a = doc.activeElement, typing = a && (/INPUT|TEXTAREA|SELECT/.test(a.tagName) || a.isContentEditable);
    shortcuts = shortcuts.filter(function (s) { return doc.contains(s.input); });
    var hit = shortcuts.filter(function (s) {
      return s.input.offsetParent !== null && ((s.key === "/" && e.key === "/" && !typing) || (s.key !== "/" && (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === s.key));
    })[0];
    if (hit) { e.preventDefault(); hit.input.focus(); hit.input.select(); }
  });

  function initRange(r) {
    var out = r.getAttribute("data-mn-output") && doc.querySelector(r.getAttribute("data-mn-output"));
    var up = function () {
      var min = r.min === "" ? 0 : +r.min, max = r.max === "" ? 100 : +r.max;
      r.style.setProperty("--mn-v", (max > min ? ((r.value - min) / (max - min)) * 100 : 0) + "%");
      if (out) out.textContent = r.value;
    };
    r.addEventListener("input", up); up();
  }

  function initBilling(box) {
    var apply = function () {
      var c = box.querySelector("input:checked"); if (!c) return;
      var yearly = c.value === "yearly";
      var scope = box.closest("[data-mn-billing-scope]") || doc;
      $$("[data-mn-monthly]", scope).forEach(function (el) { el.textContent = yearly ? el.getAttribute("data-mn-yearly") : el.getAttribute("data-mn-monthly"); });
      emit(box, "mn:billing", { period: c.value });
    };
    box.addEventListener("change", apply); apply();
  }

  /* ------------------------------------------------------------------ steps (wizard) */
  function initSteps(box) {
    var steps = $$("[data-mn-step]", box).filter(function (s) { return s.closest("[data-mn-steps]") === box; });
    if (!steps.length) return;
    var bar = box.querySelector(".mn-steps__bar"), label = box.querySelector(".mn-steps__label");
    if (bar) { bar.setAttribute("aria-hidden", "true"); if (!bar.children.length) steps.forEach(function () { bar.appendChild(doc.createElement("i")); }); }
    if (label) label.setAttribute("aria-live", "polite");
    var cur = 0;
    var nexts = $$("[data-mn-next]", box), prevs = $$("[data-mn-prev]", box);
    nexts.concat(prevs).forEach(function (b) { if (b.tagName === "BUTTON" && !b.getAttribute("type")) b.type = "button"; });
    nexts.forEach(function (b) { if (!b.hasAttribute("data-mn-next-text")) b.setAttribute("data-mn-next-text", b.textContent.trim()); });
    function go(n, focus) {
      cur = Math.max(0, Math.min(steps.length - 1, n));
      steps.forEach(function (s, i) { s.hidden = i !== cur; });
      if (bar) Array.prototype.forEach.call(bar.children, function (i, k) { i.classList.toggle("is-done", k <= cur); });
      if (label) label.textContent = "Step " + (cur + 1) + " of " + steps.length + (steps[cur].getAttribute("data-mn-step") ? " · " + steps[cur].getAttribute("data-mn-step") : "");
      prevs.forEach(function (b) { b.style.visibility = cur === 0 ? "hidden" : ""; });
      var last = cur === steps.length - 1;
      nexts.forEach(function (b) { b.textContent = last ? (b.getAttribute("data-mn-finish-text") || b.getAttribute("data-mn-next-text")) : b.getAttribute("data-mn-next-text"); });
      if (focus) { var h = steps[cur].querySelector("h1,h2,h3,h4") || steps[cur].querySelector("input,select,textarea,button"); if (h) { if (/H\d/.test(h.tagName)) h.tabIndex = -1; h.focus({ preventScroll: true }); } }
      emit(box, "mn:step", { index: cur, name: steps[cur].getAttribute("data-mn-step") });
    }
    nexts.forEach(function (b) {
      b.addEventListener("click", function (e) {
        e.preventDefault();
        if (!validateWithin(steps[cur])) return;
        if (cur === steps.length - 1) emit(box, "mn:finish", { button: b }); else go(cur + 1, true);
      });
    });
    prevs.forEach(function (b) { b.addEventListener("click", function (e) { e.preventDefault(); go(cur - 1, true); }); });
    box.mnSteps = { go: go, get index() { return cur; } };
    go(0);
  }

  /* ------------------------------------------------------------------ data */
  function initTable(t) {
    var heads = $$("thead th", t).map(function (th) { return th.textContent.trim(); });
    $$("tbody tr", t).forEach(function (tr) { $$("td", tr).forEach(function (td, i) { if (!td.hasAttribute("data-label") && heads[i]) td.setAttribute("data-label", heads[i]); }); });
    // Changing `display` on table parts strips table semantics in some browsers: state them explicitly.
    if (t.classList.contains("mn-table--stack")) {
      t.setAttribute("role", "table");
      $$("thead, tbody, tfoot", t).forEach(function (g) { g.setAttribute("role", "rowgroup"); });
      $$("tr", t).forEach(function (r) { r.setAttribute("role", "row"); });
      $$("thead th", t).forEach(function (c) { c.setAttribute("role", "columnheader"); });
      $$("tbody th", t).forEach(function (c) { c.setAttribute("role", "rowheader"); });
      $$("td", t).forEach(function (c) { c.setAttribute("role", "cell"); });
    }
    // A scrollable wrapper must be reachable by keyboard.
    var wrap = t.parentElement;
    if (wrap && wrap.classList.contains("mn-table-wrap") && !wrap.hasAttribute("tabindex") && wrap.scrollWidth > wrap.clientWidth + 1) {
      wrap.tabIndex = 0; wrap.setAttribute("role", "region");
      if (!wrap.hasAttribute("aria-label")) { var cap = t.querySelector("caption"); wrap.setAttribute("aria-label", cap ? cap.textContent.trim() : "Table"); }
    }
  }
  function initSpark(el) {
    var v = (el.getAttribute("data-mn-spark") || "").split(",").map(Number).filter(function (n) { return !isNaN(n); });
    if (v.length < 2) return;
    var min = Math.min.apply(null, v), max = Math.max.apply(null, v), span = max - min || 1;
    var pts = v.map(function (n, i) { return (i / (v.length - 1) * 100).toFixed(2) + "," + (28 - ((n - min) / span) * 26).toFixed(2); });
    var html = '<path d="M0,30 L' + pts.join(" L") + ' L100,30 Z"/><polyline points="' + pts.join(" ") + '"/>';
    if (el.tagName.toLowerCase() === "svg") { el.setAttribute("viewBox", "0 0 100 30"); el.setAttribute("preserveAspectRatio", "none"); el.setAttribute("aria-hidden", "true"); el.innerHTML = html; el.classList.add("mn-spark"); }
    else el.innerHTML = '<svg class="mn-spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true" focusable="false">' + html + "</svg>";
  }
  function copy(text) {
    var ok = function () { toast("Copied to clipboard", { type: "success" }); };
    var fail = function () { toast("Couldn't copy. Select the text and copy it manually.", { type: "warning" }); };
    try { navigator.clipboard.writeText(text).then(ok, fail); } catch (e) { fail(); }
  }

  /* delegated: chips, open/close, copy */
  doc.addEventListener("click", function (e) {
    var x = e.target.closest(".mn-chip__remove");
    if (x) {
      var chip = x.closest(".mn-chip"); if (chip) {
        var label = chip.getAttribute("data-value") || (chip.firstChild && chip.firstChild.textContent || "").trim();
        // keep keyboard focus in the chip list
        var sib = chip.nextElementSibling || chip.previousElementSibling, next = sib && sib.querySelector(".mn-chip__remove");
        emit(chip, "mn:remove", { value: label });
        chip.classList.add("is-removing");
        setTimeout(function () { chip.remove(); if (next) next.focus(); }, reduced() ? 0 : 150);
        announce("Removed " + label);
      }
      return;
    }
    var o = e.target.closest("[data-mn-open]");
    if (o) { e.preventDefault(); openDialog(o.getAttribute("data-mn-open")); return; }
    var c = e.target.closest("[data-mn-close]");
    if (c) { var d = c.closest("dialog"); if (d) { e.preventDefault(); closeDialog(d, c.getAttribute("data-mn-close") || ""); } return; }
    var cp = e.target.closest("[data-mn-copy]");
    if (cp) { var src = cp.getAttribute("data-mn-copy"); var el = src.charAt(0) === "#" ? doc.querySelector(src) : null; copy(el ? el.textContent : src); }
  });
  doc.addEventListener("keydown", function (e) { if (e.key === "Escape") closeMenus(null, true); });

  /* ------------------------------------------------------------------ init */
  var REG = [
    ["[data-mn-icon]", initIcon, true],
    ["[data-mn-theme-toggle]", initThemeToggle],
    ["[data-mn-tabs]", initTabs],
    ["dialog.mn-modal, dialog.mn-drawer", initDialog],
    ["[data-mn-menu]", initMenu],
    ["[data-mn-morph]", initMorph],
    ["[data-mn-hold]", initHold],
    [".mn-field", initField],
    ["form[data-mn-validate]", initValidate],
    [".mn-otp", initOtp],
    [".mn-dropzone", initDrop],
    ["[data-mn-shortcut]", initShortcut],
    [".mn-range", initRange],
    ["[data-mn-billing]", initBilling],
    ["[data-mn-steps]", initSteps],
    [".mn-table", initTable],
    ["[data-mn-spark]", initSpark]
  ];
  var seen = REG.map(function () { return new WeakSet(); });
  function init(scope) {
    scope = scope || doc;
    REG.forEach(function (r, i) {
      var els = $$(r[0], scope.nodeType === 1 || scope.nodeType === 9 ? scope : doc);
      if (scope.nodeType === 1 && scope.matches(r[0])) els.unshift(scope);
      els.forEach(function (el) {
        if (r[2]) { r[1](el); return; } // re-runnable
        if (seen[i].has(el)) return; seen[i].add(el);
        try { r[1](el); } catch (err) { if (window.console) console.error("[moss-night]", r[0], err); }
      });
    });
  }
  function boot() {
    init(doc);
    if (window.MutationObserver) {
      new MutationObserver(function (muts) {
        muts.forEach(function (m) {
          if (m.type === "attributes") { if (m.target.hasAttribute("data-mn-icon")) initIcon(m.target); return; }
          m.addedNodes.forEach(function (n) { if (n.nodeType === 1) init(n); });
        });
      }).observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-mn-icon"] });
    }
  }
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", boot); else boot();

  window.MN = {
    version: "2.0.0",
    init: init,
    toast: toast,
    success: success,
    busy: busy,
    open: openDialog,
    close: closeDialog,
    otpError: otpError,
    validate: validateWithin,
    setError: function (c, m) { setError(resolve(c), m); },
    announce: announce,
    copy: copy,
    icon: iconSVG,
    icons: Object.keys(I),
    theme: {
      get: function () { return isDark() ? "dark" : "light" },
      mode: function () { var s = storedTheme(); return s === "dark" || s === "light" ? s : "auto"; },
      set: setTheme,
      toggle: function () { setTheme(isDark() ? "light" : "dark"); }
    }
  };
})();
