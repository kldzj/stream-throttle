import { TokenBucket } from 'limiter';
import { Throttle } from './throttle';

export interface ThrottleOptions {
  rate: number;
  burst?: number;
  chunkSize?: number;
}

/** The fraction of the sustained rate used as the default chunk size. */
const CHUNK_SIZE_DIVISOR = 10;

export class ThrottleGroup {
  private _rate: number;
  private _burst: number;
  private _bucket: TokenBucket;
  private _chunkSize: number;

  public get rate(): number {
    return this._rate;
  }

  public get burst(): number {
    return this._burst;
  }

  public get bucket(): TokenBucket {
    return this._bucket;
  }

  public get chunkSize(): number {
    return this._chunkSize;
  }

  constructor(options: ThrottleOptions) {
    const rate = this.validateRate(options.rate);

    this._rate = rate;
    this._burst = options.burst === undefined ? rate : this.validateBurst(options.burst, rate);
    this._chunkSize =
      options.chunkSize === undefined
        ? this.calculateChunkSize(rate)
        : this.validateChunkSize(options.chunkSize, rate);
    this._bucket = new TokenBucket({
      tokensPerInterval: this.rate,
      bucketSize: this.burst,
      interval: 'second',
    });
  }

  /**
   * Update the sustained rate of the throttle.
   * Calling this method will recalculate the chunk size.
   * In case the the burst rate is less than the sustained rate,
   * the burst rate will be set to the updated sustained rate.
   * @param rate The rate of the throttle in bytes per second
   * @throws {Error} If the rate is not a finite value greater than 0
   */
  public setRate(rate: number): void {
    const value = this.validateRate(rate);
    if (this.bucket.bucketSize < value) {
      this.bucket.bucketSize = value;
      this._burst = value;
    }

    this.bucket.tokensPerInterval = value;
    this._rate = value;
    this._chunkSize = this.calculateChunkSize(value);
  }

  /**
   * Update the burst size (also known as bucket size) of the throttle.
   * @param burst The maximum number of bytes the throttle may emit in a burst
   * @throws {Error} If the burst value is less than the rate
   */
  public setBurst(burst: number): void {
    const value = this.validateBurst(burst, this.rate);
    this.bucket.bucketSize = value;
    this._burst = value;
  }

  /**
   * Update the processing chunk size of the throttle.
   * @param chunkSize The chunk size in bytes that received chunks will be split into
   * @throws {Error} If the chunk size is not between 1 and the rate
   */
  public setChunkSize(chunkSize: number): void {
    this._chunkSize = this.validateChunkSize(chunkSize, this.rate);
  }

  public createThrottle(): Throttle {
    return new Throttle(this);
  }

  private validateRate(rate: number): number {
    const value = Math.floor(rate);
    if (!Number.isFinite(value) || value <= 0) {
      throw new Error('Rate must be greater than 0');
    }

    return value;
  }

  private validateBurst(burst: number, rate: number): number {
    const value = Math.floor(burst);
    if (!Number.isFinite(value) || value < rate) {
      throw new Error('Burst must be greater than or equal to the rate');
    }

    return value;
  }

  private validateChunkSize(chunkSize: number, rate: number): number {
    const value = Math.floor(chunkSize);
    if (!Number.isFinite(value) || value <= 0) {
      throw new Error('Chunk size must be greater than 0');
    }

    if (value > rate) {
      throw new Error('Chunk size must be less than or equal to the rate');
    }

    return value;
  }

  /**
   * Derives the default chunk size from the rate, never returning a chunk
   * size of 0, which would cause the throttle to emit nothing at all.
   */
  private calculateChunkSize(rate: number): number {
    return Math.max(1, Math.floor(rate / CHUNK_SIZE_DIVISOR));
  }
}
