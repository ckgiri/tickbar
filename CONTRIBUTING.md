# Contributing to tickbar

`npm install`, then `npm run check` for lint, formatting, types, tests and package checks. `npm run demo` shows the bars in your terminal.

- `src/bar.ts` holds the state and the text of a line, and `src/screen.ts` draws all lines of a stream.
- `test/terminal.js` is a small terminal, so tests can compare what a person would see.
- `src/progress.ts` must keep writing the same as `progress` 2.0.3. The tests run both.

A release needs a new version in `package.json`, a section in `CHANGELOG.md`, and a tag such as `v1.0.1`. The release workflow publishes to npm.
