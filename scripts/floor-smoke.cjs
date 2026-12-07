'use strict';
// Smoke test for the packed package on the oldest Node.js versions it claims to support (see "engines").
// It runs outside jest, in a directory where the tarball is installed, and loads the package by name, which also
// exercises the "exports" map. Plain CommonJS and ES2017 syntax only, so that the oldest supported Node.js can run it.
const assert = require('assert');
const { Throttle, ThrottleGroup } = require('@kldzj/stream-throttle');

function collect(stream, input) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    stream.on('error', reject);
    stream.on('data', (chunk) => chunks.push(chunk));
    stream.on('end', () => resolve(Buffer.concat(chunks)));
    stream.end(input);
  });
}

async function main() {
  // ES modules import the same package by name, with named imports.
  const esm = await import('@kldzj/stream-throttle');
  assert.strictEqual(esm.Throttle, Throttle, 'the ES module import did not resolve to the CommonJS build');

  // The 1.2.0 fix: below 10 B/s the chunk size used to floor to 0 and nothing was emitted.
  const slow = await collect(new Throttle({ rate: 5 }), Buffer.alloc(8, 'a'));
  assert.strictEqual(slow.length, 8, `a Throttle at rate 5 passed ${slow.length} of 8 bytes`);

  // A group hands out throttles that share one rate.
  const group = new ThrottleGroup({ rate: 1000 });
  const [first, second] = await Promise.all([
    collect(group.createThrottle(), Buffer.alloc(100, 'b')),
    collect(group.createThrottle(), Buffer.alloc(100, 'c')),
  ]);
  assert.strictEqual(first.length, 100, 'the first throttle of a group lost data');
  assert.strictEqual(second.length, 100, 'the second throttle of a group lost data');

  // The 1.2.0 setters validate their input.
  assert.throws(() => group.setChunkSize(0), /Chunk size must be greater than 0/);
  assert.strictEqual(group.chunkSize, 100, 'a rejected setChunkSize changed the chunk size');

  console.log(`floor smoke passed on Node ${process.versions.node}`);
}

// A hung stream should fail the check, not stall the job.
const timer = setTimeout(() => {
  console.error('floor smoke timed out');
  process.exit(1);
}, 30000);

main().then(
  () => clearTimeout(timer),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
