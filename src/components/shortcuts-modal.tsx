"use client";

import { useEffect } from "react";
import { IconX } from "@tabler/icons-react";

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUT_ITEMS = [
  { keys: ["Ctrl / Cmd", "Enter"], action: "Compile and validate active skill" },
  { keys: ["Ctrl / Cmd", "Shift", "C"], action: "Copy currently selected output file" },
  { keys: ["Ctrl / Cmd", "Shift", "E"], action: "Download compiled ZIP bundle" },
  { keys: ["Alt", "1"], action: "Switch output tab to SKILL.md" },
  { keys: ["Alt", "2"], action: "Switch output tab to run-skill.sh" },
  { keys: ["Alt", "3"], action: "Switch output tab to hooks.json" },
  { keys: ["Alt", "4"], action: "Switch output tab to Audit & AST" },
  { keys: ["?"], action: "Toggle this keyboard shortcuts reference" },
  { keys: ["Esc"], action: "Close any open modal dialog" },
] as const;

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-popover-open w-full max-w-lg rounded-lg border border-border bg-surface shadow-modal">
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <h2 id="shortcuts-modal-title" className="text-base font-semibold text-ink">
            Keyboard Shortcuts
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 w-10 items-center justify-center rounded-sm text-ink-muted transition-colors duration-150 hover:bg-surface-subtle hover:text-ink"
            aria-label="Close shortcuts dialog"
          >
            <IconX size={18} stroke={1.5} />
          </button>
        </div>

        <ul className="divide-y divide-border px-6 py-2">
          {SHORTCUT_ITEMS.map((item) => (
            <li
              key={item.action}
              className="flex items-center justify-between gap-4 py-3 text-sm"
            >
              <span className="text-ink-secondary">{item.action}</span>
              <span className="flex shrink-0 items-center gap-1">
                {item.keys.map((keyLabel) => (
                  <kbd
                    key={keyLabel}
                    className="rounded-xs border border-border bg-surface-subtle px-2 py-0.5 font-mono text-xs font-medium text-ink"
                  >
                    {keyLabel}
                  </kbd>
                ))}
              </span>
            </li>
          ))}
        </ul>

        <div className="flex justify-end border-t border-border px-6 py-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 items-center rounded-sm border border-border bg-surface px-4 text-sm font-medium text-ink whitespace-nowrap transition-colors duration-150 hover:border-border-strong"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
