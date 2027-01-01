"use client";

import {
  IconFileImport,
  IconKeyboard,
  IconPlayerPlay,
  IconLoader2,
} from "@tabler/icons-react";
import type { SkillPreset } from "@/lib/presets";

interface WorkbenchHeaderProps {
  presets: SkillPreset[];
  activePresetId: string;
  isCompiling: boolean;
  hasUnsavedChanges: boolean;
  onSelectPreset: (presetId: string) => void;
  onCompile: () => void;
  onOpenImport: () => void;
  onOpenShortcuts: () => void;
}

export function WorkbenchHeader({
  presets,
  activePresetId,
  isCompiling,
  hasUnsavedChanges,
  onSelectPreset,
  onCompile,
  onOpenImport,
  onOpenShortcuts,
}: WorkbenchHeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-surface">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2 sm:flex-nowrap sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-accent">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M5 7.5L10.5 12L5 16.5"
                stroke="#FFFFFF"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M12.5 16.5H19"
                stroke="#FFFFFF"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </svg>
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold tracking-[-0.015em] text-ink">
              Claude Code Skill Compiler
            </h1>
          </div>
        </div>

        <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-end">
          <div className="flex min-w-0 items-center gap-2">
            <label htmlFor="preset-select" className="sr-only">
              Load starter preset
            </label>
            <select
              id="preset-select"
              value={activePresetId}
              onChange={(e) => onSelectPreset(e.target.value)}
              className="h-10 max-w-[200px] truncate rounded-sm border border-border bg-surface px-3 text-sm font-medium text-ink transition-colors duration-150 hover:border-border-strong sm:max-w-[230px]"
            >
              {presets.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  Preset: {preset.label}
                </option>
              ))}
              {activePresetId === "custom" ? (
                <option value="custom">Custom Specification</option>
              ) : null}
            </select>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onOpenImport}
              className="inline-flex h-10 items-center gap-1.5 rounded-sm border border-border bg-surface px-3 text-sm font-medium text-ink-secondary whitespace-nowrap transition-colors duration-150 hover:border-border-strong hover:text-ink"
              title="Import an existing SKILL.md file"
            >
              <IconFileImport size={16} stroke={1.5} aria-hidden="true" />
              <span className="hidden md:inline">Import SKILL.md</span>
            </button>

            <button
              type="button"
              onClick={onOpenShortcuts}
              className="inline-flex h-10 w-10 items-center justify-center rounded-sm border border-border bg-surface text-ink-secondary transition-colors duration-150 hover:border-border-strong hover:text-ink"
              aria-label="Open keyboard shortcuts"
              title="Keyboard shortcuts (?)"
            >
              <IconKeyboard size={18} stroke={1.5} aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onCompile}
              disabled={isCompiling}
              className="inline-flex h-10 items-center gap-2 rounded-sm bg-accent px-4 text-sm font-semibold text-on-accent whitespace-nowrap transition-colors duration-150 hover:bg-accent-hover disabled:opacity-65"
            >
              {isCompiling ? (
                <IconLoader2 size={16} stroke={1.5} className="animate-spin" aria-hidden="true" />
              ) : (
                <IconPlayerPlay size={16} stroke={1.5} aria-hidden="true" />
              )}
              <span>{isCompiling ? "Compiling..." : "Automate Skill"}</span>
              {hasUnsavedChanges && !isCompiling ? (
                <span
                  className="h-1.5 w-1.5 rounded-full bg-on-accent"
                  aria-label="Pending changes"
                />
              ) : null}
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
