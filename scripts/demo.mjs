// Shows three downloads at once, a message, and a loop.
import { setTimeout as sleep } from 'node:timers/promises';
import { createBar, track } from 'tickbar';

const download = async (label, total, speed) => {
  const bar = createBar({ label, total, unit: 'bytes', width: 30 });
  while (!bar.done) {
    await sleep(50);
    bar.tick(speed * (0.5 + Math.random()));
  }
  return bar;
};
const files = [
  download('photos.zip', 48e6, 1.2e6),
  download('video.mp4 ', 90e6, 1.5e6),
  download('notes.txt ', 9e6, 4e5),
];
const first = await Promise.race(files);
first.log(`${first.label.trim()} is the first to finish.`);
await Promise.all(files);

for (const item of track(
  Array.from({ length: 40 }, (_, i) => i),
  { label: 'Unpacking ', width: 30 },
))
  await sleep(20 + item);
