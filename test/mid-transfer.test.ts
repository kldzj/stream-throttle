import { Throttle, ThrottleGroup } from '../src';

// These tests run on Jest's fake clock. It replaces setTimeout and performance.now(), which is all `limiter` uses to
// fill the bucket, so every run gives the same numbers and no real time passes. The stream internals keep their real
// nextTick, microtask and setImmediate queues. Installing the fake timers again starts a fresh clock at 0.
const useFakeClock = (): void => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate'] });
};

beforeEach(useFakeClock);

afterEach(() => {
  jest.useRealTimers();
});

/** Bytes that differ from their neighbours, so that a lost, repeated or reordered slice changes the output. */
function pattern(length: number, seed = 0): Buffer {
  const data = Buffer.alloc(length);
  for (let i = 0; i < length; i++) {
    data[i] = (i + seed) % 251;
  }
  return data;
}

interface Run {
  input: Buffer;
  /** Every 'data' chunk, in order. */
  chunks: Buffer[];
  /** The clock, in milliseconds, when each chunk arrived. */
  at: number[];
  error?: Error;
  ended: boolean;
}

/** Writes `parts` through `throttle`, then ends it, recording what comes out and when. */
function run(throttle: Throttle, ...parts: Buffer[]): Run {
  const result: Run = { input: Buffer.concat(parts), chunks: [], at: [], ended: false };
  throttle.on('error', (error) => (result.error = error));
  throttle.on('data', (chunk: Buffer) => {
    result.chunks.push(chunk);
    result.at.push(performance.now());
  });
  throttle.on('end', () => (result.ended = true));
  for (const part of parts) {
    throttle.write(part);
  }
  throttle.end();
  return result;
}

const output = (result: Run): Buffer => Buffer.concat(result.chunks);
const received = (result: Run): number => output(result).length;
const chunksAfter = (result: Run, time: number): Buffer[] => result.chunks.filter((_, i) => result.at[i] > time);
const bytesAfter = (result: Run, time: number): number =>
  chunksAfter(result, time).reduce((sum, chunk) => sum + chunk.length, 0);

/** What has come out so far is exactly the start of the input: nothing lost, repeated or out of order. */
function expectIntactSoFar(result: Run): void {
  expect(result.error).toBeUndefined();
  expect(output(result).equals(result.input.subarray(0, received(result)))).toBe(true);
}

/** Lets the transfers run to their end, for at most `limit` ms of the fake clock. */
async function runToEnd(results: Run[], limit = 60_000): Promise<void> {
  for (let elapsed = 0; elapsed < limit && !results.every((r) => r.ended || r.error); elapsed += 1000) {
    await jest.advanceTimersByTimeAsync(1000);
  }
}

/** The transfer finished with every byte of the input, once each and in order. */
function expectComplete(result: Run): void {
  expect(result.error).toBeUndefined();
  expect(result.ended).toBe(true);
  expect(received(result)).toBe(result.input.length);
  expect(output(result).equals(result.input)).toBe(true);
}

describe('lowering the limits while a slice waits for bandwidth', () => {
  it('does not error the stream (setRate, then setBurst, on a lone throttle)', async () => {
    const throttle = new Throttle({ rate: 10000 }); // slices of 1000 bytes
    const result = run(throttle, pattern(50000));

    await jest.advanceTimersByTimeAsync(150); // the first slice has passed, the second is waiting
    expect(received(result)).toBe(1000);
    const changedAt = performance.now();
    throttle.group.setRate(100); // slices of 10 bytes, the bucket still holds 10000
    throttle.group.setBurst(100); // the waiting 1000-byte slice no longer fits in the bucket

    await jest.advanceTimersByTimeAsync(2000);
    expectIntactSoFar(result);
    // The waiting slice was cut again to the new size, and the stream goes on at about 100 bytes per second.
    expect(chunksAfter(result, changedAt).every((chunk) => chunk.length <= 10)).toBe(true);
    expect(Math.abs(bytesAfter(result, changedAt) - 200)).toBeLessThanOrEqual(10);

    // The rest of the 50 000 bytes passes at the new rate too: 490 seconds.
    await runToEnd([result], 600_000);
    expectComplete(result);
  });

  it('cuts a slice that waits again when the limits are lowered twice', async () => {
    const throttle = new Throttle({ rate: 10000 });
    const result = run(throttle, pattern(5000));

    await jest.advanceTimersByTimeAsync(150);
    throttle.group.setRate(100);
    throttle.group.setBurst(100);
    await jest.advanceTimersByTimeAsync(100); // a 10-byte slice is waiting now
    const changedAt = performance.now();
    throttle.group.setRate(2); // slices of 1 byte
    throttle.group.setBurst(2);

    await jest.advanceTimersByTimeAsync(5000);
    expectIntactSoFar(result);
    expect(chunksAfter(result, changedAt).every((chunk) => chunk.length === 1)).toBe(true);
    expect(bytesAfter(result, changedAt)).toBeGreaterThanOrEqual(9);
    expect(bytesAfter(result, changedAt)).toBeLessThanOrEqual(11);

    throttle.group.setRate(10000);
    await runToEnd([result]);
    expectComplete(result);
  });

  it('does not error any stream of a group', async () => {
    const group = new ThrottleGroup({ rate: 10000 });
    // Several writes each, so that the slicing also crosses from one written chunk to the next.
    const results = [0, 1, 2].map((seed) =>
      run(group.createThrottle(), pattern(4000, seed), pattern(6000, seed + 50), pattern(2000, seed + 100))
    );

    await jest.advanceTimersByTimeAsync(150); // every throttle has a 1000-byte slice waiting
    const changedAt = performance.now();
    group.setRate(100);
    group.setBurst(100);

    await jest.advanceTimersByTimeAsync(2000);
    for (const result of results) {
      expectIntactSoFar(result);
      expect(chunksAfter(result, changedAt).every((chunk) => chunk.length <= 10)).toBe(true);
    }
    // Together they keep to the group's new 100 bytes per second, and they keep moving.
    const together = results.reduce((sum, result) => sum + bytesAfter(result, changedAt), 0);
    expect(together).toBeGreaterThanOrEqual(150);
    expect(together).toBeLessThanOrEqual(250);

    group.setRate(10000);
    await runToEnd(results);
    results.forEach(expectComplete);
  });

  it('draws nothing more for a throttle destroyed while its slice no longer fits', async () => {
    // The same transfer twice: once alone, once next to a throttle that is destroyed as the limits are lowered.
    // If the destroyed throttle cut a new slice, it would take bandwidth from the other one.
    const survivorAfterChange = async (withDestroyed: boolean) => {
      // Each run gets a fresh clock: limiter rounds the time, and the same start makes the rounding the same.
      useFakeClock();
      const group = new ThrottleGroup({ rate: 10000 });
      const doomed = withDestroyed ? group.createThrottle() : undefined;
      const doomedRun = doomed && run(doomed, pattern(50000));
      const survivorThrottle = group.createThrottle();
      const survivor = run(survivorThrottle, pattern(50000, 1));

      await jest.advanceTimersByTimeAsync(150); // both throttles have a 1000-byte slice waiting
      const changedAt = performance.now();
      group.setRate(100);
      group.setChunkSize(100); // a new slice would take a whole second of the new rate
      group.setBurst(100);
      doomed?.destroy();

      await jest.advanceTimersByTimeAsync(3000);
      if (doomedRun) {
        expect(doomedRun.error).toBeUndefined();
        expect(bytesAfter(doomedRun, changedAt)).toBe(0);
      }
      expectIntactSoFar(survivor);
      survivorThrottle.destroy();
      return {
        sizes: chunksAfter(survivor, changedAt).map((chunk) => chunk.length),
        msAfterChange: survivor.at.filter((at) => at > changedAt).map((at) => at - changedAt),
      };
    };

    const alone = await survivorAfterChange(false);
    expect(alone.sizes).toEqual([100, 100, 100]);
    expect(await survivorAfterChange(true)).toEqual(alone);
  });

  it('caps a slice at the size of a bucket resized directly through `bucket`', async () => {
    const group = new ThrottleGroup({ rate: 10000 }); // slices of 1000 bytes
    group.bucket.bucketSize = 500;
    const result = run(group.createThrottle(), pattern(3000));

    await jest.advanceTimersByTimeAsync(1000);
    expectIntactSoFar(result);
    expect(result.chunks.every((chunk) => chunk.length <= 500)).toBe(true);
    expect(received(result)).toBeGreaterThan(0);

    await runToEnd([result]);
    expectComplete(result);
  });

  it("still passes everything at once through limiter's unlimited bucket (a bucket size of 0)", async () => {
    const group = new ThrottleGroup({ rate: 10000 });
    group.bucket.bucketSize = 0;
    const result = run(group.createThrottle(), pattern(30000));

    await jest.advanceTimersByTimeAsync(0);
    expectComplete(result);
    expect(result.chunks.map((chunk) => chunk.length)).toEqual(new Array(30).fill(1000)); // slices of chunkSize
  });

  it('errors, as before, rather than dropping data when the bucket is resized below one byte', async () => {
    const group = new ThrottleGroup({ rate: 10000 });
    group.bucket.bucketSize = 0.5;
    // A throttle that kept cutting slices that cannot fit would retry forever in microtasks and hang the run, so
    // count the requests and fail fast instead.
    const removeTokens = group.bucket.removeTokens.bind(group.bucket);
    let requests = 0;
    group.bucket.removeTokens = (count: number) => {
      if (++requests > 100) throw new Error('the throttle retried without making progress');
      return removeTokens(count);
    };
    const result = run(group.createThrottle(), pattern(3000));

    await jest.advanceTimersByTimeAsync(1000);
    expect(result.error?.message).toMatch(/exceeds bucket size/);
    expect(received(result)).toBe(0);
  });
});

/** A change made while every throttle has a 1000-byte slice waiting, with what it means for the slices after it. */
interface Change {
  name: string;
  apply: (group: ThrottleGroup) => void;
  /** The waiting slice no longer fits in the bucket, so it has to be cut again to the new size. */
  recut: boolean;
}

const changes: Change[] = [
  { name: 'setRate down, then setBurst down', recut: true, apply: (g) => (g.setRate(100), g.setBurst(100)) },
  {
    name: 'setRate down, setChunkSize down, then setBurst down',
    recut: true,
    apply: (g) => (g.setRate(100), g.setChunkSize(50), g.setBurst(100)),
  },
  {
    name: 'setRate and setBurst to one byte below the waiting slice',
    recut: true,
    apply: (g) => (g.setRate(999), g.setBurst(999)),
  },
  {
    name: 'setRate and setBurst to exactly the waiting slice',
    recut: false,
    apply: (g) => (g.setRate(1000), g.setBurst(1000)),
  },
  { name: 'setBurst down, then setRate down', recut: false, apply: (g) => (g.setBurst(10000), g.setRate(100)) },
  {
    name: 'setRate down, setBurst down, then setRate up again at once',
    recut: false,
    apply: (g) => (g.setRate(100), g.setBurst(100), g.setRate(10000)),
  },
  { name: 'setRate down', recut: false, apply: (g) => g.setRate(100) },
  { name: 'setRate up', recut: false, apply: (g) => g.setRate(40000) },
  { name: 'setBurst down', recut: false, apply: (g) => g.setBurst(10000) },
  { name: 'setBurst up', recut: false, apply: (g) => g.setBurst(40000) },
  { name: 'setChunkSize down', recut: false, apply: (g) => g.setChunkSize(10) },
  { name: 'setChunkSize up', recut: false, apply: (g) => g.setChunkSize(10000) },
];

describe.each([
  ['a lone throttle', 1],
  ['a group of three throttles', 3],
])('changing the limits while a slice waits, on %s', (_, count) => {
  it.each(changes)('$name: no error, no lost or repeated bytes', async ({ apply, recut }) => {
    const group = new ThrottleGroup({ rate: 10000, burst: 20000 }); // slices of 1000 bytes
    const throttles = Array.from({ length: count }, () => group.createThrottle());
    const results = throttles.map((throttle, seed) => run(throttle, pattern(20000, seed)));

    await jest.advanceTimersByTimeAsync(150); // every throttle has a 1000-byte slice waiting
    const changedAt = performance.now();
    apply(group);
    const { rate, chunkSize } = group;

    await jest.advanceTimersByTimeAsync(2000);
    let together = 0;
    for (const result of results) {
      expectIntactSoFar(result);
      // The new limits apply from the next slice at the latest: at most the one slice that was already waiting
      // comes out at the old size, and none when it had to be cut again.
      const after = chunksAfter(result, changedAt);
      const oldSize = after.filter((chunk) => chunk.length > chunkSize);
      expect(oldSize.length).toBeLessThanOrEqual(recut ? 0 : 1);
      if (oldSize.length === 1) {
        expect(after[0]).toBe(oldSize[0]);
      }
      together += bytesAfter(result, changedAt);
    }
    // Together they keep to the new rate, give or take the slices that were already waiting.
    expect(together).toBeLessThanOrEqual((rate * 2150) / 1000 + count * 1000);

    group.setRate(1_000_000);
    await runToEnd(results);
    results.forEach(expectComplete);
  });
});

describe("the README's 'Changing the rate on-the-fly' recipe, mid-transfer", () => {
  // The calls from the README, with the new rate as a parameter.
  const recipe = (group: ThrottleGroup, rate: number): void => {
    group.setRate(rate);
    group.setChunkSize(group.rate / 6);
    group.setBurst(group.rate * 1.5);
  };

  it.each([
    ['speeding up, as in the README', 4 * 1024 * 1024],
    ['slowing down', 1024],
  ])('%s', async (_, rate) => {
    const group = new ThrottleGroup({ rate: 1024 * 1024 }); // slices of 104 857 bytes
    const results = [run(group.createThrottle(), pattern(400_000)), run(group.createThrottle(), pattern(400_000, 7))];

    await jest.advanceTimersByTimeAsync(150);
    recipe(group, rate);
    expect(group.rate).toBe(rate);
    expect(group.chunkSize).toBe(Math.floor(rate / 6));
    expect(group.burst).toBe(Math.floor(rate * 1.5));

    await jest.advanceTimersByTimeAsync(2000);
    results.forEach(expectIntactSoFar);

    group.setRate(4 * 1024 * 1024);
    await runToEnd(results);
    results.forEach(expectComplete);
  });
});
