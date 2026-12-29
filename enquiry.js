/* The enquiry form that a customer opens from a link. It works without login: the code in the address
   (?k=...) is the key. The server takes one enquiry for each link. */
(() => {
  const code = new URLSearchParams(window.location.search).get("k") || "";
  const FORM_URL = `${window.API_BASE_URL}/api/v1/public/enquiry/${encodeURIComponent(code)}`;
  const { find, guess, search, toKey } = window.FoodSearch;
  const FOODS_SHOWN = 8;
  const MAX_FOODS = 150;
  const STEP_TEXTS = {
    foods: "Step 1 of 3, your menu",
    shops: "Step 2 of 3, your shop",
    details: "Step 3 of 3, your details",
  };

  const el = (id) => document.getElementById(id);
  const details = el("details");
  const input = el("food-input");
  const list = el("food-list");

  const state = {
    form: null,
    // The food list of the branch that sent the link, or null while it is not loaded.
    foodList: null,
    // What the customer wants to sell: the names of the food list, or their own words.
    foods: [],
    // The shops of the branch, or null while they are not loaded.
    shops: null,
    // The number of the chosen shop, "" for any shop, or null when nothing is chosen yet.
    shop: null,
    // { url, id }: the id comes when the photo is uploaded.
    photo: null,
    isReading: false,
    isSending: false,
  };

  const escapeHtml = (text) =>
    String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const formatDate = (value, options = {}) =>
    new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", ...options });
  const joinNames = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

  async function request(path = "", body = null) {
    let response;
    try {
      response = await fetch(`${FORM_URL}${path}`, {
        ...(body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
      });
    } catch {
      throw new Error("There is no internet connection. Please try again.");
    }
    const answer = await response.json().catch(() => ({}));
    if (response.ok) return answer;
    const text = Array.isArray(answer.detail)
      ? answer.detail.map(({ msg }) => String(msg).replace(/^Value error, /, "")).join(" ")
      : answer.detail;
    throw Object.assign(new Error(text || "Something went wrong. Please try again."), { status: response.status });
  }

  // ---------- Screens ----------
  function showScreen(name) {
    document.body.dataset.screen = name;
    document.querySelectorAll("[data-screen-name]").forEach((section) => {
      section.hidden = section.dataset.screenName !== name;
    });
    document.querySelectorAll("[data-step-text]").forEach((text) => {
      text.textContent = STEP_TEXTS[name] || "";
    });
    closeList();
    window.scrollTo(0, 0);
  }

  // The Back button of the phone goes one step back and does not leave the form.
  function goTo(name) {
    if (window.history.state?.screen !== name) window.history.pushState({ screen: name }, "");
    showScreen(name);
    document.querySelector(`[data-screen-name="${name}"] h1`).focus({ preventScroll: true });
  }

  window.addEventListener("popstate", (e) => {
    if (["sent", "used", "problem", "loading"].includes(document.body.dataset.screen)) return;
    showScreen(e.state?.screen || "start");
  });

  function showUsed(usedOn) {
    el("used-text").textContent =
      `${usedOn ? `We received it on ${formatDate(usedOn)}.` : "We received it."} For another enquiry, please ask Chennai Food Town for a new link.`;
    showScreen("used");
  }

  async function openForm() {
    showScreen("loading");
    try {
      if (!code) throw Object.assign(new Error("Please open the complete link from your mail or WhatsApp."), { status: 404 });
      state.form = await request();
    } catch (err) {
      el("problem-text").textContent = err.message;
      el("btn-try-again").hidden = err.status === 404;
      showScreen("problem");
      return;
    }
    if (state.form.is_used) {
      showUsed(state.form.used_on);
      return;
    }
    const { place, name, phone, email, can_read_photo: canRead } = state.form;
    el("place").textContent = place;
    el("photo-way-text").textContent = canRead ? `We read up to ${window.FOODS_PER_PHOTO} foods from it. You can type more.` : "We keep it with your enquiry";
    details.elements.name.value ||= name || "";
    details.elements.phone.value ||= phone || "";
    details.elements.email.value ||= email || "";
    details.elements.start_date.max = toDay(2);
    window.history.replaceState({ screen: "start" }, "");
    showScreen("start");
    loadFoodList();
  }

  function toDay(years) {
    const date = new Date();
    date.setFullYear(date.getFullYear() + years);
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
  }

  const getFoodList = () => state.foodList || [];

  // Without the list the foods can still be typed.
  async function loadFoodList() {
    if (state.foodList) return;
    try {
      state.foodList = await request("/foods");
    } catch {
      return;
    }
    // The foods that were typed before the list was there.
    state.foods = mergeFoods([], state.foods);
    renderFoods();
    if (document.activeElement === input) showList();
  }

  // ---------- Foods ----------
  // "Chiken briyani" becomes "Chicken biryani". A food that is not in the list stays as it is typed.
  function toFoodName(text) {
    const typed = text.replace(/\s+/g, " ").trim().slice(0, 60);
    if (!/[\p{L}\p{N}]/u.test(typed)) return "";
    return guess(getFoodList(), typed)?.name || typed[0].toUpperCase() + typed.slice(1);
  }

  function mergeFoods(foods, more) {
    const merged = [...foods];
    more.map(toFoodName).forEach((name) => {
      if (name && merged.length < MAX_FOODS && !merged.some((food) => toKey(food) === toKey(name))) merged.push(name);
    });
    return merged;
  }

  const isAvailable = (name) => Boolean(find(getFoodList(), name)?.is_available);

  function renderFoods() {
    const { foods, photo, isReading } = state;
    const section = document.querySelector('[data-screen-name="foods"]');
    section.classList.toggle("has-photo", Boolean(photo));
    section.classList.toggle("is-reading", isReading);
    el("foods-title").textContent = isReading ? "Your menu" : photo && foods.length ? "Check your foods" : "Type your menu";
    el("photo-box").hidden = !photo;
    if (photo && el("photo-image").src !== photo.url) el("photo-image").src = photo.url;
    el("photo-reading").hidden = !isReading;
    el("btn-change-photo").hidden = isReading;
    // With foods from a photo the list comes first, and "Add a food" opens the box.
    const isListFirst = Boolean(photo) && (isReading || foods.length > 0) && !section.classList.contains("is-adding");
    el("food-entry").hidden = isListFirst;
    el("btn-more-food").hidden = !isListFirst || isReading;
    el("foods-label").hidden = !foods.length || Boolean(photo);
    el("foods").innerHTML = foods
      .map(
        (food, i) => `<li><span>${escapeHtml(food)}</span>${isAvailable(food) ? '<em class="is-available">Already available</em>' : ""}
          <button type="button" data-remove="${i}" aria-label="Remove ${escapeHtml(food)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M17 7 7 17M7 7l10 10"/></svg></button></li>`
      )
      .join("");
    const sold = foods.filter(isAvailable);
    const names = joinNames(sold.map((food, i) => (i ? food.toLowerCase() : food)));
    el("available-note").hidden = !sold.length;
    el("available-note").textContent = sold.length
      ? `${sold.length > 4 ? `${sold.length} of these foods` : names} ${sold.length === 1 ? "is" : "are"} already available in Food Town. You can still send your enquiry.`
      : "";
    el("btn-next").disabled = isReading;
  }

  function addFoods(names) {
    state.foods = mergeFoods(state.foods, names);
    el("foods-message").textContent = "";
    renderFoods();
  }

  // ---------- The box with the food list ----------
  const getOptions = () => [...list.querySelectorAll("[role=option]")];

  function closeList() {
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }

  function showList() {
    const typed = input.value.trim();
    if (!typed) {
      closeList();
      return;
    }
    const picked = new Set(state.foods.map(toKey));
    const found = search(getFoodList(), typed).filter((food) => !picked.has(toKey(food.name))).slice(0, FOODS_SHOWN);
    // Shows why "Kuska" gives "Plain biryani".
    const getOther = (food) => food.other_names.find((name) => toKey(name).startsWith(toKey(typed)));
    const options = found.map((food) => {
      const other = getOther(food);
      return `<button type="button" role="option" tabindex="-1" aria-selected="false" data-food="${escapeHtml(food.name)}"><span>${escapeHtml(food.name)}${other ? `<small>Also ${escapeHtml(other.toLowerCase())}</small>` : ""}</span>${food.is_available ? '<em class="is-available">Already available</em>' : ""}</button>`;
    });
    if (!find(getFoodList(), typed) && !typed.includes(",")) {
      options.push(`<button type="button" role="option" tabindex="-1" aria-selected="false" data-own="${escapeHtml(typed)}"><span>Add "${escapeHtml(typed)}"</span></button>`);
    }
    list.innerHTML = options.join("");
    list.hidden = !options.length;
    getOptions().forEach((option, i) => {
      option.id = `food-option-${i}`;
    });
    input.setAttribute("aria-expanded", String(!list.hidden));
    input.removeAttribute("aria-activedescendant");
  }

  function pickOption(option) {
    const { food, own } = option.dataset;
    input.value = "";
    closeList();
    if (food) {
      addFoods([food]);
    } else if (own && state.foods.length < MAX_FOODS) {
      // The customer said that no food of the list is meant.
      const name = own[0].toUpperCase() + own.slice(1, 60);
      if (!state.foods.some((other) => toKey(other) === toKey(name))) state.foods.push(name);
      renderFoods();
    }
    input.focus();
  }

  // Also takes several foods at once: "idli, dosa, vada".
  function addTyped() {
    const names = input.value.split(/[,;\n]+/).filter((name) => name.trim());
    if (!names.length) return;
    input.value = "";
    closeList();
    addFoods(names);
  }

  input.addEventListener("input", showList);
  input.addEventListener("focus", showList);
  input.addEventListener("keydown", (e) => {
    const options = list.hidden ? [] : getOptions();
    const at = options.findIndex((option) => option.getAttribute("aria-selected") === "true");
    if (e.key === "Enter") {
      e.preventDefault();
      if (options[at]) pickOption(options[at]);
      else addTyped();
    } else if (e.key === "Escape") {
      closeList();
    } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && options.length) {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      const next = at < 0 && step < 0 ? options.length - 1 : (at + step + options.length) % options.length;
      options.forEach((option, i) => option.setAttribute("aria-selected", String(i === next)));
      input.setAttribute("aria-activedescendant", options[next].id);
      options[next].scrollIntoView({ block: "nearest" });
    }
  });
  list.addEventListener("mousedown", (e) => e.preventDefault()); // Keeps the cursor in the box.
  list.addEventListener("click", (e) => {
    const option = e.target.closest("[role=option]");
    if (option) pickOption(option);
  });
  document.addEventListener("click", (e) => {
    if (!el("food-entry").contains(e.target)) closeList();
  });
  el("btn-add-food").addEventListener("click", () => {
    addTyped();
    input.focus();
  });
  el("btn-more-food").addEventListener("click", () => {
    document.querySelector('[data-screen-name="foods"]').classList.add("is-adding");
    renderFoods();
    input.focus();
  });
  el("foods").addEventListener("click", (e) => {
    const button = e.target.closest("[data-remove]");
    if (!button) return;
    state.foods.splice(Number(button.dataset.remove), 1);
    renderFoods();
  });

  // ---------- Photo ----------
  function showPhotoNote(text) {
    el("photo-note").hidden = !text;
    el("photo-note").textContent = text;
  }

  async function addPhoto(file) {
    el("start-message").textContent = "";
    showPhotoNote("");
    let url;
    try {
      url = await window.shrinkMenuPhoto(file);
    } catch (err) {
      if (document.body.dataset.screen === "start") el("start-message").textContent = err.message;
      else showPhotoNote(err.message);
      return;
    }
    // The foods of the photo before go away, and the typed ones stay.
    const typed = state.foods.filter((food) => !state.photo?.foods?.includes(food));
    const photo = { url, id: null, foods: [] };
    Object.assign(state, { photo, isReading: true, foods: typed });
    document.querySelector('[data-screen-name="foods"]').classList.remove("is-adding");
    renderFoods();
    if (document.body.dataset.screen !== "foods") goTo("foods");
    try {
      const [answer] = await Promise.all([request("/photo", { photo: url }), loadFoodList()]);
      photo.id = answer.photo_id;
      state.isReading = false;
      if (answer.foods?.length) {
        const before = state.foods;
        addFoods(answer.foods);
        photo.foods = state.foods.filter((food) => !before.includes(food));
        const missed = window.describeMissedFoods(answer);
        showPhotoNote(missed);
        // The box to type the others is open at once.
        if (missed) document.querySelector('[data-screen-name="foods"]').classList.add("is-adding");
      } else if (state.form.can_read_photo) {
        showPhotoNote("We could not read the foods from this photo. Please type them. The photo goes with your enquiry.");
      } else {
        showPhotoNote("Your photo is added. Please also type your foods.");
      }
    } catch (err) {
      state.isReading = false;
      if (err.status === 409) {
        // The link was used in the meantime, or there were too many photos.
        const form = await request().catch(() => null);
        if (form?.is_used) {
          showUsed(form.used_on);
          return;
        }
      }
      state.photo = null;
      showPhotoNote(`The photo was not added. ${err.message}`);
    }
    renderFoods();
  }

  const photoFile = el("photo-file");
  const choosePhoto = () => photoFile.click();
  photoFile.addEventListener("change", () => {
    const [file] = photoFile.files;
    photoFile.value = ""; // The same photo can be chosen again.
    if (file) addPhoto(file);
  });
  el("btn-photo").addEventListener("click", choosePhoto);
  el("btn-change-photo").addEventListener("click", choosePhoto);
  el("btn-type").addEventListener("click", () => {
    renderFoods();
    goTo("foods");
    if (!state.photo && !state.foods.length) input.focus();
  });

  // ---------- Shop ----------
  const getShop = () => state.shops?.find(({ shop_number: number }) => number === state.shop);

  function renderShops() {
    const { shops, shop } = state;
    const { place } = state.form;
    el("shops-text").textContent = !shops
      ? "Looking for the shops you can take."
      : shops.length
        ? `Shops you can take in ${place}. We confirm the shop when we approve your enquiry.`
        : `No shop is free in ${place} now. You can still send your enquiry, and we will look for a shop for you.`;
    const tiles = (shops || []).map(({ shop_number: number, free_from: from }) => ({
      value: number,
      name: number,
      note: from ? `Free from ${formatDate(from, { month: "short", year: undefined })}` : "Empty now",
      look: from ? "is-later" : "is-empty",
    }));
    if (shops) tiles.push({ value: "", name: "Any shop", note: "We choose for you", look: "" });
    el("shops").innerHTML = tiles
      .map(
        ({ value, name, note, look }) =>
          `<label><input type="radio" name="shop" value="${escapeHtml(value)}"${value === shop ? " checked" : ""} /><strong>${escapeHtml(name)}</strong><small class="${look}">${note}</small></label>`
      )
      .join("");
    el("btn-shop-next").disabled = !shops;
  }

  // Every time the step opens, because another person can take a shop in the meantime.
  async function loadShops() {
    renderShops();
    try {
      const shops = await request("/shops");
      state.shops = shops;
      if (state.shop && !getShop()) state.shop = null;
      if (!shops.length) state.shop = "";
    } catch (err) {
      // Without the list the enquiry can still be sent.
      Object.assign(state, { shops: [], shop: "" });
      renderShops();
      el("shops-text").textContent = `The shops could not be loaded. ${err.message} You can go on with "Any shop".`;
      return;
    }
    renderShops();
  }

  function openShops() {
    el("shops-message").textContent = "";
    goTo("shops");
    loadShops();
  }

  el("shops").addEventListener("change", (e) => {
    state.shop = e.target.value;
    el("shops-message").textContent = "";
  });
  el("btn-shop-next").addEventListener("click", () => {
    if (state.shop === null) {
      el("shops-message").textContent = "Please choose a shop, or Any shop.";
      return;
    }
    const from = getShop()?.free_from || "";
    details.elements.start_date.min = from > toDay(0) ? from : toDay(0);
    goTo("details");
  });

  // ---------- Details ----------
  el("btn-next").addEventListener("click", () => {
    addTyped();
    if (!state.foods.length) {
      el("foods-message").textContent = "Please add at least one food.";
      renderFoods();
      input.focus();
      return;
    }
    openShops();
  });
  document.querySelectorAll("[data-back]").forEach((button) => button.addEventListener("click", () => window.history.back()));

  function getProblem(field) {
    const value = field.value.trim();
    if (!value) {
      return {
        name: "Please type your name.",
        phone: "Please type your phone number.",
        // Half a date is typed.
        start_date: field.validity.badInput ? "Please check the date." : "",
      }[field.name] || "";
    }
    if (field.name === "phone" && !/^\D*(\d\D*){10,15}$/.test(value)) return "Please check the phone number.";
    if (field.name === "email" && (field.validity.typeMismatch || !/^\S+@\S+\.\S+$/.test(value))) return "Please check the email.";
    if (field.name === "start_date" && field.validity.rangeUnderflow) {
      const from = getShop()?.free_from;
      return from && value < from ? `${state.shop} is free from ${formatDate(from)}. Please choose that day or later.` : "Please choose a later date.";
    }
    if (field.name === "start_date" && !field.validity.valid) return "Please choose an earlier date.";
    return "";
  }

  details.addEventListener("input", (e) => {
    e.target.classList.remove("is-wrong");
    el("details-message").textContent = "";
  });

  function showSent(sent) {
    el("sent-text").textContent = `Thank you, ${sent.name}. We will contact you on ${sent.phone}.`;
    const menu = sent.foods.map((food, i) => (i ? food.toLowerCase() : food)).join(", ");
    el("sent-details").innerHTML = [
      ["Shop name", sent.shop_name],
      ["Place", sent.place],
      ["Shop", sent.shop_number || "Any shop"],
      ["Menu", menu],
      ["Start date", sent.start_date && formatDate(sent.start_date)],
    ]
      .filter(([, value]) => value)
      .map(([label, value]) => `<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`)
      .join("");
    showScreen("sent");
    document.querySelector('[data-screen-name="sent"] h1').focus({ preventScroll: true });
  }

  details.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (state.isSending) return;
    const fields = ["name", "phone", "email", "shop_name", "start_date"].map((name) => details.elements[name]);
    const wrong = fields.filter((field) => {
      field.classList.toggle("is-wrong", Boolean(getProblem(field)));
      return getProblem(field);
    });
    if (wrong.length) {
      el("details-message").textContent = getProblem(wrong[0]);
      wrong[0].focus();
      return;
    }
    const button = el("btn-send");
    state.isSending = true;
    button.disabled = true;
    button.textContent = "Sending";
    try {
      const sent = await request("", {
        foods: state.foods,
        photo_id: state.photo?.id || null,
        shop_number: state.shop || null,
        ...Object.fromEntries(fields.map((field) => [field.name, field.value.trim()])),
      });
      showSent(sent);
    } catch (err) {
      // Also when the answer to the first try was lost on the way.
      if (err.status === 409) await openForm();
      else el("details-message").textContent = err.message;
    } finally {
      state.isSending = false;
      button.disabled = false;
      button.textContent = "Send enquiry";
    }
  });

  el("btn-try-again").addEventListener("click", openForm);
  openForm();
})();
