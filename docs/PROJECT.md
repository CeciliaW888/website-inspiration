# Website inspiration: project notes

20 finished showcase websites, designed and built by Claude to demonstrate web design capability: WebGL/CSS 3D, generative art, animation, color, typography.
It began as "Fable 25", a plan for 25 sites plus an ATLAS index site, and some code comments and guides still use that name.
On 2027-01-01 Ceci cut the seven that were never finished: cartographer, monolith, prism, tempest, hollow, helios-express and atlas.

**Constraint:** all visuals code-native (SVG / canvas / WebGL / CSS — no external image/animation APIs).
Google Fonts allowed. Libraries vendored locally (Three.js only where the brief calls for it).

## Per-site requirements
- `index.html` (+ css/js files, relative paths), `guide/index.html` (build writeup in the site's own
  design language), `vercel.json` ({"cleanUrls": true}), inline-SVG favicon, OG/meta tags,
  footer credit "Designed & built by Claude (Fable 5)".
- Responsive to 360px, prefers-reduced-motion fallback, pause loops when tab hidden, DPR cap 2.

## Status
- 2027-01-01: 20 sites are built and pass the QA script.
- Rebuilt on that date as new designs: terra, kami, ink-echo, outrun, resonance.
- New on that date: fruteria.
- Repaired or restyled on that date: almanac, paper-garden, vitrail, aurora-loom, abyss, gravity-type, noir, neon-district.
- [briefs.json](briefs.json) describes each site as it is now, not as first planned.
- Nothing is deployed.
  Each site is meant to be its own Vercel project, because they link to `/guide/` from their own root.
- Findings from testing are in [QA-NOTES.md](QA-NOTES.md).
- NEVER use Haiku for any agent (Ceci's hard rule).
