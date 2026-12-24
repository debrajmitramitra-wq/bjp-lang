import { BJPError } from './errors.js';

export const TokenType = {
  // Literals & Identifiers
  INT: 'INT',
  FLOAT: 'FLOAT',
  STRING: 'STRING',
  FSTRING: 'FSTRING',
  BOOL: 'BOOL',
  IDENT: 'IDENT',

  // Keywords
  FN: 'FN',
  STRUCT: 'STRUCT',
  IMPORT: 'IMPORT',
  FROM: 'FROM',
  DICT: 'DICT',
  LET: 'LET',
  MUT: 'MUT',
  IF: 'IF',
  ELIF: 'ELIF',
  ELSE: 'ELSE',
  WHILE: 'WHILE',
  FOR: 'FOR',
  IN: 'IN',
  RETURN: 'RETURN',
  BREAK: 'BREAK',
  CONTINUE: 'CONTINUE',
  AND: 'AND',
  OR: 'OR',
  NOT: 'NOT',

  // Operators & Punctuation
  PLUS: 'PLUS',
  MINUS: 'MINUS',
  STAR: 'STAR',
  SLASH: 'SLASH',
  PERCENT: 'PERCENT',
  EQ: 'EQ',
  EQEQ: 'EQEQ',
  NEQ: 'NEQ',
  LT: 'LT',
  LTE: 'LTE',
  GT: 'GT',
  GTE: 'GTE',
  PLUS_EQ: 'PLUS_EQ',
  MINUS_EQ: 'MINUS_EQ',
  STAR_EQ: 'STAR_EQ',
  SLASH_EQ: 'SLASH_EQ',
  ARROW: 'ARROW',
  DOT: 'DOT',
  DOTDOT: 'DOTDOT',
  DOTDOT_EQ: 'DOTDOT_EQ',
  COLON: 'COLON',
  COMMA: 'COMMA',
  LPAREN: 'LPAREN',
  RPAREN: 'RPAREN',
  LBRACKET: 'LBRACKET',
  RBRACKET: 'RBRACKET',
  LBRACE: 'LBRACE',
  RBRACE: 'RBRACE',

  // Structure
  NEWLINE: 'NEWLINE',
  INDENT: 'INDENT',
  DEDENT: 'DEDENT',
  EOF: 'EOF',
};

const KEYWORDS = new Map([
  ['fn', TokenType.FN],
  ['struct', TokenType.STRUCT],
  ['import', TokenType.IMPORT],
  ['from', TokenType.FROM],
  ['dict', TokenType.DICT],
  ['let', TokenType.LET],
  ['mut', TokenType.MUT],
  ['if', TokenType.IF],
  ['elif', TokenType.ELIF],
  ['else', TokenType.ELSE],
  ['while', TokenType.WHILE],
  ['for', TokenType.FOR],
  ['in', TokenType.IN],
  ['return', TokenType.RETURN],
  ['break', TokenType.BREAK],
  ['continue', TokenType.CONTINUE],
  ['and', TokenType.AND],
  ['or', TokenType.OR],
  ['not', TokenType.NOT],
  ['true', TokenType.BOOL],
  ['false', TokenType.BOOL],
]);

/**
 * Indentation-aware lexer for BJP (.bjp) v0.5.0 source files.
 */
export function tokenize(source, file = '<input>') {
  const tokens = [];
  const indentStack = [0];
  const lines = source.split(/\r?\n/);
  let parenDepth = 0;

  const pushToken = (type, value, line, col) => {
    tokens.push({ type, value, line, col });
  };

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const rawLine = lines[lineIdx];
    const lineNum = lineIdx + 1;

    let indent = 0;
    let i = 0;
    while (i < rawLine.length && (rawLine[i] === ' ' || rawLine[i] === '\t')) {
      if (rawLine[i] === '\t') {
        throw new BJPError(
          'Lexer',
          'Tabs are not allowed for indentation; use spaces (4 recommended).',
          file,
          lineNum,
          i + 1,
          source
        );
      }
      indent++;
      i++;
    }

    if (i >= rawLine.length || rawLine[i] === '#') {
      continue;
    }

    if (parenDepth === 0) {
      const top = indentStack[indentStack.length - 1];
      if (indent > top) {
        indentStack.push(indent);
        pushToken(TokenType.INDENT, indent, lineNum, 1);
      } else if (indent < top) {
        while (indentStack.length > 1 && indent < indentStack[indentStack.length - 1]) {
          indentStack.pop();
          pushToken(TokenType.DEDENT, indent, lineNum, 1);
        }
        if (indent !== indentStack[indentStack.length - 1]) {
          throw new BJPError(
            'Lexer',
            `Inconsistent indentation level (${indent} spaces).`,
            file,
            lineNum,
            1,
            source
          );
        }
      }
    }

    while (i < rawLine.length) {
      const ch = rawLine[i];
      const col = i + 1;

      if (ch === ' ' || ch === '\t') {
        i++;
        continue;
      }

      if (ch === '#') {
        break;
      }

      // F-String or normal String literal
      if (
        ((ch === 'f' || ch === 'F') && (rawLine[i + 1] === '"' || rawLine[i + 1] === "'")) ||
        ch === '"' ||
        ch === "'"
      ) {
        const isFString = ch === 'f' || ch === 'F';
        if (isFString) i++;
        const quote = rawLine[i];
        i++;
        let str = '';
        let closed = false;
        while (i < rawLine.length) {
          const c = rawLine[i];
          if (c === '\\') {
            i++;
            if (i >= rawLine.length) break;
            const esc = rawLine[i];
            if (esc === 'n') str += '\n';
            else if (esc === 't') str += '\t';
            else if (esc === 'r') str += '\r';
            else if (esc === '\\') str += '\\';
            else if (esc === quote) str += quote;
            else str += esc;
            i++;
          } else if (c === quote) {
            closed = true;
            i++;
            break;
          } else {
            str += c;
            i++;
          }
        }
        if (!closed) {
          throw new BJPError('Lexer', 'Unterminated string literal.', file, lineNum, col, source);
        }
        pushToken(isFString ? TokenType.FSTRING : TokenType.STRING, str, lineNum, col);
        continue;
      }

      // Number literal (int or float, supports '_' separators)
      if (ch >= '0' && ch <= '9') {
        const start = i;
        let isFloat = false;
        while (i < rawLine.length && ((rawLine[i] >= '0' && rawLine[i] <= '9') || rawLine[i] === '_')) {
          i++;
        }
        if (rawLine[i] === '.' && rawLine[i + 1] !== '.' && rawLine[i + 1] >= '0' && rawLine[i + 1] <= '9') {
          isFloat = true;
          i++;
          while (i < rawLine.length && ((rawLine[i] >= '0' && rawLine[i] <= '9') || rawLine[i] === '_')) {
            i++;
          }
        }
        const rawNum = rawLine.slice(start, i).replace(/_/g, '');
        if (isFloat) {
          pushToken(TokenType.FLOAT, parseFloat(rawNum), lineNum, col);
        } else {
          pushToken(TokenType.INT, BigInt(rawNum), lineNum, col);
        }
        continue;
      }

      // Identifiers & Keywords
      if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_') {
        const start = i;
        while (
          i < rawLine.length &&
          ((rawLine[i] >= 'a' && rawLine[i] <= 'z') ||
            (rawLine[i] >= 'A' && rawLine[i] <= 'Z') ||
            (rawLine[i] >= '0' && rawLine[i] <= '9') ||
            rawLine[i] === '_')
        ) {
          i++;
        }
        const word = rawLine.slice(start, i);
        const kw = KEYWORDS.get(word);
        if (kw === TokenType.BOOL) {
          pushToken(TokenType.BOOL, word === 'true', lineNum, col);
        } else if (kw) {
          pushToken(kw, word, lineNum, col);
        } else {
          pushToken(TokenType.IDENT, word, lineNum, col);
        }
        continue;
      }

      // Multi-char operators
      const two = rawLine.slice(i, i + 2);
      const three = rawLine.slice(i, i + 3);
      if (three === '..=') {
        pushToken(TokenType.DOTDOT_EQ, '..=', lineNum, col);
        i += 3;
        continue;
      }
      if (two === '..') {
        pushToken(TokenType.DOTDOT, '..', lineNum, col);
        i += 2;
        continue;
      }
      if (two === '->') {
        pushToken(TokenType.ARROW, '->', lineNum, col);
        i += 2;
        continue;
      }
      if (two === '==') {
        pushToken(TokenType.EQEQ, '==', lineNum, col);
        i += 2;
        continue;
      }
      if (two === '!=') {
        pushToken(TokenType.NEQ, '!=', lineNum, col);
        i += 2;
        continue;
      }
      if (two === '<=') {
        pushToken(TokenType.LTE, '<=', lineNum, col);
        i += 2;
        continue;
      }
      if (two === '>=') {
        pushToken(TokenType.GTE, '>=', lineNum, col);
        i += 2;
        continue;
      }
      if (two === '+=') {
        pushToken(TokenType.PLUS_EQ, '+=', lineNum, col);
        i += 2;
        continue;
      }
      if (two === '-=') {
        pushToken(TokenType.MINUS_EQ, '-=', lineNum, col);
        i += 2;
        continue;
      }
      if (two === '*=') {
        pushToken(TokenType.STAR_EQ, '*=', lineNum, col);
        i += 2;
        continue;
      }
      if (two === '/=') {
        pushToken(TokenType.SLASH_EQ, '/=', lineNum, col);
        i += 2;
        continue;
      }

      const singles = {
        '+': TokenType.PLUS,
        '-': TokenType.MINUS,
        '*': TokenType.STAR,
        '/': TokenType.SLASH,
        '%': TokenType.PERCENT,
        '=': TokenType.EQ,
        '<': TokenType.LT,
        '>': TokenType.GT,
        '.': TokenType.DOT,
        ':': TokenType.COLON,
        ',': TokenType.COMMA,
        '(': TokenType.LPAREN,
        ')': TokenType.RPAREN,
        '[': TokenType.LBRACKET,
        ']': TokenType.RBRACKET,
        '{': TokenType.LBRACE,
        '}': TokenType.RBRACE,
      };
      if (singles[ch]) {
        if (ch === '(' || ch === '[' || ch === '{') parenDepth++;
        if (ch === ')' || ch === ']' || ch === '}') parenDepth = Math.max(0, parenDepth - 1);
        pushToken(singles[ch], ch, lineNum, col);
        i++;
        continue;
      }

      throw new BJPError('Lexer', `Unexpected character '${ch}'.`, file, lineNum, col, source);
    }

    if (parenDepth === 0) {
      pushToken(TokenType.NEWLINE, '\\n', lineNum, rawLine.length + 1);
    }
  }

  const eofLine = lines.length + 1;
  while (indentStack.length > 1) {
    indentStack.pop();
    pushToken(TokenType.DEDENT, 0, eofLine, 1);
  }
  pushToken(TokenType.EOF, null, eofLine, 1);
  return tokens;
}
