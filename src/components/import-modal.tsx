"use client";

import { useEffect, useState } from "react";
import { IconX, IconFileImport, IconLoader2 } from "@tabler/icons-react";

const SAMPLE_SKILL_MD = `---
name: release-changelog-prep
description: Collect merged commits since the latest git tag, verify tests, and draft release notes.
allowed-tools: Read, Write, Bash, Grep
model: sonnet
context: fork
---

# Release Changelog Prep

Collect merged commits since the latest git tag and draft a clean release section.

## Schedule & Execution Guardrails
- **Install Scope:** \`.claude/skills/release-changelog-prep/SKILL.md\`
- **Cadence:** Every Friday at 16:00 UTC (\`0 16 * * 5\`)
- **Max Iterations:** \`3\`

## Parameters
| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| \`RELEASE_BRANCH\` | \`string\` | Yes | \`main\` | Target branch to inspect |
| \`RUN_TESTS\` | \`boolean\` | No | \`true\` | Execute test suite before drafting notes |

## Workflow Steps

### Step 1: Gather commits since last tag
- **Type:** \`shell\`
- **Condition:** \`always\`
- **On Failure:** \`halt\`

\`\`\`bash
git log $(git describe --tags --abbrev=0)..HEAD --oneline
\`\`\`

### Step 2: Run release verification suite
- **Type:** \`verify\`
- **Condition:** \`RUN_TESTS == true && commits_count > 0\`
- **On Failure:** \`halt\`

\`\`\`bash
npm test
\`\`\`
`;

interface ImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (markdown: string) => Promise<void>;
}

export function ImportModal({ open, onClose, onImported }: ImportModalProps) {
  const [markdown, setMarkdown] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSubmit() {
    if (markdown.trim().length < 10) {
      setError("Paste a valid SKILL.md document (at least 10 characters) before importing.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onImported(markdown);
      setMarkdown("");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to parse SKILL.md");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-popover-open w-full max-w-2xl rounded-lg border border-border bg-surface shadow-modal">
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div>
            <h2 id="import-modal-title" className="text-base font-semibold text-ink">
              Import Existing SKILL.md
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              Parse YAML frontmatter, parameters, and conditional workflow steps back into the editor.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 w-10 items-center justify-center rounded-sm text-ink-muted transition-colors duration-150 hover:bg-surface-subtle hover:text-ink"
            aria-label="Close import modal"
          >
            <IconX size={18} stroke={1.5} />
          </button>
        </div>

        <div className="p-6">
          <div className="mb-2 flex items-center justify-between gap-2">
            <label htmlFor="import-skill-textarea" className="text-sm font-medium text-ink">
              SKILL.md Source
            </label>
            <button
              type="button"
              onClick={() => {
                setMarkdown(SAMPLE_SKILL_MD);
                setError(null);
              }}
              className="text-sm font-medium text-accent whitespace-nowrap hover:underline"
            >
              Load Sample SKILL.md
            </button>
          </div>
          <textarea
            id="import-skill-textarea"
            value={markdown}
            onChange={(e) => {
              setMarkdown(e.target.value);
              if (error) setError(null);
            }}
            rows={12}
            placeholder="Paste your --- frontmatter and ## Workflow Steps markdown here..."
            className="w-full rounded-md border border-border bg-surface-code p-3 font-mono text-xs leading-relaxed text-ink transition-colors duration-150 focus:border-accent"
          />

          {error ? (
            <p
              role="alert"
              className="mt-3 rounded-sm border border-danger-border bg-danger-tint px-3 py-2 text-sm text-danger"
            >
              {error}
            </p>
          ) : null}

          <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-10 items-center rounded-sm border border-border bg-surface px-4 text-sm font-medium text-ink-secondary whitespace-nowrap transition-colors duration-150 hover:border-border-strong hover:text-ink"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={submitting}
              className="inline-flex h-10 items-center gap-2 rounded-sm bg-accent px-4 text-sm font-semibold text-on-accent whitespace-nowrap transition-colors duration-150 hover:bg-accent-hover disabled:opacity-65"
            >
              {submitting ? (
                <IconLoader2 size={16} stroke={1.5} className="animate-spin" />
              ) : (
                <IconFileImport size={16} stroke={1.5} />
              )}
              <span>{submitting ? "Parsing..." : "Parse SKILL.md"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
