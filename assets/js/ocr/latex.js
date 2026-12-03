/* OpenBoards - question text tooling.
   Turns OCR text from a CBSE paper into clean LaTeX and splits it into
   questions you can step through one by one.

   Nothing here touches the network or the DOM, so the same file runs in the
   browser (window.OBLatex) and under Node (module.exports) for the tests. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.OBLatex = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  /* ---------- character tables ---------- */

  /* Unicode maths that OCR / copy-paste commonly produces. */
  var SYMBOLS = {
    "\u00d7": "\\times", "\u00f7": "\\div", "\u00b1": "\\pm", "\u2213": "\\mp",
    "\u00b7": "\\cdot", "\u2022": "\\cdot", "\u2212": "-", "\u2013": "-", "\u2014": "-",
    "\u2264": "\\le", "\u2265": "\\ge", "\u2260": "\\ne", "\u2248": "\\approx",
    "\u2261": "\\equiv", "\u221e": "\\infty", "\u2220": "\\angle ", "\u00b0": "^{\\circ}",
    "\u03c0": "\\pi", "\u03b8": "\\theta", "\u03b1": "\\alpha", "\u03b2": "\\beta",
    "\u03b3": "\\gamma", "\u03b4": "\\delta", "\u0394": "\\Delta ", "\u03bb": "\\lambda",
    "\u03bc": "\\mu", "\u03a9": "\\Omega", "\u03c9": "\\omega", "\u03a3": "\\Sigma",
    "\u03c3": "\\sigma", "\u03d5": "\\phi", "\u03c6": "\\phi",
    "\u2211": "\\sum", "\u220f": "\\prod", "\u222b": "\\int", "\u221a": "\\sqrt",
    "\u2208": "\\in", "\u2209": "\\notin", "\u2282": "\\subset", "\u222a": "\\cup",
    "\u2229": "\\cap", "\u21d2": "\\Rightarrow", "\u21d4": "\\Leftrightarrow",
    "\u2192": "\\to", "\u2234": "\\therefore ", "\u2235": "\\because ",
    "\u22a5": "\\perp", "\u2225": "\\parallel", "\u2245": "\\cong", "\u223c": "\\sim",
    "\u20b9": "\\text{\u20b9}", "\u00bd": "\\frac{1}{2}", "\u00bc": "\\frac{1}{4}",
    "\u00be": "\\frac{3}{4}", "\u2153": "\\frac{1}{3}", "\u2154": "\\frac{2}{3}",
    "\u215b": "\\frac{1}{8}", "\u215c": "\\frac{3}{8}", "\u215d": "\\frac{5}{8}",
    "\u215e": "\\frac{7}{8}"
  };
  var SUP = { "0": "0", "1": "1", "2": "2", "3": "3", "4": "4", "5": "5", "6": "6", "7": "7", "8": "8", "9": "9", "+": "+", "-": "-", "n": "n", "i": "i" };
  var SUB = { "0": "0", "1": "1", "2": "2", "3": "3", "4": "4", "5": "5", "6": "6", "7": "7", "8": "8", "9": "9", "+": "+", "-": "-", "n": "n", "i": "i", "x": "x" };
  var SUP_RE = /[\u2070\u00b9\u00b2\u00b3\u2074-\u2079\u207a\u207b\u207f\u2071]+/g;
  var SUB_RE = /[\u2080-\u2089\u208a\u208b\u2099\u1d62-\u1d6a]+/g;
  var SUP_MAP = { "\u2070": "0", "\u00b9": "1", "\u00b2": "2", "\u00b3": "3", "\u2074": "4", "\u2075": "5", "\u2076": "6", "\u2077": "7", "\u2078": "8", "\u2079": "9", "\u207a": "+", "\u207b": "-", "\u207f": "n", "\u2071": "i" };
  var SUB_MAP = { "\u2080": "0", "\u2081": "1", "\u2082": "2", "\u2083": "3", "\u2084": "4", "\u2085": "5", "\u2086": "6", "\u2087": "7", "\u2088": "8", "\u2089": "9", "\u208a": "+", "\u208b": "-", "\u2099": "n" };

  var FUNCS = /^(sin|cos|tan|cot|sec|cosec|csc|log|ln|lim)$/i;
  var UNITS = /^(km|cm|mm|dm|kg|mg|ml|kmph|metre|metres|meter|meters|litre|litres|liter|liters|mins|sec|secs|hr|hrs|hours?)$/i;
  var MATHWORDS = /^(alpha|beta|gamma|delta|theta|lambda|mu|omega|sigma|phi|pi|infinity)$/i;

  var MATH_CHARS = "+-*/=<>^_|()[]{}%~";
  var CONNECTIVE = ",;:()[]{}|'\" ";
  var CLOSERS = ")]}";

  /* ---------- small helpers ---------- */

  function repeat(s, n) { var out = ""; while (n-- > 0) out += s; return out; }

  function normalize(text) {
    return String(text == null ? "" : text)
      .replace(/\r\n?/g, "\n")
      .replace(/\u00a0/g, " ")
      .replace(/[\u2018\u2019\u201b]/g, "'")
      .replace(/[\u201c\u201d\u201f]/g, '"')
      .replace(/\ufb01/g, "fi").replace(/\ufb02/g, "fl")
      .replace(/[\u0966-\u096f]/g, function (c) { return String(c.charCodeAt(0) - 0x0966); })
      .replace(/\u0964/g, ".")
      .replace(/\u2026/g, "...")
      .replace(/[ \t]+/g, " ")
      .replace(/[ \t]*\n[ \t]*/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/^\s+|\s+$/g, "");
  }

  function escapeProse(s) {
    return s.replace(/[\\{}$&#%_^~]/g, function (c) {
      if (c === "\\") return "\\textbackslash{}";
      if (c === "^") return "\\textasciicircum{}";
      if (c === "~") return "\\textasciitilde{}";
      return "\\" + c;
    });
  }

  /* ---------- math cleanup ---------- */

  /* One run of already-identified maths text -> LaTeX (no $ delimiters).
     Works on messy OCR: unicode signs, "cm2", "3/4", "root(2)", "sin x". */
  function mathify(run) {
    var s = String(run);

    /* Escape characters that would otherwise be read as LaTeX. Braces are
       escaped before we start generating our own \frac{}{} braces. */
    s = s.replace(/\\/g, "\\backslash ");
    s = s.replace(/[{}$&#]/g, "\\$&");
    s = s.replace(/%/g, "\\%");

    /* Superscript / subscript unicode -> ^{...} */
    s = s.replace(SUP_RE, function (m) {
      return "^{" + m.split("").map(function (c) { return SUP_MAP[c] || ""; }).join("") + "}";
    });
    s = s.replace(SUB_RE, function (m) {
      return "_{" + m.split("").map(function (c) { return SUB_MAP[c] || ""; }).join("") + "}";
    });

    /* \u221a -> \sqrt{...} (parenthesised, single token, or a short product) */
    s = s.replace(/\u221a\s*(?:\(([^()]*)\)|([A-Za-z0-9.]+))/g, function (m, par, tok) {
      return "\\sqrt{" + (par != null ? par : tok) + "}";
    });

    /* Functions before units, so "min" stays a unit and "sin" a function. */
    s = s.replace(/\b(sin|cos|tan|cot|sec|cosec|csc|log|ln|lim)\b/gi, function (m, f) {
      f = f.toLowerCase();
      return f === "cosec" ? "\\operatorname{cosec}" : "\\" + f;
    });

    /* Units, including the OCR habit of writing cm2 instead of cm^2. */
    s = s.replace(/\b(km|cm|mm|dm|kg|mg|ml|m)\s*([23])\b/g, "\\mathrm{$1}^{$2}");
    s = s.replace(/\b(km|cm|mm|m)\s*\/\s*(h|hr|s)\b/g, "\\mathrm{$1/$2}");
    s = s.replace(/\b(km|cm|mm|dm|kg|mg|ml|kmph|metres?|meters?|litres?|liters?|mins|secs?|hrs?|hours?)\b/gi, function (m, u, off) {
      /* do not wrap the unit we already turned into \mathrm{...} */
      return s.slice(Math.max(0, off - 8), off) === "\\mathrm{" ? m : "\\mathrm{" + u + "}";
    });
    /* OCR often writes x2 / a2 for x^2 / a^2 inside an expression. */
    s = s.replace(/\b([xyzabc])\s*([23])\b/g, "$1^{$2}");

    /* Fractions: 3/4, (x+1)/(x-1), x/2. Leave km/h and friends alone. */
    s = s.replace(/(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/g, "\\frac{$1}{$2}");
    s = s.replace(/\(([^()]+)\)\s*\/\s*\(([^()]+)\)/g, "\\frac{$1}{$2}");
    s = s.replace(/\b([A-Za-z])\s*\/\s*(\d+(?:\.\d+)?)/g, "\\frac{$1}{$2}");
    s = s.replace(/\b([A-Za-z])\s*\/\s*([A-Za-z])\b/g, function (m, a, b, off) {
      /* leave \mathrm{m/s} alone; m/s and m/h are units, not fractions */
      if (/^[ms]$/.test(a + b) || s.slice(Math.max(0, off - 8), off) === "\\mathrm{") return m;
      return "\\frac{" + a + "}{" + b + "}";
    });

    /* Unicode signs -> commands */
    s = s.replace(/[\u00d7\u00f7\u00b1\u2213\u00b7\u2022\u2212\u2013\u2014\u2264\u2265\u2260\u2248\u2261\u221e\u2220\u00b0\u03c0\u03b8\u03b1\u03b2\u03b3\u03b4\u0394\u03bb\u03bc\u03a9\u03c9\u03a3\u03c3\u03d5\u03c6\u2211\u220f\u222b\u2208\u2209\u2282\u222a\u2229\u21d2\u21d4\u2192\u2234\u2235\u22a5\u2225\u2245\u223c\u20b9\u00bd\u00bc\u00be\u2153\u2154\u215b\u215c\u215d\u215e]/g, function (c) {
      return SYMBOLS[c] || c;
    });
    s = s.replace(/\*\*/g, "^");
    s = s.replace(/\*/g, "\\cdot ");
    s = s.replace(/\|\|/g, "\\parallel ");

    /* Powers: x^2, (x+1)^3, 10 ^ -2 */
    s = s.replace(/(\([^()]*\)|[A-Za-z0-9.]+)\s*\^\s*\{?([^{}\s]+)\}?/g, "$1^{$2}");

    /* Tidy spacing but keep the run compact. */
    return s.replace(/\s+/g, " ").replace(/ ?([,;:]) ?/g, "$1 ").replace(/\s+$/g, "").replace(/^\s+/g, "");
  }

  /* ---------- segmentation: prose vs maths ---------- */

  function lex(text) {
    var re = new RegExp(
      "\\d+(?:[.,]\\d+)?|" +                 // numbers
      "[A-Za-z]+|" +                          // latin words
      "[\u0900-\u097f]+|" +                   // Devanagari (Hindi papers)
      "[ \\t]+|\\n|" +
      "[+\\-*/=<>^_|()\\[\\]{}%~]|" +          // ascii maths
      "[\u00d7\u00f7\u00b1\u00b7\u2212\u2264\u2265\u2260\u2248\u2261\u221e\u2220\u00b0\u03c0\u03b8\u03b1\u03b2\u03b3\u03b4\u0394\u03bb\u03bc\u03a9\u03c9\u03a3\u03c3\u03c6\u03d5\u2211\u220f\u222b\u221a\u2208\u2209\u2282\u222a\u2229\u21d2\u21d4\u2192\u2234\u2235\u22a5\u2225\u2245\u223c\u20b9\u00bd\u00bc\u00be\u2153\u2154\u215b\u215c\u215d\u215e\u2070\u00b9\u00b2\u00b3\u2074-\u2079\u2080-\u2089]|" +
      "[\\s\\S]",                             // everything else, one char
      "g");
    var out = [], m, at = 0;
    while ((m = re.exec(text))) {
      out.push({ v: m[0], start: m.index, end: m.index + m[0].length });
      at = m.index + m[0].length;
      if (m[0].length === 0) re.lastIndex = at + 1;
    }
    return out;
  }

  function isWs(t) { return /^\s+$/.test(t.v); }
  function isNum(t) { return /^\d/.test(t.v); }
  function isWord(t) { return /^[A-Za-z]+$/.test(t.v); }
  function isDev(t) { return /^[\u0900-\u097f]+$/.test(t.v); }
  function isSingle(t) { return isWord(t) && t.v.length === 1; }
  function isMathChar(t) { return t.v.length === 1 && MATH_CHARS.indexOf(t.v) > -1; }
  function isKnownSymbol(t) { return t.v.length === 1 && (SYMBOLS[t.v] != null || SUP_MAP[t.v] != null || SUB_MAP[t.v] != null); }
  function isConnective(t) { return isWs(t) || (t.v.length === 1 && CONNECTIVE.indexOf(t.v) > -1); }
  function isPunct(t) { return t.v.length === 1 && /[.,;:!?]/.test(t.v); }

  function isBaseMath(t) {
    if (isNum(t)) return true;
    if (isMathChar(t) || isKnownSymbol(t)) return true;
    if (isWord(t) && (FUNCS.test(t.v) || UNITS.test(t.v) || MATHWORDS.test(t.v))) return true;
    return false;
  }

  /* Mark the tokens that are part of a maths expression. Returns an array of
     booleans parallel to the token list. Short capital words (AB, ABC, DE)
     count as maths when they sit next to an operator or a maths sign. */
  function markMath(tokens) {
    var mark = tokens.map(isBaseMath);
    var changed = true;
    while (changed) {
      changed = false;
      for (var i = 0; i < tokens.length; i++) {
        if (mark[i]) continue;
        var candidate = isSingle(tokens[i]) || /^[A-Z]{1,3}$/.test(tokens[i].v);
        if (!candidate) continue;
        var prev = i - 1, next = i + 1;
        while (prev >= 0 && isWs(tokens[prev])) prev--;
        while (next < tokens.length && isWs(tokens[next])) next++;
        var around = (prev >= 0 && (mark[prev] || isSingle(tokens[prev]))) ||
                     (next < tokens.length && (mark[next] || isSingle(tokens[next])));
        if (around) { mark[i] = true; changed = true; }
      }
    }
    return mark;
  }

  function qualifies(tokens, mark, start, end) {
    var hasNum = false, hasNamed = false, hasVar = false;
    for (var i = start; i <= end; i++) {
      var t = tokens[i];
      if (isNum(t)) hasNum = true;
      else if (isWord(t)) {
        if (FUNCS.test(t.v) || UNITS.test(t.v) || MATHWORDS.test(t.v)) hasNamed = true;
        else if (mark[i] || t.v.length === 1) hasVar = true;
      }
    }
    return hasNum || hasNamed || hasVar;
  }

  function trimSpan(tokens, start, end, before, after) {
    /* Keep whitespace and stray brackets out of the maths run; the caller
       writes them back as prose so words do not get glued together. */
    while (start <= end && isWs(tokens[start])) { before.push(tokens[start]); start++; }
    while (end >= start && isWs(tokens[end])) end--;
    while (start <= end && tokens[start].v.length === 1 && CLOSERS.indexOf(tokens[start].v) > -1) {
      before.push(tokens[start]);
      start++;
    }
    while (end > start && tokens[end].v.length === 1 && "([{".indexOf(tokens[end].v) > -1) {
      after.unshift(tokens[end]);
      end--;
    }
    /* A closing bracket with no opener inside the run stays prose, so the
       exported LaTeX keeps readable text around a formula. */
    var depth = 0;
    for (var k = start; k <= end; k++) {
      var v = tokens[k].v;
      if (v.length !== 1) continue;
      if ("([{".indexOf(v) > -1) depth++;
      else if (")]}".indexOf(v) > -1) depth--;
    }
    while (end > start && depth < 0 && tokens[end].v.length === 1 && ")]}".indexOf(tokens[end].v) > -1) {
      after.unshift(tokens[end]);
      end--;
      depth++;
    }
    return { start: start, end: end };
  }

  /* Convert plain text to a LaTeX string. Maths runs are wrapped in $...$,
     prose is escaped so the whole string is valid in a .tex file. */
  function toLatex(text) {
    var tokens = lex(normalize(text));
    var mark = markMath(tokens);
    var out = "", i = 0, n = tokens.length;

    while (i < n) {
      var start = i, mathStart = mark[i] ? i : -1;
      if (mathStart < 0) { out += escapeProse(tokens[i].v); i++; continue; }

      var j = i, lastMath = -1;
      while (j < n) {
        if (mark[j]) lastMath = j;
        else if (!isConnective(tokens[j])) break;
        j++;
      }
      if (lastMath < 0) { out += escapeProse(tokens[i].v); i++; continue; }

      var before = [], after = [];
      var span = trimSpan(tokens, start, lastMath, before, after);
      before.forEach(function (t) { out += escapeProse(t.v); });
      if (span.start > span.end) {
        after.forEach(function (t) { out += escapeProse(t.v); });
        i = lastMath + 1;
        continue;
      }

      var chunk = tokens.slice(span.start, span.end + 1).map(function (t) { return t.v; }).join("");
      if (qualifies(tokens, mark, span.start, span.end)) out += "$" + mathify(chunk) + "$";
      else out += escapeProse(chunk);
      after.forEach(function (t) { out += escapeProse(t.v); });

      i = lastMath + 1;
    }
    return out.replace(/\s+$/g, "").replace(/^\s+/g, "");
  }

  /* ---------- question splitting ---------- */

  var SECTION_RE = /^\s*(?:section|part)\s*[\u2013\-\u2014:.]?\s*([A-Da-d]|[IVX]{1,4}|\d{1,2})\b/i;
  var QUESTION_RE = /^\s*(?:Q(?:uestion|ues)?\.?\s*)?(\d{1,3})\s*[.)]\s*(?!\d)(.*)$/i;
  var MARKS_RE = /\s*(?:\[(\d{1,2})\]|\((\d{1,2})\s*marks?\))\s*$/i;
  var NOISE_RE = /^(?:page\s*)?\d{1,3}\s*(?:of\s*\d{1,3})?$|^(?:cbse|central board|sample question paper|marking scheme|time allowed|maximum marks|general instructions|all questions are compulsory|this question paper|question paper code|set\s*[-:]?\s*\d|roll no|name\s*:|date\s*:|day\s*:|subject\s*:)/i;

  function cleanLine(line) {
    return line.replace(/\s+/g, " ").replace(/^[\s|_\-]+|[\s|_\-]+$/g, "").trim();
  }

  function splitOptions(body) {
    /* Find (A) ... (B) ... (C) ... (D) option markers, in order. */
    var re = /(?:\(([A-Da-d])\)|(?:^|\s)([A-D])[.)]\s)/g, m, marks = [];
    while ((m = re.exec(body))) {
      var key = (m[1] || m[2] || "").toUpperCase();
      /* "at" is where the marker starts ((A) vs A.) so option text is clean. */
      var at = m[1] ? m.index : m.index + m[0].indexOf(key);
      marks.push({ key: key, at: at, end: m.index + m[0].length });
    }
    /* keep the longest strictly A,B,C,D sequence starting at each point */
    var best = null;
    for (var i = 0; i + 3 < marks.length; i++) {
      var seq = marks.slice(i, i + 4).map(function (x) { return x.key; }).join("");
      if (seq === "ABCD") { best = marks.slice(i, i + 4); break; }
    }
    if (!best) return { stem: body, options: [] };
    var stem = body.slice(0, best[0].at).trim();
    var options = [];
    for (var k = 0; k < best.length; k++) {
      var from = best[k].end;
      var to = k + 1 < best.length ? best[k + 1].at : body.length;
      options.push({ key: best[k].key, text: body.slice(from, to).trim() });
    }
    return { stem: stem, options: options };
  }

  function splitSubparts(body) {
    /* Put (i), (ii), (iii) ... on their own lines, but leave (a) options alone. */
    return body.replace(/([^\n])\s*\((i{1,3}|iv|v|vi{0,3}|ix|x)\)\s+/g, function (m, before, roman) {
      if (/[A-Za-z]$/.test(before)) return m;
      return before + "\n(" + roman + ") ";
    }).replace(/\n{2,}/g, "\n");
  }

  function stripMarks(text) {
    var marks = null;
    var t = text.replace(/(?:\s*\[(\d{1,2})\])/g, function (m, n) {
      marks = +n;
      return " ";
    });
    t = t.replace(MARKS_RE, function (m, a, b) {
      marks = +(a || b);
      return "";
    });
    t = t.replace(/[ \t]{2,}/g, " ").replace(/ *\n */g, "\n").replace(/\n{2,}/g, "\n").trim();
    return { text: t, marks: marks };
  }

  /* Split normalized OCR text into questions. Each question:
     { n, label, section, body, latex, marks, options:[{key,text,latex}] } */
  function parseQuestions(raw) {
    var text = normalize(raw);
    var lines = text.split("\n");
    var questions = [], current = null, section = "", lastN = 0, freshSection = true;

    function push(line) {
      if (!current) return;
      current.lines.push(line);
    }
    function finish() {
      if (!current) return;
      /* OCR gives one line per printed line. Join wrapped lines back into a
         paragraph, but keep "OR" and roman sub-parts on their own lines. */
      var body = "";
      current.lines.forEach(function (line) {
        if (!line) return;
        var ownLine = /^(?:OR|or)$/.test(line) || /^\((?:i|ii|iii|iv|v|vi|vii|viii|ix|x)\)/i.test(line);
        body += (body ? (ownLine ? "\n" : " ") : "") + line;
      });
      body = body.replace(/ *\n */g, "\n").replace(/\n{2,}/g, "\n").trim();
      body = body.replace(/\n(OR|or)\s+/g, function (m, word) { return "\n" + word + "\n"; });
      if (body) {
        var cleaned = stripMarks(body);
        var parts = splitOptions(cleaned.text);
        current.body = splitSubparts(parts.stem);
        current.marks = cleaned.marks;
        current.options = parts.options.map(function (o) {
          return { key: o.key, text: o.text, latex: toLatex(o.text) };
        });
        current.latex = toLatex(current.body);
        questions.push(current);
      }
      current = null;
    }

    for (var i = 0; i < lines.length; i++) {
      var line = cleanLine(lines[i]);
      if (!line) { if (current) push(""); continue; }
      if (NOISE_RE.test(line)) continue;

      var sec = line.match(SECTION_RE);
      if (sec) {
        finish();
        section = /^part/i.test(line) ? "Part " + sec[1].toUpperCase() : "Section " + sec[1].toUpperCase();
        lastN = 0;
        freshSection = true;
        continue;
      }

      var qm = line.match(QUESTION_RE);
      if (qm) {
        var n = +qm[1];
        var looksNew = questions.length === 0 || freshSection ||
          (n > lastN && n - lastN <= 12) ||
          (n <= 3 && lastN > n);
        if (looksNew) {
          finish();
          current = { n: n, label: String(n), section: section, lines: [] };
          lastN = n;
          freshSection = false;
          if (qm[2]) push(qm[2]);
          continue;
        }
      }
      if (current) push(line);
      /* text before the first question is the instructions block: skipped */
    }
    finish();

    /* No numbered questions found (a single short answer, or bad OCR):
       fall back to paragraphs so the reader still gets something usable. */
    if (!questions.length) {
      text.split(/\n{2,}/).forEach(function (para, idx) {
        var p = para.replace(/\s+/g, " ").trim();
        if (p.length < 8) return;
        var cleaned = stripMarks(p);
        var parts = splitOptions(cleaned.text);
        questions.push({
          n: idx + 1, label: String(idx + 1), section: "",
          body: splitSubparts(parts.stem), latex: toLatex(parts.stem),
          marks: cleaned.marks,
          options: parts.options.map(function (o) {
            return { key: o.key, text: o.text, latex: toLatex(o.text) };
          })
        });
      });
    }

    /* Re-number aloud-clean labels while keeping page numbers for display. */
    questions.forEach(function (q, i) {
      q.index = i;
      if (!q.latex) q.latex = toLatex(q.body || "");
      if (q.marks == null) q.marks = null;
    });
    return questions;
  }

  /* Build a complete .tex document from parsed questions. */
  function toDocument(title, questions) {
    var body = questions.map(function (q) {
      var head = "\\item[" + q.label + "]";
      var out = head + " " + (q.latex || "") + "\n";
      if (q.options && q.options.length) {
        out += "  \\begin{enumerate}[label=(\\Alph*)]\n";
        q.options.forEach(function (o) { out += "    \\item " + o.latex + "\n"; });
        out += "  \\end{enumerate}\n";
      }
      if (q.marks != null) out += "  \\hfill (" + q.marks + (q.marks === 1 ? " mark" : " marks") + ")\n";
      return out;
    }).join("\n");

    return "\\documentclass[11pt]{article}\n" +
      "\\usepackage[margin=1in]{geometry}\n" +
      "\\usepackage{amsmath,amssymb}\n" +
      "\\usepackage{enumitem}\n" +
      "\\begin{document}\n" +
      "\\section*{" + escapeProse(title || "Questions") + "}\n" +
      "\\begin{enumerate}[leftmargin=*]\n" + body + "\\end{enumerate}\n" +
      "\\end{document}\n";
  }

  return {
    normalize: normalize,
    mathify: mathify,
    toLatex: toLatex,
    parseQuestions: parseQuestions,
    splitOptions: splitOptions,
    toDocument: toDocument
  };
});
