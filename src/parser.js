import { BJPError } from './errors.js';
import { TokenType, tokenize } from './lexer.js';

/**
 * Recursive-descent parser turning BJP v0.5.0 tokens into a structured AST.
 */
export function parse(tokens, file = '<input>', source = '') {
  let pos = 0;

  const peek = (offset = 0) => tokens[pos + offset] ?? tokens[tokens.length - 1];
  const advance = () => tokens[pos++];
  const check = (type) => peek().type === type;
  const match = (...types) => {
    if (types.includes(peek().type)) return advance();
    return null;
  };
  const expect = (type, msg) => {
    if (check(type)) return advance();
    const tok = peek();
    throw new BJPError('Parser', msg ?? `Expected ${type}, found ${tok.type}.`, file, tok.line, tok.col, source);
  };
  const skipNewlines = () => {
    while (match(TokenType.NEWLINE)) {
      // skip blank newlines
    }
  };

  function parseType() {
    let baseType;
    if (match(TokenType.DICT)) {
      expect(TokenType.LT, "Expected '<' after 'dict' (e.g., dict<str, int>).");
      const keyType = parseType();
      expect(TokenType.COMMA, "Expected ',' between dict key and value types.");
      const valType = parseType();
      expect(TokenType.GT, "Expected '>' after dict value type.");
      baseType = `dict<${keyType},${valType}>`;
    } else {
      const tok = expect(TokenType.IDENT, 'Expected type name (e.g., int, float, bool, str, or struct name).');
      baseType = tok.value;
    }

    while (match(TokenType.LBRACKET)) {
      expect(TokenType.RBRACKET, "Expected ']' after '[' in array type.");
      baseType = `${baseType}[]`;
    }
    return baseType;
  }

  function parseBlock() {
    expect(TokenType.COLON, "Expected ':' before block.");
    expect(TokenType.NEWLINE, 'Expected newline after ":".');
    skipNewlines();
    expect(TokenType.INDENT, 'Expected indented block.');

    const body = [];
    while (!check(TokenType.DEDENT) && !check(TokenType.EOF)) {
      skipNewlines();
      if (check(TokenType.DEDENT) || check(TokenType.EOF)) break;
      body.push(parseStatement());
      skipNewlines();
    }
    expect(TokenType.DEDENT, 'Expected end of indented block.');
    return body;
  }

  function parseProgram() {
    const imports = [];
    const structs = [];
    const functions = [];
    const topStmts = [];
    skipNewlines();
    while (!check(TokenType.EOF)) {
      if (check(TokenType.IMPORT) || check(TokenType.FROM)) {
        imports.push(parseImportStmt());
      } else if (check(TokenType.STRUCT)) {
        structs.push(parseStructDecl());
      } else if (check(TokenType.FN)) {
        functions.push(parseFnDecl(null));
      } else if (check(TokenType.IDENT) && peek().value === 'def') {
        const tok = peek();
        throw new BJPError(
          'Parser',
          "In BJP, functions start with 'fn' instead of 'def' (example: fn greet(name: str):).",
          file,
          tok.line,
          tok.col,
          source
        );
      } else {
        topStmts.push(parseStatement());
      }
      skipNewlines();
    }
    if (topStmts.length > 0) {
      if (functions.some((f) => f.name === 'main')) {
        throw new BJPError(
          'Parser',
          "Cannot mix top-level statements with 'fn main():'. Move top-level code into 'main' or remove 'fn main():'.",
          file,
          topStmts[0].line,
          topStmts[0].col,
          source
        );
      }
      functions.push({
        kind: 'FnDecl',
        name: 'main',
        ownerStruct: null,
        params: [],
        returnType: 'void',
        body: topStmts,
        line: topStmts[0].line,
        col: topStmts[0].col,
      });
    }
    return { kind: 'Program', imports, structs, functions };
  }

  function parseImportStmt() {
    const tok = peek();
    if (match(TokenType.IMPORT)) {
      if (check(TokenType.STRING)) {
        const pathTok = advance();
        expectLineEnd();
        return { kind: 'ImportStmt', isStd: false, path: pathTok.value, names: null, line: tok.line, col: tok.col };
      }
      const modTok = expect(TokenType.IDENT, "Expected module name or file path string after 'import'.");
      expectLineEnd();
      return { kind: 'ImportStmt', isStd: true, name: modTok.value, names: null, line: tok.line, col: tok.col };
    }
    expect(TokenType.FROM);
    let isStd = false;
    let target;
    if (check(TokenType.STRING)) {
      target = advance().value;
    } else {
      isStd = true;
      target = expect(TokenType.IDENT, "Expected module name or path after 'from'.").value;
    }
    expect(TokenType.IMPORT, "Expected 'import' in from-import statement.");
    const names = [];
    do {
      names.push(expect(TokenType.IDENT, 'Expected symbol name to import.').value);
    } while (match(TokenType.COMMA));
    expectLineEnd();
    return {
      kind: 'ImportStmt',
      isStd,
      name: isStd ? target : null,
      path: isStd ? null : target,
      names,
      line: tok.line,
      col: tok.col,
    };
  }

  function parseStructDecl() {
    const tok = expect(TokenType.STRUCT);
    const nameTok = expect(TokenType.IDENT, 'Expected struct name.');
    expect(TokenType.COLON, "Expected ':' after struct name.");
    expect(TokenType.NEWLINE, "Expected newline after struct header.");
    skipNewlines();
    expect(TokenType.INDENT, 'Expected indented struct body.');

    const fields = [];
    const methods = [];

    while (!check(TokenType.DEDENT) && !check(TokenType.EOF)) {
      skipNewlines();
      if (check(TokenType.DEDENT) || check(TokenType.EOF)) break;
      if (check(TokenType.FN)) {
        methods.push(parseFnDecl(nameTok.value));
      } else {
        const mutable = Boolean(match(TokenType.MUT));
        const fieldTok = expect(TokenType.IDENT, 'Expected field name or method inside struct.');
        expect(TokenType.COLON, `Expected ':' and type for field '${fieldTok.value}'.`);
        const fieldType = parseType();
        expectLineEnd();
        fields.push({
          name: fieldTok.value,
          type: fieldType,
          mutable,
          line: fieldTok.line,
          col: fieldTok.col,
        });
      }
      skipNewlines();
    }
    expect(TokenType.DEDENT, 'Expected end of struct body.');

    return {
      kind: 'StructDecl',
      name: nameTok.value,
      fields,
      methods,
      line: tok.line,
      col: tok.col,
    };
  }

  function parseFnDecl(ownerStruct = null) {
    const fnTok = expect(TokenType.FN);
    const nameTok = expect(TokenType.IDENT, 'Expected function name.');
    expect(TokenType.LPAREN, "Expected '(' after function name.");

    const params = [];
    if (!check(TokenType.RPAREN)) {
      do {
        const paramTok = expect(TokenType.IDENT, 'Expected parameter name.');
        if (ownerStruct && paramTok.value === 'self' && params.length === 0 && !check(TokenType.COLON)) {
          params.push({ name: 'self', type: ownerStruct, line: paramTok.line, col: paramTok.col });
        } else {
          expect(TokenType.COLON, `Expected ':' and type for parameter '${paramTok.value}'.`);
          const paramType = parseType();
          params.push({ name: paramTok.value, type: paramType, line: paramTok.line, col: paramTok.col });
        }
      } while (match(TokenType.COMMA));
    }
    expect(TokenType.RPAREN, "Expected ')' after parameters.");

    let returnType = 'void';
    if (match(TokenType.ARROW)) {
      returnType = parseType();
    }

    const body = parseBlock();
    return {
      kind: 'FnDecl',
      name: nameTok.value,
      ownerStruct,
      params,
      returnType,
      body,
      line: fnTok.line,
      col: fnTok.col,
    };
  }

  function parseStatement() {
    const tok = peek();

    if (tok.type === TokenType.LET) return parseLetStmt();
    if (tok.type === TokenType.IF) return parseIfStmt();
    if (tok.type === TokenType.WHILE) return parseWhileStmt();
    if (tok.type === TokenType.FOR) return parseForStmt();
    if (tok.type === TokenType.RETURN) return parseReturnStmt();
    if (tok.type === TokenType.BREAK) {
      advance();
      expectLineEnd();
      return { kind: 'BreakStmt', line: tok.line, col: tok.col };
    }
    if (tok.type === TokenType.CONTINUE) {
      advance();
      expectLineEnd();
      return { kind: 'ContinueStmt', line: tok.line, col: tok.col };
    }

    const expr = parseExpression();
    if (
      check(TokenType.EQ) ||
      check(TokenType.PLUS_EQ) ||
      check(TokenType.MINUS_EQ) ||
      check(TokenType.STAR_EQ) ||
      check(TokenType.SLASH_EQ)
    ) {
      const opTok = advance();
      const value = parseExpression();
      expectLineEnd();

      if (expr.kind === 'Ident') {
        return { kind: 'AssignStmt', name: expr.name, op: opTok.value, value, line: opTok.line, col: opTok.col };
      }
      if (expr.kind === 'IndexExpr') {
        return {
          kind: 'IndexAssignStmt',
          target: expr.target,
          index: expr.index,
          op: opTok.value,
          value,
          line: opTok.line,
          col: opTok.col,
        };
      }
      if (expr.kind === 'MemberExpr') {
        return {
          kind: 'MemberAssignStmt',
          object: expr.object,
          property: expr.property,
          op: opTok.value,
          value,
          line: opTok.line,
          col: opTok.col,
        };
      }
      throw new BJPError('Parser', 'Invalid assignment target.', file, opTok.line, opTok.col, source);
    }

    expectLineEnd();
    return { kind: 'ExprStmt', expr, line: tok.line, col: tok.col };
  }

  function expectLineEnd() {
    if (check(TokenType.NEWLINE) || check(TokenType.EOF) || check(TokenType.DEDENT)) {
      match(TokenType.NEWLINE);
      return;
    }
    const tok = peek();
    throw new BJPError('Parser', `Expected end of line, found ${tok.type}.`, file, tok.line, tok.col, source);
  }

  function parseLetStmt() {
    const letTok = expect(TokenType.LET);
    const mutable = Boolean(match(TokenType.MUT));
    const nameTok = expect(TokenType.IDENT, 'Expected variable name after let.');

    let declaredType = null;
    if (match(TokenType.COLON)) {
      declaredType = parseType();
    }
    expect(TokenType.EQ, `Expected '=' in declaration of '${nameTok.value}'.`);
    const init = parseExpression();
    expectLineEnd();

    return {
      kind: 'LetStmt',
      name: nameTok.value,
      mutable,
      declaredType,
      init,
      line: letTok.line,
      col: letTok.col,
    };
  }

  function parseIfStmt() {
    const ifTok = expect(TokenType.IF);
    const cond = parseExpression();
    const thenBody = parseBlock();
    const elifs = [];

    skipNewlines();
    while (match(TokenType.ELIF)) {
      const elifCond = parseExpression();
      const elifBody = parseBlock();
      elifs.push({ cond: elifCond, body: elifBody });
      skipNewlines();
    }

    let elseBody = null;
    if (match(TokenType.ELSE)) {
      elseBody = parseBlock();
    }

    return { kind: 'IfStmt', cond, thenBody, elifs, elseBody, line: ifTok.line, col: ifTok.col };
  }

  function parseWhileStmt() {
    const tok = expect(TokenType.WHILE);
    const cond = parseExpression();
    const body = parseBlock();
    return { kind: 'WhileStmt', cond, body, line: tok.line, col: tok.col };
  }

  function parseForStmt() {
    const tok = expect(TokenType.FOR);
    const iterTok = expect(TokenType.IDENT, 'Expected loop variable name.');
    expect(TokenType.IN, "Expected 'in' in for loop.");
    const first = parseExpression();

    if (check(TokenType.DOTDOT) || check(TokenType.DOTDOT_EQ)) {
      const inclusive = Boolean(match(TokenType.DOTDOT_EQ));
      if (!inclusive) expect(TokenType.DOTDOT);
      const end = parseExpression();
      const body = parseBlock();
      return {
        kind: 'ForRangeStmt',
        varName: iterTok.value,
        start: first,
        end,
        inclusive,
        body,
        line: tok.line,
        col: tok.col,
      };
    }

    const body = parseBlock();
    return {
      kind: 'ForEachStmt',
      varName: iterTok.value,
      collection: first,
      body,
      line: tok.line,
      col: tok.col,
    };
  }

  function parseReturnStmt() {
    const tok = expect(TokenType.RETURN);
    if (check(TokenType.NEWLINE) || check(TokenType.EOF) || check(TokenType.DEDENT)) {
      match(TokenType.NEWLINE);
      return { kind: 'ReturnStmt', value: null, line: tok.line, col: tok.col };
    }
    const value = parseExpression();
    expectLineEnd();
    return { kind: 'ReturnStmt', value, line: tok.line, col: tok.col };
  }

  function parseExpression() {
    return parseOr();
  }

  function parseOr() {
    let left = parseAnd();
    while (match(TokenType.OR)) {
      const op = tokens[pos - 1];
      const right = parseAnd();
      left = { kind: 'BinaryExpr', op: 'or', left, right, line: op.line, col: op.col };
    }
    return left;
  }

  function parseAnd() {
    let left = parseEquality();
    while (match(TokenType.AND)) {
      const op = tokens[pos - 1];
      const right = parseEquality();
      left = { kind: 'BinaryExpr', op: 'and', left, right, line: op.line, col: op.col };
    }
    return left;
  }

  function parseEquality() {
    let left = parseComparison();
    while (check(TokenType.EQEQ) || check(TokenType.NEQ)) {
      const op = advance();
      const right = parseComparison();
      left = { kind: 'BinaryExpr', op: op.value, left, right, line: op.line, col: op.col };
    }
    return left;
  }

  function parseComparison() {
    let left = parseAdditive();
    while (check(TokenType.LT) || check(TokenType.LTE) || check(TokenType.GT) || check(TokenType.GTE)) {
      const op = advance();
      const right = parseAdditive();
      left = { kind: 'BinaryExpr', op: op.value, left, right, line: op.line, col: op.col };
    }
    return left;
  }

  function parseAdditive() {
    let left = parseMultiplicative();
    while (check(TokenType.PLUS) || check(TokenType.MINUS)) {
      const op = advance();
      const right = parseMultiplicative();
      left = { kind: 'BinaryExpr', op: op.value, left, right, line: op.line, col: op.col };
    }
    return left;
  }

  function parseMultiplicative() {
    let left = parseUnary();
    while (check(TokenType.STAR) || check(TokenType.SLASH) || check(TokenType.PERCENT)) {
      const op = advance();
      const right = parseUnary();
      left = { kind: 'BinaryExpr', op: op.value, left, right, line: op.line, col: op.col };
    }
    return left;
  }

  function parseUnary() {
    if (check(TokenType.MINUS) || check(TokenType.NOT)) {
      const op = advance();
      const operand = parseUnary();
      return { kind: 'UnaryExpr', op: op.value, operand, line: op.line, col: op.col };
    }
    return parsePostfix();
  }

  function parseArgList() {
    const args = [];
    const argNames = [];
    if (!check(TokenType.RPAREN)) {
      do {
        if (peek().type === TokenType.IDENT && peek(1).type === TokenType.COLON) {
          const nameTok = advance();
          advance(); // ':'
          argNames.push(nameTok.value);
          args.push(parseExpression());
        } else {
          argNames.push(null);
          args.push(parseExpression());
        }
      } while (match(TokenType.COMMA));
    }
    expect(TokenType.RPAREN, "Expected ')' after arguments.");
    return { args, argNames };
  }

  function parsePostfix() {
    let expr = parsePrimary();
    while (true) {
      if (match(TokenType.LPAREN)) {
        if (expr.kind !== 'Ident') {
          const tok = peek(-1);
          throw new BJPError('Parser', 'Only named function or struct calls are supported.', file, tok.line, tok.col, source);
        }
        const { args, argNames } = parseArgList();
        expr = { kind: 'CallExpr', callee: expr.name, args, argNames, line: expr.line, col: expr.col };
      } else if (match(TokenType.LBRACKET)) {
        const index = parseExpression();
        expect(TokenType.RBRACKET, "Expected ']' after index.");
        expr = { kind: 'IndexExpr', target: expr, index, line: expr.line, col: expr.col };
      } else if (match(TokenType.DOT)) {
        const propTok = expect(TokenType.IDENT, "Expected field or method name after '.'.");
        if (match(TokenType.LPAREN)) {
          const { args, argNames } = parseArgList();
          expr = {
            kind: 'MethodCallExpr',
            object: expr,
            method: propTok.value,
            args,
            argNames,
            line: propTok.line,
            col: propTok.col,
          };
        } else {
          expr = {
            kind: 'MemberExpr',
            object: expr,
            property: propTok.value,
            line: propTok.line,
            col: propTok.col,
          };
        }
      } else {
        break;
      }
    }
    return expr;
  }

  function parseFString(raw, tok) {
    const parts = [];
    let lit = '';
    let i = 0;
    while (i < raw.length) {
      if (raw[i] === '{' && raw[i + 1] === '{') {
        lit += '{';
        i += 2;
      } else if (raw[i] === '}' && raw[i + 1] === '}') {
        lit += '}';
        i += 2;
      } else if (raw[i] === '{') {
        if (lit.length > 0) {
          parts.push({ kind: 'StrLit', value: lit, line: tok.line, col: tok.col });
          lit = '';
        }
        i++;
        let depth = 1;
        let inStr = false;
        let q = '';
        const start = i;
        while (i < raw.length && depth > 0) {
          const c = raw[i];
          if (inStr) {
            if (c === '\\') i++;
            else if (c === q) inStr = false;
          } else if (c === '"' || c === "'") {
            inStr = true;
            q = c;
          } else if (c === '{') {
            depth++;
          } else if (c === '}') {
            depth--;
            if (depth === 0) break;
          }
          i++;
        }
        if (depth !== 0) {
          throw new BJPError('Parser', 'Unclosed {expr} in f-string.', file, tok.line, tok.col, source);
        }
        const exprSrc = raw.slice(start, i).trim();
        if (!exprSrc) {
          throw new BJPError('Parser', 'Empty {} in f-string.', file, tok.line, tok.col, source);
        }
        i++; // skip '}'
        const wrapper = `fn __f():\n    return ${exprSrc}\n`;
        const subAst = parse(tokenize(wrapper, file), file, wrapper);
        const exprNode = subAst.functions[0].body[0].value;
        parts.push({ kind: 'CallExpr', callee: 'str', args: [exprNode], argNames: [null], line: tok.line, col: tok.col });
      } else {
        lit += raw[i];
        i++;
      }
    }
    if (lit.length > 0 || parts.length === 0) {
      parts.push({ kind: 'StrLit', value: lit, line: tok.line, col: tok.col });
    }
    let acc = parts[0];
    for (let k = 1; k < parts.length; k++) {
      acc = { kind: 'BinaryExpr', op: '+', left: acc, right: parts[k], line: tok.line, col: tok.col };
    }
    return acc;
  }

  function parsePrimary() {
    const tok = peek();
    if (match(TokenType.INT)) return { kind: 'IntLit', value: tok.value, line: tok.line, col: tok.col };
    if (match(TokenType.FLOAT)) return { kind: 'FloatLit', value: tok.value, line: tok.line, col: tok.col };
    if (match(TokenType.BOOL)) return { kind: 'BoolLit', value: tok.value, line: tok.line, col: tok.col };
    if (match(TokenType.STRING)) return { kind: 'StrLit', value: tok.value, line: tok.line, col: tok.col };
    if (match(TokenType.FSTRING)) return parseFString(tok.value, tok);
    if (match(TokenType.IDENT)) return { kind: 'Ident', name: tok.value, line: tok.line, col: tok.col };

    if (match(TokenType.DICT)) {
      expect(TokenType.LT, "Expected '<' after 'dict' (e.g., dict<str, int>()).");
      const keyType = parseType();
      expect(TokenType.COMMA, "Expected ',' in dict<K, V>.");
      const valType = parseType();
      expect(TokenType.GT, "Expected '>' after dict value type.");
      expect(TokenType.LPAREN, "Expected '()' to construct dict.");
      expect(TokenType.RPAREN, "Expected ')' after '(' in dict constructor.");
      return {
        kind: 'DictLit',
        explicitType: `dict<${keyType},${valType}>`,
        entries: [],
        line: tok.line,
        col: tok.col,
      };
    }

    if (match(TokenType.LPAREN)) {
      const inner = parseExpression();
      expect(TokenType.RPAREN, "Expected ')' after grouped expression.");
      return inner;
    }

    if (match(TokenType.LBRACKET)) {
      const elements = [];
      if (!check(TokenType.RBRACKET)) {
        do {
          if (check(TokenType.RBRACKET)) break;
          elements.push(parseExpression());
        } while (match(TokenType.COMMA));
      }
      expect(TokenType.RBRACKET, "Expected ']' after array literal.");
      return { kind: 'ArrayLit', elements, line: tok.line, col: tok.col };
    }

    if (match(TokenType.LBRACE)) {
      const entries = [];
      if (!check(TokenType.RBRACE)) {
        do {
          if (check(TokenType.RBRACE)) break;
          const key = parseExpression();
          expect(TokenType.COLON, "Expected ':' between dict key and value.");
          const value = parseExpression();
          entries.push({ key, value });
        } while (match(TokenType.COMMA));
      }
      expect(TokenType.RBRACE, "Expected '}' after dict literal.");
      return { kind: 'DictLit', explicitType: null, entries, line: tok.line, col: tok.col };
    }

    throw new BJPError('Parser', `Unexpected token ${tok.type}.`, file, tok.line, tok.col, source);
  }

  return parseProgram();
}
