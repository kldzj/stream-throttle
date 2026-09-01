import { expectedDuration, options, payload, runThrottle, TOLERANCE } from '.';
import { ThrottleGroup } from '../src';

describe('ThrottleGroup', () => {
  describe('options', () => {
    it('rejects a rate of zero or less', () => {
      expect(() => new ThrottleGroup({ rate: 0 })).toThrow(/rate/i);
      expect(() => new ThrottleGroup({ rate: -1 })).toThrow(/rate/i);
    });

    it('rejects a burst below the rate', () => {
      expect(() => new ThrottleGroup({ rate: 100, burst: 99 })).toThrow(/burst/i);
      expect(() => new ThrottleGroup({ rate: 100, burst: 0 })).toThrow(/burst/i);
    });

    it('rejects a chunk size outside of the rate', () => {
      expect(() => new ThrottleGroup({ rate: 100, chunkSize: 0 })).toThrow(/chunk size/i);
      expect(() => new ThrottleGroup({ rate: 100, chunkSize: 101 })).toThrow(/chunk size/i);
    });

    it('never derives a chunk size of zero', () => {
      expect(new ThrottleGroup({ rate: 9 }).chunkSize).toBeGreaterThan(0);
      expect(new ThrottleGroup({ rate: 1 }).chunkSize).toBeGreaterThan(0);
    });
  });

  describe('setRate', () => {
    it('rejects a rate of zero or less', () => {
      const group = new ThrottleGroup(options);
      expect(() => group.setRate(0)).toThrow(/rate/i);
      expect(() => group.setRate(-100)).toThrow(/rate/i);
      expect(group.rate).toBe(options.rate);
    });

    it('never derives a chunk size of zero', () => {
      const group = new ThrottleGroup(options);
      group.setRate(9);
      expect(group.chunkSize).toBeGreaterThan(0);
    });

    it('raises the burst to match a rate above it', () => {
      const group = new ThrottleGroup({ rate: 100, burst: 150 });
      group.setRate(200);
      expect(group.burst).toBe(200);
    });
  });

  describe('setBurst', () => {
    it('rejects a burst below the rate', () => {
      const group = new ThrottleGroup(options);
      expect(() => group.setBurst(options.rate - 1)).toThrow(/burst/i);
    });

    it('accepts a burst above the rate', () => {
      const group = new ThrottleGroup(options);
      group.setBurst(options.rate * 2);
      expect(group.burst).toBe(options.rate * 2);
    });
  });

  describe('setChunkSize', () => {
    it('rejects a chunk size of zero or less', () => {
      const group = new ThrottleGroup(options);
      expect(() => group.setChunkSize(0)).toThrow(/chunk size/i);
      expect(() => group.setChunkSize(-50)).toThrow(/chunk size/i);
      expect(group.chunkSize).toBe(options.rate / 10);
    });

    it('rejects a chunk size above the rate', () => {
      const group = new ThrottleGroup(options);
      expect(() => group.setChunkSize(options.rate + 1)).toThrow(/chunk size/i);
    });
  });

  describe('throttling', () => {
    it('caps the combined rate of its streams', async () => {
      const streams = 3;
      const input = payload('A', 25000);
      const group = new ThrottleGroup({ rate: options.rate * streams });

      const start = Date.now();
      const runs = await Promise.all(
        new Array(streams).fill(0).map(() => runThrottle(input, group.createThrottle()))
      );
      const duration = Date.now() - start;
      const expected = expectedDuration(input.length * streams, group.rate);

      for (const { received } of runs) {
        expect(received).toBe(input);
      }

      expect(duration).toBeGreaterThan(expected - TOLERANCE);
      expect(duration).toBeLessThan(expected + TOLERANCE);
    }, 15000);

    it('delivers every stream intact when the rate changes mid-transfer', async () => {
      const input = payload('A', 10000);
      const group = new ThrottleGroup(options);
      const runs = Promise.all([
        runThrottle(input, group.createThrottle()),
        runThrottle(input, group.createThrottle()),
        runThrottle(input, group.createThrottle()),
      ]);

      setTimeout(() => group.setRate(group.rate * 3), 500);

      for (const { received } of await runs) {
        expect(received).toBe(input);
      }
    }, 15000);
  });
});
