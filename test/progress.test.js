import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import Original from 'progress';
import ProgressBar from 'tickbar/progress';
import { Log, Terminal } from './terminal.js';

/** Runs the same steps with both packages and compares everything they write. */
function compare(name, format, options, run) {
  test(`same output as progress: ${name}`, () => {
    const results = [Original, ProgressBar].map((Class) => {
      mock.timers.reset();
      mock.timers.enable({ apis: ['Date'], now: 5000 });
      const stream = options.stream?.() ?? new Terminal(60);
      let called = 0;
      const bar = new Class(format, { ...options, stream, callback: () => called++ });
      run(bar, (ms) => mock.timers.tick(ms));
      return { raw: stream.raw ?? stream.text, calls: stream.calls, called, curr: bar.curr, complete: !!bar.complete };
    });
    assert.deepEqual(results[1], results[0]);
    assert.ok(results[0].raw.length > 0);
  });
}

const all = ':bar|:current/:total :percent :elapsed :eta :rate :file';
compare('every token', all, { total: 10 }, (bar, wait) => {
  for (let i = 0; i < 10; i++) {
    wait(130);
    bar.tick({ file: `f${i}.txt` });
  }
});
compare(
  'width, characters and head',
  '[:bar]',
  { total: 7, width: 20, complete: '#', incomplete: '.', head: '>' },
  (bar, wait) => {
    for (const step of [1, 0, 2, 3, 5]) {
      wait(20);
      bar.tick(step);
    }
  },
);
compare('narrow terminal', 'downloading :bar :percent done', { total: 500 }, (bar, wait) => {
  for (let i = 0; i < 5; i++) {
    wait(20);
    bar.tick(100);
  }
});
compare('throttle', all, { total: 100, renderThrottle: 50 }, (bar, wait) => {
  for (let i = 0; i < 100; i++) {
    wait(7);
    bar.tick();
  }
});
compare('update, interrupt and clear', ':bar :percent', { total: 40, clear: true, curr: 4 }, (bar, wait) => {
  bar.render();
  for (const ratio of [0.2, 0.55, 0.3, 1]) {
    wait(30);
    bar.update(ratio);
    if (ratio === 0.55) bar.interrupt('half way');
  }
});
compare('stop before the end', ':bar', { total: 10 }, (bar) => {
  bar.tick(3);
  bar.terminate();
});
compare('not a terminal', ':bar', { total: 3, stream: () => new Log() }, (bar) => {
  bar.tick();
  bar.tick(2);
});

test('arguments', () => {
  assert.equal(new ProgressBar(':bar', 12).total, 12);
  assert.throws(() => new ProgressBar(undefined, 5), /format required/);
  assert.throws(() => new ProgressBar(':bar', {}), /total required/);
  const stream = new Terminal();
  new ProgressBar(':price', { total: 2, stream }).tick({ price: '$& $1' });
  assert.equal(stream.raw, '$& $1');
});
