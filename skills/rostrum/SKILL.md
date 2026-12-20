---
name: rostrum
description: Film a running web app as a short, polished marketing clip from a plain description of the scene to show, by writing, rehearsing and checking a Rostrum take (the @alteredcraft/rostrum package). Use this whenever the user asks to record, film, capture or screen-record a web page or an app flow, wants a demo clip, product video, feature GIF or walkthrough for a landing page, launch post, changelog, README or docs, or asks to write, fix or re-record a take, even if they never say "Rostrum".
---

# Filming a web app with Rostrum

Rostrum records a page in headless Chrome and renders a clip in which the pointer and the typing move at a person's pace and the camera closes in on what is happening. A recording is a script, called a take. Your job is to turn the user's description of a scene into a take that runs, check it against the description, and render what they will publish.

The take is the thing of value, more than the clip: it is committed, and the clip is made again from it whenever the app changes. So write a take a person can read and edit, and put the user's description at the top of it as a comment.

Three sources answer three different questions, and each is the authority on its own:

- **The app's code says what the flow is**: where it starts, what each step causes, what has to exist first. Read it to plan the take.
- **The running page says what to act on.** Take every selector from a rehearsal's lists.
- **The stills say whether the clip shows what was asked for.**

## The commands

```sh
npx rostrum doctor <url>                 # is everything here, and does the app answer
npx rostrum rehearse captures/scene.mjs  # run the take's steps at once, recording nothing: what the page holds, what each step caused
npx rostrum film captures/scene.mjs      # film it at a person's pace, and write a sheet of stills to check
npx rostrum render takes/scene scene.mp4 # the clip: .mp4, .webm or .gif
npx rostrum still takes/scene poster.png # one moment at full size
```

`rehearse` and `film` run the take's script with `node`, reading `./.env` if there is one. A rehearsal takes a few seconds and a filming takes as long as the clip, so settle the steps in rehearsal and film when they are right.

## What you need from the user

- **The scene**, in their words. If the description leaves out something a viewer would see (which account, what text to type), choose something plausible and say what you chose.
- **Where the clip will be shown**, if they said: it sets the window's shape and the format (see "What to publish"). If they didn't say, film 1280 × 800 and render an MP4, and say so.
- **The app, already running.** Rostrum does not start, build or seed an app. In the app's repository, find the URL yourself from the routes and the dev server's configuration; otherwise ask for it. If the URL does not answer, find how the project starts the app (its package scripts, its README), tell the user the command, and ask before running it. Don't run anything that seeds, migrates or resets a database unless the user has said to.
- **How a script gets in**, if the page is behind a sign-in: a test account's credentials in environment variables, or a helper the project already has. Look for these in the repository before asking. Read credentials from `process.env`. Never put a real person's account or a secret into a take, and remember that whatever is on screen ends up in the clip.

## 1. Check that the project can film

```sh
npx rostrum doctor http://localhost:3000
```

It checks Node, Chrome, ffmpeg, the project's settings and that the app answers, and says what to do about each thing that is missing. If `npx rostrum` is not found, install the package first: `npm install --save-dev github:AlteredCraft/rostrum`. Do what it says under each `FAIL`; a `warn` can wait.

## 2. Plan the take from the code

In the app's repository, read the code before opening the page. With no repository (a deployed site, someone else's app), go to step 3 and find the same things out from the rehearsal.

Read for:

- **Where the flow is.** Find the routes and components for what the user described: the URL it starts at and each page it crosses. The user's words are often the product's own names for things ("a workspace", "the digest"), so search for them.
- **A test that already does it.** An end-to-end suite (Playwright, Cypress) often has the sign-in steps, the test account, and sometimes this very flow. Take the steps and the setup from it. Its helpers are written for another driver, so write what they do again in the take.
- **What each action causes.** Read the handler behind each step. Does the click load a new page or change this one in place? What appears when it is done: a message, a row, a dialog? Does it wait on something slow, such as an upload or an outside service? This gives each step its wait, and says where `f.skip()` goes.
- **What has to exist first**: an account, a record to edit, a feature flag, and how the project makes them (seed scripts, fixtures, `.env.example`).
- **Where what the take changes is kept, and how to put it back.** What is kept in the browser starts empty on every run; what is kept on a server does not. Look for a reset script, or the API call that removes what the take adds.
- **What a viewer should not see**: a development badge or toolbar, a debug panel, a cookie banner. Note a selector for each, for `hide`.
- **What changed**, when asked to film a branch or a change: read the diff (`git diff main...HEAD`) and plan around what a viewer would see of it.

Then give the user the plan, in this shape:

```
Film: "invite a teammate from settings"
For: the landing page, so 1280 × 800 and an MP4
Start: http://localhost:3000/settings/team, signed in as the seeded admin (DEMO_EMAIL)
Needs: no pending invitation for the address typed
1. Click "Invite"        → a dialog opens, in place
2. Type the address
3. Click "Send invite"   → POST /api/invites; the dialog closes, a "Pending" row is added, a toast shows top right
End on: the new row
Put back: delete the invitation before film() (DELETE /api/invites/:id)
Chosen: the address is grace@example.test
```

Carry on to step 3 without waiting for an answer, unless the description could mean two different flows or the plan needs something only the user can give: credentials, or leave to change data that isn't yours to change.

The plan is a prediction. Code can be behind a flag, unreachable from the account in use, or different from what is deployed at the URL. Where the page disagrees with the plan, the page is right: correct the plan and say what was different.

## 3. Write the take's opening, and rehearse it

Write the part that gets to where the clip starts, with no steps yet, and rehearse it. Keep take scripts where the project keeps such things (`captures/` if nowhere), and give each take a directory of its own under `takes/`.

```js
// Film: "add a note from the dashboard, and show it saved"
// npx rostrum rehearse captures/note.mjs, then npx rostrum film captures/note.mjs
import { open, film } from '@alteredcraft/rostrum';

const { browser, page } = await open({ width: 1280, height: 800, dpr: 3 });
await page.goto('http://localhost:3000');
await page.type('#email', process.env.DEMO_EMAIL);
await page.type('#password', process.env.DEMO_PASSWORD);
await Promise.all([page.waitForNavigation(), page.click('button[type=submit]')]);

const f = await film(page, 'takes/note');
await f.stop();
await browser.close();
```

```sh
npx rostrum rehearse captures/note.mjs
```

`page` is a Puppeteer page. Everything before `film()` is unfilmed: signing in, putting the app in a known state, going to where the clip starts. `open()` starts a clean browser every time, with no cookies or storage, so a take signs in on every run. If you don't yet know the sign-in page's selectors, `npx rostrum targets <url>` lists them for any page a URL reaches.

The rehearsal prints what the page holds when `film()` is called: what a take can act on and what it can frame, each with a selector that finds exactly that element, marked where it is outside the window. **Take every selector from these lists.** What is rendered often differs from the source (a component library's markup, conditional rendering, generated ids), so don't write selectors from the source or from memory of how such pages are usually built.

## 4. Add the steps, rehearsing as you go

Add the plan's steps between `film()` and `stop()`, one line each, and rehearse again:

```js
const f = await film(page, 'takes/note');
await Promise.all([page.waitForNavigation(), f.click('::-p-aria([name="Notes"][role="link"])')]);
await f.click('#new-note');
await f.type('Call the plumber');
await f.click('::-p-aria([name="Save"][role="button"])');
await f.wait('[role=status]');
await f.stop();
```

After each step the rehearsal says what it caused:

```
 2  click #new-note
      appeared:
        To act on (click, to, drag):
          #note-title                              textbox "Title"        412,180  456x40
          ::-p-aria([name="Save"][role="button"])  button "Save"          788,412  80x36
        To frame (focus):
          #note-dialog                             dialog "New note"      380,120  520x360
 4  click ::-p-aria([name="Save"][role="button"])
      asked     POST /api/notes → 201, 0.4 s
      went to   /notes/12 without loading a page: the camera pulls back to the whole window
      now on the page:
        To act on (click, to, drag):
          …
        To frame (focus):
          #toast                                   status "Note saved"   1010,24  246x48
```

A step that changes the page in place lists what appeared; one that goes to a new page or path lists everything there. While a dialog is open over the page, only what is in it is listed, since nothing else can be acted on.

- **What appeared is where the next step's selector comes from**, so you can add steps a few at a time without knowing the whole flow's selectors at the start. What stayed but moved, such as the rows left after a filter, is listed under `found by another selector now`: use the selector from the latest list. Something the list doesn't give a selector for (a row the take itself adds) is written from the pattern its neighbours show, by name: `::-p-aria([name="Call the plumber"][role="checkbox"])`.
- **Check each step against the plan.** `asked` is the requests the step made: a request that changes data on a server is something the take must put back before `film()`, and one marked as slow is a wait to cut with `f.skip()`. `new text` is what the step wrote on the page, such as a total: check it is what a viewer should read. `no change seen` after a click usually means the click missed what you meant, or the page was not ready.
- **A step that fails stops the rehearsal** and says which step, why, and what the page held at that moment, with selectors. Fix that step from the list and rehearse again.
- **A picture of the window after every step** is in `takes/<name>-rehearsal/` (`start.png`, `01.png`, …, and `failed.png` for a failed step). Read one when the lists don't settle what the page looks like.
- A rehearsal changes whatever the take changes on a server, just as filming does. That is what proves the take puts back what it changes: rehearse twice, and the second must say what the first did.

**The take says what the pointer does; the camera and the timing direct themselves.** Without being told:

- The camera closes in on what is acted on together with what it belongs to (its row, its form, its card), and stays there while the next action is in view.
- It pulls back before the page scrolls to a target outside the window, cuts to the whole window when a new page loads, and pulls back to it when a single-page app goes to another path.
- Actions leave a pause between them, and `f.wait()` leaves one after what it waited for has shown.
- The pointer steps off a tick box, a radio button or a switch after clicking it, so what the click did is not hidden under it.
- `stop()` shows the last action's result, pulls back to the whole window, and holds there. A message that appears in a corner after the last action is in that final view.

So a first draft is one line for each step of the plan, plus a wait wherever the next line depends on what the last one caused. Film that and look at the stills before adding any direction: most takes need none.

What a take can do:

| | |
|---|---|
| `await f.click(target)` | Move to an element (a selector) or a point (`{ x, y }` in CSS px) and click. |
| `await f.to(target)` | Move there without clicking: a hover, or to move the pointer off something. |
| `await f.select(target, choice)` | Choose in a `<select>` by an option's text or value. Don't click one: headless Chrome draws no list for it. |
| `await f.type(text, { replace })` | Type into whatever has the keyboard's focus, so click the field first. With `replace: true` the text takes the place of what the field holds; without, it is added to it. |
| `await f.press(keys)` | Press a key that types nothing (`'Enter'`, `'Escape'`, `'Tab'`), or one with others held (`'Meta+k'`). |
| `await f.drag(from, to)` | Press at one target, release at another. |
| `await f.wait(selector, { timeout, gone })` | Wait until it is showing (or, with `gone: true`, no longer), for up to `timeout` ms (30000). |
| `await f.focus(target, ms)` | Send the camera to an element, a rectangle (`{ x, y, w, h }`), or the whole window (`null`), over `ms` (1100). It returns as the move begins, and the camera stays there while the actions after it are in view. |
| `f.follow()` | Hand the camera back to the actions after `f.focus()`. |
| `f.skip()` … `f.resume()` | Leave what happens between them out of the clip. |
| `f.mark('label')` | Name this moment, to get a still of it as it is now. |
| `await f.stop()` | End the take. |

Options to `open()` and `film()` that set the scene:

- `open({ width, height, dpr, scheme })`: the window in CSS pixels (1280 × 800), the device pixels to each (3), and the colour scheme the app is told the viewer prefers. It is `'light'` unless given, whatever this machine is set to; `scheme: 'dark'` films an app's dark theme.
- `film(page, dir, { hide: ['nextjs-portal', '#dev-badge'] })`: selectors kept out of the recording. Naming any replaces the default, which hides Next.js's development badge, so list that too if the app has one.
- `film(page, dir, { timeout })`: how long an action waits for its target to show, in ms (10000).

Habits that prevent the usual faults:

- **Wait for what an action causes before the next one**: `await f.wait('<what it brings up>')`. A take that carries on before the page has caught up films the wrong thing. An action already waits for its own target to show, so a wait is needed only where the next line is not an action on what appeared: before `f.type()`, `f.focus()` on something else, `f.stop()`, or a point.
- **A click that loads a new page** is written `await Promise.all([page.waitForNavigation(), f.click(link)])`. Started after the click, the wait can miss the navigation and hang. The rehearsal says `loaded` for such a click and `went to … without loading a page` for one that needs no such wait.
- **Wait for something only the result has.** A view that is still loading often already has its heading, its frame or a skeleton, so waiting for one of those returns too soon, and an `f.focus()` after it is undone when the view arrives. Wait for what the next step acts on, or for the text that says the step worked.
- **A message that goes away by itself** (a toast) is up for a few seconds. If the clip should show it, end the take or frame it soon after it appears; a sleep or another action first, and it is gone. An interval strip (step 5) shows how long it stays.
- **A close view that cuts off part of what matters** (a row's first columns, a form's heading) is the camera framing the largest box around the target that is under 57% of the window. Follow or precede the action with `await f.focus('<the whole row>')`, or for every action raise the share: `film(page, dir, { camera: { group: 0.8 } })`.
- **Waits are filmed at their full length.** To cut one that can run over a second or two, such as a slow response, put `f.skip()` before it and `f.resume()` after; the rehearsal points these out. To stay on something for longer, sleep (`import { sleep }` from the package, then `await sleep(2500)`): a sleep counts toward the pause between actions, so one shorter than the pause changes nothing.
- **A result away from the action** (a total at the top that changes, a message in a corner partway through) is outside the close view. Follow the action with `await f.focus('<the result>')` or `await f.focus(null)`. A framing the take asks for is kept until it asks for another or a new page loads, and after `f.focus(null)` no action moves the camera, so call `f.follow()` once the result has been seen (after a `sleep`), unless the camera should stay there.
- **Something that opens in place away from what was clicked** (a dialog, a panel) is outside the close view of the button that opened it. Follow the click with `await f.focus('<what opened>')`.
- **Points are in the window's CSS pixels as it is now**, after any scrolling: for `f.to({ x, y })`, read them at that moment with `(await page.$(selector)).boundingBox()`. A handle from before an action may be gone if the app redrew, so look the element up again.
- **Changes the viewer needn't watch** can go through Puppeteer (`page.click`, `page.evaluate`, a `fetch` to the app's API), but no pointer is seen doing them, so use the `f.` actions for anything the clip is about.
- **Don't open another page in the take's browser context.** Chrome then records the take's page at the wrong size and `stop()` refuses the take. A second page needs a context of its own (`browser.createBrowserContext()`).
- **Make the take repeatable.** What the app keeps in the browser starts empty on every run. What it keeps on a server does not: if the take adds or changes that, put it back before `film()`, so the second run films the same thing as the first.
- **Keep rendering out of the take.** The script films; the commands render.

## 5. Film it and check the stills

```sh
npx rostrum film captures/note.mjs
```

This runs the take at a person's pace, then writes `takes/note/stills.png`: one picture of the clip's moments side by side, with a list of which is which (the start, each action as it looks just before the next begins, a click that loads a new page as it was pressed, each new page, and the end). Read the picture, and check it against the user's description, not against the script or the plan:

- Does each still show what the description says should have happened by then?
- Is the thing acted on in frame, with enough around it to tell what it is (a switch with its label), and is the result of each action visible?
- Is anything on screen that shouldn't be published: a real name, an email address, a token, a development badge, placeholder data? Tell the user about anything you leave in, such as a demo account's address.
- Is the last still a good place to end?

For what happens between those moments (a scroll, a camera move, how long a message stays up), ask for the clip at an interval, over the stretch in question, and for a close look at one moment ask for it at full size:

```sh
npx rostrum stills takes/note takes/note/strip.png --every 250 --from 3 --to 6
npx rostrum still takes/note takes/note/look.png --at 4.2
```

Fix the take and film it again until the answers are yes. Prefer filming to reasoning about what the camera will do.

`film` prints two frame counts. The one over the whole take is low whenever the page is mostly still, and means nothing. The one for the busiest second matters only if the clip shows the page itself moving (a scroll, an animation, a drag): under about 25, that motion will look choppy on this machine. A lower `dpr` gives more frames and a less close camera; say so if it matters to what is being shown.

If the user asks for a different pace or framing throughout (a slower camera, quicker typing, more room around what is framed), don't add sleeps or framings to the take: change a setting. `npx rostrum settings` lists them, with how to set one for the project (`rostrum.json`) or for one take (`film(page, dir, { camera: { move: 1200 } })`).

## 6. What to publish

```sh
npx rostrum render takes/note note.mp4          # H.264, 1920 wide, 60 frames a second
npx rostrum render takes/note note.webm         # VP9, the same size and rate
npx rostrum render takes/note note.gif          # 800 wide, 15 frames a second, looping
npx rostrum still takes/note note-poster.png --at start
```

A third argument to `render` sets the width or `WxH`, a fourth the rate. Put what you render where the user asked, or at the project's root.

| Where it is shown | Window to film | What to render |
|---|---|---|
| A landing page or docs, in a `<video>` | 1280 × 800 | `.mp4`, and a poster with `still` for the `poster` attribute; `.webm` as well if they serve both |
| A video site, or a 16:9 player | 1280 × 720 | `.mp4` (1920 × 1080) |
| A README, a changelog, a pull request | 1280 × 800, or narrower if the app allows | `.gif`: best under about 10 seconds, and `render … 960` if 800 is too small to read. Asked for a GIF of a longer clip as well, render the same take and say how long and how large it came out |
| A square social post | 900 × 900 | `.mp4`, `render … 1080` |
| A vertical social post | 450 × 800, which gets the app's phone layout | `.mp4`, `render … 1080` |

The clip always has the window's shape, so the shape is chosen in `open()` and a different one means filming again. The window is also what the app lays itself out for: if the rehearsal's first list marks things as `cut off`, or `start.png` shows the layout broken, the app has no layout that narrow, so film a larger window of the same shape (1200 × 1200 for a square) and accept smaller text. A different size, rate or format is only another render.

## What makes a clip worth publishing

A marketing clip is watched once, often without sound and without context. Direct the scene accordingly:

- **One idea a clip.** Show one thing the product does, from the moment before to the result. Two features are two takes. Most good clips are 8 to 25 seconds.
- **Start where the story starts.** Sign in and navigate before `film()`. A clip that opens on a sign-in form or a loading spinner has spent its first seconds on nothing.
- **End on the result**, held long enough to read: the row that was added, the chart that changed, the message that says it worked. `stop()` holds the last view for about a second and a half. A sleep counts toward the pauses the take leaves anyway, so only one longer than that adds time: `await sleep(3000)` before `stop()` if there is text to read.
- **Fill the app with believable data.** Empty lists, "test 123", lorem ipsum and a single record make a product look unfinished. Use the project's seed data, and type what a real user would: a plausible name, a real-looking amount, `example.test` addresses.
- **Cut what is slow, keep what is satisfying.** Skip a spinner that lasts seconds; keep the moment the result arrives.
- **Hide what is not the product**: development badges, debug toolbars, cookie banners, a chat widget (`hide`).
- **Film the theme the destination has.** A dark landing page wants `scheme: 'dark'` if the app has a dark theme.

Where the user's description and these disagree, the description wins; say what you would have done differently.

## What to hand back

- The take's path and how to run it, each file rendered and where, and the clip's length.
- What you chose where the description didn't say, and where the page differed from the plan.
- Anything the take changes on a server and how it puts it back.
- Anything the stills showed that you could not fix, plainly.

Keep `takes/` out of version control: the frames are large. The take script and what was rendered are what to keep.
