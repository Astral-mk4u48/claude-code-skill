import { z } from "zod";

export const ALLOWED_TOOLS = [
  "Read",
  "Write",
  "Edit",
  "Bash",
  "Glob",
  "Grep",
  "WebFetch",
  "Task",
] as const;

export type AllowedTool = (typeof ALLOWED_TOOLS)[number];

export const BUILTIN_RUNTIME_VARS: Readonly<Record<string, "number" | "string" | "boolean">> = {
  iteration: "number",
  max_iterations: "number",
  exit_code: "number",
  changed_files: "number",
  commits_count: "number",
  branch: "string",
  dry_run: "boolean",
};

export const SkillVariableSchema = z.object({
  id: z.string().min(1).max(64),
  name: z
    .string()
    .trim()
    .min(1, "Variable name is required")
    .max(48, "Variable name must be 48 characters or fewer")
    .regex(
      /^[A-Za-z_][A-Za-z0-9_]*$/,
      "Use letters, numbers, and underscores only, starting with a letter or underscore"
    ),
  type: z.enum(["string", "number", "boolean"]),
  defaultValue: z.string().max(240),
  required: z.boolean(),
  description: z.string().trim().max(200),
});

export const WorkflowStepSchema = z.object({
  id: z.string().min(1).max(64),
  title: z
    .string()
    .trim()
    .min(1, "Step title is required")
    .max(80, "Step title must be 80 characters or fewer"),
  actionType: z.enum(["prompt", "shell", "verify"]),
  commandOrPrompt: z
    .string()
    .trim()
    .min(1, "Step instruction or command is required")
    .max(1200, "Step instruction must be 1200 characters or fewer"),
  condition: z.string().trim().max(240).default(""),
  onFailure: z.enum(["halt", "skip", "retry"]),
  maxRetries: z.number().int().min(0).max(3).default(1),
});

export const SkillSpecSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Task name must be at least 2 characters")
    .max(80, "Task name must be 80 characters or fewer"),
  slug: z
    .string()
    .trim()
    .min(2, "Skill slug must be at least 2 characters")
    .max(64, "Skill slug must be 64 characters or fewer")
    .regex(
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      "Slug must be lowercase kebab-case (e.g. weekly-project-review)"
    ),
  description: z
    .string()
    .trim()
    .min(10, "Description must be at least 10 characters so Claude knows when to trigger it")
    .max(360, "Description must be 360 characters or fewer"),
  scope: z.enum(["project", "personal"]),
  cadence: z.enum(["on-demand", "daily", "weekly", "monthly", "custom"]),
  cronExpression: z.string().trim().max(64),
  maxIterations: z.number().int().min(1, "Minimum 1 iteration").max(25, "Maximum 25 iterations"),
  model: z.enum(["inherit", "sonnet", "opus", "haiku"]),
  contextMode: z.enum(["inline", "fork"]),
  disableModelInvocation: z.boolean(),
  allowedTools: z
    .array(z.enum(ALLOWED_TOOLS))
    .min(1, "Select at least one Claude Code tool"),
  variables: z.array(SkillVariableSchema).max(20, "Maximum 20 variables"),
  steps: z
    .array(WorkflowStepSchema)
    .min(1, "Add at least one workflow step")
    .max(15, "Maximum 15 workflow steps"),
  outputFormat: z.enum(["markdown", "json", "changelog"]),
});

export const ConditionEvalRequestSchema = z.object({
  expression: z.string().max(240),
  variables: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
});

export const ImportSkillRequestSchema = z.object({
  markdown: z
    .string()
    .min(10, "Paste a SKILL.md document to import")
    .max(32000, "SKILL.md exceeds maximum import size of 32 KB"),
});

export type SkillVariable = z.infer<typeof SkillVariableSchema>;
export type WorkflowStep = z.infer<typeof WorkflowStepSchema>;
export type SkillSpec = z.infer<typeof SkillSpecSchema>;
export type ConditionEvalRequest = z.infer<typeof ConditionEvalRequestSchema>;
export type ImportSkillRequest = z.infer<typeof ImportSkillRequestSchema>;

export interface DiagnosticItem {
  id: string;
  severity: "error" | "warning" | "info";
  code: string;
  field?: string;
  message: string;
  suggestion?: string;
}

export interface CompiledFile {
  filename: string;
  path: string;
  language: "markdown" | "bash" | "json";
  content: string;
  lineCount: number;
  byteSize: number;
}

export interface ConditionAuditEntry {
  stepId: string;
  stepTitle: string;
  expression: string;
  valid: boolean;
  referencedVariables: string[];
  unknownVariables: string[];
  error?: string;
  errorPosition?: number;
  astSummary: string;
}

export interface CompileResult {
  status: "valid" | "warnings" | "invalid";
  slug: string;
  installPath: string;
  estimatedTokens: number;
  cronSummary: string;
  nextRunsUtc: string[];
  files: {
    skillMarkdown: CompiledFile;
    shellScript: CompiledFile;
    hooksConfig: CompiledFile;
  };
  diagnostics: DiagnosticItem[];
  conditionAudit: ConditionAuditEntry[];
  compiledAt: string;
}

export function slugifySkillName(input: string): string {
  const normalized = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return normalized || "custom-skill";
}
