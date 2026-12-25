/* The preview's app.js without its bag, SKUs and draft notes, plus the reservation form and the events that measure demand. */
(() => {
  "use strict";
  const root = document.documentElement;
  const $ = (selector, from = document) => from.querySelector(selector);
  const $$ = (selector, from = document) => [...from.querySelectorAll(selector)];
  const { colors, endpoint, pixel } = JSON.parse($("#product-data").textContent);
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const { tab, visitor } = window.corele; // tab(name) reads, tab(name, value) writes; undefined where storage is blocked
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
  const displayed = root.dataset.color, count = $("#r-qty");
  let chosen = window.corele.chosen, size = tab("corele_size") || "";

  const message = (event) => JSON.stringify({
    v: 2, id, event, page: document.body.className.replace("page-", ""), color: colors[chosen] || "", shown_color: colors[window.corele.shown],
    size, qty: Number(count.value), website: "", ...from,
  });
  function send(event) {
    const body = new Blob([message(event)], { type: "text/plain;charset=utf-8" });
    try {
      if (!navigator.sendBeacon?.(endpoint, body)) fetch(endpoint, { method: "POST", body, keepalive: true, credentials: "omit" }).catch(() => {});
    } catch { /* counting never gets in the way */ }
  }

  function show() {
    root.dataset.color = chosen || displayed;
    $$('input[name$="color"]').forEach((input) => { input.checked = input.dataset.key === chosen; });
    $$(".sizes input").forEach((input) => { input.checked = input.value === size; });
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

  /* ---- the reservation form ---- */
  const dialog = $("#early"), back = $("#early-back"), details = $('[data-step="details"]'), told = $("#details-message"), join = $(".button", details);
  let step = "pick", trail = [], sending = false, joined = tab("corele_done"); // what was reserved, as a sentence, once it is in

  function showJoined() {
    if (!joined) return;
    root.classList.add("joined");
    $$("[data-join]").forEach((button) => { button.textContent = "Reserved"; });
    if ($("#add-note")) $("#add-note").hidden = true;
    $("#early-pick").textContent = joined;
  }

  function go(next) {
    step = next;
    if (next === "done") trail = [];
    $$("[data-step]", dialog).forEach((el) => { el.hidden = el.dataset.step !== next; });
    back.hidden = !trail.length;
    const number = { pick: 1, details: 2 }[next];
    $("#early-step").textContent = number ? `Step ${number} of 2` : "";
    dialog.scrollTop = 0;
    $(`[data-step="${next}"] h2`, dialog).focus();
  }
  const forward = (next) => { trail.push(step); go(next); };

  $$("[data-join]").forEach((button) => button.addEventListener("click", () => {
    dialog.showModal();
    go(joined ? "done" : step);
    if (once("corele_opened")) send("open_form");
  }));
  back.addEventListener("click", () => { if (!sending) go(trail.pop()); });
  dialog.addEventListener("click", (event) => {
    if (event.target !== dialog) return; // the backdrop, or the panel's own empty space
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  });

  $('[data-step="pick"]').addEventListener("submit", (event) => {
    event.preventDefault();
    $("#form-color-message").textContent = chosen ? "" : "Choose a color.";
    $("#form-size-message").textContent = size ? "" : "Choose a size.";
    if (chosen && size) return forward("details");
    $(chosen ? '[name="form-size"]' : '[name="form-color"]', dialog).focus();
  });

  // the same rules as in Code.gs
  const plain = (min, max) => new RegExp(`^[^\\u0000-\\u001f<>]{${min},${max}}$`);
  const rules = {
    name: [plain(2, 80), "Enter your full name."],
    phone: [/^(?=(?:\D*\d){7})[0-9+().\- ]{7,20}$/, "Enter a phone number we can reach you on."],
    email: [/^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:".]{2,}$/, "Enter a full email address, like name@example.com."],
    address: [plain(4, 120), "Enter your street address."],
    city: [plain(2, 60), "Enter your city."],
    state: [plain(2, 30), "Enter your state."],
    zip: [/^\d{5}(-\d{4})?$/, "Enter a 5-digit ZIP code."],
    note: [plain(0, 300), "Please leave < and > out of the note."],
  };
  function complain(words, field) { // said right under the field it is about
    told.textContent = words;
    if (field === join) join.before(told); else field.after(told);
    $$("[aria-invalid]", details).forEach((input) => input.removeAttribute("aria-invalid"));
    if (field !== join) field.setAttribute("aria-invalid", "true");
    field.focus();
  }
  details.addEventListener("input", ({ target }) => { told.textContent = ""; target.removeAttribute("aria-invalid"); });
  details.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (sending) return;
    const typed = {};
    for (const [name, [rule, words]] of Object.entries(rules)) {
      const input = details.elements.namedItem(name);
      if (!rule.test(typed[name] = input.value.trim())) return complain(words, input);
    }
    told.textContent = "";
    sending = join.disabled = back.disabled = true;
    join.textContent = "Sending…";
    const late = new AbortController(), timer = setTimeout(() => late.abort(), 20000);
    let answer;
    try {
      const body = JSON.stringify({ ...JSON.parse(message("submit")), ...typed, website: details.elements.namedItem("hp_x").value });
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body, credentials: "omit", signal: late.signal });
      answer = await response.json();
    } catch { /* no network, too late, or not JSON */ }
    clearTimeout(timer);
    sending = join.disabled = back.disabled = false;
    join.textContent = "Reserve yours";
    if (answer?.ok === true) {
      joined = `Your reservation: ${count.value} × ${colors[chosen]}, size ${size}.`;
      tab("corele_done", joined);
      details.reset(); // what was typed does not stay in the page
      showJoined();
      window.fbq?.("track", "Lead");
      return go("done");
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
    const seen = new IntersectionObserver((entries) => entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      count.textContent = `${views.indexOf(entry.target) + 1} / ${views.length}`;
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
  showJoined();
  addEventListener("pageshow", (event) => { // the back button brings back an old page
    if (!event.persisted) return;
    if (colors[tab("corele_color")]) chosen = tab("corele_color");
    size = tab("corele_size") ?? size;
    joined = tab("corele_done") ?? joined;
    step = "pick";
    trail = [];
    dialog.close();
    show();
    showJoined();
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
