# Rostrum

Rostrum makes the clips that market a web app: the ones on its landing page, in its changelog, in its README and in a social post. You describe a scene to the coding agent you build the app with, and the agent films the running app and hands you the clip.

> Film creating and sending an invoice, for our landing page hero. Start on the invoices list, make a new invoice for one of our clients with two line items, save it, then send it. End on the sent invoice.

That request made this clip, of the demo app in [`examples/tally`](examples/tally):

![An invoice is created and sent in an invoicing app. The camera closes in on the form as it is filled in.](site/media/send-invoice.gif)

More clips, and how each was made, are on [the page](https://alteredcraft.github.io/rostrum/).

Rostrum is two things: a **skill** that teaches a coding agent to do this well, and the **tools** the skill uses, which record the app in headless Chrome and render the clip. This page is about using the skill. The tools are described in the [reference](docs/reference.md), for when you want to know what the agent is doing or to write a recording by hand.

What the clips look like:

- **The pointer and the typing move at a person's pace**, so a clip needs no slowing down afterwards.
- **The camera closes in on what is happening**: the field being typed in, the row being changed, the dialog that opened.
- **Close-ups stay sharp**, because the page is recorded at three device pixels to a CSS pixel.
- **A clip can be made again.** A recording is a short script, called a take, which the agent writes and you keep. When the app changes, the take is run again.

A script can already drive a browser and record it. On the left is what that gives for the invoice above: the form fills in within a second, with no pointer to follow, and three seconds go to a spinner. On the right is Rostrum, from the same steps:

![Two recordings of the same steps side by side. On the left the form fills in at once, and the recording is over in six seconds and starts again. On the right the pointer moves at a person’s pace and the camera closes in on the form.](site/media/comparison.gif)

A rostrum camera is the rig that films flat artwork by moving over it.

## Set up

Rostrum needs Node.js 22.12 or later, Google Chrome, and ffmpeg on the `PATH`. It is not on npm yet, so install a tagged version from GitHub, in your app's repository:

```sh
npm install --save-dev github:AlteredCraft/rostrum#v0.4.0
npx rostrum skill        # writes the skill to .claude/skills/rostrum/
npx rostrum doctor       # checks that this machine and project can film
```

`skill` writes where Claude Code looks for skills. For another agent, give the directory it reads skills from: `npx rostrum skill .agents/skills`. `doctor` says what to do about anything that is missing. Add `takes/` to `.gitignore`: a take's frames are large.

## Describe a scene

Start your app, then ask your agent for the clip in your own words. The skill is used whenever you ask to film, record or capture the app.

> Film signing up and landing on the empty dashboard. It's for the hero of the landing page.

> Make a GIF for the README of dragging a card from "Doing" to "Done".

> For a square social post, in the dark theme: filter the invoices to overdue, mark the oldest one paid, then show the dashboard totals. Keep it short.

> The settings page changed on this branch. Film the new notification switches for the changelog.

A request works best when it says:

- **What happens**, from the moment before to the result: where the scene starts, what is done, and what it should end on.
- **Where the clip will be shown.** The agent films a window of the right shape and renders the right format: an MP4 and a poster for a landing page, a GIF for a README, a square or a vertical clip for a social post.
- **Anything a viewer would see that matters to you**: which client's name, what is typed, light or dark theme. What you leave out, the agent chooses and tells you.

One idea makes one clip. Two features are better as two requests.

## What the agent does

1. **It plans the scene from your code.** It reads the routes, the handlers, the seed data and the tests to find where the flow starts, what each step causes, what has to exist first, and what the scene will change in your data. It tells you the plan before it films.
2. **It rehearses.** A rehearsal runs the scene in a few seconds without recording, and reports what each step did to the page. This is how the agent finds the right things to click and catches a step that does not do what the plan said.
3. **It films and checks its own work.** It records the scene at a person's pace, then reads a sheet of stills from the clip and compares them with what you asked for: is each step visible, is the result in frame, is anything on screen that should not be published. It fixes the take and films again until they match.
4. **It renders what you publish** and tells you where the files are.

What you get back:

- **The clip**, in the formats that suit where it will be shown, and a poster image if it is for a `<video>` tag.
- **The take**, a script of a dozen or so lines (in `captures/` unless your project has a place for such things). It is an ordinary script, yours to read, edit and commit.
- **A short account**: what the agent chose where you did not say, where the app differed from its plan, and anything it could not fix.

## What your project needs

- **The app, running.** Rostrum does not start, build or seed an app. If it is not running, the agent finds the command and asks before running it.
- **A way in, if there is a sign-in**: a demo or test account whose credentials are in environment variables or `.env`. The agent looks for one and asks if it finds none. Don't use a real person's account: whatever is on screen is in the clip.
- **Believable data.** Empty lists and "test 123" make a product look unfinished. Seed data with plausible names and amounts is worth having before you film.
- **A way to put data back**, if the scene changes any on a server: a reset script, or an API the take can call. The agent looks for it, and asks before it resets or seeds anything. With it, a take films the same thing every time it is run.

The agent does best in the app's own repository, where it can read the code. Given only a URL, it finds the same things out from rehearsals, more slowly.

## Changing a clip, and making it again

Ask for changes the way you asked for the clip:

> End on the invoice row, not the dashboard.

> Slow the camera down a little, and hide the chat widget.

> Make a square version for social.

A change to what happens or to the window's shape is filmed again. A change of size or format is only rendered again. A change of pace or framing throughout is a [setting](docs/reference.md#settings), which the agent sets for the take or for the project.

When the app changes, ask the agent to film the take again, or run it yourself:

```sh
npx rostrum film captures/invoice.mjs
npx rostrum render takes/invoice invoice.mp4
```

Commit the take and what was rendered. Keep `takes/` out of version control.

## The tools under the skill

The skill drives a command-line tool and a small library: `rostrum rehearse`, `film`, `stills`, `render` and the rest, and the `open()` and `film()` a take is written with. [docs/reference.md](docs/reference.md) describes them, for following what your agent is doing, writing or editing a take by hand, or using Rostrum without an agent.

## The examples, and the page

- [`examples/tally`](examples/tally) is a small invoicing app with seeded data, a sign-in and a reset: something to try Rostrum on. Its takes are in `examples/tally/captures`.
- [`examples/workbench`](examples/workbench) is a page with a file list, a viewer and a terminal that runs Rostrum for real in a copy of Tally, and the takes that film Rostrum being used.
- [`site/`](site) is [the page](https://alteredcraft.github.io/rostrum/), published from `main` by a workflow. Every clip on it is made from those takes by `npm run site`, which needs port 4310 free.

## Tests

```sh
npm install
npm test
```

The tests film a local page and render it, so they need Chrome and ffmpeg.

## License

MIT. See [LICENSE](LICENSE).
