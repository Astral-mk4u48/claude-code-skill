import { describe, expect, it } from "vitest";
import { analyzeCronExpression } from "@/lib/cron";

describe("cron expression analyzer", () => {
  const fixedOrigin = new Date("2027-01-01T08:00:00Z"); // Friday

  it("computes summary and next 3 UTC runs for weekly Monday schedule", () => {
    const result = analyzeCronExpression("0 9 * * 1", fixedOrigin, 3);
    expect(result.valid).toBe(true);
    expect(result.summary).toBe("Every Monday at 09:00 UTC");
    expect(result.nextRunsUtc).toEqual([
      "2027-01-04T09:00:00Z",
      "2027-01-11T09:00:00Z",
      "2027-01-18T09:00:00Z",
    ]);
  });

  it("computes daily and monthly schedules accurately", () => {
    const daily = analyzeCronExpression("30 8 * * *", fixedOrigin, 2);
    expect(daily.valid).toBe(true);
    expect(daily.summary).toBe("Every day at 08:30 UTC");
    expect(daily.nextRunsUtc).toEqual([
      "2027-01-01T08:30:00Z",
      "2027-01-02T08:30:00Z",
    ]);

    const monthly = analyzeCronExpression("0 10 1 * *", fixedOrigin, 2);
    expect(monthly.valid).toBe(true);
    expect(monthly.summary).toBe("Day 1 of every month at 10:00 UTC");
    expect(monthly.nextRunsUtc).toEqual([
      "2027-01-01T10:00:00Z",
      "2027-02-01T10:00:00Z",
    ]);
  });

  it("rejects malformed or out-of-range cron expressions", () => {
    expect(analyzeCronExpression("0 9 * *", fixedOrigin).valid).toBe(false);
    expect(analyzeCronExpression("65 9 * * 1", fixedOrigin).valid).toBe(false);
    expect(analyzeCronExpression("0 25 * * 1", fixedOrigin).valid).toBe(false);
    expect(analyzeCronExpression("0 9 32 * 1", fixedOrigin).valid).toBe(false);
  });
});
