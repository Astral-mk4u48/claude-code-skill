"use client";

import { useState } from "react";
import {
  IconArrowDown,
  IconArrowUp,
  IconCheck,
  IconAlertTriangle,
  IconPlus,
  IconTrash,
  IconFlask,
  IconLoader2,
} from "@tabler/icons-react";
import { parseCondition } from "@/lib/condition-parser";
import { analyzeCronExpression } from "@/lib/cron";
import {
  ALLOWED_TOOLS,
  BUILTIN_RUNTIME_VARS,
  slugifySkillName,
  type AllowedTool,
  type SkillSpec,
  type SkillVariable,
  type WorkflowStep,
} from "@/lib/schema";

interface SkillBuilderFormProps {
  spec: SkillSpec;
  fieldErrors: Record<string, string>;
  onChange: (next: SkillSpec) => void;
}

const CADENCE_CRON_DEFAULTS: Record<SkillSpec["cadence"], string> = {
  "on-demand": "",
  daily: "30 8 * * *",
  weekly: "0 9 * * 1",
  monthly: "0 10 1 * *",
  custom: "0 9 * * 1-5",
};

interface ConditionTestResult {
  ok: boolean;
  result?: boolean;
  astSummary?: string;
  error?: string;
}

export function SkillBuilderForm({
  spec,
  fieldErrors,
  onChange,
}: SkillBuilderFormProps) {
  const [slugLocked, setSlugLocked] = useState(false);
  const [testExpr, setTestExpr] = useState(
    spec.steps.find((s) => s.condition.trim().length > 0)?.condition ??
      'commits_count > 0 && (branch == "main" || !dry_run)'
  );
  const [testCommits, setTestCommits] = useState("6");
  const [testChangedFiles, setTestChangedFiles] = useState("4");
  const [testBranch, setTestBranch] = useState("main");
  const [testDryRun, setTestDryRun] = useState(false);
  const [testExitCode, setTestExitCode] = useState("0");
  const [testingCond, setTestingCond] = useState(false);
  const [condResult, setCondResult] = useState<ConditionTestResult | null>(null);

  const cronPreview =
    spec.cadence === "on-demand"
      ? null
      : analyzeCronExpression(spec.cronExpression);

  function updateField<K extends keyof SkillSpec>(key: K, value: SkillSpec[K]) {
    onChange({ ...spec, [key]: value });
  }

  function handleNameChange(value: string) {
    if (slugLocked) {
      onChange({ ...spec, name: value });
    } else {
      onChange({ ...spec, name: value, slug: slugifySkillName(value) });
    }
  }

  function handleCadenceChange(cadence: SkillSpec["cadence"]) {
    const nextCron =
      cadence === "custom"
        ? spec.cronExpression || CADENCE_CRON_DEFAULTS.custom
        : CADENCE_CRON_DEFAULTS[cadence];
    onChange({ ...spec, cadence, cronExpression: nextCron });
  }

  function toggleTool(tool: AllowedTool) {
    const exists = spec.allowedTools.includes(tool);
    if (exists && spec.allowedTools.length === 1) {
      return;
    }
    const nextTools = exists
      ? spec.allowedTools.filter((t) => t !== tool)
      : [...spec.allowedTools, tool];
    updateField("allowedTools", nextTools);
  }

  function addVariable() {
    const nextIndex = spec.variables.length + 1;
    const newVar: SkillVariable = {
      id: `var-${Date.now()}-${nextIndex}`,
      name: `PARAM_${nextIndex}`,
      type: "string",
      defaultValue: "",
      required: false,
      description: "",
    };
    updateField("variables", [...spec.variables, newVar]);
  }

  function updateVariable(id: string, patch: Partial<SkillVariable>) {
    updateField(
      "variables",
      spec.variables.map((v) => (v.id === id ? { ...v, ...patch } : v))
    );
  }

  function removeVariable(id: string) {
    updateField(
      "variables",
      spec.variables.filter((v) => v.id !== id)
    );
  }

  function addStep() {
    const nextIndex = spec.steps.length + 1;
    const newStep: WorkflowStep = {
      id: `step-${Date.now()}-${nextIndex}`,
      title: `Step ${nextIndex} action`,
      actionType: "prompt",
      commandOrPrompt: "Describe the concrete verification or transformation Claude should perform.",
      condition: "",
      onFailure: "halt",
      maxRetries: 1,
    };
    updateField("steps", [...spec.steps, newStep]);
  }

  function updateStep(id: string, patch: Partial<WorkflowStep>) {
    updateField(
      "steps",
      spec.steps.map((s) => (s.id === id ? { ...s, ...patch } : s))
    );
  }

  function removeStep(id: string) {
    if (spec.steps.length <= 1) return;
    updateField(
      "steps",
      spec.steps.filter((s) => s.id !== id)
    );
  }

  function moveStep(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= spec.steps.length) return;
    const copy = [...spec.steps];
    const [item] = copy.splice(index, 1);
    if (!item) return;
    copy.splice(target, 0, item);
    updateField("steps", copy);
  }

  async function runConditionEvaluator(expressionToRun: string) {
    setTestingCond(true);
    setCondResult(null);
    try {
      const env: Record<string, string | number | boolean> = {
        commits_count: Number(testCommits) || 0,
        changed_files: Number(testChangedFiles) || 0,
        branch: testBranch,
        dry_run: testDryRun,
        exit_code: Number(testExitCode) || 0,
        iteration: 1,
        max_iterations: spec.maxIterations,
      };
      for (const v of spec.variables) {
        if (v.type === "number") {
          env[v.name] = Number(v.defaultValue) || 0;
        } else if (v.type === "boolean") {
          env[v.name] = v.defaultValue === "true";
        } else {
          env[v.name] = v.defaultValue;
        }
      }

      const res = await fetch("/api/validate-condition", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expression: expressionToRun, variables: env }),
      });
      const data = (await res.json()) as ConditionTestResult;
      setCondResult(data);
    } catch {
      setCondResult({ ok: false, error: "Could not reach condition evaluator API." });
    } finally {
      setTestingCond(false);
    }
  }

  return (
    <div className="rounded-lg border border-border bg-surface">
      <div className="divide-y divide-border">
        {/* Section 1: Task Identity & Trigger */}
        <section className="p-4 sm:p-6" aria-labelledby="section-identity">
          <div className="mb-4 flex items-baseline justify-between gap-2">
            <h2 id="section-identity" className="text-sm font-semibold text-ink">
              Task Identity &amp; Trigger
            </h2>
            <span className="font-mono text-xs text-ink-muted">
              {spec.scope === "project"
                ? `.claude/skills/${spec.slug}/SKILL.md`
                : `~/.claude/skills/${spec.slug}/SKILL.md`}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="task-name" className="mb-1.5 block text-xs font-medium text-ink-secondary">
                Task Name
              </label>
              <input
                id="task-name"
                type="text"
                value={spec.name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="Weekly Project Review"
                className={`h-10 w-full rounded-sm border bg-surface px-3 text-sm text-ink transition-colors duration-150 focus:border-accent ${
                  fieldErrors["name"] ? "border-danger animate-input-shake" : "border-border"
                }`}
              />
              {fieldErrors["name"] ? (
                <p className="mt-1 text-xs text-danger">{fieldErrors["name"]}</p>
              ) : null}
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label htmlFor="skill-slug" className="text-xs font-medium text-ink-secondary">
                  Slash Command Slug
                </label>
                <button
                  type="button"
                  onClick={() => setSlugLocked((prev) => !prev)}
                  className="text-xs font-medium text-accent hover:underline"
                >
                  {slugLocked ? "Auto-sync slug" : "Edit manually"}
                </button>
              </div>
              <div className="flex items-center rounded-sm border border-border bg-surface-subtle focus-within:border-accent">
                <span className="pl-3 font-mono text-xs text-ink-muted">/</span>
                <input
                  id="skill-slug"
                  type="text"
                  value={spec.slug}
                  onChange={(e) => {
                    setSlugLocked(true);
                    updateField("slug", e.target.value.toLowerCase());
                  }}
                  className="h-10 w-full bg-transparent px-1.5 font-mono text-sm text-ink focus:outline-none"
                />
              </div>
              {fieldErrors["slug"] ? (
                <p className="mt-1 text-xs text-danger">{fieldErrors["slug"]}</p>
              ) : null}
            </div>
          </div>

          <div className="mt-4">
            <label htmlFor="skill-description" className="mb-1.5 block text-xs font-medium text-ink-secondary">
              Trigger Description (YAML frontmatter)
            </label>
            <textarea
              id="skill-description"
              rows={2}
              value={spec.description}
              onChange={(e) => updateField("description", e.target.value)}
              placeholder="Explain the exact recurring job and output file so Claude Code invokes this skill accurately."
              className={`w-full rounded-sm border bg-surface px-3 py-2 text-sm leading-relaxed text-ink transition-colors duration-150 focus:border-accent ${
                fieldErrors["description"] ? "border-danger animate-input-shake" : "border-border"
              }`}
            />
            {fieldErrors["description"] ? (
              <p className="mt-1 text-xs text-danger">{fieldErrors["description"]}</p>
            ) : null}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label htmlFor="skill-scope" className="mb-1.5 block text-xs font-medium text-ink-secondary">
                Install Scope
              </label>
              <select
                id="skill-scope"
                value={spec.scope}
                onChange={(e) => updateField("scope", e.target.value as SkillSpec["scope"])}
                className="h-10 w-full rounded-sm border border-border bg-surface px-2.5 text-sm text-ink focus:border-accent"
              >
                <option value="project">Project (.claude)</option>
                <option value="personal">Personal (~/.claude)</option>
              </select>
            </div>

            <div>
              <label htmlFor="skill-model" className="mb-1.5 block text-xs font-medium text-ink-secondary">
                Model Override
              </label>
              <select
                id="skill-model"
                value={spec.model}
                onChange={(e) => updateField("model", e.target.value as SkillSpec["model"])}
                className="h-10 w-full rounded-sm border border-border bg-surface px-2.5 text-sm text-ink focus:border-accent"
              >
                <option value="inherit">Inherit default</option>
                <option value="sonnet">Sonnet</option>
                <option value="opus">Opus</option>
                <option value="haiku">Haiku</option>
              </select>
            </div>

            <div>
              <label htmlFor="skill-context" className="mb-1.5 block text-xs font-medium text-ink-secondary">
                Context Mode
              </label>
              <select
                id="skill-context"
                value={spec.contextMode}
                onChange={(e) =>
                  updateField("contextMode", e.target.value as SkillSpec["contextMode"])
                }
                className="h-10 w-full rounded-sm border border-border bg-surface px-2.5 text-sm text-ink focus:border-accent"
              >
                <option value="fork">Isolated (fork)</option>
                <option value="inline">Inline session</option>
              </select>
            </div>

            <div>
              <label htmlFor="output-format" className="mb-1.5 block text-xs font-medium text-ink-secondary">
                Output Format
              </label>
              <select
                id="output-format"
                value={spec.outputFormat}
                onChange={(e) =>
                  updateField("outputFormat", e.target.value as SkillSpec["outputFormat"])
                }
                className="h-10 w-full rounded-sm border border-border bg-surface px-2.5 text-sm text-ink focus:border-accent"
              >
                <option value="markdown">Markdown</option>
                <option value="changelog">Changelog</option>
                <option value="json">JSON Summary</option>
              </select>
            </div>
          </div>
        </section>

        {/* Section 2: Schedule, Iterations & Tool Permissions */}
        <section className="p-4 sm:p-6" aria-labelledby="section-schedule">
          <h2 id="section-schedule" className="mb-4 text-sm font-semibold text-ink">
            Schedule, Iteration Budget &amp; Allowed Tools
          </h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="skill-cadence" className="mb-1.5 block text-xs font-medium text-ink-secondary">
                Cadence
              </label>
              <select
                id="skill-cadence"
                value={spec.cadence}
                onChange={(e) => handleCadenceChange(e.target.value as SkillSpec["cadence"])}
                className="h-10 w-full rounded-sm border border-border bg-surface px-2.5 text-sm text-ink focus:border-accent"
              >
                <option value="weekly">Weekly</option>
                <option value="daily">Daily</option>
                <option value="monthly">Monthly</option>
                <option value="custom">Custom Cron</option>
                <option value="on-demand">On-demand only</option>
              </select>
            </div>

            <div>
              <label htmlFor="cron-expression" className="mb-1.5 block text-xs font-medium text-ink-secondary">
                Cron Expression (UTC)
              </label>
              <input
                id="cron-expression"
                type="text"
                disabled={spec.cadence === "on-demand"}
                value={spec.cronExpression}
                onChange={(e) =>
                  onChange({
                    ...spec,
                    cadence: spec.cadence === "on-demand" ? "custom" : spec.cadence,
                    cronExpression: e.target.value,
                  })
                }
                placeholder="0 9 * * 1"
                className={`h-10 w-full rounded-sm border bg-surface px-3 font-mono text-sm text-ink disabled:bg-surface-subtle disabled:text-ink-muted focus:border-accent ${
                  cronPreview && !cronPreview.valid ? "border-danger" : "border-border"
                }`}
              />
            </div>

            <div>
              <label htmlFor="max-iterations" className="mb-1.5 block text-xs font-medium text-ink-secondary">
                Max Iterations (1-25)
              </label>
              <input
                id="max-iterations"
                type="number"
                min={1}
                max={25}
                value={spec.maxIterations}
                onChange={(e) => {
                  const parsed = Number(e.target.value);
                  if (!Number.isNaN(parsed)) {
                    updateField("maxIterations", Math.max(1, Math.min(25, Math.trunc(parsed))));
                  }
                }}
                className="h-10 w-full rounded-sm border border-border bg-surface px-3 font-mono text-sm text-ink focus:border-accent"
              />
            </div>
          </div>

          {cronPreview ? (
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
              {cronPreview.valid ? (
                <>
                  <span className="font-medium text-ink-secondary">{cronPreview.summary}</span>
                  {cronPreview.nextRunsUtc[0] ? (
                    <span className="font-mono text-ink-muted">
                      Next run: {cronPreview.nextRunsUtc[0]}
                    </span>
                  ) : null}
                </>
              ) : (
                <span className="text-danger">{cronPreview.error}</span>
              )}
            </div>
          ) : (
            <p className="mt-2 text-xs text-ink-muted">
              Runs manually via <code className="text-ink">/{spec.slug}</code> without a cron schedule.
            </p>
          )}

          <div className="mt-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-ink-secondary">
                Allowed Tools ({spec.allowedTools.length} selected)
              </span>
              <label className="inline-flex items-center gap-2 text-xs text-ink-secondary">
                <input
                  type="checkbox"
                  checked={spec.disableModelInvocation}
                  onChange={(e) => updateField("disableModelInvocation", e.target.checked)}
                  className="h-4 w-4 rounded-xs border-border accent-accent"
                />
                <span>Manual slash invocation only</span>
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              {ALLOWED_TOOLS.map((tool) => {
                const active = spec.allowedTools.includes(tool);
                return (
                  <button
                    key={tool}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleTool(tool)}
                    className={`inline-flex h-10 items-center gap-1.5 rounded-sm border px-3 font-mono text-xs font-medium whitespace-nowrap transition-colors duration-150 ${
                      active
                        ? "border-accent-border bg-accent-tint text-accent"
                        : "border-border bg-surface text-ink-muted hover:border-border-strong hover:text-ink"
                    }`}
                  >
                    {active ? <IconCheck size={14} stroke={1.5} aria-hidden="true" /> : null}
                    <span>{tool}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Section 3: Runtime Parameters */}
        <section className="p-4 sm:p-6" aria-labelledby="section-variables">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 id="section-variables" className="text-sm font-semibold text-ink">
                Parameters &amp; Variables
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                Injected into SKILL.md argument hints, Bash runner defaults, and step conditions.
              </p>
            </div>
            <button
              type="button"
              onClick={addVariable}
              className="inline-flex h-10 items-center gap-1.5 rounded-sm border border-border bg-surface px-3 text-xs font-semibold text-ink whitespace-nowrap transition-colors duration-150 hover:border-border-strong hover:bg-surface-subtle"
            >
              <IconPlus size={15} stroke={1.5} aria-hidden="true" />
              <span>Add Parameter</span>
            </button>
          </div>

          {spec.variables.length === 0 ? (
            <div className="rounded-md border border-dashed border-border bg-surface-subtle/60 px-4 py-6 text-center">
              <p className="text-sm font-medium text-ink">No parameters defined</p>
              <p className="mt-1 text-xs text-ink-muted">
                Add typed inputs like <code className="text-ink">REPO_BRANCH</code> or{" "}
                <code className="text-ink">LOOKBACK_DAYS</code> to parameterize your skill runner.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {spec.variables.map((variable) => (
                <div
                  key={variable.id}
                  className="rounded-md border border-border bg-surface-subtle/40 p-3"
                >
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                    <div className="sm:col-span-4">
                      <label className="mb-1 block text-xs text-ink-muted">Name</label>
                      <input
                        type="text"
                        value={variable.name}
                        onChange={(e) => updateVariable(variable.id, { name: e.target.value })}
                        placeholder="REPO_BRANCH"
                        className="h-10 w-full rounded-sm border border-border bg-surface px-2.5 font-mono text-xs text-ink focus:border-accent"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="mb-1 block text-xs text-ink-muted">Type</label>
                      <select
                        value={variable.type}
                        onChange={(e) =>
                          updateVariable(variable.id, {
                            type: e.target.value as SkillVariable["type"],
                          })
                        }
                        className="h-10 w-full rounded-sm border border-border bg-surface px-2 text-xs text-ink focus:border-accent"
                      >
                        <option value="string">string</option>
                        <option value="number">number</option>
                        <option value="boolean">boolean</option>
                      </select>
                    </div>
                    <div className="sm:col-span-3">
                      <label className="mb-1 block text-xs text-ink-muted">Default</label>
                      <input
                        type="text"
                        value={variable.defaultValue}
                        onChange={(e) =>
                          updateVariable(variable.id, { defaultValue: e.target.value })
                        }
                        placeholder={variable.type === "boolean" ? "true" : "value"}
                        className="h-10 w-full rounded-sm border border-border bg-surface px-2.5 font-mono text-xs text-ink focus:border-accent"
                      />
                    </div>
                    <div className="flex items-end justify-between gap-2 sm:col-span-2 sm:justify-end">
                      <label className="inline-flex h-10 items-center gap-1.5 text-xs text-ink-secondary">
                        <input
                          type="checkbox"
                          checked={variable.required}
                          onChange={(e) =>
                            updateVariable(variable.id, { required: e.target.checked })
                          }
                          className="h-4 w-4 accent-accent"
                        />
                        <span>Req</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => removeVariable(variable.id)}
                        aria-label={`Remove parameter ${variable.name}`}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-sm border border-transparent text-ink-muted transition-colors duration-150 hover:border-danger-border hover:bg-danger-tint hover:text-danger"
                      >
                        <IconTrash size={16} stroke={1.5} />
                      </button>
                    </div>
                  </div>
                  <div className="mt-2">
                    <input
                      type="text"
                      value={variable.description}
                      onChange={(e) =>
                        updateVariable(variable.id, { description: e.target.value })
                      }
                      placeholder="Short parameter description shown in SKILL.md"
                      className="h-9 w-full rounded-sm border border-border bg-surface px-2.5 text-xs text-ink-secondary focus:border-accent"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Section 4: Conditional Multi-Step Workflow */}
        <section className="p-4 sm:p-6" aria-labelledby="section-steps">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 id="section-steps" className="text-sm font-semibold text-ink">
                Conditional Workflow Steps ({spec.steps.length})
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                Guard each step with boolean logic using parameters or built-ins:{" "}
                <code className="text-ink">
                  {Object.keys(BUILTIN_RUNTIME_VARS).join(", ")}
                </code>
              </p>
            </div>
            <button
              type="button"
              onClick={addStep}
              className="inline-flex h-10 items-center gap-1.5 rounded-sm border border-border bg-surface px-3 text-xs font-semibold text-ink whitespace-nowrap transition-colors duration-150 hover:border-border-strong hover:bg-surface-subtle"
            >
              <IconPlus size={15} stroke={1.5} aria-hidden="true" />
              <span>Add Step</span>
            </button>
          </div>

          <div className="space-y-3">
            {spec.steps.map((step, index) => {
              const condCheck = parseCondition(step.condition);
              return (
                <div
                  key={step.id}
                  className="rounded-md border border-border bg-surface-subtle/40 p-3"
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-xs bg-surface-subtle px-1.5 font-mono text-xs font-semibold text-ink-secondary">
                        {index + 1}
                      </span>
                      <input
                        type="text"
                        value={step.title}
                        onChange={(e) => updateStep(step.id, { title: e.target.value })}
                        aria-label={`Step ${index + 1} title`}
                        className="h-10 min-w-0 flex-1 rounded-sm border border-border bg-surface px-2.5 text-sm font-medium text-ink focus:border-accent"
                      />
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => moveStep(index, -1)}
                        aria-label={`Move step ${index + 1} up`}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-sm border border-border bg-surface text-ink-secondary transition-colors duration-150 hover:border-border-strong hover:text-ink disabled:opacity-40"
                      >
                        <IconArrowUp size={15} stroke={1.5} />
                      </button>
                      <button
                        type="button"
                        disabled={index === spec.steps.length - 1}
                        onClick={() => moveStep(index, 1)}
                        aria-label={`Move step ${index + 1} down`}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-sm border border-border bg-surface text-ink-secondary transition-colors duration-150 hover:border-border-strong hover:text-ink disabled:opacity-40"
                      >
                        <IconArrowDown size={15} stroke={1.5} />
                      </button>
                      <button
                        type="button"
                        disabled={spec.steps.length <= 1}
                        onClick={() => removeStep(step.id)}
                        aria-label={`Remove step ${index + 1}`}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-sm border border-transparent text-ink-muted transition-colors duration-150 hover:border-danger-border hover:bg-danger-tint hover:text-danger disabled:opacity-40"
                      >
                        <IconTrash size={15} stroke={1.5} />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs text-ink-muted">Action Type</label>
                      <select
                        value={step.actionType}
                        onChange={(e) =>
                          updateStep(step.id, {
                            actionType: e.target.value as WorkflowStep["actionType"],
                          })
                        }
                        className="h-10 w-full rounded-sm border border-border bg-surface px-2 text-xs text-ink focus:border-accent"
                      >
                        <option value="prompt">Claude Prompt</option>
                        <option value="shell">Shell Command</option>
                        <option value="verify">Verification Check</option>
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs text-ink-muted">On Failure</label>
                      <select
                        value={step.onFailure}
                        onChange={(e) =>
                          updateStep(step.id, {
                            onFailure: e.target.value as WorkflowStep["onFailure"],
                          })
                        }
                        className="h-10 w-full rounded-sm border border-border bg-surface px-2 text-xs text-ink focus:border-accent"
                      >
                        <option value="halt">Halt pipeline</option>
                        <option value="skip">Skip and continue</option>
                        <option value="retry">Retry step</option>
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs text-ink-muted">
                        Max Retries (0-3)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={3}
                        disabled={step.onFailure !== "retry"}
                        value={step.maxRetries}
                        onChange={(e) =>
                          updateStep(step.id, {
                            maxRetries: Math.max(0, Math.min(3, Number(e.target.value) || 0)),
                          })
                        }
                        className="h-10 w-full rounded-sm border border-border bg-surface px-2.5 font-mono text-xs text-ink disabled:bg-surface-subtle disabled:text-ink-muted focus:border-accent"
                      />
                    </div>
                  </div>

                  <div className="mt-2">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <label className="text-xs text-ink-muted">
                        When Condition (leave empty to always run)
                      </label>
                      {step.condition.trim() ? (
                        <button
                          type="button"
                          onClick={() => {
                            setTestExpr(step.condition);
                            void runConditionEvaluator(step.condition);
                          }}
                          className="text-xs font-medium text-accent hover:underline"
                        >
                          Test in evaluator
                        </button>
                      ) : null}
                    </div>
                    <input
                      type="text"
                      value={step.condition}
                      onChange={(e) => updateStep(step.id, { condition: e.target.value })}
                      placeholder='e.g. commits_count > 0 && (branch == "main" || !dry_run)'
                      className={`h-10 w-full rounded-sm border bg-surface px-2.5 font-mono text-xs text-ink focus:border-accent ${
                        !condCheck.ok ? "border-danger" : "border-border"
                      }`}
                    />
                    {!condCheck.ok ? (
                      <p className="mt-1 flex items-center gap-1 text-xs text-danger">
                        <IconAlertTriangle size={14} stroke={1.5} aria-hidden="true" />
                        <span>{condCheck.error}</span>
                      </p>
                    ) : step.condition.trim() ? (
                      <p className="mt-1 font-mono text-xs text-ink-muted">
                        AST: {condCheck.astSummary}
                      </p>
                    ) : null}
                  </div>

                  <div className="mt-2">
                    <label className="mb-1 block text-xs text-ink-muted">
                      {step.actionType === "prompt"
                        ? "Claude Instruction"
                        : "Shell / Verification Command"}
                    </label>
                    <textarea
                      rows={2}
                      value={step.commandOrPrompt}
                      onChange={(e) =>
                        updateStep(step.id, { commandOrPrompt: e.target.value })
                      }
                      className={`w-full rounded-sm border border-border bg-surface px-2.5 py-2 text-xs leading-relaxed text-ink focus:border-accent ${
                        step.actionType === "prompt" ? "font-sans" : "font-mono"
                      }`}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Interactive Condition Expression Sandbox */}
          <div className="mt-6 rounded-md border border-border bg-surface-subtle/50 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <IconFlask size={16} stroke={1.5} className="text-accent" aria-hidden="true" />
                <h3 className="text-xs font-semibold text-ink">
                  Condition Expression Evaluator
                </h3>
              </div>
              <span className="text-xs text-ink-muted">
                Tests real boolean guards against runtime context
              </span>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={testExpr}
                onChange={(e) => setTestExpr(e.target.value)}
                aria-label="Condition expression to evaluate"
                placeholder='commits_count > 0 && (branch == "main" || !dry_run)'
                className="h-10 min-w-0 flex-1 rounded-sm border border-border bg-surface px-3 font-mono text-xs text-ink focus:border-accent"
              />
              <button
                type="button"
                onClick={() => void runConditionEvaluator(testExpr)}
                disabled={testingCond}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-sm border border-border-strong bg-surface px-4 text-xs font-semibold text-ink whitespace-nowrap transition-colors duration-150 hover:bg-surface-subtle disabled:opacity-60"
              >
                {testingCond ? (
                  <IconLoader2 size={14} stroke={1.5} className="animate-spin" />
                ) : (
                  <IconFlask size={14} stroke={1.5} />
                )}
                <span>Test Condition</span>
              </button>
            </div>

            <div className="mt-2 flex flex-wrap gap-1.5">
              {[
                'commits_count > 0 && (branch == "main" || !dry_run)',
                "changed_files >= 5 && exit_code == 0",
                'branch contains "release" && !dry_run',
              ].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => {
                    setTestExpr(sample);
                    void runConditionEvaluator(sample);
                  }}
                  className="rounded-xs border border-border bg-surface px-2 py-1 font-mono text-[11px] text-ink-secondary transition-colors duration-150 hover:border-accent-border hover:text-accent"
                >
                  {sample}
                </button>
              ))}
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
              <div>
                <label className="mb-1 block font-mono text-[11px] text-ink-muted">
                  commits_count
                </label>
                <input
                  type="number"
                  value={testCommits}
                  onChange={(e) => setTestCommits(e.target.value)}
                  className="h-9 w-full rounded-sm border border-border bg-surface px-2 font-mono text-xs text-ink"
                />
              </div>
              <div>
                <label className="mb-1 block font-mono text-[11px] text-ink-muted">
                  changed_files
                </label>
                <input
                  type="number"
                  value={testChangedFiles}
                  onChange={(e) => setTestChangedFiles(e.target.value)}
                  className="h-9 w-full rounded-sm border border-border bg-surface px-2 font-mono text-xs text-ink"
                />
              </div>
              <div>
                <label className="mb-1 block font-mono text-[11px] text-ink-muted">
                  branch
                </label>
                <input
                  type="text"
                  value={testBranch}
                  onChange={(e) => setTestBranch(e.target.value)}
                  className="h-9 w-full rounded-sm border border-border bg-surface px-2 font-mono text-xs text-ink"
                />
              </div>
              <div>
                <label className="mb-1 block font-mono text-[11px] text-ink-muted">
                  exit_code
                </label>
                <input
                  type="number"
                  value={testExitCode}
                  onChange={(e) => setTestExitCode(e.target.value)}
                  className="h-9 w-full rounded-sm border border-border bg-surface px-2 font-mono text-xs text-ink"
                />
              </div>
              <div className="flex items-end">
                <label className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-sm border border-border bg-surface px-2 font-mono text-xs text-ink">
                  <input
                    type="checkbox"
                    checked={testDryRun}
                    onChange={(e) => setTestDryRun(e.target.checked)}
                    className="h-3.5 w-3.5 accent-accent"
                  />
                  <span>dry_run</span>
                </label>
              </div>
            </div>

            {condResult ? (
              <div
                className={`mt-3 rounded-sm border px-3 py-2 text-xs ${
                  !condResult.ok
                    ? "border-danger-border bg-danger-tint text-danger"
                    : condResult.result
                      ? "border-success-border bg-success-tint text-success"
                      : "border-warning-border bg-warning-tint text-warning"
                }`}
              >
                {!condResult.ok ? (
                  <span>Syntax error: {condResult.error}</span>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">
                      Result: {condResult.result ? "TRUE (step will execute)" : "FALSE (step will be skipped)"}
                    </span>
                    <span className="font-mono opacity-85">AST: {condResult.astSummary}</span>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </section>
      </div>
    </div>
  );
}
