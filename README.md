# @kldzj/stream-throttle

Limit how many bytes a Node.js stream passes per second. Use a `Throttle` for one transfer or a `ThrottleGroup`
to share a limit across several. You can change the rate while data is flowing.

Node.js 16 or later · TypeScript types included · [Docs and demos](https://stream-throttle.kldzj.dev/)

## Installation

```sh
npm install @kldzj/stream-throttle
pnpm add @kldzj/stream-throttle
yarn add @kldzj/stream-throttle
bun add @kldzj/stream-throttle
```

For TypeScript, install `@types/node`. With TypeScript 6.0 or later, include `"node"` in `compilerOptions.types` in your
`tsconfig.json`.

## Usage

A `Throttle` is a `Transform` stream. You can use it with `pipeline()` or `.pipe()`. Both `Throttle` and
`ThrottleGroup` take the same [options](#options). Only `rate` is required.

### `Throttle`

Save this as `slow.mjs` to watch a line of text appear at 10 bytes per second.

```js
import { pipeline } from 'node:stream/promises';
import { Throttle } from '@kldzj/stream-throttle';

const throttle = new Throttle({ rate: 10 });
await pipeline(process.stdin, throttle, process.stdout);
```

```sh
printf 'One byte at a time.\n' | node slow.mjs
```

### `ThrottleGroup`

These two file copies share 1 MiB/s. Each gets its own `Throttle`. The split can vary, and when one copy
finishes the other can use the full rate. The `wx` flag keeps existing `.copy` files from being overwritten.

```js
import { createReadStream, createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { ThrottleGroup } from '@kldzj/stream-throttle';

const group = new ThrottleGroup({ rate: 1024 * 1024 });

function copy(file) {
  return pipeline(
    createReadStream(file),
    group.createThrottle(),
    createWriteStream(`${file}.copy`, { flags: 'wx' }),
  );
}

await Promise.all([copy('a.zip'), copy('b.zip')]);
```

## Options

The options object has the type `ThrottleOptions`, which the package exports.

| Option | Meaning | Default |
| --- | --- | --- |
| `rate` | Sustained rate in bytes per second, at least 1 | — |
| `burst` | Bytes you can send at once after an idle period, at least `rate` | `rate` |
| `chunkSize` | Maximum bytes per output chunk, from 1 to `rate` | `rate / 10`, at least 1 |

Values are rounded down to whole bytes. The constructor and setters throw on non-finite or out-of-range values.

## Changing the rate on the fly

Use the group directly, or `throttle.group` for a single stream. `setRate` resets the chunk size to its default
and raises the burst if needed. Lowering the rate leaves the burst alone. Each stream can still emit one
pending chunk at its old size.

```js
group.setRate(4 * 1024 * 1024);
group.setChunkSize(group.rate / 6);
group.setBurst(group.rate * 1.5);
```

## Cancelling a stream

Call `throttle.destroy()` to stop one stream. If it was waiting for a chunk, that chunk can still count
against the group's limit.

## Special thanks

Thanks to [Tiago Quelhas](https://github.com/tjgq) for the original
[`stream-throttle`](https://github.com/tjgq/node-stream-throttle).

## License

This package uses the [MIT license](LICENSE). The original code from `stream-throttle` 0.1.3 is covered by the
[BSD-3-Clause license](LICENSE.stream-throttle). Both apply.
