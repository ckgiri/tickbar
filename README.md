# tickbar

Progress bars for command line tools.

[![npm version](https://img.shields.io/npm/v/tickbar?color=cb3837&logo=npm)](https://www.npmjs.com/package/tickbar)
[![CI](https://github.com/ckgiri/tickbar/actions/workflows/ci.yml/badge.svg)](https://github.com/ckgiri/tickbar/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

```text
photos.zip  ██████████████████████████████ 100%  48.0 MB/48.0 MB  21.3 MB/s  in 2s
video.mp4   █████████████████░░░░░░░░░░░░░  58%  52.1 MB/90.0 MB  24.0 MB/s  2s left
notes.txt   ████████████████████████░░░░░░  82%  7.4 MB/9.0 MB  6.8 MB/s  0s left
```

- Wrap a loop or a download in `track()`, and the bar moves by itself.
- Several bars at once need no extra setup.
- CI logs get up to 10 plain lines, with no control codes.
- It has TypeScript types and zero dependencies, and needs Node.js 20 or newer.

```sh
npm install tickbar
```

## Loops

```js
import { track } from 'tickbar';

for (const file of track(files, { label: 'Compressing' })) {
  await compress(file);
}
```

The bar moves when the work on an item is finished. It also ends after `break` or an error.

## Downloads

```js
const response = await fetch(url);
const total = Number(response.headers.get('content-length')) || undefined;

for await (const chunk of track(response.body, { total, unit: 'bytes', label: 'Downloading' })) {
  file.write(chunk);
}
```

Without a total, the line shows the amount and the speed. When the server compresses the response, `content-length` is the compressed size and the bar ends too early, so leave the total out.

## By hand

```js
import { createBar } from 'tickbar';

const bar = createBar({ total: 200, label: 'Tests' });
bar.tick(); // one step
bar.tick(5); // five steps
bar.update(120); // go to a value
bar.label = 'Slow tests';
bar.log('login.test.js failed'); // prints above the bar
bar.stop(); // ends early
```

A bar ends by itself at its total. Use `bar.log()` in place of `console.log()` while a bar is running, because other output would mix with it.

Create more bars to show them below each other. A finished bar moves above the running ones.

## Options

| Option       | Default                 | Meaning                                                                    |
| ------------ | ----------------------- | -------------------------------------------------------------------------- |
| `total`      | number of items         | Steps until the end. `track` takes it from arrays, sets and maps           |
| `label`      |                         | Text at the start of the line                                              |
| `unit`       | `'count'`               | `'bytes'` shows sizes such as `1.5 MB`                                     |
| `width`      | `40`                    | Largest width of the bar. It shrinks in a narrow terminal                  |
| `chars`      | `['█', '░']`            | Characters for the done and the open part                                  |
| `format`     |                         | Function that makes the whole line                                         |
| `clear`      | `false`                 | Removes the line at the end                                                |
| `stream`     | `process.stderr`        | Where to draw                                                              |
| `noTerminal` | `'log'`                 | Outside a terminal, `'log'` prints a line at every 10%, `'silent'` nothing |
| `steps`      | 1, or the size in bytes | Only for `track`: function that gives the steps of an item                 |

Your own line:

```js
createBar({
  total: 50,
  format: ({ bar, value, total }) => `[${bar(20)}] ${value} of ${total}`,
});
```

`format` gets `label`, `value`, `total`, `ratio`, `elapsed`, `eta`, `rate`, `done` and `bar(width)`. Times are in milliseconds, and `rate` is in steps per second. `eta` uses the speed of the last 10 seconds.

## Moving from progress

Change the import. The options, tokens and output stay the same:

```diff
- import ProgressBar from 'progress';
+ import ProgressBar from 'tickbar/progress';

  const bar = new ProgressBar('downloading [:bar] :percent :etas', { total: 100, width: 20 });
```

The tests compare everything both packages write. One thing differs on purpose: a `$` in your own token values is printed as it is.

tickbar is an ES module. In CommonJS, use `require('tickbar/progress').default` with Node.js 20.19, 22.12 or newer.

## License

[MIT](LICENSE)
