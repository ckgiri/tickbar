import type { Writable } from 'node:stream';

/** Where bars are drawn: `process.stderr`, `process.stdout` or any stream. */
export type Output = Writable & { isTTY?: boolean; columns?: number; rows?: number };

/** Something that takes one line of the screen. */
export interface Row {
  line(columns: number): string;
}

/**
 * The bottom lines of a terminal, shared by all running bars of a stream.
 * The cursor always rests at the end of the last line.
 */
export class Screen {
  static readonly #screens = new WeakMap<Output, Screen>();

  /** Bars on the same stream need the same screen, or they would draw over each other. */
  static for(output: Output): Screen {
    let screen = Screen.#screens.get(output);
    if (!screen) Screen.#screens.set(output, (screen = new Screen(output)));
    return screen;
  }

  readonly #output: Output;
  #rows: Row[] = [];
  #drawnLines = 0;
  #lastDraw = '';

  constructor(output: Output) {
    this.#output = output;
  }

  get columns(): number {
    // Some terminals wrap a line as soon as its last column is used.
    return Math.max(1, (this.#output.columns || 80) - 1);
  }

  add(row: Row): void {
    if (this.#rows.length === 0) process.on('exit', this.#leave);
    this.#rows.push(row);
    this.draw();
  }

  /** Takes a row off the running lines. Its last state stays above them, unless `keep` is false. */
  remove(row: Row, keep: boolean): void {
    this.#rows = this.#rows.filter((other) => other !== row);
    if (this.#rows.length === 0) process.off('exit', this.#leave);
    this.draw(keep ? [row.line(this.columns)] : []);
  }

  /** Draws the running lines again. `above` is printed over them and stays. */
  draw(above: string[] = []): void {
    const columns = this.columns;
    const limit = Math.max(1, (this.#output.rows || 24) - 1);
    // Lines that scroll out of sight cannot be drawn again, so show only as many as fit.
    const hidden = this.#rows.length > limit ? this.#rows.length - limit + 1 : 0;
    const lines = this.#rows.slice(0, this.#rows.length - hidden).map((row) => row.line(columns));
    if (hidden > 0) lines.push(`… and ${hidden} more`.slice(0, columns));
    const text = lines.join('\n');
    if (above.length === 0 && text === this.#lastDraw && lines.length === this.#drawnLines) return;
    const up = this.#drawnLines > 1 ? `\x1b[${this.#drawnLines - 1}A` : '';
    // Everything goes out in one write, which avoids flicker.
    const clear = this.#drawnLines > 0 ? `\r${up}\x1b[J` : '';
    this.#output.write(clear + above.map((line) => `${line}\n`).join('') + text);
    this.#drawnLines = lines.length;
    this.#lastDraw = text;
  }

  /** Shows the latest values when the program stops early, and lets the shell prompt start on a new line. */
  readonly #leave = () => {
    this.draw();
    this.#output.write('\n');
  };
}
