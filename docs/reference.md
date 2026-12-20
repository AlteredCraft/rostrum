# Rostrum reference: the tools under the skill

Rostrum's skill drives a command-line tool and a small library. This page describes them. Read it to follow what your agent is doing, to write or edit a take by hand, or to use Rostrum without an agent. For using the skill, see the [README](../README.md).

| The agent wants to | It runs |
|---|---|
| check that the machine and the project can film | `npx rostrum doctor <url>` |
| see what a page holds, and what each step of a take causes | `npx rostrum rehearse <take.mjs>` |
| film a take and get a sheet of stills to check | `npx rostrum film <take.mjs>` |
| look closer at part of the clip | `npx rostrum stills <take dir> --every 250`, `npx rostrum still <take dir> <out.png> --at 4.2` |
| make the clip, in each format wanted | `npx rostrum render <take dir> <out.mp4 \| out.webm \| out.gif>` |
| make a poster | `npx rostrum still <take dir> <out.png>` |
| change the pace or the framing | `npx rostrum settings` |

Each is described under [Commands](#commands). The skill itself is [`skills/rostrum/SKILL.md`](../skills/rostrum/SKILL.md): it is plain instructions, and reading it is the quickest way to see how the agent is told to work.

## Commands

```sh
npx rostrum doctor [url]
npx rostrum targets <url> [WxH]
npx rostrum rehearse <take.mjs> [arguments for the take]
npx rostrum film <take.mjs> [arguments for the take]
npx rostrum stills <take dir> [out.png] [--every ms] [--from seconds] [--to seconds] [--width px] [--columns n]
npx rostrum render <take dir> <out.mp4 | out.webm | out.gif> [width or WxH] [fps]
npx rostrum still <take dir> <out.png | out.jpg> [--at seconds | label | start | end] [--width px]
npx rostrum settings
npx rostrum skill [dir]
```

- **`doctor`** checks what Rostrum needs and says what to do about each thing that is missing: Node, Chrome, ffmpeg and its encoders, the project's `rostrum.json`, that `takes/` is kept out of version control, and that the agent skill in the project is this version's. Given a URL, it also checks that the app answers there. It exits with 1 if Rostrum cannot film and render.
- **`targets`** lists what a take can act on and frame on a page, each with a selector that finds only that element.
  - It prefers an id, a test id or a name, then the accessible name and role, then an id that ends in a number (often a place in a list). One of several alike, such as a field in a row, is found by what is around it: `div.line-item:nth-child(2) input[name="rate"]`.
  - While a dialog is open over the page, only what is in it is listed.
  - What is outside the window is marked, and so is what the page cuts off because the window is too small for its layout, which no scrolling brings into view.
  - What can be framed includes rows, status messages, and whatever is fixed over the page, such as a toast, while it is showing. What an action has yet to bring up is not listed.
  - For a page a URL alone doesn't reach, [rehearse](#rehearsing) a take that gets there: a rehearsal begins with the same list. `targets(page)` gives it to a script as an array of `{ selector, kind, role, name, x, y, w, h, inWindow }`, where `kind` is `'act'` or `'frame'`, and `listed()` makes the text of it.
- **`rehearse`** runs a take's script without recording: see [Rehearsing](#rehearsing).
- **`film`** runs a take's script, then writes the sheet of stills for each take it filmed to `<take dir>/stills.png` and says how long the clip is. Like `rehearse`, it runs the script with `node` from the directory it is called in, reads `./.env` if there is one, and hands the script whatever arguments follow it.
- **`stills`** writes one picture of the clip's moments side by side, and lists them. It is a quick way to check a take without watching it.
  - The moments are the start, each action as it looks just before the next begins, a click that loads a new page as it was pressed, each new page, each `f.mark()` as it was, and the end.
  - With `--every`, they are the clip at that interval between `--from` and `--to`: for a scroll, a camera move, or how long something stays on screen.
  - Each still is 640 wide, three to a row, unless `--width` and `--columns` say otherwise.
- **`render`** writes the clip in the format its name ends in.
  - **`.mp4`** is H.264 and **`.webm`** is VP9: 1920 wide, in the window's shape, at 60 frames a second unless given or [set](#settings). `CRF` sets the quality (16 unless set; lower is better).
  - **`.gif`** is for a README or a changelog, where a video does not play: 800 wide at 15 frames a second unless given, with a palette made from the clip, looping. Keep a take for a GIF short.
- **`still`** writes one moment of the clip at the clip's size: a poster for a `<video>` tag, a picture for a social card, or a close look at one moment of a take. `--at` is seconds into the clip, the label of one of the moments `stills` lists, `start`, or `end` (the end unless given).
- **`settings`** lists the [settings](#settings) with the values in force and where each came from.
- **`skill`** copies the agent skill into a project.

`render(dir, out, { size, fps, crf, camera, pointer, clip })`, `stills(dir, out, { every, from, to, width, columns, size })`, `still(dir, out, { at, size })`, `targets(page)`, `doctor({ url })` and `run(script, args, { rehearse })` do the same from a script.

## Rehearsing

A take runs at the speed it is watched at, which is slow for finding out that the fourth step's selector is wrong. A rehearsal runs the same script with nothing recorded, no pauses, and the pointer and the typing done at once:

```sh
npx rostrum rehearse captures/note.mjs
```

```
Rehearsing: nothing is recorded. A picture of the window after each step is written to takes/note-rehearsal/

Notes — http://localhost:3000/notes (window 1280x800)

To act on (click, to, drag):
  #new-note                                button "New note"      1120,24  128x36
  …

 1  click #new-note
      appeared:
        To act on (click, to, drag):
          #note-title                              textbox "Title"        412,180  456x40
          ::-p-aria([name="Save"][role="button"])  button "Save"          788,412  80x36
 2  type 16 characters
 3  click ::-p-aria([name="Save"][role="button"])
      asked     POST /api/notes → 201, 0.4 s
      went to   /notes/12 without loading a page: the camera pulls back to the whole window
      new text  "Call the plumber"
```

- **It begins with what the page holds** when `film()` is called, as `rostrum targets` lists it, so a take that so far only signs in and stops is the way to look at a page behind a sign-in.
- **After each step it says what the step caused**: the requests the page made with `fetch` or sent, a new page or a new path, what appeared with a selector for each thing, what went, and text that is new. A new page or path is listed whole. A request that took more than a second and a half is pointed out, with how to leave the wait out of the clip.
- **A picture of the window after each step** is written beside the take's directory, in `<dir>-rehearsal`. The take's own directory is left alone.
- **It changes what the take changes.** A rehearsal clicks for real, so whatever the take adds on a server is added.

In a rehearsal `open()` opens the page at one device pixel, and `sleep()` still sleeps. `film(page, dir, { rehearse: true })` rehearses from a script, as does `ROSTRUM_REHEARSE=1` in the environment.

## When a step fails

A step whose target does not show within `timeout` fails, in a take as in a rehearsal, and says which step it was, why, and what the page held:

```
Step 4, click #save: nothing matches #save after 10 s
The page is http://localhost:3000/notes, pictured in takes/note/failed.png. On it now:
To act on (click, to, drag):
  #note-title                              textbox "Title"        412,180  456x40
  ::-p-aria([name="Save"][role="button"])  button "Save"          788,412  80x36
```

## A take

A take opens a page, films it, and says what the pointer does. This one is [`examples/form.mjs`](../examples/form.mjs), less the directory and `DPR` it reads from the command line:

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

Rehearse it, film it, then render it:

```sh
npx rostrum rehearse examples/form.mjs    # a few seconds: what the page holds, and what each step caused
npx rostrum film examples/form.mjs        # films takes/form and writes takes/form/stills.png
npx rostrum render takes/form form.mp4
```

A take is an ordinary script, so `node examples/form.mjs` films it too.

Without being told, the camera closes in on the form when the email field is clicked, stays for the typing and the button, and shows the whole window again before the take stops; and the actions leave a pause between them.

`page` is a [Puppeteer](https://pptr.dev) page, so a take can do anything Puppeteer can. The app has to be running already, and getting it into a known state is the take's own work; Rostrum has no part in either.

- **Before `film()` nothing is recorded**, which is where signing in and going to the starting point go. `open()` starts a clean browser each time, with no cookies or storage, so a take signs in on every run.
- **Between `film()` and `stop()` everything is in the clip at the speed it happened**, waits included. Wait for what an action causes before the next one (`await f.wait('#done')`), and write a click that loads a new page as `await Promise.all([page.waitForNavigation(), f.click(link)])`.

## Writing a take

### `open({ width, height, dpr, scheme, chrome, args })`

Launches headless Chrome with one page and returns `{ browser, context, page }`. The window is `width` × `height` CSS pixels (1280 × 800 unless given) and is recorded at `dpr` device pixels to a CSS pixel (3 unless given). `scheme` is the colour scheme the page is told the viewer prefers: `'light'` unless given, whatever the machine is set to, and `'dark'` for an app's dark theme. `args` are extra Chrome flags.

The clip has the window's shape, so choose the window for where the clip will be shown: 1280 × 800 for a landing page, 1280 × 720 for a 16:9 player, 900 × 900 for a square post, 450 × 800 for a vertical one.

Open the page with `open()`. Chrome gives frames at device pixels only when its launch flag and the page's viewport agree, and `open()` sets both. `film()` refuses a page whose frames come at another size.

### `film(page, dir, { follow, pause, seed, x, y, hide, timeout, rehearse, camera, pointer, typing })`

Starts recording into `dir` and returns the take's controls. It empties `dir` first, and refuses one that holds anything a take doesn't leave behind, so give each take a directory of its own.

| | |
|---|---|
| `await f.click(target)` | Moves to an element (a selector or an element handle) or a point (`{ x, y }` in CSS pixels), settles, and clicks. |
| `await f.to(target)` | Moves without clicking. |
| `await f.drag(from, to)` | Presses at one target and releases at another. |
| `await f.select(target, choice)` | Moves to a `<select>`, presses, and chooses the option with that text or value. Headless Chrome draws no list for a select, so the clip shows the press and the choice appearing. |
| `await f.type(text, { ms, replace })` | Types into whatever has the keyboard's focus, about `ms` a key (105 unless given). With `replace`, what the field holds is selected first, so the text takes its place. |
| `await f.press(keys)` | Presses a key that types nothing (`'Enter'`, `'Escape'`), or one with others held (`'Meta+k'`). The names are [Puppeteer's](https://pptr.dev/api/puppeteer.keyinput). |
| `await f.wait(selector, { timeout, gone })` | Waits until what the selector finds is showing, or with `gone` is no longer, for up to `timeout` ms (30000 unless given). The next action leaves a pause after it, so what showed is seen. |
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
- **`timeout`: an action waits for its target to show** for this many ms (10000), and then fails.
- **`rehearse`** runs the steps without recording them, as `rostrum rehearse` does: see [Rehearsing](#rehearsing).
- **`quiet`** leaves out the line `stop()` prints.
- **`hide`** lists selectors kept out of the recording, such as a development badge or a cookie banner: Next.js's development badge (`nextjs-portal`) unless given. The spelling checker's underlines are turned off too.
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

## What to know

- **A take runs at the speed it is watched at.** A 30-second take makes a 30-second clip, less what it skips.
- **The pointer rests on what it clicked**, except a tick box, a radio button or a switch, which it steps off so that what the click did shows. To move it off anything else, use `f.to({ x, y })`: a point is in the window's CSS pixels as the page is then, after any scrolling.
- **A single-page app that changes its content without changing its path** is not a new view to the camera: it stays where it is until the next action. Follow such an action with `f.focus()` on what it brought up.
- **The camera's closest framing depends on `dpr`.** At `dpr: 3` a 1280-wide window is recorded 3840 wide, so a 1920-wide clip can show it at up to twice its size. A higher `dpr` allows `f.focus()` a closer framing and gives fewer frames.
- **How many frames the page gives depends on the machine.** Chrome sends a frame only when the page repaints, so a take's rate over its whole length is low whenever the page is mostly still. `stop()` also prints the count in the take's busiest second, which is the better measure of how smooth the page's own motion (a drag, an animation) will look. On one laptop with a GPU, a 1280 × 800 window gave 60 frames in its busiest second at `dpr: 3` and 38 at `dpr: 4`. A cloud container without a GPU gave about 5 a second at `dpr: 3`.
- **Opening another page in the take's browser context breaks the recording.** Chrome then gives the take's page frames at the window's size, not its viewport's, until the page next navigates. `stop()` and `render` both refuse a take with frames of the wrong size. If a take needs a second page, open it in a browser context of its own (`browser.createBrowserContext()`).
- **A rehearsal is quicker than a take, so it is the harder test of a take's waits.** A step that passes in a rehearsal has waited for what it needs; one that only passes when filmed is leaning on the pauses between actions.
- **Takes are large.** The frames are lossless PNGs: a 36-second take at 3840 × 2400 came to about 160 MB. Keep `takes/` out of version control.
- **In a Linux container** Chrome may need `open({ args: ['--no-sandbox'] })`.
- **ffmpeg 8.1 is what rendering is tested with.** A long take is rendered from a filter graph in a file, which needs ffmpeg 7 or later.

## What a take directory holds

- `f000000.png`, …: the page's frames, without a pointer.
- `pointer.png`, `pointer-down.png`: the pointer the renderer draws, up and pressed. Replace them to change it.
- `stills.png`, and `failed.png` when a step failed: what `film` wrote to check the take by. They are replaced with the take.
- `take.json`: the window's size and `dpr`, each frame's time, where the pointer was, when it pressed, what the camera framed from when, what to skip, and a mark for each action, new page and named moment.
