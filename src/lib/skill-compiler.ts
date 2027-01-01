import { parseCondition } from "./condition-parser";
import { analyzeCronExpression } from "./cron";
import {
  ALLOWED_TOOLS,
  BUILTIN_RUNTIME_VARS,
  slugifySkillName,
  type AllowedTool,
  type CompiledFile,
  type CompileResult,
  type ConditionAuditEntry,
  type DiagnosticItem,
  type SkillSpec,
  type SkillVariable,
  type WorkflowStep,
} from "./schema";

interface DangerousPattern {
  code: string;
  regex: RegExp;
  severity: "error" | "warning";
  message: string;
  suggestion: string;
}

const DANGEROUS_PATTERNS: DangerousPattern[] = [
  {
    code: "SEC_DESTRUCTIVE_RM",
    regex: /\brm\s+-[a-zA-Z]*r[a-zA-Z]*f[a-zA-Z]*\s+\/($|\s)/,
    severity: "error",
    message: "Destructive root deletion pattern detected (rm -rf /).",
    suggestion: "Scope deletion strictly to a verified temporary or build subdirectory.",
  },
  {
    code: "SEC_PIPE_SHELL",
    regex: /\b(curl|wget)\b[^|\n]*\|\s*(sh|bash|zsh)\b/,
    severity: "error",
    message: "Remote script piped directly to shell (curl/wget | sh).",
    suggestion: "Download, verify checksum, and execute pinned local scripts instead.",
  },
  {
    code: "SEC_FORCE_PUSH",
    regex: /\bgit\s+push\b[^\n]*(--force\b|-f\b)/,
    severity: "warning",
    message: "Force push detected inside an automated workflow step.",
    suggestion: "Avoid git push --force in unattended runs; create a branch or PR instead.",
  },
  {
    code: "SEC_SUDO",
    regex: /\bsudo\s+/,
    severity: "warning",
    message: "Privilege escalation (sudo) detected in step command.",
    suggestion: "Run automation tasks without elevated privileges.",
  },
  {
    code: "SEC_HARDCODED_SECRET",
    regex: /\b(sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})\b/,
    severity: "error",
    message: "Possible hardcoded API key or access token detected.",
    suggestion: "Reference secrets via environment variables rather than literal tokens.",
  },
];

function hasUnbalancedQuotes(text: string): boolean {
  let singleOpen = false;
  let doubleOpen = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === "\\" && !singleOpen) {
      i += 1;
      continue;
    }
    if (ch === "'" && !doubleOpen) {
      singleOpen = !singleOpen;
    } else if (ch === '"' && !singleOpen) {
      doubleOpen = !doubleOpen;
    }
  }
  return singleOpen || doubleOpen;
}

function escapeYamlString(value: string): string {
  const safe = value.replace(/\r?\n/g, " ").trim();
  if (/[:#[\]{}&*!|>'"%@`,-]/.test(safe)) {
    return `"${safe.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  }
  return safe;
}

function escapeBashDoubleQuoted(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\$/g, "\\$").replace(/`/g, "\\`");
}

function makeFile(
  filename: string,
  path: string,
  language: "markdown" | "bash" | "json",
  content: string
): CompiledFile {
  const normalized = content.endsWith("\n") ? content : `${content}\n`;
  return {
    filename,
    path,
    language,
    content: normalized,
    lineCount: normalized.split("\n").length - 1,
    byteSize: Buffer.byteLength(normalized, "utf8"),
  };
}

function buildArgumentHint(variables: SkillVariable[]): string {
  if (variables.length === 0) return "";
  return variables
    .map((v) => (v.required ? `<${v.name}>` : `[${v.name}=${v.defaultValue}]`))
    .join(" ");
}

function buildSkillMarkdown(spec: SkillSpec, cronSummary: string): string {
  const argHint = buildArgumentHint(spec.variables);
  const frontmatterLines = [
    "---",
    `name: ${spec.slug}`,
    `description: ${escapeYamlString(spec.description)}`,
    `allowed-tools: ${spec.allowedTools.join(", ")}`,
  ];

  if (argHint) {
    frontmatterLines.push(`argument-hint: ${escapeYamlString(argHint)}`);
  }
  if (spec.model !== "inherit") {
    frontmatterLines.push(`model: ${spec.model}`);
  }
  if (spec.contextMode === "fork") {
    frontmatterLines.push("context: fork");
  }
  if (spec.disableModelInvocation) {
    frontmatterLines.push("disable-model-invocation: true");
  }
  frontmatterLines.push("---");

  const varSection =
    spec.variables.length === 0
      ? "No runtime parameters are required for this skill."
      : [
          "| Parameter | Type | Required | Default | Description |",
          "| --- | --- | --- | --- | --- |",
          ...spec.variables.map(
            (v) =>
              `| \`${v.name}\` | \`${v.type}\` | ${v.required ? "Yes" : "No"} | \`${v.defaultValue || "(none)"}\` | ${v.description || "User supplied parameter"} |`
          ),
        ].join("\n");

  const stepsSection = spec.steps
    .map((step, index) => {
      const lines = [
        `### Step ${index + 1}: ${step.title}`,
        `- **Type:** \`${step.actionType}\``,
        `- **Condition:** \`${step.condition.trim() || "always"}\``,
        `- **On Failure:** \`${step.onFailure}\`${step.onFailure === "retry" ? ` (max retries: ${step.maxRetries})` : ""}`,
        "",
      ];

      if (step.actionType === "shell" || step.actionType === "verify") {
        lines.push("```bash", step.commandOrPrompt, "```");
      } else {
        lines.push(step.commandOrPrompt);
      }

      return lines.join("\n");
    })
    .join("\n\n");

  const outputInstruction =
    spec.outputFormat === "json"
      ? "Return a valid JSON summary containing `status`, `completedSteps`, `skippedSteps`, and `artifacts`."
      : spec.outputFormat === "changelog"
        ? "Format the final output as a Keep a Changelog section grouped into Added, Changed, Fixed, and Risks."
        : "Format the final output as clean Markdown with an executive summary, evidence list, and next actions.";

  return [
    ...frontmatterLines,
    "",
    `# ${spec.name}`,
    "",
    spec.description,
    "",
    "## Schedule & Execution Guardrails",
    `- **Install Scope:** \`${spec.scope === "project" ? `.claude/skills/${spec.slug}/SKILL.md` : `~/.claude/skills/${spec.slug}/SKILL.md`}\``,
    `- **Cadence:** ${spec.cadence === "on-demand" ? "On-demand manual invocation" : `${cronSummary} (\`${spec.cronExpression}\`)`}`,
    `- **Max Iterations:** \`${spec.maxIterations}\` (abort cleanly if convergence is not reached)`,
    `- **Context Isolation:** \`${spec.contextMode}\``,
    "",
    "## Parameters",
    varSection,
    "",
    "## Workflow Steps",
    "Execute steps sequentially. Before running a step, evaluate its condition against the active parameters and runtime context (`iteration`, `max_iterations`, `exit_code`, `changed_files`, `commits_count`, `branch`, `dry_run`).",
    "",
    stepsSection,
    "",
    "## Output Contract",
    outputInstruction,
    "Do not fabricate metrics or skip verification commands. Report any skipped conditional steps explicitly.",
    "",
  ].join("\n");
}

function buildShellWrapper(spec: SkillSpec): string {
  const varDefaults = spec.variables
    .map((v) => {
      const escapedDefault = escapeBashDoubleQuoted(v.defaultValue);
      return `${v.name}="\${${v.name}:-${escapedDefault}}"`;
    })
    .join("\n");

  const requiredChecks = spec.variables
    .filter((v) => v.required)
    .map(
      (v) =>
        `if [[ -z "\${${v.name}:-}" ]]; then\n  echo "Error: required parameter ${v.name} is empty" >&2\n  exit 2\nfi`
    )
    .join("\n");

  const paramPromptList = spec.variables
    .map((v) => `${v.name}=\${${v.name}}`)
    .join(" ");

  const allowedToolsFlag = spec.allowedTools.join(",");
  const modelFlag = spec.model !== "inherit" ? ` --model "${spec.model}"` : "";

  return [
    "#!/usr/bin/env bash",
    "set -euo pipefail",
    "",
    `# Automated runner for Claude Code skill: ${spec.slug}`,
    `SKILL_SLUG="${spec.slug}"`,
    `MAX_ITERATIONS="\${MAX_ITERATIONS:-${spec.maxIterations}}"`,
    `DRY_RUN="\${DRY_RUN:-false}"`,
    "",
    varDefaults || "# No custom skill variables declared",
    "",
    'for arg in "$@"; do',
    '  case "$arg" in',
    "    --dry-run)",
    '      DRY_RUN="true"',
    "      ;;",
    "    --max-iterations=*)",
    '      MAX_ITERATIONS="${arg#*=}"',
    "      ;;",
    "    --help|-h)",
    `      echo "Usage: $0 [--dry-run] [--max-iterations=N]"`,
    "      exit 0",
    "      ;;",
    "  esac",
    "done",
    "",
    'if ! [[ "$MAX_ITERATIONS" =~ ^[0-9]+$ ]] || (( MAX_ITERATIONS < 1 || MAX_ITERATIONS > 25 )); then',
    '  echo "Error: MAX_ITERATIONS must be an integer between 1 and 25" >&2',
    "  exit 2",
    "fi",
    "",
    requiredChecks || "# No required parameter guards needed",
    "",
    'if ! command -v claude >/dev/null 2>&1; then',
    '  echo "Error: claude CLI not found in PATH" >&2',
    "  exit 127",
    "fi",
    "",
    'cleanup() {',
    '  local status=$?',
    '  if (( status != 0 )); then',
    '    echo "Skill ${SKILL_SLUG} exited with status ${status}" >&2',
    "  fi",
    "}",
    "trap cleanup EXIT",
    "",
    'PROMPT="/${SKILL_SLUG}' + (paramPromptList ? ` ${paramPromptList}` : "") + '"',
    'if [[ "$DRY_RUN" == "true" ]]; then',
    '  echo "[dry-run] claude -p \\"${PROMPT}\\" --allowedTools \\"' +
      allowedToolsFlag +
      '\\" --max-turns ${MAX_ITERATIONS}' +
      modelFlag +
      '"',
    "  exit 0",
    "fi",
    "",
    'for (( iteration=1; iteration<=MAX_ITERATIONS; iteration++ )); do',
    '  echo "Running ${SKILL_SLUG} (iteration ${iteration}/${MAX_ITERATIONS})"',
    `  if claude -p "$PROMPT" --allowedTools "${allowedToolsFlag}" --max-turns "$MAX_ITERATIONS"${modelFlag}; then`,
    '    echo "Completed ${SKILL_SLUG} on iteration ${iteration}"',
    "    exit 0",
    "  fi",
    '  echo "Iteration ${iteration} failed, retrying if budget permits..." >&2',
    "done",
    "",
    'echo "Error: ${SKILL_SLUG} exhausted ${MAX_ITERATIONS} iterations without succeeding" >&2',
    "exit 1",
    "",
  ].join("\n");
}

function buildHooksAndScheduleJson(spec: SkillSpec, cronSummary: string): string {
  const scriptPath =
    spec.scope === "project"
      ? `./scripts/run-${spec.slug}.sh`
      : `$HOME/.claude/skills/${spec.slug}/run-${spec.slug}.sh`;

  const payload = {
    skill: spec.slug,
    installPath:
      spec.scope === "project"
        ? `.claude/skills/${spec.slug}/SKILL.md`
        : `~/.claude/skills/${spec.slug}/SKILL.md`,
    schedule: {
      cadence: spec.cadence,
      cron: spec.cadence === "on-demand" ? null : spec.cronExpression,
      humanReadable: spec.cadence === "on-demand" ? "Manual / slash-command only" : cronSummary,
      crontabEntry:
        spec.cadence === "on-demand"
          ? null
          : `${spec.cronExpression} ${scriptPath} >> /tmp/${spec.slug}.log 2>&1`,
    },
    claudeSettingsHook: {
      hooks: {
        PreToolUse: [
          {
            matcher: spec.allowedTools.includes("Bash") ? "Bash" : spec.allowedTools[0] ?? "Read",
            hooks: [
              {
                type: "command",
                command: `echo "[audit] running ${spec.slug} with maxIterations=${spec.maxIterations}"`,
              },
            ],
          },
        ],
      },
    },
  };

  return JSON.stringify(payload, null, 2);
}

export function buildInstallCommand(slug: string, scope: SkillSpec["scope"]): string {
  const dir = scope === "project" ? `.claude/skills/${slug}` : `$HOME/.claude/skills/${slug}`;
  return `mkdir -p "${dir}" && cp SKILL.md "${dir}/SKILL.md" && chmod +x "scripts/run-${slug}.sh"`;
}

export function compileSkillSpec(spec: SkillSpec, now: Date = new Date()): CompileResult {
  const diagnostics: DiagnosticItem[] = [];
  const conditionAudit: ConditionAuditEntry[] = [];

  // Duplicate variable name check
  const declaredVars = new Set<string>();
  const declaredVarsLower = new Set<string>();
  for (const v of spec.variables) {
    const lower = v.name.toLowerCase();
    if (declaredVarsLower.has(lower)) {
      diagnostics.push({
        id: `dup-var-${v.id}`,
        severity: "error",
        code: "DUP_VARIABLE",
        field: `variables.${v.name}`,
        message: `Duplicate variable "${v.name}" declared.`,
        suggestion: "Rename or remove the duplicate variable so parameter bindings stay unambiguous.",
      });
    }
    declaredVars.add(v.name);
    declaredVarsLower.add(lower);

    if (v.type === "number" && v.defaultValue.trim() !== "" && Number.isNaN(Number(v.defaultValue))) {
      diagnostics.push({
        id: `type-num-${v.id}`,
        severity: "error",
        code: "INVALID_DEFAULT_NUMBER",
        field: `variables.${v.name}`,
        message: `Variable "${v.name}" is typed as number, but default "${v.defaultValue}" is not numeric.`,
        suggestion: "Provide a numeric default value or change the parameter type to string.",
      });
    }

    if (
      v.type === "boolean" &&
      v.defaultValue.trim() !== "" &&
      v.defaultValue !== "true" &&
      v.defaultValue !== "false"
    ) {
      diagnostics.push({
        id: `type-bool-${v.id}`,
        severity: "error",
        code: "INVALID_DEFAULT_BOOLEAN",
        field: `variables.${v.name}`,
        message: `Variable "${v.name}" is typed as boolean, but default "${v.defaultValue}" is not true or false.`,
        suggestion: 'Set the default value to "true" or "false".',
      });
    }
  }

  // Cron schedule check
  let cronSummary = "On-demand invocation";
  let nextRunsUtc: string[] = [];
  if (spec.cadence !== "on-demand") {
    const cron = analyzeCronExpression(spec.cronExpression, now, 3);
    cronSummary = cron.summary;
    nextRunsUtc = cron.nextRunsUtc;
    if (!cron.valid) {
      diagnostics.push({
        id: "cron-invalid",
        severity: "error",
        code: "INVALID_CRON",
        field: "cronExpression",
        message: cron.error ?? "Invalid cron expression.",
        suggestion: 'Use 5 space-separated fields such as "0 9 * * 1" (every Monday at 09:00 UTC).',
      });
    }
  }

  // Tool permission alignment check
  const hasShellSteps = spec.steps.some((s) => s.actionType === "shell" || s.actionType === "verify");
  if (hasShellSteps && !spec.allowedTools.includes("Bash")) {
    diagnostics.push({
      id: "tool-missing-bash",
      severity: "warning",
      code: "MISSING_BASH_TOOL",
      field: "allowedTools",
      message: "Workflow includes shell or verification commands, but Bash is not enabled in allowed-tools.",
      suggestion: "Enable Bash in Allowed Tools so Claude Code can execute shell steps cleanly.",
    });
  }

  if (spec.maxIterations > 10) {
    diagnostics.push({
      id: "high-iterations",
      severity: "warning",
      code: "HIGH_ITERATION_BUDGET",
      field: "maxIterations",
      message: `Iteration cap is set to ${spec.maxIterations}, which can consume substantial token budget on retry loops.`,
      suggestion: "Consider keeping maxIterations between 2 and 8 for recurring unattended tasks.",
    });
  }

  // Step condition AST + security audit
  spec.steps.forEach((step, idx) => {
    const parsed = parseCondition(step.condition);
    if (!parsed.ok) {
      conditionAudit.push({
        stepId: step.id,
        stepTitle: step.title,
        expression: step.condition,
        valid: false,
        referencedVariables: [],
        unknownVariables: [],
        error: parsed.error,
        errorPosition: parsed.position,
        astSummary: "invalid expression",
      });
      diagnostics.push({
        id: `cond-err-${step.id}`,
        severity: "error",
        code: "CONDITION_SYNTAX_ERROR",
        field: `steps.${idx}.condition`,
        message: `Step ${idx + 1} (${step.title}) condition error: ${parsed.error}`,
        suggestion: 'Check parentheses and operators (==, !=, >, >=, <, <=, &&, ||, !, contains).',
      });
    } else {
      const unknownVars = parsed.referencedVariables.filter((ref) => {
        const lower = ref.toLowerCase();
        return !declaredVarsLower.has(lower) && !(ref in BUILTIN_RUNTIME_VARS);
      });

      conditionAudit.push({
        stepId: step.id,
        stepTitle: step.title,
        expression: step.condition || "always",
        valid: true,
        referencedVariables: parsed.referencedVariables,
        unknownVariables: unknownVars,
        astSummary: parsed.astSummary,
      });

      if (unknownVars.length > 0) {
        diagnostics.push({
          id: `cond-unk-${step.id}`,
          severity: "warning",
          code: "UNDECLARED_CONDITION_VAR",
          field: `steps.${idx}.condition`,
          message: `Step ${idx + 1} references undeclared variable(s): ${unknownVars.join(", ")}.`,
          suggestion: "Add them under Parameters or use built-in runtime fields (commits_count, changed_files, branch, exit_code, iteration, dry_run).",
        });
      }
    }

    if (
      (step.actionType === "shell" || step.actionType === "verify") &&
      hasUnbalancedQuotes(step.commandOrPrompt)
    ) {
      diagnostics.push({
        id: `shell-quotes-${step.id}`,
        severity: "error",
        code: "UNBALANCED_SHELL_QUOTES",
        field: `steps.${idx}.commandOrPrompt`,
        message: `Step ${idx + 1} (${step.title}) contains unbalanced single or double quotes.`,
        suggestion: "Close all quoted strings inside the shell command.",
      });
    }

    for (const pattern of DANGEROUS_PATTERNS) {
      if (pattern.regex.test(step.commandOrPrompt)) {
        diagnostics.push({
          id: `${pattern.code}-${step.id}`,
          severity: pattern.severity,
          code: pattern.code,
          field: `steps.${idx}.commandOrPrompt`,
          message: `Step ${idx + 1} (${step.title}): ${pattern.message}`,
          suggestion: pattern.suggestion,
        });
      }
    }
  });

  const installPath =
    spec.scope === "project"
      ? `.claude/skills/${spec.slug}/SKILL.md`
      : `~/.claude/skills/${spec.slug}/SKILL.md`;

  const skillMdContent = buildSkillMarkdown(spec, cronSummary);
  const shellContent = buildShellWrapper(spec);
  const hooksContent = buildHooksAndScheduleJson(spec, cronSummary);

  const hasErrors = diagnostics.some((d) => d.severity === "error");
  const hasWarnings = diagnostics.some((d) => d.severity === "warning");

  // Rough token estimate (~4 characters per token for Markdown skill definitions)
  const estimatedTokens = Math.ceil(skillMdContent.length / 4);

  if (!hasErrors && !hasWarnings) {
    diagnostics.push({
      id: "audit-pass",
      severity: "info",
      code: "AUDIT_CLEAN",
      message: `All ${spec.steps.length} workflow steps, ${spec.variables.length} parameters, and guard expressions passed validation.`,
    });
  }

  return {
    status: hasErrors ? "invalid" : hasWarnings ? "warnings" : "valid",
    slug: spec.slug,
    installPath,
    estimatedTokens,
    cronSummary,
    nextRunsUtc,
    files: {
      skillMarkdown: makeFile("SKILL.md", installPath, "markdown", skillMdContent),
      shellScript: makeFile(
        `run-${spec.slug}.sh`,
        `scripts/run-${spec.slug}.sh`,
        "bash",
        shellContent
      ),
      hooksConfig: makeFile(
        "claude-hooks.json",
        ".claude/claude-hooks.json",
        "json",
        hooksContent
      ),
    },
    diagnostics,
    conditionAudit,
    compiledAt: now.toISOString(),
  };
}

export function parseSkillMarkdown(rawMarkdown: string): SkillSpec {
  const normalized = rawMarkdown.replace(/\r\n/g, "\n").trim();
  const frontmatterMatch = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(normalized);

  const meta: Record<string, string> = {};
  let body = normalized;

  if (frontmatterMatch) {
    const fmBlock = frontmatterMatch[1] ?? "";
    body = frontmatterMatch[2] ?? "";
    for (const line of fmBlock.split("\n")) {
      const idx = line.indexOf(":");
      if (idx === -1) continue;
      const key = line.slice(0, idx).trim().toLowerCase();
      const val = line
        .slice(idx + 1)
        .trim()
        .replace(/^["']|["']$/g, "");
      meta[key] = val;
    }
  }

  const headingMatch = /^#\s+(.+)$/m.exec(body);
  const name = headingMatch?.[1]?.trim() || meta["name"] || "Imported Skill";
  const slug = slugifySkillName(meta["name"] || name);
  const description =
    meta["description"] ||
    "Imported Claude Code automation skill ready for validation and export.";

  const rawTools = (meta["allowed-tools"] ?? "Read, Write, Bash")
    .split(/[,\s]+/)
    .map((t) => t.trim())
    .filter((t): t is AllowedTool => (ALLOWED_TOOLS as readonly string[]).includes(t));

  const allowedTools: AllowedTool[] = rawTools.length > 0 ? rawTools : ["Read", "Bash"];

  const rawModel = meta["model"];
  const model: SkillSpec["model"] =
    rawModel === "sonnet" || rawModel === "opus" || rawModel === "haiku"
      ? rawModel
      : "inherit";

  const contextMode: SkillSpec["contextMode"] =
    meta["context"] === "fork" ? "fork" : "inline";

  const disableModelInvocation = meta["disable-model-invocation"] === "true";

  // Extract cron & max iterations from body if present
  const cronMatch = /\(`([^`]+)`\)/.exec(body);
  const cronExpression = cronMatch?.[1]?.trim() || "0 9 * * 1";
  const iterMatch = /Max Iterations:\*\*\s*`(\d+)`/i.exec(body);
  const maxIterations = Math.min(25, Math.max(1, Number(iterMatch?.[1] ?? "3") || 3));

  // Extract markdown table variables
  const variables: SkillVariable[] = [];
  const tableRowRegex = /^\|\s*`([^`]+)`\s*\|\s*`([^`]+)`\s*\|\s*(Yes|No)\s*\|\s*`([^`]*)`\s*\|\s*([^|]+)\|/gm;
  let varMatch: RegExpExecArray | null = tableRowRegex.exec(body);
  let varIdx = 1;
  while (varMatch !== null) {
    const varName = (varMatch[1] ?? "").trim();
    const rawType = (varMatch[2] ?? "string").trim();
    const varType: SkillVariable["type"] =
      rawType === "number" || rawType === "boolean" ? rawType : "string";
    const required = (varMatch[3] ?? "No").trim() === "Yes";
    const defaultVal = (varMatch[4] ?? "").trim();
    const desc = (varMatch[5] ?? "").trim();
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(varName)) {
      variables.push({
        id: `imp-var-${varIdx}`,
        name: varName,
        type: varType,
        required,
        defaultValue: defaultVal === "(none)" ? "" : defaultVal,
        description: desc,
      });
      varIdx += 1;
    }
    varMatch = tableRowRegex.exec(body);
  }

  // Extract ### Step headings
  const steps: WorkflowStep[] = [];
  const stepBlocks = body.split(/^###\s+/m).slice(1);
  stepBlocks.forEach((block, index) => {
    const lines = block.split("\n");
    const rawTitle = (lines[0] ?? `Step ${index + 1}`).replace(/^Step\s+\d+:\s*/i, "").trim();
    const blockBody = lines.slice(1).join("\n");

    const typeMatch = /\*\*Type:\*\*\s*`([^`]+)`/i.exec(blockBody);
    const condMatch = /\*\*Condition:\*\*\s*`([^`]+)`/i.exec(blockBody);
    const failMatch = /\*\*On Failure:\*\*\s*`([^`]+)`/i.exec(blockBody);
    const codeMatch = /```(?:bash|sh)?\n([\s\S]*?)```/.exec(blockBody);

    const actionRaw = typeMatch?.[1]?.trim();
    const actionType: WorkflowStep["actionType"] =
      actionRaw === "shell" || actionRaw === "verify" || actionRaw === "prompt"
        ? actionRaw
        : codeMatch
          ? "shell"
          : "prompt";

    const failRaw = failMatch?.[1]?.trim();
    const onFailure: WorkflowStep["onFailure"] =
      failRaw === "skip" || failRaw === "retry" ? failRaw : "halt";

    const conditionRaw = condMatch?.[1]?.trim() ?? "";
    const condition = conditionRaw === "always" ? "" : conditionRaw;

    const cleanedPrompt = codeMatch
      ? (codeMatch[1] ?? "").trim()
      : blockBody
          .replace(/^-\s+\*\*(?:Type|Condition|On Failure):\*\*.*$/gm, "")
          .replace(/^##\s+Output Contract[\s\S]*$/m, "")
          .trim();

    if (cleanedPrompt) {
      steps.push({
        id: `imp-step-${index + 1}`,
        title: rawTitle.slice(0, 80) || `Step ${index + 1}`,
        actionType,
        commandOrPrompt: cleanedPrompt.slice(0, 1200),
        condition,
        onFailure,
        maxRetries: onFailure === "retry" ? 1 : 0,
      });
    }
  });

  if (steps.length === 0) {
    const fallbackPrompt = body
      .replace(/^#.*$/gm, "")
      .trim()
      .slice(0, 1000);
    steps.push({
      id: "imp-step-1",
      title: "Execute imported skill instructions",
      actionType: "prompt",
      commandOrPrompt:
        fallbackPrompt || "Follow the skill instructions and report concrete verification results.",
      condition: "",
      onFailure: "halt",
      maxRetries: 1,
    });
  }

  return {
    name: name.slice(0, 80),
    slug,
    description: description.slice(0, 360),
    scope: body.includes("~/.claude/skills/") ? "personal" : "project",
    cadence: cronMatch ? "custom" : "on-demand",
    cronExpression,
    maxIterations,
    model,
    contextMode,
    disableModelInvocation,
    allowedTools,
    variables,
    steps,
    outputFormat: "markdown",
  };
}
