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

    const newPosition = position + this._group.chunkSize;
    const slice = chunk.slice(position, newPosition);
    if (!slice.length) {
      callback();
      return;
    }

    this.group.bucket
      .removeTokens(slice.length)
      .then(() => {
        // The stream may have been destroyed while we waited for tokens.
        // Continuing would push to a dead stream and, more importantly, keep
        // draining the group's bucket at the expense of its other streams.
        if (this.destroyed) {
          callback();
          return;
        }

        this.push(slice);
        this._process(chunk, newPosition, callback);
      })
      .catch((err) => {
        callback(err);
      });
  }
}
