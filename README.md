# Animated pipeline demo

A step by step web page that explains how a text-to-speech model is trained and how it speaks. Each page consists of one idea and
every part is drawn faintly at first and filled in step by step, arrows draw themselves, and small labelled packets
carry the data from one part to the next. This README explains how it works and how to build something similar for
your own project.

## Run it

Open `index.html` in a browser (it was tested in a Chromium-based browser such as Chrome) and press F11 for full
screen. No installation, server or
internet connection is needed.

**Next** or the right arrow plays the next step, **Back** or the left arrow goes back, **Replay** or space plays the step
again, and clicking a step in the list jumps to it. **Play this page** runs the whole page, the speed buttons slow it down
or speed it up, and the keys 1 to 8 jump between pages.

## How it works

| File | Role |
|---|---|
| `index.html` | the layout: page tabs, the board (an SVG on a fixed 1280 × 720 canvas that scales to the screen), the list of steps and the buttons |
| `demo.css` | the look; each colour has one meaning (for example green = reasoning, orange = sound), explained in a legend |
| `demo.js` | the animation engine, the drawing helpers and one build function per page; plain JavaScript, no libraries |
| `data.js` | everything the pages show, prepared beforehand by a script |
| `audio/` | the clips |

How the code works and how to build something like it, is explained in `AGENTS.md`.

## How to build something similar

You need an AI coding assistant that can read your project folder and open a browser (this demo was built with Claude
Code using Opus 5.5 and Fable 5.2), the data you want to show, and a day or two. Work in short rounds, ask for one thing, look at the result then
give feedback.

Below are the steps and examples of the prompts I used to build mine. Otherwise, you may refer an agent to the `AGENTS.md` file in this repo.

### 1. Storyboard first

Write down your system's input and output, then split what happens in between into pages, one topic each. For every
page, list 3 to 6 steps, with one sentence for each. Pick one real example to follow through every page.

### 2. Put the real example in a data file

> Write a Python script that reads *[your files]* and writes `data.js` with one real example traced through the
> pipeline: *[what each page needs: inputs, intermediate results, outputs, audio or images]*. Stop with an error if a
> value is missing; never make numbers up.

### 3. Build the engine and the first page

> Build a demo web page in plain HTML, CSS and JavaScript, with no framework and no build step, that works offline by
> opening index.html. Each page is one large animated board (an SVG on a fixed 1280 × 720 canvas) about one part of
> my pipeline. Draw every part faintly at first, then fill it in step by step: boxes appear, arrows draw themselves,
> and small labelled packets travel along the arrows to show the data moving. Put a numbered list of the page's steps
> at the side, each with a short explanation. Add Next, Back and Replay buttons, arrow keys, number keys for pages and
> a "Play this page" button. Make every animation a function of one time value, so any step can be shown, replayed or
> skipped. Show only what is in data.js. Start with page 1: *[its steps]*.

### 4. Add one page at a time

> Add page *[n]*: *[topic]*. Steps: *[1 … 2 … 3 …]*. Use the same style and the same example as page 1.

### 5. Review it and give short, concrete feedback

> Instead of showing panels of data, show how the data flows from one part to the next.

> This page is too crowded. Split it into two pages and make each as clear and visual as possible.

> Here is an example of the kind of animation I want *[attach a file or screenshot]*. Keep its idea.

### 6. Check every step

> Open the demo in the browser at 1920 × 1080. Step through every page, take a screenshot at the end of every step, and
> fix any text that overlaps, is cut off, or is too small to read from a distance. Check the console for errors.

## Tips that helped me built it

- **Show the flow, not snapshots.** Seeing data move from one part to the next explains more than panels of numbers.
- **Show an example of the style you want.** One example page communicates more than a paragraph of description.
- **Use real data, and check it.** If you hand-pick an example, check that it works in every version you show.
- **Keep it robust.** Offline and with no step that depends on a live model or network.

## Remaking it with an AI agent

`AGENTS.md` explains how this demo was made, for an AI coding agent to follow: how the code works, how the demo was
built and checked, what to do and what to avoid. Point your agent at it when you ask it to build a similar demo.


