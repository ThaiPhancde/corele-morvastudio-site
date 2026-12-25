/* The preview's app.js without its bag, SKUs and draft notes, plus the early-list form and the events that measure demand. */
(() => {
  "use strict";
  const root = document.documentElement;
  const $ = (selector, from = document) => from.querySelector(selector);
  const $$ = (selector, from = document) => [...from.querySelectorAll(selector)];
  const { colors, endpoint, pixel } = JSON.parse($("#product-data").textContent);
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const storage = (kind) => ({
    get(name) { try { return window[kind].getItem(name); } catch { return null; } },
    set(name, value) { try { window[kind].setItem(name, value); } catch { /* blocked: the page keeps working */ } },
  });
  const tab = storage("sessionStorage"), visitor = storage("localStorage");
  const once = (name) => !visitor.get(name) && (visitor.set(name, "1"), true);

  /* ---- who came, and from where: fixed at the first visit. ?test=1 marks this browser as ours for good ---- */
  const query = new URLSearchParams(location.search);
  const utm = (name) => (query.get(`utm_${name}`) || "").slice(0, 100);
  let from;
  try { from = JSON.parse(visitor.get("corele_from")); } catch { /* unreadable: taken again */ }
  from ||= { source: utm("source") || "direct", campaign: utm("campaign"), content: utm("content") };
  if (query.get("test") === "1") from.source = "test";
  visitor.set("corele_from", JSON.stringify(from));
  // crypto.randomUUID is missing in Safari before 15.4
  const id = visitor.get("corele_id") || "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
  visitor.set("corele_id", id);

  /* ---- color and size: what the visitor picked. The color on display is not a choice until it is picked ---- */
  const displayed = root.dataset.color;
  let chosen = window.corele.chosen, size = tab.get("corele_size") || "", price = "";

  const message = (event) => JSON.stringify({
    v: 1, id, event, page: document.body.className.replace("page-", ""), color: colors[chosen] || "", shown_color: colors[window.corele.shown],
    size, price_answer: price, website: "", ...from,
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
    $("#bar-color").textContent = colors[chosen] || "Choose a color";
    $("#bar-size").textContent = size ? `Size ${size}` : "Choose a size";
  }
  function pickColor(key) {
    if (key === chosen) return;
    chosen = key;
    tab.set("corele_color", key);
    show(); // a CSS crossfade, not a view transition: that would swallow a tap on a size for its whole length
    send("pick_color");
  }
  function pickSize(value) {
    size = value;
    tab.set("corele_size", value);
    show();
  }
  document.addEventListener("change", ({ target }) => {
    if (target.type !== "radio") return;
    if (target.dataset.key) pickColor(target.dataset.key); else pickSize(target.value);
    const told = $(".size-message", target.closest(".field"));
    if (told) told.textContent = "";
  });

  /* ---- the early-list form ---- */
  const dialog = $("#early"), back = $("#early-back"), mail = $("#early-email"), told = $("#email-message"), join = $('[data-step="email"] .button');
  let step = "pick", trail = [], sending = false;

  function go(next) {
    step = next;
    if (next === "done" || next === "bye") trail = [];
    $$("[data-step]", dialog).forEach((el) => { el.hidden = el.dataset.step !== next; });
    back.hidden = !trail.length;
    $(".eyebrow", dialog).hidden = !!trail.length;
    dialog.scrollTop = 0;
    $(`[data-step="${next}"] h2`, dialog).focus();
  }
  const forward = (next) => { trail.push(step); go(next); };

  $$("[data-join]").forEach((button) => button.addEventListener("click", () => {
    dialog.showModal();
    go(tab.get("corele_done") ? "done" : step === "bye" ? "pick" : step);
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
    if (chosen && size) return forward("price");
    $(chosen ? '[name="form-size"]' : '[name="form-color"]', dialog).focus();
  });

  $$("[data-answer]").forEach((button) => button.addEventListener("click", (event) => {
    if (event.detail > 1) return; // the second click of a double click lands on the next question
    price = button.dataset.answer;
    send("answer_price");
    forward({ not_49: "lower", no: "bye" }[price] || "email");
  }));

  function complain(text, field) {
    told.textContent = text;
    mail.setAttribute("aria-invalid", field === mail);
    field.focus();
  }
  mail.addEventListener("input", () => { told.textContent = ""; mail.removeAttribute("aria-invalid"); });
  $('[data-step="email"]').addEventListener("submit", async (event) => {
    event.preventDefault();
    if (sending) return;
    const email = mail.value.trim();
    // the same rule as in Code.gs
    if (!/^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:".]{2,}$/.test(email)) return complain("Enter a full email address, like name@example.com.", mail);
    told.textContent = "";
    sending = join.disabled = back.disabled = true;
    join.textContent = "Sending…";
    const late = new AbortController(), timer = setTimeout(() => late.abort(), 15000);
    let answer;
    try {
      const body = JSON.stringify({ ...JSON.parse(message("submit")), email, website: event.target.elements.website.value });
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body, credentials: "omit", signal: late.signal });
      answer = await response.json();
    } catch { /* no network, too late, or not JSON */ }
    clearTimeout(timer);
    sending = join.disabled = back.disabled = false;
    join.textContent = "Join the early list";
    if (answer?.ok === true) {
      tab.set("corele_done", "1");
      window.fbq?.("track", "Lead");
      return go("done");
    }
    if (answer?.error === "email") return complain("Please check your email address.", mail);
    complain("We couldn’t confirm that it went through. Please try again.", join);
  });

  /* ---- from a card to the product page: the chosen card's top becomes the product's top. The way back is in the page's head ---- */
  $$(".card").forEach((card) => card.addEventListener("click", () => {
    $$(".card-top span").forEach((top) => { top.style.viewTransitionName = card.contains(top) ? "top" : ""; });
  }));
  if (/^#color=/.test(location.hash)) try { history.replaceState(null, "", location.pathname + location.search); } catch { /* a page opened as a file keeps its address */ }

  /* ---- product page: thumbnails and the phone's bottom bar ---- */
  const slides = $(".slides");
  if (slides) {
    const thumbs = $$(".thumbs button");
    const slideTo = (n) => slides.scrollTo({ left: $(`#view-${n}`).offsetLeft - slides.offsetLeft, behavior: calm.matches ? "auto" : "smooth" });
    thumbs.forEach((button) => button.addEventListener("click", () => slideTo(button.dataset.view)));
    const seen = new IntersectionObserver((entries) => entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      thumbs.forEach((button) => {
        if (entry.target.id === `view-${button.dataset.view}`) button.setAttribute("aria-current", "true");
        else button.removeAttribute("aria-current");
      });
    }), { root: slides, threshold: 0.6 });
    $$(".slide").forEach((slide) => seen.observe(slide));
    $("#buy").addEventListener("change", ({ target }) => { if (target.name === "color" && slides.scrollLeft > slides.clientWidth * 1.5) slideTo(1); });

    const bar = $("#buy-bar");
    // the tall margin makes "still below the screen" count as in view, so a jump past the button is noticed too
    new IntersectionObserver((entries) => { bar.hidden = entries.at(-1).isIntersecting; }, { rootMargin: "0px 0px 99999px 0px" }).observe($("#add"));
  }

  /* ---- pause motion: the cloth stands still, as with reduced motion ---- */
  const pause = $(".pause");
  const showPause = () => { if (pause) $("span", pause).textContent = root.classList.contains("still") ? "Play motion" : "Pause motion"; };
  pause?.addEventListener("click", () => {
    tab.set("corele_still", root.classList.toggle("still") ? "1" : "0");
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
  addEventListener("pageshow", (event) => { // the back button brings back an old page
    if (!event.persisted) return;
    if (colors[tab.get("corele_color")]) chosen = tab.get("corele_color");
    size = tab.get("corele_size") || "";
    show();
  });

  /* ---- Meta Pixel: last, when the address no longer names a color. No automatic events: they would read buttons and fields ---- */
  if (pixel && !navigator.globalPrivacyControl) {
    const fbq = window.fbq = window._fbq = function () { fbq.callMethod ? fbq.callMethod(...arguments) : fbq.queue.push(arguments); };
    Object.assign(fbq, { push: fbq, loaded: true, version: "2.0", queue: [] });
    document.head.append(Object.assign(document.createElement("script"), { async: true, src: "https://connect.facebook.net/en_US/fbevents.js" }));
    fbq("set", "autoConfig", false, pixel);
    fbq("init", pixel);
    fbq("track", "PageView");
  }
})();
