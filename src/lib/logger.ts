import pino from "pino";

const VALID_LEVELS = new Set(["fatal", "error", "warn", "info", "debug", "trace", "silent"]);

const rawLevel = process.env.LOG_LEVEL ?? (process.env.NODE_ENV === "test" ? "silent" : "info");
const level = VALID_LEVELS.has(rawLevel) ? rawLevel : "info";

export const logger = pino({
  name: "claude-code-skill",
  level,
  base: {
    service: "claude-code-skill",
    env: process.env.NODE_ENV ?? "development",
  },
  timestamp: pino.stdTimeFunctions.isoTime,
});

export function createRequestLogger(route: string, requestId: string) {
  return logger.child({ route, requestId });
}
