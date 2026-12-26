import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { beforeEach, mock, test } from 'node:test';
import { createBar, track } from 'tickbar';
import { Log, Terminal } from './terminal.js';

beforeEach(() => {
  mock.timers.reset();
  mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1_000_000 });
});
const wait = (ms) => mock.timers.tick(ms);

test('draws a bar and finishes at the total', () => {
  const stream = new Terminal();
  const bar = createBar({ total: 4, label: 'Copying', width: 8, stream });
  assert.deepEqual(stream.lines, ['Copying  ░░░░░░░░   0%  0/4']);
  wait(1000);
  bar.tick();
  assert.deepEqual(stream.lines, ['Copying  ██░░░░░░  25%  1/4  1/s  3s left']);
  wait(1000);
  bar.update(3);
  assert.deepEqual(stream.lines, ['Copying  ██████░░  75%  3/4  1.5/s  1s left']);
  wait(1000);
  bar.tick();
  assert.equal(bar.done, true);
  assert.deepEqual(stream.lines, ['Copying  ████████ 100%  4/4  1.3/s  in 3s', '']);
  bar.tick();
  assert.equal(bar.value, 4);
});

test('draws at most every 80 ms, and always the latest value', () => {
  const stream = new Terminal();
  const bar = createBar({ total: 1000, stream });
  for (let i = 0; i < 500; i++) bar.tick();
  assert.equal(stream.writes, 1);
  wait(80);
  assert.equal(stream.writes, 2);
  assert.match(stream.lines[0], / 50% {2}500\/1000/);
  bar.stop();
});

test('several bars share the screen, and finished ones move up', () => {
  const stream = new Terminal();
  const options = { width: 5, stream, format: ({ label, value, bar, done }) => `${label} ${bar(5)} ${done || value}` };
  const [a, b, c] = ['a', 'b', 'c'].map((label) => createBar({ ...options, label, total: 5 }));
  assert.deepEqual(stream.lines, ['a ░░░░░ 0', 'b ░░░░░ 0', 'c ░░░░░ 0']);
  wait(100);
  b.update(5);
  assert.deepEqual(stream.lines, ['b █████ true', 'a ░░░░░ 0', 'c ░░░░░ 0']);
  a.log('a message\nwith two lines');
  assert.deepEqual(stream.lines, ['b █████ true', 'a message', 'with two lines', 'a ░░░░░ 0', 'c ░░░░░ 0']);
  c.update(2);
  a.stop();
  c.stop();
  assert.deepEqual(stream.lines.slice(-3), ['a ░░░░░ true', 'c ██░░░ true', '']);
});

test('more bars than lines on the screen', () => {
  const stream = new Terminal(80, 4);
  const bars = Array.from({ length: 6 }, (_, i) => createBar({ total: 1, stream, format: () => `bar ${i}` }));
  assert.deepEqual(stream.lines, ['bar 0', 'bar 1', '… and 4 more']);
  bars.forEach((bar) => bar.tick());
  assert.deepEqual(stream.lines, ['bar 0', 'bar 1', 'bar 2', 'bar 3', 'bar 4', 'bar 5', '']);
});

test('clear removes the line', () => {
  const stream = new Terminal();
  const bar = createBar({ total: 2, clear: true, stream });
  bar.log('kept');
  bar.update(2);
  assert.deepEqual(stream.lines, ['kept', '']);
});

test('never writes a line wider than the terminal', () => {
  for (const label of [
    'A rather long label for this bar',
    '下载文件下载文件下载文件',
    '🚀 rocket 👨‍👩‍👧 family',
    'line\nbreak',
  ]) {
    for (let columns = 1; columns < 90; columns++) {
      const stream = new Terminal(columns);
      const bar = createBar({ total: 100, label, stream });
      wait(100);
      bar.update(40);
      bar.stop();
      assert.equal(stream.screen.length, 2, `${label} in ${columns} columns`);
      // The test terminal counts code points. Wide ones are checked by the next test.
      if (/^[ -~\n]*$/.test(label)) assert.ok([...stream.screen[0]].length < Math.max(columns, 2));
    }
  }
});

test('wide characters leave less room for the bar', () => {
  const line = (label) => {
    const stream = new Terminal(40);
    const bar = createBar({ total: 1, label, stream });
    const result = stream.lines[0];
    bar.stop();
    return result.match(/░*/g).join('').length;
  };
  assert.equal(line('下载'), line('abcd'));
  assert.equal(line('🚀🚀'), line('abcd'));
  assert.equal(line('e\u0301'), line('e'));
});

test('without a total it counts', () => {
  const stream = new Terminal();
  const bar = createBar({ label: 'Reading', stream });
  wait(2000);
  bar.tick(30);
  assert.deepEqual(stream.lines, ['Reading  30  15/s']);
  bar.total = 60;
  wait(100);
  assert.match(stream.lines[0], /^Reading {2}█+░+ {2}50% {2}30\/60/);
  bar.label = 'Still reading';
  wait(100);
  assert.match(stream.lines[0], /^Still reading/);
  bar.stop();
});

test('bytes and long times', () => {
  const stream = new Terminal(120);
  const bar = createBar({ total: 7.2e9, unit: 'bytes', width: 5, stream });
  wait(1000);
  bar.tick(999_960);
  assert.equal(stream.lines[0], '░░░░░   0%  1.0 MB/7.2 GB  1.0 MB/s  1h59m left');
  bar.stop();
});

test('the time left follows the current speed', () => {
  const stream = new Terminal();
  let state;
  const bar = createBar({ total: 1000, stream, format: (value) => ((state = value), '') });
  for (let i = 0; i < 60; i++) {
    wait(1000);
    bar.tick(1);
  }
  assert.ok(Math.abs(state.rate - 1) < 0.01);
  for (let i = 0; i < 12; i++) {
    wait(1000);
    bar.tick(10);
  }
  assert.ok(Math.abs(state.rate - 10) < 0.01, String(state.rate));
  assert.ok(Math.abs(state.eta - (1000 - 180) * 100) < 100);
  bar.stop();
});

test('a log gets one line for every 10%', () => {
  const stream = new Log();
  const bar = createBar({ total: 1000, label: 'Tests', stream });
  for (let i = 0; i < 1000; i++) {
    wait(10);
    bar.tick();
  }
  assert.equal(stream.lines.length, 10);
  assert.equal(stream.lines[0], 'Tests  10%  100/1000  100/s  9s left');
  assert.equal(stream.lines[9], 'Tests  100%  1000/1000  100/s  in 10s');
  assert.ok(!stream.text.includes('\x1b') && !stream.text.includes('\r'));

  const silent = new Log();
  assert.equal([...track([1, 2, 3], { stream: silent, noTerminal: 'silent' })].length, 3);
  assert.equal(silent.text, '');
});

test('track loops over arrays, sets and generators', () => {
  const stream = new Terminal();
  const seen = [];
  for (const item of track(['x', 'y'], { label: 'Items', width: 5, stream })) {
    seen.push(item);
    wait(100);
  }
  assert.deepEqual(seen, ['x', 'y']);
  assert.match(stream.lines[0], /^Items {2}█████ 100% {2}2\/2/);
  const log = new Log();
  assert.equal([...track(new Set([1, 2, 3]), { stream: log })].length, 3);
  assert.match(log.lines.at(-1), /3\/3/);
  const endless = (function* () {
    for (let i = 0; ; i++) yield i;
  })();
  for (const i of track(endless, { stream: log })) if (i === 4) break;
  assert.match(log.lines.at(-1), /^4 {2}in 0s$/);
});

test('track ends the bar after an error, and leaves an empty list alone', () => {
  const stream = new Terminal();
  assert.throws(() => {
    for (const item of track([1, 2, 3], { stream })) if (item === 2) throw new Error('stop');
  }, /stop/);
  assert.equal(stream.lines.length, 2);
  assert.deepEqual([...track([], { stream })], []);
  assert.match(stream.lines[1], /100% {2}0\/0/);
});

test('track counts the bytes of a stream', async () => {
  const stream = new Log();
  const body = new Blob(['x'.repeat(1500)]).stream();
  let size = 0;
  for await (const chunk of track(body, { total: 1500, unit: 'bytes', stream })) size += chunk.length;
  assert.equal(size, 1500);
  assert.match(stream.lines.at(-1), /^100% {2}1\.5 kB\/1\.5 kB/);
  assert.throws(() => [...track([1], { unit: 'bytes', stream })], /needs items that are bytes/);
});

test('wrong values', () => {
  const stream = new Log();
  assert.throws(() => createBar({ total: '5', stream }), /total must be a number/);
  const bar = createBar({ total: 5, stream });
  assert.throws(() => bar.tick(NaN), /steps must be a number/);
  bar.update(-3);
  assert.equal(bar.value, 0);
  bar.update(Infinity);
  assert.equal(bar.done, true);
});

test('a bar does not keep the program running, and shows its last value on exit', () => {
  const code = `
    import { createBar } from 'tickbar';
    process.stderr.isTTY = true;
    const bar = createBar({ total: 9, format: ({ value }) => 'at ' + value });
    bar.tick();`;
  const { status, stderr } = spawnSync(process.execPath, ['--input-type=module', '-e', code], {
    cwd: new URL('.', import.meta.url),
    encoding: 'utf8',
    timeout: 10_000,
  });
  assert.equal(status, 0);
  assert.equal(stderr, 'at 0\r\x1b[Jat 1\n');
});
