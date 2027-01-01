import crypto from "crypto";
import { NextResponse } from "next/server";
import { createRequestLogger } from "@/lib/logger";
import { SKILL_PRESETS } from "@/lib/presets";

export async function GET() {
  const requestId = crypto.randomUUID();
  const log = createRequestLogger("/api/presets", requestId);
  log.info({ count: SKILL_PRESETS.length }, "Served starter skill presets");

  return NextResponse.json(
    {
      presets: SKILL_PRESETS,
      requestId,
    },
    {
      status: 200,
      headers: {
        "x-request-id": requestId,
        "cache-control": "public, max-age=300",
      },
    }
  );
}
