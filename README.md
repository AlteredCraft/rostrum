# Rostrum

Rostrum records a web app in headless Chrome and renders a clip of it for a landing page, a changelog, or documentation. A recording is a short script, called a take, so a clip can be made again whenever the app changes.

- **The pointer and the typing move at a person's pace.** The pointer takes as long as a hand does for the distance and the size of the target, on a slightly bowed path, and typing is uneven from key to key. A clip needs no slowing down afterwards.
- **The camera closes in on what is happening.** The take says what to frame, and the renderer eases between framings.
- **Close-ups stay sharp.** The page is recorded as lossless frames at several device pixels to a CSS pixel, and the camera never goes closer than one recorded pixel to an output pixel.
- **The pointer is drawn afterwards**, at every output frame, so it moves smoothly however few frames the page gave.

A rostrum camera is the rig that films flat artwork by moving over it.

## What it needs

- Node.js 22.12 or later
- Google Chrome, or another Chromium given by `CHROME` or `open({ chrome })`
- ffmpeg on the `PATH`, to render

## Install

Rostrum is not on npm yet. Install a tagged version from GitHub:

```sh
npm install --save-dev github:AlteredCraft/rostrum#v0.1.0
```

## A take

A take opens a page, films it, and says what the pointer does and what the camera frames. This one is `examples/form.mjs`:

```js
import { open, film, sleep } from '@alteredcraft/rostrum';

const { browser, page } = await open({ width: 1280, height: 800, dpr: 3 });
await page.goto(new URL('./form.html', import.meta.url).href);

const f = await film(page, 'takes/form');
await sleep(800);
await f.focus('main', 1000);            // the camera closes in on the form over a second
await f.click('#email'); await sleep(250);
await f.type('ada@example.test'); await sleep(400);
await f.click('button'); await sleep(900);
await f.focus(null, 1000); await sleep(1500);   // back to the whole window
await f.stop();
await browser.close();
```

Record it, then render it:

```sh
node examples/form.mjs takes/form
npx rostrum render takes/form form.mp4
```

`page` is a [Puppeteer](https://pptr.dev) page, so a take can do anything Puppeteer can between the filmed steps: sign in with a cookie, seed data through your API, wait for a selector. Getting your app into a known state is the take's own work; Rostrum has no part in it.

## Writing a take

### `open({ width, height, dpr, chrome, args })`

Launches headless Chrome with one page and returns `{ browser, context, page }`. The window is `width` × `height` CSS pixels (1280 × 800 unless given) and is recorded at `dpr` device pixels to a CSS pixel (3 unless given). `args` are extra Chrome flags.

Open the page with `open()`. Chrome gives frames at device pixels only when its launch flag and the page's viewport agree, and `open()` sets both. `film()` refuses a page whose frames come at another size.

### `film(page, dir, { seed, x, y, hide })`

Starts recording into `dir`, which it empties first, and returns the take's controls:

| | |
|---|---|
| `await f.click(target)` | Moves to an element (a selector or an element handle) or a point (`{ x, y }` in CSS pixels), settles, and clicks. |
| `await f.to(target)` | Moves without clicking. |
| `await f.drag(from, to)` | Presses at one point and releases at another. |
| `await f.type(text, { ms })` | Types into whatever has the keyboard's focus, about `ms` a key (105 unless given). |
| `await f.focus(target, ms)` | From now, the camera moves over `ms` to frame an element, a rectangle (`{ x, y, w, h }`), or the whole window (`null`). |
| `f.skip()`, `f.resume()` | Leaves what happens between them out of the clip: a slow response, say. |
| `await f.stop()` | Ends the take, writes `take.json`, and prints the frame rate. |

- `seed` fixes how the pointer bows and how the typing varies, so a take moves the same way each time.
- `x` and `y` are where the pointer starts: the middle of the window unless given.
- `hide` lists selectors to keep out of the recording. Unless given it hides Next.js's development badge (`nextjs-portal`).

`film()` also turns off the spelling checker's underlines.

### `rostrum render <take dir> <out.mp4> [width or WxH] [fps]`

Renders a take to H.264. The clip is 1920 wide, in the window's shape, at 60 frames a second unless given. `CRF` sets the quality (16 unless set; lower is better).

The same is available from a script as `render(dir, out, { size, fps, crf })`.

## What to know

- **A take runs at the speed it is watched at.** A 30-second take makes a 30-second clip, less what it skips.
- **The camera's closest framing depends on `dpr`.** At `dpr: 3` a 1280-wide window is recorded 3840 wide, so a 1920-wide clip can show it at up to twice its size. A higher `dpr` allows a closer framing and gives fewer frames.
- **How many frames the page gives depends on the machine.** Chrome sends a frame only when the page repaints, so a take's rate over its whole length is low whenever the page is mostly still. `stop()` also prints the count in the take's busiest second, which is the better measure of how smooth the page's own motion (a drag, an animation) will look. On one laptop with a GPU, a 1280 × 800 window gave 60 frames in its busiest second at `dpr: 3` and 38 at `dpr: 4`. A cloud container without a GPU gave about 5 a second at `dpr: 3`.
- **Opening another page in the take's browser context breaks the recording.** Chrome then gives the take's page frames at the window's size, not its viewport's, until the page next navigates. `stop()` and `render` both refuse a take with frames of the wrong size. If a take needs a second page, open it in a browser context of its own (`browser.createBrowserContext()`).
- **Takes are large.** The frames are lossless PNGs: a 36-second take at 3840 × 2400 came to about 160 MB. Keep `takes/` out of version control.
- **In a Linux container** Chrome may need `open({ args: ['--no-sandbox'] })`.

## What a take directory holds

- `f000000.png`, …: the page's frames, without a pointer.
- `pointer.png`, `pointer-down.png`: the pointer the renderer draws, up and pressed. Replace them to change it.
- `take.json`: the window's size and `dpr`, each frame's time, where the pointer was, when it pressed, what the camera framed from when, and what to skip.

## Tests

```sh
npm install
npm test
```

The tests film a local page and render it, so they need Chrome and ffmpeg.

## License

MIT. See [LICENSE](LICENSE).
