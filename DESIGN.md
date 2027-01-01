# Visual Direction: Drafting Workbench

## Concept
Claude Code Task Automation is a tactile developer utility for compiling, validating, and exporting recurring Claude Code skills (`SKILL.md`, shell wrappers, and schedule hooks). The interface follows a **Minimalist Neutral + Single Accent** visual style modeled after drafting sheets and linear code workbenches: high-contrast slate ink on cool paper neutrals, crisp 1px structural rules, and a single cobalt blueprint accent reserved strictly for primary actions and active focus states.

## Color Palette (OKLCH Semantic Tokens)
Neutral tones carry subtle blue-slate chroma (`0.004` to `0.012` at hue `248`) so surfaces feel unified rather than sterile white and muddy gray.

| Role | Token | OKLCH | Hex Reference | Usage |
| --- | --- | --- | --- | --- |
| Page Canvas | `--color-canvas` | `oklch(97.7% 0.004 248)` | `#F7F8FA` | App background |
| Surface | `--color-surface` | `oklch(100% 0 0)` | `#FFFFFF` | Primary workbench panes and inputs |
| Subtle Surface | `--color-surface-subtle` | `oklch(95.8% 0.007 248)` | `#F0F3F7` | Code blocks, inactive tabs, table headers |
| Primary Ink | `--color-ink` | `oklch(21% 0.025 252)` | `#111827` | Headings, input text, code ink |
| Muted Ink | `--color-ink-muted` | `oklch(48% 0.024 248)` | `#526072` | Secondary labels, helper text, metadata |
| Rule / Border | `--color-border` | `oklch(90.5% 0.012 248)` | `#DDE3EC` | 1px dividers, field outlines |
| Primary Accent | `--color-accent` | `oklch(41% 0.115 248)` | `#0F4C81` | Compile CTA, active tab indicator, focus ring |
| Accent Hover | `--color-accent-hover` | `oklch(34% 0.105 248)` | `#0B3B65` | Primary button hover state |
| Accent Tint | `--color-accent-tint` | `oklch(95.5% 0.022 248)` | `#EAF2FA` | Active selection surface, subtle highlights |
| Success | `--color-success` | `oklch(48% 0.11 158)` | `#156F4B` | Passing validation checks and copied feedback |
| Warning | `--color-warning` | `oklch(52% 0.12 68)` | `#9A5B13` | Non-fatal security or shell lint advisories |
| Danger | `--color-danger` | `oklch(48% 0.17 26)` | `#B42318` | Condition syntax errors and invalid payloads |

## Typography
- **UI and Display:** `Plus Jakarta Sans` (weights 400, 500, 600, 700). Display workbench title at `24px / 600` (`-0.02em` tracking), section labels at `14px / 600`, body copy and inputs at `14px / 400` (`55-72ch` comfortable line length).
- **Code and Technical Metadata:** `JetBrains Mono` (weights 400, 500, 600). Reserved strictly for generated artifacts (`SKILL.md`, `run-skill.sh`, `hooks.json`), cron expressions, condition expressions, keyboard shortcut keycaps, and AST traces.

## Layout Concept
A single-row `56px` utility bar sits above an immediate asymmetric two-pane split workbench (`52%` Skill Builder on the left, `48%` sticky Live Output and Diagnostics Inspector on the right) on desktop, collapsing cleanly into a single-column stacked flow with zero horizontal overflow at `390px`.

## Memorable Principle
The live **Condition AST and Multi-File Skill Compiler**: editing parameters, iteration guards, or conditional workflow steps updates the compiled `SKILL.md`, runnable Bash wrapper, hook schedule JSON, and security/AST audit trace in lockstep.

## Spacing, Radii, and Motion Rules
- **Spacing Scale:** Strictly snapped to `4, 8, 12, 16, 24, 32px` with proximity grouping instead of wrapping every control inside nested boxes.
- **Concentric Corner Radii:** Outer workspace panes use `12px`, nested parameter/step containers use `8px`, and buttons/inputs inside them use `6px`.
- **Icons:** `@tabler/icons-react` exclusively with `stroke={1.5}` and uniform `16px` or `18px` sizing, used only to label concrete actions.
- **Motion:** Transitions stay between `150ms` and `220ms` (`cubic-bezier(0.16, 1, 0.3, 1)`), triggered strictly by user actions (tab switches, copy feedback, modal open/close), honoring `prefers-reduced-motion`.
