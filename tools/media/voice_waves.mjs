// The drawing of each recorded place name: from which second to which one there is a voice, and how loud it is along
// the way, in 44 steps from 0 to 9. The silence at both ends of the file is left out.
// Usage: node tools/media/voice_waves.mjs            write src/meihuaJourney/waves.json
//        node tools/media/voice_waves.mjs --check    compare it with the recordings (run it after new ones are approved)
// The MP3 files are read by Chrome, the same decoder that plays them, and nothing leaves this computer.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const OUT = 'src/meihuaJourney/waves.json';
const BARS = 44;
const VOICE = 'zh-CN-XiaoxiaoNeural';

const { voices, folders, clips } = read('public/content/audio-index.json');
const files = new Map();
for (const [id, folder, voice, refs] of clips) if (voices[voice] === VOICE) for (const r of refs) if (!files.has(r)) files.set(r, `${folders[folder]}${id}.mp3`);
const words = read('public/content/dictionary.json').words;
/** The same rule as useNameClip: the word that is exactly this name, or the recording made for the place. */
const refs = Object.entries(read('src/meihuaJourney/places.json')).map(([poi, p]) => words.find((w) => w.text['zh-CN'] === p.zh)?.id ?? `poi:${poi}`);
const recorded = [...new Set(refs)].filter((r) => files.has(r));

const chrome = process.env.CHROME ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const browser = await chromium.launch({ executablePath: chrome, args: ['--disable-gpu'] });
const page = await browser.newPage();
const waves = {};
for (const ref of recorded) {
  const sound = readFileSync(join(root, files.get(ref))).toString('base64');
  waves[ref] = await page.evaluate(
    async ([data, n]) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const audio = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(bytes.buffer);
      const all = audio.getChannelData(0);
      const steps = (x, count) =>
        Array.from({ length: count }, (_, i) => {
          const part = x.subarray(Math.floor((i * x.length) / count), Math.floor(((i + 1) * x.length) / count));
          return Math.sqrt(part.reduce((s, v) => s + v * v, 0) / part.length);
        });
      // Hundredths of a second, to find where the voice begins and ends.
      const fine = steps(all, Math.floor(audio.duration * 100));
      const heard = Math.max(...fine) * 0.03;
      const from = Math.max(0, fine.findIndex((v) => v > heard) - 2);
      const to = Math.min(fine.length, fine.findLastIndex((v) => v > heard) + 3);
      const loud = steps(all.subarray(from * 480, to * 480), n);
      const top = Math.max(...loud);
      return [from / 100, to / 100, loud.map((v) => Math.round(9 * Math.sqrt(v / top))).join('')];
    },
    [sound, BARS],
  );
}
await browser.close();
const text = `{\n${Object.entries(waves).map(([k, v]) => ` ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n}\n`;
console.log(`${recorded.length} of ${refs.length} names have a recording. Without one: ${refs.filter((r) => !files.has(r)).join(', ') || 'none'}`);
if (process.argv.includes('--check')) {
  const same = readFileSync(join(root, OUT), 'utf8').replace(/\r\n/g, '\n') === text;
  console.log(same ? 'The drawings match the recordings.' : `${OUT} is out of date.`);
  process.exitCode = same ? 0 : 1;
} else writeFileSync(join(root, OUT), text);
