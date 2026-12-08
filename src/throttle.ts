import { Transform, TransformCallback } from 'node:stream';
import { ThrottleGroup, ThrottleOptions } from './group';

export class Throttle extends Transform {
  private _group: ThrottleGroup;

  public get group(): ThrottleGroup {
    return this._group;
  }

  constructor(opts: ThrottleOptions | ThrottleGroup) {
    super();

    if (opts instanceof ThrottleGroup) {
      this._group = opts;
    } else {
      this._group = new ThrottleGroup(opts);
    }
  }

  public _transform(chunk: any, _encoding: BufferEncoding, callback: TransformCallback): void {
    this._process(chunk, 0, callback);
  }

  private _process(chunk: any, position: number, callback: TransformCallback): void {
    if (this.destroyed) {
      callback();
      return;
    }

    const newPosition = position + this._sliceSize();
    const slice = chunk.slice(position, newPosition);
    if (!slice.length) {
      callback();
      return;
    }

    const bucket = this._group.bucket;
    bucket
      .removeTokens(slice.length)
      .then(
        () => {
          // The stream may have been destroyed while we waited for tokens. By now this slice's tokens are taken:
          // limiter cannot cancel a request that is waiting, so a destroyed throttle still costs its group this
          // one slice. Stopping here keeps it from pushing to a dead stream and from taking any more.
          if (this.destroyed) {
            callback();
            return;
          }

          this.push(slice);
          this._process(chunk, newPosition, callback);
        },
        (err) => {
          // limiter checks the bucket size again after a wait, and rejects a request that no longer fits. That
          // happens when the limits are lowered while this slice waits (setRate, then setBurst). No tokens were
          // taken and nothing was pushed, so cut a smaller slice from the same position. Only if there is a smaller
          // one, or this would retry forever.
          if (slice.length > bucket.bucketSize && this._sliceSize() < slice.length) {
            this._process(chunk, position, callback);
            return;
          }

          callback(err);
        }
      )
      .catch((err) => {
        callback(err);
      });
  }

  /**
   * The size of the next slice: the group's chunk size, but no more than the bucket holds, which is the most limiter
   * grants at once. At least 1 byte, so that a bucket below one byte errors instead of ending the chunk early.
   */
  private _sliceSize(): number {
    const { chunkSize, bucket } = this._group;
    // limiter treats a bucket size of 0 as unlimited.
    if (!(bucket.bucketSize > 0)) {
      return chunkSize;
    }

    return Math.max(1, Math.min(chunkSize, Math.floor(bucket.bucketSize)));
  }
}
