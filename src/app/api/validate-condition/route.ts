import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { evaluateCondition } from "@/lib/condition-parser";
import { createRequestLogger } from "@/lib/logger";
import { enforceRateLimit } from "@/lib/rate-limit";
import { ConditionEvalRequestSchema } from "@/lib/schema";

export async function POST(request: NextRequest) {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const log = createRequestLogger("/api/validate-condition", requestId);

  const rl = await enforceRateLimit(request.headers, "validate-condition");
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

  const parsed = ConditionEvalRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid condition payload.",
        issues: parsed.error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
        requestId,
      },
      { status: 422, headers: { "x-request-id": requestId } }
    );
  }

  const evaluation = evaluateCondition(parsed.data.expression, parsed.data.variables);
  log.info({ ok: evaluation.ok }, "Evaluated workflow condition expression");

  return NextResponse.json(
    {
      ...evaluation,
      requestId,
    },
    { status: 200, headers: { "x-request-id": requestId } }
  );
}
