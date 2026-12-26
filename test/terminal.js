import { Writable } from 'node:stream';

/** A small terminal that understands the control codes tickbar uses. `lines` is what a person would see. */
export class Terminal extends Writable {
  isTTY = true;
  screen = [''];
  row = 0;
  column = 0;
  writes = 0;
  raw = '';

  constructor(columns = 80, rows = 24) {
    super({ decodeStrings: false });
    this.columns = columns;
    this.rows = rows;
  }

  _write(chunk, _encoding, callback) {
    this.writes++;
    this.raw += chunk;
    for (const [part, up] of String(chunk).matchAll(/\x1b\[(\d+)A|\x1b\[J|\r|\n|[^]/gu)) {
      if (up) this.row = Math.max(0, this.row - Number(up));
      else if (part === '\x1b[J') {
        this.screen.length = this.row + 1;
        this.screen[this.row] = [...this.screen[this.row]].slice(0, this.column).join('');
      } else if (part === '\r') this.column = 0;
      else if (part === '\n') {
        this.row++;
        this.column = 0;
        this.screen[this.row] ??= '';
      } else {
        const line = [...this.screen[this.row]];
        line[this.column++] = part;
        this.screen[this.row] = line.join('');
      }
    }
    callback();
  }

  /** Used only by the progress package. */
  calls = [];
  cursorTo(x) {
    this.calls.push(`cursorTo ${x}`);
  }
  clearLine(direction) {
    this.calls.push(`clearLine ${direction ?? 0}`);
  }

  get lines() {
    return this.screen.map((line) => line.trimEnd());
  }
}

/** A file or a CI log. */
export class Log extends Writable {
  text = '';
  _write(chunk, _encoding, callback) {
    this.text += chunk;
    callback();
  }
  get lines() {
    return this.text.split('\n').slice(0, -1);
  }
}
