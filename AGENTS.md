# AGENTS.md: how this demo was made

A reference for AI coding agents that are asked to build a similar animated demo for another project. It describes
what this demo is, how its code is organised, how it was built, how it was checked, and what to avoid. Read it together
with `demo.js`; the human-facing overview is `README.md`.

## 1. What the demo is

- A static web app: `index.html`, `demo.css`, `demo.js`, `data.js` and `audio/`. No framework, no build step, no network.
  It must open by double-clicking `index.html`.
- It explains a machine-learning pipeline to people who do not know the field: how a text-to-speech model is trained
  and how it speaks, including the reasoning it writes before speaking.
- Pages 1 to 7 are animated *boards* (training: two routes to a description, route 1, route 2, the training row,
  learning; inference: thinking, speaking). Page 8 plays audio clips side by side.
- A presenter drives it live with the keyboard, one step at a time. The side panel shows the page's steps and what to
  say for each.

## 2. How the code works

### The engine (`demo.js`, top of the file)

- **Board.** One `<svg id="flow">` with `viewBox="0 0 1280 720"` and `preserveAspectRatio="xMidYMid meet"`. All
  positions are in these board units. Wrapped text uses `foreignObject` (helpers `FO`, `html`).
- **Tweens.** `tw(t0, d, fn, { mod, ease })` registers an animation; `render(T)` calls `fn(ease(progress), T, raw)` for
  every tween, with progress clamped to 0..1. With `mod: true` a tween is skipped while `T < t0`, so a later tween does
  not overwrite an earlier one's state before it starts (used for things that move or fade out).
- **The board is a pure function of `T`.** Nothing else holds animation state, so any time can be drawn directly:
  jumping, replaying, stepping back and changing speed all reduce to choosing `T`.
- **Steps.** `step(title, desc, fn)`: `fn(t0)` registers the step's tweens and returns the step's end time. The list `PH`
  holds `{ title, desc, t0, t1 }`, and the side panel is drawn from it. The page's end time is `END`.
- **Pages.** `PAGES = [{ id, group, tab, title, build }]`. `buildPage()` clears the SVG, recreates the arrow markers,
  calls `build()` and sets `END`. Each page builds every element first (faint), then registers its steps in order.
- **Layers.** `L` is the group new elements go into. A page with several boards builds each into its own group (set
  `L = gA`, then `L = gB`) and cross-fades the groups with one tween on the page's timeline; reset `L = svg` at the end.
- **Player.** `frame()` runs on `requestAnimationFrame`. While playing it advances `T` by `dt * speed` up to `stopAt`
  (the current step's `t1`, or `END` for "Play this page"). `select(i)` jumps to `PH[i].t0` and plays the step;
  `next()` and `prev()` move by step and across pages; keys 1 to 8 open pages. `location.hash` (`#<page id>`, `#listen`)
  opens a page directly.
- **Sound.** A step pushes `{ t, dur, file }` onto `cues`. When `T` enters a cue the clip plays from `T - t`, and while it
  plays `T` follows `audio.currentTime` (the speed setting is ignored inside a cue), so waveforms and lit words stay in
  sync with the sound.
- **Ambient time.** `AMB` keeps counting even when paused; looping effects (`glow`, a spinning loop icon) use it, and
  `T` decides whether they are visible.

The core idea, simplified from `demo.js`:

```js
const tweens = [], steps = [];
let tEnd = 0;
const tw = (t0, d, fn) => tweens.push({ t0, d, fn });                  // an animation on the timeline
const render = (T) => tweens.forEach((w) => w.fn(Math.min(1, Math.max(0, (T - w.t0) / w.d))));
const step = (title, build) => { const s = { title, t0: tEnd }; tEnd = build(tEnd); s.t1 = tEnd; steps.push(s); };

// a box that starts faint and fills in at step 1; an arrow that draws itself at step 2
box.style.opacity = 0.2;
step("The input", (t0) => { tw(t0, 0.5, (p) => (box.style.opacity = 0.2 + 0.8 * p)); return t0 + 1.5; });
step("It flows", (t0) => { tw(t0, 0.6, (p) => (arrow.style.strokeDashoffset = 1 - p)); return t0 + 2; });

// the player: every animation frame, move T forward (up to the current step's end) and call render(T);
// going back or clicking a step sets T to that step's t0
```

### Helpers

| Helper | Use |
|---|---|
| `E(tag, attrs, parent)`, `txt(...)`, `rect(...)`, `html(...)` | create SVG and HTML elements (default parent `L`) |
| `ghost(e)`, `ghostIn(e, t0, d)`, `fadeIn`, `fadeOut`, `pop(e, cx, cy, t0, d, from)` | the faint-first reveal: parts start at opacity `G = 0.2` and fill in at their step; `pop` scales in with a slight overshoot |
| `arrow(d, t0, dur, cls)` | an arrow that draws itself (`pathLength = 1`, dash offset 1 to 0, arrowhead added at the end); returns its faint path for packets to follow |
| `packet(path, shape, t0, d)`, `pill(text, kind)`, `waveChip()`, `freePath(d)` | a labelled pill or a small waveform that travels along a path; `freePath` is an invisible path for packets with no drawn arrow |
| `sweep(...)`, `glow(...)` | a band of colour across a box while it works; a pulsing outline that points at something |
| `nodeBox(...)`, `badge(...)`, `cap(...)` | boxes for components (dashed = ready-made tool, solid dark = our model), numbered badges, small caps labels |
| `byTime`, `tokenChips`, `descText`, `labelChips`, `planGrid`, `frameGrid`, `waveform` | data-driven pieces that reveal tokens, labels, grids and waveforms at given times |
| `toSvg(node)` | where an HTML node inside a `foreignObject` sits, in board units (to aim a packet at a word) |

### Data

- `data.js` defines one object, `window.DEMO`, written by a Python script from the project's real files. The page draws
  only what is in it and generates nothing.
- The core of it is one real example traced through the whole pipeline (its input, every intermediate result, its
  output and its audio), plus recorded runs of the trained model and the clips for the listening page. Audio is
  loudness-matched, and waveform peaks are precomputed.
- If a value is not available, the page says so or draws a neutral placeholder; it never invents one. Take numbers from
  the data where you can rather than typing them into `demo.js`, so a data change cannot leave a stale number on screen.

### Visual conventions

- Each colour has one meaning, set as CSS variables in `demo.css`: blue = text, green = reasoning, purple = written in by
  us, orange = sound, dark = our model. The legend sits in the side panel.
- Board type sizes (in board units, set as classes in `demo.css`): headings 21 to 30, component names 19, body text 15
  to 16, small notes 13, bold spaced caps labels 11.5. Anything smaller is hard to read on a projector; check at the
  size of the room's screen.
- Everything is drawn faintly from the start, so the viewer sees the whole layout before anything moves.
- One topic per page, 3 to 6 steps per page, a few seconds of animation per step. Each step's `desc` is what the
  presenter says.
- SVG draws in creation order: create a label after the lines it sits on.

## 3. How it was built

It was built in short rounds with Claude Code: the user asked for one thing, the agent built it, checked it in a
browser and reported back with a screenshot, and the user replied with feedback. The design changed several times:

1. **Panels.** The first version replayed one example in static panels (text, plan, codes, waveform). The feedback was
   that it should show how the data flows during training and inference, not snapshots.
2. **Flow, in separate views.** Training and inference became separate animated views. The user then supplied an
   example web page from another project, to show the style wanted: the whole pipeline shown clearly.
3. **One board, faint first.** Everything faint from the start and filled in step by step, arrows that draw, packets
   that travel, a numbered step list at the side. The timeline engine above dates from this round.
4. **Checking the example.** The hand-picked example line was cut off in one model version, so it was replaced. The new
   one was checked in all nine trained versions: none cut off, every word recognised by speech recognition.
5. **One topic per page.** The single board was split into pages, with a full page on how a training description is
   made.
6. **Not repeating what the audience has already seen.** An overview page that repeated earlier material was replaced
   by a diagram of the two routes to a description, followed by one page for each route.

## 4. How it was checked

After every change:

- `node --check demo.js` (syntax).
- Serve the folder (`python -m http.server`) and open it in the browser at 1920 × 1080. Browsers cache `demo.js`
  aggressively: reload with the cache bypassed (`fetch(url, { cache: "reload" })`, then reload the page).
- For every page: `window.__demo.openPage(i)`, then `window.__seek(t)` at the end of each step (`PH[k].t1`) and in the
  middle of moving steps; take a screenshot each time. Look for overlapping, cut-off or too-small text, packets that
  miss their target, and labels hidden under lines.
- To inspect details, magnify the board temporarily by setting the SVG `viewBox` to a sub-rectangle, then restore it.
- No console errors. Keys, buttons, "Play this page", the speed buttons, and audio that plays in sync.
- Report page lengths from `END`, and show the user a screenshot of the result.

## 5. Instructions for building a similar demo

1. **Agree the storyboard before coding.** Pages (one topic each), 3 to 6 steps per page with one sentence each, and the
   single real example to follow. Confirm it with the user.
2. **Write the data script first.** It reads the real files and writes `data.js`. It fails loudly on missing values.
   Check its output before drawing anything.
3. **Reuse the engine.** The section of `demo.js` headed "the timeline engine" is project-independent: keep it, and
   write new page `build` functions and a new `PAGES` list. The section "pieces shared by the pages" shows patterns to
   adapt (tokens appearing one by one, grids, waveforms); the step player and keys at the end can stay as they are.
4. **Build one page, check it, show it, then add the next.** Keep the steps short and the text large.
5. **Treat feedback as design rules.** If the user asks for flow instead of panels, fewer things per page, or "like this
   example", apply it to every page, not only the one in question.

### Working with the user

- Keep the user's own edits. If they change a file, read it before writing, and build on their version.
- Do not write to a file they have open in another program; write a new version next to it.
- Keep earlier versions (a copy before each round), so a rejected design can be brought back.
- Publish only when asked, exactly as asked.

## 6. Pitfalls met here

- A CSS class with its own `stroke-dasharray` overrides the dash pattern that draws an arrow; animated arrows must not use
  a dashed class.
- A label drawn before the lines it sits on ends up underneath them.
- A packet wider than a short arrow covers the boxes it travels between; keep arrows long enough, or use a small dot.
- Text in `foreignObject` wraps differently from SVG text: check it at the real size.
- On Windows, patch scripts passed through a bash heredoc lost their backslashes; write scripts to files instead.
- A hand-picked example that works in one model version can fail in another: check it in every version shown.
