import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createRequestLogger } from "@/lib/logger";
import { enforceRateLimit } from "@/lib/rate-limit";
import { SkillSpecSchema } from "@/lib/schema";
import { compileSkillSpec } from "@/lib/skill-compiler";
import { createZipArchive } from "@/lib/zip";

export async function POST(request: NextRequest) {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const log = createRequestLogger("/api/export-zip", requestId);

  const rl = await enforceRateLimit(request.headers, "export-zip");
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Try again shortly.", requestId },
      { status: 429, headers: { "x-request-id": requestId } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON.", requestId },
      { status: 400, headers: { "x-request-id": requestId } }
    );
  }

  const parsed = SkillSpecSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Cannot export ZIP: skill specification has validation errors.",
        issues: parsed.error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
        requestId,
      },
      { status: 422, headers: { "x-request-id": requestId } }
    );
  }

  const compiled = compileSkillSpec(parsed.data);
  const installGuide = [
    `# Install ${parsed.data.name} (${compiled.slug})`,
    "",
    "1. Copy the skill directory into your repository or personal Claude folder:",
    `   mkdir -p .claude/skills/${compiled.slug}`,
    `   cp .claude/skills/${compiled.slug}/SKILL.md ${compiled.installPath}`,
    "",
    "2. Make the shell runner executable and test with --dry-run:",
    `   chmod +x scripts/run-${compiled.slug}.sh`,
    `   ./scripts/run-${compiled.slug}.sh --dry-run`,
    "",
    "3. Optional: add the cron line from claude-hooks.json to your crontab (crontab -e).",
    "",
  ].join("\n");

  const zipBytes = createZipArchive([
    {
      path: `.claude/skills/${compiled.slug}/SKILL.md`,
      content: compiled.files.skillMarkdown.content,
    },
    {
      path: `scripts/run-${compiled.slug}.sh`,
      content: compiled.files.shellScript.content,
      executable: true,
    },
    {
      path: `.claude/claude-hooks.json`,
      content: compiled.files.hooksConfig.content,
    },
    {
      path: `INSTALL.txt`,
      content: installGuide,
    },
  ]);

  log.info({ slug: compiled.slug, bytes: zipBytes.byteLength }, "Exported skill ZIP bundle");

  return new NextResponse(Buffer.from(zipBytes), {
    status: 200,
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="${compiled.slug}-claude-skill.zip"`,
      "content-length": String(zipBytes.byteLength),
      "x-request-id": requestId,
      "cache-control": "no-store",
    },
  });
}
