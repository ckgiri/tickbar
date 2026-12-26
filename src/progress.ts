import type { Writable } from 'node:stream';

type Stream = Writable & {
  isTTY?: boolean;
  columns?: number;
  cursorTo?: (x: number) => unknown;
  clearLine?: (direction: -1 | 0 | 1) => unknown;
};

export interface ProgressBarOptions {
  total: number;
  curr?: number;
  width?: number;
  stream?: Stream;
  head?: string;
  complete?: string;
  incomplete?: string;
  renderThrottle?: number;
  clear?: boolean;
  callback?: (bar: ProgressBar) => void;
}

export type Tokens = Record<string, unknown>;

const seconds = (milliseconds: number) => (Number.isFinite(milliseconds) ? (milliseconds / 1000).toFixed(1) : '0.0');

/** Works like the `progress` package, version 2: same options, same tokens and same output. */
export default class ProgressBar {
  readonly stream: Stream;
  fmt: string;
  curr: number;
  total: number;
  width: number;
  clear: boolean | undefined;
  chars: { complete: string; incomplete: string; head: string };
  renderThrottle: number;
  callback: (bar: ProgressBar) => void;
  tokens: Tokens = {};
  complete = false;
  start: Date | undefined;
  lastRender = -Infinity;
  lastDraw = '';

  constructor(format: string, options: ProgressBarOptions | number) {
    const settings: ProgressBarOptions = typeof options === 'number' ? { total: options } : options;
    if (typeof format !== 'string') throw new Error('format required');
    if (typeof settings?.total !== 'number') throw new Error('total required');
    this.fmt = format;
    this.total = settings.total;
    this.stream = settings.stream ?? process.stderr;
    this.curr = settings.curr || 0;
    this.width = settings.width || this.total;
    this.clear = settings.clear;
    const complete = settings.complete || '=';
    this.chars = { complete, incomplete: settings.incomplete || '-', head: settings.head || complete };
    this.renderThrottle = settings.renderThrottle ?? 16;
    this.callback = settings.callback ?? (() => undefined);
  }

  tick(tokens?: Tokens): void;
  tick(steps?: number, tokens?: Tokens): void;
  tick(steps: number | Tokens = 1, tokens?: Tokens): void {
    if (typeof steps === 'object') [steps, tokens] = [1, steps];
    if (tokens) this.tokens = tokens;
    if (this.curr === 0) this.start = new Date();
    this.curr += steps;
    this.render();
    if (this.curr < this.total) return;
    this.render(undefined, true);
    this.complete = true;
    this.terminate();
    this.callback(this);
  }

  /** Moves to a share of the total, from 0 to 1. */
  update(ratio: number, tokens?: Tokens): void {
    this.tick(Math.floor(ratio * this.total) - this.curr, tokens);
  }

  render(tokens?: Tokens, force = false): void {
    if (tokens) this.tokens = tokens;
    if (!this.stream.isTTY) return;
    const now = Date.now();
    if (!force && now - this.lastRender < this.renderThrottle) return;
    this.lastRender = now;

    const ratio = Math.min(1, Math.max(0, this.curr / this.total));
    const percent = Math.floor(ratio * 100);
    const elapsed = this.start ? now - this.start.getTime() : NaN;
    const eta = percent === 100 ? 0 : elapsed * (this.total / this.curr - 1);
    const values: Record<string, string> = {
      current: String(this.curr),
      total: String(this.total),
      elapsed: seconds(elapsed),
      eta: seconds(eta),
      percent: `${percent}%`,
      rate: String(Math.round(this.curr / (elapsed / 1000))),
    };
    // Each token is replaced once, and a function keeps "$" in values as it is.
    const fill = (text: string, name: string, value: unknown) => text.replace(`:${name}`, () => String(value));
    let text = this.fmt;
    for (const [name, value] of Object.entries(values)) text = fill(text, name, value);

    let space = Math.max(0, (this.stream.columns ?? 80) - text.replace(':bar', '').length);
    if (space > 0 && process.platform === 'win32') space--;
    const width = Math.min(this.width, space);
    const filled = Math.round(width * ratio);
    const { complete, incomplete, head } = this.chars;
    const done = filled > 0 ? complete.repeat(filled).slice(0, -1) + head : '';
    text = fill(text, 'bar', done + incomplete.repeat(Math.max(0, Math.ceil(width - filled))));
    for (const [name, value] of Object.entries(this.tokens)) text = fill(text, name, value);

    if (text === this.lastDraw) return;
    this.stream.cursorTo?.(0);
    this.stream.write(text);
    this.stream.clearLine?.(1);
    this.lastDraw = text;
  }

  /** Prints a message above the bar. */
  interrupt(message: string): void {
    this.stream.clearLine?.(0);
    this.stream.cursorTo?.(0);
    this.stream.write(message);
    this.stream.write('\n');
    this.stream.write(this.lastDraw);
  }

  terminate(): void {
    if (!this.clear) {
      this.stream.write('\n');
      return;
    }
    this.stream.clearLine?.(0);
    this.stream.cursorTo?.(0);
  }
}
