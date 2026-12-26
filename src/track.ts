import { Bar, type BarOptions } from './bar.js';

export interface TrackOptions<T> extends BarOptions {
  /** Steps that an item counts for. Default: 1, or the number of bytes with `unit: 'bytes'`. */
  steps?: (item: T) => number;
}

function sizeOf(items: object): number | undefined {
  if ('length' in items && typeof items.length === 'number') return items.length;
  if ('size' in items && typeof items.size === 'number') return items.size;
  return undefined;
}

function countBytes(item: unknown): number {
  if (typeof item === 'string') return Buffer.byteLength(item);
  if (ArrayBuffer.isView(item) || item instanceof ArrayBuffer) return item.byteLength;
  throw new TypeError("tickbar: unit 'bytes' needs items that are bytes or strings, or a steps function.");
}

/**
 * Loops over items and shows the progress. The bar moves when the work on an item is finished,
 * and ends with the loop, also after `break` or an error.
 */
export function track<T>(items: Iterable<T>, options?: TrackOptions<T>): Generator<T, void, undefined>;
export function track<T>(items: AsyncIterable<T>, options?: TrackOptions<T>): AsyncGenerator<T, void, undefined>;
export function track<T>(
  items: Iterable<T> | AsyncIterable<T>,
  options: TrackOptions<T> = {},
): Generator<T, void, undefined> | AsyncGenerator<T, void, undefined> {
  const steps = options.steps ?? (options.unit === 'bytes' ? countBytes : () => 1);
  const isAsync = Symbol.asyncIterator in items;
  // The number of items is the total only when every item counts for 1.
  const counted = options.steps || options.unit === 'bytes' || isAsync ? undefined : sizeOf(items);
  const start = () => new Bar({ ...options, total: options.total ?? counted });
  return isAsync ? trackAsync(items, start, steps) : trackSync(items as Iterable<T>, start, steps);
}

function* trackSync<T>(
  items: Iterable<T>,
  start: () => Bar,
  steps: (item: T) => number,
): Generator<T, void, undefined> {
  const bar = start();
  try {
    for (const item of items) {
      yield item;
      bar.tick(steps(item));
    }
  } finally {
    bar.stop();
  }
}

async function* trackAsync<T>(
  items: AsyncIterable<T>,
  start: () => Bar,
  steps: (item: T) => number,
): AsyncGenerator<T, void, undefined> {
  const bar = start();
  try {
    for await (const item of items) {
      yield item;
      bar.tick(steps(item));
    }
  } finally {
    bar.stop();
  }
}
