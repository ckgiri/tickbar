const ESCAPES = /\x1b\[[0-9;]*[A-Za-z]/g;
const segmenter = new Intl.Segmenter();
/** Characters that take two columns: emoji, Chinese, Japanese, Korean and full-width forms. */
const WIDE =
  /\p{Emoji_Presentation}|\ufe0f|[\u1100-\u115f\u2e80-\u303e\u3041-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]|[\u{20000}-\u{3fffd}]/u;

function columnsOf(character: string): number {
  if (/^[\p{Control}\p{Mark}\u200b]+$/u.test(character)) return 0;
  return WIDE.test(character) ? 2 : 1;
}

/** Counts the terminal columns that a text takes. Colors take none. */
export function textWidth(text: string): number {
  const plain = text.replace(ESCAPES, '');
  if (/^[\x20-\x7e]*$/.test(plain)) return plain.length;
  let width = 0;
  for (const { segment } of segmenter.segment(plain)) width += columnsOf(segment);
  return width;
}

/** Cuts a text to a number of columns. A cut text loses its colors, so that none is left switched on. */
export function cut(text: string, columns: number): string {
  if (textWidth(text) <= columns) return text;
  let out = '';
  let left = columns - 1;
  for (const { segment } of segmenter.segment(text.replace(ESCAPES, ''))) {
    left -= columnsOf(segment);
    if (left < 0) break;
    out += segment;
  }
  return columns > 0 ? `${out}…` : '';
}

export function formatBytes(bytes: number): string {
  const units = ['B', 'kB', 'MB', 'GB', 'TB', 'PB'];
  let unit = 0;
  // 999.95 would be shown as 1000.0.
  while (Math.abs(bytes) >= (unit === 0 ? 1000 : 999.95) && unit < units.length - 1) {
    bytes /= 1000;
    unit++;
  }
  return `${unit === 0 ? Math.round(bytes) : bytes.toFixed(1)} ${units[unit]}`;
}

export function formatCount(count: number): string {
  if (Number.isInteger(count)) return String(count);
  return count >= 100 ? String(Math.round(count)) : String(Number(count.toFixed(1)));
}

export function formatDuration(milliseconds: number): string {
  const seconds = Math.round(milliseconds / 1000);
  const pad = (value: number) => String(value).padStart(2, '0');
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m${pad(seconds % 60)}s`;
  return `${Math.floor(seconds / 3600)}h${pad(Math.floor(seconds / 60) % 60)}m`;
}
