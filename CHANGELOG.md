# Changelog

All notable changes to this package are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the package uses
[Semantic Versioning](https://semver.org/).

Older versions, 1.0.0 to 1.1.1, have no changelog: see the
[git tags](https://github.com/kldzj/stream-throttle/tags) for what they contain.

## 1.2.0 — 2026-12-07

Fixes data loss at low rates and a leak of bandwidth from shared groups, and makes invalid options and setter values
throw instead of being accepted. Every setter now validates its value, so read "Changed" before you update.

### Fixed

- Below 10 bytes per second nothing was emitted: the default chunk size, `rate / 10`, was rounded down to 0, so a
  `Throttle` at `rate: 5` passed no data at all. The default is now at least 1 byte.
- A destroyed `Throttle` kept taking bandwidth from its `ThrottleGroup` until its pending chunks were gone, which slowed
  the group's other streams. It now stops as soon as it is destroyed.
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
