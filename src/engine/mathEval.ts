// Safe recursive-descent math expression evaluator (no eval / Function)
// Follows standard math precedence: parentheses > functions/primary > power (right-assoc) > unary (+/-) > mul/div > add/sub

const FUNCTIONS = new Set(['sin', 'cos', 'tan', 'sqrt', 'abs', 'log', 'ln']);

function insertImplicitMultiplication(expr: string): string {
  // Normalize whitespace and unicode operators
  let s = expr
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/−/g, '-')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3');

  // Insert * between:
  // 1) digit or ')' followed by '(', 'x', or a function/constant letter
  s = s.replace(/(\d|\))(?=[a-z(])/g, '$1*');
  // 2) 'x' followed by '(', digit, or another 'x'
  s = s.replace(/x(?=[(\dx])/g, 'x*');
  // 3) 'pi' or 'e' followed by '(' or digit or 'x'
  s = s.replace(/(pi|e)(?=[(\dx])/g, '$1*');

  return s;
}

export function evaluateMathExpression(expr: string, xVal: number): number {
  if (!expr || typeof expr !== 'string') return NaN;
  const normalized = insertImplicitMultiplication(expr);
  if (!normalized) return NaN;

  // Reject consecutive binary operators like ++, **, //, +*, etc.
  if (/[*/^]{2,}/.test(normalized) || /^[*/^]/.test(normalized) || /[+\-*/^]$/.test(normalized)) {
    return NaN;
  }

  let pos = 0;
  let hasError = false;

  function peek(): string {
    return normalized[pos] || '';
  }

  function consume(): string {
    return normalized[pos++] || '';
  }

  function parseExpression(): number {
    let val = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const rhs = parseTerm();
      val = op === '+' ? val + rhs : val - rhs;
    }
    return val;
  }

  function parseTerm(): number {
    let val = parseUnary();
    while (peek() === '*' || peek() === '/') {
      const op = consume();
      const rhs = parseUnary();
      val = op === '*' ? val * rhs : rhs === 0 ? NaN : val / rhs;
    }
    return val;
  }

  // Unary +/- has LOWER precedence than exponentiation so -x^2 === -(x^2)
  function parseUnary(): number {
    if (peek() === '-') {
      consume();
      return -parseUnary();
    }
    if (peek() === '+') {
      consume();
      return parseUnary();
    }
    return parsePower();
  }

  function parsePower(): number {
    const base = parsePrimary();
    if (peek() === '^') {
      consume();
      const exp = parseUnary(); // Right-associative and allows x^-2
      return Math.pow(base, exp);
    }
    return base;
  }

  function parsePrimary(): number {
    if (peek() === '(') {
      consume();
      const val = parseExpression();
      if (peek() !== ')') {
        hasError = true;
        return NaN;
      }
      consume();
      return val;
    }

    if (/[a-z]/.test(peek())) {
      let ident = '';
      while (/[a-z]/.test(peek())) {
        ident += consume();
      }
      if (ident === 'x') return xVal;
      if (ident === 'pi') return Math.PI;
      if (ident === 'e') return Math.E;

      if (FUNCTIONS.has(ident) && peek() === '(') {
        consume();
        const arg = parseExpression();
        if (peek() !== ')') {
          hasError = true;
          return NaN;
        }
        consume();
        switch (ident) {
          case 'sin':
            return Math.sin(arg);
          case 'cos':
            return Math.cos(arg);
          case 'tan':
            return Math.tan(arg);
          case 'sqrt':
            return Math.sqrt(arg);
          case 'abs':
            return Math.abs(arg);
          case 'log':
            return Math.log10(arg);
          case 'ln':
            return Math.log(arg);
        }
      }
      hasError = true;
      return NaN;
    }

    let numStr = '';
    let dotCount = 0;
    while (/[\d.]/.test(peek())) {
      const ch = consume();
      if (ch === '.') dotCount++;
      numStr += ch;
    }
    if (numStr.length > 0 && dotCount <= 1 && numStr !== '.') {
      return parseFloat(numStr);
    }

    hasError = true;
    return NaN;
  }

  try {
    const result = parseExpression();
    if (hasError || pos < normalized.length) {
      return NaN;
    }
    return result;
  } catch {
    return NaN;
  }
}

export function isValidMathExpression(expr: string): boolean {
  const v = evaluateMathExpression(expr, 1);
  if (Number.isFinite(v)) return true;
  // Also test x=2 in case x=1 was a pole (e.g. 1/(x-1))
  return Number.isFinite(evaluateMathExpression(expr, 2));
}
