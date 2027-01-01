export interface CronParseResult {
  valid: boolean;
  summary: string;
  nextRunsUtc: string[];
  error?: string;
}

const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

function parseField(
  field: string,
  min: number,
  max: number,
  normalizeSevenToZero = false
): Set<number> | null {
  const values = new Set<number>();
  const segments = field.split(",");

  for (const segment of segments) {
    const trimmed = segment.trim();
    if (!trimmed) return null;

    const stepParts = trimmed.split("/");
    if (stepParts.length > 2) return null;

    const rangePart = stepParts[0] ?? "";
    const step = stepParts[1] !== undefined ? Number(stepParts[1]) : 1;
    if (!Number.isInteger(step) || step <= 0) return null;

    let start = min;
    let end = max;

    if (rangePart === "*") {
      start = min;
      end = max;
    } else if (rangePart.includes("-")) {
      const bounds = rangePart.split("-");
      if (bounds.length !== 2) return null;
      start = Number(bounds[0]);
      end = Number(bounds[1]);
      if (!Number.isInteger(start) || !Number.isInteger(end) || start > end) {
        return null;
      }
    } else {
      const single = Number(rangePart);
      if (!Number.isInteger(single)) return null;
      start = single;
      end = stepParts[1] !== undefined ? max : single;
    }

    if (start < min || end > max) return null;

    for (let v = start; v <= end; v += step) {
      values.add(normalizeSevenToZero && v === 7 ? 0 : v);
    }
  }

  return values.size > 0 ? values : null;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function summarizeCron(parts: [string, string, string, string, string]): string {
  const [minute, hour, dom, month, dow] = parts;

  if (minute.startsWith("*/") && hour === "*" && dom === "*" && month === "*" && dow === "*") {
    return `Every ${minute.slice(2)} minutes (UTC)`;
  }

  const isFixedTime = /^\d+$/.test(minute) && /^\d+$/.test(hour);
  const timeLabel = isFixedTime ? `${pad2(Number(hour))}:${pad2(Number(minute))} UTC` : null;

  if (timeLabel && dom === "*" && month === "*" && dow === "*") {
    return `Every day at ${timeLabel}`;
  }

  if (timeLabel && dom === "*" && month === "*" && /^\d+$/.test(dow)) {
    const dayIdx = Number(dow) === 7 ? 0 : Number(dow);
    return `Every ${DAY_NAMES[dayIdx] ?? "day"} at ${timeLabel}`;
  }

  if (timeLabel && dom === "*" && month === "*" && dow === "1-5") {
    return `Weekdays (Mon-Fri) at ${timeLabel}`;
  }

  if (timeLabel && /^\d+$/.test(dom) && month === "*" && dow === "*") {
    return `Day ${dom} of every month at ${timeLabel}`;
  }

  return `Custom cron (${parts.join(" ")}) UTC`;
}

export function analyzeCronExpression(
  expression: string,
  fromDate: Date = new Date(),
  count = 3
): CronParseResult {
  const trimmed = expression.trim();
  if (!trimmed) {
    return {
      valid: false,
      summary: "No schedule configured",
      nextRunsUtc: [],
      error: "Cron expression cannot be empty for scheduled tasks",
    };
  }

  const rawParts = trimmed.split(/\s+/);
  if (rawParts.length !== 5) {
    return {
      valid: false,
      summary: "Invalid cron expression",
      nextRunsUtc: [],
      error: `Expected 5 space-separated fields (min hour dom month dow), got ${rawParts.length}`,
    };
  }

  const parts = rawParts as [string, string, string, string, string];
  const minutes = parseField(parts[0], 0, 59);
  const hours = parseField(parts[1], 0, 23);
  const doms = parseField(parts[2], 1, 31);
  const months = parseField(parts[3], 1, 12);
  const dows = parseField(parts[4], 0, 7, true);

  if (!minutes) {
    return { valid: false, summary: "Invalid minute field", nextRunsUtc: [], error: `Invalid minute field "${parts[0]}" (valid range 0-59)` };
  }
  if (!hours) {
    return { valid: false, summary: "Invalid hour field", nextRunsUtc: [], error: `Invalid hour field "${parts[1]}" (valid range 0-23)` };
  }
  if (!doms) {
    return { valid: false, summary: "Invalid day-of-month field", nextRunsUtc: [], error: `Invalid day-of-month field "${parts[2]}" (valid range 1-31)` };
  }
  if (!months) {
    return { valid: false, summary: "Invalid month field", nextRunsUtc: [], error: `Invalid month field "${parts[3]}" (valid range 1-12)` };
  }
  if (!dows) {
    return { valid: false, summary: "Invalid day-of-week field", nextRunsUtc: [], error: `Invalid day-of-week field "${parts[4]}" (valid range 0-7)` };
  }

  const nextRuns: string[] = [];
  const cursor = new Date(fromDate.getTime());
  cursor.setUTCSeconds(0, 0);
  cursor.setUTCMinutes(cursor.getUTCMinutes() + 1);

  const domWildcard = parts[2] === "*";
  const dowWildcard = parts[4] === "*";

  // Scan at most 366 days ahead so sparse schedules (e.g. Feb 29 or yearly) stay fast.
  const maxYearLimit = cursor.getUTCFullYear() + 2;
  let guard = 0;

  while (nextRuns.length < count && cursor.getUTCFullYear() <= maxYearLimit && guard < 100000) {
    guard += 1;

    const month = cursor.getUTCMonth() + 1;
    if (!months.has(month)) {
      cursor.setUTCMonth(cursor.getUTCMonth() + 1, 1);
      cursor.setUTCHours(0, 0, 0, 0);
      continue;
    }

    const dom = cursor.getUTCDate();
    const dow = cursor.getUTCDay();
    const domMatch = doms.has(dom);
    const dowMatch = dows.has(dow);
    const dayMatches =
      domWildcard && dowWildcard
        ? true
        : domWildcard
          ? dowMatch
          : dowWildcard
            ? domMatch
            : domMatch || dowMatch;

    if (!dayMatches) {
      cursor.setUTCDate(cursor.getUTCDate() + 1);
      cursor.setUTCHours(0, 0, 0, 0);
      continue;
    }

    const hour = cursor.getUTCHours();
    if (!hours.has(hour)) {
      cursor.setUTCHours(hour + 1, 0, 0, 0);
      continue;
    }

    const minute = cursor.getUTCMinutes();
    if (!minutes.has(minute)) {
      cursor.setUTCMinutes(minute + 1, 0, 0);
      continue;
    }

    nextRuns.push(cursor.toISOString().replace(".000Z", "Z"));
    cursor.setUTCMinutes(cursor.getUTCMinutes() + 1, 0, 0);
  }

  return {
    valid: true,
    summary: summarizeCron(parts),
    nextRunsUtc: nextRuns,
  };
}
