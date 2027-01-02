# Website inspiration

Twenty small websites, each with its own look, kept as a source of ideas for future projects.

![All twenty sites in a grid: a deep-sea dive, a fruit shop, a folded-paper page, a racing poster, a printed atlas and more.](docs/sites.webp)

The sites are fictional and were designed and built with Claude.
The pictures are drawn in code, so there are no photos or image files in any site.
No two share the same layout idea.

### **[Open the gallery →](https://ceciliaw888.github.io/website-inspiration/)**

```text
https://ceciliaw888.github.io/website-inspiration/
```

## See them

Type what you're making, such as "shop" or "music", to narrow the list.
Every site has a guide that explains how it was made.

To run it on your own computer:

```bash
python3 -m http.server 8300
```

Then open http://localhost:8300.

## What to borrow

| Site | What's good | Use it for |
|---|---|---|
| [Abyss](https://ceciliaw888.github.io/website-inspiration/sites/abyss/) | Scrolling is the journey | Timelines, "how deep does it go" stories |
| [Almanac](https://ceciliaw888.github.io/website-inspiration/sites/almanac/) | Charts that feel like a printed book | Data stories, annual reports |
| [Aurora Loom](https://ceciliaw888.github.io/website-inspiration/sites/aurora-loom/) | One slider changes the whole mood | Atmospheric launches, music, travel |
| [Bloom Engine](https://ceciliaw888.github.io/website-inspiration/sites/bloom-engine/) | Random colours that always work together | Art tools, unique covers |
| [Foundry](https://ceciliaw888.github.io/website-inspiration/sites/foundry/) | Huge type, three colours | Agencies, bold brands |
| [Frutería](https://ceciliaw888.github.io/website-inspiration/sites/fruteria/) | The product is the interface | Food, shops, children's products |
| [Gravity](https://ceciliaw888.github.io/website-inspiration/sites/gravity-type/) | One word and one colour fill the screen | Campaigns, events, font launches |
| [Ink Echo](https://ceciliaw888.github.io/website-inspiration/sites/ink-echo/) | A long sideways picture | Museums, heritage, Chinese culture |
| [Kami](https://ceciliaw888.github.io/website-inspiration/sites/kami/) | Scrolling teaches a step at a time | Tutorials, instructions, onboarding |
| [Kinetik](https://ceciliaw888.github.io/website-inspiration/sites/kinetik/) | Strict rules, one idea per screen | Exhibitions, portfolios |
| [Mainframe](https://ceciliaw888.github.io/website-inspiration/sites/mainframe/) | The whole site is a character | Developer tools, hidden extras |
| [Mycelium](https://ceciliaw888.github.io/website-inspiration/sites/mycelium/) | You test the essay's argument yourself | Science writing, explainers |
| [Neon District](https://ceciliaw888.github.io/website-inspiration/sites/neon-district/) | A 3D city without a 3D library | Games, nightlife, tech events |
| [Noir](https://ceciliaw888.github.io/website-inspiration/sites/noir/) | The light switch changes the room | Cinema, theatre, hotels, bars |
| [Outrun](https://ceciliaw888.github.io/website-inspiration/sites/outrun/) | A poster you can play | Travel, motoring, summer campaigns |
| [Paper Garden](https://ceciliaw888.github.io/website-inspiration/sites/paper-garden/) | Gentle, with something to grow | Children, wellbeing, gardens |
| [Resonance](https://ceciliaw888.github.io/website-inspiration/sites/resonance/) | Sound you can see, on white | Music, audio, creative tools |
| [Terra](https://ceciliaw888.github.io/website-inspiration/sites/terra/) | Dense information that stays calm | Maps, dashboards, reference pages |
| [Tourbillon](https://ceciliaw888.github.io/website-inspiration/sites/tourbillon/) | Scrolling zooms into the details | Luxury, engineering, product pages |
| [Vitrail](https://ceciliaw888.github.io/website-inspiration/sites/vitrail/) | One object, lit beautifully | Craft, jewellery, galleries |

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

1. Make a folder in `sites/` with an `index.html` and a `guide/index.html`.
2. Add its brief to `docs/briefs.json`, and a 960 by 600 picture to `docs/shots/`.
3. Add a row to the table above and a card to `index.html`.
4. Use relative links such as `guide/`, never `/guide/`, because the gallery lives in a subfolder.

A new site must not share its background, typeface or layout idea with one already here.
