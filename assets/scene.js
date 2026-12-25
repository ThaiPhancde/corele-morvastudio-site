/* The ribbon by the story, and the cloth (fabric.js) in the places marked data-cloth: one canvas, moved to the place on
   screen. The shop does not wait for it and does not need it: it loads after the page, takes no taps, stops when it is off
   screen, and if anything fails the plain design stays. With reduced motion all of it is there, and stands still. */
(() => {
  "use strict";
  const root = document.documentElement;
  if (!root.classList.contains("live")) return;
  let still = root.classList.contains("still"); // reduced motion or the pause button: one frame for each color and place, nothing moves
  const query = new URL(document.currentScript.src).search;
  const phone = matchMedia("(max-width: 799px)");
  const mix = (a, b, t) => a + (b - a) * t;
  const clamp = (x, low, high) => Math.min(high, Math.max(low, x));

  /* ---- the ribbon by the story, let down the margin as it is read. Drawn once; only transforms move ---- */
  document.addEventListener("corele:motion", () => { still = root.classList.contains("still"); });
  document.querySelectorAll(".teaser, .story-block").forEach((el) => {
    const make = (className, html = "") => Object.assign(document.createElement("div"), { className, innerHTML: html, ariaHidden: "true" });
    const ribbon = make("ribbon");
    el.append(ribbon);
    const sway = (y) => 40 + (phone.matches ? .4 : 1) * (12 * Math.sin(y / 118) + 6 * Math.sin(y / 47 + 1));
    let long = 0, top = 0, tip = 0, last = 0, running = 0, seen = false;

    function measure() {
      const text = [...el.querySelectorAll("p")].filter((p) => p.offsetHeight), own = el.getBoundingClientRect(), first = text[0].getBoundingClientRect();
      const next = Math.round(text.at(-1).getBoundingClientRect().bottom - own.top - 70);
      top = own.top + scrollY;
      Object.assign(ribbon.style, { left: `${first.left - own.left - (phone.matches ? 76 : el.matches(".teaser") ? 96 : 138)}px`, top: 0 });
      if (next === long) return;
      long = next;
      ribbon.style.height = `${long}px`;
      // a flat band that turns over as it falls: every half turn shows its other side
      const half = (y) => (phone.matches ? 4 : 5.5) * Math.cos(y / 74), sides = ["", ""];
      let piece = [], side = 0;
      const close = () => { if (piece.length > 1) sides[side] += `M${piece.map(([l, , y]) => `${l.toFixed(1)} ${y}`).join("L")}L${piece.reverse().map(([, r, y]) => `${r.toFixed(1)} ${y}`).join("L")}Z`; };
      for (let y = 0; y <= long; y += 4) {
        const now = half(y) > 0 ? 0 : 1, thick = Math.abs(half(y)) + .8, point = [sway(y) - thick, sway(y) + thick, y];
        if (now !== side) { piece.push(point); close(); piece = [point]; side = now; } else piece.push(point);
      }
      close();
      ribbon.innerHTML = `<svg viewBox="0 0 80 ${long}" height="${long}"><path class="r-light" d="${sides[0]}"/><path class="r-dark" d="${sides[1]}"/></svg>`;
    }
    function frame(now) {
      running = 0;
      if (!seen || document.hidden) return;
      const step = Math.min((now - last) / 1000, .05), goal = still ? long : clamp(scrollY + innerHeight * .62 - top, 0, long);
      last = now;
      tip = still ? long : mix(tip, goal, 1 - Math.exp(-step * 7));
      ribbon.style.transform = `translate3d(0,${tip - long}px,0)`;
      ribbon.firstChild.style.transform = `translate3d(0,${long - tip}px,0)`;
      if (!still && Math.abs(goal - tip) > .3) running = requestAnimationFrame(frame);
    }
    const wake = () => { if (!running && seen) running = requestAnimationFrame((now) => { last = now; frame(now); }); };
    measure();
    new ResizeObserver(() => { measure(); wake(); }).observe(el);
    new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; if (seen) measure(); wake(); }).observe(el);
    addEventListener("scroll", wake, { passive: true });
    document.addEventListener("corele:motion", wake);
  });

  const veils = [...document.querySelectorAll("[data-cloth]")];
  if (!veils.length) return;

  let fabric = null, running = 0, last = 0, clock = 24, scroll = 0, sweep = 1, place = null, size = {};

  /* ---- the ways the cloth hangs ---- */
  const fill = (state, half) => Object.assign(state, { top: [99, 99, 1, 1], path: [-half * 1.3 - 1, half * 1.3 + 1.1, .3, 1], edge: [2.1, 2.1, .16, 1] });
  const ways = {
    // home: the whole screen is cloth, in two or three wide soft folds; it comes nearer as the page is left
    open: {
      melt: 0, rest: 0,
      measure({ state }, box, unit, half) {
        fill(state, half);
        state.loop = phone.matches ? [5.2, .40, .09] : [4.4, .42, .09];
        state.drape = [1.1, .74];
        size.run = box.height;
      },
      move({ state }) {
        state.fold = phone.matches ? [5.2, .15, .16, mix(1, 1.2, scroll)] : [4.3, .19, .16, mix(1, 1.2, scroll)];
        state.eye = [mix(-.35, .5, scroll) + .14 * Math.sin(clock * .19), mix(0, -.3, scroll), 3];
      },
    },
    // the fabric chapter: close enough to see the loops
    close: {
      melt: 0, rest: .5,
      measure({ state }, box, unit, half) {
        fill(state, half);
        state.loop = phone.matches ? [6, .46, .08] : [4.6, .50, .09];
        state.drape = [1.1, .74];
        state.edge[2] = .45;
        size.y -= box.height; // it moves from its first row on screen to its last
        size.run = 2 * box.height;
      },
      move({ state }) {
        state.fold = phone.matches ? [5.2, .14, .16, mix(1, 1.25, scroll)] : [4.3, .18, .16, mix(1, 1.25, scroll)];
        state.eye = [mix(-.5, .5, scroll) + .12 * Math.sin(clock * .19), 0, 3];
      },
    },
  };
  const places = veils.map((veil) => ({ ...ways[veil.dataset.cloth], veil, whole: veil.closest(".fabric-scene") || veil, yarn: veil.dataset.yarn }));
  const wanted = () => place?.yarn || root.dataset.color;

  function settle() {
    if (!fabric || !place) return;
    const box = place.veil.getBoundingClientRect(), whole = place.whole.getBoundingClientRect(), unit = box.height / 2;
    size = { width: box.width, height: box.height, unit, y: whole.top + scrollY };
    fabric.state.melt = place.melt;
    place.measure(fabric, box, unit, box.width / box.height);
    fabric.resize(box.width, box.height);
    show(); // a resized canvas is empty until it is drawn
  }
  const progress = () => (still ? place.rest : clamp((scrollY - size.y) / size.run, 0, 1));
  function show() {
    place.move(fabric);
    fabric.draw(clock);
  }

  // governor: when frames run long the cloth gives way, first in resolution, then in rate
  // where that does not help (a browser held at 30 frames a second) the step is taken back; after a calm while it tries a step up
  const pace = { long: 0, all: 0, sum: 0, before: 0, good: 0, ups: 0, fixed: false, half: false, skip: false };
  function govern(step) {
    pace.all++;
    pace.sum += step;
    if (step > .024) pace.long++;
    if (pace.all < 45) return;
    const mean = pace.sum / pace.all, slow = pace.long > 12, { state } = fabric;
    const set = (quality) => { state.quality = quality; fabric.resize(size.width, size.height); };
    if (slow && pace.before && mean > pace.before * .9) { // the last step down changed nothing
      set(Math.min(1, state.quality / .8));
      pace.half = false;
      pace.fixed = true;
    } else if (slow && !pace.fixed) {
      if (state.quality > .5) set(state.quality * .8); else pace.half = true;
    }
    pace.before = slow && !pace.fixed ? mean : 0;
    pace.good = slow ? 0 : pace.good + 1;
    if (pace.good > 8 && state.quality < 1 && pace.ups < 2) {
      pace.half = false;
      pace.ups++;
      pace.good = 0;
      set(Math.min(1, state.quality / .8));
    }
    pace.long = pace.all = pace.sum = 0;
  }

  function frame(now) {
    running = 0;
    if (!place || document.hidden || !fabric || still) return;
    const step = Math.min((now - last) / 1000, .1);
    last = now;
    govern(step);
    clock += step;
    scroll = mix(scroll, progress(), 1 - Math.exp(-step * 7));
    if (sweep < 1) {
      sweep = Math.min(sweep + step / 1.5, 1);
      const eased = sweep * sweep * (3 - 2 * sweep), x = mix(-.12, 1.12, eased) * size.width;
      fabric.state.front = sweep === 1 ? 99 : x / size.unit - size.width / size.height;
      fabric.state.ripple = Math.sin(Math.PI * eased);
    }
    pace.skip = !pace.skip;
    if (!pace.half || !pace.skip) show();
    running = requestAnimationFrame(frame);
  }
  function wake() {
    if (running || still || !place || document.hidden || !fabric) return;
    running = requestAnimationFrame((now) => { last = now; frame(now); });
  }
  function go(next) {
    if (next === place) return;
    place = next;
    if (!place) return;
    turn(wanted());
    scroll = 0;
    settle();
    scroll = progress();
    show();
    place.veil.append(fabric.canvas);
    wake();
  }

  /* ---- the color changed: a wave carries it through the cloth ---- */
  const turn = (key) => { // to a color at once, with nobody watching
    Object.assign(fabric.state, { before: key, after: key, front: 99, ripple: 0 });
    sweep = 1;
  };
  new MutationObserver(() => {
    const key = wanted(), state = fabric?.state;
    if (!place || !state || key === state.after) return;
    if (still) {
      turn(key);
      return show();
    }
    state.before = state.after;
    state.after = key;
    state.front = -99;
    sweep = 0;
  }).observe(root, { attributes: true, attributeFilter: ["data-color"] });

  const script = (src) => new Promise((done, fail) => document.head.append(Object.assign(document.createElement("script"), { src: src + query, onload: done, onerror: fail })));
  async function weave() {
    try {
      await Promise.all([script("assets/tiles.js"), script("assets/fabric.js")]);
      fabric = await window.CoreleFabric(root.dataset.color);
      if (!fabric) throw new Error("no WebGL2");
      fabric.canvas.addEventListener("webglcontextlost", () => root.classList.remove("woven")); // the plain page
      fabric.canvas.addEventListener("webglcontextrestored", () => { root.classList.add("woven"); if (place) show(); });
      root.classList.add("woven");
      const seen = new Set();
      const watcher = new IntersectionObserver((entries) => {
        for (const entry of entries) seen[entry.isIntersecting ? "add" : "delete"](places.find((p) => p.veil === entry.target));
        go(places.find((p) => seen.has(p)) || null);
      });
      for (const { veil } of places) watcher.observe(veil);
      new ResizeObserver(settle).observe(document.body);
      document.addEventListener("visibilitychange", wake);
      document.fonts?.ready.then(settle);
      document.addEventListener("corele:motion", () => {
        still = root.classList.contains("still");
        if (still && place) {
          turn(wanted()); // a wave stops at its new color
          show();
        }
        wake();
      });
    } catch (error) {
      fabric = null;
      root.classList.remove("live", "woven");
      console.info("The page stays plain:", error.message);
    }
  }
  const soon = () => (window.requestIdleCallback || ((run) => setTimeout(run, 200)))(weave, { timeout: 1500 });
  if (document.readyState === "complete") soon(); else addEventListener("load", soon, { once: true });
})();
