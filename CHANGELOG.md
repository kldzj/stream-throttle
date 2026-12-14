# Changelog

All notable changes to this package are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the package uses
[Semantic Versioning](https://semver.org/).

Older versions, 1.0.0 to 1.1.1, have no changelog: see the
[git tags](https://github.com/kldzj/stream-throttle/tags) for what they contain.

## 1.2.2 — 2026-12-15

Documentation and package metadata only. Stream behaviour is unchanged.

- The [README](https://github.com/kldzj/stream-throttle/blob/v1.2.2/README.md#usage) shows how to slow down
  terminal output and share one rate between two file copies. It also covers changing the rate during a transfer.
- Added pnpm and Bun install commands. The package now includes the changelog and links to the
  [docs and demos](https://stream-throttle.kldzj.dev/).

## 1.2.1 — 2026-12-09

Fixes a stream error when a running transfer is slowed down, and adds the license notice of the original
`stream-throttle`, which this package is derived from.

### Fixed

- Slowing down a running transfer could kill it with an error. Lowering the rate with `setRate`, then the burst with
  `setBurst` below the chunk a throttle was already waiting for, failed that throttle's stream with an error such as
  `Requested tokens 1000 exceeds bucket size 100`. The README's "Changing the rate on-the-fly" calls did this when
  used to slow a group down sharply. The waiting chunk is now cut to the new size, and the transfer goes on at the new
  limits without losing or repeating any bytes.

### Changed (may need action)

- The package's license is now `MIT AND BSD-3-Clause` (v1.2.0: `MIT`). Your code needs no change, but if a license
  check in your project allows only listed licenses, add BSD-3-Clause to the list.

  This package is derived from `stream-throttle` 0.1.3 by Tiago Quelhas. Its BSD-3-Clause license requires that its
  notice is kept with copies of the code, so the package now ships it as `LICENSE.stream-throttle`, next to the MIT
  `LICENSE`.

### Docs

- The README said that destroying a `Throttle` stops it from consuming any further bandwidth from its group. It still
  takes the one chunk it was already waiting for, and the README now says so. The 1.2.0 changelog entry said the same
  and is corrected.
- The README says that the setters can be called while data is flowing, and a new License section names both license
  files.

## 1.2.0 — 2026-12-07

Fixes data loss at low rates and a leak of bandwidth from shared groups, and makes invalid options and setter values
throw instead of being accepted. Every setter now validates its value, so read "Changed" before you update.

### Fixed

- Below 10 bytes per second nothing was emitted: the default chunk size, `rate / 10`, was rounded down to 0, so a
  `Throttle` at `rate: 5` passed no data at all. The default is now at least 1 byte.
- A destroyed `Throttle` kept taking bandwidth from its `ThrottleGroup` until its pending chunks were gone, which slowed
  the group's other streams. It now stops after the one chunk it was already waiting for.
- `setChunkSize(0)` was accepted, and then the throttle emitted nothing. It throws now. `setChunkSize` with a negative
  number or `NaN` was accepted in the same way.
- A fractional `rate`, `burst` or `chunkSize` passed to the constructor was not rounded down, as the setters did. All
  three are now floored to whole bytes.

### Changed (may need action)

- The constructor and the setters validate their values, and throw an `Error` for a value that used to be accepted:
  - `new ThrottleGroup` / `new Throttle` throw when `rate` is `NaN` or `Infinity` (v1.1: accepted); when `burst` is
    `0` (v1.1: ignored, and `rate` was used) or `NaN`; and when `chunkSize` is `NaN` (v1.1: accepted).
  - They also throw when `rate` or `chunkSize` is below 1, because values are floored to whole bytes first (v1.1
    accepted a fraction such as `0.5`).
  - `setRate` throws unless the rate is a finite number of at least 1 (v1.1: `0`, negative numbers and `NaN` were
    accepted).
  - `setBurst` throws when the burst is `NaN` or `Infinity`, besides a burst below the rate as before.
  - `setChunkSize` throws unless the chunk size is between 1 and the rate (v1.1: only a chunk size above the rate
    threw).
- The package has an `exports` map: only `@kldzj/stream-throttle` and `@kldzj/stream-throttle/package.json` can be
  imported, so deep imports into `dist/`, such as `@kldzj/stream-throttle/dist/group`, no longer resolve. Import
  `Throttle` and `ThrottleGroup` from the package root.
- Requires Node.js 16 or later, declared in `engines` (v1.1 declared no `engines`). `limiter` 3 uses the global
  `performance`, which Node.js 14 lacks, so the package threw a `ReferenceError` there.
- The `limiter` dependency is version 3 (v1.1: 2).

### Added

- The `exports` map has a `types` condition, and `package.json` a top-level `types` field, so TypeScript resolves the
  declarations through the map.
- `files` includes `src`, so that the source maps resolve to the TypeScript sources.
- The package ships its `LICENSE`.
