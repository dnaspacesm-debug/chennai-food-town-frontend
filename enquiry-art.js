// The drawings of the Enquiries page: shops with a shutter, the small shop signs, the clip, the stamp and the silver waves.
// app.js uses them as window.enquiryArt. Everything is drawn here, so no picture has to be loaded.
(() => {
  const escapeText = (value) => String(value ?? "").replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const cut = (value, length) => {
    const chars = [...String(value ?? "")];
    return escapeText(chars.length > length ? `${chars.slice(0, length - 1).join("").trim()}…` : chars.join(""));
  };
  const BLACK = "url(#eq-black)";
  const PAPER = "url(#eq-paper)";
  const SHADOW = 'filter="url(#eq-shadow)"';

  // The colours of all drawings. They stand once in the page.
  document.body.insertAdjacentHTML(
    "beforeend",
    `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>
      <linearGradient id="eq-black" x2="0" y2="1"><stop stop-color="#a3a4aa"/><stop offset=".08" stop-color="#6a6b70"/><stop offset=".47" stop-color="#34353a"/><stop offset=".5" stop-color="#0a0a0b"/><stop offset=".8" stop-color="#0f0f10"/><stop offset="1" stop-color="#46474c"/></linearGradient>
      <linearGradient id="eq-paper" x2="1" y2="1"><stop stop-color="#fff"/><stop offset=".5" stop-color="#eff0f3"/><stop offset="1" stop-color="#d9dbe0"/></linearGradient>
      <linearGradient id="eq-silver" x2="1"><stop stop-color="#a4a5ab"/><stop offset=".22" stop-color="#fff"/><stop offset=".34" stop-color="#cfd0d5"/><stop offset=".62" stop-color="#f6f7f9"/><stop offset="1" stop-color="#a1a2a9"/></linearGradient>
      <linearGradient id="eq-wave" x2="1" y2="1"><stop stop-color="#8f9197"/><stop offset=".42" stop-color="#fbfbfc"/><stop offset=".6" stop-color="#e3e4e8"/><stop offset="1" stop-color="#a5a7ae"/></linearGradient>
      <filter id="eq-shadow" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="3" stdDeviation="2.5" flood-opacity=".24"/><feDropShadow dx="0" dy="0" stdDeviation=".4" flood-opacity=".34"/></filter>
    </defs></svg>`
  );

  const SHUTTER = Array.from({ length: 7 }, (_, i) => {
    const y = 58 + i * 6;
    return `<path d="M12 ${y}H100" stroke="#8b8c92" stroke-width=".9"/><path d="M12 ${y + 1.2}H100" stroke="#fff" stroke-width="1.2" opacity=".85"/>`;
  }).join("");
  const AWNING = Array.from({ length: 7 }, (_, i) => {
    const [top, low] = [10 + i * 13.15, 3 + i * 15.2];
    return `<path d="M${top} 26h13.15L${low + 15.2} 47a7.6 7.6 0 0 1-15.2 0z" fill="${i % 2 ? PAPER : BLACK}"/>`;
  }).join("");
  const INSIDE = `<path d="M36 56 22 86H50z M76 56 62 86H90z" fill="#fff"/><path d="M36 46v7M76 46v7" stroke="#232325" stroke-width="1.5"/>
    <path d="M29 59a7 7 0 0 1 14 0z M69 59a7 7 0 0 1 14 0z" fill="${BLACK}"/><rect x="20" y="76" width="9" height="10" rx="2" fill="#cfd0d5"/><rect x="32" y="73" width="9" height="13" rx="2" fill="#dfe0e4"/>
    <path d="M72 86a10 8 0 0 1 20 0z" fill="#77787e"/><rect x="14" y="85" width="84" height="17" rx="2" fill="${BLACK}"/>`;

  // An open shop is still in use. A closed shutter means the shop is empty now.
  function stall(sign, isOpen) {
    const text = cut(sign, 17);
    const width = Math.max(56, [...String(sign ?? "")].slice(0, 17).length * 6.4 + 18);
    return `<svg class="eq-stall" viewBox="0 0 112 102" aria-hidden="true"><rect x="8" y="34" width="96" height="68" rx="4" fill="${PAPER}" ${SHADOW}/>
      <rect x="12" y="42" width="88" height="60" fill="${isOpen ? "#fafafb" : "url(#eq-silver)"}"/>${isOpen ? INSIDE : `${SHUTTER}<rect x="50" y="95" width="12" height="3.5" rx="1.5" fill="#3a3b3f"/>`}
      <g ${SHADOW}>${AWNING}</g><path d="M11 27H101L104 34Q56 40 7 34z" fill="#fff" opacity=".36"/>
      <g ${SHADOW}><rect x="${56 - width / 2}" y="1" width="${width}" height="20" rx="6.5" fill="#fff"/></g>
      <text x="56" y="15.2" text-anchor="middle" font-family="Inter, sans-serif" font-size="11" font-weight="600" fill="#171717">${text}</text></svg>`;
  }

  // The small sign of a shop in the rows. A closed shutter means the shop is empty now. Without a number it is any shop.
  function mark(shop, isOpen) {
    if (!shop) return `<svg class="eq-mark" viewBox="0 0 40 40" aria-hidden="true"><g ${SHADOW} fill="${PAPER}"><path d="M20 35v-5a8 8 0 0 1 16 0v5z"/><circle cx="28" cy="14.5" r="5.5"/><path d="M4 35v-5a8 8 0 0 1 16 0v5z"/><circle cx="12" cy="14.5" r="5.5"/></g></svg>`;
    const inside = isOpen
      ? `<path d="M8 18h24v9H8z" fill="#fff"/><path d="M6 27h28v8H6z" fill="#d4d5da"/><path d="M6 27h28" stroke="#6a6b70" stroke-width="1.5"/>`
      : `<path d="M8 18h24v17H8z" fill="url(#eq-silver)"/><path d="M8 22.500h24M8 26.500h24M8 30.500h24" stroke="#85868d" stroke-width=".9"/>`;
    return `<svg class="eq-mark" viewBox="0 0 40 40" aria-hidden="true"><path d="M6 14h28v19a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2z" fill="${PAPER}" ${SHADOW}/>${inside}
      <path d="M8.5 6h23a2 2 0 0 1 1.9 1.300L37 17a4.250 4.250 0 0 1-8.5 0 4.250 4.250 0 0 1-8.5 0 4.250 4.250 0 0 1-8.5 0A4.250 4.250 0 0 1 3 17l3.6-9.700A2 2 0 0 1 8.5 6z" fill="${BLACK}"/><path d="M9 7.200h22l2 4.800Q20 15 7 12z" fill="#fff" opacity=".28"/></svg>`;
  }

  const clip = `<svg class="eq-clip" viewBox="0 0 58 20" aria-hidden="true"><g ${SHADOW}><path d="M20 7a9 7 0 0 1 18 0h11a5 5 0 0 1 5 5v7H4v-7a5 5 0 0 1 5-5z" fill="${BLACK}"/></g><circle cx="29" cy="6.5" r="2.6" fill="#fff"/><path d="M8 9h42" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".5"/></svg>`;

  const stamp = (isApproved) =>
    `<svg class="eq-stamp" viewBox="0 0 42 42" fill="none" stroke="${isApproved ? "#16a34a" : "#8d8d93"}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="21" cy="21" r="19.5" stroke-width="2"/><circle cx="21" cy="21" r="15.5" stroke-width="1"/><path d="${isApproved ? "m14 21.5 5 5 9.5-10.5" : "m15.5 15.5 11 11m0-11-11 11"}" stroke-width="2.6"/></svg>`;

  const WAVES = `<svg class="eq-waves" viewBox="0 0 316 500" preserveAspectRatio="none" aria-hidden="true"><path d="M-10 90C80 20 150 160 330 60V190C190 280 110 130-10 250Z" fill="url(#eq-wave)"/><path d="M-10 370C90 280 170 440 330 330V430C200 530 90 400-10 490Z" fill="url(#eq-wave)"/></svg>`;
  document.querySelectorAll(".eq-stage").forEach((stage) => stage.insertAdjacentHTML("afterbegin", WAVES));

  window.enquiryArt = { stall, mark, clip, stamp };
})();
