import type { SkillSpec } from "./schema";

export interface SkillPreset {
  id: string;
  label: string;
  tagline: string;
  cadenceLabel: string;
  spec: SkillSpec;
}

export const SKILL_PRESETS: SkillPreset[] = [
  {
    id: "weekly-project-review",
    label: "Weekly Project Review",
    tagline: "Collect weekly git history, PRs, and test health into a Monday status digest.",
    cadenceLabel: "Weekly (Mon 09:00)",
    spec: {
      name: "Weekly Project Review",
      slug: "weekly-project-review",
      description:
        "Audit weekly git commits, merged pull requests, failing checks, and open blockers, then write a concise Monday review report to reports/weekly-review.md.",
      scope: "project",
      cadence: "weekly",
      cronExpression: "0 9 * * 1",
      maxIterations: 4,
      model: "sonnet",
      contextMode: "fork",
      disableModelInvocation: false,
      allowedTools: ["Read", "Write", "Bash", "Glob", "Grep"],
      outputFormat: "markdown",
      variables: [
        {
          id: "var-branch",
          name: "REPO_BRANCH",
          type: "string",
          defaultValue: "main",
          required: true,
          description: "Primary branch to inspect for weekly commit activity",
        },
        {
          id: "var-days",
          name: "LOOKBACK_DAYS",
          type: "number",
          defaultValue: "7",
          required: true,
          description: "Number of trailing days to include in the review window",
        },
        {
          id: "var-report",
          name: "REPORT_DIR",
          type: "string",
          defaultValue: "reports",
          required: true,
          description: "Directory where the dated weekly Markdown report is saved",
        },
        {
          id: "var-strict",
          name: "FAIL_ON_OPEN_BLOCKERS",
          type: "boolean",
          defaultValue: "false",
          required: false,
          description: "Exit non-zero if high-priority blockers remain unresolved",
        },
      ],
      steps: [
        {
          id: "step-1",
          title: "Collect git commit log and diff stats",
          actionType: "shell",
          commandOrPrompt:
            "git log --since=\"${LOOKBACK_DAYS} days ago\" --oneline --stat \"${REPO_BRANCH}\"",
          condition: "",
          onFailure: "halt",
          maxRetries: 1,
        },
        {
          id: "step-2",
          title: "Scan unresolved TODO and FIXME markers",
          actionType: "shell",
          commandOrPrompt:
            "git grep -n -E \"TODO|FIXME\" -- src/ || true",
          condition: "commits_count > 0",
          onFailure: "skip",
          maxRetries: 0,
        },
        {
          id: "step-3",
          title: "Synthesize executive summary and next-week priorities",
          actionType: "prompt",
          commandOrPrompt:
            "Group shipped commits by feature area, highlight regressions or risky diffs, and write a clean summary to ${REPORT_DIR}/weekly-review.md with concrete action items.",
          condition: "commits_count > 0 && !dry_run",
          onFailure: "retry",
          maxRetries: 2,
        },
        {
          id: "step-4",
          title: "Verify report file is non-empty and valid Markdown",
          actionType: "verify",
          commandOrPrompt:
            "test -s \"${REPORT_DIR}/weekly-review.md\" && grep -q \"^## \" \"${REPORT_DIR}/weekly-review.md\"",
          condition: "FAIL_ON_OPEN_BLOCKERS == true || branch == \"main\"",
          onFailure: "halt",
          maxRetries: 1,
        },
      ],
    },
  },
  {
    id: "daily-coding-habit",
    label: "Daily Coding Habit",
    tagline: "Pick a focused coding kata, scaffold unit tests, verify runtime, and log streak notes.",
    cadenceLabel: "Daily (08:30)",
    spec: {
      name: "Daily Coding Habit",
      slug: "daily-coding-habit",
      description:
        "Run a timed daily coding exercise by selecting an unseen prompt in the target topic, scaffolding failing unit tests, guiding verification, and appending the session to a streak log.",
      scope: "personal",
      cadence: "daily",
      cronExpression: "30 8 * * *",
      maxIterations: 3,
      model: "inherit",
      contextMode: "inline",
      disableModelInvocation: false,
      allowedTools: ["Read", "Write", "Edit", "Bash", "Glob"],
      outputFormat: "markdown",
      variables: [
        {
          id: "var-topic",
          name: "TOPIC_AREA",
          type: "string",
          defaultValue: "graphs-and-parsers",
          required: true,
          description: "Algorithmic or systems topic focus for the daily challenge",
        },
        {
          id: "var-timebox",
          name: "TIMEBOX_MINUTES",
          type: "number",
          defaultValue: "25",
          required: true,
          description: "Target duration cap for the coding exercise",
        },
        {
          id: "var-log",
          name: "STREAK_LOG",
          type: "string",
          defaultValue: "notes/coding-streak.md",
          required: true,
          description: "Markdown file recording completed daily exercises and notes",
        },
      ],
      steps: [
        {
          id: "step-d1",
          title: "Inspect prior streak log to avoid duplicate prompts",
          actionType: "prompt",
          commandOrPrompt:
            "Read ${STREAK_LOG} if it exists, list the last 7 completed topics, and select a fresh ${TIMEBOX_MINUTES}-minute exercise focused on ${TOPIC_AREA}.",
          condition: "",
          onFailure: "halt",
          maxRetries: 1,
        },
        {
          id: "step-d2",
          title: "Scaffold starter module and failing edge-case tests",
          actionType: "prompt",
          commandOrPrompt:
            "Create a minimal solution stub and 4 deterministic unit tests covering empty input, boundary conditions, and performance constraints.",
          condition: "iteration <= max_iterations && !dry_run",
          onFailure: "retry",
          maxRetries: 1,
        },
        {
          id: "step-d3",
          title: "Run test suite and record session notes",
          actionType: "verify",
          commandOrPrompt:
            "npm test -- --run && echo \"Verified daily session\" >> \"${STREAK_LOG}\"",
          condition: "changed_files > 0 && exit_code == 0",
          onFailure: "skip",
          maxRetries: 2,
        },
      ],
    },
  },
  {
    id: "monthly-code-review",
    label: "Monthly Code Review",
    tagline: "Audit dependency drift, large modules, and test regressions across the repo.",
    cadenceLabel: "Monthly (1st at 10:00)",
    spec: {
      name: "Monthly Code Review",
      slug: "monthly-code-review",
      description:
        "Perform a structured monthly engineering review covering outdated packages, oversized source files, strict TypeScript health, and security lint findings.",
      scope: "project",
      cadence: "monthly",
      cronExpression: "0 10 1 * *",
      maxIterations: 6,
      model: "opus",
      contextMode: "fork",
      disableModelInvocation: true,
      allowedTools: ["Read", "Write", "Bash", "Glob", "Grep"],
      outputFormat: "changelog",
      variables: [
        {
          id: "var-max-lines",
          name: "MAX_FILE_LINES",
          type: "number",
          defaultValue: "350",
          required: true,
          description: "Line threshold above which source files are flagged for refactoring",
        },
        {
          id: "var-strict-audit",
          name: "STRICT_SECURITY_GATE",
          type: "boolean",
          defaultValue: "true",
          required: true,
          description: "Fail the review run when high-severity dependency advisories exist",
        },
        {
          id: "var-audit-path",
          name: "AUDIT_OUTPUT",
          type: "string",
          defaultValue: "reports/monthly-code-review.md",
          required: true,
          description: "Destination path for the monthly code review findings",
        },
      ],
      steps: [
        {
          id: "step-m1",
          title: "Run dependency vulnerability and outdated package audit",
          actionType: "shell",
          commandOrPrompt: "npm audit --audit-level=high --json || true",
          condition: "",
          onFailure: "skip",
          maxRetries: 1,
        },
        {
          id: "step-m2",
          title: "Find oversized modules exceeding line threshold",
          actionType: "shell",
          commandOrPrompt:
            "find src -type f \\( -name \"*.ts\" -o -name \"*.tsx\" \\) -exec wc -l {} + | sort -nr | head -n 15",
          condition: "MAX_FILE_LINES >= 100",
          onFailure: "halt",
          maxRetries: 0,
        },
        {
          id: "step-m3",
          title: "Run typecheck and test suite baseline",
          actionType: "verify",
          commandOrPrompt: "npx tsc --noEmit && npm test",
          condition: "STRICT_SECURITY_GATE == true && (changed_files > 0 || branch == \"main\")",
          onFailure: "retry",
          maxRetries: 2,
        },
        {
          id: "step-m4",
          title: "Compile prioritized refactoring and debt report",
          actionType: "prompt",
          commandOrPrompt:
            "Synthesize audit findings, rank the top 5 maintainability risks with exact file paths, and write the report to ${AUDIT_OUTPUT}.",
          condition: "!dry_run && (exit_code == 0 || STRICT_SECURITY_GATE == false)",
          onFailure: "halt",
          maxRetries: 1,
        },
      ],
    },
  },
];

export function getDefaultPreset(): SkillPreset {
  return SKILL_PRESETS[0]!;
}
