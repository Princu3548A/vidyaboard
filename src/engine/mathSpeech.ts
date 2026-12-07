// Converts mathematical expressions, Unicode math, and LaTeX into natural spoken English
// Maintains mathematical meaning while removing all $, \, {, } delimiters.

const SUPERSCRIPT_DIGITS: Record<string, string> = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4',
  '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
};

const SUBSCRIPT_DIGITS: Record<string, string> = {
  '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4',
  '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
};

function speakExponent(exp: string): string {
  const clean = exp.trim();
  if (clean === '2') return ' squared ';
  if (clean === '3') return ' cubed ';
  return ` raised to the power of ${clean} `;
}

export function mathToSpeech(raw: string): string {
  if (!raw) return '';

  let s = raw
    // Strip display/inline LaTeX delimiters
    .replace(/\$\$/g, ' ')
    .replace(/\$/g, ' ')
    .replace(/\\\[|\\\]|\\\(|\\\)/g, ' ')
    // Handle \text{...}, \mathrm{...}, \mathbf{...}
    .replace(/\\(?:text|mathrm|mathbf|textbf)\{([^}]*)\}/g, ' $1 ')
    // Handle \begin{aligned} ... \end{aligned}
    .replace(/\\begin\{[^}]+\}|\\end\{[^}]+\}/g, ' ')
    .replace(/\\\\/g, ', ')
    .replace(/&/g, ' ');

  // Convert Unicode superscripts (e.g., x², b², 10³)
  s = s.replace(/([a-zA-Z0-9)])([⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g, (_m, base: string, sups: string) => {
    const exp = sups
      .split('')
      .map((c) => SUPERSCRIPT_DIGITS[c] || c)
      .join('');
    return `${base}${speakExponent(exp)}`;
  });

  // Convert Unicode subscripts (e.g., a₁, x₂)
  s = s.replace(/([a-zA-Z])([₀₁₂₃₄₅₆₇₈₉]+)/g, (_m, base: string, subs: string) => {
    const num = subs
      .split('')
      .map((c) => SUBSCRIPT_DIGITS[c] || c)
      .join('');
    return `${base} ${num}`;
  });

  // Convert \sqrt[n]{x} and \sqrt{x} and √(x) / √x
  s = s
    .replace(/\\sqrt\[([^\]]+)\]\{([^}]+)\}/g, ' $1th root of $2 ')
    .replace(/\\sqrt\{([^}]+)\}/g, ' square root of $1 ')
    .replace(/√\(([^)]+)\)/g, ' square root of $1 ')
    .replace(/√([a-zA-Z0-9]+)/g, ' square root of $1 ');

  // Convert \frac{num}{den} (handles inner expressions after sqrt conversion)
  for (let i = 0; i < 3; i++) {
    s = s.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, ' $1 divided by $2 ');
  }

  // Convert caret powers like x^2, x^3, x^{5}, x^5
  s = s
    .replace(/\^\{([^}]+)\}/g, (_m, exp: string) => speakExponent(exp))
    .replace(/\^([a-zA-Z0-9]+)/g, (_m, exp: string) => speakExponent(exp));

  // Convert LaTeX commands & Unicode math symbols
  s = s
    .replace(/\\pm\b|±/g, ' plus or minus ')
    .replace(/\\neq\b|≠|!=/g, ' is not equal to ')
    .replace(/\\leq?\b|≤|<=/g, ' is less than or equal to ')
    .replace(/\\geq?\b|≥|>=/g, ' is greater than or equal to ')
    .replace(/\\approx\b|≈/g, ' is approximately ')
    .replace(/\\(?:implies|Rightarrow)\b|⇒/g, ' implies ')
    .replace(/\\(?:rightarrow|to)\b|→/g, ' gives ')
    .replace(/\\times\b|×/g, ' times ')
    .replace(/\\cdot\b|·/g, ' times ')
    .replace(/\\div\b|÷/g, ' divided by ')
    .replace(/\\pi\b|π/g, ' pi ')
    .replace(/\\theta\b|θ/g, ' theta ')
    .replace(/\\alpha\b|α/g, ' alpha ')
    .replace(/\\beta\b|β/g, ' beta ')
    .replace(/\\Delta\b|Δ/g, ' delta ')
    .replace(/\\infty\b|∞/g, ' infinity ')
    .replace(/\^\\circ|\\degree\b|°/g, ' degrees ')
    .replace(/\\sin\b/g, ' sine ')
    .replace(/\\cos\b/g, ' cosine ')
    .replace(/\\tan\b/g, ' tangent ')
    .replace(/\\log\b/g, ' log ')
    .replace(/\\quad\b|\\qquad\b/g, ', ');

  // Convert inline fractions like x/y or 1/2 (not URLs)
  s = s.replace(/\b([a-zA-Z0-9]+)\s*\/\s*([a-zA-Z0-9]+)\b/g, '$1 divided by $2');

  // Operators & symbols (keep hyphenated English words intact by requiring spaces or math context)
  s = s
    .replace(/=/g, ' equals ')
    .replace(/\+/g, ' plus ')
    .replace(/(^|\s|[a-zA-Z0-9)])-(?=\s|[a-zA-Z0-9(])/g, '$1 minus ')
    .replace(/\*/g, ' times ')
    .replace(/</g, ' is less than ')
    .replace(/>/g, ' is greater than ');

  // Separate adjacent coefficients and variables like 4ac -> 4 a c, 2x -> 2 x, ax -> a x
  s = s
    .replace(/\b(\d+)([a-zA-Z])\b/g, '$1 $2')
    .replace(/\b4ac\b/g, '4 a c')
    .replace(/\b2ab\b/g, '2 a b')
    .replace(/\bax\b/g, 'a x')
    .replace(/\bbx\b/g, 'b x');

  // Remove any leftover LaTeX backslashes or braces
  s = s
    .replace(/\\[a-zA-Z]+/g, ' ')
    .replace(/[{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return s;
}
