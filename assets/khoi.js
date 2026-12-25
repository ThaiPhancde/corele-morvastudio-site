/* The three 3D blocks. The site's own script owns the color (html[data-color]); these blocks only follow it. */
(() => {
  "use strict";
  const root = document.documentElement;
  const $ = (s, from = document) => from.querySelector(s), $$ = (s, from = document) => [...from.querySelectorAll(s)];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const followers = [];
  new MutationObserver(() => followers.forEach((f) => f(root.dataset.color))).observe(root, { attributes: true, attributeFilter: ["data-color"] });
  const choose = (key) => $(`input[name="color"][data-key="${key}"]`)?.click(); // a real choice, so the site remembers it

  // one drag handler: `move` gets the distance since the last step and says whether it took one
  function drag(el, move) {
    let x = null;
    const fingers = new Set(); // two fingers are a zoom, not a drag
    el.addEventListener("pointerdown", (e) => { fingers.add(e.pointerId); x = e.button === 0 && fingers.size === 1 ? e.clientX : null; });
    addEventListener("pointermove", (e) => { if (x !== null && move(e.clientX - x)) x = e.clientX; });
    for (const end of ["pointerup", "pointercancel"]) addEventListener(end, (e) => { fingers.delete(e.pointerId); x = null; });
  }

  /* ---- 1. ring ---- */
  const ring = $("#d3-ring .d3-figures");
  if (ring) {
    const order = $$("figure", ring).map((f) => f.dataset.key);
    let spin = 0; // steps of 120 degrees, never wrapped, so the ring always takes the short way
    const face = (key) => {
      const now = ((spin % 3) + 3) % 3;
      spin += ((order.indexOf(key) - now + 4) % 3) - 1;
      ring.style.setProperty("--d3-turn", `${-120 * spin}deg`);
    };
    const link = $("#d3-ring .d3-go"), cost = link.textContent.split("·")[1];
    followers.push((key) => {
      face(key);
      link.href = `product.html#color=${key}`;
      link.textContent = `See ${$(`#d3-ring .d3-name [data-key="${key}"]`).textContent} ·${cost}`;
    });
    followers.at(-1)(root.dataset.color);
    drag(ring.parentElement, (dx) => {
      if (Math.abs(dx) < 80) return false;
      choose(order[(order.indexOf(root.dataset.color) + (dx < 0 ? 1 : 2)) % 3]);
      return true;
    });
  }

  /* ---- 2. intro: plays by itself every time the home page loads; any tap, key or scroll ends it ---- */
  const intro = $("#d3-intro");
  if (intro && !root.classList.contains("d3-playing")) intro.remove();
  else if (intro) {
    const space = $(".d3-space", intro), GAP = 560, BREAK = 640, LAST = 6200; // milliseconds from the first word to the first screen
    let depth = 420, spent = 0, before = 0, over = false;
    const items = [...space.children].map((el) => {
      if ("start" in el.dataset) depth += BREAK; // a breath between two colors
      const item = { el, z: -depth, key: el.dataset.tone || "black", img: $("img", el) };
      el.style.setProperty("--z", `${-depth}px`);
      depth += GAP;
      return item;
    });
    const end = depth - GAP + 200;
    const look = (cam) => {
      space.style.transform = `translateZ(${cam}px)`;
      let near = null;
      for (const item of items) {
        const z = item.z + cam; // 0 is the screen, positive is towards the eye
        item.el.style.opacity = clamp((z + 1580) / 600, 0, 1) * clamp((420 - z) / 160, 0, 1);
        item.el.style.visibility = z > 420 || z < -1580 || (item.img && !item.img.complete) ? "hidden" : "visible"; // a picture still on its way is left out
        if (z < 200 && !near) near = item;
      }
      const wash = `wash-${(near || items.at(-1)).key}`;
      if (!intro.classList.contains(wash)) {
        intro.classList.remove("wash-black", "wash-mint", "wash-blue");
        intro.classList.add(wash);
      }
    };
    const stop = new AbortController();
    const finish = () => {
      if (over) return;
      over = true;
      stop.abort();
      intro.classList.add("leaving");
      root.classList.remove("d3-playing");
      setTimeout(() => intro.remove(), 900);
    };
    const frame = (now) => {
      spent += Math.min(now - (before || now), 50); // a hidden tab or a slow frame pauses the flight, it does not jump
      before = now;
      const t = Math.min(spent / LAST, 1);
      look((.7 * t + .3 * t * t * (3 - 2 * t)) * end);
      if (t > .93) finish();
      if (t < 1 && intro.isConnected) requestAnimationFrame(frame);
    };
    const born = performance.now();
    const cut = (e) => { // the keys and the wheel turn that reloaded the page may still be going: they do not count
      if (performance.now() - born > 400 && !e.repeat && !["Control", "Meta", "Shift", "Alt", "F5"].includes(e.key)) finish();
    };
    for (const type of ["pointerdown", "wheel", "touchmove", "keydown"]) addEventListener(type, cut, { passive: true, signal: stop.signal });
    $(".d3-skip", intro).addEventListener("click", finish);
    look(0);
    const pictures = $$("img", intro).map((img, i) => { img.fetchPriority = i < 2 ? "high" : "low"; img.loading = "eager"; return img.decode().catch(() => {}); });
    // the flight starts with the first two pictures, or after 2.5 seconds with what is there; the others join on the way
    const hold = new Promise((go) => setTimeout(go, 700)); // the name stands still while the page behind it wakes up
    Promise.race([Promise.all([...pictures.slice(0, 2), hold]), new Promise((late) => setTimeout(late, 2500))]).then(() => requestAnimationFrame(frame));
  }

  /* ---- 3. five views ---- */
  const turn = $("#d3-turn");
  if (turn) {
    const stage = $(".d3-turn-stage", turn), range = $("input", turn), now = $(".d3-now", turn), names = JSON.parse(turn.dataset.views);
    let near = false, wanted = null;
    // only the five of the chosen color are fetched, and only when the block is near; the old view stays until the new one can be shown
    const fetchFive = () => { if (near) $$(`[data-tone="${root.dataset.color}"]`, stage).forEach((img) => { img.loading = "eager"; }); };
    new IntersectionObserver(([entry], watcher) => { if (entry.isIntersecting) { watcher.disconnect(); near = true; fetchFive(); } }, { rootMargin: "150% 0px" }).observe(turn);
    const show = () => {
      const key = root.dataset.color, next = $(`[data-tone="${key}"][data-view="${range.value}"]`, stage);
      wanted = next;
      fetchFive();
      const put = () => {
        if (wanted !== next) return;
        $$("img", stage).forEach((img) => {
          img.classList.toggle("on", img === next);
          img.alt = img === next ? `The top on a woman: ${names[range.value].toLowerCase()}` : "";
        });
      };
      if (!near || next.complete || !$("img.on", stage)) put();
      else next.decode().then(put, put);
      now.textContent = `${names[range.value]} · ${$(`[data-pick="${key}"]`, turn).textContent}`;
      range.setAttribute("aria-valuetext", names[range.value]);
      $$("[data-pick]", turn).forEach((b) => b.setAttribute("aria-pressed", b.dataset.pick === key));
      $("[data-step='-1']", turn).setAttribute("aria-disabled", range.value === "0"); // not `disabled`: that would drop the keyboard focus
      $("[data-step='1']", turn).setAttribute("aria-disabled", range.value === "4");
    };
    const go = (by) => { range.value = Number(range.value) + by; show(); };
    range.addEventListener("input", show);
    $$("[data-step]", turn).forEach((b) => b.addEventListener("click", () => go(Number(b.dataset.step))));
    $$("[data-pick]", turn).forEach((b) => b.addEventListener("click", () => choose(b.dataset.pick)));
    drag(stage, (dx) => {
      if (Math.abs(dx) < 46) return false;
      go(dx > 0 ? 1 : -1);
      return true;
    });
    followers.push(show);
    show();
  }
})();
