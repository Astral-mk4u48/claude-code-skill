import crypto from "crypto";
import { NextResponse } from "next/server";
import { createRequestLogger } from "@/lib/logger";
import { isShuttingDown, registerShutdownHooks } from "@/lib/lifecycle";
import { getDefaultPreset } from "@/lib/presets";
import { compileSkillSpec } from "@/lib/skill-compiler";

registerShutdownHooks();

async function checkRedisHealth(): Promise<"configured-ok" | "configured-error" | "not-configured"> {
  const restUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const restToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!restUrl || !restToken) return "not-configured";

  try {
    const res = await fetch(`${restUrl}/ping`, {
      headers: { Authorization: `Bearer ${restToken}` },
      signal: AbortSignal.timeout(1500),
    });
    return res.ok ? "configured-ok" : "configured-error";
  } catch {
    return "configured-error";
  }
}

export async function GET() {
  const requestId = crypto.randomUUID();
  const log = createRequestLogger("/api/healthz", requestId);

  if (isShuttingDown()) {
    return NextResponse.json(
      { status: "draining", requestId },
      { status: 503, headers: { "x-request-id": requestId } }
    );
  }

  let compilerOk = false;
  try {
    const probe = compileSkillSpec(getDefaultPreset().spec);
    compilerOk = probe.status !== "invalid" && probe.files.skillMarkdown.lineCount > 5;
  } catch (err) {
    log.error({ err }, "Compiler self-check failed during healthz probe");
  }

  const redisStatus = await checkRedisHealth();
  const healthy = compilerOk && redisStatus !== "configured-error";

  log.info({ healthy, compilerOk, redisStatus }, "Health probe completed");

  return NextResponse.json(
    {
      status: healthy ? "ok" : "degraded",
      requestId,
      uptimeSeconds: Math.floor(process.uptime()),
      checks: {
        compiler: compilerOk ? "ok" : "error",
        redis: redisStatus,
      },
      timestamp: new Date().toISOString(),
    },
    {
      status: healthy ? 200 : 503,
      headers: {
        "x-request-id": requestId,
        "cache-control": "no-store",
      },
    }
  );
}
