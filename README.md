# Website inspiration

Twenty small websites, each with its own look, kept as a source of ideas for future projects.

![All twenty sites in a grid: a deep-sea dive, a fruit shop, a folded-paper page, a racing poster, a printed atlas and more.](docs/sites.webp)

The sites are fictional and were designed and built with Claude.
The pictures are drawn in code, so there are no photos or image files in any site.
No two share the same layout idea.

## See them

You need [Node](https://nodejs.org) 20.11 or newer.
There is nothing to install.

```bash
node gallery.mjs
```

Then open http://localhost:8300 and click any site.
Every site also has a guide that explains how it was made.

## What to borrow

| Site | What's good | Use it for |
|---|---|---|
| [Abyss](sites/abyss/) | Scrolling is the journey | Timelines, "how deep does it go" stories |
| [Almanac](sites/almanac/) | Charts that feel like a printed book | Data stories, annual reports |
| [Aurora Loom](sites/aurora-loom/) | One slider changes the whole mood | Atmospheric launches, music, travel |
| [Bloom Engine](sites/bloom-engine/) | Random colours that always work together | Art tools, unique covers |
| [Foundry](sites/foundry/) | Huge type, three colours | Agencies, bold brands |
| [Frutería](sites/fruteria/) | The product is the interface | Food, shops, children's products |
| [Gravity](sites/gravity-type/) | One word and one colour fill the screen | Campaigns, events, font launches |
| [Ink Echo](sites/ink-echo/) | A long sideways picture | Museums, heritage, Chinese culture |
| [Kami](sites/kami/) | Scrolling teaches a step at a time | Tutorials, instructions, onboarding |
| [Kinetik](sites/kinetik/) | Strict rules, one idea per screen | Exhibitions, portfolios |
| [Mainframe](sites/mainframe/) | The whole site is a character | Developer tools, hidden extras |
| [Mycelium](sites/mycelium/) | You test the essay's argument yourself | Science writing, explainers |
| [Neon District](sites/neon-district/) | A 3D city without a 3D library | Games, nightlife, tech events |
| [Noir](sites/noir/) | The light switch changes the room | Cinema, theatre, hotels, bars |
| [Outrun](sites/outrun/) | A poster you can play | Travel, motoring, summer campaigns |
| [Paper Garden](sites/paper-garden/) | Gentle, with something to grow | Children, wellbeing, gardens |
| [Resonance](sites/resonance/) | Sound you can see, on white | Music, audio, creative tools |
| [Terra](sites/terra/) | Dense information that stays calm | Maps, dashboards, reference pages |
| [Tourbillon](sites/tourbillon/) | Scrolling zooms into the details | Luxury, engineering, product pages |
| [Vitrail](sites/vitrail/) | One object, lit beautifully | Craft, jewellery, galleries |

**When not to use them.**
Abyss, Mainframe and Neon District are for mood more than reading.
Avoid them for long text, or for anything people need to do quickly.

## What's in here

| Folder | What it holds |
|---|---|
| [`sites/`](sites/) | One folder per site, in plain HTML, CSS and JavaScript with no build step |
| [`docs/`](docs/) | [Design brief for each site](docs/briefs.json), [project rules](docs/PROJECT.md) and [test notes](docs/QA-NOTES.md) |
| [`qa/`](qa/) | A script that opens every site in Chrome and checks errors, speed, guides and phone width |

To run the checks, which expect Chrome on a Mac:

```bash
cd qa && npm ci && node qa.mjs
```

The checks can't tell whether an interaction works or looks right, so try the site as well.

## Add a site

1. Make a folder in `sites/` with an `index.html`, a `guide/index.html` and a `vercel.json`.
2. Add its brief to `docs/briefs.json`, and a 960 by 600 picture to `docs/shots/`.
3. Add a row to the table above.

A new site must not share its background, typeface or layout idea with one already here.
