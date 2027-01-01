import { ImageResponse } from "next/og";

export const alt = "Claude Code Task Automation Workbench";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px",
          backgroundColor: "#F7F8FA",
          color: "#111827",
          fontFamily: "sans-serif",
          border: "1px solid #DDE3EC",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
          <div
            style={{
              width: "44px",
              height: "44px",
              borderRadius: "10px",
              backgroundColor: "#0F4C81",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#FFFFFF",
              fontSize: "22px",
              fontWeight: 700,
            }}
          >
            &gt;_
          </div>
          <span style={{ fontSize: "24px", fontWeight: 600, color: "#0F4C81" }}>
            claude-code-skill
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "18px", maxWidth: "900px" }}>
          <div style={{ fontSize: "56px", fontWeight: 700, lineHeight: 1.1, letterSpacing: "-0.02em" }}>
            Claude Code Task Automation
          </div>
          <div style={{ fontSize: "26px", color: "#526072", lineHeight: 1.4 }}>
            Compile recurring developer workflows into validated SKILL.md specs, conditional step pipelines, cron schedules, and runnable shell wrappers.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderTop: "1px solid #DDE3EC",
            paddingTop: "24px",
            fontSize: "20px",
            color: "#526072",
          }}
        >
          <span>SKILL.md + run-skill.sh + claude-hooks.json + AST Audit</span>
          <span style={{ color: "#111827", fontWeight: 600 }}>Built by Pavan (@Astral-mk4u48)</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
