// Animations for the whole website: button press, sliding tab highlight, counting numbers, growing bars,
// spotlight on cards, cards that grow into their window, the plus button, and the Undo bar.
// It knows nothing about shops or bills; app.js calls window.cftMotion where it needs it.
// These run even when the animation effects of Windows are switched off, because that is what was asked for.
window.cftMotion = (() => {
  "use strict";

  const GLIDE = "cubic-bezier(0.32, 0.72, 0, 1)";
  const SPRING = "cubic-bezier(0.3, 1.5, 0.45, 1)";
  const px = (box) => Object.fromEntries(Object.entries(box).map(([key, value]) => [key, `${value}px`]));
  const make = (className, html = "") => {
    const el = document.createElement("span");
    el.className = className;
    el.innerHTML = html;
    return el;
  };

  // --- Button press ---
  const PRESSABLE = "button, [role=button], .dash-row";

  function spreadInk(el, event) {
    const box = el.getBoundingClientRect();
    const look = getComputedStyle(el);
    // The ink lies over the button instead of inside it, so a button that is drawn again is no problem.
    const layer = make("press-ink", "<i></i>");
    Object.assign(layer.style, px({ left: box.left, top: box.top, width: box.width, height: box.height }));
    layer.style.borderRadius = look.borderRadius;
    layer.style.color = look.color;
    const ink = layer.firstChild;
    Object.assign(ink.style, px({ left: event.clientX - box.left, top: event.clientY - box.top }));
    document.body.append(layer);
    const full = `scale(${(2.3 * Math.max(box.width, box.height)) / 20})`;
    ink.animate(
      [
        { transform: "scale(0)", opacity: 0.22 },
        { transform: full, opacity: 0.1, offset: 0.6 },
        { transform: full, opacity: 0 },
      ],
      { duration: 520, easing: "ease-out", fill: "forwards" }
    );
    setTimeout(() => layer.remove(), 520);
  }

  document.addEventListener(
    "pointerdown",
    (event) => {
      const el = event.target.closest?.(PRESSABLE);
      if (!el || el.disabled || event.button > 0) return;
      const isBig = el.offsetWidth > 240;
      const small = isBig ? 0.98 : 0.93;
      const press = el.animate([{ scale: 1 }, { scale: small }], { duration: 110, easing: "ease-out", fill: "forwards" });
      if (!isBig && !el.matches(".nav-tab")) spreadInk(el, event);
      const release = () => {
        ["pointerup", "pointercancel"].forEach((type) => removeEventListener(type, release, true));
        press.cancel();
        el.animate([{ scale: small }, { scale: isBig ? 1.005 : 1.03, offset: 0.5 }, { scale: 1 }], {
          duration: 300,
          easing: "ease-out",
        });
      };
      ["pointerup", "pointercancel"].forEach((type) => addEventListener(type, release, true));
    },
    true
  );

  // --- Tab indicator: the highlight slides from the old choice to the new one ---
  const TAB_GROUPS = {
    ".exec-sidebar-nav": ".nav-tab.active",
    ".desk-seg": '[aria-pressed="true"]',
    ".money-range": '[aria-pressed="true"]',
    ".desk-tabs": '[aria-selected="true"]',
    ".access-tabs": '[aria-selected="true"]',
    ".access-role-tabs": '[aria-selected="true"]',
    ".bw-seg": '[aria-selected="true"]',
  };

  function watchTabs(group, chosen) {
    const pill = make("tab-pill");
    pill.setAttribute("aria-hidden", "true");
    let last = null;

    const place = (slides) => {
      const tab = group.querySelector(chosen);
      if (!tab || !tab.offsetWidth) {
        pill.remove();
        group.classList.remove("has-tab-pill");
        last = null;
        return;
      }
      group.classList.add("tab-group");
      if (pill.parentElement !== group) group.append(pill);

      // The pill takes over the look that the stylesheet gives to the chosen tab.
      group.classList.remove("has-tab-pill");
      const transition = tab.style.transition;
      tab.style.transition = "none";
      const { background, boxShadow, borderRadius } = getComputedStyle(tab);
      Object.assign(pill.style, { background, boxShadow, borderRadius });
      group.querySelectorAll(".is-on-pill").forEach((el) => el !== tab && el.classList.remove("is-on-pill"));
      tab.classList.add("is-on-pill");
      group.classList.add("has-tab-pill");
      void tab.offsetWidth;
      tab.style.transition = transition;

      const to = { left: tab.offsetLeft, top: tab.offsetTop, width: tab.offsetWidth, height: tab.offsetHeight };
      const from = last;
      last = to;
      Object.assign(pill.style, px(to));
      if (!slides || !from || (from.left === to.left && from.top === to.top)) return;

      // Halfway it is stretched over both tabs, so the eye can follow it.
      const left = Math.min(from.left, to.left);
      const top = Math.min(from.top, to.top);
      const reach = {
        left,
        top,
        width: Math.max(from.left + from.width, to.left + to.width) - left,
        height: Math.max(from.top + from.height, to.top + to.height) - top,
      };
      const part = (key, share) => from[key] + (reach[key] - from[key]) * share;
      const middle = { left: part("left", 0.7), top: part("top", 0.7), width: part("width", 0.7), height: part("height", 0.7) };
      if (to.left > from.left) middle.left = from.left + (to.left - from.left) * 0.3;
      if (to.top > from.top) middle.top = from.top + (to.top - from.top) * 0.3;
      pill.animate(
        [
          { ...px(from), easing: "cubic-bezier(0.5, 0, 0.8, 0.6)" },
          { ...px(middle), offset: 0.35, easing: SPRING },
          px(to),
        ],
        { duration: 440 }
      );
    };

    const changes = new MutationObserver(() => {
      place(true);
      changes.takeRecords();
    });
    changes.observe(group, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["class", "aria-pressed", "aria-selected"],
    });
    // Shown for the first time, or another width.
    new ResizeObserver(() => {
      place(false);
      changes.takeRecords();
    }).observe(group);
  }

  Object.entries(TAB_GROUPS).forEach(([group, chosen]) =>
    document.querySelectorAll(group).forEach((el) => watchTabs(el, chosen))
  );

  // --- Numbers that count up ---
  const shownNumbers = new Map();
  const COUNT_MS = 1000;
  const countPace = (time) => 1 - (1 - time) ** 4;
  // A number with anything before or after it: ₹7,692.50, + ₹0.00, 66%.
  const NUMBER = /^(\D*)(\d[\d,]*(?:\.(\d+))?)(\D*)$/;

  // Moves one value from what it showed before to its new value; a value shown for the first time starts at 0.
  // begin() decides when it runs, so that a card can wait until it is on the screen.
  function glide(el, key, target, paint, { fromZero = false, begin = (run) => run() } = {}) {
    const start = fromZero ? 0 : (shownNumbers.get(key) ?? 0);
    shownNumbers.set(key, start);
    if (start === target) return;
    const turn = (el.glideTurn = (el.glideTurn || 0) + 1);
    const show = (time) => {
      const value = time === 1 ? target : start + (target - start) * countPace(time);
      shownNumbers.set(key, value);
      paint(value, time === 1);
    };
    show(0);
    begin(() => {
      const startedAt = performance.now();
      const step = (now) => {
        if (!el.isConnected || el.glideTurn !== turn) return;
        const time = Math.min(1, Math.max(0, now - startedAt) / COUNT_MS);
        show(time);
        if (time < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }

  // Every number in the box counts up to what is written there.
  function countUp(box, how = {}) {
    box.querySelectorAll("[data-dash-view], [data-count]").forEach((item) => {
      const el = item.dataset.count ? item : item.querySelector(".dash-money");
      const finalHtml = el?.dataset.finalHtml || el?.innerHTML || "";
      if (el?.dataset.finalHtml) el.innerHTML = finalHtml;
      const parts = el?.textContent.trim().match(NUMBER);
      if (!parts) return;
      const [, before, number, digits = "", after] = parts;
      const decimals = digits.length;
      const hasPaise = Boolean(el.querySelector(".dash-paise"));
      // The place for the final number is kept, so that nothing beside it moves.
      const width = item.dataset.count ? el.getBoundingClientRect().width : 0;
      const paint = (value, isLast) => {
        el.classList.toggle("is-counting", !isLast);
        el.style.minWidth = isLast || !width ? "" : `${width}px`;
        if (isLast) {
          el.innerHTML = finalHtml;
          delete el.dataset.finalHtml;
          return;
        }
        el.dataset.finalHtml = finalHtml;
        const [whole, paise] = value
          .toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
          .split(".");
        const end = paise ? (hasPaise ? `<span class="dash-paise">.${paise}</span>` : `.${paise}`) : "";
        el.innerHTML = `${before}${whole}${end}${after}`;
      };
      glide(el, item.dataset.count || item.dataset.dashView, Number(number.replace(/,/g, "")), paint, how);
    });
  }

  // --- Cards: numbers count, rings and lines fill, when the card comes on the screen ---
  // A card has data-card="its shop". A ring or a line in it has data-part="what it shows" and data-value.
  const PARTS = {
    ring: (el, value) => el.setAttribute("stroke-dasharray", `${value} 100`),
    line: (el, value) => (el.style.width = `${value}%`),
  };

  // A card that was in the box before moves only what has changed. isFresh starts all of them from 0.
  function playCards(box, { isFresh = false } = {}) {
    const known = isFresh ? new Set() : box.playedCards || new Set();
    const cards = [...box.querySelectorAll("[data-card]")];
    box.playedCards = new Set(cards.map((card) => card.dataset.card));
    box.cardWatch?.disconnect();
    const waiting = new Map();
    let place = 0;
    cards.forEach((card) => {
      const isNew = !known.has(card.dataset.card);
      const begin = (run) => waiting.set(card, [...(waiting.get(card) || []), run]);
      const parts = card.querySelectorAll("[data-part]");
      countUp(card, { fromZero: isNew, begin });
      parts.forEach((el) => {
        const { part, value } = el.dataset;
        glide(el, `${box.id}/${card.dataset.card}/${part}`, Number(value), (now) => PARTS[part](el, now), { fromZero: isNew, begin });
      });
      // A card without any number comes up softly instead.
      if (!isNew || parts.length || card.querySelector("[data-count]")) return;
      card.animate([{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "none" }], {
        duration: 420,
        delay: 40 * place++,
        easing: GLIDE,
        fill: "backwards",
      });
    });
    if (!waiting.size) return;
    box.cardWatch = new IntersectionObserver(
      (entries, watch) =>
        entries.forEach(({ target, isIntersecting }) => {
          if (!isIntersecting) return;
          watch.unobserve(target);
          waiting.get(target).forEach((run) => run());
        }),
      { threshold: 0.2 }
    );
    waiting.forEach((_, card) => box.cardWatch.observe(card));
  }

  // --- Bars of a graph: they grow from the bottom, one after the other, and then fill ---
  // A bar has data-bar="name", its filled part data-bar="name of its own" inside it. Heights are in percent.
  // They wait until the graph is on the screen, because it stands further down the page.
  const inView = new WeakSet();
  const barWatch = new IntersectionObserver(
    (entries) =>
      entries.forEach(({ target, intersectionRatio }) => {
        if (intersectionRatio < 0.3) return inView.delete(target);
        inView.add(target);
        target.querySelectorAll("[data-bar]").forEach((el) => el.growing?.run.play());
      }),
    { threshold: [0, 0.3] }
  );

  function growBar(el, frames, timing, time = 0) {
    const run = el.animate(frames, { ...timing, fill: "backwards" });
    run.currentTime = time;
    if (!inView.has(el.closest("[data-bars]"))) run.pause();
    el.growing = { run, frames, timing };
    run.onfinish = () => (el.growing = null);
  }

  // draw() puts the new bars in the box. A bar that was there before moves from its old height to the new one.
  function growBars(box, draw = () => {}, { fromZero = false } = {}) {
    const before = new Map();
    box.querySelectorAll("[data-bar]").forEach((el) => {
      const whole = el.parentElement.getBoundingClientRect().height;
      const height = whole ? `${(el.getBoundingClientRect().height / whole) * 100}%` : "0%";
      if (!fromZero) before.set(el.dataset.bar, { height, goal: el.style.height, growing: el.growing });
    });
    draw();
    barWatch.observe(box);
    const bars = [...box.querySelectorAll("[data-bar]")];
    const step = Math.min(45, 700 / bars.length);
    let place = -1;
    bars.forEach((el) => {
      const isFill = "bar" in el.parentElement.dataset;
      if (!isFill) place += 1;
      const goal = el.style.height;
      const old = before.get(el.dataset.bar);
      el.growing?.run.cancel();
      if (old?.goal === goal) {
        // Drawn again with the same amount: a bar that is still growing goes on from where it was.
        if (old.growing) growBar(el, old.growing.frames, old.growing.timing, old.growing.run.currentTime);
        return;
      }
      growBar(
        el,
        [{ height: old?.height || "0%", minHeight: old ? "4px" : "0px" }, { height: goal, minHeight: "4px" }],
        old
          ? { duration: 700, easing: GLIDE }
          : isFill
            ? { duration: 800, delay: place * step + 300, easing: GLIDE }
            : { duration: 650, delay: place * step, easing: "cubic-bezier(0.3, 1.3, 0.5, 1)" }
      );
    });
  }

  // --- Spotlight: a soft light follows the mouse on the card under it ---
  const LIT_CARDS =
    ".dash-box, .dash-shop-card, .shop-card-plain, .dash-row, .shop-tile, .eb-dial-card, .collect-card, .bill-card, .settle-row, .shop-line, " +
    "#history-rows tr[data-card], #enquiry-rows > button, #approval-list button, .money-row:not(.money-row-head), .access-user:not(.is-head), [data-spotlight]";
  let litCard = null;

  // A table row can only hold cells, so there the light lies in the first cell and still covers the whole row.
  const lightPlace = (card) => (card.tagName === "TR" ? card.cells[0] : card);
  const addLight = (card) => lightPlace(card).append(make("spot"), make("spot-edge"));

  function dimCard() {
    if (!litCard) return;
    litCard.classList.remove("is-lit");
    const parts = [...lightPlace(litCard).querySelectorAll(":scope > .spot, :scope > .spot-edge")];
    setTimeout(() => parts.forEach((part) => part.remove()), 250);
    litCard = null;
  }

  document.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse") return;
    const card = event.target.closest?.(LIT_CARDS) || null;
    if (card !== litCard) {
      dimCard();
      litCard = card;
      if (card) {
        card.classList.add("has-spot");
        addLight(card);
        void card.offsetWidth;
        card.classList.add("is-lit");
      }
    }
    if (!card) return;
    // A card that was drawn again under a still mouse has lost its light.
    if (!lightPlace(card).querySelector(":scope > .spot")) addLight(card);
    const box = card.getBoundingClientRect();
    card.style.setProperty("--spot-x", `${event.clientX - box.left}px`);
    card.style.setProperty("--spot-y", `${event.clientY - box.top}px`);
  });
  document.documentElement.addEventListener("pointerleave", dimCard);

  // --- Expanding card: the clicked card grows into its window, and goes back when the window closes ---
  const GROWING =
    ".shop-tile, .eb-dial-card, .collect-card, .bill-card, .dash-shop-card, .dash-row, .settle-row, .shop-line, #tab-enquiries tbody tr, .money-row, [data-open-enquiry], .plus-action";
  const GROW_MS = 480;
  const SHRINK_MS = 380;
  let clicked = null;
  const openWindows = new Map();

  const rememberClick = (event) => {
    const el = event.target.closest?.(GROWING);
    clicked = el ? { el, at: Date.now() } : null;
  };
  document.addEventListener("click", rememberClick, true);
  document.addEventListener("keydown", (event) => (event.key === "Enter" || event.key === " ") && rememberClick(event), true);

  const getPanel = (win) =>
    win.querySelector(".modal-card") || [...win.children].find((el) => !el.classList.contains("modal-backdrop"));
  const boxOf = ({ left, top, width, height }) => px({ left, top, width, height });
  const insetOf = (small, big, radius) =>
    `inset(${small.top - big.top}px ${big.right - small.right}px ${big.bottom - small.bottom}px ${small.left - big.left}px round ${radius})`;

  // A white sheet behind the window; the look of the card fades out (or in) on it.
  function makeSheet(win, source, card) {
    const sheet = document.createElement("div");
    sheet.className = "grow-sheet";
    sheet.setAttribute("aria-hidden", "true");
    let copy = null;
    if (source.tagName !== "TR") {
      copy = source.cloneNode(true);
      copy.removeAttribute("id");
      copy.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
      copy.querySelectorAll(".spot, .spot-edge").forEach((el) => el.remove());
      copy.inert = true;
      Object.assign(copy.style, px({ width: card.width, height: card.height }));
      Object.assign(copy.style, { boxSizing: "border-box", visibility: "visible", transform: "none", transition: "none" });
      sheet.append(copy);
    }
    const backdrop = win.querySelector(".modal-backdrop");
    if (backdrop) backdrop.after(sheet);
    else win.prepend(sheet);
    // Between the grey layer and the window.
    sheet.style.zIndex = (Number(getComputedStyle(backdrop || win).zIndex) || 0) + 1;
    return { sheet, copy, backdrop };
  }

  function stopWindow(entry) {
    entry.animations.forEach((animation) => animation.cancel());
    entry.animations = [];
    entry.sheet?.remove();
    clearTimeout(entry.timer);
  }

  const holderOf = (win, panel) => (panel.parentElement === win ? panel : panel.parentElement);

  // Lifts the window over the white sheet while both are on the screen.
  function liftHolder(entry, holder, zIndex) {
    entry.holder = holder;
    entry.holderStyle = holder.getAttribute("style");
    if (getComputedStyle(holder).position === "static") holder.style.position = "relative";
    holder.style.zIndex = zIndex;
  }
  function lowerHolder(entry) {
    if (!entry.holder) return;
    if (entry.holderStyle === null) entry.holder.removeAttribute("style");
    else entry.holder.setAttribute("style", entry.holderStyle);
    entry.holder = null;
  }

  function growWindow(win, source) {
    const panel = getPanel(win);
    const card = source.getBoundingClientRect();
    if (!panel || !card.width) return;
    panel.getAnimations().forEach((animation) => animation.cancel());
    const box = panel.getBoundingClientRect();
    const radius = getComputedStyle(panel).borderRadius;
    const cardRadius = source.tagName === "TR" ? "8px" : getComputedStyle(source).borderRadius;
    const isCard = !source.matches(".plus-action, tr");
    const entry = { source, isCard, radius, cardRadius, animations: [], display: getComputedStyle(win).display };
    const { sheet, copy, backdrop } = makeSheet(win, source, card);
    entry.sheet = sheet;
    liftHolder(entry, holderOf(win, panel), Number(sheet.style.zIndex) + 1);

    const timing = { duration: GROW_MS, easing: GLIDE, fill: "both" };
    const play = (el, frames, options = timing) => entry.animations.push(el.animate(frames, options));
    play(sheet, [
      { ...boxOf(card), borderRadius: cardRadius },
      { ...boxOf(box), borderRadius: radius },
    ]);
    if (copy) play(copy, [{ opacity: 1 }, { opacity: 0, offset: 0.35 }, { opacity: 0 }], { duration: GROW_MS, fill: "both" });
    play(panel, [{ clipPath: insetOf(card, box, cardRadius) }, { clipPath: `inset(0px 0px 0px 0px round ${radius})` }]);
    play(panel, [{ opacity: 0 }, { opacity: 0, offset: 0.15 }, { opacity: 1, offset: 0.6 }, { opacity: 1 }], {
      duration: GROW_MS,
      fill: "both",
    });
    [...entry.holder.children]
      .filter((el) => el !== panel && entry.holder !== panel)
      .forEach((el) => play(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: GROW_MS - 140, fill: "both" }));
    if (backdrop) play(backdrop, [{ opacity: 0 }, { opacity: 1 }], { duration: GROW_MS * 0.7, fill: "both" });
    if (isCard) source.style.visibility = "hidden";

    // Afterwards the window is exactly as it is without the animation.
    entry.timer = setTimeout(() => {
      stopWindow(entry);
      lowerHolder(entry);
    }, GROW_MS + 40);
    openWindows.set(win, entry);
  }

  // The list may have been drawn again while the window was open: find the same card in the new list.
  function findSource({ source }) {
    if (source.isConnected) return source;
    const key = ["data-shop-id", "data-quick-shop-id", "data-collect-shop", "data-settlement", "data-money-row", "data-open-enquiry"].find((name) =>
      source.hasAttribute(name)
    );
    if (!key) return null;
    const kind = source.classList[0] ? `.${source.classList[0]}` : "";
    return document.querySelector(`${kind}[${key}="${CSS.escape(source.getAttribute(key))}"]`);
  }

  function shrinkWindow(win, entry) {
    const { isCard, radius, cardRadius, display } = entry;
    stopWindow(entry);
    lowerHolder(entry);
    entry.source.style.visibility = "";
    openWindows.delete(win);
    const source = findSource(entry);
    const panel = getPanel(win);
    const card = source?.getBoundingClientRect();
    const isOnScreen = card?.width && card.bottom > 0 && card.top < innerHeight;
    if (!isCard || !isOnScreen || entry.isGone) return;

    // The window is already closed for the app; it only stays visible until it has shrunk.
    win.style.setProperty("display", display, "important");
    win.style.pointerEvents = "none";
    const box = panel.getBoundingClientRect();
    const { sheet, copy, backdrop } = makeSheet(win, source, card);
    entry.sheet = sheet;
    liftHolder(entry, holderOf(win, panel), Number(sheet.style.zIndex) + 1);
    source.style.visibility = "hidden";
    const timing = { duration: SHRINK_MS, easing: GLIDE, fill: "both" };
    const play = (el, frames, options = timing) => entry.animations.push(el.animate(frames, options));
    play(sheet, [
      { ...boxOf(box), borderRadius: radius },
      { ...boxOf(card), borderRadius: cardRadius },
    ]);
    if (copy) play(copy, [{ opacity: 0 }, { opacity: 0, offset: 0.3 }, { opacity: 1, offset: 0.75 }, { opacity: 1 }], { duration: SHRINK_MS, fill: "both" });
    play(panel, [{ clipPath: `inset(0px 0px 0px 0px round ${radius})` }, { clipPath: insetOf(card, box, cardRadius) }]);
    play(panel, [{ opacity: 1 }, { opacity: 0, offset: 0.45 }, { opacity: 0 }], { duration: SHRINK_MS, fill: "both" });
    [...entry.holder.children]
      .filter((el) => el !== panel && entry.holder !== panel)
      .forEach((el) => play(el, [{ opacity: 1 }, { opacity: 0 }], { duration: 110, fill: "both" }));
    if (backdrop) play(backdrop, [{ opacity: 1 }, { opacity: 0 }], { duration: SHRINK_MS, fill: "both" });

    entry.finish = () => {
      stopWindow(entry);
      lowerHolder(entry);
      win.style.removeProperty("display");
      win.style.pointerEvents = "";
      source.style.visibility = "";
      closingWindows.delete(win);
    };
    closingWindows.set(win, entry);
    entry.timer = setTimeout(entry.finish, SHRINK_MS + 10);
  }
  const closingWindows = new Map();

  // --- Zoom: a window marked with data-open="zoom" moves as one finished picture out of the clicked card and back into it.
  // Only transform and opacity change, so the browser does not have to draw the window again for every frame.
  const ZOOM_IN = { duration: 440, easing: "cubic-bezier(0.3, 0.1, 0.1, 1)", fill: "both" };
  const ZOOM_OUT = { duration: 340, easing: "cubic-bezier(0.4, 0, 0.15, 1)", fill: "both" };
  const isZoom = (win) => win.dataset.open === "zoom";

  function zoomWindow(win, source, isOpening) {
    const panel = getPanel(win);
    const holder = holderOf(win, panel);
    // On a phone the buttons are fixed to the screen, so there they do not travel with the window.
    const beside = holder === panel ? [] : [...holder.children].filter((el) => el !== panel);
    const isApart = beside.some((el) => getComputedStyle(el).position === "fixed");
    const mover = isApart ? panel : holder;
    const box = panel.getBoundingClientRect();
    const whole = mover.getBoundingClientRect();
    const card = source?.getBoundingClientRect();
    const isOnScreen = card?.width && card.bottom > 0 && card.top < innerHeight;
    const middle = (rect) => [rect.left + rect.width / 2, rect.top + rect.height / 2];
    const [x, y] = middle(box);
    const [cardX, cardY] = isOnScreen ? middle(card) : [x, y];
    const small = isOnScreen ? Math.min(0.9, card.width / box.width) : 0.94;
    mover.style.transformOrigin = `${x - whole.left}px ${y - whole.top}px`;
    const away = { transform: `translate(${cardX - x}px, ${cardY - y}px) scale(${small})` };
    const home = { transform: "translate(0px, 0px) scale(1)" };
    const timing = isOpening ? ZOOM_IN : ZOOM_OUT;
    const fade = (el, duration, delay = 0) =>
      el.animate([{ opacity: isOpening ? 0 : 1 }, { opacity: isOpening ? 1 : 0 }], { duration, delay, easing: "ease-in-out", fill: "both" });
    const backdrop = win.querySelector(".modal-backdrop");
    const animations = [
      mover.animate(isOpening ? [away, home] : [home, away], timing),
      isOpening ? fade(mover, 120) : fade(mover, 130, 150),
    ];
    if (backdrop) animations.push(fade(backdrop, isOpening ? 300 : 280));
    if (isApart) beside.forEach((el) => animations.push(isOpening ? fade(el, 180, 220) : fade(el, 110)));
    return { animations, mover, duration: timing.duration };
  }

  function stopZoom(entry) {
    clearTimeout(entry.timer);
    entry.animations.forEach((animation) => animation.cancel());
    entry.mover.style.transformOrigin = "";
  }

  function zoomIn(win, source) {
    const entry = { source, ...zoomWindow(win, source, true) };
    entry.timer = setTimeout(() => stopZoom(entry), entry.duration + 40);
    openWindows.set(win, entry);
  }

  function zoomOut(win, entry) {
    stopZoom(entry);
    openWindows.delete(win);
    if (entry.isGone) return;
    // The window is already closed for the app; it only stays visible until it is back in its card.
    win.style.setProperty("display", "grid", "important");
    win.style.pointerEvents = "none";
    const closing = zoomWindow(win, entry.source && findSource(entry), false);
    closing.finish = () => {
      // Hidden first, so that nothing flashes when the animations end.
      win.style.removeProperty("display");
      win.style.pointerEvents = "";
      stopZoom(closing);
      closingWindows.delete(win);
    };
    closing.timer = setTimeout(closing.finish, closing.duration);
    closingWindows.set(win, closing);
  }

  // Called by openModal and closeModal. The work waits until the click is done, when the window has its content.
  function windowOpened(win) {
    closingWindows.get(win)?.finish();
    const from = clicked && Date.now() - clicked.at < 5000 && clicked.el.isConnected ? clicked.el : null;
    clicked = null;
    if (isZoom(win)) {
      queueMicrotask(() => {
        if (!win.classList.contains("hidden") && !openWindows.has(win)) zoomIn(win, from);
      });
      return;
    }
    if (!from) return;
    queueMicrotask(() => {
      if (!win.classList.contains("hidden") && !openWindows.has(win)) growWindow(win, from);
    });
  }
  function windowClosed(win) {
    const entry = openWindows.get(win);
    if (!entry) return;
    // A window that fell into the dustbin has nothing left to shrink.
    entry.isGone = getPanel(win).style.visibility === "hidden";
    queueMicrotask(() => {
      if (openWindows.get(win) === entry && win.classList.contains("hidden")) (isZoom(win) ? zoomOut : shrinkWindow)(win, entry);
    });
  }

  // --- The plus button ---
  function initPlusMenu() {
    const menu = document.getElementById("plus-menu");
    const button = document.getElementById("btn-plus");
    const setOpen = (isOpen, byMouse = false) => {
      menu.classList.toggle("is-open", isOpen);
      menu.classList.toggle("by-mouse", byMouse);
      button.setAttribute("aria-expanded", String(isOpen));
      button.setAttribute("aria-label", isOpen ? "Close" : "Add something new");
    };
    // A mouse on the plus shows the label, and a click then opens the window at once.
    // A finger or the keyboard opens the label first.
    let pointer = "";
    let leaving = 0;
    button.addEventListener("pointerdown", (event) => (pointer = event.pointerType));
    button.addEventListener("click", (event) => {
      if (event.detail && pointer === "mouse") menu.querySelector(".plus-action:not(.hidden)")?.click();
      else setOpen(!menu.classList.contains("is-open"));
    });
    menu.addEventListener("pointerenter", (event) => {
      if (event.pointerType !== "mouse") return;
      clearTimeout(leaving);
      setOpen(true, true);
    });
    // A short wait, so the mouse can cross the gap between the plus and its label.
    menu.addEventListener("pointerleave", (event) => {
      if (event.pointerType === "mouse") leaving = setTimeout(() => setOpen(false), 260);
    });
    menu.addEventListener("click", (event) => event.target.closest(".plus-action") && setTimeout(() => setOpen(false), 60));
    document.addEventListener("pointerdown", (event) => !menu.contains(event.target) && setOpen(false));
    menu.addEventListener("focusout", (event) => event.relatedTarget && !menu.contains(event.relatedTarget) && setOpen(false));
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !menu.classList.contains("is-open")) return;
      setOpen(false);
      button.focus();
    });
  }
  if (document.getElementById("plus-menu")) initPlusMenu();

  // --- Cards that move to their new places when one leaves or comes back ---
  function moveCards(selector, change) {
    const keyOf = (card) => card.dataset.shopId;
    const before = new Map([...document.querySelectorAll(selector)].map((card) => [keyOf(card), card.getBoundingClientRect()]));
    change();
    document.querySelectorAll(selector).forEach((card) => {
      const from = before.get(keyOf(card));
      const to = card.getBoundingClientRect();
      if (!to.width) return;
      const frames = from
        ? [{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` }, { transform: "none" }]
        : [{ opacity: 0, transform: "scale(0.8)" }, { opacity: 1, transform: "none" }];
      if (!from || from.left !== to.left || from.top !== to.top) card.animate(frames, { duration: 460, easing: GLIDE });
    });
  }

  // --- The Undo bar ---
  const icon = (path) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;

  // onUndo gives back the element that came back, so it can fly from the bar to its place.
  function showUndoBar({ label, seconds, onUndo, onEnd }) {
    const bar = document.createElement("div");
    bar.className = "undo-bar";
    bar.innerHTML = `
      <span class="undo-ring" aria-hidden="true"><svg viewBox="0 0 38 38"><circle cx="19" cy="19" r="16"/><circle class="undo-left" cx="19" cy="19" r="16" pathLength="100"/></svg><b>${seconds}</b></span>
      <span class="undo-text" role="status"></span>
      <button type="button" class="undo-button">${icon('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>')}Undo</button>`;
    const text = bar.querySelector(".undo-text");
    const number = bar.querySelector("b");
    const ring = bar.querySelector(".undo-left");
    const button = bar.querySelector(".undo-button");
    document.body.append(bar);
    text.textContent = `${label} deleted`;
    bar.animate([{ transform: "translateY(90px) scale(0.7)", opacity: 0 }, { transform: "none", opacity: 1 }], {
      duration: 460,
      easing: SPRING,
    });
    const countdown = ring.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: 100 }], {
      duration: seconds * 1000,
      fill: "forwards",
    });
    const endsAt = Date.now() + seconds * 1000;
    const ticker = setInterval(() => (number.textContent = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000))), 250);
    const timer = setTimeout(() => {
      stop();
      onEnd();
    }, seconds * 1000);
    const stop = () => {
      clearInterval(ticker);
      clearTimeout(timer);
      button.disabled = true;
    };
    const leave = () => {
      bar.animate([{ transform: "none", opacity: 1 }, { transform: "translateY(80px) scale(0.8)", opacity: 0 }], {
        duration: 240,
        easing: "ease-in",
        fill: "forwards",
      });
      setTimeout(() => bar.remove(), 240);
    };

    button.addEventListener("click", async () => {
      stop();
      button.querySelector("svg").animate([{ transform: "none" }, { transform: "rotate(-360deg)" }], { duration: 500, easing: GLIDE });
      const left = getComputedStyle(ring).strokeDashoffset;
      countdown.cancel();
      bar.classList.add("is-undone");
      ring.animate([{ strokeDashoffset: left }, { strokeDashoffset: 0 }], { duration: 400, easing: "ease-out" });
      number.innerHTML = icon('<path d="M5.5 12.5l4.5 4.5 9-10" pathLength="100" class="undo-tick"/>');
      const from = bar.getBoundingClientRect();
      const back = await onUndo();
      if (back?.isConnected && back.tagName !== "TR") {
        const to = back.getBoundingClientRect();
        const move = `translate(${from.left + from.width / 2 - to.left - to.width / 2}px, ${from.top + from.height / 2 - to.top - to.height / 2}px) scale(0.25)`;
        back.animate([{ transform: move, opacity: 0, zIndex: 5 }, { opacity: 1, offset: 0.3, zIndex: 5 }, { transform: "none", opacity: 1, zIndex: 5 }], {
          duration: 620,
          easing: "cubic-bezier(0.25, 1.25, 0.4, 1)",
        });
      } else if (back?.isConnected) {
        back.animate([{ opacity: 0, transform: "translateY(24px)" }, { opacity: 1, transform: "none" }], { duration: 420, easing: GLIDE });
      }
      setTimeout(() => {
        text.textContent = `${label} is back`;
        text.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 240 });
        const wide = bar.offsetWidth;
        button.remove();
        bar.animate([{ width: `${wide}px` }, { width: `${bar.offsetWidth}px` }], { duration: 300, easing: GLIDE });
      }, 380);
      setTimeout(leave, 2200);
    });

    // Used when the delete is sent before the time is over.
    return {
      close: () => {
        stop();
        leave();
      },
    };
  }

  // --- Mail button: it closes to a circle with the mail icon, a line turns around it while the mail is on its way,
  // then the circle becomes a tick and opens again as the normal button. ---
  const MAIL_MOVE_MS = 460;
  const MAIL_MOVE = "cubic-bezier(0.65, 0, 0.25, 1)";
  const POP = "cubic-bezier(0.34, 1.7, 0.5, 1)";

  // `status` is "sending", "sent" or "" for the normal button.
  function playMail(btn, status) {
    if (status && !btn.mailOrb) closeToCircle(btn);
    if (status === "sent") {
      // A button that was drawn again meanwhile is a circle at once.
      btn.querySelectorAll(".mail-orb *").forEach((el) =>
        el.getAnimations().forEach((run) => run.effect.getTiming().iterations === 1 && run.playState === "running" && run.finish())
      );
      showMailTick(btn);
    }
    if (!status && btn.mailOrb) openFromCircle(btn);
  }

  function closeToCircle(btn) {
    btn.querySelector(".mail-orb")?.remove();
    btn.classList.remove("is-mail-orb");
    const look = getComputedStyle(btn);
    const { offsetWidth: width, offsetHeight: height } = btn;
    const size = Math.max(height, 34);
    const icon = btn.querySelector(".mail-btn-letter").getBoundingClientRect();
    const box = btn.getBoundingClientRect();
    const zoom = box.width / width || 1;
    const orb = document.createElement("span");
    orb.className = "mail-orb";
    orb.setAttribute("aria-hidden", "true");
    orb.innerHTML = `<i class="mail-orb-face"><i></i><i></i></i>
      <svg class="mail-orb-ring" viewBox="0 0 40 40" fill="none"><circle cx="20" cy="20" r="18.5"/><circle cx="20" cy="20" r="18.5" pathLength="100"/></svg>
      <svg class="mail-orb-letter" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${btn.querySelector(".mail-btn-letter").innerHTML}</svg>
      <svg class="mail-orb-tick" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${btn.querySelector(".mail-btn-tick").innerHTML}</svg>`;
    orb.style.setProperty("--orb", `${size}px`);
    const face = orb.querySelector(".mail-orb-face");
    face.style.background = look.background;
    const label = btn.querySelector(".mail-btn-label, .mail-btn-icon + span");
    // Where the button starts and where the circle stands. The way back is the same way.
    const open = { left: "0px", top: "0px", width: `${width}px`, height: `${height}px`, borderRadius: look.borderRadius, boxShadow: look.boxShadow };
    const round = {
      left: `${(width - size) / 2}px`, top: `${(height - size) / 2}px`, width: `${size}px`, height: `${size}px`,
      borderRadius: `${size / 2}px`, boxShadow: "0 0 0 0 rgba(0, 0, 0, 0)",
    };
    const fromX = (icon.left + icon.width / 2 - (box.left + box.width / 2)) / zoom;
    btn.mailOrb = {
      orb, label, face: [open, round],
      letter: [{ transform: `translateX(${fromX}px) scale(${icon.width / zoom / (size * 0.48)})`, color: look.color }, { transform: "none", color: "#ffffff" }],
    };
    btn.append(orb);
    btn.classList.add("is-mail-orb");
    const how = { duration: MAIL_MOVE_MS, easing: MAIL_MOVE, fill: "both" };
    label?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: "both" });
    face.animate(btn.mailOrb.face, how);
    face.children[0].animate([{ opacity: 0 }, { opacity: 1 }], how);
    orb.querySelector(".mail-orb-letter").animate(btn.mailOrb.letter, how);
    const ring = orb.querySelector(".mail-orb-ring");
    ring.animate([{ opacity: 0, scale: 0.8 }, { opacity: 1, scale: 1 }], { duration: 260, delay: MAIL_MOVE_MS - 60, easing: GLIDE, fill: "both" });
    ring.animate([{ rotate: "-90deg" }, { rotate: "270deg" }], { duration: 850, iterations: Infinity });
  }

  function showMailTick({ mailOrb: { orb } }) {
    const done = getComputedStyle(orb.querySelector(".mail-orb-face > :last-child")).backgroundColor;
    const [ring, letter, tick] = ["ring", "letter", "tick"].map((name) => orb.querySelector(`.mail-orb-${name}`));
    // The line goes once around, the letter makes room for the tick.
    ring.children[1].animate([{ strokeDasharray: "28 100" }, { strokeDasharray: "100 100" }], { duration: 340, easing: "ease-in-out", fill: "both" });
    ring.children[1].animate([{ stroke: done }], { duration: 340, fill: "forwards" });
    ring.animate([{ opacity: 1, scale: 1 }, { opacity: 0, scale: 1.35 }], { duration: 480, delay: 340, easing: "ease-out", fill: "forwards" });
    orb.querySelector(".mail-orb-face > :last-child").animate([{ opacity: 0, transform: "scale(0)" }, { opacity: 1, transform: "scale(1)" }], { duration: 300, delay: 280, easing: GLIDE, fill: "both" });
    // One colour up to the edge.
    orb.querySelector(".mail-orb-face > :first-child").animate([{ background: done }], { duration: 1, delay: 580, fill: "forwards" });
    letter.animate([{ transform: "none", opacity: 1 }, { transform: "scale(0.3)", opacity: 0 }], { duration: 200, delay: 260, easing: "ease-in", fill: "forwards" });
    tick.animate([{ opacity: 0, transform: "scale(0.5)" }, { opacity: 1, transform: "scale(1)" }], { duration: 380, delay: 430, easing: POP, fill: "both" });
    tick.firstElementChild.animate([{ strokeDashoffset: 100 }, { strokeDashoffset: 0 }], { duration: 300, delay: 450, easing: "ease-out", fill: "both" });
  }

  function openFromCircle(btn) {
    const { orb, face, letter, label } = btn.mailOrb;
    btn.mailOrb = null;
    const how = { duration: MAIL_MOVE_MS, easing: MAIL_MOVE, fill: "both" };
    orb.querySelector(".mail-orb-ring").remove();
    const [first, last] = face;
    const box = orb.querySelector(".mail-orb-face");
    box.animate([last, first], how);
    [...box.children].forEach((layer) => {
      const { opacity } = getComputedStyle(layer);
      layer.animate([{ opacity, transform: "none" }, { opacity: 0, transform: "none" }], how);
    });
    orb.querySelector(".mail-orb-tick").animate([{ opacity: 0, transform: "scale(0.4)" }], { duration: 180, fill: "forwards" });
    const back = orb.querySelector(".mail-orb-letter").animate([{ ...letter[1], opacity: 0 }, { opacity: 0, offset: 0.25 }, { ...letter[0], opacity: 1 }], how);
    label?.getAnimations().forEach((run) => run.cancel());
    label?.animate([{ opacity: 0 }, { opacity: 0, offset: 0.55 }, { opacity: 1 }], { duration: MAIL_MOVE_MS });
    back.finished.finally(() => {
      orb.remove();
      if (!btn.mailOrb) btn.classList.remove("is-mail-orb");
    });
  }

  return { playMail, countUp, countPace, COUNT_MS, PARTS, playCards, growBars, windowOpened, windowClosed, moveCards, showUndoBar };
})();
