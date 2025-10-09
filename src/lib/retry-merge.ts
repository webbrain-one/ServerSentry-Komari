export type RetryOptions = {
  enableRetry?: boolean;
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  onRetry?: (attempt: number, error: unknown, delayMs: number) => void;
  onGiveUp?: (error: unknown) => void;
};

export function getBackoffDelayMs(
  attempt: number,
  baseDelayMs: number,
  maxDelayMs: number
): number {
  const exp = Math.min(attempt, 10);
  return Math.min(baseDelayMs * Math.pow(2, exp - 1), maxDelayMs);
}

export async function retryAsync<T>(
  task: () => Promise<T>,
  options: RetryOptions = {}
): Promise<T> {
  const {
    enableRetry = true,
    maxRetries = 3,
    baseDelayMs = 1000,
    maxDelayMs = 10000,
    onRetry,
    onGiveUp,
  } = options;

  let attempt = 0;
  // attempt: 0 means first try without delay
  // subsequent attempts are delayed with backoff
  for (;;) {
    try {
      return await task();
    } catch (error) {
      attempt += 1;
      if (!enableRetry || attempt > maxRetries) {
        onGiveUp?.(error);
        throw error;
      }
      const delay = getBackoffDelayMs(attempt, baseDelayMs, maxDelayMs);
      onRetry?.(attempt, error, delay);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}

export type RafBatchCallback<T> = (latest: T) => void;

export function createRafBatcher<T>(): {
  schedule: (value: T, cb: RafBatchCallback<T>) => void;
  cancel: () => void;
} {
  let rafId: number | null = null;
  let latestValue: T | null = null;
  let latestCb: RafBatchCallback<T> | null = null;

  return {
    schedule(value, cb) {
      latestValue = value;
      latestCb = cb;
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        const v = latestValue as T;
        const c = latestCb as RafBatchCallback<T>;
        rafId = null;
        latestValue = null;
        latestCb = null;
        c(v);
      });
    },
    cancel() {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      latestValue = null;
      latestCb = null;
    },
  };
}
