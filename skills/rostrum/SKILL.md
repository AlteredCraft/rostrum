---
name: rostrum
description: Film a running web app as a short, polished clip from a plain description of what to show, by writing and checking a Rostrum take (the @alteredcraft/rostrum package). Use this whenever the user asks to record, film, capture or screen-record a web page or an app flow, wants a demo clip, product video or walkthrough for a landing page, changelog, README or docs, or asks to write, fix or re-record a take, even if they never say "Rostrum".
---

# Filming a web app with Rostrum

Rostrum records a page in headless Chrome and renders a clip in which the pointer and the typing move at a person's pace and the camera closes in on what is happening. A recording is a script, called a take. Your job is to turn the user's description into a take that runs, check it against the description, and render it.

The take is the thing of value, more than the clip: it is committed, and the clip is made again from it whenever the app changes. So write a take a person can read and edit, and put the user's description at the top of it as a comment.

Three sources answer three different questions, and each is the authority on its own:

- **The app's code says what the flow is**: where it starts, what each step causes, what has to exist first. Read it to plan the take.
- **The running page says what to act on.** Take every selector from it.
- **The stills say whether the clip shows what was asked for.**

## What you need from the user

- **What to show**, in their words. If the description leaves out something a viewer would see (which account, what text to type), choose something plausible and neutral and say what you chose.
- **The app, already running.** Rostrum does not start, build or seed an app. In the app's repository, find the URL yourself from the routes and the dev server's configuration; otherwise ask for it. If the URL does not answer, find how the project starts the app (its package scripts, its README), tell the user the command, and ask before running it. Don't run anything that seeds, migrates or resets a database unless the user has said to.
- **How a script gets in**, if the page is behind a sign-in: a test account's credentials in environment variables, or a helper the project already has. Look for these in the repository before asking. Read credentials from `process.env`; if they are in a `.env` file, run the script with `node --env-file=.env`. Never put a real person's account or a secret into a take, and remember that whatever is on screen ends up in the clip.

`npx rostrum` prints its commands if the package is installed (`npm install --save-dev github:AlteredCraft/rostrum` if not). Rendering needs `ffmpeg` on the PATH.

## 1. Plan the take from the code

In the app's repository, read the code before opening the page. With no repository (a deployed site, someone else's app), go to step 2 and find the same things out by looking.

Read for:

- **Where the flow is.** Find the routes and components for what the user described: the URL it starts at and each page it crosses. The user's words are often the product's own names for things ("a workspace", "the digest"), so search for them.
- **A test that already does it.** An end-to-end suite (Playwright, Cypress) often has the sign-in steps, the test account, and sometimes this very flow. Take the steps and the setup from it. Its helpers are written for another driver, so write what they do again in the take.
- **What each action causes.** Read the handler behind each step. Does the click load a new page or change this one in place? What appears when it is done: a message, a row, a dialog? Does it wait on something slow, such as an upload or an outside service? This gives each step its wait, and says where `f.skip()` goes.
- **What has to exist first**: an account, a record to edit, a feature flag, and how the project makes them (seed scripts, fixtures, `.env.example`).
- **Where what the take changes is kept, and how to put it back.** What is kept in the browser starts empty on every run; what is kept on a server does not. Look for a reset script, or the API call that removes what the take adds.
- **What changed**, when asked to film a branch or a change: read the diff (`git diff main...HEAD`) and plan around what a viewer would see of it.

Then give the user the plan, in this shape:

```
Film: "invite a teammate from settings"
Start: http://localhost:3000/settings/team, signed in as the seeded admin (DEMO_EMAIL)
Needs: no pending invitation for the address typed
1. Click "Invite"        → a dialog opens, in place
2. Type the address
3. Click "Send invite"   → POST /api/invites; the dialog closes, a "Pending" row is added, a toast shows top right
End on: the new row
Put back: delete the invitation before film() (DELETE /api/invites/:id)
Chosen: the address is grace@example.test
```

Carry on to step 2 without waiting for an answer, unless the description could mean two different flows or the plan needs something only the user can give: credentials, or leave to change data that isn't yours to change.

The plan is a prediction. Code can be behind a flag, unreachable from the account in use, or different from what is deployed at the URL. Where the page disagrees with the plan, the page is right: correct the plan and say what was different.

## 2. Look at the page

Read the code for the plan, but take selectors from the page. What is rendered often differs from the source (a component library's markup, conditional rendering, generated ids), so don't write selectors from the source or from memory of how such pages are usually built; list what is there:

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
- **To check what the plan says an action causes** (a message that appears, a dialog), or to find it out where there was no code to read, do the action in this script with plain Puppeteer (`page.click(…)`), give the page a moment (`await new Promise(r => setTimeout(r, 1000))`), and print the list again. A status message or a toast usually shows under "To frame" while it is up. `await page.screenshot({ path: 'look.png' })` shows you the page itself, including text the list leaves out.
- **If the code didn't say where the app keeps what the take changes, find out.** Run the look script twice: what a fresh browser still shows after the first run is kept on a server, and the take must put it back; what is gone was kept in the browser, and needs nothing.
- **For something that doesn't exist until the take makes it** (a row it adds), write the selector from the pattern its neighbours show, by name: `::-p-aria([name="Call the plumber"][role="checkbox"])`.

## 3. Write the take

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
- It pulls back before the page scrolls to a target outside the window, cuts to the whole window when a new page loads, and pulls back to it when a single-page app goes to another path.
- Actions leave a pause between them.
- The pointer steps off a tick box, a radio button or a switch after clicking it, so what the click did is not hidden under it.
- `stop()` shows the last action's result, pulls back to the whole window, and holds there. A message that appears in a corner after the last action is in that final view.

So a first draft is one line for each step of the plan, plus the wait the plan gives wherever the next line depends on what the last one caused. Run that and look at the stills before adding any direction: most takes need none.

What a take can do:

| | |
|---|---|
| `await f.click(target)` | Move to an element (a selector) or a point (`{ x, y }` in CSS px) and click. |
| `await f.to(target)` | Move there without clicking: a hover, or to move the pointer off something. |
| `await f.select(target, choice)` | Choose in a `<select>` by an option's text or value. Don't click one: headless Chrome draws no list for it. |
| `await f.type(text)` | Type into whatever has the keyboard's focus, so click the field first. |
| `await f.drag(from, to)` | Press at one target, release at another. |
| `await f.focus(target, ms)` | Send the camera to an element, a rectangle (`{ x, y, w, h }`), or the whole window (`null`), over `ms` (1100). It returns as the move begins, and the camera stays there while the actions after it are in view. |
| `f.follow()` | Hand the camera back to the actions after `f.focus()`. |
| `f.skip()` … `f.resume()` | Leave what happens between them out of the clip. |
| `f.mark('label')` | Name this moment, to get a still of it as it is now. |
| `await f.stop()` | End the take. |

Habits that prevent the usual faults:

- **Wait for what an action causes before the next one**: `await page.waitForSelector(…, { visible: true })`. A take that carries on before the page has caught up films the wrong thing.
- **A click that loads a new page** is written `await Promise.all([page.waitForNavigation(), f.click(link)])`. Started after the click, the wait can miss the navigation and hang.
- **Waits are filmed at their full length.** To stay on something, wait (`import { sleep }` from the package, then `await sleep(1500)`). To cut a wait that can run over a second or two, such as a slow response, put `f.skip()` before it and `f.resume()` after.
- **A result away from the action** (a total at the top that changes, a message in a corner partway through) is outside the close view. Follow the action with `await f.focus('<the result>')` or `await f.focus(null)`. A framing the take asks for is kept until it asks for another or a new page loads, and after `f.focus(null)` no action moves the camera, so call `f.follow()` once the result has been seen (after a `sleep`), unless the camera should stay there.
- **Something that opens in place away from what was clicked** (a dialog, a panel) is outside the close view of the button that opened it. Follow the click with `await f.focus('<what opened>')`.
- **Points are in the window's CSS pixels as it is now**, after any scrolling: for `f.to({ x, y })`, read them at that moment with `(await page.$(selector)).boundingBox()`. A handle from before an action may be gone if the app redrew, so look the element up again.
- **Keys that aren't typing** go through Puppeteer: `await page.keyboard.press('Enter')`. So can changes the viewer needn't watch, but then no pointer is seen doing them, so use the `f.` actions for anything the clip is about.
- **Don't open another page in the take's browser context.** Chrome then records the take's page at the wrong size and `stop()` refuses the take. A second page needs a context of its own (`browser.createBrowserContext()`).
- **Make the take repeatable.** What the app keeps in the browser starts empty on every run. What it keeps on a server does not: if the take adds or changes that, put it back before `film()`, so the second run films the same thing as the first.

Keep take scripts where the project keeps such things (`captures/` if nowhere), and give each take a directory of its own under `takes/`: `film()` empties it.

## 4. Run it and check the stills

```sh
node --env-file=.env captures/note.mjs
npx rostrum stills takes/note takes/note/stills.png
```

A take runs in real time. `stills` writes one picture of the clip's moments side by side and prints which is which: the start, each action as it looks just before the next begins, a click that loads a new page as it was pressed, each new page, and the end. Read the picture, and check it against the user's description, not against the script or the plan:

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

If the user asks for a different pace or framing throughout (a slower camera, quicker typing, more room around what is framed), don't add sleeps or framings to the take: change a setting. `npx rostrum settings` lists them, with how to set one for the project (`rostrum.json`) or for one take (`film(page, dir, { camera: { move: 1200 } })`).

## 5. Render

```sh
npx rostrum render takes/note note.mp4
```

1920 wide in the window's shape, at 60 frames a second. A third argument sets the width or `WxH`, a fourth the rate. Put the clip where the user asked, or at the project's root.

## What to hand back

- The take's path and how to run it, the clip's path, and the clip's length.
- What you chose where the description didn't say, and where the page differed from the plan.
- Anything the stills showed that you could not fix, plainly.

Keep `takes/` out of version control: the frames are large. The take script and the clip are what to keep.
