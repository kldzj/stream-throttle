## stream-throttle

A simple Node.js stream throttler.

### Installation

Using yarn:

```sh-session
$ yarn add @kldzj/stream-throttle
```

Using npm:

```sh-session
$ npm i -S @kldzj/stream-throttle
```

### Usage

#### Options

- `rate`: The sustained rate in bytes per second at which to emit data. Must be greater than 0.
- `burst`: The maximum number of bytes that may be emitted in a single burst (the token bucket size). Must be greater than or equal to `rate`. Defaults to `rate`.
- `chunkSize`: The size in bytes of the chunks the received data is split into. Must be between 1 and `rate`. Defaults to `rate / 10`, but never less than 1.

All three values are floored to whole bytes. Invalid values throw rather than being silently corrected.

#### `Throttle`

Used to throttle the output rate of a single stream.

```typescript
import { Throttle } from '@kldzj/stream-throttle';

const throttle = new Throttle({ rate: 10 });
process.stdin.pipe(throttle).pipe(process.stdout);
```

#### `ThrottleGroup`

Used to throttle the output rate across multiple streams.

```typescript
import { createConnection } from 'net';
import { ThrottleGroup } from '@kldzj/stream-throttle';

const group = new ThrottleGroup({ rate: 1024 * 1024 });
const addr = { host: 'www.google.com', port: 80 };
const throttled1 = createConnection(addr).pipe(group.createThrottle());
const throttled2 = createConnection(addr).pipe(group.createThrottle());
// ...
```

#### Changing the rate on-the-fly

You can call the setters below while data is flowing. The new limits apply from
the next chunk at the latest.

```typescript
const group = new ThrottleGroup({ rate: 1024 * 1024 });
// or group = new Throttle({ rate: 1024 * 1024 }).group;
// ...

group.setRate(4 * 1024 * 1024);
// in case you calculate the chunkSize differently
// you should call `setChunkSize` as well, as `setRate`
// recalculates `chunkSize`
group.setChunkSize(group.rate / 6);
// in addition, you can also call `setBurst` if
// you want to change the burst rate
group.setBurst(group.rate * 1.5);

// ...
```

#### Cancelling a stream

Destroying a `Throttle` stops it from drawing on its group's bandwidth, apart
from the one chunk it was already waiting for. Cancelling a transfer therefore
costs the others sharing the rate at most that chunk: by default, a tenth of a
second at the group's rate.

```typescript
const group = new ThrottleGroup({ rate: 1024 * 1024 });
const download = createConnection(addr).pipe(group.createThrottle());

download.destroy(); // stops drawing on the group after the chunk it is waiting for
```

## Special thanks

- Tiago Quelhas ([@tjgq](https://github.com/tjgq)) for the initial implementation ([`stream-throttle`](https://github.com/tjgq/node-stream-throttle)).

## License

This package is MIT-licensed: see [`LICENSE`](LICENSE). It is derived from
[`stream-throttle`](https://github.com/tjgq/node-stream-throttle) 0.1.3 by Tiago
Quelhas, whose code is used under the BSD-3-Clause license in
[`LICENSE.stream-throttle`](LICENSE.stream-throttle). Both apply
(`MIT AND BSD-3-Clause`).
