/* OpenBoards - papers app: sidebar, filters, search, table, PDF viewer.
   (Light/dark switch lives in theme.js.) */

(function () {
  "use strict";

  var OB = window.OB || { releases: "", pdfBase: {} };
  var REL = OB.releases;
  var CHUNK = 50;

  var SUBJECTS = [
    { key: "math", name: "Mathematics", color: "#2563eb" },
    { key: "science", name: "Science", color: "#16a34a" },
    { key: "social", name: "Social Science", color: "#d97706" },
    { key: "english", name: "English", color: "#7c3aed" },
    { key: "hindi_a", name: "Hindi Course A", color: "#e11d48" },
    { key: "hindi_b", name: "Hindi Course B", color: "#c026d3" },
    { key: "ait", name: "AI / IT", color: "#0891b2" }
  ];
  var SORTS = [
    { v: "new", t: "Newest first" }, { v: "old", t: "Oldest first" },
    { v: "az", t: "Name A\u2013Z" }, { v: "za", t: "Name Z\u2013A" }
  ];

  var ICON = {
    chev: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
    eye: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    dl: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11"/><path d="m7 11 5 5 5-5"/><path d="M5 20h14"/></svg>',
    sort: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true" style="width:12px;height:12px"><path d="m8 9 4-4 4 4M8 15l4 4 4-4"/></svg>'
  };

  var $ = function (id) { return document.getElementById(id); };
  var track = function () { if (window.OBT) OBT.ev.apply(OBT, arguments); };
  var vId = "", vAt = 0;
  function flushView() { if (vId && vAt) track("read", vId, "", (Date.now() - vAt) / 1000); vId = ""; vAt = 0; }
  var shell = $("shell"), nav = $("nav"), title = $("title"), pills = $("pills"), count = $("count"),
      tbody = $("tbody"), search = $("q"), searchBox = $("search-box"), dlg = $("viewer");
  var state = { subject: "all", year: "all", exam: "all", sort: "new", q: "" };
  var sTimer, all = [], current = [], viewerPos = -1, openDd = null, pageTitle = document.title;

  /* ---------- data ---------- */
  function sizeLabel(bytes) {
    var kb = Math.round((bytes || 0) / 1024);
    return kb >= 1024 ? (kb / 1024).toFixed(1) + " MB" : kb + " KB";
  }
  function fileUrl(p) {
    var base = (OB.pdfBase && OB.pdfBase[p._s.key]) || "";
    return (base || "/") + p.file.split("/").map(encodeURIComponent).join("/");
  }
  function find(key) {
    for (var i = 0; i < SUBJECTS.length; i++) if (SUBJECTS[i].key === key) return SUBJECTS[i];
    return null;
  }
  function build() {
    SUBJECTS.forEach(function (s, si) {
      (DATA[s.key] || []).forEach(function (p, i) {
        var rest = [];
        if (p.type === "Sample") rest.push("Sample Paper"); else if (p.exam) rest.push(p.exam);
        if (p.set) rest.push("Set " + p.set);
        rest.push("Paper " + p.yn);
        p._s = s; p._si = si; p._i = i;
        p._title = [s.name + " " + p.year].concat(rest).join(" \u2013 ");
        p._hay = (p._title + " " + (p.exam || "") + " " + (p.source || "")).toLowerCase();
        all.push(p);
      });
    });
  }
  function scope() {
    return all.filter(function (p) { return state.subject === "all" || p._s.key === state.subject; });
  }
  /* inside one year: by the per-year paper number (1, 2, 3 ...), worked out in config.js */
  function inner(a, b) { return a.yn - b.yn; }
  function filtered() {
    var q = state.q.trim().toLowerCase();
    var list = scope().filter(function (p) {
      return (state.year === "all" || String(p.year) === state.year) &&
             (state.exam === "all" || p.exam === state.exam) &&
             (!q || p._hay.indexOf(q) > -1);
    });
    var s = state.sort;
    list.sort(function (a, b) {
      if (s === "az") return a._title.localeCompare(b._title, undefined, { numeric: true });
      if (s === "za") return b._title.localeCompare(a._title, undefined, { numeric: true });
      var d = (a.year - b.year) * (s === "old" ? 1 : -1);
      return d || (a._si - b._si) || inner(a, b);
    });
    return list;
  }

  /* ---------- sidebar ---------- */
  function buildNav() {
    var h = '<div class="sb-group top"><ul><li><a class="nav-link" href="/papers" data-s="all">' +
      '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></svg>' +
      '<span class="t">All papers</span></a></li>' +
      '<li><a class="nav-link" href="/questions">' +
      '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.6 2.3c-.7.4-1.1 1-1.1 1.7v.3"/><path d="M12 17h.01"/></svg>' +
      '<span class="t">Question practice</span></a></li></ul></div>' +
      '<div class="sb-group"><span class="sb-label">Subjects</span><ul>';
    SUBJECTS.forEach(function (s) {
      h += '<li><a class="nav-link" href="/papers?subject=' + s.key + '" data-s="' + s.key + '">' +
        '<span class="dot-wrap"><span class="dot" style="background:' + s.color + '"></span></span>' +
        '<span class="t">' + s.name + '</span><span class="chip">' + (DATA[s.key] || []).length + "</span></a></li>";
    });
    nav.innerHTML = h + "</ul></div>";
  }
  function markNav() {
    nav.querySelectorAll(".nav-link").forEach(function (a) {
      if (a.dataset.s === state.subject) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
  }

  /* ---------- filter pills ---------- */
  function years() {
    var ys = [];
    scope().forEach(function (p) { if (p.year && ys.indexOf(p.year) < 0) ys.push(p.year); });
    return ys.sort(function (a, b) { return b - a; });
  }
  function exams() {
    var es = [];
    scope().forEach(function (p) { if (p.exam && es.indexOf(p.exam) < 0) es.push(p.exam); });
    return es;
  }
  function pillDefs() {
    var subj = state.subject === "all" ? "All subjects" : find(state.subject).name;
    return [
      { k: "subject", l: "Subject", v: subj, opts: [{ v: "all", t: "All subjects" }].concat(SUBJECTS.map(function (s) { return { v: s.key, t: s.name }; })) },
      { k: "year", l: "Year", v: state.year === "all" ? "All years" : state.year, opts: [{ v: "all", t: "All years" }].concat(years().map(function (y) { return { v: String(y), t: String(y) }; })) },
      { k: "exam", l: "Exam", v: state.exam === "all" ? "All exams" : state.exam, opts: [{ v: "all", t: "All exams" }].concat(exams().map(function (e) { return { v: e, t: e }; })) },
      { k: "sort", l: "Sort by", v: SORTS.filter(function (x) { return x.v === state.sort; })[0].t, opts: SORTS }
    ];
  }
  function renderPills() {
    var h = "";
    pillDefs().forEach(function (d) {
      h += '<div class="dd" data-k="' + d.k + '"><button class="pill" type="button" aria-haspopup="menu" aria-expanded="false" aria-label="' + d.l + ": " + d.v + '">' +
        '<span class="l">' + d.l + '</span><span class="sep"></span><span class="v">' + d.v + ICON.chev + '</span></button>' +
        '<div class="dd-menu" role="menu" hidden>';
      d.opts.forEach(function (o) {
        var cur = (d.k === "subject" ? state.subject : state[d.k]) === o.v;
        h += '<button type="button" role="menuitemradio" aria-checked="' + cur + '" data-v="' + o.v + '">' + o.t + "</button>";
      });
      h += "</div></div>";
    });
    h += '<span class="spacer"></span>';
    if (state.subject !== "all") {
      var s = find(state.subject), n = (DATA[s.key] || []).length, parts = Math.ceil(n / CHUNK);
      h += '<div class="dd right" data-k="zip"><button class="pill solo accent" type="button" aria-haspopup="menu" aria-expanded="false">' + ICON.dl + "Download ZIP" + ICON.chev + '</button>' +
        '<div class="dd-menu" role="menu" hidden><a role="menuitem" href="' + REL + s.key + '.zip" download>All ' + s.name + " papers (ZIP)</a>";
      if (parts > 1) {
        h += '<div class="sep-line"></div>';
        for (var i = 1; i <= parts; i++) {
          var c = Math.min(i * CHUNK, n) - (i - 1) * CHUNK;
          h += '<a role="menuitem" href="' + REL + s.key + "_part" + i + '.zip" download>Part ' + i + " (" + c + " papers)</a>";
        }
      }
      h += "</div></div>";
    }
    pills.innerHTML = h;
  }
  function closeMenus() {
    pills.querySelectorAll(".dd-menu").forEach(function (m) { m.hidden = true; });
    pills.querySelectorAll("[aria-expanded]").forEach(function (b) { b.setAttribute("aria-expanded", "false"); });
    openDd = null;
  }
  pills.addEventListener("click", function (e) {
    var dd = e.target.closest(".dd");
    if (!dd) return;
    var opt = e.target.closest(".dd-menu button[data-v]");
    if (opt) {
      var k = dd.dataset.k, v = opt.dataset.v;
      closeMenus();
      track("flt", k, v);
      if (k === "subject") go(v, true); else { state[k] = v; render(); }
      return;
    }
    var za = e.target.closest(".dd-menu a");
    if (za) { track("zip", (za.getAttribute("href") || "").split("/").pop()); closeMenus(); return; }
    var btn = e.target.closest(".pill");
    if (!btn) return;
    var wasOpen = openDd === dd;
    closeMenus();
    if (!wasOpen) { dd.querySelector(".dd-menu").hidden = false; btn.setAttribute("aria-expanded", "true"); openDd = dd; }
  });
  document.addEventListener("click", function (e) { if (openDd && !openDd.contains(e.target)) closeMenus(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && openDd) closeMenus(); });

  /* ---------- table ---------- */
  function renderTable() {
    current = filtered();
    count.textContent = current.length + " of " + scope().length + " papers";
    if (!current.length) { tbody.innerHTML = '<tr><td colspan="6"><div class="empty">No papers match your filters.</div></td></tr>'; return; }
    var frag = document.createDocumentFragment();
    current.forEach(function (p, idx) {
      var tr = document.createElement("tr");
      tr.dataset.idx = idx;
      tr.innerHTML =
        '<td class="name">' + p._title + "</td><td>" + p.year + "</td>" +
        '<td class="c-subject"><span class="sub-tag"><span class="dot" style="background:' + p._s.color + '"></span>' + p._s.name + "</span></td>" +
        '<td class="c-exam">' + (p.exam || "") + "</td>" +
        '<td class="c-details">' + sizeLabel(p.size) + "</td>" +
        '<td class="c-act"><div class="act"><button class="open-btn" type="button" data-open>' + ICON.eye + "Open</button>" +
        '<a class="ibtn" href="' + fileUrl(p) + '" download aria-label="Download ' + p._title + '" title="Download PDF">' + ICON.dl + "</a></div></td>";
      frag.appendChild(tr);
    });
    tbody.innerHTML = "";
    tbody.appendChild(frag);
  }
  tbody.addEventListener("click", function (e) {
    var dla = e.target.closest("a");
    if (dla) {
      var r0 = e.target.closest("tr[data-idx]"), p0 = r0 && current[+r0.dataset.idx];
      if (p0 && dla.hasAttribute("download")) track("dl", p0._s.key + "-" + p0.n, "list");
      return;
    }
    var tr = e.target.closest("tr[data-idx]");
    if (tr) openViewer(+tr.dataset.idx);
  });
  document.querySelectorAll("[data-sort]").forEach(function (b) {
    b.addEventListener("click", function () {
      var t = b.dataset.sort;
      if (t === "year") state.sort = state.sort === "new" ? "old" : "new";
      else state.sort = state.sort === "az" ? "za" : "az";
      render();
    });
  });
  search.addEventListener("input", function () {
    state.q = search.value;
    searchBox.classList.toggle("has-q", !!state.q);
    renderTable();
    clearTimeout(sTimer);
    sTimer = setTimeout(function () { if (state.q.trim().length > 1) track("srch", "", state.q.trim().toLowerCase(), current.length); }, 900);
  });
  $("clear").addEventListener("click", function () {
    search.value = ""; state.q = ""; searchBox.classList.remove("has-q"); renderTable(); search.focus();
  });

  /* ---------- viewer ---------- */
  function openViewer(pos) {
    var p = current[pos];
    if (!p) return;
    flushView();
    viewerPos = pos; vId = p._s.key + "-" + p.n; vAt = Date.now(); track("open", vId, "modal");
    $("v-title").textContent = p._title;
    var small = document.createElement("small");
    small.textContent = "Paper " + (pos + 1) + " of " + current.length;
    $("v-title").appendChild(small);
    OBPdf.show($("v-pages"), $("v-frame"), fileUrl(p));
    $("v-tab").href = "/view?s=" + p._s.key + "&n=" + p.n; $("v-dl").href = fileUrl(p);
    $("v-prev").disabled = pos === 0; $("v-next").disabled = pos === current.length - 1;
    document.title = "OpenBoards - " + p._title;
    if (!dlg.open) dlg.showModal();
  }
  $("v-prev").addEventListener("click", function () { openViewer(viewerPos - 1); });
  $("v-next").addEventListener("click", function () { openViewer(viewerPos + 1); });
  $("v-dl").addEventListener("click", function () { if (vId) track("dl", vId, "viewer"); });
  $("v-close").addEventListener("click", function () { dlg.close(); });
  dlg.addEventListener("click", function (e) { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener("close", function () { flushView(); OBPdf.stop($("v-pages"), $("v-frame")); document.title = pageTitle; });
  dlg.addEventListener("keydown", function (e) {
    if (e.key === "ArrowLeft" && viewerPos > 0) openViewer(viewerPos - 1);
    if (e.key === "ArrowRight" && viewerPos < current.length - 1) openViewer(viewerPos + 1);
  });

  /* ---------- share menu (top corner) ---------- */
  var sWrap = $("share-wrap"), sPop = $("share-pop"), sBtn = $("share-btn");
  function closeShare() { sPop.hidden = true; sBtn.setAttribute("aria-expanded", "false"); }
  sBtn.addEventListener("click", function () { var o = sPop.hidden; sPop.hidden = !o; sBtn.setAttribute("aria-expanded", String(o)); });
  document.addEventListener("click", function (e) { if (!sPop.hidden && !sWrap.contains(e.target)) closeShare(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeShare(); });
  sPop.addEventListener("click", function (e) {
    if (e.target.closest("a")) { closeShare(); return; }
    var c = e.target.closest("#share-copy"); if (!c) return;
    var url = location.origin + "/?ref=copy";
    track("share", "copy", location.pathname);
    (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).catch(function () { window.prompt("Copy this link", url); });
    c.textContent = "Copied!";
    setTimeout(function () { c.textContent = "Copy link"; closeShare(); }, 900);
  });

  /* ---------- shell: collapse / drawer ---------- */
  var mobile = function () { return window.matchMedia("(max-width:720px)").matches; };
  $("collapse").addEventListener("click", function () {
    if (mobile()) shell.classList.remove("nav-open"); else shell.classList.add("collapsed");
  });
  $("menu").addEventListener("click", function () {
    if (mobile()) shell.classList.add("nav-open"); else shell.classList.remove("collapsed");
  });
  shell.addEventListener("click", function (e) {
    if (shell.classList.contains("nav-open") && !e.target.closest(".sidebar") && !e.target.closest("#menu")) shell.classList.remove("nav-open");
  });

  /* ---------- routing ---------- */
  function render() {
    var s = state.subject === "all" ? null : find(state.subject);
    if (state.year !== "all" && years().indexOf(+state.year) < 0) state.year = "all";
    if (state.exam !== "all" && exams().indexOf(state.exam) < 0) state.exam = "all";
    title.textContent = s ? s.name + " Papers" : "Previous Year Papers";
    pageTitle = document.title = s ? "OpenBoards - CBSE Class 10 " + s.name + " Previous Year Question Papers (PDF)" : "OpenBoards - CBSE Class 10 Previous Year Question Papers (PDF)";
    markNav(); renderPills(); renderTable();
  }
  function go(subject, push) {
    state.subject = find(subject) ? subject : "all";
    state.year = "all"; state.exam = "all";
    if (push) history.pushState(null, "", state.subject === "all" ? location.pathname : "?subject=" + state.subject);
    shell.classList.remove("nav-open");
    render();
  }
  nav.addEventListener("click", function (e) {
    var a = e.target.closest(".nav-link");
    if (!a || !a.dataset.s || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    go(a.dataset.s, true);
  });
  window.addEventListener("popstate", function () {
    go(new URLSearchParams(location.search).get("subject"), false);
  });

  if (typeof DATA === "undefined") { title.textContent = "Papers could not be loaded"; return; }
  build(); buildNav();
  go(new URLSearchParams(location.search).get("subject"), false);
})();
