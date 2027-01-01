import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createRequestLogger } from "@/lib/logger";
import { enforceRateLimit } from "@/lib/rate-limit";
import { SkillSpecSchema } from "@/lib/schema";
import { compileSkillSpec } from "@/lib/skill-compiler";

export async function POST(request: NextRequest) {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const log = createRequestLogger("/api/compile", requestId);

  const rl = await enforceRateLimit(request.headers, "compile");
  if (!rl.allowed) {
    log.warn({ remaining: rl.remaining }, "Compile rate limit exceeded");
    return NextResponse.json(
      {
        error: "Rate limit exceeded. Wait a few seconds before compiling again.",
        requestId,
      },
      {
        status: 429,
        headers: {
          "x-request-id": requestId,
          "x-ratelimit-limit": String(rl.limit),
          "x-ratelimit-remaining": "0",
          "x-ratelimit-reset": String(rl.resetAtSeconds),
        },
      }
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
    log.info({ issueCount: parsed.error.issues.length }, "Rejected invalid skill specification");
    return NextResponse.json(
      {
        error: "Skill specification validation failed.",
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
        requestId,
      },
      { status: 422, headers: { "x-request-id": requestId } }
    );
  }

  const result = compileSkillSpec(parsed.data);
  log.info(
    {
      slug: result.slug,
      status: result.status,
      steps: parsed.data.steps.length,
      diagnostics: result.diagnostics.length,
    },
    "Compiled Claude Code skill bundle"
  );

  return NextResponse.json(
    { result, requestId },
    {
      status: 200,
      headers: {
        "x-request-id": requestId,
        "x-ratelimit-limit": String(rl.limit),
        "x-ratelimit-remaining": String(rl.remaining),
      },
    }
  );
}
