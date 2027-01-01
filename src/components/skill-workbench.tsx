"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SkillPreset } from "@/lib/presets";
import type { CompileResult, SkillSpec } from "@/lib/schema";
import { ImportModal } from "./import-modal";
import { OutputInspector, type OutputTab } from "./output-inspector";
import { ShortcutsModal } from "./shortcuts-modal";
import { SkillBuilderForm } from "./skill-builder-form";
import { WorkbenchHeader } from "./workbench-header";

interface SkillWorkbenchProps {
  presets: SkillPreset[];
  initialPresetId: string;
  initialSpec: SkillSpec;
  initialCompiled: CompileResult;
}

export function SkillWorkbench({
  presets,
  initialPresetId,
  initialSpec,
  initialCompiled,
}: SkillWorkbenchProps) {
  const [activePresetId, setActivePresetId] = useState(initialPresetId);
  const [spec, setSpec] = useState<SkillSpec>(initialSpec);
  const [compiled, setCompiled] = useState<CompileResult | null>(initialCompiled);
  const [activeTab, setActiveTab] = useState<OutputTab>("skill");
  const [isCompiling, setIsCompiling] = useState(false);
  const [isExportingZip, setIsExportingZip] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [copiedRecently, setCopiedRecently] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const compileSpec = useCallback(async (targetSpec: SkillSpec) => {
    setIsCompiling(true);
    setApiError(null);
    setFieldErrors({});
    try {
      const response = await fetch("/api/compile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(targetSpec),
      });

      const payload = (await response.json()) as {
        result?: CompileResult;
        error?: string;
        issues?: Array<{ path: string; message: string }>;
      };

      if (!response.ok || !payload.result) {
        if (payload.issues && payload.issues.length > 0) {
          const nextMap: Record<string, string> = {};
          for (const issue of payload.issues) {
            nextMap[issue.path] = issue.message;
          }
          setFieldErrors(nextMap);
          setApiError(
            `${payload.error ?? "Validation failed"} (${payload.issues[0]?.path}: ${payload.issues[0]?.message})`
          );
        } else {
          setApiError(payload.error ?? "Compilation failed. Check your inputs and retry.");
        }
        return;
      }

      setCompiled(payload.result);
      setHasUnsavedChanges(false);
      if (payload.result.status === "invalid") {
        setActiveTab("audit");
      }
    } catch {
      setApiError("Network error while calling /api/compile. Retry in a moment.");
    } finally {
      setIsCompiling(false);
    }
  }, []);

  const handleSpecChange = useCallback((nextSpec: SkillSpec) => {
    setSpec(nextSpec);
    setActivePresetId("custom");
    setHasUnsavedChanges(true);
    setFieldErrors({});
  }, []);

  const handleSelectPreset = useCallback(
    (presetId: string) => {
      const found = presets.find((p) => p.id === presetId);
      if (!found) return;
      setActivePresetId(found.id);
      setSpec(found.spec);
      setActiveTab("skill");
      void compileSpec(found.spec);
    },
    [presets, compileSpec]
  );

  const getActiveFile = useCallback(() => {
    if (!compiled || activeTab === "audit") return null;
    if (activeTab === "skill") return compiled.files.skillMarkdown;
    if (activeTab === "shell") return compiled.files.shellScript;
    return compiled.files.hooksConfig;
  }, [compiled, activeTab]);

  const handleCopyActive = useCallback(async () => {
    const file = getActiveFile();
    if (!file) return;
    try {
      await navigator.clipboard.writeText(file.content);
      setCopiedRecently(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedRecently(false), 1800);
    } catch {
      setApiError("Clipboard access was blocked by the browser. Use Download instead.");
    }
  }, [getActiveFile]);

  const handleDownloadActive = useCallback(() => {
    const file = getActiveFile();
    if (!file) return;
    const blob = new Blob([file.content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }, [getActiveFile]);

  const handleDownloadZip = useCallback(async () => {
    setIsExportingZip(true);
    setApiError(null);
    try {
      const response = await fetch("/api/export-zip", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(spec),
      });
      if (!response.ok) {
        const errPayload = (await response.json()) as { error?: string };
        setApiError(errPayload.error ?? "Could not export ZIP bundle.");
        return;
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${spec.slug}-claude-skill.zip`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      setApiError("Network error while downloading ZIP bundle.");
    } finally {
      setIsExportingZip(false);
    }
  }, [spec]);

  const handleImportMarkdown = useCallback(
    async (markdown: string) => {
      const response = await fetch("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markdown }),
      });
      const payload = (await response.json()) as { spec?: SkillSpec; error?: string };
      if (!response.ok || !payload.spec) {
        throw new Error(payload.error ?? "Unable to parse SKILL.md");
      }
      setSpec(payload.spec);
      setActivePresetId("custom");
      setActiveTab("skill");
      await compileSpec(payload.spec);
    },
    [compileSpec]
  );

  // Global keyboard shortcuts
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const inEditable =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;

      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        void compileSpec(spec);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "c") {
        e.preventDefault();
        void handleCopyActive();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "e") {
        e.preventDefault();
        void handleDownloadZip();
        return;
      }

      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        if (e.key === "1") {
          e.preventDefault();
          setActiveTab("skill");
          return;
        }
        if (e.key === "2") {
          e.preventDefault();
          setActiveTab("shell");
          return;
        }
        if (e.key === "3") {
          e.preventDefault();
          setActiveTab("hooks");
          return;
        }
        if (e.key === "4") {
          e.preventDefault();
          setActiveTab("audit");
          return;
        }
      }

      if (!inEditable && e.key === "?" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [compileSpec, handleCopyActive, handleDownloadZip, spec]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  return (
    <div className="flex min-h-[100svh] flex-col bg-canvas">
      <WorkbenchHeader
        presets={presets}
        activePresetId={activePresetId}
        isCompiling={isCompiling}
        hasUnsavedChanges={hasUnsavedChanges}
        onSelectPreset={handleSelectPreset}
        onCompile={() => void compileSpec(spec)}
        onOpenImport={() => setImportOpen(true)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />

      <main className="animate-workbench-enter mx-auto w-full max-w-[1440px] flex-1 px-4 py-4 sm:px-6 sm:py-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {presets.map((preset) => {
              const isCurrent = activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectPreset(preset.id)}
                  className={`inline-flex h-10 items-center rounded-sm border px-3 text-xs font-medium whitespace-nowrap transition-colors duration-150 ${
                    isCurrent
                      ? "border-accent-border bg-accent-tint text-accent"
                      : "border-border bg-surface text-ink-secondary hover:border-border-strong hover:text-ink"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-ink-muted">
            Press <kbd className="rounded-xs border border-border bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink">Ctrl+Enter</kbd> to compile or{" "}
            <kbd className="rounded-xs border border-border bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink">?</kbd> for shortcuts
          </p>
        </div>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-6 xl:col-span-7">
            <SkillBuilderForm
              spec={spec}
              fieldErrors={fieldErrors}
              onChange={handleSpecChange}
            />
          </div>

          <div className="min-w-0 lg:col-span-6 xl:col-span-5">
            <OutputInspector
              compiled={compiled}
              activeTab={activeTab}
              isCompiling={isCompiling}
              isExportingZip={isExportingZip}
              apiError={apiError}
              onTabChange={setActiveTab}
              onCopyActive={handleCopyActive}
              onDownloadActive={handleDownloadActive}
              onDownloadZip={handleDownloadZip}
              onRetryCompile={() => void compileSpec(spec)}
              copiedRecently={copiedRecently}
            />
          </div>
        </div>
      </main>

      <ImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={handleImportMarkdown}
      />

      <ShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
    </div>
  );
}
