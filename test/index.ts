import { Throttle, ThrottleOptions } from '../src';

export const options: ThrottleOptions = { rate: 10000 };

/**
 * The tolerance, in milliseconds, allowed when asserting how long a
 * throttled transfer took. Timer scheduling under load is not exact.
 */
export const TOLERANCE = 750;

export interface ThrottleRun {
  received: string;
  duration: number;
}

/**
 * Writes `input` through `throttle` and resolves once the stream has ended,
 * reporting both what came out and how long it took.
 */
export function runThrottle(input: string, throttle = new Throttle(options)): Promise<ThrottleRun> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    let received = '';
    throttle.on('error', reject);
    throttle.on('data', (chunk) => (received += chunk));
    throttle.on('end', () => resolve({ received, duration: Date.now() - start }));
    throttle.end(input);
  });
}

/** How long `byteLength` bytes should take to pass through a throttle at `rate` bytes/s. */
export function expectedDuration(byteLength: number, rate: number): number {
  return (byteLength / rate) * 1000;
}

export function payload(char: string, byteLength: number): string {
  return char.repeat(byteLength);
}

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
