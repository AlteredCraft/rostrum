---
name: rostrum
description: Film a running web app as a short, polished clip from a plain description of what to show, by writing and checking a Rostrum take (the @alteredcraft/rostrum package). Use this whenever the user asks to record, film, capture or screen-record a web page or an app flow, wants a demo clip, product video or walkthrough for a landing page, changelog, README or docs, or asks to write, fix or re-record a take, even if they never say "Rostrum".
---

# Filming a web app with Rostrum

Rostrum records a page in headless Chrome and renders a clip in which the pointer and the typing move at a person's pace and the camera closes in on what is happening. A recording is a script, called a take. Your job is to turn the user's description into a take that runs, check it against the description, and render it.

The take is the thing of value, more than the clip: it is committed, and the clip is made again from it whenever the app changes. So write a take a person can read and edit, and put the user's description at the top of it as a comment.

## What you need from the user

- **The app, already running, and its URL.** Rostrum does not start, build or seed an app. If the URL does not answer, say so and ask; don't guess at how to start it.
- **What to show**, in their words. If the description leaves out something a viewer would see (which account, what text to type), choose something plausible and neutral and say what you chose.
- **How a script gets in**, if the page is behind a sign-in: a test account's credentials in environment variables, or a helper the project already has. Read them from `process.env`; if they are in a `.env` file, run the script with `node --env-file=.env`. Never put a real person's account or a secret into a take, and remember that whatever is on screen ends up in the clip.

`npx rostrum` prints its commands if the package is installed (`npm install --save-dev github:AlteredCraft/rostrum` if not). Rendering needs `ffmpeg` on the PATH.

## 1. Look at the page

Don't write selectors from the page's source or from memory of how such pages are usually built; list what is there:

```sh
npx rostrum targets http://localhost:3000/join
```

It prints what a take can act on and what it can frame, each with a selector that finds exactly that element, and marks what is outside the window.

`open()` starts a clean browser every time, with no cookies or storage, so a page behind a sign-in needs a script that signs in first. Print the list from there:

```js
// node --env-file=.env captures/look.mjs
import { open, targets, listed } from '@alteredcraft/rostrum';
const { browser, page } = await open({ dpr: 1 });   // dpr 1 is enough for looking; a take wants 3
await page.goto('http://localhost:3000');
await page.type('#email', process.env.DEMO_EMAIL);
await page.type('#password', process.env.DEMO_PASSWORD);
await Promise.all([page.waitForNavigation(), page.click('::-p-aria([name="Sign in"][role="button"])')]);
console.log(listed(await targets(page), { title: page.url() }));
await browser.close();
```

- **One script can look at every page the take crosses**: go to each and print its list.
- **To see what an action leads to** (a message that appears, a dialog), do the action in this script with plain Puppeteer (`page.click(…)`), give the page a moment (`await new Promise(r => setTimeout(r, 1000))`), and print the list again. A status message or a toast usually shows under "To frame" while it is up. `await page.screenshot({ path: 'look.png' })` shows you the page itself, including text the list leaves out.
- **Find out where the app keeps what the take changes.** Run the look script twice: what a fresh browser still shows after the first run is kept on a server, and the take must put it back; what is gone was kept in the browser, and needs nothing.
- **For something that doesn't exist until the take makes it** (a row it adds), write the selector from the pattern its neighbours show, by name: `::-p-aria([name="Call the plumber"][role="checkbox"])`.

## 2. Write the take

```js
// Film: "add a note from the dashboard, and show it saved"
// node --env-file=.env captures/note.mjs
import { open, film } from '@alteredcraft/rostrum';

const { browser, page } = await open({ width: 1280, height: 800, dpr: 3 });
await page.goto('http://localhost:3000');
await page.type('#email', process.env.DEMO_EMAIL);
await page.type('#password', process.env.DEMO_PASSWORD);
await Promise.all([page.waitForNavigation(), page.click('::-p-aria([name="Sign in"][role="button"])')]);

const f = await film(page, 'takes/note');
await Promise.all([page.waitForNavigation(), f.click('::-p-aria([name="Notes"][role="link"])')]);
await f.click('#new-note');
await f.type('Call the plumber');
await f.click('::-p-aria([name="Save"][role="button"])');
await page.waitForSelector('[role=status]', { visible: true });
await f.stop();
await browser.close();
```

`page` is a Puppeteer page. Everything before `film()` is unfilmed: signing in, putting the app in a known state, going to where the clip starts. Everything between `film()` and `stop()` is in the clip, at the speed it happened.

**The take says what the pointer does; the camera and the timing direct themselves.** Without being told:

- The camera closes in on what is acted on together with what it belongs to (its row, its form, its card), and stays there while the next action is in view.
- It pulls back before the page scrolls to a target outside the window, and cuts to the whole window when a new page loads.
- Actions leave a pause between them.
- The pointer steps off a tick box, a radio button or a switch after clicking it, so what the click did is not hidden under it.
- `stop()` shows the last action's result, pulls back to the whole window, and holds there. A message that appears in a corner after the last action is in that final view.

So a first draft is one line for each thing the user described, plus a wait wherever the next line depends on what the last one caused. Run that and look at the stills before adding any direction: most takes need none.

What a take can do:

| | |
|---|---|
| `await f.click(target)` | Move to an element (a selector) or a point (`{ x, y }` in CSS px) and click. |
| `await f.to(target)` | Move there without clicking: a hover, or to move the pointer off something. |
| `await f.type(text)` | Type into whatever has the keyboard's focus, so click the field first. |
| `await f.drag(from, to)` | Press at one target, release at another. |
| `await f.focus(target, ms)` | Send the camera to an element, a rectangle (`{ x, y, w, h }`), or the whole window (`null`), over `ms` (900). It returns as the move begins, and the camera stays there while the actions after it are in view. |
| `f.skip()` … `f.resume()` | Leave what happens between them out of the clip. |
| `f.mark('label')` | Name this moment, to get a still of it as it is now. |
| `await f.stop()` | End the take. |

Habits that prevent the usual faults:

- **Wait for what an action causes before the next one**: `await page.waitForSelector(…, { visible: true })`. A take that carries on before the page has caught up films the wrong thing.
- **A click that loads a new page** is written `await Promise.all([page.waitForNavigation(), f.click(link)])`. Started after the click, the wait can miss the navigation and hang.
- **Waits are filmed at their full length.** To stay on something, wait (`import { sleep }` from the package, then `await sleep(1500)`). To cut a wait that can run over a second or two, such as a slow response, put `f.skip()` before it and `f.resume()` after.
- **A result away from the action** (a total at the top that changes, a message in a corner partway through) is outside the close view. Follow the action with `await f.focus('<the result>')` or `await f.focus(null)`. A framing the take asks for is kept until it asks for another or a new page loads, so do this after the action, not before, unless the camera should stay there.
- **Points are in the window's CSS pixels as it is now**, after any scrolling: for `f.to({ x, y })`, read them at that moment with `(await page.$(selector)).boundingBox()`. A handle from before an action may be gone if the app redrew, so look the element up again.
- **Keys that aren't typing** go through Puppeteer: `await page.keyboard.press('Enter')`. So can changes the viewer needn't watch, but then no pointer is seen doing them, so use the `f.` actions for anything the clip is about.
- **Don't open another page in the take's browser context.** Chrome then records the take's page at the wrong size and `stop()` refuses the take. A second page needs a context of its own (`browser.createBrowserContext()`).
- **Make the take repeatable.** What the app keeps in the browser starts empty on every run. What it keeps on a server does not: if the take adds or changes that, put it back before `film()`, so the second run films the same thing as the first.

Keep take scripts where the project keeps such things (`captures/` if nowhere), and give each take a directory of its own under `takes/`: `film()` empties it.

## 3. Run it and check the stills

```sh
node --env-file=.env captures/note.mjs
npx rostrum stills takes/note takes/note/stills.png
```

A take runs in real time. `stills` writes one picture of the clip's moments side by side and prints which is which: the start, each action as it looks just before the next begins, a click that loads a new page as it was pressed, each new page, and the end. Read the picture, and check it against the user's description, not against the script:

- Does each still show what the description says should have happened by then?
- Is the thing acted on in frame, with enough around it to tell what it is (a switch with its label), and is the result of each action visible?
- Is anything on screen that shouldn't be published: a real name, an email address, a token, a development badge? Tell the user about anything you leave in, such as a demo account's address.
- Is the last still a good place to end?

For what happens between those moments (a scroll, a camera move, how long a message stays up), ask for the clip at an interval, over the stretch in question:

```sh
npx rostrum stills takes/note takes/note/strip.png --every 250 --from 3 --to 6
```

Fix the take and run it again until the answers are yes. A run costs seconds, so prefer running to reasoning about what the camera will do.

`stop()` prints two frame counts. The one over the whole take is low whenever the page is mostly still, and means nothing. The one for the busiest second matters only if the clip shows the page itself moving (a scroll, an animation, a drag): under about 25, that motion will look choppy on this machine. A lower `dpr` gives more frames and a less close camera; say so if it matters to what is being shown.

## 4. Render

```sh
npx rostrum render takes/note note.mp4
```

1920 wide in the window's shape, at 60 frames a second. A third argument sets the width or `WxH`, a fourth the rate. Put the clip where the user asked, or at the project's root.

## What to hand back

- The take's path and how to run it, the clip's path, and the clip's length.
- What you chose where the description didn't say.
- Anything the stills showed that you could not fix, plainly.

Keep `takes/` out of version control: the frames are large. The take script and the clip are what to keep.
