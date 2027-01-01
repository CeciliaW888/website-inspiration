# QA Notes — orchestrator browser findings

QA harness: `qa/qa.mjs` (headless Chrome via puppeteer-core; the in-app Browser pane is useless
for these sites — its tab reports document.hidden=true so rAF never fires and all animation-driven
layout freezes. Always QA with the harness.)

## Round 1 — first 4 sites (all passed pipeline)

| site | fps | console errors | guide | mobile overflow |
|---|---|---|---|---|
| aurora-loom | 76 | 0 | 200, 1271w | no |
| gravity-type | 68 | 0 | 200, 1154w | no |
| paper-garden | 89 | 0 | 200, 1261w | no |
| neon-district | 84 | 0 | 200, 1231w | no |

### Verdicts
- **aurora-loom: SHIP.** Aurora curtains, star field, shooting star, editorial quote all excellent.
- **gravity-type: SHIP.** Letters hang on threads, physics works, accent discipline good.
- **paper-garden: SHIP.** Cohesive cut-paper world, procedural seed-planting present.
- **neon-district: NEEDS VISUAL FIX.** Scene stays top-down at every scroll position; towers read as
  flat dark rooftop slabs — no visible vertical faces, no neon signage on buildings, no window lights,
  no street-level descent (brief promised scroll zoom street↔rooftop, gradient-face cuboids, animated
  signs, hover-lift). Train + rain + HUD badge are good. Fix: camera pitch range so faces are seen,
  lit gradient faces, neon sign boards on towers, window-light grids, stronger scroll descent.

## Round 2 — neon-district visualfix verification (2026-07-19)
- **neon-district: SHIP.** Round-2 fix (with mandatory screenshot self-verification) fixed tower
  extrusion completely: real facades, window grids, neon signboards, edge glow. The VERIFY loop in
  the old build script is validated — keep it in every stage.
- Nit for final sweep: 1-2 signboards ("GARDEN", "24H") render mirrored — backface-visibility /
  rotateY(180deg) text on far faces needs an unmirroring counter-transform.

## Round 3 — full sweep of first 14 sites (2026-07-20)
All 14: **0 console errors, 75–86 fps, /guide 200 with 950–1700 words.**
aurora-loom, gravity-type, paper-garden, neon-district, terra, ink-echo, resonance,
foundry, abyss, almanac, vitrail, mainframe, kami, noir.

- **paper-garden mobile overflow: FIXED** by orchestrator. Cause: `.clearing.wide::before`
  decorative glow bleeding past the gutter + other decorative bleeds. Fix: reduced bleed and
  `.panel { overflow-x: clip }` at ≤460px (clip, not hidden — hidden would create a scroll
  container and break the fixed backdrop layers). Re-verified hOverflow:false, mobile render good.
- **vitrail: SHIP** — floor light-pool projection is the brief's wow-moment, delivered.
- **abyss: watch** — at ~1900 m the frame is almost entirely empty (correct "darkness discipline"
  per brief, but check during final sweep that log text/creatures appear on either side of that
  band so the midnight zone doesn't read as a dead scroll).

## Round 4 - final 19 sites (2027-01-01)
The harness checks errors, fps, guide and overflow, but it cannot see these visual defects.
- **foundry: FIXED.** The FOUNDRY wordmark was cut off at the right edge at every width from 360 to 1920px, in the hero and the footer.
- **paper-garden: FIXED.** The title broke mid-word ("Paper Gar / den") because each letter was its own inline-block.
- **abyss: FIXED.** Hero text, instrument labels and depth ticks were unreadable against the sunlit water.
- **neon-district: FIXED.** The signs noted as mirrored in round 2 were upside down, on every tower wall.
  The same fix moved the street glow from the rooftops to the base of the towers.

## Round 5 - interaction review (2027-01-01)
Every main interaction was used, not just loaded.
- **almanac: FIXED.** The chart covered the latitude controls at laptop widths, so the main feature could not be reached.
- **paper-garden: FIXED.** Planted flowers were clipped almost entirely, and the hills had hard vertical edges.
- **vitrail: FIXED.** The sun handle moved a few pixels instead of following the pointer.
- **aurora-loom: FIXED.** The storm end of the slider left the sky green.
- **terra: REBUILT.** Planets read as spiky balls, and the phone layout overlapped itself.

## Known environment facts
- Headless Chrome fps numbers are reliable; Browser-pane rAF is not.
- Serve sites with `python3 -m http.server PORT -d sites/<slug>` or the harness's own server.
