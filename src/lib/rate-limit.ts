import { logger } from "./logger";
import { onShutdown, registerShutdownHooks } from "./lifecycle";

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtSeconds: number;
  backend: "upstash" | "memory";
}

interface MemoryBucket {
  count: number;
  resetAtMs: number;
}

const memoryBuckets = new Map<string, MemoryBucket>();
const MAX_BUCKETS = 2000;

registerShutdownHooks();
onShutdown(() => {
  memoryBuckets.clear();
});

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

export function extractClientKey(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return headers.get("x-real-ip")?.trim() || "local";
}

async function checkUpstashRateLimit(
  key: string,
  limit: number,
  windowSeconds: number
): Promise<RateLimitResult | null> {
  const restUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const restToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!restUrl || !restToken) return null;

  try {
    const windowBucket = Math.floor(Date.now() / (windowSeconds * 1000));
    const redisKey = `rl:ccs:${key}:${windowBucket}`;
    const res = await fetch(`${restUrl}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${restToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([
        ["INCR", redisKey],
        ["EXPIRE", redisKey, windowSeconds],
      ]),
      signal: AbortSignal.timeout(2000),
    });

    if (!res.ok) {
      logger.warn({ status: res.status }, "Upstash rate limit pipeline failed; falling back to memory");
      return null;
    }

    const data = (await res.json()) as Array<{ result?: number }>;
    const count = Number(data[0]?.result ?? 1);
    const resetAtSeconds = (windowBucket + 1) * windowSeconds;

    return {
      allowed: count <= limit,
      limit,
      remaining: Math.max(0, limit - count),
      resetAtSeconds,
      backend: "upstash",
    };
  } catch (err) {
    logger.warn({ err }, "Upstash rate limit check error; falling back to memory");
    return null;
  }
}

function checkMemoryRateLimit(
  key: string,
  limit: number,
  windowSeconds: number
): RateLimitResult {
  const now = Date.now();

  if (memoryBuckets.size >= MAX_BUCKETS) {
    for (const [bucketKey, bucket] of memoryBuckets.entries()) {
      if (bucket.resetAtMs <= now) {
        memoryBuckets.delete(bucketKey);
      }
    }
    if (memoryBuckets.size >= MAX_BUCKETS) {
      memoryBuckets.clear();
    }
  }

  const existing = memoryBuckets.get(key);
  if (!existing || existing.resetAtMs <= now) {
    const resetAtMs = now + windowSeconds * 1000;
    memoryBuckets.set(key, { count: 1, resetAtMs });
    return {
      allowed: true,
      limit,
      remaining: Math.max(0, limit - 1),
      resetAtSeconds: Math.ceil(resetAtMs / 1000),
      backend: "memory",
    };
  }

  existing.count += 1;
  return {
    allowed: existing.count <= limit,
    limit,
    remaining: Math.max(0, limit - existing.count),
    resetAtSeconds: Math.ceil(existing.resetAtMs / 1000),
    backend: "memory",
  };
}

export async function enforceRateLimit(
  headers: Headers,
  scope: string
): Promise<RateLimitResult> {
  const limit = parsePositiveInt(process.env.RATE_LIMIT_MAX_REQUESTS, 60);
  const windowSeconds = parsePositiveInt(process.env.RATE_LIMIT_WINDOW_SECONDS, 60);
  const key = `${scope}:${extractClientKey(headers)}`;

  const upstashResult = await checkUpstashRateLimit(key, limit, windowSeconds);
  if (upstashResult) return upstashResult;

  return checkMemoryRateLimit(key, limit, windowSeconds);
}

export function resetMemoryRateLimiterForTests(): void {
  memoryBuckets.clear();
}
