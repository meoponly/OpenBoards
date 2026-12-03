/* OpenBoards - demo text for the question reader.
   A short, OCR-flavoured sample so the feature can be tried without a PDF.
   Deliberately messy: "x2" instead of x^2, "cm2" instead of cm^2, stray marks. */
(function (root) {
  var TEXT = [
    "CBSE",
    "SAMPLE QUESTION PAPER 2026",
    "Time Allowed: 3 hours            Maximum Marks: 80",
    "General Instructions: All questions are compulsory.",
    "",
    "SECTION A",
    "1. If x2 - 5x + 6 = 0, then the roots are",
    "(A) 2, 3    (B) -2, -3    (C) 1, 6    (D) -1, -6    [1]",
    "2. The value of sin 30\u00b0 + cos 60\u00b0 is",
    "(A) 1/2    (B) 1    (C) 3/2    (D) 0    [1]",
    "3. The area of a circle is 154 cm2. Find its radius. (Take \u03c0 = 22/7)    [2]",
    "",
    "SECTION B",
    "4. In \u0394ABC, DE || BC. If AD = 3 cm, DB = 5 cm and AE = 4.5 cm, find EC.    [3]",
    "5. Prove that \u221a5 is irrational.    [3]",
    "",
    "SECTION C",
    "6. Solve for x: 3/4 x - 7 = 5.    [2]",
    "",
    "7. The sum of the first 20 terms of an AP is 400 and its first term is 5. Find the common difference.    [3]"
  ].join("\n");

  if (typeof module === "object" && module.exports) module.exports = TEXT;
  if (root) root.OBQ_SAMPLE = TEXT;
})(typeof globalThis !== "undefined" ? globalThis : this);
