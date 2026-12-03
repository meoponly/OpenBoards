/* OpenBoards - question reader UI.
   Reads a paper (or pasted text), turns it into LaTeX and shows one question
   at a time. Kept deliberately small: no framework, no build step. */
(function () {
  "use strict";

  var L = window.OBLatex;
  var SUBJECTS = [
    { key: "math", name: "Mathematics" },
    { key: "science", name: "Science" },
    { key: "social", name: "Social Science" },
    { key: "english", name: "English" },
    { key: "hindi_a", name: "Hindi Course A" },
    { key: "hindi_b", name: "Hindi Course B" },
    { key: "ait", name: "AI / IT" }
  ];
  var EXAM_ORDER = { Main: 0, Compartment: 1, Sample: 2 };

  var $ = function (id) { return document.getElementById(id); };
  var setup = $("setup"), study = $("study");
  var subjectSel = $("qp-subject"), paperSel = $("qp-paper"), langSel = $("qp-lang");
  var runBtn = $("qp-run"), fileInput = $("qp-file"), drop = $("qp-drop");
  var textBox = $("qp-text"), errorBox = $("qp-error");
  var progress = $("qp-progress"), progressMsg = $("qp-progress-msg"),
      progressBar = $("qp-progress-bar"), cancelBtn = $("qp-cancel");
  var titleEl = $("qp-title"), metaEl = $("qp-meta"), countEl = $("qp-done-count"),
      barEl = $("qp-bar"), listEl = $("qp-list"), cardEl = $("qp-card"),
      posEl = $("qp-pos"), prevBtn = $("qp-prev"), nextBtn = $("qp-next"),
      doneBtn = $("qp-done"), copyBtn = $("qp-copy"), texBtn = $("qp-tex"),
      srcBtn = $("qp-src-toggle"), srcEl = $("qp-src");

  var state = {
    subject: "math", paper: null, questions: [], index: 0, done: {},
    title: "", key: "", pages: 0, controller: null, showingSource: false
  };

  /* ---------- helpers ---------- */

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }
  function showError(message) {
    errorBox.textContent = message || "";
    errorBox.hidden = !message;
  }
  function track() { if (window.OBT) OBT.ev.apply(OBT, arguments); }

  function paperUrl(p) {
    var base = (window.OB && OB.pdfBase && OB.pdfBase[p.subject]) || "";
    return (base || "/") + p.file.split("/").map(encodeURIComponent).join("/");
  }
  function paperLabel(p) {
    var bits = [p.year];
    if (p.type === "Sample") bits.push("Sample");
    else if (p.exam) bits.push(p.exam);
    if (p.set) bits.push("Set " + p.set);
    bits.push("Paper " + p.n);
    return bits.join(" \u00b7 ");
  }
  function papersFor(key) {
    var all = typeof DATA !== "undefined" ? DATA : (window.DATA || {});
    var list = (all[key] || []);
    return list.slice().sort(function (a, b) {
      var ea = EXAM_ORDER[a.exam] != null ? EXAM_ORDER[a.exam] : 9;
      var eb = EXAM_ORDER[b.exam] != null ? EXAM_ORDER[b.exam] : 9;
      return (b.year - a.year) || (ea - eb) || ((+a.set || 0) - (+b.set || 0)) || (a.n - b.n);
    });
  }
  function findPaper(key, n) {
    var list = papersFor(key);
    for (var i = 0; i < list.length; i++) if (list[i].n === n) return list[i];
    return null;
  }

  var storeKey = function () { return "ob-qp:" + (state.key || "pasted"); };
  function readDone() {
    try { return JSON.parse(localStorage.getItem(storeKey()) || "{}") || {}; }
    catch (e) { return {}; }
  }
  function writeDone() {
    try { localStorage.setItem(storeKey(), JSON.stringify(state.done)); } catch (e) {}
  }

  /* ---------- KaTeX ---------- */

  function renderTex(node, tex) {
    node.textContent = "";
    if (!window.katex) { node.textContent = String(tex).replace(/\$/g, ""); return; }
    var parts = String(tex).split(/(\$[^$]*\$)/g);
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i];
      if (!part) continue;
      if (part.charAt(0) === "$" && part.length > 1 && part.charAt(part.length - 1) === "$") {
        var span = document.createElement("span");
        try {
          katex.render(part.slice(1, -1), span, { throwOnError: false, strict: "ignore", displayMode: false });
        } catch (e) {
          span.textContent = part.slice(1, -1);
        }
        node.appendChild(span);
      } else {
        node.appendChild(document.createTextNode(part));
      }
    }
  }

  /* ---------- setup screen ---------- */

  function fillSubjects() {
    subjectSel.innerHTML = "";
    SUBJECTS.forEach(function (s) {
      var o = el("option", null, s.name);
      o.value = s.key;
      subjectSel.appendChild(o);
    });
  }
  function fillPapers() {
    var list = papersFor(state.subject);
    paperSel.innerHTML = "";
    list.forEach(function (p) {
      var o = el("option", null, paperLabel(p));
      o.value = p.n;
      paperSel.appendChild(o);
    });
    var q = new URLSearchParams(location.search);
    if ((q.get("s") || q.get("subject")) === state.subject) {
      var wanted = +q.get("n");
      if (wanted && findPaper(state.subject, wanted)) paperSel.value = String(wanted);
    }
    state.paper = list.length ? findPaper(state.subject, +paperSel.value) : null;
  }

  subjectSel.addEventListener("change", function () {
    state.subject = subjectSel.value;
    fillPapers();
    try { history.replaceState(null, "", "/questions?subject=" + state.subject); } catch (e) {}
  });
  paperSel.addEventListener("change", function () {
    state.paper = findPaper(state.subject, +paperSel.value);
  });

  function startProgress(message) {
    progress.hidden = false;
    progressMsg.textContent = message || "Starting…";
    progressBar.style.width = "2%";
    runBtn.disabled = true;
    showError("");
  }
  function updateProgress(info) {
    progress.hidden = false;
    if (info.message) progressMsg.textContent = info.message;
    if (typeof info.progress === "number") {
      progressBar.style.width = Math.max(2, Math.min(100, Math.round(info.progress * 100))) + "%";
    }
  }
  function stopProgress() {
    progress.hidden = true;
    runBtn.disabled = false;
    state.controller = null;
  }

  function readFile(file) {
    if (!file) return;
    if (!/pdf|image/i.test(file.type || "") && !/\.(pdf|png|jpe?g|webp|bmp|tiff?)$/i.test(file.name || "")) {
      showError("Use a PDF or an image (PNG, JPG, WEBP, TIFF).");
      return;
    }
    var title = file.name.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ");
    runOcr(file, title, "file:" + file.name + ":" + file.size);
  }

  function runOcr(file, title, key) {
    if (state.controller) return;
    showError("");
    state.controller = { aborted: false };
    var controller = new AbortController();
    state.controller.abort = function () { controller.abort(); };
    startProgress("Opening the paper…");
    OBOCR.recognize(file, {
      lang: langSel.value,
      signal: controller.signal,
      onProgress: updateProgress
    }).then(function (result) {
      state.pages = result.pages;
      stopProgress();
      loadQuestions(result.text, title, key);
    }).catch(function (err) {
      stopProgress();
      showError(err && err.message ? err.message : "Could not read that paper.");
    });
  }

  runBtn.addEventListener("click", function () {
    var p = findPaper(state.subject, +paperSel.value);
    if (!p) { showError("Pick a paper first."); return; }
    var key = p.subject ? p.subject + "-" + p.n : state.subject + "-" + p.n;
    var title = SUBJECTS.filter(function (s) { return s.key === state.subject; })[0].name +
      " " + p.year + " " + paperLabel(p).split(" \u00b7 ").slice(1).join(" ");
    startProgress("Downloading the paper…");
    track("qp", "ocr", key);
    fetch(paperUrl(p)).then(function (res) {
      if (!res.ok) throw new Error("Could not download that paper. Open it from /papers and try again.");
      return res.blob();
    }).then(function (blob) {
      var file = new File([blob], p.file.split("/").pop(), { type: "application/pdf" });
      state.controller = null;
      runOcr(file, title.trim(), key);
    }).catch(function (err) {
      stopProgress();
      showError(err.message || "Could not download that paper.");
    });
  });

  /* drop zone */
  ["dragenter", "dragover"].forEach(function (name) {
    drop.addEventListener(name, function (e) { e.preventDefault(); drop.classList.add("over"); });
  });
  ["dragleave", "drop"].forEach(function (name) {
    drop.addEventListener(name, function (e) { e.preventDefault(); drop.classList.remove("over"); });
  });
  drop.addEventListener("drop", function (e) {
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) readFile(e.dataTransfer.files[0]);
  });
  drop.addEventListener("click", function (e) {
    if (e.target !== fileInput) fileInput.click();
  });
  fileInput.addEventListener("change", function () { readFile(fileInput.files[0]); });

  /* paste + sample */
  $("qp-load-text").addEventListener("click", function () {
    var text = textBox.value.trim();
    if (text.length < 20) { showError("Paste a little more text first."); return; }
    state.pages = 0;
    loadQuestions(text, "Pasted paper", "pasted:" + text.length);
  });
  $("qp-sample").addEventListener("click", function () {
    if (!window.OBQ_SAMPLE) { showError("Sample text is unavailable."); return; }
    textBox.value = window.OBQ_SAMPLE;
    state.pages = 0;
    loadQuestions(window.OBQ_SAMPLE, "Sample paper", "sample");
  });

  /* ---------- study screen ---------- */

  function loadQuestions(text, title, key) {
    var questions = L.parseQuestions(text);
    if (!questions.length) {
      showError("No questions were found in that text. Try pasting the numbered questions.");
      return;
    }
    state.questions = questions;
    state.index = 0;
    state.title = title || "Questions";
    state.key = key || "pasted:" + text.length;
    state.done = readDone();
    state.showingSource = false;
    setup.hidden = true;
    study.hidden = false;
    srcEl.hidden = true;
    srcBtn.textContent = "Show LaTeX";
    titleEl.textContent = state.title;
    metaEl.textContent = questions.length + (questions.length === 1 ? " question" : " questions") +
      (state.pages ? " \u00b7 " + state.pages + (state.pages === 1 ? " page" : " pages") : "") +
      " \u00b7 check the maths after reading";
    track("qp", "load", state.key);
    renderList();
    renderCard();
    window.scrollTo(0, 0);
  }

  function renderList() {
    listEl.innerHTML = "";
    var frag = document.createDocumentFragment();
    state.questions.forEach(function (q, i) {
      var b = el("button", "qp-list-item");
      b.type = "button";
      b.setAttribute("aria-current", i === state.index ? "true" : "false");
      if (state.done[q.index]) b.classList.add("done");
      b.appendChild(el("span", "qp-list-n", q.label));
      b.appendChild(el("span", "qp-list-t", String(q.body || "").replace(/\s+/g, " ").trim().slice(0, 42)));
      if (state.done[q.index]) b.appendChild(el("span", "qp-list-tick", "\u2713"));
      b.addEventListener("click", function () { goTo(i); });
      frag.appendChild(b);
    });
    listEl.appendChild(frag);
  }

  function renderCard() {
    var q = state.questions[state.index];
    if (!q) return;
    cardEl.innerHTML = "";

    var head = el("div", "qp-q-head");
    var label = el("div", "qp-q-label");
    if (q.section) label.appendChild(el("span", "qp-q-section", q.section));
    label.appendChild(el("b", null, "Question " + q.label));
    head.appendChild(label);

    var tags = el("div", "qp-q-tags");
    if (q.marks != null) tags.appendChild(el("span", "qp-tag-chip", q.marks + (q.marks === 1 ? " mark" : " marks")));
    if (q.options.length) tags.appendChild(el("span", "qp-tag-chip quiet", "MCQ"));
    head.appendChild(tags);
    cardEl.appendChild(head);

    var body = el("div", "qp-q-body");
    String(q.latex || "").split("\n").forEach(function (line) {
      line = line.trim();
      if (!line) return;
      if (/^(or|OR)$/.test(line)) { body.appendChild(el("div", "qp-or", "OR")); return; }
      var p = el("p");
      renderTex(p, line);
      body.appendChild(p);
    });
    cardEl.appendChild(body);

    if (q.options.length) {
      var opts = el("ol", "qp-opts");
      q.options.forEach(function (o) {
        var li = el("li");
        li.appendChild(el("span", "qp-opt-key", "(" + o.key + ")"));
        var span = el("span", "qp-opt-text");
        renderTex(span, o.latex);
        li.appendChild(span);
        opts.appendChild(li);
      });
      cardEl.appendChild(opts);
    }

    srcEl.textContent = q.latex + (q.options.length ? "\n" + q.options.map(function (o) {
      return "(" + o.key + ") " + o.latex;
    }).join("\n") : "");

    posEl.textContent = "Question " + (state.index + 1) + " of " + state.questions.length;
    prevBtn.disabled = state.index === 0;
    nextBtn.disabled = state.index === state.questions.length - 1;
    updateDoneUi();
    markListCurrent();
  }

  function markListCurrent() {
    var items = listEl.querySelectorAll(".qp-list-item");
    items.forEach(function (b, i) {
      b.setAttribute("aria-current", i === state.index ? "true" : "false");
      if (i === state.index && b.scrollIntoView) {
        b.scrollIntoView({ block: "nearest" });
      }
    });
  }

  function updateDoneUi() {
    var q = state.questions[state.index];
    var done = !!(q && state.done[q.index]);
    doneBtn.textContent = done ? "Mark not done" : "Mark done";
    doneBtn.classList.toggle("is-done", done);
    var total = state.questions.length;
    var n = state.questions.filter(function (x) { return !!state.done[x.index]; }).length;
    countEl.textContent = n + " of " + total + " done";
    barEl.style.width = (total ? Math.round((n / total) * 100) : 0) + "%";
  }

  function goTo(index) {
    if (index < 0 || index >= state.questions.length) return;
    state.index = index;
    renderCard();
  }

  function toggleDone() {
    var q = state.questions[state.index];
    if (!q) return;
    if (state.done[q.index]) delete state.done[q.index];
    else state.done[q.index] = 1;
    writeDone();
    var items = listEl.querySelectorAll(".qp-list-item");
    if (items[q.index]) items[q.index].classList.toggle("done", !!state.done[q.index]);
    updateDoneUi();
    track("qp", "done", String(q.index + 1));
  }

  function toggleSource() {
    state.showingSource = !state.showingSource;
    srcEl.hidden = !state.showingSource;
    srcBtn.textContent = state.showingSource ? "Hide LaTeX" : "Show LaTeX";
    if (state.showingSource) srcBtn.setAttribute("aria-expanded", "true");
    else srcBtn.removeAttribute("aria-expanded");
  }

  function copyText(text, button) {
    var done = function () {
      var old = button.textContent;
      button.textContent = "Copied!";
      setTimeout(function () { button.textContent = old; }, 1200);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { window.prompt("Copy this", text); });
    } else {
      window.prompt("Copy this", text);
    }
  }

  function questionLatex(q) {
    var out = "Question " + q.label + (q.marks != null ? " (" + q.marks + (q.marks === 1 ? " mark" : " marks") + ")" : "") + "\n" +
      q.latex;
    if (q.options.length) out += "\n" + q.options.map(function (o) { return "(" + o.key + ") " + o.latex; }).join("\n");
    return out;
  }

  prevBtn.addEventListener("click", function () { goTo(state.index - 1); });
  nextBtn.addEventListener("click", function () { goTo(state.index + 1); });
  doneBtn.addEventListener("click", toggleDone);
  srcBtn.addEventListener("click", toggleSource);
  copyBtn.addEventListener("click", function () {
    var q = state.questions[state.index];
    if (q) copyText(questionLatex(q), copyBtn);
  });
  texBtn.addEventListener("click", function () {
    var tex = L.toDocument(state.title, state.questions);
    var blob = new Blob([tex], { type: "application/x-tex" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    var name = state.title.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "_").toLowerCase();
    a.download = (name || "questions") + ".tex";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  });
  $("qp-new").addEventListener("click", function () {
    if (state.controller) return;
    study.hidden = true;
    setup.hidden = false;
    state.questions = [];
    state.index = 0;
    state.done = {};
    state.key = "";
    textBox.value = "";
    showError("");
    try { history.replaceState(null, "", "/questions"); } catch (e) {}
    window.scrollTo(0, 0);
  });
  cancelBtn.addEventListener("click", function () {
    if (!state.controller) return;
    state.controller.abort();
    progressMsg.textContent = "Stopping…";
  });

  document.addEventListener("keydown", function (e) {
    if (study.hidden) return;
    var tag = (e.target && e.target.tagName) || "";
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "ArrowLeft") { e.preventDefault(); goTo(state.index - 1); }
    else if (e.key === "ArrowRight") { e.preventDefault(); goTo(state.index + 1); }
    else if (e.key === "d" || e.key === "D") toggleDone();
    else if (e.key === "l" || e.key === "L") toggleSource();
  });

  /* ---------- boot ---------- */

  var params = new URLSearchParams(location.search);
  var requested = params.get("s") || params.get("subject");
  if (requested && SUBJECTS.some(function (s) { return s.key === requested; })) state.subject = requested;
  fillSubjects();
  subjectSel.value = state.subject;
  fillPapers();
  if (params.get("n")) {
    var p = findPaper(state.subject, +params.get("n"));
    if (p) { paperSel.value = String(p.n); state.paper = p; }
  }
})();
