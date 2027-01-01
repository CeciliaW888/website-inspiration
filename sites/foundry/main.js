/* ============================================================
   FOUNDRY* — interaction & motion
   One rAF loop. Slip filter, crosshair, glyph grids, ACID flood.
   ============================================================ */
(() => {
  "use strict";
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = window.matchMedia("(pointer: fine)").matches;

  /* ---------- 1. build glyph grids ---------- */
  const SETS = {
    black:     "ABCDEFGHIJKLMNOPQRSTUVWXYZ&@?!#*—/".split(""),
    grotesque: "AaBbCcDdEeGgKkMmRrSsQ&0369?!@*—".split(""),
    mono:      "01<>{}[]()#$%&*+=/\\|~;:.,?!@".split("")
  };
  document.querySelectorAll(".glyphs").forEach((grid) => {
    const set = SETS[grid.dataset.glyphset] || SETS.black;
    const frag = document.createDocumentFragment();
    set.forEach((ch) => {
      const cell = document.createElement("span");
      cell.className = "glyph";
      cell.textContent = ch;
      cell.tabIndex = 0;
      frag.appendChild(cell);
    });
    grid.appendChild(frag);
  });

  // enlarged glyph cells lean toward the cursor while hovered — the "10x,
  // following cursor" pop from the brief, not just a centred scale-up.
  // Skipped under reduced motion: the discrete hover/focus scale-up still
  // fires (see CSS), but nothing tracks the pointer continuously.
  if (finePointer && !reduce) {
    document.querySelectorAll(".glyph").forEach((el) => {
      el.addEventListener("pointermove", (e) => {
        const r = el.getBoundingClientRect();
        const nx = ((e.clientX - r.left) / r.width - 0.5) * 2;
        const ny = ((e.clientY - r.top) / r.height - 0.5) * 2;
        el.style.setProperty("--mx", nx.toFixed(2));
        el.style.setProperty("--my", ny.toFixed(2));
      }, { passive: true });
      el.addEventListener("pointerleave", () => {
        el.style.setProperty("--mx", 0);
        el.style.setProperty("--my", 0);
      }, { passive: true });
    });
  }

  // touch equivalent: mobile hover-emulation on tap is inconsistent across
  // browsers, so drive the same pop deterministically from touch pointers
  document.querySelectorAll(".glyph").forEach((el) => {
    el.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "touch") return;
      el.classList.add("tap-pop");
    }, { passive: true });
    el.addEventListener("pointerup", () => el.classList.remove("tap-pop"), { passive: true });
    el.addEventListener("pointercancel", () => el.classList.remove("tap-pop"), { passive: true });
  });

  /* ---------- 2. slip filter animation (feTurbulence / feDisplacementMap) ---------- */
  const turb = document.querySelector("#slip feTurbulence");
  const disp = document.querySelector("#slip feDisplacementMap");
  const slipEls = Array.from(document.querySelectorAll("[data-slip]"));
  let heat = 0;            // eased 0..1 toward hovered state
  let target = 0;
  let anyVisible = true;

  // ramp heat up when pointer is over any slip headline
  slipEls.forEach((el) => {
    el.addEventListener("pointerenter", () => { target = 1; });
    el.addEventListener("pointerleave", () => { target = 0; });
  });

  // pause the filter loop when no slip headline is on screen
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((entries) => {
      // recompute: visible if any observed element is intersecting
      const map = io.__map || (io.__map = new Map());
      entries.forEach((e) => map.set(e.target, e.isIntersecting));
      anyVisible = Array.from(map.values()).some(Boolean);
    }, { rootMargin: "10% 0px" });
    slipEls.forEach((el) => io.observe(el));
  }

  /* ---------- 3. crosshair cursor + coordinate readout ---------- */
  const cross = document.querySelector(".crosshair");
  const coordsEl = document.querySelector("#coords");
  let mx = window.innerWidth / 2, my = window.innerHeight / 2;
  let crossShown = false;
  const pad3 = (n) => String(Math.round(n)).padStart(3, "0");

  if (finePointer && cross) {
    window.addEventListener("pointermove", (e) => {
      mx = e.clientX; my = e.clientY;
      if (!crossShown) { cross.classList.add("on"); crossShown = true; }
    }, { passive: true });
    window.addEventListener("pointerdown", () => cross.classList.add("pressed"), { passive: true });
    window.addEventListener("pointerup", () => cross.classList.remove("pressed"), { passive: true });
    window.addEventListener("pointercancel", () => cross.classList.remove("pressed"), { passive: true });
    document.addEventListener("mouseleave", () => cross.classList.remove("on"));
    document.addEventListener("mouseenter", () => cross.classList.add("on"));
  }

  /* ---------- 4. single rAF loop ---------- */
  let raf = 0, t0 = performance.now();
  function frame(now) {
    const t = (now - t0) / 1000;

    // slip: ease heat, add always-on micro-shimmer via seed drift
    if (!reduce && turb && disp) {
      heat += (target - heat) * 0.12;
      if (anyVisible && (heat > 0.001 || target > 0)) {
        const base = 0.006 + heat * 0.03;
        turb.setAttribute("baseFrequency", (0.00001 + heat * 0.0006).toFixed(6) + " " + base.toFixed(4));
        disp.setAttribute("scale", (2 + heat * 26).toFixed(2));
        // subtle boiling so idle type is alive but calm
        turb.setAttribute("seed", String(3 + Math.floor(t * (2 + heat * 22)) % 40));
      }
    }

    // crosshair follow (transform only, no layout)
    if (finePointer && cross) {
      cross.style.setProperty("--cx", mx + "px");
      cross.style.setProperty("--cy", my + "px");
      if (coordsEl) coordsEl.textContent = "X" + pad3(mx) + " · Y" + pad3(my);
    }

    raf = requestAnimationFrame(frame);
  }
  function start() { if (!raf) { t0 = performance.now(); raf = requestAnimationFrame(frame); } }
  function stop() { if (raf) { cancelAnimationFrame(raf); raf = 0; } }
  document.addEventListener("visibilitychange", () => document.hidden ? stop() : start());
  start();

  /* ---------- 5. ACID flood easter-egg ---------- */
  const flood = document.querySelector("#flood");
  let buf = "";
  window.addEventListener("keydown", (e) => {
    if (e.key.length !== 1 || e.metaKey || e.ctrlKey || e.altKey) return;
    buf = (buf + e.key.toLowerCase()).slice(-4);
    if (buf === "acid" && flood && !flood.classList.contains("on")) {
      flood.classList.add("on");
      target = 1;
      // A timeout resolves this regardless of whether the CSS animation
      // actually runs — prefers-reduced-motion disables it entirely, which
      // would otherwise leave "on" (and animationend) stuck forever and
      // permanently disarm the easter egg after its first trigger.
      let resolved = false;
      const finishFlood = () => {
        if (resolved) return;
        resolved = true;
        flood.classList.remove("on");
        target = 0;
      };
      flood.addEventListener("animationend", finishFlood, { once: true });
      setTimeout(finishFlood, reduce ? 400 : 2000);
    }
  });

  /* ---------- 6. BUY button (no real transaction) ---------- */
  const btn = document.querySelector("#btnBuy");
  if (btn) {
    btn.addEventListener("click", () => {
      btn.classList.add("bought");
      btn.textContent = "ADDED — 3 FACES";
      setTimeout(() => {
        btn.classList.remove("bought");
        btn.textContent = "BUY THE FAMILY";
      }, 2200);
    });
  }
})();
