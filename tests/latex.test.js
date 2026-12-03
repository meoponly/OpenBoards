/* OpenBoards - tests for the question / LaTeX engine.
   Run with: node --test tests/
   No dependencies, no browser needed. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const L = require("../assets/js/ocr/latex.js");
const SAMPLE = require("../assets/js/ocr/sample.js");
const FIXTURE = fs.readFileSync(path.join(__dirname, "fixtures", "sample-ocr.txt"), "utf8");

function balanced(tex) {
  const marks = (tex.match(/\$/g) || []).length;
  assert.equal(marks % 2, 0, "unbalanced $ in: " + tex);
}

test("normalize cleans OCR punctuation and keeps line breaks", () => {
  const out = L.normalize("a  b\r\n\r\n\r\nc\u00a0d \u2018q\u2019");
  assert.equal(out, "a b\n\nc d 'q'");
});

test("toLatex wraps maths in $...$ with clean spacing", () => {
  const cases = [
    ["If x2 - 5x + 6 = 0, then the roots are", "If $x^{2} - 5x + 6 = 0$, then the roots are"],
    ["The area is 154 cm2.", "The area is $154 \\mathrm{cm}^{2}$."],
    ["Take \u03c0 = 22/7", "Take $\\pi = \\frac{22}{7}$"],
    ["Find \u221a(2x + 1) when x = 4.", "Find $\\sqrt{2x + 1}$ when $x = 4$."],
    ["sin 30\u00b0 + cos 60\u00b0", "$\\sin 30^{\\circ} + \\cos 60^{\\circ}$"],
    ["In \u0394ABC, DE || BC.", "In $\\Delta ABC, DE \\parallel BC$."],
    ["Solve 3/4 x - 7 = 5", "Solve $\\frac{3}{4} x - 7 = 5$"],
    ["Speed is 90 km/h", "Speed is $90 \\mathrm{km/h}$"],
    ["Show that 1/2 + 1/3 = 5/6", "Show that $\\frac{1}{2} + \\frac{1}{3} = \\frac{5}{6}$"],
    ["x = 2, y = 3", "$x = 2, y = 3$"]
  ];
  for (const [input, expected] of cases) {
    const out = L.toLatex(input);
    assert.equal(out, expected, input);
    balanced(out);
  }
});

test("prose stays prose", () => {
  assert.equal(L.toLatex("well-known result"), "well-known result");
  assert.equal(L.toLatex("A bag of apples"), "A bag of apples");
  assert.equal(L.toLatex("Read the question carefully."), "Read the question carefully.");
});

test("prose that reaches LaTeX is escaped", () => {
  assert.equal(L.toLatex("a & b"), "a \\& b");
  assert.equal(L.toLatex("50% of 100"), "$50\\%$ of $100$");
});

test("parseQuestions reads sections, marks, options and bodies", () => {
  const qs = L.parseQuestions(FIXTURE);
  assert.equal(qs.length, 7);

  assert.equal(qs[0].section, "Section A");
  assert.equal(qs[0].marks, 1);
  assert.equal(qs[0].options.length, 4);
  assert.deepEqual(qs[0].options.map((o) => o.key), ["A", "B", "C", "D"]);
  assert.equal(qs[0].options[1].latex, "$-2, -3$");

  assert.equal(qs[2].marks, 1);
  assert.equal(qs[2].options.length, 0);

  assert.equal(qs[3].section, "Section B");
  assert.equal(qs[3].marks, 2);
  assert.match(qs[3].body, /OR/);
  assert.equal(qs[3].n, 4);

  assert.equal(qs[5].section, "Section C");
  assert.equal(qs[5].marks, 3);
  assert.match(qs[5].latex, /\\mathrm\{cm\}/);
  assert.doesNotMatch(qs[5].latex, /\[3\]/);

  qs.forEach((q) => balanced(q.latex));
});

test("parseQuestions accepts a new section that restarts or jumps in numbering", () => {
  const text = [
    "SECTION A",
    "1. First part. [1]",
    "SECTION B",
    "21. Twenty first. [3]",
    "22. Twenty second. [2]"
  ].join("\n");
  const qs = L.parseQuestions(text);
  assert.deepEqual(qs.map((q) => q.n), [1, 21, 22]);
  assert.deepEqual(qs.map((q) => q.section), ["Section A", "Section B", "Section B"]);
  assert.deepEqual(qs.map((q) => q.marks), [1, 3, 2]);
});

test("parseQuestions keeps unnumbered text usable", () => {
  const text = "Find the value of x if 2x + 3 = 11.\n\nProve that the angles of a triangle add to 180 degrees.";
  const qs = L.parseQuestions(text);
  assert.equal(qs.length, 2);
  assert.match(qs[0].latex, /2x \+ 3 = 11/);
});

test("parseQuestions skips page headers and instructions", () => {
  const text = [
    "CBSE",
    "Time Allowed: 3 hours",
    "Maximum Marks: 80",
    "General Instructions: All questions are compulsory.",
    "1. What is 2 + 2? [1]"
  ].join("\n");
  const qs = L.parseQuestions(text);
  assert.equal(qs.length, 1);
  assert.equal(qs[0].latex, "What is $2 + 2$?");
});

test("splitOptions understands both (A) and A. markers", () => {
  const a = L.splitOptions("Pick one (A) 1 (B) 2 (C) 3 (D) 4");
  assert.equal(a.stem, "Pick one");
  assert.deepEqual(a.options.map((o) => o.text), ["1", "2", "3", "4"]);

  const b = L.splitOptions("Pick one A. 1 B. 2 C. 3 D. 4");
  assert.equal(b.stem, "Pick one");
  assert.equal(b.options.length, 4);

  const c = L.splitOptions("No options here (i) and (ii)");
  assert.equal(c.options.length, 0);
});

test("toDocument builds a compilable LaTeX skeleton", () => {
  const qs = L.parseQuestions(FIXTURE);
  const tex = L.toDocument("Maths & Science_2026", qs);
  assert.match(tex, /\\documentclass\[11pt\]\{article\}/);
  assert.match(tex, /\\usepackage\{amsmath,amssymb\}/);
  assert.match(tex, /\\section\*\{Maths \\& Science\\_2026\}/);
  assert.match(tex, /\\item\[1\]/);
  assert.match(tex, /\(1 mark\)/);
  assert.match(tex, /\(3 marks\)/);
  assert.match(tex, /\\begin\{enumerate\}\[label=\(\\Alph\*\)\]/);
  assert.match(tex, /\\end\{document\}/);
  balanced(tex);
});

test("sample text can be parsed", () => {
  const qs = L.parseQuestions(SAMPLE);
  assert.ok(qs.length >= 6);
  qs.forEach((q) => balanced(q.latex));
});

test("mathify handles the awkward OCR forms", () => {
  assert.equal(L.mathify("x2 + 1"), "x^{2} + 1");
  assert.equal(L.mathify("cm2"), "\\mathrm{cm}^{2}");
  assert.equal(L.mathify("a/b"), "\\frac{a}{b}");
  assert.equal(L.mathify("sin x"), "\\sin x");
  assert.equal(L.mathify("m/s"), "\\mathrm{m/s}");
});
