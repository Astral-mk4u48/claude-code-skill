import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createRequestLogger } from "@/lib/logger";
import { enforceRateLimit } from "@/lib/rate-limit";
import { ImportSkillRequestSchema, SkillSpecSchema } from "@/lib/schema";
import { parseSkillMarkdown } from "@/lib/skill-compiler";

export async function POST(request: NextRequest) {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const log = createRequestLogger("/api/import", requestId);

  const rl = await enforceRateLimit(request.headers, "import");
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

  const parsed = ImportSkillRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid SKILL.md import payload.",
        issues: parsed.error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
        requestId,
      },
      { status: 422, headers: { "x-request-id": requestId } }
    );
  }

  const spec = parseSkillMarkdown(parsed.data.markdown);
  const validated = SkillSpecSchema.safeParse(spec);
  if (!validated.success) {
    return NextResponse.json(
      {
        error: "Imported SKILL.md could not be normalized into a valid specification.",
        issues: validated.error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
        requestId,
      },
      { status: 422, headers: { "x-request-id": requestId } }
    );
  }

  log.info({ slug: validated.data.slug, steps: validated.data.steps.length }, "Imported SKILL.md");
  return NextResponse.json(
    { spec: validated.data, requestId },
    { status: 200, headers: { "x-request-id": requestId } }
  );
}
