/* The saving pop-up, the same on every page. Each page has its own picture (SCENES).
   app.js: cftSaving.show(kind, info) before the request, then cftSaving.done() or cftSaving.fail().
   It also runs when Windows animation effects are off, as the user asked for it. */
(() => {
  const SCENE_S = 1.8; // The picture needs this long,
  const FINISH_S = 0.6; // or at most this long once the server has answered.
  const TICK_S = 1.5; // The tick stays this long.
  const CLOSE_MS = 180;

  const clamp = (x) => Math.min(1, Math.max(0, x));
  const part = (t, from, to) => clamp((t - from) / (to - from));
  const mix = (a, b, k) => a + (b - a) * k;
  const easeOut = (x) => 1 - (1 - x) ** 3;
  const easeInOut = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
  const overshoot = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 + 2.4 * (x - 1) ** 3 + 1.4 * (x - 1) ** 2);
  const escapeText = (value) => String(value ?? "").replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const cut = (value, length) => {
    const chars = [...String(value ?? "")];
    return escapeText(chars.length > length ? `${chars.slice(0, length - 1).join("").trim()}…` : chars.join(""));
  };
  const text = (x, y, content, options = "") => `<text x="${x}" y="${y}" ${options}>${content}</text>`;
  const MID = 'text-anchor="middle"';
  const END = 'text-anchor="end"';
  const BLACK = "url(#save-black)";
  const PAPER = "url(#save-paper)";
  const SHADOW = 'filter="url(#save-shadow)"';

  const stillFolder = ({ shop = "", name = "", menu = "" }) =>
    `<g ${SHADOW}><path d="M64 46a10 10 0 0 1 10-10H124a10 10 0 0 1 10 10V62H254a10 10 0 0 1 10 10V150a10 10 0 0 1-10 10H74a10 10 0 0 1-10-10Z" fill="#fff"/></g>${text(80, 54, cut(shop, 8), 'font-size="12.5" font-weight="600"')}${text(80, 92, cut(name, 20), 'font-size="16" font-weight="600"')}${text(80, 112, cut(menu, 26), 'font-size="12" fill="#66666b"')}`;

  // Every picture is drawn for one moment: s = seconds since the start, finished at SCENE_S. The box is 328 x 196.
  const SCENES = {
    // Dashboard: the maintenance piece of the pie grows while the wrench turns
    maintenance: {
      saving: "Saving the maintenance",
      saved: "Maintenance saved",
      draw(s, { share = 0.2 }) {
        const [cx, cy, r] = [164, 100, 57];
        const own = easeInOut(part(s, 0.25, 1.6)) * share;
        const rest = 1 - own;
        let start = -0.25;
        const pieces = [[own, BLACK, 32, 8], [rest * 0.62, "url(#save-grey-1)", 28, 0], [rest * 0.22, "url(#save-grey-2)", 28, 0], [rest * 0.16, "url(#save-grey-3)", 28, 0]];
        const pie = pieces.map(([size, colour, width, lift]) => {
          const middle = (start + size / 2) * 2 * Math.PI;
          const out = lift * easeOut(part(s, 0.25, 1.2));
          const [x, y] = [cx + Math.cos(middle) * out, cy + Math.sin(middle) * out];
          const ring = (radius, w, paint, extra = "") =>
            `<circle cx="${x}" cy="${y}" r="${radius}" fill="none" stroke="${paint}" stroke-width="${w}" stroke-dasharray="${Math.max(0, size - 0.012) * 2 * Math.PI * radius} ${2 * Math.PI * radius}" transform="rotate(${(start + 0.006) * 360} ${x} ${y})" ${extra}/>`;
          const piece = ring(r, width, colour) + ring(r + width / 2 - 5, 5, "#fff", `opacity="${lift ? 0.5 : 0.75}"`);
          start += size;
          return piece;
        });
        const turn = Math.sin(part(s, 0.3, 1.7) * Math.PI * 4) * 22 * (1 - part(s, 1.5, 1.7));
        return `<g ${SHADOW}>${pie.join("")}</g>
          <circle cx="${cx}" cy="${cy}" r="31" fill="url(#save-silver)" ${SHADOW}/><path d="M${cx - 27} ${cy - 3}a27 27 0 0 1 54 0q-27 9-54 0z" fill="#fff" opacity="0.85"/>
          <g transform="translate(${cx} ${cy}) rotate(${turn}) scale(1.55) translate(-12 -12)"><path d="M21.6 6.9a5.6 5.6 0 0 1-7.4 6.6L7.3 20.4a2.55 2.55 0 0 1-3.7-3.7l6.9-6.9a5.6 5.6 0 0 1 6.6-7.4l-3.2 3.2.5 3.7 3.7.5z" fill="${BLACK}"/></g>`;
      },
    },

    // Monthly Bills: the bill is printed line by line
    bill: {
      saving: "Saving the bill",
      saved: "Bill saved",
      draw(s, { rows = [], total = "" }) {
        const steps = 5;
        const printed = part(s, 0.15, 1.65) * steps;
        const whole = Math.floor(printed);
        const height = (Math.min(steps, whole + easeOut(clamp((printed - whole) * 1.5))) / steps) * 140;
        const y = 36 + height - 140;
        const teeth = Array.from({ length: 11 }, (_, i) => `L${234 - i * 14} ${y + 140 + (i % 2 ? 0 : -7)}`).join("");
        const lamp = s < SCENE_S && Math.sin(s * 14) > 0 ? "#fff" : "#85868b";
        return `<rect x="76" y="22" width="176" height="28" rx="14" fill="${BLACK}" ${SHADOW}/><rect x="84" y="24" width="160" height="7" rx="3.5" fill="#fff" opacity="0.5"/>
          <g clip-path="url(#save-slot)"><g ${SHADOW}><path d="M94 ${y - 20}H234V${y + 133}${teeth}Z" fill="${PAPER}"/></g>
            <path d="M200 ${y - 20}H234V${y + 60}L150 ${y + 137} 122 ${y + 133}Z" fill="#fff" opacity="0.75"/>
            ${rows.slice(0, 4).map(([label, amount], i) => text(106, y + 25 + i * 19, cut(label, 16), 'font-size="10.5" fill="#6d6d72"') + text(222, y + 25 + i * 19, cut(amount, 13), `font-size="10.5" font-weight="500" ${END}`)).join("")}
            <path d="M106 ${y + 92}H222" stroke="#b4b5ba" stroke-width="1.6" stroke-dasharray="0 4" stroke-linecap="round"/>
            ${text(106, y + 112, "Total", 'font-size="11" font-weight="600"')}${text(222, y + 112, cut(total, 15), `font-size="13" font-weight="700" ${END}`)}
            <rect x="94" y="37" width="140" height="9" fill="url(#save-under)"/></g>
          <rect x="88" y="36" width="152" height="4" rx="2" fill="#000"/><circle cx="244" cy="37" r="2.4" fill="${lamp}"/>`;
      },
    },

    // EB & Meters: the digits roll from the old to the new reading and the gauge fills
    reading: {
      saving: "Saving the reading",
      saved: "Reading saved",
      draw(s, { from = 0, to = 0, fill = 0.7 }) {
        const done = easeInOut(part(s, 0.2, 1.7));
        const [cx, cy, count] = [164, 112, 41];
        const filled = done * clamp(fill) * (count - 1);
        const lines = Array.from({ length: count }, (_, i) => {
          const angle = ((150 + (i * 240) / (count - 1)) * Math.PI) / 180;
          const isOn = done > 0 && fill > 0 && i <= filled;
          const push = isOn ? Math.max(0, 1 - Math.abs(filled - i) / 3) * (1 - part(s, 1.6, SCENE_S)) : 0;
          const point = (radius) => `${cx + Math.cos(angle) * radius} ${cy + Math.sin(angle) * radius}`;
          return `<path d="M${point(68 - push * 3)}L${point(87 + push * 5)}" stroke="${isOn ? "#121213" : "#bcbdc3"}" stroke-width="4.6"/><path d="M${point(80)}L${point(86 + push * 5)}" stroke="#fff" stroke-width="1.6" opacity="${isOn ? 0.7 : 0.9}"/>`;
        });
        const value = mix(from, to, done);
        const digits = Math.max(4, String(Math.floor(Math.max(from, to))).length);
        const step = Math.min(26, 126 / digits);
        const left = cx - (digits * step) / 2 + 1;
        const wheels = Array.from({ length: digits }, (_, i) => {
          const unit = 10 ** (digits - 1 - i);
          const turn = unit === 1 ? value % 1 : Math.max(0, (value % unit) - (unit - 1));
          const digit = Math.floor(value / unit) % 10;
          const x = left + i * step;
          const number = (n, shift) => text(x + step / 2 - 1, 118.5 + shift * 34, n, `font-size="${Math.min(24, step)}" font-weight="600" fill="#fff" ${MID}`);
          return `<g ${SHADOW}><rect x="${x}" y="91" width="${step - 2}" height="38" rx="6" fill="${BLACK}"/></g>
            <svg x="${x}" y="91" width="${step - 2}" height="38" viewBox="${x} 91 ${step - 2} 38">${number(digit, -turn)}${number((digit + 1) % 10, 1 - turn)}</svg>
            <path d="M${x + 2} 96a4 4 0 0 1 4-4h${step - 10}a4 4 0 0 1 4 4v9q-${step / 2 - 3} 4-${step - 6} 0z" fill="#fff" opacity="0.26"/>`;
        });
        const glow = s < SCENE_S ? 0.55 + 0.45 * Math.sin(s * 9) * (1 - part(s, 1.6, SCENE_S)) : 1;
        return `<g stroke-linecap="round" fill="none">${lines.join("")}</g>${wheels.join("")}
          <path transform="translate(153 59) scale(0.95)" d="M13 2 3 14h8l-1 8 10-12h-8z" fill="${BLACK}" opacity="${glow}"/>
          ${text(cx, 148, "Meter reading", `font-size="12" fill="#5e5e63" ${MID}`)}`;
      },
    },

    // Collections: three notes drop into the wallet
    collection: {
      saving: "Saving the collection",
      saved: "Collection saved",
      draw(s) {
        let push = 0;
        const notes = [[0.1, -13, 150, 72], [0.5, 10, 176, 80], [0.9, -4, 163, 88]].map(([start, tilt, x, end]) => {
          const fall = part(s, start, start + 0.75);
          const hit = part(s, start + 0.55, start + 0.95);
          if (hit > 0 && hit < 1) push += Math.sin(hit * Math.PI) * 4;
          return `<g transform="translate(${x} ${mix(-34, end, easeInOut(fall))}) rotate(${mix(tilt * 2.2, tilt * 0.45, easeInOut(fall))})" opacity="${part(fall, 0, 0.18)}">
            <g ${SHADOW}><rect x="-52" y="-30" width="104" height="60" rx="7" fill="${PAPER}"/></g><path d="M8-30h30L-8 30h-30z" fill="#fff" opacity="0.9"/>
            <rect x="-46" y="-24" width="92" height="48" rx="4" fill="none" stroke="#adaeb4" stroke-width="1.3"/><circle r="15" fill="${BLACK}"/><path d="M-12-3a12 12 0 0 1 24 0q-12 5-24 0z" fill="#fff" opacity="0.3"/>
            ${text(0, 6.5, "₹", `font-size="18" font-weight="600" fill="#fff" ${MID}`)}<circle cx="-34" r="3.4" fill="#bbbcc2"/><circle cx="34" r="3.4" fill="#bbbcc2"/></g>`;
        });
        return `<path transform="translate(0 ${push * 0.6})" d="M84 92q0-15 15-15h130q15 0 15 15v20H84z" fill="#232325"/><g clip-path="url(#save-wallet)">${notes.join("")}</g>
          <g transform="translate(0 ${push})"><path d="M84 100q0-8 9-8 71 12 142 0 9 0 9 8v62q0 18-18 18H102q-18 0-18-18z" fill="url(#save-leather)" ${SHADOW}/>
            <path d="M86 101q0-7 7-7 71 12 142 0 7 0 7 7v22Q164 150 86 129z" fill="url(#save-shine)"/><path d="M100 177.4H228q13-1.4 13.6-14" fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round" opacity="0.45"/>
            <path d="M92 104q72 11 144 0v58q0 11-11 11H103q-11 0-11-11z" fill="none" stroke="#fff" stroke-opacity="0.3" stroke-width="1.3" stroke-dasharray="5 4"/>
            <path d="M250 122h-34a14 14 0 0 0 0 28h34a4 4 0 0 0 4-4v-20a4 4 0 0 0-4-4z" fill="url(#save-silver)" ${SHADOW}/><path d="M250 124h-33a11 11 0 0 0-10 9h45v-7a2 2 0 0 0-2-2z" fill="#fff" opacity="0.8"/><circle cx="218" cy="136" r="4.8" fill="${BLACK}"/></g>`;
      },
    },

    // Shops: the shutter goes up and the light comes on. A vacated shop closes its shutter instead.
    shop: {
      saving: "Saving the shop",
      saved: "Shop saved",
      draw(s, { sign = "", isVacated = false }) {
        const up = isVacated ? 1 - easeInOut(part(s, 0.45, 1.5)) : easeInOut(part(s, 0.45, 1.5));
        const lamp = isVacated ? 1 - part(s, 0.2, 0.45) : part(s, 1.4, 1.65);
        const shutter = mix(82, 7, up);
        const drop = overshoot(part(s, 0.02, 0.5));
        const swing = Math.sin(s * 9) * 5 * (1 - part(s, 0.3, 1.6));
        let slats = "";
        for (let y = 95 + shutter; y > 98; y -= 8) slats += `<path d="M96 ${y}H232" stroke="#7d7e84" stroke-width="1.2"/><path d="M96 ${y + 1.6}H232" stroke="#fff" stroke-width="1.6" opacity="0.8"/>`;
        const awning = Array.from({ length: 8 }, (_, i) => {
          const [top, low] = [92 + i * 18, 80 + i * 21];
          return `<path d="M${top} 56h18L${low + 21} 88a10.5 10.5 0 0 1-21 0z" fill="${i % 2 ? PAPER : BLACK}"/>`;
        }).join("");
        const width = Math.max(92, Math.min(190, [...String(sign)].length * 8 + 34));
        const jar = (x) => `<rect x="${x}" y="134" width="17" height="20" rx="4" fill="url(#save-silver)" stroke="#97989e"/><rect x="${x + 3}" y="136" width="4" height="15" rx="2" fill="#fff"/><rect x="${x + 4}" y="130" width="9" height="5" rx="1.5" fill="${BLACK}"/>`;
        const light = (x) => `<path d="M${x} 88v12" stroke="#232325" stroke-width="2"/><path d="M${x - 9} 107a9 9 0 0 1 18 0z" fill="${BLACK}"/><circle cx="${x}" cy="109" r="3.6" fill="${lamp > 0.5 ? "#fff" : "#9c9da2"}"/>`;
        return `<g ${SHADOW}><rect x="88" y="66" width="152" height="118" rx="7" fill="${PAPER}"/></g><rect x="96" y="80" width="136" height="100" fill="#d3d4d9"/>
          <path d="M130 104 106 180H154z M198 104 174 180H222z" fill="#fff" opacity="${lamp * 0.85}"/>${light(130)}${light(198)}${jar(112)}${jar(199)}
          <path d="M147 154a17 13 0 0 1 34 0z" fill="#64656b"/><path d="M151 150a13 8 0 0 1 14-7" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity="0.8"/>
          <rect x="100" y="154" width="128" height="30" rx="3" fill="${BLACK}"/><rect x="104" y="156" width="120" height="7" rx="3" fill="#fff" opacity="0.4"/>
          <rect x="96" y="88" width="136" height="${10 + shutter}" fill="url(#save-shutter)"/>${slats}<rect x="96" y="${95 + shutter}" width="136" height="5" rx="2" fill="#3a3b3f"/><rect x="156" y="${92 + shutter}" width="16" height="4" rx="2" fill="#1d1d1f"/>
          <g ${SHADOW}>${awning}</g><path d="M93 58H235L240 69Q164 78 88 69z" fill="#fff" opacity="0.38"/>
          <g transform="translate(164 ${mix(-30, 0, drop)}) rotate(${swing} 0 8)"><path d="M-28 14V56M28 14V56" stroke="#232325" stroke-width="2"/>
            <g ${SHADOW}><rect x="${-width / 2}" y="14" width="${width}" height="28" rx="9" fill="${PAPER}" stroke="#c9cacf" stroke-width="0.8"/></g><rect x="${4 - width / 2}" y="16" width="${width - 8}" height="11" rx="5.5" fill="#fff"/>
            ${text(0, 33, cut(sign, 20), `font-size="14.5" font-weight="600" ${MID}`)}</g>`;
      },
    },

    // Settlement: the lower part of the slip is torn off, like on the page
    settlement: {
      saving: "Saving the settlement",
      saved: "Settlement saved",
      draw(s, { month = "", day = "", name = "", number = "", label = "", amount = "" }) {
        const come = easeOut(part(s, 0, 0.4));
        const tear = overshoot(part(s, 0.85, 1.6));
        const pull = s < 0.85 ? Math.sin(part(s, 0.45, 0.85) * Math.PI * 4) * 1.6 : 0;
        return `<g transform="translate(0 ${mix(-26, 0, come)})" opacity="${come}">
          <g ${SHADOW}><path d="M68 34a14 14 0 0 1 14-14H246a14 14 0 0 1 14 14V85a9 9 0 0 0-9 9H77a9 9 0 0 0-9-9z" fill="${PAPER}"/></g><path d="M196 20h50a14 14 0 0 1 14 14v18L214 94h-66z" fill="#fff" opacity="0.8"/>
          <g ${SHADOW}><rect x="83" y="33" width="42" height="48" rx="9" fill="#fff"/></g><path d="M83 49v-7a9 9 0 0 1 9-9h24a9 9 0 0 1 9 9v7z" fill="${BLACK}"/><path d="M85 40a6 6 0 0 1 6-5h26a6 6 0 0 1 6 5z" fill="#fff" opacity="0.35"/>
          ${text(104, 45, cut(month, 4), `font-size="10" font-weight="500" fill="#fff" ${MID}`)}${text(104, 71, cut(day, 2), `font-size="19" font-weight="600" ${MID}`)}
          ${text(138, 54, cut(name, 15), 'font-size="14" font-weight="600"')}${text(138, 71, cut(number, 18), 'font-size="11.5" fill="#5e5e63"')}
          <g transform="translate(${11 * tear + pull} ${10 * tear}) rotate(${3.4 * tear} 68 94)"><g ${SHADOW}><path d="M77 94H251a9 9 0 0 0 9 9v48a14 14 0 0 1-14 14H82a14 14 0 0 1-14-14v-48a9 9 0 0 0 9-9z" fill="${PAPER}"/></g><path d="M206 94h45a9 9 0 0 0 9 9v12l-55 50h-70z" fill="#fff" opacity="0.8"/>
            ${text(84, 117, cut(label, 26), 'font-size="11.5" fill="#5e5e63"')}${text(84, 143, cut(amount, 14), 'font-size="23" font-weight="600" letter-spacing="-0.6"')}</g>
          <path d="M80 94H248" stroke="#a9aab0" stroke-width="2" stroke-dasharray="0 5" stroke-linecap="round" opacity="${1 - part(s, 0.85, 1)}"/></g>`;
      },
    },

    // Enquiries: the menu card is written line by line, then the clip closes on it
    enquiry: {
      saving: "Saving the enquiry",
      saved: "Enquiry saved",
      draw(s, { name = "", foods = [] }) {
        const come = easeOut(part(s, 0, 0.35));
        const lines = [[name, 14, 600, 78], ...foods.slice(0, 3).map((food, i) => [food, 11.5, 400, 107 + i * 18])];
        const written = part(s, 0.3, 1.35) * lines.length;
        let pen = [118, 78];
        const words = lines.map(([line, size, weight, y], i) => {
          const k = clamp(written - i);
          const long = Math.min(116, [...String(line)].length * size * 0.56);
          if (k > 0 && written < lines.length) pen = [106 + long * k, y - 3 + Math.sin(k * 26) * 2.2];
          if (written >= lines.length) pen = [106 + long, y];
          return `<svg x="104" y="${y - 20}" width="${(long + 8) * k}" height="28" viewBox="104 ${y - 20} ${(long + 8) * k || 1} 28">${text(106, y, cut(line, 18), `font-size="${size}" font-weight="${weight}"`)}</svg>`;
        });
        const away = easeInOut(part(s, 1.3, 1.6));
        const snap = part(s, 1.35, 1.62);
        const drop = mix(-46, 0, easeInOut(snap)) + Math.sin(part(s, 1.6, 1.8) * Math.PI) * -2;
        const push = Math.sin(part(s, 1.55, 1.75) * Math.PI) * 3;
        return `<g transform="translate(0 ${mix(40, 0, come) + push})" opacity="${come}"><g ${SHADOW}><rect x="86" y="40" width="156" height="132" rx="13" fill="${PAPER}"/></g>
          <path d="M196 40h33a13 13 0 0 1 13 13v14L176 172h-58z" fill="#fff" opacity="0.75"/>${words.join("")}
          <path d="M106 89H222" stroke="#b4b5ba" stroke-width="1.8" stroke-dasharray="0 4.5" stroke-linecap="round" opacity="${clamp(written - 0.8)}"/></g>
          <g transform="translate(${pen[0] + away * 90} ${pen[1] - away * 70 + push}) rotate(${34 + away * 20})" opacity="${part(s, 0.2, 0.35) * (1 - part(s, 1.42, 1.6))}"><g ${SHADOW}><path d="M0 0-5-13V-66a5 5 0 0 1 10 0V-13z" fill="${BLACK}"/></g><path d="M0 0-5-13H5z" fill="url(#save-silver)"/><path d="M-2.500-18V-64" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity="0.55"/><rect x="-5" y="-56" width="10" height="4" fill="#d6d7dc"/></g>
          <g transform="translate(164 ${33 + drop})" opacity="${part(s, 1.35, 1.42)}"><g ${SHADOW}><path d="M-13-9a13 10 0 0 1 26 0h17a7 7 0 0 1 7 7V11H-37V-2a7 7 0 0 1 7-7z" fill="${BLACK}"/></g><circle cy="-8" r="4" fill="#fff"/><path d="M-30-4H30" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity="0.5"/></g>`;
      },
    },

    // Approval: the key of the shop goes in, turns, and the lock opens
    approval: {
      saving: "Saving the approval",
      saved: "Enquiry approved",
      draw(s, { sign = "" }) {
        const come = overshoot(part(s, 0, 0.4));
        const go = easeInOut(part(s, 0.2, 0.75));
        const turn = easeInOut(part(s, 0.8, 1.15));
        const open = overshoot(part(s, 1.2, 1.65));
        const x = mix(-150, 0, go);
        const swing = Math.sin(s * 8) * 7 * (1 - part(s, 0.9, 1.7));
        const squash = 1 - 0.72 * Math.sin(turn * Math.PI);
        return `<g transform="translate(26 ${mix(18, 0, come)})" opacity="${part(s, 0, 0.2)}">
          <g transform="translate(0 ${-17 * open}) rotate(${9 * open} 194 90)"><g ${SHADOW}><path d="M164 100V64a30 30 0 0 1 60 0v36h-13V64a17 17 0 0 0-34 0v36z" fill="url(#save-silver)"/></g><path d="M169 92V64a25 25 0 0 1 18-24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity="0.9"/></g>
          <g ${SHADOW}><rect x="148" y="84" width="92" height="82" rx="17" fill="${BLACK}"/></g><path d="M154 101a11 11 0 0 1 11-11h58a11 11 0 0 1 11 11v13q-40 15-80 0z" fill="#fff" opacity="0.28"/>
          <circle cx="194" cy="126" r="19" fill="url(#save-silver)"/><circle cx="194" cy="126" r="15" fill="#d9dbe0"/><g transform="rotate(${90 * turn} 194 126)"><rect x="190.500" y="115" width="7" height="22" rx="3.500" fill="#0c0c0d"/></g></g>
          <g clip-path="url(#save-stage)"><g transform="translate(${x + 26} 0)" opacity="${part(s, 0.15, 0.3)}">
            <g transform="translate(56 126) rotate(${swing})"><path d="M0 4V20" stroke="#5d5e63" stroke-width="1.6"/><g ${SHADOW}><path d="M-29 26a7 7 0 0 1 7-7H22a7 7 0 0 1 7 7v15a7 7 0 0 1-7 7H-22a7 7 0 0 1-7-7z" fill="${PAPER}"/></g>${text(0, 38, cut(sign, 9), `font-size="12.500" font-weight="600" ${MID}`)}</g>
            <g transform="translate(0 126) scale(1 ${squash})"><g ${SHADOW}><path d="M88-5H186V5H166v6h-7V5h-6v9h-8V5H88z" fill="url(#save-silver)"/><path d="M62-24a24 24 0 1 0 0 48 24 24 0 0 0 0-48zm-7 13a11 11 0 1 1 0 22 11 11 0 0 1 0-22z" fill="url(#save-silver)" fill-rule="evenodd"/></g><path d="M44-14a20 20 0 0 1 32-2M90-2.500H172" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></g>
          </g></g>`;
      },
    },

    // Rejection: the menu card goes back into its envelope
    rejection: {
      saving: "Saving the rejection",
      saved: "Enquiry rejected",
      draw(s, { name = "", foods = [] }) {
        const come = easeOut(part(s, 0, 0.35));
        const slip = easeInOut(part(s, 0.4, 1.05));
        const flap = easeInOut(part(s, 1.05, 1.5));
        const press = Math.sin(part(s, 1.45, 1.75) * Math.PI) * 2.5;
        const tip = mix(-52, 56, flap);
        const flapPath = `<path d="M76 88 164 ${88 + tip} 252 88z" fill="${flap < 0.5 ? "#c9cbd1" : PAPER}" stroke="#aeb0b6" stroke-width="0.8" stroke-linejoin="round"/>`;
        return `<g transform="translate(0 ${mix(40, 0, come) + press})" opacity="${come}"><g ${SHADOW}><rect x="74" y="86" width="180" height="88" rx="10" fill="#bcbec5"/></g>${flap < 0.5 ? flapPath : ""}
          <svg x="0" y="-60" width="328" height="233" viewBox="0 -60 328 233"><g transform="translate(0 ${mix(-58, 34, slip)})" opacity="${1 - part(s, 1.3, 1.45)}"><g ${SHADOW}><rect x="94" y="76" width="140" height="104" rx="11" fill="${PAPER}"/></g>${text(108, 99, cut(name, 16), 'font-size="13" font-weight="600"')}<path d="M108 109H220" stroke="#b4b5ba" stroke-width="1.7" stroke-dasharray="0 4.5" stroke-linecap="round"/>
            ${foods.slice(0, 2).map((food, i) => text(108, 127 + i * 17, cut(food, 18), 'font-size="11.500" fill="#4c4c51"')).join("")}<g ${SHADOW}><path d="M154 68a10 8 0 0 1 20 0h10a6 6 0 0 1 6 6v9H138v-9a6 6 0 0 1 6-6z" fill="${BLACK}"/></g><circle cx="164" cy="69" r="3" fill="#fff"/></g></svg>
          <g ${SHADOW}><path d="M74 92 150 138q14 9 28 0L254 92v72a10 10 0 0 1-10 10H84a10 10 0 0 1-10-10z" fill="${PAPER}"/></g><path d="M78 171 140 132M250 171 188 132" stroke="#c3c5cb" stroke-width="1"/>
          ${flap >= 0.5 ? `<g ${SHADOW}>${flapPath}</g><g transform="translate(164 130) scale(${overshoot(part(s, 1.45, 1.78))})"><circle r="13" fill="${BLACK}"/><path d="M-10-3a10.500 10.500 0 0 1 20 0q-10 4-20 0z" fill="#fff" opacity="0.32"/></g>` : ""}</g>`;
      },
    },

    // Booking removed: the name board turns round and the shop is free again
    booking: {
      saving: "Removing the booking",
      saved: "Booking removed",
      draw(s, { sign = "", name = "" }) {
        const come = overshoot(part(s, 0, 0.45));
        const turn = easeInOut(part(s, 0.6, 1.35));
        const isBack = turn > 0.5;
        const flat = Math.abs(Math.cos(turn * Math.PI));
        const swing = Math.sin(s * 8) * 4 * (1 - part(s, 0.5, 1.75)) + Math.sin(part(s, 1.3, 1.8) * Math.PI * 3) * 1.5;
        return `<g transform="translate(0 ${mix(-90, 0, come)})"><g ${SHADOW}><rect x="70" y="26" width="188" height="13" rx="6.500" fill="${BLACK}"/></g><rect x="77" y="28" width="174" height="4" rx="2" fill="#fff" opacity="0.5"/>
          <g transform="rotate(${swing} 164 34)"><path d="M110 38V104M218 38V104" stroke="#2b2c2f" stroke-width="2.6"/><circle cx="110" cy="40" r="4.500" fill="url(#save-silver)"/><circle cx="218" cy="40" r="4.500" fill="url(#save-silver)"/>
          <g transform="translate(164 104) scale(1 ${Math.max(0.03, flat)})"><g ${SHADOW}><rect x="-84" y="-37" width="168" height="74" rx="14" fill="${isBack ? PAPER : BLACK}"/></g><path d="M-79-20a12 12 0 0 1 12-12H67a12 12 0 0 1 12 12v10q-79 17-158 0z" fill="#fff" opacity="${isBack ? 0.85 : 0.24}"/>
          ${isBack ? text(0, -2, "Free", `font-size="22" font-weight="600" ${MID}`) + text(0, 19, cut(sign, 18), `font-size="12.500" fill="#5e5e63" ${MID}`) : text(0, -1, cut(name, 15), `font-size="18" font-weight="600" fill="#fff" ${MID}`) + text(0, 19, cut(sign, 18), `font-size="12.500" fill="#d3d4d9" ${MID}`)}</g></g></g>`;
      },
    },
    // Shop History: one still folder. Only the ring turns and the tick comes.
    pastOwner: { saving: "Saving the owner", saved: "Owner saved", draw: (s, info) => stillFolder(info) },
    signedCopy: { saving: "Saving the agreement", saved: "Agreement saved", draw: (s, info) => stillFolder({ ...info, menu: "Signed agreement" }) },
    // Access: the card of the person. Calm on purpose: it only comes up softly.
    staff: {
      saving: "Adding the user",
      saved: "User added",
      draw(s, { name = "", role = "" }) {
        return `<g opacity="${part(s, 0, 0.3)}"><g ${SHADOW}><rect x="62" y="48" width="204" height="78" rx="14" fill="${PAPER}"/></g>
          <circle cx="101" cy="87" r="22" fill="${BLACK}"/>${text(101, 94, cut([...name][0]?.toUpperCase(), 1), `font-size="19" font-weight="600" fill="#fff" ${MID}`)}
          ${text(136, 84, cut(name, 14), 'font-size="15.5" font-weight="600"')}${text(136, 103, cut(role, 18), 'font-size="12.5" fill="#5e5e63"')}</g>`;
      },
    },
    // Access: the card of the role
    roleSaved: {
      saving: "Saving the role",
      saved: "Role saved",
      draw(s, { role = "", icon = "" }) {
        return `<g opacity="${part(s, 0, 0.3)}"><g ${SHADOW}><rect x="62" y="48" width="204" height="78" rx="14" fill="${BLACK}"/></g>
          <g transform="translate(86 75)" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${icon}</g>${text(126, 92.5, cut(role, 15), 'font-size="15.5" font-weight="600" fill="#fff"')}</g>`;
      },
    },
  };
  // A person that was there before: the same badge, other words.
  SCENES.staffSaved = { ...SCENES.staff, saving: "Saving the user", saved: "User saved" };

  const gradient = (id, stops, direction = 'x2="0" y2="1"') =>
    `<linearGradient id="save-${id}" ${direction}>${stops.map(([at, colour, opacity = 1]) => `<stop offset="${at}" stop-color="${colour}" stop-opacity="${opacity}"/>`).join("")}</linearGradient>`;
  // The hard step in the middle of a colour is what makes it look like polished glass.
  const DEFS = `<defs>
    ${gradient("black", [[0, "#a3a4aa"], [0.08, "#6a6b70"], [0.47, "#34353a"], [0.5, "#0a0a0b"], [0.8, "#0f0f10"], [1, "#46474c"]])}
    ${gradient("leather", [[0, "#4a4b50"], [0.3, "#1b1b1d"], [0.75, "#070708"], [1, "#2f3034"]])}
    ${gradient("shine", [[0, "#fff", 0.62], [1, "#fff", 0.1]])}
    ${gradient("silver", [[0, "#ffffff"], [0.48, "#eceef1"], [0.52, "#b3b5bc"], [1, "#eceef1"]])}
    ${gradient("paper", [[0, "#ffffff"], [0.5, "#eff0f3"], [1, "#d9dbe0"]], 'x2="1" y2="1"')}
    ${gradient("under", [[0, "#000", 0.32], [1, "#000", 0]])}
    ${gradient("shutter", [[0, "#8f9097"], [0.22, "#ffffff"], [0.34, "#c4c5cb"], [0.62, "#f4f5f7"], [1, "#8b8c93"]], 'x2="1" y2="0"')}
    ${gradient("grey-1", [[0, "#dfe0e5"], [0.5, "#b9bbc2"], [1, "#a4a6ae"]], 'x2="1" y2="1"')}
    ${gradient("grey-2", [[0, "#f7f7f9"], [1, "#cdced4"]], 'x2="1" y2="1"')}
    ${gradient("grey-3", [[0, "#b9bbc2"], [1, "#8e9098"]], 'x2="1" y2="1"')}
    ${gradient("wave", [[0, "#8f9197"], [0.42, "#fbfbfc"], [0.6, "#e3e4e8"], [1, "#a5a7ae"]], 'x2="1" y2="1"')}
    ${gradient("green", [[0, "#6fe09a"], [0.46, "#24b45c"], [0.5, "#0f9142"], [1, "#2fc268"]])}
    ${gradient("sweep", [[0, "#fff", 0], [0.5, "#fff", 0.95], [1, "#fff", 0]], 'x2="1" y2="0"')}
    <radialGradient id="save-spot" cx="0.86" cy="0.02" r="0.62"><stop stop-color="#fff"/><stop offset="0.45" stop-color="#fff" stop-opacity="0.55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
    <filter id="save-shadow" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="6" stdDeviation="5" flood-opacity="0.26"/><feDropShadow dx="0" dy="0" stdDeviation="0.5" flood-opacity="0.34"/></filter>
    <clipPath id="save-stage"><rect width="328" height="196" rx="20"/></clipPath><clipPath id="save-slot"><rect x="60" y="37" width="210" height="190"/></clipPath><clipPath id="save-wallet"><rect width="328" height="110"/></clipPath></defs>`;
  const STAGE = `<g clip-path="url(#save-stage)"><rect width="328" height="196" fill="#e6e7eb"/><path d="M-10 40C80-10 150 70 340 10V84C190 130 110 40-10 104Z" fill="url(#save-wave)"/><path d="M-10 150C90 90 170 190 340 110V206H-10Z" fill="url(#save-wave)"/><rect width="328" height="196" fill="url(#save-spot)"/></g>
    <rect x="1" y="1" width="326" height="194" rx="19" fill="none" stroke="#fff" stroke-width="1.5"/><rect width="328" height="196" rx="20" fill="none" stroke="#000" stroke-opacity="0.16"/>`;

  // The round badge: a turning ring, then the green tick. t = seconds since the tick began, negative before.
  function drawBadge(s, t) {
    const [cx, cy] = [164, 198];
    const base = `<circle cx="${cx}" cy="${cy}" r="29" fill="url(#save-silver)" ${SHADOW}/><circle cx="${cx}" cy="${cy}" r="25.5" fill="#fff"/>`;
    if (t < 0) {
      const length = mix(24, 46, 0.5 + 0.5 * Math.sin(s * 5));
      return `${base}<circle cx="${cx}" cy="${cy}" r="19.5" fill="none" stroke="#e1e2e6" stroke-width="4.5"/><circle cx="${cx}" cy="${cy}" r="19.5" fill="none" stroke="#111112" stroke-width="4.5" stroke-linecap="round" stroke-dasharray="${length} 123" transform="rotate(${s * 400 - 90} ${cx} ${cy})"/>`;
    }
    const fly = easeOut(part(t, 0.12, 0.75));
    const fade = 1 - part(t, 0.5, 0.95);
    const dots = t < 0.1 || !fade ? "" : Array.from({ length: 14 }, (_, i) => {
      const angle = ((i + 0.25) * Math.PI * 2) / 14;
      const far = i % 2 ? 0.86 : 1;
      return `<circle cx="${cx + Math.cos(angle) * mix(24, 64 * far, fly)}" cy="${cy + Math.sin(angle) * mix(24, 37 * far, fly)}" r="${i % 2 ? 2.2 : 3.2}" fill="${i % 2 ? "#171717" : "#16a34a"}" opacity="${fade}"/>`;
    }).join("");
    return `${dots}${base}<g transform="translate(${cx} ${cy}) scale(${mix(0.55, 1, overshoot(part(t, 0, 0.42)))})"><circle r="24" fill="url(#save-green)"/><path d="M-20-4a20.5 20.5 0 0 1 40 0q-20 9-40 0z" fill="#fff" opacity="0.34"/>
      <path d="M-10 .8-3 7.8 10.5-6.8" fill="none" stroke="#fff" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="1.01" stroke-dashoffset="${1.01 - easeInOut(part(t, 0.12, 0.42))}"/></g>`;
  }

  // One stripe of light runs over the picture together with the tick
  function drawSweep(t) {
    const run = part(t, 0.1, 0.8);
    if (run <= 0 || run >= 1) return "";
    return `<g clip-path="url(#save-stage)"><rect x="-45" y="-30" width="90" height="260" fill="url(#save-sweep)" opacity="0.8" transform="translate(${mix(-80, 410, easeInOut(run))} 0) skewX(-18)"/></g>`;
  }

  const popup = document.getElementById("saving-modal");
  const layers = {};
  let run = null; // { kind, info, startedAt, doneAt, tickAt, isClosed, timer, closed, resolve }

  function build() {
    popup.querySelector(".saving-art").innerHTML = `${DEFS}${STAGE}<g data-layer="scene"></g><g data-layer="sweep"></g><g data-layer="badge"></g>`;
    for (const name of ["scene", "sweep", "badge"]) layers[name] = popup.querySelector(`[data-layer="${name}"]`);
  }

  // The time inside the picture. After the answer of the server it runs faster, so that nobody waits for it.
  function sceneTime(now) {
    if (run.doneAt === null || now <= run.doneAt) return (now - run.startedAt) / 1000;
    const before = (run.doneAt - run.startedAt) / 1000;
    if (before >= SCENE_S) return before;
    return Math.min(SCENE_S, mix(before, SCENE_S, clamp((now - run.doneAt) / (run.tickAt - run.doneAt))));
  }

  function draw(kind, info, s, t) {
    if (s < SCENE_S || !layers.scene.dataset.isReady) {
      layers.scene.innerHTML = SCENES[kind].draw(Math.min(s, SCENE_S), info.art || {});
      layers.scene.dataset.isReady = s >= SCENE_S ? "yes" : "";
    }
    layers.badge.innerHTML = drawBadge(s, t);
    layers.sweep.innerHTML = drawSweep(t);
  }

  function frame() {
    if (!run) return;
    const now = performance.now();
    const t = run.tickAt === null || now < run.tickAt ? -1 : (now - run.tickAt) / 1000;
    draw(run.kind, run.info, t < 0 ? sceneTime(now) : Math.max(SCENE_S, sceneTime(now)), t);
    if (t >= 0 && popup.dataset.step !== "saved") popup.dataset.step = "saved";
    if (t < 1) requestAnimationFrame(frame);
  }

  function setRow({ label, value }) {
    if (label !== undefined) popup.querySelector(".saving-row span").textContent = label;
    if (value !== undefined) popup.querySelector(".saving-row b").textContent = value;
  }

  function show(kind, info) {
    close(true);
    if (!layers.scene) build();
    layers.scene.dataset.isReady = "";
    run = { kind, info, startedAt: performance.now(), doneAt: null, tickAt: null, timer: null };
    run.closed = new Promise((resolve) => (run.resolve = resolve));
    popup.dataset.step = "saving";
    popup.querySelector(".saving-now").textContent = SCENES[kind].saving;
    popup.querySelector(".saving-after").textContent = SCENES[kind].saved;
    popup.querySelector(".saving-name").textContent = info.name;
    setRow(info);
    popup.classList.remove("hidden", "is-leaving");
    document.body.classList.add("modal-open");
    frame();
  }

  // The server has saved it. The promise ends when the pop-up is gone.
  function done(changes = {}) {
    if (!run) return Promise.resolve();
    if (run.doneAt !== null) return run.closed;
    setRow(changes);
    const now = performance.now();
    const left = SCENE_S - (now - run.startedAt) / 1000;
    run.doneAt = now;
    run.tickAt = now + clamp(left / FINISH_S) * FINISH_S * 1000;
    // A timer and not a frame, so that it also closes while the browser tab is in the background.
    run.timer = setTimeout(close, run.tickAt - now + TICK_S * 1000);
    return run.closed;
  }

  function close(isAtOnce = false) {
    if (!run) return;
    const { timer, resolve } = run;
    clearTimeout(timer);
    run = null;
    const hide = () => {
      if (run) return; // The next saving has already begun.
      popup.classList.add("hidden");
      popup.classList.remove("is-leaving");
      if (!document.querySelector(".modal:not(.hidden)")) document.body.classList.remove("modal-open");
    };
    if (isAtOnce === true) hide();
    else {
      popup.classList.add("is-leaving");
      setTimeout(hide, CLOSE_MS);
    }
    resolve();
  }

  // Not saved: the pop-up goes, the page shows the message. A tick that already stands stays.
  const fail = () => {
    if (run?.doneAt === null) close(true);
  };

  // Click, Esc and the browser's back button: only a finished pop-up closes. The answer says if one was open.
  function dismiss() {
    if (!run) return false;
    if (popup.dataset.step === "saved") close();
    return true;
  }
  popup.addEventListener("click", dismiss);

  window.cftSaving = { show, done, fail, dismiss };
})();
