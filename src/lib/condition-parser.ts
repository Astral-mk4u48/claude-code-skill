export type TokenType =
  | "IDENTIFIER"
  | "NUMBER"
  | "STRING"
  | "BOOLEAN"
  | "AND"
  | "OR"
  | "NOT"
  | "EQ"
  | "NEQ"
  | "GT"
  | "GTE"
  | "LT"
  | "LTE"
  | "CONTAINS"
  | "LPAREN"
  | "RPAREN"
  | "EOF";

export interface Token {
  type: TokenType;
  value: string;
  position: number;
}

export type ConditionAstNode =
  | { kind: "literal"; value: string | number | boolean }
  | { kind: "identifier"; name: string }
  | { kind: "unary"; operator: "!"; operand: ConditionAstNode }
  | {
      kind: "binary";
      operator: "&&" | "||" | "==" | "!=" | ">" | ">=" | "<" | "<=" | "contains";
      left: ConditionAstNode;
      right: ConditionAstNode;
    };

export type ParseConditionResult =
  | {
      ok: true;
      ast: ConditionAstNode | null;
      referencedVariables: string[];
      astSummary: string;
    }
  | {
      ok: false;
      error: string;
      position: number;
      referencedVariables: string[];
    };

class ParseError extends Error {
  position: number;
  constructor(message: string, position: number) {
    super(message);
    this.position = position;
  }
}

export function tokenizeCondition(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];
    if (ch === undefined) break;

    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    const twoChar = input.slice(i, i + 2);
    if (twoChar === "&&") {
      tokens.push({ type: "AND", value: "&&", position: i });
      i += 2;
      continue;
    }
    if (twoChar === "||") {
      tokens.push({ type: "OR", value: "||", position: i });
      i += 2;
      continue;
    }
    if (twoChar === "==") {
      tokens.push({ type: "EQ", value: "==", position: i });
      i += 2;
      continue;
    }
    if (twoChar === "!=") {
      tokens.push({ type: "NEQ", value: "!=", position: i });
      i += 2;
      continue;
    }
    if (twoChar === ">=") {
      tokens.push({ type: "GTE", value: ">=", position: i });
      i += 2;
      continue;
    }
    if (twoChar === "<=") {
      tokens.push({ type: "LTE", value: "<=", position: i });
      i += 2;
      continue;
    }

    if (ch === "!") {
      tokens.push({ type: "NOT", value: "!", position: i });
      i += 1;
      continue;
    }
    if (ch === ">") {
      tokens.push({ type: "GT", value: ">", position: i });
      i += 1;
      continue;
    }
    if (ch === "<") {
      tokens.push({ type: "LT", value: "<", position: i });
      i += 1;
      continue;
    }
    if (ch === "(") {
      tokens.push({ type: "LPAREN", value: "(", position: i });
      i += 1;
      continue;
    }
    if (ch === ")") {
      tokens.push({ type: "RPAREN", value: ")", position: i });
      i += 1;
      continue;
    }

    if (ch === '"' || ch === "'") {
      const quote = ch;
      const start = i;
      i += 1;
      let str = "";
      let closed = false;
      while (i < input.length) {
        const cur = input[i];
        if (cur === "\\" && i + 1 < input.length) {
          str += input[i + 1];
          i += 2;
          continue;
        }
        if (cur === quote) {
          closed = true;
          i += 1;
          break;
        }
        str += cur;
        i += 1;
      }
      if (!closed) {
        throw new ParseError(`Unterminated string literal starting at column ${start + 1}`, start);
      }
      tokens.push({ type: "STRING", value: str, position: start });
      continue;
    }

    if (/[0-9]/.test(ch) || (ch === "-" && /[0-9]/.test(input[i + 1] ?? ""))) {
      const start = i;
      if (ch === "-") i += 1;
      let seenDot = false;
      while (i < input.length) {
        const cur = input[i] ?? "";
        if (/[0-9]/.test(cur)) {
          i += 1;
        } else if (cur === "." && !seenDot) {
          seenDot = true;
          i += 1;
        } else {
          break;
        }
      }
      tokens.push({ type: "NUMBER", value: input.slice(start, i), position: start });
      continue;
    }

    if (/[A-Za-z_]/.test(ch)) {
      const start = i;
      while (i < input.length && /[A-Za-z0-9_]/.test(input[i] ?? "")) {
        i += 1;
      }
      const word = input.slice(start, i);
      if (word === "true" || word === "false") {
        tokens.push({ type: "BOOLEAN", value: word, position: start });
      } else if (word === "contains") {
        tokens.push({ type: "CONTAINS", value: word, position: start });
      } else if (word === "and") {
        tokens.push({ type: "AND", value: "&&", position: start });
      } else if (word === "or") {
        tokens.push({ type: "OR", value: "||", position: start });
      } else if (word === "not") {
        tokens.push({ type: "NOT", value: "!", position: start });
      } else {
        tokens.push({ type: "IDENTIFIER", value: word, position: start });
      }
      continue;
    }

    throw new ParseError(
      `Unexpected character "${ch}" at column ${i + 1}`,
      i
    );
  }

  tokens.push({ type: "EOF", value: "", position: input.length });
  return tokens;
}

class ConditionParser {
  private readonly tokens: Token[];
  private cursor = 0;
  readonly identifiers = new Set<string>();

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private peek(): Token {
    return this.tokens[this.cursor] ?? { type: "EOF", value: "", position: 0 };
  }

  private consume(): Token {
    const token = this.peek();
    this.cursor += 1;
    return token;
  }

  parse(): ConditionAstNode {
    const expr = this.parseOr();
    const trailing = this.peek();
    if (trailing.type !== "EOF") {
      throw new ParseError(
        `Unexpected token "${trailing.value}" at column ${trailing.position + 1}`,
        trailing.position
      );
    }
    return expr;
  }

  private parseOr(): ConditionAstNode {
    let left = this.parseAnd();
    while (this.peek().type === "OR") {
      this.consume();
      const right = this.parseAnd();
      left = { kind: "binary", operator: "||", left, right };
    }
    return left;
  }

  private parseAnd(): ConditionAstNode {
    let left = this.parseUnary();
    while (this.peek().type === "AND") {
      this.consume();
      const right = this.parseUnary();
      left = { kind: "binary", operator: "&&", left, right };
    }
    return left;
  }

  private parseUnary(): ConditionAstNode {
    if (this.peek().type === "NOT") {
      this.consume();
      const operand = this.parseUnary();
      return { kind: "unary", operator: "!", operand };
    }
    return this.parseComparison();
  }

  private parseComparison(): ConditionAstNode {
    let left = this.parsePrimary();
    const next = this.peek();
    if (
      next.type === "EQ" ||
      next.type === "NEQ" ||
      next.type === "GT" ||
      next.type === "GTE" ||
      next.type === "LT" ||
      next.type === "LTE" ||
      next.type === "CONTAINS"
    ) {
      const opToken = this.consume();
      const right = this.parsePrimary();
      left = {
        kind: "binary",
        operator: opToken.value as "==" | "!=" | ">" | ">=" | "<" | "<=" | "contains",
        left,
        right,
      };
    }
    return left;
  }

  private parsePrimary(): ConditionAstNode {
    const token = this.peek();

    if (token.type === "LPAREN") {
      this.consume();
      const expr = this.parseOr();
      const closing = this.peek();
      if (closing.type !== "RPAREN") {
        throw new ParseError(
          `Expected ")" to close parenthesis at column ${closing.position + 1}`,
          closing.position
        );
      }
      this.consume();
      return expr;
    }

    if (token.type === "NUMBER") {
      this.consume();
      return { kind: "literal", value: Number(token.value) };
    }

    if (token.type === "STRING") {
      this.consume();
      return { kind: "literal", value: token.value };
    }

    if (token.type === "BOOLEAN") {
      this.consume();
      return { kind: "literal", value: token.value === "true" };
    }

    if (token.type === "IDENTIFIER") {
      this.consume();
      this.identifiers.add(token.value);
      return { kind: "identifier", name: token.value };
    }

    throw new ParseError(
      token.type === "EOF"
        ? "Incomplete expression: expected a variable, literal, or parenthesized group"
        : `Unexpected token "${token.value}" at column ${token.position + 1}`,
      token.position
    );
  }
}

export function formatAstSummary(node: ConditionAstNode | null): string {
  if (!node) return "always (unconditional)";
  switch (node.kind) {
    case "literal":
      return typeof node.value === "string" ? `"${node.value}"` : String(node.value);
    case "identifier":
      return node.name;
    case "unary":
      return `(! ${formatAstSummary(node.operand)})`;
    case "binary":
      return `(${node.operator} ${formatAstSummary(node.left)} ${formatAstSummary(node.right)})`;
  }
}

export function parseCondition(expression: string): ParseConditionResult {
  const trimmed = expression.trim();
  if (!trimmed) {
    return {
      ok: true,
      ast: null,
      referencedVariables: [],
      astSummary: "always (unconditional)",
    };
  }

  try {
    const tokens = tokenizeCondition(trimmed);
    const parser = new ConditionParser(tokens);
    const ast = parser.parse();
    return {
      ok: true,
      ast,
      referencedVariables: Array.from(parser.identifiers),
      astSummary: formatAstSummary(ast),
    };
  } catch (err) {
    if (err instanceof ParseError) {
      return {
        ok: false,
        error: err.message,
        position: err.position,
        referencedVariables: [],
      };
    }
    return {
      ok: false,
      error: "Failed to parse condition expression",
      position: 0,
      referencedVariables: [],
    };
  }
}

type RuntimeValue = string | number | boolean;

function evaluateNode(
  node: ConditionAstNode,
  env: Record<string, RuntimeValue>
): RuntimeValue {
  switch (node.kind) {
    case "literal":
      return node.value;
    case "identifier": {
      if (node.name in env) {
        return env[node.name] as RuntimeValue;
      }
      const lower = node.name.toLowerCase();
      for (const [k, v] of Object.entries(env)) {
        if (k.toLowerCase() === lower) {
          return v;
        }
      }
      return false;
    }
    case "unary":
      return !Boolean(evaluateNode(node.operand, env));
    case "binary": {
      if (node.operator === "&&") {
        return Boolean(evaluateNode(node.left, env)) && Boolean(evaluateNode(node.right, env));
      }
      if (node.operator === "||") {
        return Boolean(evaluateNode(node.left, env)) || Boolean(evaluateNode(node.right, env));
      }
      const l = evaluateNode(node.left, env);
      const r = evaluateNode(node.right, env);
      switch (node.operator) {
        case "==":
          return String(l) === String(r);
        case "!=":
          return String(l) !== String(r);
        case ">":
          return Number(l) > Number(r);
        case ">=":
          return Number(l) >= Number(r);
        case "<":
          return Number(l) < Number(r);
        case "<=":
          return Number(l) <= Number(r);
        case "contains":
          return String(l).includes(String(r));
      }
    }
  }
}

export function evaluateCondition(
  expression: string,
  env: Record<string, RuntimeValue>
):
  | {
      ok: true;
      result: boolean;
      referencedVariables: string[];
      astSummary: string;
    }
  | {
      ok: false;
      error: string;
      position: number;
    } {
  const parsed = parseCondition(expression);
  if (!parsed.ok) {
    return { ok: false, error: parsed.error, position: parsed.position };
  }
  if (!parsed.ast) {
    return {
      ok: true,
      result: true,
      referencedVariables: [],
      astSummary: parsed.astSummary,
    };
  }
  return {
    ok: true,
    result: Boolean(evaluateNode(parsed.ast, env)),
    referencedVariables: parsed.referencedVariables,
    astSummary: parsed.astSummary,
  };
}
