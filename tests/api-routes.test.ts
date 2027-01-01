import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET as healthzGet } from "@/app/api/healthz/route";
import { GET as presetsGet } from "@/app/api/presets/route";
import { POST as compilePost } from "@/app/api/compile/route";
import { POST as validateConditionPost } from "@/app/api/validate-condition/route";
import { POST as importPost } from "@/app/api/import/route";
import { POST as exportZipPost } from "@/app/api/export-zip/route";
import { getDefaultPreset } from "@/lib/presets";
import { resetMemoryRateLimiterForTests } from "@/lib/rate-limit";

function makeJsonRequest(url: string, body: unknown, ip = "198.51.100.10"): NextRequest {
  return new NextRequest(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": ip,
    },
    body: JSON.stringify(body),
  });
}

describe("API routes integration", () => {
  beforeEach(() => {
    resetMemoryRateLimiterForTests();
    delete process.env.RATE_LIMIT_MAX_REQUESTS;
  });

  it("GET /api/healthz returns 200 and compiler ok check", async () => {
    const res = await healthzGet();
    expect(res.status).toBe(200);
    const data = (await res.json()) as { status: string; checks: { compiler: string } };
    expect(data.status).toBe("ok");
    expect(data.checks.compiler).toBe("ok");
  });

  it("GET /api/presets returns 3 authentic domain presets", async () => {
    const res = await presetsGet();
    expect(res.status).toBe(200);
    const data = (await res.json()) as { presets: Array<{ id: string }> };
    expect(data.presets.length).toBe(3);
  });

  it("POST /api/compile compiles valid spec and rejects invalid payloads with 422", async () => {
    const validRes = await compilePost(
      makeJsonRequest("http://localhost:3000/api/compile", getDefaultPreset().spec)
    );
    expect(validRes.status).toBe(200);
    const validData = (await validRes.json()) as { result: { status: string; slug: string } };
    expect(validData.result.status).toBe("valid");
    expect(validData.result.slug).toBe("weekly-project-review");

    const invalidRes = await compilePost(
      makeJsonRequest("http://localhost:3000/api/compile", {
        ...getDefaultPreset().spec,
        slug: "NOT A VALID SLUG!",
        maxIterations: 99,
      })
    );
    expect(invalidRes.status).toBe(422);
  });

  it("POST /api/compile enforces rate limiting with 429", async () => {
    process.env.RATE_LIMIT_MAX_REQUESTS = "2";
    const ip = "203.0.113.55";
    const spec = getDefaultPreset().spec;

    const r1 = await compilePost(makeJsonRequest("http://localhost:3000/api/compile", spec, ip));
    const r2 = await compilePost(makeJsonRequest("http://localhost:3000/api/compile", spec, ip));
    const r3 = await compilePost(makeJsonRequest("http://localhost:3000/api/compile", spec, ip));

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(429);
  });

  it("POST /api/validate-condition evaluates complex boolean guards", async () => {
    const res = await validateConditionPost(
      makeJsonRequest("http://localhost:3000/api/validate-condition", {
        expression: 'commits_count > 2 && (branch == "main" || !dry_run)',
        variables: { commits_count: 4, branch: "main", dry_run: true },
      })
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as { ok: boolean; result: boolean };
    expect(data.ok).toBe(true);
    expect(data.result).toBe(true);
  });

  it("POST /api/import parses SKILL.md into structured SkillSpec", async () => {
    const md = `---
name: nightly-lint-sweep
description: Audit TypeScript errors and open TODOs every night.
allowed-tools: Read, Bash
---

# Nightly Lint Sweep

### Step 1: Run tsc
- **Type:** \`verify\`
- **Condition:** \`changed_files > 0\`
- **On Failure:** \`halt\`

\`\`\`bash
npx tsc --noEmit
\`\`\`
`;
    const res = await importPost(
      makeJsonRequest("http://localhost:3000/api/import", { markdown: md })
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as { spec: { slug: string; steps: Array<{ condition: string }> } };
    expect(data.spec.slug).toBe("nightly-lint-sweep");
    expect(data.spec.steps[0]?.condition).toBe("changed_files > 0");
  });

  it("POST /api/export-zip streams a binary application/zip bundle", async () => {
    const res = await exportZipPost(
      makeJsonRequest("http://localhost:3000/api/export-zip", getDefaultPreset().spec)
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/zip");
    expect(res.headers.get("content-disposition")).toContain("weekly-project-review-claude-skill.zip");

    const buf = new Uint8Array(await res.arrayBuffer());
    expect(buf.byteLength).toBeGreaterThan(200);
    expect(buf[0]).toBe(0x50);
    expect(buf[1]).toBe(0x4b);
  });
});
