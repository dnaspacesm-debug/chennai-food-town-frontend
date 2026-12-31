// Liquid glass: bends what lies behind the side menu and behind the drop on the chosen name,
// and slides the drop to the next name. The colours are in glass.css.
// It runs even when the animation effects of Windows are switched off, like motion.js.
(() => {
  "use strict";

  const SVG = "http://www.w3.org/2000/svg";
  // Only Chrome, Edge and their relatives can bend a background. Others show the plain blur of glass.css.
  const CAN_BEND = /Chrom(e|ium)\//.test(navigator.userAgent);
  let lensCount = 0;

  // A picture that says for every point near a rounded edge how far the light moves (red: sideways, green: up and down).
  // It is drawn once in nine parts, so the glass can change its size without a new picture.
  function edgeParts(radius, bezel) {
    const cap = Math.ceil(Math.max(radius, bezel));
    const size = cap * 2 + 2;
    const half = size / 2;
    const outside = (x, y) => {
      const dx = Math.abs(x - half) - (half - radius);
      const dy = Math.abs(y - half) - (half - radius);
      return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - radius;
    };
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const paint = canvas.getContext("2d", { willReadFrequently: true });
    const image = paint.createImageData(size, size);
    for (let row = 0; row < size; row++) {
      for (let column = 0; column < size; column++) {
        const x = column + 0.5;
        const y = row + 0.5;
        const near = Math.min(1, Math.max(0, 1 + outside(x, y) / bezel));
        const bend = 1 - Math.sqrt(1 - near * near);
        const sx = outside(x + 0.5, y) - outside(x - 0.5, y);
        const sy = outside(x, y + 0.5) - outside(x, y - 0.5);
        const length = Math.hypot(sx, sy) || 1;
        image.data.set([128 - (127 * sx * bend) / length, 128 - (127 * sy * bend) / length, 128, 255], (row * size + column) * 4);
      }
    }
    paint.putImageData(image, 0, 0);

    const cut = (x, y, width, height) => {
      const part = document.createElement("canvas");
      part.width = width;
      part.height = height;
      part.getContext("2d").drawImage(canvas, -x, -y);
      return part.toDataURL();
    };
    const far = cap + 2;
    // The sides lie one pixel under the corners, so no line shows between them.
    return {
      cap,
      place: (w, h) => [
        [cap - 1, 0, w - 2 * cap + 2, cap],
        [cap - 1, h - cap, w - 2 * cap + 2, cap],
        [0, cap - 1, cap, h - 2 * cap + 2],
        [w - cap, cap - 1, cap, h - 2 * cap + 2],
        [0, 0, cap, cap],
        [w - cap, 0, cap, cap],
        [0, h - cap, cap, cap],
        [w - cap, h - cap, cap, cap],
      ],
      images: [
        cut(cap, 0, 1, cap),
        cut(cap, far, 1, cap),
        cut(0, cap, cap, 1),
        cut(far, cap, cap, 1),
        cut(0, 0, cap, cap),
        cut(far, 0, cap, cap),
        cut(0, far, cap, cap),
        cut(far, far, cap, cap),
      ],
    };
  }

  const node = (name, attributes, ...children) => {
    const el = document.createElementNS(SVG, name);
    Object.entries(attributes).forEach(([key, value]) => el.setAttribute(key, value));
    el.append(...children);
    return el;
  };

  // Returns a function that fits the lens to a new size.
  function makeLens(el, { radius, bezel, strength, blur = 0 }) {
    if (!CAN_BEND) return () => {};
    const parts = edgeParts(radius, bezel);
    // Two equal filters in turn: the browser draws the glass again only when the name of the filter changes.
    const filters = [0, 1].map(() => {
      const images = parts.images.map((href, index) => node("feImage", { href, preserveAspectRatio: "none", result: `p${index}` }));
      const filter = node(
        "filter",
        {
          id: `glass-lens-${++lensCount}`,
          filterUnits: "userSpaceOnUse",
          primitiveUnits: "userSpaceOnUse",
          "color-interpolation-filters": "sRGB",
          x: 0,
          y: 0,
        },
        node("feFlood", { "flood-color": "rgb(128,128,128)", result: "flat" }),
        ...images,
        node("feMerge", { result: "map" }, ...["flat", ...parts.images.map((_, index) => `p${index}`)].map((name) => node("feMergeNode", { in: name }))),
        ...(blur ? [node("feGaussianBlur", { in: "SourceGraphic", stdDeviation: blur, result: "soft" })] : []),
        node("feDisplacementMap", { in: blur ? "soft" : "SourceGraphic", in2: "map", scale: strength, xChannelSelector: "R", yChannelSelector: "G" })
      );
      return { filter, images };
    });
    const holder = node("svg", { width: 0, height: 0, "aria-hidden": "true" }, ...filters.map(({ filter }) => filter));
    holder.style.cssText = "position:absolute;width:0;height:0;pointer-events:none";
    document.body.append(holder);

    let turn = 0;
    let last = "";
    return (width, height) => {
      const size = `${width}x${height}`;
      if ((size === last && el.style.backdropFilter) || width < 2 * parts.cap || height < 2 * parts.cap) return;
      last = size;
      turn = 1 - turn;
      const { filter, images } = filters[turn];
      filter.setAttribute("width", width);
      filter.setAttribute("height", height);
      parts.place(width, height).forEach(([x, y, w, h], index) => {
        Object.entries({ x, y, width: w, height: h }).forEach(([key, value]) => images[index].setAttribute(key, value));
      });
      el.style.backdropFilter = `url(#${filter.id})`;
    };
  }

  // --- The sheet of the side menu ---
  const sidebar = document.getElementById("app-sidebar");
  if (!sidebar) return;
  const pane = document.createElement("span");
  pane.className = "glass-pane";
  pane.setAttribute("aria-hidden", "true");
  sidebar.prepend(pane);
  const fitPane = makeLens(pane, { radius: 26, bezel: 30, strength: 110, blur: 2.2 });
  // On a phone the menu lies over the page: there glass.css blurs it strongly, so the names stay easy to read.
  const wide = matchMedia("(min-width: 769px)");
  const layPane = () => {
    if (wide.matches) fitPane(pane.offsetWidth, pane.offsetHeight);
    else pane.style.removeProperty("backdrop-filter");
  };
  new ResizeObserver(layPane).observe(pane);
  wide.addEventListener("change", layPane);

  // --- The drop on the chosen name ---
  const clamp = (value) => Math.min(1, Math.max(0, value));
  const spring = (time) => (time <= 0 ? 0 : time >= 1 ? 1 : 1 - Math.exp(-6.2 * time) * Math.cos(7.2 * time) * (1 - time ** 3));

  function glassDrop(group, chosen, { room, least, lens }) {
    const drop = document.createElement("span");
    drop.className = "glass-drop";
    drop.setAttribute("aria-hidden", "true");
    const fit = makeLens(drop, lens);
    let shown = null; // where the drop is now: [left, top, right, bottom]
    let goal = "";
    let frame = 0;

    const draw = (edges, swell) => {
      shown = edges;
      const grow = room + swell;
      const [left, top] = edges.map((value) => Math.round(value - grow));
      const width = Math.round(edges[2] + grow) - left;
      const height = Math.round(edges[3] + grow) - top;
      Object.assign(drop.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
      fit(width, height);
    };

    const slide = (from, to) => {
      const start = performance.now();
      const far = Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1]));
      const length = 700 + Math.min(200, far * 0.6);
      const step = (now) => {
        const time = clamp((now - start) / length);
        // The edge in front runs ahead and the edge behind follows, so the drop stretches like water.
        const front = spring(clamp(time * 1.12));
        const back = spring(clamp((time - 0.13) / 0.87));
        const edges = to.map((end, index) => {
          const forward = to[index % 2] >= from[index % 2];
          const isFront = index >= 2 === forward;
          const value = from[index] + (end - from[index]) * (isFront ? front : back);
          // It may run a little past its place, never far.
          const past = (value - end) * (forward ? 1 : -1);
          return past > 0 ? end + (forward ? 5 : -5) * Math.tanh(past / 5) : value;
        });
        [0, 1].forEach((side) => {
          if (edges[side + 2] - edges[side] >= least) return;
          const middle = (edges[side] + edges[side + 2]) / 2;
          edges[side] = middle - least / 2;
          edges[side + 2] = middle + least / 2;
        });
        draw(edges, 2 * Math.sin(Math.PI * time));
        frame = time < 1 ? requestAnimationFrame(step) : 0;
      };
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(step);
    };

    const place = (slides) => {
      const tab = group.querySelector(chosen);
      // Classes and children change only when they must: motion.js watches the same group,
      // and two watchers must not wake each other for ever.
      if (!tab || !tab.offsetWidth) {
        if (!goal) return;
        cancelAnimationFrame(frame);
        drop.remove();
        group.classList.remove("has-glass-drop");
        shown = null;
        goal = "";
        return;
      }
      if (drop.parentElement !== group) group.append(drop);
      ["tab-group", "has-glass-drop"].forEach((name) => group.classList.contains(name) || group.classList.add(name));
      const to = [tab.offsetLeft, tab.offsetTop, tab.offsetLeft + tab.offsetWidth, tab.offsetTop + tab.offsetHeight];
      if (goal === to.join()) return;
      goal = to.join();
      if (slides && shown) {
        slide(shown, to);
      } else {
        cancelAnimationFrame(frame);
        draw(to, 0);
      }
    };

    const changes = new MutationObserver(() => {
      place(true);
      changes.takeRecords();
    });
    changes.observe(group, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "aria-pressed", "aria-selected"] });
    // Shown for the first time, or another size.
    new ResizeObserver(() => {
      place(false);
      changes.takeRecords();
    }).observe(group);
  }

  document.querySelectorAll(".exec-sidebar-nav").forEach((group) =>
    glassDrop(group, ".nav-tab.active", { room: 1, least: 44, lens: { radius: 22, bezel: 20, strength: 27 } })
  );
  document.querySelectorAll(".desk-seg").forEach((group) =>
    glassDrop(group, '[aria-pressed="true"]', { room: 1, least: 24, lens: { radius: 12, bezel: 9, strength: 12 } })
  );
  document.querySelectorAll(".eq-seg").forEach((group) =>
    glassDrop(group, '[aria-pressed="true"], [aria-selected="true"]', { room: 1, least: 28, lens: { radius: 15, bezel: 11, strength: 14 } })
  );
})();
