import { logger } from "./logger";

type CleanupFn = () => Promise<void> | void;

const cleanupHandlers: CleanupFn[] = [];
let hooksRegistered = false;
let shuttingDown = false;

export function isShuttingDown(): boolean {
  return shuttingDown;
}

export function onShutdown(handler: CleanupFn): void {
  cleanupHandlers.push(handler);
}

export function registerShutdownHooks(): void {
  if (hooksRegistered || typeof process === "undefined" || typeof process.on !== "function") {
    return;
  }
  hooksRegistered = true;

  const handleSignal = async (signal: NodeJS.Signals) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, "Received shutdown signal, draining cleanup handlers");

    for (const handler of cleanupHandlers) {
      try {
        await handler();
      } catch (err) {
        logger.error({ err, signal }, "Error while running shutdown cleanup handler");
      }
    }

    logger.info({ signal }, "Graceful shutdown complete");
  };

  process.once("SIGTERM", () => {
    void handleSignal("SIGTERM");
  });
  process.once("SIGINT", () => {
    void handleSignal("SIGINT");
  });
}
