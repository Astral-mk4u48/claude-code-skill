import { describe, expect, it } from "vitest";
import { evaluateCondition, parseCondition } from "@/lib/condition-parser";

describe("condition parser and evaluator", () => {
  it("treats empty condition as unconditional true", () => {
    const parsed = parseCondition("   ");
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.ast).toBeNull();
      expect(parsed.astSummary).toBe("always (unconditional)");
    }

    const evaluated = evaluateCondition("", {});
    expect(evaluated.ok).toBe(true);
    if (evaluated.ok) {
      expect(evaluated.result).toBe(true);
    }
  });

  it("parses and evaluates nested boolean and comparison operators with precedence", () => {
    const expr = 'commits_count > 0 && (branch == "main" || !dry_run) && branch contains "ma"';
    const parsed = parseCondition(expr);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.referencedVariables).toEqual(["commits_count", "branch", "dry_run"]);
    }

    const evalTrue = evaluateCondition(expr, {
      commits_count: 5,
      branch: "main",
      dry_run: true,
    });
    expect(evalTrue.ok).toBe(true);
    if (evalTrue.ok) {
      expect(evalTrue.result).toBe(true);
    }

    const evalFalse = evaluateCondition(expr, {
      commits_count: 0,
      branch: "main",
      dry_run: false,
    });
    expect(evalFalse.ok).toBe(true);
    if (evalFalse.ok) {
      expect(evalFalse.result).toBe(false);
    }
  });

  it("reports exact syntax errors for malformed conditions", () => {
    const unclosed = parseCondition('(commits_count > 0 && branch == "main"');
    expect(unclosed.ok).toBe(false);
    if (!unclosed.ok) {
      expect(unclosed.error).toContain('Expected ")"');
    }

    const unterminatedStr = parseCondition('branch == "main');
    expect(unterminatedStr.ok).toBe(false);
    if (!unterminatedStr.ok) {
      expect(unterminatedStr.error).toContain("Unterminated string literal");
    }

    const badToken = parseCondition("commits_count > 0 $ dry_run");
    expect(badToken.ok).toBe(false);
    if (!badToken.ok) {
      expect(badToken.error).toContain('Unexpected character "$"');
    }
  });
});
