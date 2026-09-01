import { delay, expectedDuration, options, payload, runThrottle, TOLERANCE } from '.';
import { Throttle, ThrottleGroup } from '../src';

describe('Throttle', () => {
  it('emits the data it was given at the configured rate', async () => {
    const input = payload('A', 25000);
    const { received, duration } = await runThrottle(input);
    const expected = expectedDuration(input.length, options.rate);

    expect(received).toBe(input);
    expect(duration).toBeGreaterThan(expected - TOLERANCE);
    expect(duration).toBeLessThan(expected + TOLERANCE);
  });

  it('emits all data at rates below 10 bytes/s', async () => {
    const input = payload('A', 8);
    const { received } = await runThrottle(input, new Throttle({ rate: 4 }));

    expect(received).toBe(input);
  });

  it('emits all data after the rate is lowered below 10 bytes/s', async () => {
    const throttle = new Throttle({ rate: 1000 });
    throttle.group.setRate(4);
    const input = payload('A', 8);

    expect((await runThrottle(input, throttle)).received).toBe(input);
  });

  it('speeds up when the rate is raised mid-transfer', async () => {
    const input = payload('A', 25000);
    const throttle = new Throttle(options);
    const run = runThrottle(input, throttle);
    await delay(500);
    throttle.group.setRate(options.rate * 2);
    const { received, duration } = await run;

    expect(received).toBe(input);
    expect(duration).toBeLessThan(expectedDuration(input.length, options.rate));
  });

  it('stops drawing tokens from the group once destroyed', async () => {
    const group = new ThrottleGroup({ rate: 10000 });
    const throttle = group.createThrottle();
    throttle.on('error', () => undefined);
    throttle.resume();
    throttle.write(Buffer.alloc(1_000_000, 0x41));

    await delay(300);
    throttle.destroy();
    await delay(250); // let the in-flight token request settle

    const removeTokens = jest.spyOn(group.bucket, 'removeTokens');
    await delay(500); // several chunks' worth of time at this rate

    expect(removeTokens).not.toHaveBeenCalled();
  }, 15000);
});
