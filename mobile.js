// Phone view: the top bar and the menu button leave together while the page moves down
// and come back together with the first move up. mobile.css does the moving, on phones only.
(() => {
  const shell = document.getElementById("app-main-shell");
  if (!shell) return;
  const STEP = 8; // smaller moves are a resting finger
  let last = window.scrollY;
  const onScroll = () => {
    // An iPhone lets the page swing past its ends. That is no move of the reader.
    const end = document.documentElement.scrollHeight - window.innerHeight;
    const now = Math.min(Math.max(0, window.scrollY), Math.max(0, end));
    if (now > 0 && Math.abs(now - last) < STEP) return;
    shell.classList.toggle("is-reading", now > 0 && now > last);
    last = now;
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  // A newly opened page starts with its bar.
  document.querySelector(".exec-sidebar-nav")?.addEventListener("click", () => shell.classList.remove("is-reading"));
})();
