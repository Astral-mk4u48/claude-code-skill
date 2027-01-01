"use client";

import { useState } from "react";
import {
  IconCheck,
  IconCopy,
  IconDownload,
  IconArchive,
  IconAlertCircle,
  IconAlertTriangle,
  IconInfoCircle,
  IconLoader2,
  IconRefresh,
  IconTerminal2,
} from "@tabler/icons-react";
import type { CompileResult } from "@/lib/schema";
import { buildInstallCommand } from "@/lib/skill-compiler";

export type OutputTab = "skill" | "shell" | "hooks" | "audit";

interface OutputInspectorProps {
  compiled: CompileResult | null;
  activeTab: OutputTab;
  isCompiling: boolean;
  isExportingZip: boolean;
  apiError: string | null;
  onTabChange: (tab: OutputTab) => void;
  onCopyActive: () => Promise<void>;
  onDownloadActive: () => void;
  onDownloadZip: () => Promise<void>;
  onRetryCompile: () => void;
  copiedRecently: boolean;
}

export function OutputInspector({
  compiled,
  activeTab,
  isCompiling,
  isExportingZip,
  apiError,
  onTabChange,
  onCopyActive,
  onDownloadActive,
  onDownloadZip,
  onRetryCompile,
  copiedRecently,
}: OutputInspectorProps) {
  const [wrapLines, setWrapLines] = useState(false);
  const [copiedInstall, setCopiedInstall] = useState(false);

  const installCmd = compiled
    ? buildInstallCommand(
        compiled.slug,
        compiled.installPath.startsWith("~") ? "personal" : "project"
      )
    : "";

  async function handleCopyInstall() {
    if (!installCmd) return;
    try {
      await navigator.clipboard.writeText(installCmd);
      setCopiedInstall(true);
      setTimeout(() => setCopiedInstall(false), 1800);
    } catch {
      // Clipboard blocked in restricted contexts; user can still select the command text.
    }
  }

  const errorCount = compiled?.diagnostics.filter((d) => d.severity === "error").length ?? 0;
  const warningCount = compiled?.diagnostics.filter((d) => d.severity === "warning").length ?? 0;

  const activeFile =
    !compiled || activeTab === "audit"
      ? null
      : activeTab === "skill"
        ? compiled.files.skillMarkdown
        : activeTab === "shell"
          ? compiled.files.shellScript
          : compiled.files.hooksConfig;

  return (
    <aside
      aria-label="Compiled Skill Output"
      className="flex flex-col rounded-lg border border-border bg-surface lg:sticky lg:top-[72px] lg:max-h-[calc(100svh-88px)]"
    >
      {/* Top Status & Export Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          {compiled ? (
            <span
              className={`inline-flex items-center gap-1.5 rounded-xs border px-2 py-1 text-xs font-semibold whitespace-nowrap ${
                compiled.status === "invalid"
                  ? "border-danger-border bg-danger-tint text-danger"
                  : compiled.status === "warnings"
                    ? "border-warning-border bg-warning-tint text-warning"
                    : "border-success-border bg-success-tint text-success"
              }`}
            >
              {compiled.status === "invalid"
                ? `Errors (${errorCount})`
                : compiled.status === "warnings"
                  ? `Warnings (${warningCount})`
                  : "Valid"}
            </span>
          ) : (
            <span className="inline-flex items-center rounded-xs border border-border bg-surface-subtle px-2 py-1 text-xs font-medium text-ink-muted">
              Not compiled
            </span>
          )}

          {compiled ? (
            <span className="truncate font-mono text-xs text-ink-muted">
              ~{compiled.estimatedTokens} tokens
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!activeFile}
            onClick={() => void onCopyActive()}
            className="inline-flex h-10 items-center gap-1.5 rounded-sm border border-border bg-surface px-3 text-xs font-semibold text-ink whitespace-nowrap transition-colors duration-150 hover:border-border-strong hover:bg-surface-subtle disabled:opacity-45"
          >
            {copiedRecently ? (
              <IconCheck size={15} stroke={1.5} className="text-success" aria-hidden="true" />
            ) : (
              <IconCopy size={15} stroke={1.5} aria-hidden="true" />
            )}
            <span>{copiedRecently ? "Copied" : "Copy File"}</span>
          </button>

          <button
            type="button"
            disabled={!activeFile}
            onClick={onDownloadActive}
            className="inline-flex h-10 items-center gap-1.5 rounded-sm border border-border bg-surface px-3 text-xs font-semibold text-ink whitespace-nowrap transition-colors duration-150 hover:border-border-strong hover:bg-surface-subtle disabled:opacity-45"
          >
            <IconDownload size={15} stroke={1.5} aria-hidden="true" />
            <span>Download</span>
          </button>

          <button
            type="button"
            disabled={!compiled || isExportingZip}
            onClick={() => void onDownloadZip()}
            className="inline-flex h-10 items-center gap-1.5 rounded-sm bg-accent px-3 text-xs font-semibold text-on-accent whitespace-nowrap transition-colors duration-150 hover:bg-accent-hover disabled:opacity-55"
          >
            {isExportingZip ? (
              <IconLoader2 size={15} stroke={1.5} className="animate-spin" aria-hidden="true" />
            ) : (
              <IconArchive size={15} stroke={1.5} aria-hidden="true" />
            )}
            <span>{isExportingZip ? "Packing..." : "Export ZIP"}</span>
          </button>
        </div>
      </div>

      {/* Tab Navigation */}
      <div
        role="tablist"
        aria-label="Compiled output artifacts"
        className="flex overflow-x-auto border-b border-border bg-surface-subtle/60 px-2"
      >
        {(
          [
            { id: "skill", label: "SKILL.md" },
            { id: "shell", label: "run-skill.sh" },
            { id: "hooks", label: "hooks.json" },
            {
              id: "audit",
              label:
                errorCount + warningCount > 0
                  ? `Audit & AST (${errorCount + warningCount})`
                  : "Audit & AST",
            },
          ] as const
        ).map((tab) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => onTabChange(tab.id)}
              className={`relative h-10 shrink-0 px-3 font-mono text-xs font-medium whitespace-nowrap transition-colors duration-150 ${
                isSelected ? "text-accent" : "text-ink-muted hover:text-ink"
              }`}
            >
              {tab.label}
              {isSelected ? (
                <span className="absolute right-2 bottom-0 left-2 h-0.5 bg-accent" />
              ) : null}
            </button>
          );
        })}
      </div>

      {/* API Error Banner */}
      {apiError ? (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 border-b border-danger-border bg-danger-tint px-4 py-3 text-xs text-danger"
        >
          <div className="flex items-start gap-2">
            <IconAlertCircle size={16} stroke={1.5} className="mt-0.5 shrink-0" />
            <span>{apiError}</span>
          </div>
          <button
            type="button"
            onClick={onRetryCompile}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-xs border border-danger-border bg-surface px-2.5 text-xs font-semibold text-danger whitespace-nowrap hover:bg-danger-tint"
          >
            <IconRefresh size={13} stroke={1.5} />
            <span>Retry</span>
          </button>
        </div>
      ) : null}

      {/* Content Body */}
      <div className="min-h-[380px] flex-1 overflow-y-auto">
        {isCompiling && !compiled ? (
          <div className="flex h-64 flex-col items-center justify-center gap-2 p-6 text-sm text-ink-muted">
            <IconLoader2 size={20} stroke={1.5} className="animate-spin text-accent" />
            <span>Compiling skill specification...</span>
          </div>
        ) : !compiled ? (
          <div className="flex h-64 flex-col items-center justify-center gap-2 p-6 text-center">
            <p className="text-sm font-semibold text-ink">No compiled output yet</p>
            <p className="max-w-xs text-xs text-ink-muted">
              Click Automate Skill to parse your parameters, validate step conditions, and generate
              SKILL.md and shell scripts.
            </p>
          </div>
        ) : activeTab === "audit" ? (
          <div className="divide-y divide-border p-4">
            {/* Diagnostics */}
            <div className="pb-4">
              <h3 className="mb-3 text-xs font-semibold text-ink">
                Validation &amp; Security Diagnostics
              </h3>
              <ul className="space-y-2">
                {compiled.diagnostics.map((diag) => (
                  <li
                    key={diag.id}
                    className={`rounded-md border p-3 text-xs ${
                      diag.severity === "error"
                        ? "border-danger-border bg-danger-tint text-danger"
                        : diag.severity === "warning"
                          ? "border-warning-border bg-warning-tint text-warning"
                          : "border-success-border bg-success-tint text-success"
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      {diag.severity === "error" ? (
                        <IconAlertCircle size={15} stroke={1.5} className="mt-0.5 shrink-0" />
                      ) : diag.severity === "warning" ? (
                        <IconAlertTriangle size={15} stroke={1.5} className="mt-0.5 shrink-0" />
                      ) : (
                        <IconInfoCircle size={15} stroke={1.5} className="mt-0.5 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-semibold">{diag.code}</span>
                          {diag.field ? (
                            <span className="font-mono opacity-80">({diag.field})</span>
                          ) : null}
                        </div>
                        <p className="mt-1 text-ink">{diag.message}</p>
                        {diag.suggestion ? (
                          <p className="mt-1 text-ink-muted">Fix: {diag.suggestion}</p>
                        ) : null}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            {/* Condition AST Audit */}
            <div className="py-4">
              <h3 className="mb-3 text-xs font-semibold text-ink">
                Step Condition AST Audit
              </h3>
              <div className="space-y-2">
                {compiled.conditionAudit.map((entry, idx) => (
                  <div
                    key={entry.stepId}
                    className="rounded-md border border-border bg-surface-subtle/40 p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-ink">
                        Step {idx + 1}: {entry.stepTitle}
                      </span>
                      <span
                        className={`font-mono text-[11px] font-semibold ${
                          entry.valid ? "text-success" : "text-danger"
                        }`}
                      >
                        {entry.valid ? "PARSED" : "SYNTAX ERROR"}
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-ink-secondary">
                      when: {entry.expression}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-ink-muted">
                      AST: {entry.astSummary}
                    </p>
                    {entry.unknownVariables.length > 0 ? (
                      <p className="mt-1 text-warning">
                        Undeclared variables: {entry.unknownVariables.join(", ")}
                      </p>
                    ) : null}
                    {entry.error ? (
                      <p className="mt-1 text-danger">{entry.error}</p>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>

            {/* Upcoming Cron Runs */}
            <div className="pt-4">
              <h3 className="mb-2 text-xs font-semibold text-ink">
                Schedule Preview
              </h3>
              <p className="text-xs text-ink-secondary">{compiled.cronSummary}</p>
              {compiled.nextRunsUtc.length > 0 ? (
                <ul className="mt-2 space-y-1 font-mono text-xs text-ink-muted">
                  {compiled.nextRunsUtc.map((iso) => (
                    <li key={iso}>{iso}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-xs text-ink-muted">
                  No automated schedule runs configured.
                </p>
              )}
            </div>
          </div>
        ) : activeFile ? (
          <div className="flex flex-col">
            <div className="flex items-center justify-between gap-2 border-b border-border bg-surface-code px-4 py-2 text-xs text-ink-muted">
              <span className="truncate font-mono text-ink-secondary">{activeFile.path}</span>
              <div className="flex shrink-0 items-center gap-3">
                <span className="font-mono">
                  {activeFile.lineCount} lines, {activeFile.byteSize} B
                </span>
                <label className="inline-flex items-center gap-1.5 text-xs text-ink-secondary">
                  <input
                    type="checkbox"
                    checked={wrapLines}
                    onChange={(e) => setWrapLines(e.target.checked)}
                    className="h-3.5 w-3.5 accent-accent"
                  />
                  <span>Wrap</span>
                </label>
              </div>
            </div>

            <div className="overflow-x-auto bg-surface-code p-4">
              <pre
                className={`font-mono text-xs leading-relaxed text-ink ${
                  wrapLines ? "whitespace-pre-wrap break-words" : "whitespace-pre"
                }`}
              >
                {activeFile.content.split("\n").map((line, idx, arr) => {
                  if (idx === arr.length - 1 && line === "") return null;
                  return (
                    <div key={idx} className="table-row">
                      <span className="table-cell select-none pr-4 text-right text-ink-muted/70">
                        {idx + 1}
                      </span>
                      <span className="table-cell">{line || " "}</span>
                    </div>
                  );
                })}
              </pre>
            </div>
          </div>
        ) : null}
      </div>

      {/* Quick Install CLI Snippet & Timestamp */}
      {compiled ? (
        <div className="border-t border-border bg-surface-subtle/40 px-4 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5 text-[11px] text-ink-secondary">
              <IconTerminal2 size={14} stroke={1.5} className="shrink-0 text-ink-muted" aria-hidden="true" />
              <code className="truncate font-mono">{installCmd}</code>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyInstall()}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-xs border border-border bg-surface px-2 text-[11px] font-medium text-ink whitespace-nowrap transition-colors duration-150 hover:border-border-strong"
            >
              {copiedInstall ? (
                <IconCheck size={13} stroke={1.5} className="text-success" aria-hidden="true" />
              ) : (
                <IconCopy size={13} stroke={1.5} aria-hidden="true" />
              )}
              <span>{copiedInstall ? "Copied" : "Copy CLI"}</span>
            </button>
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-ink-muted">
            <span className="truncate font-mono">/{compiled.slug}</span>
            <span className="shrink-0 font-mono">
              Compiled {new Date(compiled.compiledAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
            </span>
          </div>
        </div>
      ) : null}
    </aside>
  );
}
