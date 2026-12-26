import { Screen, type Output, type Row } from './screen.js';
import { cut, formatBytes, formatCount, formatDuration, textWidth } from './text.js';

/** What a custom `format` function gets. */
export interface BarState {
  label: string;
  value: number;
  /** Undefined when the end is not known. */
  total: number | undefined;
  /** From 0 to 1. Undefined without a total. */
  ratio: number | undefined;
  /** Milliseconds since the start. */
  elapsed: number;
  /** Milliseconds to go, estimated from the speed of the last seconds. Undefined when that is not possible. */
  eta: number | undefined;
  /** Steps per second. */
  rate: number;
  done: boolean;
  /** Draws a bar of a given width. */
  bar: (width: number) => string;
}

export interface BarOptions {
  /** The number of steps. Without it, the line shows a count and no bar. */
  total?: number;
  label?: string;
  /** Show steps as they are, or as bytes ("1.5 MB"). Default: `'count'`. */
  unit?: 'count' | 'bytes';
  /** Largest width of the bar itself. It shrinks when the terminal is narrow. Default: 40. */
  width?: number;
  /** Characters for the done and the open part. Default: `['█', '░']`. */
  chars?: [done: string, open: string];
  /** Makes the whole line. The result is cut to the width of the terminal. */
  format?: (state: BarState) => string;
  /** Remove the line at the end. Default: false. */
  clear?: boolean;
  /** Default: `process.stderr`, which keeps results in `process.stdout` clean. */
  stream?: Output;
  /**
   * What to do when the stream is not a terminal, such as a CI log or a file.
   * `'log'` prints a line at every 10%, and `'silent'` prints nothing. Default: `'log'`.
   */
  noTerminal?: 'log' | 'silent';
}

const DRAW_INTERVAL = 80;
/** The speed is measured over this time. */
const RATE_WINDOW = 10_000;
/** Without a total, a log gets a line this often. */
const LOG_INTERVAL = 10_000;

function checkNumber(value: number, name: string): number {
  if (typeof value !== 'number' || Number.isNaN(value)) throw new TypeError(`tickbar: ${name} must be a number.`);
  return value;
}

export class Bar implements Row {
  readonly #options: BarOptions;
  readonly #screen: Screen | undefined;
  readonly #output: Output;
  readonly #start = Date.now();
  /** Earlier values with their times, oldest first. */
  #samples: { time: number; value: number }[] = [{ time: this.#start, value: 0 }];
  #value = 0;
  #total: number | undefined;
  #label: string;
  #end: number | undefined;
  #lastDraw = -Infinity;
  #timer: NodeJS.Timeout | undefined;
  #loggedTenths = 0;
  #lastLog = this.#start;

  constructor(options: BarOptions = {}) {
    this.#options = options;
    this.#label = options.label ?? '';
    this.#total = options.total === undefined ? undefined : checkNumber(options.total, 'total');
    this.#output = options.stream ?? process.stderr;
    if (this.#output.isTTY) {
      this.#screen = Screen.for(this.#output);
      this.#lastDraw = this.#start;
      this.#screen.add(this);
    }
  }

  get value(): number {
    return this.#value;
  }

  get total(): number | undefined {
    return this.#total;
  }

  set total(total: number | undefined) {
    this.#total = total === undefined ? undefined : checkNumber(total, 'total');
    this.#changed();
  }

  get label(): string {
    return this.#label;
  }

  set label(label: string) {
    this.#label = label;
    this.#changed();
  }

  /** True after the last step or after `stop()`. */
  get done(): boolean {
    return this.#end !== undefined;
  }

  /** Moves the bar forward. It finishes by itself when it reaches the total. */
  tick(steps = 1): void {
    this.update(this.#value + checkNumber(steps, 'steps'));
  }

  /** Moves the bar to a value. */
  update(value: number): void {
    if (this.done) return;
    this.#value = Math.max(0, checkNumber(value, 'value'));
    if (this.#total !== undefined && this.#value >= this.#total) this.stop();
    else this.#changed();
  }

  /** Ends the bar where it is. Later changes have no effect. */
  stop(): void {
    if (this.done) return;
    this.#end = Date.now();
    clearTimeout(this.#timer);
    if (this.#screen) this.#screen.remove(this, !this.#options.clear);
    else if (this.#options.noTerminal !== 'silent') this.#output.write(`${this.line(Infinity)}\n`);
  }

  /** Prints a message above the running bars. `console.log` would mix with them. */
  log(message: string): void {
    if (this.#screen) this.#screen.draw([message]);
    else this.#output.write(`${message}\n`);
  }

  #changed(): void {
    if (this.done) return;
    const now = Date.now();
    if (!this.#screen) {
      this.#writeLog(now);
      return;
    }
    if (this.#timer) return;
    const wait = this.#lastDraw + DRAW_INTERVAL - now;
    if (wait <= 0) {
      this.#draw();
      return;
    }
    // Draws the latest value even when no other step follows soon.
    this.#timer = setTimeout(() => this.#draw(), wait);
    this.#timer.unref();
  }

  #draw(): void {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    this.#lastDraw = Date.now();
    this.#screen?.draw();
  }

  #writeLog(now: number): void {
    if (this.#options.noTerminal === 'silent') return;
    if (this.#total === undefined) {
      if (now - this.#lastLog < LOG_INTERVAL) return;
    } else {
      const tenths = Math.floor((this.#value / this.#total) * 10);
      if (tenths <= this.#loggedTenths) return;
      this.#loggedTenths = tenths;
    }
    this.#lastLog = now;
    this.#output.write(`${this.line(Infinity)}\n`);
  }

  #measure(now: number): number {
    const samples = this.#samples;
    const last = samples[samples.length - 1]!;
    // Going back starts a new measurement.
    if (this.#value < last.value) this.#samples = [{ time: now, value: this.#value }];
    else if (now - last.time >= 100) samples.push({ time: now, value: this.#value });
    while (samples.length > 2 && now - samples[1]!.time >= RATE_WINDOW) samples.shift();
    // A finished bar shows its average speed.
    const from = this.done ? { time: this.#start, value: 0 } : this.#samples[0]!;
    return now > from.time ? ((this.#value - from.value) * 1000) / (now - from.time) : 0;
  }

  #state(): BarState {
    const now = this.#end ?? Date.now();
    const [value, total] = [this.#value, this.#total];
    const rate = this.#measure(now);
    const ratio = total === undefined ? undefined : total > 0 ? Math.min(1, value / total) : 1;
    let eta: number | undefined;
    if (total !== undefined && ratio === 1) eta = 0;
    else if (total !== undefined && rate > 0) eta = ((total - value) * 1000) / rate;
    const [full, open] = this.#options.chars ?? ['█', '░'];
    const bar = (width: number) => {
      const filled = Math.floor(Math.max(0, width) * (ratio ?? 0));
      return full.repeat(filled) + open.repeat(Math.max(0, Math.floor(width) - filled));
    };
    return { label: this.#label, value, total, ratio, elapsed: now - this.#start, eta, rate, done: this.done, bar };
  }

  /** Gives the text of the line, without a line break. */
  line(columns: number): string {
    const state = this.#state();
    const custom = this.#options.format;
    // A line break would confuse the count of lines on the screen.
    const text = custom ? custom(state).replace(/[\r\n]+/g, ' ') : this.#defaultLine(state, columns);
    return columns === Infinity ? text : cut(text, columns);
  }

  #defaultLine(state: BarState, columns: number): string {
    const { label, value, total, ratio, elapsed, eta, rate, done } = state;
    const format = this.#options.unit === 'bytes' ? formatBytes : formatCount;
    const count = total === undefined ? format(value) : `${format(value)}/${format(total)}`;
    const speed = rate > 0 ? `${format(rate >= 10 ? Math.round(rate) : rate)}/s` : '';
    const time = done ? `in ${formatDuration(elapsed)}` : eta === undefined ? '' : `${formatDuration(eta)} left`;
    const percent = ratio === undefined ? '' : `${Math.floor(ratio * 100)}%`.padStart(4);
    const cleanLabel = label.replace(/[\r\n]+/g, ' ');
    const after = [percent, count, speed, time].filter(Boolean).join('  ');
    // A log has no use for a drawn bar.
    if (ratio === undefined || columns === Infinity) return [cleanLabel, after.trim()].filter(Boolean).join('  ');
    const unit = textWidth(this.#options.chars?.[0] ?? '█') || 1;
    const space = columns - textWidth(cleanLabel) - (cleanLabel ? 2 : 0) - textWidth(after) - 1;
    const width = Math.min(this.#options.width ?? 40, Math.floor(space / unit));
    // With less than 5 columns a bar says nothing.
    return [cleanLabel, width >= 5 ? `${state.bar(width)} ${after}` : after.trim()].filter(Boolean).join('  ');
  }
}

/** Starts a progress bar. Several running bars are drawn below each other. */
export function createBar(options?: BarOptions): Bar {
  return new Bar(options);
}
