/* OpenBoards - in-browser OCR engine for the question reader.
   Renders PDF pages with PDF.js, then reads each page with Tesseract.js.
   Both libraries are fetched from a CDN on first use; the paper itself never
   leaves the device. */
(function () {
  "use strict";

  var PDF_BASE = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/";
  var TESS = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/";
  var TESS_CORE = "https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1/";
  var TESS_LANG = "https://tessdata.projectnaptha.com/4.0.0";

  var pdfLoading = null, tessLoading = null;

  function loadScript(src, ready) {
    return new Promise(function (ok, fail) {
      if (ready()) return ok();
      var s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = function () { ready() ? ok() : fail(new Error("Could not start " + src)); };
      s.onerror = function () { fail(new Error("Could not download " + src)); };
      document.head.appendChild(s);
    });
  }

  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve();
    return pdfLoading || (pdfLoading = loadScript(PDF_BASE + "pdf.min.js", function () { return !!window.pdfjsLib; })
      .then(function () { pdfjsLib.GlobalWorkerOptions.workerSrc = PDF_BASE + "pdf.worker.min.js"; })
      .catch(function (e) { pdfLoading = null; throw e; }));
  }

  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve();
    return tessLoading || (tessLoading = loadScript(TESS + "tesseract.min.js", function () { return !!window.Tesseract; })
      .catch(function (e) { tessLoading = null; throw e; }));
  }

  function isPdf(file) {
    return /pdf$/i.test(file.type || "") || /\.pdf$/i.test(file.name || "");
  }

  function fileBuffer(file) {
    if (file.arrayBuffer) return file.arrayBuffer();
    return new Promise(function (ok, fail) {
      var r = new FileReader();
      r.onload = function () { ok(r.result); };
      r.onerror = function () { fail(r.error || new Error("Could not read the file")); };
      r.readAsArrayBuffer(file);
    });
  }

  function loadPdf(file) {
    return fileBuffer(file).then(function (buf) {
      return pdfjsLib.getDocument({ data: buf }).promise;
    });
  }

  function renderPdfPage(pdf, n) {
    return pdf.getPage(n).then(function (page) {
      var base = page.getViewport({ scale: 1 });
      var scale = Math.min(3, 1900 / base.width);
      var vp = page.getViewport({ scale: scale });
      var c = document.createElement("canvas");
      c.width = Math.round(vp.width);
      c.height = Math.round(vp.height);
      var ctx = c.getContext("2d", { willReadFrequently: true });
      return page.render({ canvasContext: ctx, viewport: vp }).promise.then(function () { return c; });
    });
  }

  function imageCanvas(file) {
    return new Promise(function (ok, fail) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var scale = Math.min(1, 2200 / Math.max(img.naturalWidth, 1));
        var c = document.createElement("canvas");
        c.width = Math.round(img.naturalWidth * scale);
        c.height = Math.round(img.naturalHeight * scale);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        ok(c);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        fail(new Error("That image could not be opened."));
      };
      img.src = url;
    });
  }

  function freeCanvas(c) {
    if (!c) return;
    c.width = 0;
    c.height = 0;
  }

  /* Read a PDF or image. Returns a promise for { text, pages }.
     opts: { lang, signal, onProgress({phase,page,pages,progress,message}) } */
  function recognize(file, opts) {
    opts = opts || {};
    var report = opts.onProgress || function () {};
    var lang = opts.lang || "eng";
    var worker = null, pdf = null, image = null, done = 0, total = 1;

    function aborted() {
      return !!(opts.signal && opts.signal.aborted);
    }
    function checkAbort() {
      if (aborted()) throw new Error("Reading stopped.");
    }

    report({ phase: "load", progress: 0.02, message: "Opening the paper…" });

    var prep = isPdf(file)
      ? loadPdfJs().then(function () { return loadPdf(file); }).then(function (doc) { pdf = doc; })
      : Promise.resolve();

    return prep.then(function () {
      total = pdf ? pdf.numPages : 1;
      checkAbort();
      report({ phase: "load", progress: 0.05, message: "Loading the text reader…" });
      return loadTesseract();
    }).then(function () {
      checkAbort();
      return Tesseract.createWorker(lang, 1, {
        workerPath: TESS + "worker.min.js",
        corePath: TESS_CORE,
        langPath: TESS_LANG,
        logger: function (m) {
          if (m.status === "recognizing text" && !aborted()) {
            var inside = m.progress || 0;
            report({
              phase: "ocr", page: Math.min(done + 1, total), pages: total,
              progress: Math.min(0.97, 0.1 + ((done + inside) / total) * 0.88),
              message: total > 1 ? "Reading page " + Math.min(done + 1, total) + " of " + total : "Reading the image…"
            });
          }
        }
      });
    }).then(function (w) {
      worker = w;
      return worker.setParameters({ tessedit_pageseg_mode: "3", preserve_interword_spaces: "1" });
    }).then(function () {
      var texts = [];
      var chain = Promise.resolve();

      for (var n = 1; n <= total; n++) (function (page) {
        chain = chain.then(function () {
          checkAbort();
          report({
            phase: "render", page: page, pages: total,
            progress: 0.08 + ((page - 1) / total) * 0.9,
            message: pdf ? "Preparing page " + page + " of " + total : "Preparing the image…"
          });
          if (pdf) return renderPdfPage(pdf, page);
          return image || (image = imageCanvas(file));
        }).then(function (canvas) {
          checkAbort();
          report({
            phase: "ocr", page: page, pages: total,
            progress: 0.1 + ((page - 1) / total) * 0.88,
            message: pdf ? "Reading page " + page + " of " + total : "Reading the image…"
          });
          return worker.recognize(canvas).then(function (res) {
            texts.push(String((res && res.data && res.data.text) || "").trim());
            done = page;
            freeCanvas(canvas);
          });
        });
      })(n);

      return chain.then(function () { return texts; });
    }).then(function (texts) {
      if (worker) { worker.terminate(); worker = null; }
      if (pdf) { pdf.destroy(); pdf = null; }
      var text = texts.filter(Boolean).join("\n\n");
      if (text.replace(/\s/g, "").length < 40) {
        throw new Error("No readable text was found. Try a sharper scan, or paste the text instead.");
      }
      report({ phase: "done", progress: 1, message: "Done" });
      return { text: text, pages: texts.length };
    }).catch(function (err) {
      if (worker) { try { worker.terminate(); } catch (e) {} }
      if (pdf) { try { pdf.destroy(); } catch (e) {} }
      throw err;
    });
  }

  window.OBOCR = { recognize: recognize, loadPdfJs: loadPdfJs, loadTesseract: loadTesseract };
})();
