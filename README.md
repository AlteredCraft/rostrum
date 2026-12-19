# Rostrum

Rostrum records a web app in headless Chrome and renders a clip of it for a landing page, a changelog, or documentation. A recording is a short script, called a take, so a clip can be made again whenever the app changes. A coding agent can write the take from a description of what to show.

- **The pointer and the typing move at a person's pace.** The pointer takes as long as a hand does for the distance and the size of the target, on a slightly bowed path, and typing is uneven from key to key. A clip needs no slowing down afterwards.
- **The camera closes in on what is happening.** It frames what the pointer acts on together with the row, form or card it belongs to, and the take can send it anywhere else.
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
npm install --save-dev github:AlteredCraft/rostrum#v0.3.0
```

## A take

A take opens a page, films it, and says what the pointer does. This one is `examples/form.mjs`, less the directory and `DPR` it reads from the command line:

```js
import { open, film } from '@alteredcraft/rostrum';

const { browser, page } = await open({ width: 1280, height: 800, dpr: 3 });
await page.goto(new URL('./form.html', import.meta.url).href);

const f = await film(page, 'takes/form');
await f.click('#email');
await f.type('ada@example.test');
await f.click('::-p-aria([name="Join"][role="button"])');
await f.stop();
await browser.close();
```

Record it, then render it:

```sh
node examples/form.mjs takes/form
npx rostrum render takes/form form.mp4
```

Without being told, the camera closes in on the form when the email field is clicked, stays for the typing and the button, and shows the whole window again before the take stops; and the actions leave a pause between them.

`page` is a [Puppeteer](https://pptr.dev) page, so a take can do anything Puppeteer can. The app has to be running already, and getting it into a known state is the take's own work; Rostrum has no part in either.

- **Before `film()` nothing is recorded**, which is where signing in and going to the starting point go. `open()` starts a clean browser each time, with no cookies or storage, so a take signs in on every run.
- **Between `film()` and `stop()` everything is in the clip at the speed it happened**, waits included. Wait for what an action causes before the next one (`await page.waitForSelector('#done', { visible: true })`), and write a click that loads a new page as `await Promise.all([page.waitForNavigation(), f.click(link)])`.

## With a coding agent

Rostrum ships a skill that teaches a coding agent to write a take from a description, check it, and render it:

```sh
npx rostrum skill        # writes .claude/skills/rostrum/SKILL.md
```

Then, with your app running: "film signing up". In the app's repository the agent reads the code to plan the take (where the flow starts, what each step causes, what has to exist first and how to put it back) and tells you the plan. It then lists the page's targets, writes the take, reads a sheet of stills to check it against what you asked for, and renders the clip. The take it writes is an ordinary script, yours to edit and to run again.

## Writing a take

### `open({ width, height, dpr, chrome, args })`

Launches headless Chrome with one page and returns `{ browser, context, page }`. The window is `width` × `height` CSS pixels (1280 × 800 unless given) and is recorded at `dpr` device pixels to a CSS pixel (3 unless given). `args` are extra Chrome flags.

Open the page with `open()`. Chrome gives frames at device pixels only when its launch flag and the page's viewport agree, and `open()` sets both. `film()` refuses a page whose frames come at another size.

### `film(page, dir, { follow, pause, seed, x, y, hide, camera, pointer, typing })`

Starts recording into `dir` and returns the take's controls. It empties `dir` first, and refuses one that holds anything a take doesn't leave behind, so give each take a directory of its own.

| | |
|---|---|
| `await f.click(target)` | Moves to an element (a selector or an element handle) or a point (`{ x, y }` in CSS pixels), settles, and clicks. |
| `await f.to(target)` | Moves without clicking. |
| `await f.drag(from, to)` | Presses at one target and releases at another. |
| `await f.select(target, choice)` | Moves to a `<select>`, presses, and chooses the option with that text or value. Headless Chrome draws no list for a select, so the clip shows the press and the choice appearing. |
| `await f.type(text, { ms })` | Types into whatever has the keyboard's focus, about `ms` a key (105 unless given). |
| `await f.focus(target, ms)` | From now, the camera moves over `ms` (1100 unless given) to frame an element, a rectangle (`{ x, y, w, h }` in the window's CSS pixels), or the whole window (`null`). It returns as the move begins, so the take carries on while the camera moves. |
| `f.follow()` | Hands the camera back to the actions after an `f.focus()`: the next action outside a close view moves it again. |
| `f.skip()`, `f.resume()` | Leaves what happens between them out of the clip: a slow response, say. |
| `f.mark(label)` | Names this moment, for a still of it as it is now. |
| `await f.stop()` | Ends the take, writes `take.json`, and prints the frame rate. |

An action scrolls its target into the window first if it has to, and so does `f.focus()` on an element. A selector may be any Puppeteer accepts, so `::-p-aria([name="Join"][role="button"])` finds a button by its accessible name.

What `film()` does unless told otherwise:

- **`follow`: the camera follows the actions.**
  - It closes in on what is acted on together with what that belongs to: the largest box around it (a row, a form, a card) that is no more than 57% of the window each way. It goes no closer than twice the window's size.
  - It stays where it is while the next action is in the frame.
  - It pulls back to the whole window before the page scrolls to a target outside it.
  - It cuts to the whole window when the page loads a new one, and pulls back to it before the take stops.
  - It pulls back to the whole window when a single-page app goes to another path without loading a page. A change to the query or the fragment alone moves nothing.
  - `f.focus()` still sends it where you say, and it stays there while the actions after are in view: a framing asked for is kept until the take asks for another, an action falls outside it, or a new page loads. After `f.focus(null)` the camera stays on the whole window until `f.follow()` hands it back.
  - `follow: false` leaves the camera to `f.focus()` alone.
- **`pause`: actions leave time between them.** At least `pause` ms (450) pass between one action and the next, half as much again before the first, and twice as much before the camera leaves the last. The take ends three times as long after the camera's last move, so it ends on a still picture. A wait in the take counts toward it, so a `sleep()` only ever lengthens a pause. `pause: 0` leaves all timing to the take.
- **`quiet`** leaves out the line `stop()` prints.
- **`hide`** lists selectors kept out of the recording: Next.js's development badge (`nextjs-portal`) unless given. The spelling checker's underlines are turned off too.
- **`seed`** fixes how the pointer bows and how the typing varies, so a take moves the same way each time. `x` and `y` are where the pointer starts: the middle of the window unless given.
- **`camera`, `pointer`, `typing`** change the pace and the framing for this take: see [Settings](#settings).

### Directing a take yourself

The same take with the camera and the timing written out, which is what `follow: false, pause: 0` leaves you:

```js
import { open, film, sleep } from '@alteredcraft/rostrum';

const f = await film(page, 'takes/form', { follow: false, pause: 0 });
await sleep(800);
await f.focus('main', 1000);            // the camera closes in on the form over a second
await f.click('#email'); await sleep(250);
await f.type('ada@example.test'); await sleep(400);
await f.click('button'); await sleep(900);
await f.focus(null, 1000); await sleep(1500);   // back to the whole window
await f.stop();
```

## Settings

The numbers that set a take's pace and framing have names. `npx rostrum settings` lists them with the values in force:

| Setting | Unless set | What it does | Fixed when |
|---|---|---|---|
| `pause` | 450 | ms between one action and the next | filmed |
| `camera.move` | 1000 | ms the camera takes to move to what is acted on; higher is slower | filmed |
| `camera.pullBack` | 750 | ms it takes to pull back before the page scrolls, or when a single-page app goes to another path | filmed |
| `camera.focus` | 1100 | ms a move asked for with `f.focus()` takes when the take gives none | filmed |
| `camera.end` | 1100 | ms the last pull back takes, before the take stops | filmed |
| `camera.group` | 0.57 | what is acted on is framed with the largest box around it no more than this share of the window each way | filmed |
| `camera.pad` | 1.16 | room left around what is framed: 1 is none | rendered |
| `camera.closest` | 2 | a following camera shows the window at no more than this many times its size | rendered |
| `pointer.speed` | 1 | 1 is a hand's pace; 2 takes half as long | filmed |
| `pointer.size` | 1.1 | the drawn pointer's size, where 1 is its size in the window | rendered |
| `typing.ms` | 105 | ms a key, on average | filmed |
| `clip.width`, `clip.fps`, `clip.crf` | 1920, 60, 16 | the clip's width, frames a second, and H.264 quality | rendered |

Set one for a project in `rostrum.json`, in the directory takes are run and rendered from:

```json
{ "camera": { "move": 1200 }, "typing": { "ms": 90 } }
```

Or for one take or one render, as an option: `film(page, dir, { camera: { move: 1200 } })`, `render(dir, out, { camera: { pad: 1.3 } })`. An option comes before `rostrum.json`, which comes before the values above. A name that is not a setting is refused. What is fixed when a take is filmed needs the take run again to change; the rest only a render.

## Commands

```sh
npx rostrum render <take dir> <out.mp4> [width or WxH] [fps]
npx rostrum stills <take dir> <out.png> [--every ms] [--from seconds] [--to seconds] [--width px] [--columns n]
npx rostrum targets <url> [WxH]
npx rostrum settings
npx rostrum skill [dir]
```

- **`render`** writes the clip as H.264: 1920 wide, in the window's shape, at 60 frames a second unless given or [set](#settings). `CRF` sets the quality (16 unless set; lower is better).
- **`stills`** writes one picture of the clip's moments side by side, and lists them. It is a quick way to check a take without watching it.
  - The moments are the start, each action as it looks just before the next begins, a click that loads a new page as it was pressed, each new page, each `f.mark()` as it was, and the end.
  - With `--every`, they are the clip at that interval between `--from` and `--to`: for a scroll, a camera move, or how long something stays on screen.
  - Each still is 640 wide, three to a row, unless `--width` and `--columns` say otherwise.
- **`targets`** lists what a take can act on and frame on a page, each with a selector that finds only that element.
  - It prefers an id, a test id or a name, then the accessible name and role, then an id that ends in a number (often a place in a list).
  - What can be framed includes rows, status messages, and whatever is fixed over the page, such as a toast, while it is showing. What an action has yet to bring up is not listed.
  - For a page a URL alone doesn't reach, call it from a script that gets there first: `import { open, targets, listed } from '@alteredcraft/rostrum'`, then `console.log(listed(await targets(page), { title: page.url() }))`. `targets(page)` gives an array of `{ selector, kind, role, name, x, y, w, h, inWindow }`, where `kind` is `'act'` or `'frame'`.
- **`settings`** lists the [settings](#settings) with the values in force and where each came from.
- **`skill`** copies the agent skill into a project.

`render(dir, out, { size, fps, crf, camera, pointer, clip })`, `stills(dir, out, { every, from, to, width, columns, size })` and `targets(page)` do the same from a script.

## What to know

- **A take runs at the speed it is watched at.** A 30-second take makes a 30-second clip, less what it skips.
- **The pointer rests on what it clicked**, except a tick box, a radio button or a switch, which it steps off so that what the click did shows. To move it off anything else, use `f.to({ x, y })`: a point is in the window's CSS pixels as the page is then, after any scrolling.
- **A single-page app that changes its content without changing its path** is not a new view to the camera: it stays where it is until the next action. Follow such an action with `f.focus()` on what it brought up.
- **The camera's closest framing depends on `dpr`.** At `dpr: 3` a 1280-wide window is recorded 3840 wide, so a 1920-wide clip can show it at up to twice its size. A higher `dpr` allows `f.focus()` a closer framing and gives fewer frames.
- **How many frames the page gives depends on the machine.** Chrome sends a frame only when the page repaints, so a take's rate over its whole length is low whenever the page is mostly still. `stop()` also prints the count in the take's busiest second, which is the better measure of how smooth the page's own motion (a drag, an animation) will look. On one laptop with a GPU, a 1280 × 800 window gave 60 frames in its busiest second at `dpr: 3` and 38 at `dpr: 4`. A cloud container without a GPU gave about 5 a second at `dpr: 3`.
- **Opening another page in the take's browser context breaks the recording.** Chrome then gives the take's page frames at the window's size, not its viewport's, until the page next navigates. `stop()` and `render` both refuse a take with frames of the wrong size. If a take needs a second page, open it in a browser context of its own (`browser.createBrowserContext()`).
- **Takes are large.** The frames are lossless PNGs: a 36-second take at 3840 × 2400 came to about 160 MB. Keep `takes/` out of version control.
- **In a Linux container** Chrome may need `open({ args: ['--no-sandbox'] })`.
- **ffmpeg 8.1 is what rendering is tested with.** A long take is rendered from a filter graph in a file, which needs ffmpeg 7 or later.

## What a take directory holds

- `f000000.png`, …: the page's frames, without a pointer.
- `pointer.png`, `pointer-down.png`: the pointer the renderer draws, up and pressed. Replace them to change it.
- `take.json`: the window's size and `dpr`, each frame's time, where the pointer was, when it pressed, what the camera framed from when, what to skip, and a mark for each action, new page and named moment.

## Tests

```sh
npm install
npm test
```

The tests film a local page and render it, so they need Chrome and ffmpeg.

## License

MIT. See [LICENSE](LICENSE).
