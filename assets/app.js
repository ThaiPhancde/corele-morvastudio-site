/* The preview's app.js without its bag, SKUs and draft notes, plus the order, its form and the events that measure demand. */
(() => {
  "use strict";
  const root = document.documentElement;
  const $ = (selector, from = document) => from.querySelector(selector);
  const $$ = (selector, from = document) => [...from.querySelectorAll(selector)];
  const { colors, sizes, prices, ship, max, endpoint, pixel } = JSON.parse($("#product-data").textContent);
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const moving = () => !calm.matches && !root.classList.contains("still");
  const { tab, visitor, see } = window.corele; // tab(name) reads, tab(name, value) writes; undefined where storage is blocked
  const once = (name) => !visitor(name) && (visitor(name, "1"), true);

  /* ---- who came, and from where: fixed at the first visit. ?test=1 marks this browser as ours for good ---- */
  const query = new URLSearchParams(location.search);
  const utm = (name) => (query.get(`utm_${name}`) || "").slice(0, 100);
  let from;
  try { from = JSON.parse(visitor("corele_from")); } catch { /* unreadable: taken again */ }
  from ||= { source: utm("source") || "direct", campaign: utm("campaign"), content: utm("content") };
  if (query.get("test") === "1") from.source = "test";
  visitor("corele_from", JSON.stringify(from));
  // crypto.randomUUID is missing in Safari before 15.4
  const id = visitor("corele_id") || "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
  visitor("corele_id", id);

  /* ---- color and size: what the visitor picked. The color on display is not a choice until it is picked ---- */
  const displayed = root.dataset.color;
  let chosen = window.corele.chosen, size = tab("corele_size") || "";

  const message = (event) => JSON.stringify({
    v: 3, id, event, page: document.body.className.replace("page-", ""), color: colors[chosen] || "", shown_color: colors[window.corele.shown],
    size, website: "", ...from,
  });
  function send(event) {
    const body = new Blob([message(event)], { type: "text/plain;charset=utf-8" });
    try {
      if (!navigator.sendBeacon?.(endpoint, body)) fetch(endpoint, { method: "POST", body, keepalive: true, credentials: "omit" }).catch(() => {});
    } catch { /* counting never gets in the way */ }
  }

  let recount = () => {}; // the gallery's, on the product page
  function show() {
    root.dataset.color = chosen ? see(chosen) : displayed; // see: a page whose blocks have no pictures of it keeps a photographed one
    $$('input[name$="color"]').forEach((input) => { input.checked = input.dataset.key === chosen; });
    $$(".sizes input").forEach((input) => { input.checked = input.value === size; });
    recount();
    if ($("#color-name")) $("#color-name").textContent = chosen ? `: ${colors[chosen]}` : ": choose one";
    if (!$("#buy-bar")) return;
    if (!chosen && !size) return; // the price and "Nothing to pay today" stay
    $("#bar-color").textContent = colors[chosen] || "Choose a color";
    $("#bar-size").textContent = size ? `Size ${size}` : "Choose a size";
  }
  function pickColor(key) {
    if (key === chosen) return;
    chosen = key;
    tab("corele_color", key);
    show(); // a CSS crossfade, not a view transition: that would swallow a tap on a size for its whole length
    if (moving()) $(".slide.cut .stack")?.animate([{ transform: "perspective(70rem) rotateY(-85deg)" }, { transform: "perspective(70rem) rotateY(12deg)", offset: .7 }, { transform: "perspective(70rem)" }], { duration: 750, easing: "ease-out" }); // the top turns round and is in the new color
    send("pick_color");
  }
  function pickSize(value) {
    size = value;
    tab("corele_size", value);
    show();
  }
  document.addEventListener("change", ({ target }) => {
    if (target.type !== "radio") return;
    if (target.dataset.key) pickColor(target.dataset.key); else pickSize(target.value);
    const field = target.closest(".field"), told = field && $(".size-message", field); // the ring's radios stand in no field
    if (told) told.textContent = "";
  });

  /* ---- the order: lines of { color (its key), size, qty }, first picked first ---- */
  // <order math> also run by thu-gio.mjs. The Sheet counts the money again: here it is only shown
  const money = (usd) => `$${usd.toFixed(2)}`; // prices[n - 1] is what n tops cost together
  const tops = (list) => list.reduce((sum, line) => sum + line.qty, 0);
  const tidy = (list) => { // same color and size is one line, unknown ones go, never more than max tops
    const out = [];
    for (const { color, size, qty } of list) {
      const room = Math.min(qty, max - tops(out)), same = out.find((line) => line.color === color && line.size === size);
      if (!Object.prototype.hasOwnProperty.call(colors, color) || !sizes.includes(size) || !Number.isInteger(room) || room < 1) continue;
      if (same) same.qty += room; else out.push({ color, size, qty: room });
    }
    return out;
  };
  const sum = (list) => {
    const n = tops(list);
    return n === 1 ? `1 top · ${money(prices[0])} + $${ship} shipping · ${money(prices[0] + ship)} total` : `${n} tops · ${money(prices[n - 1])} total, shipping free`;
  };
  // </order math>
  const stored = (text) => { try { return tidy(JSON.parse(text)); } catch { return []; } };
  let lines = stored(tab("corele_lines")), joined = []; // joined: what this browser has reserved
  // reads it again, as another tab may have reserved since: its tops come into this tab's order, once, or sending would lose them. True when they did
  function recall() {
    const done = visitor("corele_done");
    if (done == null || sending) return false; // storage blocked, or nothing there: what is in memory stays
    joined = stored(done);
    const fresh = done !== tab("corele_known");
    tab("corele_known", done);
    if (!fresh || !lines.length) return false;
    const had = (line) => joined.find((x) => x.color === line.color && x.size === line.size)?.qty || 0; // the larger of the two, not their sum
    keepLines(tidy([...joined, ...lines.map((line) => ({ ...line, qty: line.qty - had(line) }))]));
    return true;
  }
  function keepLines(next) {
    lines = next;
    tab("corele_lines", JSON.stringify(lines));
    showOrder();
  }

  function showOrder() {
    const n = tops(lines), done = !n && joined.length > 0;
    $("#order-lines").innerHTML = lines.map(({ color, size: s, qty }, i) => `<li><img class="wash-${color}" src="assets/img/HQ003381_${color}_cutout-480.webp" alt="" width="480" height="590"><p>${colors[color]}<span>Size ${s}</span></p>
      <div class="steps"><button type="button" data-line="${i}" data-by="-1" aria-label="One less ${colors[color]}, size ${s}"${qty === 1 ? " disabled" : ""}>−</button><span>${qty}</span><button type="button" data-line="${i}" data-by="1" aria-label="One more ${colors[color]}, size ${s}">+</button></div>
      <button type="button" class="remove" data-line="${i}" data-by="0" aria-label="Remove ${colors[color]}, size ${s}">Remove</button></li>`).join("");
    $("#order-empty").hidden = n > 0;
    $("#order-again").hidden = !n || !joined.length;
    $("#order-sum").hidden = $("#order-next").hidden = !n;
    $("#order-total").textContent = n ? sum(lines) : "";
    $("#order-more").textContent = n ? "Add another color" : "Choose a color";
    const [word, badge] = $("[data-join]").children;
    root.classList.toggle("joined", done);
    word.textContent = done ? "Reserved" : "Reserve";
    badge.textContent = n;
    badge.hidden = !n;
    if (n) $("[data-join]").setAttribute("aria-label", `Reserve, ${n} ${n === 1 ? "top" : "tops"} in your order`);
    else $("[data-join]").removeAttribute("aria-label");
    $("#done-title").textContent = tops(joined) === 1 ? "Your top is reserved." : "Your tops are reserved.";
    $("#done-lines").innerHTML = joined.map((line) => `<li>${line.qty} × ${colors[line.color]}, size ${line.size}</li>`).join("");
    $("#done-total").textContent = joined.length ? sum(joined) : "";
  }

  /* ---- the drawer: the order, where it goes, done ---- */
  const dialog = $("#early"), back = $("#early-back"), details = $('[data-step="details"]'), told = $("#details-message"), join = $(".button", details);
  const full = `An order holds up to ${max} tops.`;
  let step = "pick", sending = false;

  function go(next) {
    step = next;
    $$("[data-step]", dialog).forEach((el) => { el.hidden = el.dataset.step !== next; });
    back.hidden = next !== "details";
    const number = { pick: 1, details: 2 }[next];
    $("#early-step").textContent = number ? `Step ${number} of 2` : "";
    $("#order-message").textContent = "";
    dialog.scrollTop = 0;
    $(`[data-step="${next}"] h2`, dialog).focus();
  }
  function open(next) {
    dialog.showModal();
    go(sending ? "details" : next);
    if (once("corele_opened")) send("open_form");
  }

  $("[data-join]").addEventListener("click", () => {
    const more = recall();
    showOrder();
    open(!lines.length && joined.length ? "done" : lines.length && step === "details" && !more ? "details" : "pick");
  });
  $$("[data-add]").forEach((button) => button.addEventListener("click", () => {
    if (sending) return open();
    $("#color-message").textContent = chosen ? "" : "Choose a color.";
    $("#product-size-message").textContent = size ? "" : "Choose a size.";
    if (!chosen || !size) return $(chosen ? '[name="product-size"]' : '[name="color"]').focus();
    recall();
    // the Sheet keeps one order for each browser with the same email or phone, the last one sent: what is reserved already comes along, or it would be lost
    const again = !lines.length && joined.length > 0, before = again ? joined : lines;
    const room = tops(before) < max;
    if (room || again) keepLines(tidy([...before, { color: chosen, size, qty: 1 }]));
    if (room) send("add_item");
    open("pick");
    $("#order-message").textContent = room ? "" : full;
  }));
  $("#order-lines").addEventListener("click", ({ target }) => {
    const { line, by } = target.dataset;
    if (!line) return;
    $("#order-message").textContent = "";
    if (by === "1" && tops(lines) >= max) { $("#order-message").textContent = full; return; }
    keepLines(lines.map((x, i) => (i === Number(line) ? { ...x, qty: by === "0" ? 0 : x.qty + Number(by) } : x)).filter((x) => x.qty > 0));
    // the rows are new: the focus goes back to the same button, or to the nearest thing left
    ($(`[data-line="${line}"][data-by="${by}"]:enabled`) || $(`[data-line="${line}"][data-by="1"]`) || $('[data-step="pick"] h2')).focus();
  });
  $("#order-more").addEventListener("click", (event) => {
    if (!$("#buy")) return; // another page: the link leads to the product
    event.preventDefault();
    dialog.close();
    $('#buy [name="color"]').focus();
  });
  $("#order-next").addEventListener("click", () => go("details"));
  back.addEventListener("click", () => { if (!sending) go("pick"); });
  dialog.addEventListener("click", (event) => {
    if (event.target !== dialog) return; // the backdrop, or the panel's own empty space
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  });

  // the same rules as in Code.gs
  const plain = (min, max) => new RegExp(`^[^\\u0000-\\u001f<>]{${min},${max}}$`);
  const inUS = () => /^(united states( of america)?|u\.?s\.?(a\.?)?)$/i.test(details.elements.namedItem("country").value.trim());
  const rules = {
    name: [plain(2, 80), "Enter your full name."],
    phone: [/^(?=(?:\D*\d){7})[0-9+().\- ]{7,20}$/, "Enter a phone number we can reach you on."],
    email: [/^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:".]{2,}$/, "Enter a full email address, like name@example.com."],
    address: [plain(4, 120), "Enter your street address."],
    city: [plain(2, 60), "Enter your city."],
    state: [{ test: (value) => plain(inUS() ? 2 : 0, 30).test(value) }, "Enter your state or region."],
    zip: [/^[A-Za-z0-9][A-Za-z0-9 -]{1,10}[A-Za-z0-9]$/, "Enter your ZIP or postal code."],
    country: [plain(2, 60), "Enter your country."],
    note: [plain(0, 300), "Please leave < and > out of the note."],
  };
  function complain(words, field) { // said right under the field it is about
    told.textContent = words;
    if (field === join) join.before(told); else field.after(told);
    $$("[aria-invalid]", details).forEach((input) => input.removeAttribute("aria-invalid"));
    if (field !== join) field.setAttribute("aria-invalid", "true");
    field.focus();
  }
  details.addEventListener("input", ({ target }) => {
    told.textContent = "";
    target.removeAttribute("aria-invalid");
    details.elements.namedItem("state").required = inUS();
  });
  details.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (sending) return;
    const typed = {};
    for (const [name, [rule, words]] of Object.entries(rules)) {
      const input = details.elements.namedItem(name);
      if (!rule.test(typed[name] = input.value.trim())) return complain(words, input);
    }
    const sent = lines;
    told.textContent = "";
    sending = join.disabled = back.disabled = true;
    join.textContent = "Sending…";
    const late = new AbortController(), timer = setTimeout(() => late.abort(), 20000);
    let answer;
    try {
      const body = JSON.stringify({ ...JSON.parse(message("submit")), items: sent.map((line) => ({ ...line, color: colors[line.color] })), ...typed, website: details.elements.namedItem("hp_x").value });
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body, credentials: "omit", signal: late.signal });
      answer = await response.json();
    } catch { /* no network, too late, or not JSON */ }
    clearTimeout(timer);
    sending = join.disabled = back.disabled = false;
    join.textContent = "Reserve yours";
    if (answer?.ok === true) {
      joined = sent;
      visitor("corele_done", JSON.stringify(joined));
      tab("corele_known", JSON.stringify(joined));
      keepLines([]);
      details.reset(); // what was typed does not stay in the page
      details.elements.namedItem("state").required = true;
      window.fbq?.("track", "Lead");
      return go("done");
    }
    if (answer?.error === "items") {
      go("pick");
      $("#order-message").textContent = "Please check the tops in your order.";
      return;
    }
    if (rules[answer?.error]) return complain("Please check this.", details.elements.namedItem(answer.error));
    complain("We couldn’t confirm that it went through. Please try again.", join);
  });

  /* ---- from a card to the product page: the chosen card's top becomes the product's top. The way back is in the page's head ---- */
  $$(".card").forEach((card) => card.addEventListener("click", () => {
    $$(".card-top > span:first-child").forEach((top) => { top.style.viewTransitionName = card.contains(top) ? "top" : ""; });
  }));
  if (/^#color=/.test(location.hash)) try { history.replaceState(null, "", location.pathname + location.search); } catch { /* a page opened as a file keeps its address */ }

  /* ---- product page: thumbnails and the phone's bottom bar ---- */
  const slides = $(".slides");
  if (slides) {
    const thumbs = $$(".thumbs button");
    const slideTo = (n) => slides.scrollTo({ left: $(`#view-${n}`).offsetLeft - slides.offsetLeft, behavior: calm.matches ? "auto" : "smooth" });
    thumbs.forEach((button) => button.addEventListener("click", () => slideTo(button.dataset.view)));
    const views = $$(".slide");
    const count = slides.parentNode.appendChild(Object.assign(document.createElement("p"), { className: "gallery-count", textContent: `1 / ${views.length}` }));
    count.setAttribute("aria-hidden", "true");
    let at = views[0];
    recount = () => { // a color without photographs has one view
      const there = views.filter((view) => getComputedStyle(view).display !== "none");
      if (!there.includes(at)) at = there[0];
      count.textContent = `${there.indexOf(at) + 1} / ${there.length}`;
    };
    const seen = new IntersectionObserver((entries) => entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      at = entry.target;
      recount();
      thumbs.forEach((button) => {
        if (entry.target.id === `view-${button.dataset.view}`) button.setAttribute("aria-current", "true");
        else button.removeAttribute("aria-current");
      });
    }), { root: slides, threshold: 0.6 });
    views.forEach((slide) => seen.observe(slide));
    $("#buy").addEventListener("change", ({ target }) => { if (target.name === "color" && slides.scrollLeft > slides.clientWidth * 1.5) slideTo(1); });

    const bar = $("#buy-bar");
    // the bar comes only once the button itself has been scrolled past: before that it would lie over the choices
    new IntersectionObserver((entries) => { const seen = entries.at(-1); bar.hidden = seen.isIntersecting || seen.boundingClientRect.top > 0; }).observe($("#add"));
  }

  /* ---- depth: what lies under a mouse leans to it. The box is measured on the way in: a leaning one would answer itself ---- */
  if (matchMedia("(hover: hover) and (pointer: fine)").matches) $$(".card").forEach((el) => {
    const top = $(".stack", el) || el;
    let box;
    el.addEventListener("pointerenter", () => { box = moving() ? el.getBoundingClientRect() : null; el.classList.toggle("leaning", !!box); });
    el.addEventListener("pointermove", (event) => {
      if (!box) return;
      top.style.setProperty("--lean-y", `${((event.clientX - box.left) / box.width - 0.5) * 16}deg`);
      top.style.setProperty("--lean-x", `${(0.5 - (event.clientY - box.top) / box.height) * 10}deg`);
    });
    el.addEventListener("pointerleave", () => { el.classList.remove("leaning"); top.style.removeProperty("--lean-x"); top.style.removeProperty("--lean-y"); });
  });

  /* ---- home: the drum of every color worn. The scroll turns it a little (form.css); this is the hand, the arrows, the keyboard ---- */
  const stage = $(".wheel-stage");
  if (stage) {
    const drum = $(".wheel-drum", stage), sides = [...drum.children], step = 360 / sides.length;
    let turn = 0, from = null, speed = 0, last = 0, moved = 0;
    const set = (to) => { turn = to; drum.style.setProperty("--turn", `${turn}deg`); };
    const perPixel = () => 57.3 / (drum.offsetWidth * 1.86); // degrees; the radius is form.css's --r
    stage.addEventListener("pointerdown", (event) => { if (event.isPrimary && event.button === 0) { from = event.clientX; last = event.timeStamp; speed = moved = 0; } });
    addEventListener("pointermove", (event) => {
      if (from === null || !event.isPrimary) return;
      const by = event.clientX - from;
      if (!moved && Math.abs(by) < 6) return; // still a tap
      stage.classList.add("held");
      moved += Math.abs(by);
      speed = by / Math.max(event.timeStamp - last, 1);
      [from, last] = [event.clientX, event.timeStamp];
      set(turn + by * perPixel());
    });
    const release = (event) => {
      if (from === null || !event.isPrimary) return;
      from = null;
      stage.classList.remove("held");
      if (moved && moving() && event.timeStamp - last < 80) set(turn + Math.max(-90, Math.min(90, speed * 220 * perPixel()))); // it runs on, and the style sheet slows it down
    };
    for (const end of ["pointerup", "pointercancel"]) addEventListener(end, release);
    stage.addEventListener("click", (event) => { if (moved > 6) event.preventDefault(); moved = 0; }, true); // the end of a drag opens nothing
    $$("[data-turn]").forEach((button) => button.addEventListener("click", () => set((Math.round(turn / step) + Number(button.dataset.turn)) * step)));
    drum.addEventListener("focusin", ({ target }) => { // the keyboard reaches a side at the back: it comes to the front the short way
      if (!target.matches(":focus-visible")) return;
      stage.scrollLeft = 0;
      const to = -sides.indexOf(target.closest("li")) * step;
      set(to + Math.round((turn - to) / 360) * 360);
    });
  }

  /* ---- a magnifier over the fabric photos of the home page and over the top on the product page, from large pictures fetched when it is used ---- */
  const glass = document.createElement("div");
  glass.className = "loupe";
  const larges = {}; // address -> picture
  const under = $$('.frame img[src*="details_chatvai"]').map((photo) => ({ frame: photo.parentNode, shown: () => photo, name: "Look closer", address: () => photo.src.replace(/HQ003381_details_(chatvai\d)\.webp.*/, "$1-lon.webp") }));
  const cut = $(".slide.cut");
  if (cut) {
    const shown = () => $(`.stack [data-key="${root.dataset.color}"]`, cut);
    under.push({ frame: cut, shown, name: "Zoom", address: () => `assets/img/ao-${root.dataset.color}.webp` });
    // a sharp wide screen gets a sharper top, of the chosen color only: the browser decides by its own pixels
    const sharpen = () => { const img = shown(); if (img && !img.srcset.includes("ao-")) img.srcset += `, assets/img/ao-${img.dataset.key}-1200.webp 1200w`; };
    sharpen();
    new MutationObserver(sharpen).observe(root, { attributeFilter: ["data-color"] });
  }
  const close = under.map(({ frame, shown, name, address }) => {
    const button = document.createElement("button"), ZOOM = 3.2;
    let on = false, held = false, x = 0, y = 0;
    button.type = "button";
    button.className = "look";
    const draw = () => { // the photo covers its frame and drifts in it: what lies under the point is reckoned from where it is now
      const photo = shown(), large = larges[address()], box = photo.getBoundingClientRect(), scale = Math.max(box.width / photo.naturalWidth, box.height / photo.naturalHeight);
      const width = photo.naturalWidth * scale, height = photo.naturalHeight * scale, half = glass.offsetWidth / 2;
      const px = x - box.left + (width - box.width) / 2, py = y - box.top + (height - box.height) / 2;
      const lift = matchMedia("(pointer: coarse)").matches && held ? half * 0.9 : 0; // above the finger, not under it
      glass.style.backgroundImage = `url("${large?.complete && large.naturalWidth ? large.src : photo.currentSrc || photo.src}")`;
      glass.style.backgroundColor = getComputedStyle(frame).getPropertyValue("--wash-light"); // what shows beside a cut-out
      glass.style.backgroundSize = `${width * ZOOM}px ${height * ZOOM}px`;
      glass.style.backgroundPosition = `${half - px * ZOOM}px ${half - py * ZOOM}px`;
      const left = Math.min(document.documentElement.clientWidth - 2 * half, Math.max(0, x - half)); // on a phone the glass stays on the screen
      const top = y - half - lift, ceiling = Math.max(0, frame.getBoundingClientRect().top + 4); // and never lies over the page's header
      glass.style.transform = matchMedia("(pointer: coarse)").matches ? `translate(${left}px,${Math.max(ceiling, top)}px)` : `translate(${x - half}px,${top}px)`;
    };
    const open = () => {
      if (!larges[address()]) (larges[address()] = Object.assign(new Image(), { onload: () => { if (glass.classList.contains("on")) draw(); } })).src = address();
      if (!glass.isConnected) document.body.append(glass);
      draw();
      glass.classList.add("on");
    };
    const edges = () => { // the part of the picture that can be seen
      const a = frame.getBoundingClientRect(), b = shown().getBoundingClientRect();
      return { left: Math.max(a.left, b.left), right: Math.min(a.right, b.right), top: Math.max(a.top, b.top), bottom: Math.min(a.bottom, b.bottom) };
    };
    const inside = (box, px, py) => [Math.min(box.right, Math.max(box.left, px)), Math.min(box.bottom, Math.max(box.top, py))];
    const set = (state) => {
      on = state;
      held = false; // until a finger is on the picture the glass lies in its middle
      button.textContent = on ? "Done" : name;
      button.setAttribute("aria-pressed", on);
      frame.classList.toggle("looking", on);
      if (!on) return glass.classList.remove("on");
      const box = frame.getBoundingClientRect();
      [x, y] = [box.left + box.width / 2, Math.max(box.top, 0) + Math.min(box.height, innerHeight) * 0.5];
      open();
    };
    const follow = (event) => {
      if (event.target === button || !(on || event.pointerType === "mouse")) return;
      const box = edges();
      [x, y] = inside(box, event.clientX, event.clientY);
      held = on;
      if (!on && (x !== event.clientX || y !== event.clientY)) return glass.classList.remove("on"); // the mouse is beside the top
      if (glass.classList.contains("on")) draw(); else open();
    };
    for (const type of ["pointerenter", "pointerdown", "pointermove"]) frame.addEventListener(type, follow);
    frame.addEventListener("pointerleave", (event) => { if (event.pointerType === "mouse" && !on) glass.classList.remove("on"); });
    button.addEventListener("pointerenter", (event) => { if (event.pointerType === "mouse" && !on) glass.classList.remove("on"); });
    button.addEventListener("click", () => set(!on));
    button.addEventListener("keydown", (event) => {
      const by = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[event.key];
      if (event.key === "Escape") set(false);
      if (!on || !by) return;
      event.preventDefault();
      [x, y] = inside(edges(), x + by[0], y + by[1]);
      draw();
    });
    set(false);
    frame.append(button);
    return (event) => { if (on && !(event?.target && frame.contains(event.target))) set(false); else if (!event) glass.classList.remove("on"); };
  });
  if (close.length) {
    addEventListener("pointerdown", (event) => close.forEach((shut) => shut(event)));
    addEventListener("scroll", () => close.forEach((shut) => shut()), { passive: true, capture: true }); // the glass stands still on the screen, the photo does not
  }

  /* ---- pause motion: the cloth stands still, as with reduced motion ---- */
  const pause = $(".pause");
  const showPause = () => { if (pause) $("span", pause).textContent = root.classList.contains("still") ? "Play motion" : "Pause motion"; };
  pause?.addEventListener("click", () => {
    tab("corele_still", root.classList.toggle("still") ? "1" : "0");
    showPause();
    document.dispatchEvent(new Event("corele:motion"));
  });
  showPause();

  /* ---- arriving. A prerendered or background page counts when it is really seen ---- */
  const early = ["color", "product-size"].map((name) => $(`input[name="${name}"]:checked`)); // picked before this script ran
  function arrive() {
    if (document.visibilityState !== "visible") return;
    document.removeEventListener("visibilitychange", arrive);
    if (once("corele_seen")) send("view");
    if (window.corele.fresh) send("pick_color"); // by a color card
    if (early[0]) pickColor(early[0].dataset.key);
  }
  if (early[1]) pickSize(early[1].value);
  document.addEventListener("visibilitychange", arrive);
  arrive();
  show();
  recall();
  showOrder();
  addEventListener("pageshow", (event) => { // the back button brings back an old page
    if (!event.persisted) return;
    if (colors[tab("corele_color")]) chosen = tab("corele_color");
    size = tab("corele_size") ?? size;
    if (tab("corele_lines") != null) lines = stored(tab("corele_lines"));
    recall();
    step = "pick";
    dialog.close();
    show();
    showOrder();
  });

  /* ---- Meta Pixel: last, when the address no longer names a color. No automatic events: they would read buttons and fields ---- */
  if (pixel && !navigator.globalPrivacyControl && from.source !== "test") {
    const fbq = window.fbq = window._fbq = function () { fbq.callMethod ? fbq.callMethod(...arguments) : fbq.queue.push(arguments); };
    Object.assign(fbq, { push: fbq, loaded: true, version: "2.0", queue: [] });
    document.head.append(Object.assign(document.createElement("script"), { async: true, src: "https://connect.facebook.net/en_US/fbevents.js" }));
    fbq("set", "autoConfig", false, pixel);
    fbq("init", pixel);
    fbq("track", "PageView");
  }
})();
