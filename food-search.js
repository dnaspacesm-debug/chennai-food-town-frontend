/* Finds foods like a food delivery app: wrong spellings, other names and parts of a name.
   Used by the Menu boxes of the staff website and by the enquiry form of the customers.
   A food is { name, category, other_names: [] }. */
window.FoodSearch = (() => {
  // Spellings that mean the same word. The backend has the same list in food_service.py (WORD_SPELLINGS).
  const WORD_SPELLINGS = {
    rice: ["sadam", "satham", "sadham", "saadam", "saatham", "satam", "soru", "choru"],
    biryani: ["briyani", "biriyani", "biriani", "briani", "biriyaani", "beriyani", "biryany", "biriyany", "birani", "bryani"],
    sambar: ["sambhar", "sambaar", "saambaar", "saambar", "samber", "sambhaar"],
    coffee: ["kaapi", "kapi", "coffe", "cofee", "cofe", "coffie"],
    dosa: ["dosai", "thosai", "dhosa", "dosha", "thosa", "dosay"],
    idli: ["idly", "idlie", "iddli", "iddly", "idely"],
    vada: ["vadai", "wada", "vade", "vadaa"],
    poori: ["puri", "pori", "boori"],
    parotta: ["porotta", "barotta", "parota", "barota", "purotta", "paratta"],
    chapati: ["chapathi", "chappathi", "chappati", "chapatti"],
    curd: ["thayir", "thayiru"],
    lemon: ["elumichai"],
    tomato: ["thakkali"],
    coconut: ["thengai"],
    chicken: ["chiken", "chikken", "chickan", "chikan", "kozhi"],
    mutton: ["muttan", "muton", "motton"],
    mushroom: ["kaalan", "kalan", "mashroom", "mushrom"],
    egg: ["muttai"],
    fish: ["meen"],
    prawn: ["shrimp", "eral", "iral"],
    veg: ["vegetable", "veggie"],
    paneer: ["panneer", "panner", "panir", "paner"],
    shawarma: ["shawerma", "shwarma", "shavarma", "sharwama", "shawrma"],
    naan: ["nan"],
    noodle: ["noodel", "nudle", "noddle"],
  };
  const WORD_BY_SPELLING = new Map(
    Object.entries(WORD_SPELLINGS).flatMap(([word, spellings]) => spellings.map((s) => [s, word]))
  );
  // Too common to say on their own which food is meant.
  const COMMON_WORDS = new Set([
    "rice", "fried", "fry", "special", "hot", "fresh", "veg", "egg", "chicken", "mutton", "fish", "prawn", "masala", "roll",
    "mini", "full", "plain", "south", "north", "indian", "and", "the", "with",
  ]);

  const keys = new Map();
  // The same text for all spellings of a food: "Chiken Briyanis" and "chicken biryani" are one.
  function toKey(name) {
    const text = String(name || "").toLowerCase();
    if (!keys.has(text)) {
      const words = text.replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim().split(" ");
      const simplify = (word) => {
        const single = word.length > 3 ? word.replace(/s$/, "") : word;
        return WORD_BY_SPELLING.get(word) || WORD_BY_SPELLING.get(single) || single;
      };
      if (keys.size > 5000) keys.clear();
      keys.set(text, words.map(simplify).join(" "));
    }
    return keys.get(text);
  }

  const getNames = (food) => [food.name, ...food.other_names];

  // How many letters have to be changed, added, removed or swapped with the next one.
  function countEdits(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let older = [];
    let before = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i += 1) {
      const row = [i];
      for (let j = 1; j <= b.length; j += 1) {
        const isSame = a[i - 1] === b[j - 1];
        row[j] = Math.min(before[j] + 1, row[j - 1] + 1, before[j - 1] + (isSame ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
          row[j] = Math.min(row[j], older[j - 2] + 1);
        }
      }
      older = before;
      before = row;
    }
    return before[b.length];
  }

  // The word without its vowels and double letters: "beryaanni" and "biryani" both give "brn".
  function getSound(word) {
    const letters = word.replace(/([bcdgkpt])h/g, "$1").replace(/[ck]+/g, "k").replace(/w/g, "v");
    return (letters[0] + letters.slice(1).replace(/[aeiouy]/g, "")).replace(/(.)\1+/g, "$1");
  }

  // Whether `typed` is probably a wrong spelling of `word`. Short words and numbers must be right.
  function isMisspelled(typed, word, isSearch = false) {
    if (typed.length < 4 || word.length < 4 || /\d/.test(typed + word)) return false;
    if (typed[0] !== word[0]) return false;
    const shorter = Math.min(typed.length, word.length);
    const allowed = shorter < 5 ? Number(isSearch) : shorter < 8 ? 1 : 2;
    if (countEdits(typed, word, allowed) <= allowed) return true;
    return getSound(typed).length > 2 && getSound(typed) === getSound(word) && countEdits(typed, word, 3) <= 3;
  }

  // 0 is the best. -1: the typed word is not in this name.
  function rateWord(typed, words) {
    if (words.includes(typed)) return 0;
    if (words.some((word) => word.startsWith(typed))) return 1;
    // A word that is still being typed, such as "birya" or "briya".
    if (typed.length > 2 && words.some((word) => word.includes(typed))) return 2;
    if (words.some((word) => isMisspelled(typed, word, true))) return 3;
    if (typed.length > 3 && words.some((word) => word.length > typed.length && isMisspelled(typed, word.slice(0, typed.length)))) {
      return 4;
    }
    return -1;
  }

  // All typed words are in the name. 0 is the best, -1 is no match.
  function rateName(query, name) {
    const key = toKey(name);
    if (key === query) return 0;
    if (key.startsWith(query)) return 1;
    const rates = query.split(" ").map((typed) => rateWord(typed, key.split(" ")));
    if (!rates.includes(-1)) return 2 + Math.max(...rates);
    // "icecream", "bisibelabath"
    const joined = [query, key].map((text) => text.replaceAll(" ", ""));
    if (joined[0].length > 3 && joined[1].includes(joined[0])) return 4;
    return isMisspelled(...joined) ? 5 : -1;
  }

  // The part of "Hyderabadi biryani" that is known: every biryani is worth showing.
  function rateRelated(query, food) {
    const typed = query.split(" ").filter((word) => word.length > 3 && !COMMON_WORDS.has(word));
    const isIn = (name) => typed.some((word) => [0, 1, 3].includes(rateWord(word, toKey(name).split(" "))));
    if (isIn(food.category)) return 20;
    return getNames(food).some(isIn) ? 21 : -1;
  }

  function rateFood(query, food) {
    const rates = getNames(food)
      .map((name, i) => [rateName(query, name), i ? 0.5 : 0])
      .filter(([rate]) => rate >= 0)
      .map(([rate, extra]) => rate + extra);
    return rates.length ? Math.min(...rates) : rateRelated(query, food);
  }

  // Foods for the typed text, the best match first. Without a text all foods.
  // `isExact` leaves out foods that share only a part, such as other biryanis for "Hyderabadi biryani".
  function search(foods, text, isExact = false) {
    const query = toKey(text);
    if (!query) return [...foods];
    const rated = foods.map((food) => [rateFood(query, food), food]).filter(([rate]) => rate >= 0 && (!isExact || rate < 20));
    // Guesses are only useful when nothing fits better.
    const best = Math.min(...rated.map(([rate]) => rate));
    const shown = best < 5 ? rated.filter(([rate]) => rate < 5 || rate >= 20) : rated;
    return shown.sort((a, b) => a[0] - b[0]).map(([, food]) => food);
  }

  // The food that has this name, also in a known spelling.
  function find(foods, name) {
    const key = toKey(name);
    return key ? foods.find((food) => getNames(food).some((other) => toKey(other) === key)) : undefined;
  }

  // The same, and also for a wrong spelling, when exactly one food is meant and every word fits.
  function guess(foods, name) {
    const known = find(foods, name);
    if (known) return known;
    const words = toKey(name).split(" ");
    const fits = (other) => {
      const others = toKey(other).split(" ");
      if (others.length !== words.length) return isMisspelled(words.join(""), others.join("")) && words.join("")[1] === others.join("")[1];
      return words.every((word, i) => word === others[i] || isMisspelled(word, others[i]));
    };
    const found = foods.filter((food) => getNames(food).some(fits));
    return found.length === 1 && search(foods, name)[0] === found[0] ? found[0] : undefined;
  }

  return { COMMON_WORDS, toKey, getNames, find, guess, search };
})();
