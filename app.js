(() => {
  // Set this to your deployed backend URL (e.g. "https://your-backend.vercel.app") when deploying frontend separately.
  // Leave empty ("") when running locally on http://127.0.0.1:8000 where FastAPI serves both frontend and API.
  const API_BASE_URL = (window.API_BASE_URL || "").replace(/\/+$/, "");
  const API_BASE = "/api/v1";

  function getCurrentYearMonth() {
    return new Date().toISOString().slice(0, 7);
  }

  function shiftYearMonth(ym, delta) {
    const [yStr, mStr] = (ym || getCurrentYearMonth()).split("-");
    const year = parseInt(yStr, 10);
    const month = parseInt(mStr, 10) - 1 + delta;
    const d = new Date(Date.UTC(year, month, 1));
    return d.toISOString().slice(0, 7);
  }

  const state = {
    billingMonth: localStorage.getItem("cft_billing_month") || getCurrentYearMonth(),
    _autoMonthChecked: false,
    shops: [],
    quickShopFilters: [],
    quickShopSort: "",
    quickShopView: "",
    quickShopSearch: "",
    // How many shops the list shows, and how many "Load More" adds.
    quickShopPage: 1,
    quickShopPageKey: "",
    isShopSelectionMode: false,
    selectedShopIds: new Set(),
    bills: [],
    mailMode: false,
    isDeletingBills: false,
    selectedMailShopIds: new Set(),
    mailSending: false,
    warningMailStatus: new Map(),
    billFilters: [],
    billSort: "",
    billPage: 1,
    billPageKey: "",
    allEbRecords: [],
    uploadHistory: { total_uploads: 0, uploads: [] },
    uploadHistoryPage: 1,
    activeShopModalId: null,
    selectedBillingShopId: null,
    selectedShopHistoryBills: [],
    activeShopBill: null,
    billingPeriodMode: "full",
    charts: {
      shopBillPie: null,
      shopTrendBar: null,
    },
    ebRecord: null,
    selectedEbShopId: "",
    overdueSettlements: [],
    leavingSettlements: [],
    ebModalEditMode: false,
    ebMeterInitialSnapshot: null,
    submeterInitialSnapshot: null,
    moneyLog: null,
    moneyLogError: "",
    moneyRange: "month",
    // The day chosen on the Collections page. Empty means today.
    moneyDay: "",
    moneyModes: [],
    moneySearch: "",
    moneyPage: 1,
    moneyPageKey: "",
    collectStatuses: [],
    collectSearch: "",
    collectPage: 1,
    collectPageKey: "",
    colPayMethod: "Cash",
    isCollectionDirty: false,
    isSavingCollection: false,
    selectedFile: null,
    selectedExtraFile: null,
    lastWarnings: [],
    lastAlerts: [],
    authToken: localStorage.getItem("pms_auth_token") || "",
    currentUser: null,
    permissions: {},
    allRolesPermissions: {},
    usersList: [],
    branch: "",
    isAllBranches: false,
  };

  // --- Branches: each branch has its own data. Only the MD can change between them. ---
  const BRANCH_STORAGE_KEY = "cft_branch";
  const ALL_BRANCHES = "all";
  // Everything on the pages that shows the shops, bills or people of one branch.
  const BRANCH_LISTS = [
    "dashboard-quick-shops-grid",
    "shops-card-grid",
    "billing-cards-grid",
    "eb-cards-grid",
    "collect-grid",
    "money-rows",
    "money-people",
    "approval-list",
    "approval-person",
    "enquiry-shops",
    "enquiry-rows",
    "history-year-menu",
    "history-rows",
    "history-tabs",
    "history-shops",
    "history-agreement",
    "history-owner",
    "access-user-list",
    "vacate-notice-list",
    "settlement-rows",
  ];

  const getBranches = () => state.currentUser?.branches || [];
  const canChangeBranch = () => getBranches().length > 1;

  // "Both" is only for the dashboard. The other pages show the branch that was open last.
  function showsAllBranches() {
    return (
      state.isAllBranches && canChangeBranch() && document.querySelector(".nav-tab.active")?.dataset.tab === "overview"
    );
  }

  // The branches on the page now. Changes when the data on the page has to be loaded again.
  const branchView = () => (showsAllBranches() ? ALL_BRANCHES : state.branch);

  function initBranch() {
    const saved = localStorage.getItem(BRANCH_STORAGE_KEY);
    const ids = getBranches().map((branch) => branch.id);
    state.isAllBranches = !ids.includes(saved);
    state.branch = ids.includes(saved) ? saved : ids[0] || "";
    renderBranch();
  }

  // Enquiries for another branch that nobody has opened yet.
  function branchNews(id) {
    const count = id === branchView() ? 0 : newEnquiries.counts.get(id);
    return count ? `<em class="branch-news" title="New enquiries">${count}<span class="sr-only"> new</span></em>` : "";
  }

  // The choice beside the MD's name, or the name of the branch under the logo for everybody else.
  function renderBranch() {
    const branches = getBranches();
    const isDashboard = document.querySelector(".nav-tab.active")?.dataset.tab === "overview";
    const options = isDashboard ? [{ id: ALL_BRANCHES, name: "Both" }, ...branches] : branches;
    const open = options.find(({ id }) => id === branchView());
    const btn = document.getElementById("btn-branch-switch");
    btn.classList.toggle("hidden", !canChangeBranch());
    btn.innerHTML = `<span>${escapeHtml(open?.name || "")}</span>${DROP_ARROW}${branches.map(({ id }) => branchNews(id)).join("")}`;
    if (!canChangeBranch()) closeDropMenu(btn);
    document.getElementById("branch-switch").innerHTML = options
      .map(({ id, name }) => dropOption(`data-branch="${escapeHtml(id)}"`, id === branchView(), escapeHtml(name), branchNews(id)))
      .join("");
    // On the Dashboard the branches stand beside each other in the top bar.
    const seg = document.getElementById("desk-branches");
    seg.classList.toggle("hidden", !isDashboard || !canChangeBranch());
    seg.innerHTML = [...branches, { id: ALL_BRANCHES, name: "Both" }]
      .map(({ id, name }) => `<button type="button" data-branch="${escapeHtml(id)}" aria-pressed="${id === branchView()}">${escapeHtml(name)}${branchNews(id)}</button>`)
      .join("");
    const taglineEl = document.querySelector(".exec-sidebar-tagline");
    const ownBranch = canChangeBranch() ? null : branches.find(({ id }) => id === state.branch);
    taglineEl.classList.toggle("is-branch", Boolean(ownBranch));
    taglineEl.textContent = ownBranch?.name || "Good Food. Happy People.";
  }

  // --- Small drop-down lists: the branch, the month and the unsettled months ---
  const DROP_ARROW =
    '<svg class="drop-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

  const dropOption = (attrs, isChosen, label, note = "") =>
    `<button type="button" ${attrs} aria-pressed="${isChosen}"><span>${label}</span>${note}</button>`;

  function closeDropMenu(btn) {
    btn.setAttribute("aria-expanded", "false");
    document.getElementById(btn.getAttribute("aria-controls")).classList.add("hidden");
  }

  function initDropMenu(buttonId, onPick) {
    const btn = document.getElementById(buttonId);
    const menu = document.getElementById(btn.getAttribute("aria-controls"));
    const isOpen = () => !menu.classList.contains("hidden");
    btn.addEventListener("click", () => {
      if (isOpen()) {
        closeDropMenu(btn);
        return;
      }
      menu.classList.remove("hidden");
      btn.setAttribute("aria-expanded", "true");
      (menu.querySelector('[aria-pressed="true"]') || menu.querySelector("button"))?.focus({ preventScroll: true });
    });
    menu.addEventListener("click", (e) => {
      const option = e.target.closest("button");
      if (!option) return;
      closeDropMenu(btn);
      btn.focus({ preventScroll: true });
      onPick(option.dataset);
    });
    document.addEventListener("click", (e) => {
      if (isOpen() && !btn.contains(e.target) && !menu.contains(e.target)) closeDropMenu(btn);
    });
    [btn, menu].forEach((el) =>
      el.addEventListener("keydown", (e) => {
        if (!isOpen() || !["Escape", "ArrowDown", "ArrowUp"].includes(e.key)) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.key === "Escape") {
          closeDropMenu(btn);
          btn.focus({ preventScroll: true });
          return;
        }
        const options = [...menu.querySelectorAll("button")];
        const at = options.indexOf(document.activeElement) + (e.key === "ArrowDown" ? 1 : -1);
        options[(at + options.length) % options.length]?.focus();
      })
    );
  }

  async function openBranch(id) {
    if (id === branchView()) return;
    if (Object.keys(accessPage.draft).length > 0) {
      const text = "The role changes that are not saved yet are lost.";
      if (!(await confirmAction(text, "Change the branch?", "Change"))) return;
    }
    state.isAllBranches = id === ALL_BRANCHES;
    if (!state.isAllBranches) state.branch = id;
    localStorage.setItem(BRANCH_STORAGE_KEY, id);
    await reloadBranch();
  }

  async function reloadBranch() {
    clearBranchData();
    renderBranch();
    renderOverview();
    try {
      await loadAllData(false);
      await loadAccessControlData();
      applyRolePermissionsToUI();
      loadTabData(document.querySelector(".nav-tab.active")?.dataset.tab);
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  // Nothing of one branch may stay on the page when another branch or another user is opened.
  function clearBranchData() {
    Object.assign(state, {
      shops: [],
      bills: [],
      allEbRecords: [],
      enquiries: [],
      unsentRejections: [],
      shopSlots: [],
      foodSellers: null,
      foods: null,
      foodCategories: [],
      shopHistory: null,
      moneyLog: null,
      moneyLogError: "",
      deletedSlots: {},
      uploadHistory: { total_uploads: 0, uploads: [] },
      auditPages: {},
      lastWarnings: [],
      lastAlerts: [],
      selectedEbShopId: "",
      ebRecord: null,
      selectedBillingShopId: null,
      selectedShopHistoryBills: [],
      activeShopBill: null,
      activeShopModalId: null,
      historyYear: "",
      historyPage: 1,
      isShopSelectionMode: false,
      mailMode: false,
      quickShopPageKey: "",
      billPageKey: "",
      overdueSettlements: [],
      leavingSettlements: [],
      moneyPageKey: "",
      collectPageKey: "",
    });
    resetDashPast();
    state.selectedShopIds.clear();
    state.selectedMailShopIds.clear();
    BRANCH_LISTS.forEach((id) => document.getElementById(id).replaceChildren());
    state.warningMailStatus.clear();
    accessPage.draft = {};
    resetEnquiryDesk();
    Object.assign(settlementPage, { month: "", data: null, error: "" });
    closeVacateNotices();
  }

  // The same request for each branch on the page. With "Both", every list item gets the branch it belongs to.
  async function requestEachBranch(url, options = {}) {
    const view = branchView();
    if (view !== ALL_BRANCHES) return [await apiRequest(url, options)];
    const answers = await Promise.all(
      getBranches().map(async (branch) => {
        const data = await apiRequest(url, { ...options, branch: branch.id });
        return tagWithBranch(data, branch);
      })
    );
    return view === branchView() ? answers : requestEachBranch(url, options);
  }

  function tagWithBranch(data, branch) {
    const tagList = (list) => list.map((item) => (item && typeof item === "object" ? { ...item, branch } : item));
    if (Array.isArray(data)) return tagList(data);
    return Object.fromEntries(
      Object.entries(data || {}).map(([key, value]) => [key, Array.isArray(value) ? tagList(value) : value])
    );
  }

  // Shop 1 of each branch, then Shop 2 of each branch.
  function sortByShopNumber(items) {
    return showsAllBranches() ? orderByShopNumber(items) : items;
  }

  function orderByShopNumber(items) {
    const number = (item) => (item.shop_numbers || []).join(", ") || String(item.sno || "");
    return [...items].sort((a, b) => number(a).localeCompare(number(b), undefined, { numeric: true }));
  }

  async function requestBranchList(url, options) {
    return sortByShopNumber((await requestEachBranch(url, options)).flat());
  }

  // With "Both", two shops have the same number, so the branch stands behind it.
  const withBranch = (text, item) => (item?.branch ? `${text} \u00b7 ${item.branch.name}` : text);
  const branchOrder = (item) => getBranches().findIndex(({ id }) => id === item.branch?.id);
  const branchLetter = (item) => (item?.branch ? item.branch.name.charAt(0) : "");

  // --- Helpers ---
  function getBillPaidAmount(bill) {
    if (!bill) return 0;
    if (bill.paid_paise && typeof bill.paid_paise === "object") {
      const pSum = Object.values(bill.paid_paise).reduce((a, v) => a + (Number(v) || 0), 0);
      if (pSum > 0) return Math.round(pSum) / 100;
    }
    const bucketSum =
      Number(bill.eb_paid_online || 0) +
      Number(bill.paid_acc_and_cash || 0) +
      Number(bill.paid_gst || 0);
    return bucketSum > 0 ? Math.round(bucketSum * 100) / 100 : Number(bill.total_paid || 0);
  }

  function getBillPendingBalance(bill) {
    if (!bill) return 0;
    const totalBilled = Number(bill.monthly_total || 0);
    const prevOut = Number(bill.previous_outstandings || 0);
    const paid = getBillPaidAmount(bill);
    const computed = Math.round((totalBilled + prevOut - paid) * 100) / 100;
    if (bill.total_balance !== undefined && bill.total_balance !== null) {
      return Math.min(Number(bill.total_balance), computed);
    }
    return computed;
  }

  function cleanMojibake(str) {
    if (str === null || str === undefined) return "";
    let s = String(str);
    // Repair double-encoded UTF-8 (cp1252/latin-1) sequences back to clean Unicode (e.g. INR symbol)
    const replacements = [
      [/\u00c3\u00a2\u00e2\u201a\u00ac\u00c5\u00a1\u00c2\u00b9|\u00c3\u00a2\u00e2\u20ac\u00b9|\u00e2\u201a\u00b9/g, "\u20b9"],
      [/\u00c3\u00a2\u00e2\u201a\u00ac\u00e2\u20ac\u009d|\u00e2\u20ac\u201d/g, "\u2014"],
      [/\u00c3\u00a2\u00e2\u201a\u00ac\u00e2\u20ac\u009c|\u00e2\u20ac\u201c/g, "\u2013"],
      [/\u00c3\u201a\u00c2\u00b7|\u00c2\u00b7/g, "\u00b7"],
      [/\u00c3\u00a2\u00c5\u201c\u00e2\u20ac\u009c|\u00e2\u0153\u201c/g, "\u2713"],
    ];
    for (const [rx, rep] of replacements) {
      s = s.replace(rx, rep);
    }
    if (/[\u00c2\u00c3\u00e2]/.test(s)) {
      try {
        const bytes = new Uint8Array(Array.from(s, (ch) => ch.charCodeAt(0) & 0xff));
        const decoded = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
        if (decoded) s = decoded;
      } catch (_err) {
        // Ignore non-UTF8 sequences
      }
    }
    return s;
  }

  function formatCurrency(val) {
    const num = Number(val || 0);
    return cleanMojibake(
      "\u20b9" +
        num.toLocaleString("en-IN", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })
    );
  }

  function escapeHtml(text) {
    if (text === null || text === undefined) return "";
    return cleanMojibake(String(text))
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  const LOADER_SHOW_DELAY_MS = 250;
  const LOADER_MIN_VISIBLE_MS = 400;
  // Stay up briefly after the last request so back-to-back requests show one loader, not several.
  const LOADER_SETTLE_MS = 300;
  let globalLoaderCount = 0;
  let globalLoaderShowTimer = null;
  let globalLoaderHideTimer = null;
  let globalLoaderShownAt = 0;
  let globalLoaderIsVisible = false;

  function _applyGlobalLoaderVisible(visible, label = "") {
    const overlay = document.getElementById("global-loader-overlay");
    const labelEl = document.getElementById("global-loader-label");
    if (!overlay) return;
    if (visible) {
      globalLoaderIsVisible = true;
      globalLoaderShownAt = Date.now();
      if (labelEl) {
        if (label) {
          labelEl.textContent = label;
          labelEl.classList.remove("hidden");
        } else {
          labelEl.textContent = "";
          labelEl.classList.add("hidden");
        }
      }
      overlay.setAttribute("aria-busy", "true");
      overlay.setAttribute("aria-hidden", "false");
      overlay.classList.add("is-visible");
    } else {
      globalLoaderIsVisible = false;
      globalLoaderShownAt = 0;
      overlay.setAttribute("aria-busy", "false");
      overlay.setAttribute("aria-hidden", "true");
      overlay.classList.remove("is-visible");
    }
  }

  function showGlobalLoader(label = "") {
    globalLoaderCount += 1;
    if (globalLoaderHideTimer) {
      clearTimeout(globalLoaderHideTimer);
      globalLoaderHideTimer = null;
    }
    if (globalLoaderIsVisible) return;
    if (!globalLoaderShowTimer) {
      globalLoaderShowTimer = setTimeout(() => {
        globalLoaderShowTimer = null;
        if (globalLoaderCount > 0 && !globalLoaderIsVisible) {
          _applyGlobalLoaderVisible(true, label);
        }
      }, LOADER_SHOW_DELAY_MS);
    }
  }

  function hideGlobalLoader(isAtOnce = false) {
    globalLoaderCount = Math.max(0, globalLoaderCount - 1);
    if (globalLoaderCount > 0) return;

    if (globalLoaderShowTimer) {
      clearTimeout(globalLoaderShowTimer);
      globalLoaderShowTimer = null;
    }

    if (!globalLoaderIsVisible) return;

    const elapsed = Date.now() - globalLoaderShownAt;
    if (isAtOnce) {
      clearTimeout(globalLoaderHideTimer);
      globalLoaderHideTimer = null;
      _applyGlobalLoaderVisible(false);
      return;
    }
    const remaining = Math.max(LOADER_SETTLE_MS, LOADER_MIN_VISIBLE_MS - elapsed);
    if (!globalLoaderHideTimer) {
      globalLoaderHideTimer = setTimeout(() => {
        globalLoaderHideTimer = null;
        if (globalLoaderCount === 0 && globalLoaderIsVisible) {
          _applyGlobalLoaderVisible(false);
        }
      }, remaining);
    }
  }

  // While a quiet task runs, no request shows the loader over the page.
  let quietTaskCount = 0;
  async function quietly(task) {
    quietTaskCount += 1;
    try {
      return await task();
    } finally {
      quietTaskCount -= 1;
    }
  }

  // Keep one loader up for a whole multi-request task.
  async function withGlobalLoader(task) {
    if (quietTaskCount > 0) return task();
    showGlobalLoader();
    try {
      return await task();
    } finally {
      hideGlobalLoader();
    }
  }

  function showToast(message, type = "success") {
    const container = document.getElementById("toast-container");
    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 3500);
  }

  const apiCache = new Map();
  const API_CACHE_TTL_MS = 30000;
  // Goes up when a save or delete starts and when it ends. An answer that was read in between may be out of date.
  let writeCount = 0;

  // showLoader: false is for actions that show their own progress, such as the mail buttons.
  async function apiRequest(
    url,
    { showLoader = quietTaskCount === 0, branch, isPendingDelete = false, ...options } = {}
  ) {
    const view = branchView();
    const branchId = branch || state.branch;
    const method = (options.method || "GET").toUpperCase();
    const isGet = method === "GET";
    const roleKey = state.currentUser?.role || "";
    const cacheKey = `${state.currentUser?.id || ""}:${roleKey}:${branchId}:${url}`;

    // A delete that still waits for Undo goes to the server first, so that saves and deletes keep their order.
    if (!isGet && !isPendingDelete) await finishPendingDelete();

    const markWrite = () => {
      writeCount += 1;
      apiCache.clear();
    };
    if (!isGet) {
      markWrite();
    } else if (apiCache.has(cacheKey)) {
      const cached = apiCache.get(cacheKey);
      if (Date.now() - cached.ts < API_CACHE_TTL_MS) {
        return cached.data;
      }
    }

    const writesBefore = writeCount;
    const fetchOptions = { ...options };
    if (state.authToken) {
      fetchOptions.headers = {
        Authorization: `Bearer ${state.authToken}`,
        ...(canChangeBranch() && branchId ? { "X-Branch": branchId } : {}),
        ...(fetchOptions.headers || {}),
      };
    }
    if (
      typeof fetchOptions.body === "string" &&
      !(fetchOptions.headers && (fetchOptions.headers["Content-Type"] || fetchOptions.headers["content-type"]))
    ) {
      fetchOptions.headers = {
        "Content-Type": "application/json",
        ...(fetchOptions.headers || {}),
      };
    }
    const fullUrl = url.startsWith("http") ? url : `${API_BASE_URL}${url}`;
    if (showLoader) showGlobalLoader();
    let response;
    try {
      response = await fetch(fullUrl, fetchOptions);
    } finally {
      if (showLoader) hideGlobalLoader();
      if (!isGet) markWrite();
    }
    if (response.status === 401 && !url.includes("/auth/login")) {
      logoutUser("Session expired. Please sign in again.");
      throw new Error("Session expired. Please sign in again.");
    }
    const contentType = response.headers.get("content-type") || "";
    const data = contentType.includes("application/json")
      ? await response.json()
      : contentType.includes("application/pdf") || contentType.startsWith("image/")
        ? await response.blob()
        : await response.text();
    if (!response.ok) {
      let detail = "Request failed";
      if (data && Array.isArray(data.detail)) {
        detail = data.detail
          .map((item) => (item && item.msg ? item.msg : JSON.stringify(item)))
          .join("; ");
      } else if (data && data.detail) {
        detail =
          typeof data.detail === "string"
            ? data.detail
            : JSON.stringify(data.detail);
      } else if (typeof data === "string" && data) {
        detail = data;
      }
      throw new Error(detail);
    }
    if (isGet) {
      // The branch was changed while this was loading, so this answer does not belong on the page.
      if (!branch && state.currentUser && view !== branchView()) {
        return apiRequest(url, { showLoader, ...options });
      }
      if (writesBefore === writeCount) apiCache.set(cacheKey, { data, ts: Date.now() });
    }
    return data;
  }

  let _ignoringGlobalPopstate = false;
  let _ignoringShopsPopstate = false;
  let _allowWebsiteExit = false;

  function openModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    const wasHidden = el.classList.contains("hidden");
    el.classList.remove("hidden");
    if (wasHidden) window.cftMotion.windowOpened(el);
    document.body.classList.add("modal-open");
    if (wasHidden && id !== "exit-website-modal") {
      if (!window.history.state || window.history.state.modalId !== id) {
        window.history.pushState({ modalOpen: true, modalId: id }, "");
      }
    }
  }

  function closeModal(id, fromPopstate = false) {
    const el = document.getElementById(id);
    if (el && !el.classList.contains("hidden")) {
      el.classList.add("hidden");
      window.cftMotion.windowClosed(el);
    }
    if (!document.querySelector(".modal:not(.hidden)")) {
      document.body.classList.remove("modal-open");
    }
    if (
      !fromPopstate &&
      id !== "exit-website-modal" &&
      window.history.state &&
      window.history.state.modalOpen &&
      window.history.state.modalId === id
    ) {
      _ignoringGlobalPopstate = true;
      window.history.back();
    }
  }

  let _pendingGlobalConfirmResolve = null;

  // --- Dustbin animation, shared by every delete button ---
  // The bin opens, the cards or rows drop in and the lid closes. After that, Undo is offered.
  function openDustbin(sources) {
    const stage = document.createElement("div");
    stage.className = "bin-stage";
    stage.setAttribute("aria-hidden", "true");
    stage.innerHTML = `
      <svg class="bin-back" viewBox="0 0 120 140"><ellipse cx="60" cy="42" rx="41" ry="6" fill="#2b2260"/></svg>
      <svg class="bin-front" viewBox="0 0 120 140">
        <defs><linearGradient id="bin-colour" x1="0" x2="1"><stop stop-color="#9b8bf5"/><stop offset="1" stop-color="#4a3ab0"/></linearGradient></defs>
        <path d="M18 42a42 6 0 0 0 84 0l-7 82a10 10 0 0 1-10 9H35a10 10 0 0 1-10-9z" fill="url(#bin-colour)"/>
        <path d="M43 68l3 46M60 70v45M77 68l-3 46" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="5" stroke-linecap="round"/>
      </svg>
      <svg class="bin-top" viewBox="0 0 120 140">
        <g class="bin-lid"><path d="M47 32v-5a6 6 0 0 1 6-6h14a6 6 0 0 1 6 6v5" fill="none" stroke="#4a3ab0" stroke-width="6"/><rect x="12" y="31" width="96" height="18" rx="8" fill="url(#bin-colour)"/></g>
      </svg>`;
    document.body.append(stage);

    const move = (el, frames, duration, options = {}) =>
      el.animate(frames, { duration, easing: "ease-out", fill: "both", ...options }).finished;
    const parts = [...stage.querySelectorAll("svg")];
    const lid = stage.querySelector(".bin-lid");
    const moveBin = (frames, duration, options) =>
      Promise.all(parts.map((el) => move(el, frames, duration, options)));
    const opened = "translate(6px, -6px) rotate(72deg)";

    move(stage, [{ opacity: 0 }, { opacity: 1 }], 200);
    moveBin(
      [{ transform: "translateY(60px) scale(0.6)" }, { transform: "none" }],
      220,
      { easing: "cubic-bezier(0.3, 1.5, 0.5, 1)" }
    );
    const ready = move(lid, [{ transform: "none" }, { transform: opened }], 180, {
      delay: 120,
      easing: "cubic-bezier(0.3, 1.4, 0.5, 1)",
    });

    const close = async () => {
      stage.classList.add("is-closing");
      await move(lid, [{ transform: opened }, { transform: "none" }], 130, { easing: "ease-in" });
      await moveBin(
        [
          { transform: "none" },
          { transform: "translateY(4px) scale(1.06, 0.94)", offset: 0.4 },
          { transform: "none" },
        ],
        160
      );
    };
    const leave = async () => {
      await move(stage, [{ opacity: 1 }, { opacity: 0 }], 140);
      stage.remove();
    };

    const dropItem = async (source, index) => {
      const from = source.getBoundingClientRect();
      const item = document.createElement("div");
      item.className = "bin-item";
      item.innerHTML = '<div class="bin-item-copy"></div><div class="bin-item-mini"><i></i><i></i><i></i></div>';
      const copy = source.cloneNode(true);
      copy.removeAttribute("id");
      copy.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
      if (source.tagName === "TR") {
        [...copy.cells].forEach((cell, i) => (cell.style.width = `${source.cells[i].offsetWidth}px`));
        const table = document.createElement("table");
        table.className = source.closest("table").className;
        table.append(document.createElement("tbody"));
        table.tBodies[0].append(copy);
        item.firstChild.append(table);
      } else {
        item.firstChild.append(copy);
      }
      Object.assign(item.style, {
        left: `${from.left}px`,
        top: `${from.top}px`,
        width: `${from.width}px`,
        height: `${from.height}px`,
      });
      stage.append(item);
      source.style.visibility = "hidden";

      const [width, height] = [62, 48];
      const left = window.innerWidth / 2 - width / 2;
      const top = window.innerHeight / 2 - 20;
      const small = { left: `${left}px`, width: `${width}px`, height: `${height}px` };
      const delay = index * 90;
      move(item.firstChild, [{ opacity: 1 }, { opacity: 0 }], 180, { delay: delay + 40 });
      move(item.lastChild, [{ opacity: 0 }, { opacity: 1 }], 160, { delay: delay + 130 });
      await move(item, [{}, { ...small, top: `${top - 74}px`, transform: "rotate(-9deg)" }], 300, {
        delay,
        easing: "cubic-bezier(0.5, 0, 0.2, 1)",
      });
      await move(
        item,
        [
          { ...small, top: `${top - 74}px`, transform: "rotate(-9deg)" },
          { ...small, top: `${top + 62}px`, transform: "rotate(5deg) scale(0.9)" },
        ],
        210,
        { easing: "cubic-bezier(0.55, 0, 0.9, 0.6)" }
      );
      item.remove();
    };

    return {
      ready,
      drop: async () => {
        // A long list of shops would only blur together, so at most three of them are shown falling.
        await Promise.all(sources.filter((el) => el && el.isConnected).slice(0, 3).map(dropItem));
        // The page goes on with the new list while the bin closes and leaves.
        close().then(leave);
      },
    };
  }

  // --- Undo after every delete ---
  // The item leaves the page at once, but the server deletes it only when the Undo time is over. So Undo
  // has nothing to repair, and a page that is closed too early deletes nothing.
  const UNDO_SECONDS = 6;
  const UNDO_HINT = `You can undo it for ${UNDO_SECONDS} seconds.`;
  let pendingDelete = null;

  // Data that is loaded while a delete waits still has the item in it.
  function withoutDeleted(key, value) {
    const hide = pendingDelete?.hide[key];
    return hide && value ? hide(value) : value;
  }

  // sources: the elements that drop into the bin.
  // hide: for each part of the state, how to take the item out of it.
  // render: draws the page again. reload: loads the data again, if it changed while the delete was waiting.
  // findBack: the element that is there again after Undo.
  async function deleteWithUndo({ label, sources, hide, render, reload, request, onDeleted, findBack }) {
    await finishPendingDelete();
    const bin = openDustbin(sources);
    await bin.ready;
    await bin.drop();
    const keys = Object.keys(hide);
    const entry = { hide, render, reload, request, onDeleted, before: {}, after: {} };
    pendingDelete = entry;
    keys.forEach((key) => {
      entry.before[key] = state[key];
      state[key] = withoutDeleted(key, state[key]);
      entry.after[key] = state[key];
    });
    render();
    sources.forEach((el) => el && (el.style.visibility = ""));
    entry.bar = window.cftMotion.showUndoBar({
      label,
      seconds: UNDO_SECONDS,
      onUndo: async () => {
        pendingDelete = null;
        await bringBack(entry);
        return findBack?.();
      },
      onEnd: finishPendingDelete,
    });
  }

  async function bringBack({ before, after, render, reload }) {
    if (!state.currentUser) return;
    const keys = Object.keys(before);
    if (keys.every((key) => state[key] === after[key])) {
      keys.forEach((key) => (state[key] = before[key]));
      render();
      return;
    }
    // Another month, branch or a newer answer is on the page now.
    try {
      await reload();
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  function finishPendingDelete() {
    const entry = pendingDelete;
    if (!entry) return Promise.resolve();
    entry.sending ??= (async () => {
      entry.bar.close();
      let result;
      try {
        result = await entry.request();
      } catch (err) {
        if (pendingDelete === entry) pendingDelete = null;
        showToast(err.message || "Nothing was deleted. Please try again.", "error");
        await bringBack(entry);
        return;
      }
      if (pendingDelete === entry) pendingDelete = null;
      Promise.resolve(entry.onDeleted(result)).catch((err) => showToast(err.message, "error"));
    })();
    return entry.sending;
  }

  window.addEventListener("beforeunload", (e) => {
    if (pendingDelete) e.preventDefault();
  });

  // `art` is a drawing in the place of the tick.
  function confirmAction(message, title = "Confirm Action", confirmText = "Confirm", art = "") {
    if (_pendingGlobalConfirmResolve) {
      _pendingGlobalConfirmResolve(false);
      _pendingGlobalConfirmResolve = null;
    }
    const titleEl = document.getElementById("global-confirm-title");
    const msgEl = document.getElementById("global-confirm-message");
    const okBtn = document.getElementById("btn-global-confirm-ok");
    if (titleEl) titleEl.textContent = title;
    if (msgEl) msgEl.textContent = message;
    if (okBtn) okBtn.textContent = confirmText;
    const artEl = document.getElementById("global-confirm-art");
    artEl.innerHTML = art;
    artEl.closest(".modal").classList.toggle("has-art", Boolean(art));

    openModal("global-confirm-modal");
    return new Promise((resolve) => {
      _pendingGlobalConfirmResolve = resolve;
    });
  }

  function initGlobalConfirmModal() {
    const finish = (result) => {
      closeModal("global-confirm-modal");
      if (_pendingGlobalConfirmResolve) {
        const res = _pendingGlobalConfirmResolve;
        _pendingGlobalConfirmResolve = null;
        res(result);
      }
    };
    const okBtn = document.getElementById("btn-global-confirm-ok");
    const cancelBtn = document.getElementById("btn-global-confirm-cancel");
    const closeBtn = document.getElementById("global-confirm-close");
    const backdrop = document.getElementById("global-confirm-backdrop");
    if (okBtn) okBtn.addEventListener("click", () => finish(true));
    if (cancelBtn) cancelBtn.addEventListener("click", () => finish(false));
    if (closeBtn) closeBtn.addEventListener("click", () => finish(false));
    if (backdrop) backdrop.addEventListener("click", () => finish(false));
  }

  function formatMonthFull(ym) {
    const [year, month] = String(ym || "").split("-").map(Number);
    return year && month
      ? new Date(year, month - 1, 1).toLocaleString("en-IN", { month: "long", year: "numeric" })
      : "-";
  }

  function formatMonthPillShort(ym) {
    if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return "-";
    const [y, m] = ym.split("-");
    const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
    const mName = months[parseInt(m, 10) - 1] || m;
    return `${mName}-${y.slice(-2)}`;
  }

  function syncMonthBadges() {
    document.getElementById("global-billing-month").value = state.billingMonth;
    document.querySelectorAll("[data-month-badge]").forEach((el) => {
      el.textContent = state.billingMonth;
    });
    const repLabelText = document.getElementById("report-month-label-text");
    if (repLabelText) {
      repLabelText.textContent = formatMonthPillShort(state.billingMonth);
    } else {
      const repLabel = document.getElementById("btn-report-month-label");
      if (repLabel) {
        repLabel.textContent = formatMonthPillShort(state.billingMonth);
      }
    }
    document.getElementById("report-month-label-long").textContent = formatMonthFull(state.billingMonth);
    const billingMonthTitle = document.getElementById("billing-month-title");
    if (billingMonthTitle) billingMonthTitle.textContent = formatMonthFull(state.billingMonth);
    const ebHeaderMonthEl = document.getElementById("eb-header-month-label");
    if (state.billingMonth && /^\d{4}-\d{2}$/.test(state.billingMonth)) {
      const [yStr, mStr] = state.billingMonth.split("-");
      const mIdx = parseInt(mStr, 10) - 1;
      const fullMonths = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
      if (ebHeaderMonthEl && mIdx >= 0 && mIdx < 12) {
        ebHeaderMonthEl.textContent = `${fullMonths[mIdx]} ${yStr}`;
      }
      document.getElementById("eb-meter-editor-title").textContent = formatMonthFull(state.billingMonth);
    }
  }

  async function setBillingMonth(newMonth) {
    if (!newMonth) return;
    state.billingMonth = newMonth;
    localStorage.setItem("cft_billing_month", newMonth);
    state.isShopSelectionMode = false;
    state.selectedShopIds.clear();
    syncMonthBadges();
    await loadAllData(false);
    // Only refresh a bill window that is open; a closed one must not come back.
    const isBillOpen = !document.getElementById("shop-billing-modal").classList.contains("hidden");
    if (state.selectedBillingShopId && isBillOpen) {
      await openShopBillingDashboard(state.selectedBillingShopId);
    }
  }

  // --- DB Health ---
  async function checkDbHealth() {
    const pill = document.getElementById("db-status-pill");
    if (!pill) return;
    try {
      const data = await apiRequest("/health/db");
      pill.title = `MongoDB Connected: ${data.database}`;
      pill.className = "db-dot status-active";
    } catch (err) {
      pill.title = "MongoDB Disconnected";
      pill.className = "db-dot status-vacated";
    }
  }

  // --- Theme & Sidebar Drawer ---
  function applyTheme(theme) {
    const isDark = theme === "dark";
    document.documentElement.dataset.theme = isDark ? "dark" : "light";
    const iconEl = document.getElementById("theme-toggle-icon");
    if (iconEl) {
      iconEl.textContent = isDark ? "☀️" : "🌙";
    }
    if (typeof Chart !== "undefined") {
      Chart.defaults.color = isDark ? "#e2e8f0" : "#1e293b";
    }
  }

  function initThemeToggle() {
    const saved = localStorage.getItem("pms_theme") || "light";
    applyTheme(saved);
    const btn = document.getElementById("btn-theme-toggle");
    if (btn) {
      btn.addEventListener("click", () => {
        const next =
          document.documentElement.dataset.theme === "dark" ? "light" : "dark";
        localStorage.setItem("pms_theme", next);
        applyTheme(next);
      });
    }

    const sidebar = document.getElementById("app-sidebar");
    const backdrop = document.getElementById("sidebar-backdrop");
    const mobileBtn = document.getElementById("btn-mobile-menu");
    if (mobileBtn && sidebar && backdrop) {
      mobileBtn.addEventListener("click", () => {
        sidebar.classList.add("sidebar-open");
        backdrop.classList.remove("hidden");
      });
      backdrop.addEventListener("click", () => {
        sidebar.classList.remove("sidebar-open");
        backdrop.classList.add("hidden");
      });
    }
  }

  // --- Navigation Tabs ---
  const TAB_META = {
    overview: ["Dashboard", "Workspace / Executive Dashboard"],
    billing: ["Monthly Bills", "Workspace / Billing & Ledger"],
    eb: ["EB & Meters", "Workspace / Electricity & Sub-Meters"],
    collections: ["Collections", "Workspace / Collections"],
    shops: ["Shops", "Workspace / Master Directory"],
    settlement: ["Settlement", "Workspace / Settlement"],
    enquiries: ["Enquiries", "Workspace / Enquiries"],
    "shop-history": ["Shop History", "Workspace / Shop History"],
    access: ["Access", "Workspace / Users & Roles"],
  };

  function initTabs() {
    const tabs = document.querySelectorAll(".nav-tab");
    const panels = document.querySelectorAll(".tab-panel");
    tabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        const target = tab.dataset.tab;
        const wasOpen = tab.classList.contains("active");
        const lastView = branchView();
        tabs.forEach((t) => t.classList.toggle("active", t === tab));
        renderBranch();
        panels.forEach((p) =>
          p.classList.toggle("active", p.id === `tab-${target}`)
        );
        const [title, crumb] = TAB_META[target] || ["Dashboard", "Workspace"];
        const pageTitleEl = document.getElementById("content-page-title");
        if (pageTitleEl) pageTitleEl.textContent = title;
        const titleEl = document.getElementById("topbar-page-title");
        const crumbEl = document.getElementById("topbar-breadcrumb");
        if (titleEl) titleEl.textContent = title;
        if (crumbEl) crumbEl.textContent = crumb;

        const sidebar = document.getElementById("app-sidebar");
        const backdrop = document.getElementById("sidebar-backdrop");
        const mainShell = document.getElementById("app-main-shell");
        if (sidebar) sidebar.classList.remove("sidebar-open");
        if (backdrop) backdrop.classList.add("hidden");
        if (mainShell) {
          mainShell.classList.remove("sidebar-mobile-open");
          // Monthly Bills has the look of the Dashboard.
          mainShell.classList.toggle("is-dashboard", ["overview", "billing", "eb", "collections", "shops", "settlement", "enquiries", "shop-history", "access"].includes(target));
          mainShell.classList.toggle("is-billing", ["billing", "eb", "collections", "shops", "settlement", "enquiries", "shop-history", "access"].includes(target));
          // Shop History and Access have the top bar, the buttons and the windows of the Enquiries page.
          mainShell.classList.toggle("is-enquiry-page", ["enquiries", "shop-history", "access"].includes(target));
          mainShell.classList.toggle("is-history", target === "shop-history");
          mainShell.classList.toggle("is-access", target === "access");
          mainShell.classList.toggle("is-settlement", target === "settlement");
          renderBranch();
          renderVacateNotices();
        }

        if (target !== "shops" && state.isShopSelectionMode) {
          state.isShopSelectionMode = false;
          state.selectedShopIds.clear();
          renderShopsCards();
        }
        if (lastView !== branchView()) reloadBranch();
        else loadTabData(target);
        syncPlusMenu();
        if (!wasOpen) {
          document.querySelectorAll(`#tab-${target} [data-shop-view]`).forEach((box) => window.cftMotion.playCards(box, { isFresh: true }));
        }
        if (target === "overview" && !wasOpen) {
          ["dash-boxes", "dash-charges"].forEach((id) =>
            window.cftMotion.countUp(document.getElementById(id), { fromZero: true })
          );
          growDashShares({ fromZero: true });
          window.cftMotion.growBars(document.getElementById("shop-graph-bars"), undefined, { fromZero: true });
        }
      });
    });
    initDropMenu("btn-branch-switch", ({ branch }) => openBranch(branch));
    initDeskBar();
  }

  // --- Dashboard: the branches and the refresh button in the top bar ---
  function initDeskBar() {
    document.getElementById("desk-branches").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-branch]");
      if (btn) openBranch(btn.dataset.branch);
    });
    const refreshBtn = document.getElementById("btn-desk-refresh");
    refreshBtn.addEventListener("click", async () => {
      if (refreshBtn.disabled) return;
      refreshBtn.disabled = true;
      // Ask the server again, not the answers that are kept for a moment.
      apiCache.clear();
      await reloadBranch();
      refreshBtn.disabled = false;
    });
  }

  function loadTabData(target) {
    updateLiveEnquiries();
    if (target === "overview") {
      renderDashboard();
      loadDashPast();
    }
    if (target === "eb") {
      loadAllEbSummary();
      if (state.selectedEbShopId) {
        loadEbReadings();
      }
    }
    if (target === "settlement") {
      Object.assign(settlementPage, { data: null, error: "" });
      openSettlementMonth("");
      renderSettlements();
    }
    if (target === "shop-history") {
      renderShopHistory();
      loadShopHistory();
    }
    if (target === "enquiries") {
      loadEnquiries();
      loadFoods();
    }
    if (target === "collections") {
      loadMoneyLog();
    }
  }

  // --- Data Loaders ---
  function loadAllData(openAlertsPopup = false) {
    return withGlobalLoader(() => loadAllDataSteps(openAlertsPopup));
  }

  // After a save or a delete the page already shows the change. The totals and the other pages follow without a loader.
  async function refreshInBackground() {
    try {
      await quietly(() => loadAllData(false));
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  async function loadAllDataSteps(openAlertsPopup) {
    syncMonthBadges();
    try {
      let boots;
      let writesBefore;
      do {
        // Something was saved or deleted while this was loading: load again, so the old data does not come back.
        writesBefore = writeCount;
        boots = await requestEachBranch(
          `${API_BASE}/bootstrap?billing_month=${encodeURIComponent(
            state.billingMonth
          )}`
        );
      } while (writesBefore !== writeCount);
      const boot = boots[0];
      if (boots.length > 1) {
        ["shops", "bills", "eb"].forEach((key) => {
          boot[key] = sortByShopNumber(boots.flatMap((one) => one[key] || []));
        });
      }
      state.permissions = boot.permissions || state.permissions;
      state.allRolesPermissions = boot.all_roles_permissions || state.allRolesPermissions;
      if (Array.isArray(boot.shops)) {
        state.shops = withoutDeleted("shops", boot.shops);
        renderShopsCards();
        populateShopDropdowns();
      }
      if (Array.isArray(boot.deleted_slots)) {
        state.deletedSlots = {};
        boot.deleted_slots.forEach((slot) => {
          if (slot && slot.shop_number !== undefined) {
            state.deletedSlots[Number(slot.shop_number)] = slot.last_shop_size || "";
          }
        });
      }
      if (Array.isArray(boot.bills)) {
        if (boot.bills.length === 0 && !state._autoMonthChecked) {
          state._autoMonthChecked = true;
          let fallbackMonth = "";
          const uploads = (boot.upload_history && Array.isArray(boot.upload_history.uploads)) ? boot.upload_history.uploads : [];
          if (uploads.length > 0 && uploads[0].billing_month) {
            fallbackMonth = uploads[0].billing_month;
          }
          if (!fallbackMonth) {
            try {
              const allBills = await requestBranchList(`${API_BASE}/bills`);
              if (Array.isArray(allBills) && allBills.length > 0) {
                const months = allBills.map((b) => b.billing_month).filter(Boolean).sort();
                if (months.length > 0) fallbackMonth = months[months.length - 1];
              }
            } catch (_e) {
              // ignore fallback lookup errors
            }
          }
          if (fallbackMonth && fallbackMonth !== state.billingMonth) {
            state.billingMonth = fallbackMonth;
            localStorage.setItem("cft_billing_month", fallbackMonth);
            await loadAllDataSteps(openAlertsPopup);
            return;
          }
        }
        state.bills = withoutDeleted("bills", boot.bills);
        renderBillingCardsGrid();
      }
      if (Array.isArray(boot.eb)) {
        state.allEbRecords = withoutDeleted("allEbRecords", boot.eb);
        renderAllEbSummaryTable();
      }
      if (boot.upload_history) {
        state.uploadHistory = boot.upload_history;
        renderUploadHistory();
      }
    } catch (_err) {
      await Promise.all([
        loadShops(),
        loadBills(),
        loadAllEbSummary(),
        loadUploadHistory(),
      ]);
    }
    renderOverview();
    loadDashPast();
    loadEnquiries();
    loadOverdueSettlements();
    if (openAlertsPopup) {
      maybeOpenMaintenanceModal();
    }
    const lastLoads = [];
    if (state.selectedEbShopId) {
      lastLoads.push(loadEbReadings());
    } else {
      state.ebRecord = null;
      renderEbTable();
    }
    if (getEffectivePermissions().billing !== "none" && !showsAllBranches()) {
      lastLoads.push(loadMoneyLog());
    }
    await Promise.all(lastLoads);
  }

  async function loadUploadHistory(resetPage = false) {
    if ((getEffectivePermissions().upload || "").toLowerCase() !== "write") {
      return;
    }
    const data = await apiRequest(`${API_BASE}/upload/history`);
    state.uploadHistory = data;
    if (resetPage) state.uploadHistoryPage = 1;
    renderUploadHistory();
  }

  function renderUploadHistory() {
    const total = Number(state.uploadHistory?.total_uploads || 0);
    const uploads = state.uploadHistory?.uploads || [];
    const kpiUploadsEl = document.getElementById("kpi-total-uploads");
    if (kpiUploadsEl) kpiUploadsEl.textContent = String(total);
    document.getElementById("history-total-uploads").textContent = String(total);

    const listEl = document.getElementById("upload-history-list");
    const pagFooter = document.getElementById("upload-history-pagination");
    if (uploads.length === 0) {
      listEl.innerHTML = `<tr><td colspan="6" class="empty-cell">No Excel files uploaded yet.</td></tr>`;
      if (pagFooter) pagFooter.classList.add("hidden");
      return;
    }

    const pageSize = 3;
    const totalPages = Math.max(1, Math.ceil(uploads.length / pageSize));
    if (state.uploadHistoryPage > totalPages) state.uploadHistoryPage = totalPages;
    if (state.uploadHistoryPage < 1) state.uploadHistoryPage = 1;

    const startIdx = (state.uploadHistoryPage - 1) * pageSize;
    const pageRows = uploads.slice(startIdx, startIdx + pageSize);

    listEl.innerHTML = pageRows
      .map((item) => {
        const dt = item.uploaded_at
          ? new Date(item.uploaded_at).toLocaleString()
          : "-";
        return `
        <tr>
          <td><strong>${escapeHtml(item.filename)}</strong></td>
          <td>${escapeHtml(item.billing_month || "-")}</td>
          <td class="muted">${escapeHtml(dt)}</td>
          <td class="num">${item.shops_upserted}</td>
          <td class="num">${item.eb_records_upserted}</td>
          <td class="num">${item.bills_upserted}</td>
        </tr>`;
      })
      .join("");

    if (pagFooter) {
      if (uploads.length > pageSize) {
        pagFooter.classList.remove("hidden");
        const endNum = Math.min(startIdx + pageSize, uploads.length);
        document.getElementById(
          "history-page-info"
        ).textContent = `Showing ${startIdx + 1}–${endNum} of ${uploads.length}`;
        document.getElementById(
          "history-page-label"
        ).textContent = `Page ${state.uploadHistoryPage} of ${totalPages}`;
        document.getElementById("btn-history-prev").disabled =
          state.uploadHistoryPage <= 1;
        document.getElementById("btn-history-next").disabled =
          state.uploadHistoryPage >= totalPages;
      } else {
        pagFooter.classList.add("hidden");
      }
    }
  }

  async function loadShops() {
    const query = state.billingMonth ? `?billing_month=${encodeURIComponent(state.billingMonth)}` : "";
    state.shops = withoutDeleted("shops", await requestBranchList(`${API_BASE}/shops${query}`));
    renderShopsCards();
    populateShopDropdowns();
  }

  function canViewAdvanceAlerts() {
    return getEffectivePermissions().alerts === "write";
  }

  // --- Vacate notices (30-day notice period, for the roles with alerts) ---
  const VACATE_NOTICE_DAYS = 30;

  // The bell: shops that vacate and who enquired. The Settlement page has its own.
  function canViewVacateNotices() {
    return (
      canViewAdvanceAlerts() &&
      getEffectivePermissions().shops !== "none" &&
      // The bell also shows who enquired.
      getEffectivePermissions().enquiries !== "none"
    );
  }

  function getDaysUntil(isoDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate || "")) return null;
    return Math.round((Date.parse(isoDate) - Date.parse(getTodayLocalDateStr())) / 86400000);
  }

  function openVacateNotices() {
    noticePage = 0;
    renderVacateNotices();
    // The days are counted again in case the page was left open overnight.
    if (isOnSettlementPage()) loadOverdueSettlements();
    else loadEnquiries();
    const drawer = document.getElementById("vacate-notice-drawer");
    drawer.inert = false;
    drawer.classList.add("is-open");
    document.getElementById("app-main-shell").inert = true;
    document.getElementById("btn-vacate-notice").setAttribute("aria-expanded", "true");
    document.getElementById("btn-vacate-notice-close").focus({ preventScroll: true });
  }

  function closeVacateNotices() {
    const drawer = document.getElementById("vacate-notice-drawer");
    if (!drawer || !drawer.classList.contains("is-open")) return;
    drawer.classList.remove("is-open");
    drawer.inert = true;
    document.getElementById("app-main-shell").inert = false;
    const btn = document.getElementById("btn-vacate-notice");
    btn.setAttribute("aria-expanded", "false");
    btn.focus({ preventScroll: true });
  }

  function initVacateNotices() {
    const btn = document.getElementById("btn-vacate-notice");
    btn.addEventListener("click", openVacateNotices);
    document.getElementById("btn-vacate-notice-close").addEventListener("click", closeVacateNotices);
    document.getElementById("vacate-notice-backdrop").addEventListener("click", closeVacateNotices);
    document.addEventListener("keydown", (e) => {
      // A pop-up above the bell is closed first.
      if (e.key === "Escape" && !document.querySelector(".modal:not(.hidden)")) closeVacateNotices();
    });
  }

  async function loadBills({ showLoader = true } = {}) {
    const params = new URLSearchParams();
    if (state.billingMonth) params.set("billing_month", state.billingMonth);
    const bills = await requestBranchList(`${API_BASE}/bills?${params.toString()}`, {
      cache: "no-store",
      showLoader,
    });
    state.bills = withoutDeleted("bills", bills);
    renderBillingCardsGrid();
  }

  async function loadAllEbSummary() {
    const params = new URLSearchParams();
    if (state.billingMonth) params.set("billing_month", state.billingMonth);
    state.allEbRecords = withoutDeleted("allEbRecords", await requestBranchList(`${API_BASE}/eb?${params.toString()}`));
    renderAllEbSummaryTable();
  }

  async function loadEbReadings() {
    const shopId = state.selectedEbShopId;
    const shopLabelEl = document.getElementById("eb-selected-shop-label");
    const monthLabelEl = document.getElementById("eb-selected-month-label");
    if (shopLabelEl) {
      const shop = state.shops.find((s) => s.id === shopId);
      shopLabelEl.textContent = shop ? shop.shop_name : "-";
    }
    if (monthLabelEl) {
      monthLabelEl.textContent = state.billingMonth || "-";
    }

    if (!shopId) {
      state.ebRecord = null;
      renderEbTable();
      return;
    }

    const params = new URLSearchParams();
    if (state.billingMonth) params.set("billing_month", state.billingMonth);
    const records = await apiRequest(
      `${API_BASE}/eb/${encodeURIComponent(shopId)}?${params.toString()}`,
      // With "Both", the shop can be in the other branch.
      { branch: state.shops.find((s) => s.id === shopId)?.branch?.id }
    );
    state.ebRecord = withoutDeleted("ebRecord", records.length > 0 ? records[0] : null);
    renderEbTable();
  }

  // --- Overview Rendering ---
  // Dashboard amount with the paise in a lighter, smaller style.
  function dashMoney(val, sign = "") {
    const num = Number(val || 0);
    const [rupees, paise] = formatCurrency(Math.abs(num)).split(".");
    const prefix = sign || (num < -0.004 ? "\u2212" : "");
    return `${prefix ? `${prefix} ` : ""}${rupees}<span class="dash-paise">.${paise}</span>`;
  }

  // --- Dashboard: this month compared with last month ---
  const DASH_SHOPS_PER_PAGE = 9;
  // rows: the bills of the months before the open one, by month. payments: collections for the open month and the one before.
  const dashPast = { key: "", loadId: 0, isLoaded: false, error: "", rows: new Map(), payments: null };
  // The comparison on the page now, and the shop in the pop-up.
  let dashCompare = null;
  let dashPanelShopId = "";

  const dashPastKey = () => `${branchView()}|${state.billingMonth}`;

  const longMonth = (ym) => graphMonthName(ym, { month: "long" });
  const sumOf = (list, pick) => round2(list.reduce((acc, item) => acc + Number(pick(item) || 0), 0));

  function resetDashPast(key = "") {
    Object.assign(dashPast, { key, isLoaded: false, error: "", rows: new Map(), payments: null });
  }

  // Loads the older months without a loader. The page shows this month first and the comparison follows.
  async function loadDashPast() {
    const month = state.billingMonth;
    const isOpen = document.querySelector(".nav-tab.active")?.dataset.tab === "overview";
    if (!state.currentUser || !month || !isOpen || getEffectivePermissions().overview === "none") return;
    const key = dashPastKey();
    if (dashPast.key !== key) resetDashPast(key);
    const loadId = (dashPast.loadId += 1);
    const quiet = { showLoader: false };
    const before = shiftMonth(month, -1);
    const askPayments = async (ym) => {
      const answers = await requestEachBranch(`${API_BASE}/payments?billing_month=${encodeURIComponent(ym)}`, quiet);
      return answers.flatMap((res) => res?.items || []).filter((p) => p.status !== "void");
    };
    const params = new URLSearchParams({ mode: "range", start_month: before, end_month: before });
    let error = "";
    const [reports, payments] = await Promise.all([
      requestEachBranch(`${API_BASE}/bills/report?${params}`, quiet).catch((err) => {
        error = err.message || "Request failed";
        return [];
      }),
      // Without the payment dates the page compares whole months.
      getEffectivePermissions().billing === "none"
        ? null
        : Promise.all([askPayments(before), askPayments(month)]).then((lists) => lists.flat()).catch(() => null),
    ]);
    if (loadId !== dashPast.loadId || key !== dashPastKey()) return;
    const rows = new Map();
    reports.flatMap((report) => report?.rows || []).forEach((row) => {
      rows.set(row.billing_month, [...(rows.get(row.billing_month) || []), row]);
    });
    Object.assign(dashPast, { isLoaded: true, error, rows, payments });
    renderDashboard();
  }

  // Last month for each shop. While the open month is running, collected and pending of last month are
  // counted up to the same day, so that half a month is not compared with a whole one.
  function getDashCompare() {
    const month = state.billingMonth;
    const before = shiftMonth(month, -1);
    const today = getTodayLocalDateStr();
    const isRunning = month === today.slice(0, 7);
    const isLoaded = dashPast.key === dashPastKey() && dashPast.isLoaded;
    const rows = isLoaded ? dashPast.rows.get(before) || [] : [];
    const payments = (isLoaded && dashPast.payments) || [];

    const byShop = new Map();
    payments
      .filter((p) => p.billing_month === before)
      .forEach((p) => byShop.set(p.shop_id, [...(byShop.get(p.shop_id) || []), p]));
    const paidOn = (row, isCounted) => sumOf((byShop.get(row.shop_id) || []).filter(isCounted), (p) => p.total);

    // Amounts from an Excel import have no payment date. If they are more than a sliver, only whole months are true.
    const paidTotal = sumOf(rows, getBillPaidAmount);
    const undated = sumOf(rows, (row) => Math.max(0, getBillPaidAmount(row) - paidOn(row, () => true)));
    const day = String(Math.min(Number(today.slice(8)), getDaysInMonth(before))).padStart(2, "0");
    const cutoff = isRunning && isLoaded && dashPast.payments && undated <= paidTotal * 0.01 ? `${before}-${day}` : "";

    const shops = new Map();
    rows.forEach((row) => {
      const paid = getBillPaidAmount(row);
      const later = cutoff ? Math.min(paid, paidOn(row, (p) => paymentDay(p) > cutoff)) : 0;
      shops.set(row.shop_id, {
        row,
        billed: Number(row.monthly_total || 0),
        collected: round2(paid - later),
        pending: round2(getBillPendingBalance(row) + later),
      });
    });
    const all = [...shops.values()];
    const name = longMonth(before);
    const dayName = cutoff ? `${Number(day)} ${name}` : "";
    return {
      isLoaded,
      isRunning,
      // False: this month is not over, but last month can only be shown as a whole.
      isFair: !isRunning || Boolean(cutoff),
      hasBills: rows.length > 0,
      name,
      shops,
      collectedWhen: dayName ? `by ${dayName}` : isRunning ? `in all of ${name}` : `in ${name}`,
      pendingWhen: dayName ? `on ${dayName}` : `at the end of ${name}`,
      billed: sumOf(all, (s) => s.billed),
      collected: sumOf(all, (s) => s.collected),
      pending: sumOf(all, (s) => s.pending),
    };
  }

  // The change in percent. good: the direction that is good news. isFair false gives it no colour.
  function changeHtml(now, before, good = "up", isFair = true) {
    if (!(before > 0.004)) return "";
    const change = ((now - before) / before) * 100;
    if (Math.abs(change) < 0.05) return `<span class="dash-change is-same">Same</span>`;
    const isUp = change > 0;
    const look = !isFair ? "is-same" : isUp === (good === "up") ? "is-good" : "is-bad";
    const size = Math.abs(change) >= 1000 ? "over 999%" : `${Math.abs(change).toFixed(1)}%`;
    const arrow = isUp ? '<path d="M16 7h6v6"/><path d="m22 7-8.5 8.5-5-5L2 17"/>' : '<path d="M16 17h6v-6"/><path d="m22 17-8.5-8.5-5 5L2 7"/>';
    return `<span class="dash-change ${look}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="${isUp ? "Up" : "Down"}">${arrow}</svg>${size}</span>`;
  }

  // Payments clear this month first, so what is left of a bill is earlier dues up to that amount.
  function getEarlierPending(bill) {
    return Math.min(Math.max(0, Number(bill.previous_outstandings || 0)), Math.max(0, getBillPendingBalance(bill)));
  }

  // --- Dashboard: the box beside the mouse with the exact data ---
  const dashTips = new Map();
  let dashTipPart = null;

  // Registers the content of a part of a graph and returns the attribute for its element.
  function tipAttr(id, html) {
    dashTips.set(id, html);
    return `data-tip-id="${escapeHtml(id)}"`;
  }

  function tipHtml(title, lines, note = "") {
    return (
      `<strong>${title}</strong>` +
      lines
        .filter(Boolean)
        .map(([label, value, color]) => `<div><span>${color ? `<i style="background:${color}"></i>` : ""}${label}</span><b>${value}</b></div>`)
        .join("") +
      (note ? `<p>${note}</p>` : "")
    );
  }

  function hideDashTip() {
    dashTipPart?.classList.remove("is-tip");
    dashTipPart = null;
    document.getElementById("dash-tip").classList.remove("is-open");
  }

  // x, y: where the mouse is. Without them (keyboard) the box opens over the part.
  function showDashTip(part, x, y) {
    const tip = document.getElementById("dash-tip");
    const html = dashTips.get(part.dataset.tipId);
    if (!html) return;
    if (part !== dashTipPart) {
      hideDashTip();
      dashTipPart = part;
      part.classList.add("is-tip");
      tip.innerHTML = html;
      tip.classList.add("is-open");
    }
    const box = part.getBoundingClientRect();
    const atX = x ?? box.left + box.width / 2;
    const atY = y ?? box.top + box.height / 2;
    const gap = 16;
    const width = tip.offsetWidth;
    const height = tip.offsetHeight;
    const left = atX + gap + width > window.innerWidth - 8 ? atX - gap - width : atX + gap;
    const top = atY + gap + height > window.innerHeight - 8 ? atY - gap - height : atY + gap;
    tip.style.left = `${Math.max(8, Math.min(left, window.innerWidth - width - 8))}px`;
    tip.style.top = `${Math.max(8, top)}px`;
  }

  function initDashTip() {
    const partOf = (e) => e.target.closest?.("[data-tip-id]");
    document.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      const part = partOf(e);
      if (part) showDashTip(part, e.clientX, e.clientY);
      else if (dashTipPart) hideDashTip();
    });
    // A tap on a phone. The shop cards open the pop-up instead.
    document.addEventListener("pointerdown", (e) => {
      const part = partOf(e);
      if (e.pointerType !== "mouse" && part && !part.matches(".shop-card-plain")) showDashTip(part, e.clientX, e.clientY);
      else if (dashTipPart) hideDashTip();
    });
    document.addEventListener("scroll", () => dashTipPart && hideDashTip(), { passive: true, capture: true });
    // Each graph is one stop for the Tab key; the arrow keys go through its parts.
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && dashTipPart) hideDashTip();
      const group = e.target.closest?.("[data-tip-group]");
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!group || !step) return;
      e.preventDefault();
      const parts = [...group.querySelectorAll("[data-tip-id]")];
      const at = parts.indexOf(dashTipPart);
      const next = at < 0 ? (step > 0 ? 0 : parts.length - 1) : Math.max(0, Math.min(parts.length - 1, at + step));
      if (parts[next]) showDashTip(parts[next]);
    });
    document.addEventListener("focusout", (e) => {
      if (e.target.closest?.("[data-tip-group], .shop-card-plain")) hideDashTip();
    });
  }

  // --- Dashboard: the boxes, the month graph and the charges ---
  const DASH_VIEWS = {
    collected: { title: "Shops That Paid, Highest Amount First", has: (b) => getBillPaidAmount(b) > 0.01, value: getBillPaidAmount },
    pending: { title: "Shops With Pending Amount, Highest First", has: (b) => getBillPendingBalance(b) > 0.01, value: getBillPendingBalance },
    flagged: { title: "Flagged Shops, Highest Pending First", has: (b) => isFlaggedBill(b), value: getBillPendingBalance },
  };

  const CHARGE_ICONS = {
    rent: '<circle cx="8" cy="16" r="4.5"/><path d="M11.2 12.8 20 4M16 8l3 3M13 11l2 2"/>',
    gst: '<path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-3.5-2-3.5 2-3.5-2z"/><path d="m9.5 13.5 5-6"/><path d="M9.5 7.7v.01M14.5 13.3v.01" stroke-width="2.8"/>',
    maint: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z"/>',
    eb: '<path d="M13 2 3.5 14H12l-1 8 9.5-12H12z"/>',
    cash: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6 12h.01M18 12h.01" stroke-width="2.8"/>',
    older: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5.2l3.2 1.9"/>',
    other: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>',
  };

  function chargeIcon(key) {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${CHARGE_ICONS[key] || CHARGE_ICONS.other}</svg>`;
  }

  // What the bills of a month still owe for the month itself. The rest of the pending amount is older.
  function getOwnPending(bill) {
    const paid = getBillChargePaid(bill);
    return round2(Number(bill.monthly_total || 0) - fromPaise(sumOf(Object.values(paid), (paise) => paise)));
  }

  // One piece of the ring, with a small gap to its neighbours.
  // Without the gap it is the area that the mouse can touch.
  function ringPiece(from, to, hasGap = true) {
    const [inner, outer] = hasGap ? [86.5, 129.5] : [78, 140];
    const point = (turn, radius) => {
      const angle = turn * 2 * Math.PI;
      return `${(180 + radius * Math.sin(angle)).toFixed(2)} ${(180 - radius * Math.cos(angle)).toFixed(2)}`;
    };
    const pad = (radius) => (hasGap ? Math.min(1.8 / (2 * Math.PI * radius), (to - from) * 0.45) : 0);
    const [a, b, c, d] = [from + pad(outer), to - pad(outer), to - pad(inner), from + pad(inner)];
    return `M${point(a, outer)}A${outer} ${outer} 0 ${b - a > 0.5 ? 1 : 0} 1 ${point(b, outer)}L${point(c, inner)}A${inner} ${inner} 0 ${c - d > 0.5 ? 1 : 0} 0 ${point(d, inner)}Z`;
  }

  // The ring with the share of each charge, and beside it one row per charge: total, paid and pending.
  function renderDashCharges() {
    const bills = state.bills;
    const billed = sumOf(bills, (b) => b.monthly_total);
    const pie = document.getElementById("revenue-pie");
    const list = document.getElementById("dash-charges");
    document.getElementById("dash-charges-title").textContent = `Charges in ${longMonth(state.billingMonth)}`;
    document.getElementById("revenue-pie-text").textContent = `${formatMonthFull(state.billingMonth)}, by charge`;
    const legend = document.getElementById("revenue-legend");
    const parts = getRevenueParts(bills, billed);
    const slices = parts.filter((p) => p.value > 0);
    const whole = sumOf(slices, (p) => p.value);
    if (whole <= 0) {
      pie.innerHTML = list.innerHTML = `<p class="dash-box-note">No bills for this month.</p>`;
      legend.innerHTML = "";
      markDashCharge = growDashShares = () => {};
      shownShares = { shares: {}, total: 0 };
      return;
    }

    let at = 0;
    const pieces = slices.map((p) => {
      const from = at;
      at += p.value / whole;
      const angle = (from + at) * Math.PI;
      const [x, y] = [Math.sin(angle), -Math.cos(angle)];
      const move = `style="--x:${(x * 8).toFixed(1)}px;--y:${(y * 8).toFixed(1)}px"`;
      const isAll = at - from > 0.999;
      const shape = isAll
        ? `<circle class="is-shape" cx="180" cy="180" r="108" fill="none" stroke="${p.color}" stroke-width="48"/>`
        : `<path class="is-shape" d="${ringPiece(from, at)}" fill="${p.color}" stroke="${p.color}"/>`;
      return {
        shown: `<g data-charge="${p.key}" ${isAll ? "" : move}>${shape}</g>`,
        touch: isAll
          ? `<circle class="is-touch" data-charge="${p.key}" cx="180" cy="180" r="108" stroke-width="60"/>`
          : `<path class="is-touch" data-charge="${p.key}" d="${ringPiece(from, at, false)}"/>`,
      };
    });
    const share = (p) => `${((p.value / billed) * 100).toFixed(1)}%`;
    pie.innerHTML = `
      <svg viewBox="40 40 280 280" role="img" aria-label="${parts.map((p) => `${p.label} ${share(p)}`).join(", ")}">
        ${pieces.map((piece) => piece.shown).join("")}${pieces.map((piece) => piece.touch).join("")}
      </svg>
      <p></p>`;

    const sharePercent = (value) => `${Math.round((value / billed) * 100)}%`;
    legend.innerHTML = slices
      .map((p) => `<span data-charge="${p.key}"><i style="background:${p.color}"></i>${p.label} <b data-share="${p.key}">${sharePercent(p.value)}</b></span>`)
      .join("");

    const paid = getPaidByCharge(bills);
    const signed = (value) => `${value < -0.004 ? "\u2212" : ""}${plainMoney(Math.abs(value))}`;
    const order = ["rent", "maint", "eb", "gst", "cash", "other"];
    list.innerHTML = `
      <div class="dash-charge-head" aria-hidden="true"><span class="is-name">Charge</span><span>Total</span><span>Paid</span><span>Pending</span></div>
      ${parts
        .sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))
        .map((p) => {
          const part = fromPaise(paid[p.key] || 0);
          const left = Math.max(0, round2(p.value - part));
          return `
      <div class="dash-charge" data-charge="${p.key}" tabindex="0" role="group" aria-label="${p.label}: total ${formatCurrency(p.value)}, paid ${formatCurrency(part)}, pending ${formatCurrency(left)}">
        ${chargeIcon(p.key)}
        <b>${p.label}</b>
        <strong data-count="${p.key}-total">${signed(p.value)}</strong>
        <span class="is-paid" data-count="${p.key}-paid">${signed(part)}</span>
        <span class="is-left" data-count="${p.key}-left">${signed(left)}</span>
      </div>`;
        })
        .join("")}`;

    const half = document.getElementById("dash-half");
    const middle = pie.querySelector("p");
    let pickedKey = "";
    let shownTotal = billed;
    const totalText = () => `\u20b9${Math.trunc(shownTotal).toLocaleString("en-IN")}`;
    markDashCharge = (key) => {
      pickedKey = key;
      const p = parts.find((one) => one.key === key);
      half.classList.toggle("has-picked", Boolean(p));
      half.querySelectorAll("[data-charge]").forEach((el) => el.classList.toggle("is-picked", el.dataset.charge === key));
      middle.innerHTML = p
        ? `<strong>${share(p)}</strong><span>${p.label}</span>`
        : `<strong>${totalText()}</strong><span>Total in month</span>`;
    };
    markDashCharge("");

    const drawShares = ({ shares, total }) => {
      let turn = 0;
      slices.forEach((p) => {
        const to = turn + shares[p.key];
        pie.querySelector(`g[data-charge="${p.key}"] path`)?.setAttribute("d", ringPiece(turn, to));
        legend.querySelector(`[data-share="${p.key}"]`).textContent = sharePercent(shares[p.key] * whole);
        turn = to;
      });
      shownTotal = total;
      if (!pickedKey) middle.querySelector("strong").textContent = totalText();
    };
    growDashShares = ({ fromZero = false } = {}) => {
      const start = fromZero ? { shares: {}, total: 0 } : shownShares;
      const end = { shares: Object.fromEntries(slices.map((p) => [p.key, p.value / whole])), total: billed };
      const run = ++shareRun;
      if (start.total === end.total && slices.every((p) => start.shares[p.key] === end.shares[p.key])) return;
      // The percentages keep their final width, so that the names beside them stand still.
      const percents = [...legend.querySelectorAll("[data-share]")];
      drawShares(end);
      percents.forEach((el) => (el.style.cssText = "display: inline-block"));
      const widths = percents.map((el) => el.getBoundingClientRect().width);
      percents.forEach((el, i) => (el.style.width = `${widths[i]}px`));
      const startedAt = performance.now();
      const draw = (now) => {
        if (run !== shareRun || !pie.contains(middle)) return;
        const time = Math.min(1, Math.max(0, now - startedAt) / window.cftMotion.COUNT_MS);
        const mix = (from = 0, to) => (time === 1 ? to : from + (to - from) * window.cftMotion.countPace(time));
        shownShares = {
          shares: Object.fromEntries(slices.map((p) => [p.key, mix(start.shares[p.key], end.shares[p.key])])),
          total: mix(start.total, end.total),
        };
        drawShares(shownShares);
        if (time < 1) requestAnimationFrame(draw);
        else percents.forEach((el) => (el.style.cssText = ""));
      };
      draw(startedAt);
    };
    growDashShares();
    window.cftMotion.countUp(list);
  }

  // The ring grows clockwise while its total and percentages count, in step with the numbers of the page.
  // It starts from what it showed before.
  let growDashShares = () => {};
  let shownShares = { shares: {}, total: 0 };
  let shareRun = 0;

  // Highlights one charge in the ring and in its box. "" shows all of them again.
  let markDashCharge = () => {};

  function initDashCharges() {
    const half = document.getElementById("dash-half");
    let picked = "";
    const pick = (key) => {
      if (key === picked) return;
      picked = key;
      markDashCharge(key);
    };
    const chargeAt = (e) => e.target.closest?.("[data-charge]")?.dataset.charge || "";
    half.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      const key = chargeAt(e);
      // Between two boxes the last one stays, so that nothing flickers.
      if (key || !e.target.closest(".dash-charges")) pick(key);
    });
    half.addEventListener("pointerleave", (e) => e.pointerType === "mouse" && pick(""));
    // A tap on a phone, and the Tab key.
    document.addEventListener("click", (e) => pick(half.contains(e.target) ? chargeAt(e) : ""));
    half.addEventListener("focusin", (e) => e.target.matches(":focus-visible") && pick(chargeAt(e)));
    half.addEventListener("focusout", () => pick(""));
  }

  // The change against last month, beside the name of a box. The mouse on it shows the amount of last month.
  function boxChange(now, before, when, good, isFair) {
    const change = changeHtml(now, before, good, isFair);
    return change && `<span title="${escapeHtml(`${formatCurrency(before)} ${when}`)}">${change}</span>`;
  }

  function renderDashBoxes() {
    const c = dashCompare;
    const bills = state.bills;
    const billed = sumOf(bills, (b) => b.monthly_total);
    const collected = sumOf(bills, getBillPaidAmount);
    const pending = sumOf(bills, getBillPendingBalance);
    // Collected and pending also hold the money of earlier months; the bills of this month do not.
    const paidEarlier = sumOf(bills, (b) => {
      const more = getBillPaidAmount(b) - (Number(b.monthly_total || 0) - getOwnPending(b));
      return Math.min(Math.max(0, more), Math.max(0, Number(b.previous_outstandings || 0)));
    });
    const olderPending = sumOf(bills, (b) => Math.max(0, getBillPendingBalance(b) - Math.max(0, getOwnPending(b))));
    // Without bills this month there is nothing to compare yet.
    const canCompare = c.hasBills && bills.length > 0;
    const flagged = bills.filter(isFlaggedBill).sort((a, b) => getBillPendingBalance(b) - getBillPendingBalance(a));
    const boxes = [
      {
        id: "revenue",
        name: "Total in month",
        value: plainMoney(billed),
        change: canCompare ? boxChange(billed, c.billed, `in ${c.name}`) : "",
        text: bills.length ? `${longMonth(state.billingMonth)} bills` : "",
      },
      {
        id: "collected",
        name: "Collected",
        value: plainMoney(collected),
        change: canCompare ? boxChange(collected, c.collected, c.collectedWhen, "up", c.isFair) : "",
        text: paidEarlier > 0.004 ? `${plainMoney(paidEarlier)} is for earlier months` : "",
      },
      {
        id: "pending",
        name: pending < -0.004 ? "Credit of the shops" : "Pending",
        value: plainMoney(Math.abs(pending)),
        change: canCompare ? boxChange(pending, c.pending, c.pendingWhen, "down", c.isFair) : "",
        text: olderPending > 0.004 ? `${plainMoney(olderPending)} is from earlier months` : "",
      },
      canViewAdvanceAlerts() && {
        id: "flagged",
        name: "Flagged shops",
        value: String(flagged.length),
        isAlert: flagged.length > 0,
        change: "",
        text: escapeHtml(
          flagged.length > 3
            ? `${flagged.slice(0, 2).map((b) => b.shop_name).join(", ")} and ${flagged.length - 2} more`
            : flagged.map((b) => b.shop_name).join(", ")
        ),
      },
    ].filter(Boolean);
    // The change stands below the amount. Without one, the line shows what else the amount holds.
    const boxText = (box) => (box.change ? `${box.change}<span>since last month</span>` : `<span>${box.text}</span>`);
    const grid = document.getElementById("dash-boxes");
    grid.classList.toggle("has-four", boxes.length === 4);
    grid.innerHTML = boxes
      .map(
        (box) => `
      <button type="button" class="dash-box${box.isAlert ? " is-alert" : ""}" data-dash-view="${box.id}" aria-pressed="false"${box.change && box.text ? ` title="${box.text.replace(/<[^>]*>/g, "")}"` : ""}>
        <span class="dash-box-name">${box.name}</span>
        <strong class="dash-money">${box.value}</strong>
        <span class="dash-box-text">${boxText(box)}</span>
      </button>`
      )
      .join("");
    markDashView();
    window.cftMotion.countUp(grid);
  }

  function markDashView() {
    document.querySelectorAll("[data-dash-view]").forEach((box) => {
      const isOn = box.dataset.dashView === state.quickShopView;
      box.classList.toggle("is-open", isOn);
      box.setAttribute("aria-pressed", String(isOn));
    });
  }

  // How many shops are in each state, beside its name in the Filter box.
  function renderDashboardStatusCounts() {
    document.querySelectorAll("#shop-filter input[type=checkbox]").forEach((box) => {
      const count = state.bills.filter((b) => getShopStatusMatches(b)[box.value]).length;
      box.parentElement.querySelector("small").textContent = count;
    });
  }

  // Everything on the Dashboard that needs the bills of this month and the months before.
  function renderDashboard() {
    hideDashTip();
    dashCompare = getDashCompare();
    renderDashBoxes();
    renderDashCharges();
    renderDashboardStatusCounts();
    renderDashboardQuickShopsList();
    if (!document.getElementById("shop-financial-modal").classList.contains("hidden")) renderShopPanel();
    if (isBillViewOpen()) refreshBillView();
  }

  // How much of each charge on a bill is paid. EB and GST have their own paid figures; the rest is one
  // figure, shared out in the order the Collections page uses: maintenance, rent, cash, earlier dues.
  function getBillChargePaid(bill) {
    const billed = {};
    REVENUE_CHARGES.forEach((charge) => {
      billed[charge.key] = toPaise(charge.pick(bill));
    });
    billed.other = toPaise(bill.monthly_total) - Object.values(billed).reduce((acc, v) => acc + v, 0);

    const saved = bill.paid_paise && typeof bill.paid_paise === "object" ? bill.paid_paise : {};
    const direct = {
      eb: Number(saved.eb || 0),
      gst: Number(saved.gst || 0),
      maint: Number(saved.maint || 0),
      rent: Number(saved.rs || 0),
      cash: Number(saved.cash_split || saved.cash || 0),
    };
    let rest = toPaise(getBillPaidAmount(bill));
    if (Object.values(saved).reduce((acc, v) => acc + (Number(v) || 0), 0) > 0) {
      rest -= Number(saved.prev || 0);
    } else {
      direct.eb = toPaise(bill.eb_paid_online);
      direct.gst = toPaise(bill.paid_gst);
    }

    const paid = {};
    Object.keys(billed).forEach((key) => {
      paid[key] = Math.max(0, Math.min(direct[key] || 0, billed[key]));
      rest -= paid[key];
    });
    // A minus amount (GST fee above the rent) lowers what is owed, so it counts towards the rent.
    ["cash", "other"].forEach((key) => {
      if (billed[key] >= 0) return;
      paid[key] = billed[key];
      rest -= billed[key];
    });
    const order = billed.cash < 0 || billed.other < 0
      ? ["rent", "maint", "cash", "other", "eb", "gst"]
      : ["maint", "rent", "cash", "other", "eb", "gst"];
    order.forEach((key) => {
      const add = Math.min(Math.max(0, rest), billed[key] - paid[key]);
      paid[key] += add;
      rest -= add;
    });
    return paid;
  }

  const REVENUE_CHARGES = [
    { key: "rent", label: "Rent", color: "#0d8ef8", pick: (b) => b.rs_licensing_fee || b.rs_fee },
    { key: "maint", label: "Maintenance", color: "#df9311", pick: (b) => b.maintenance || b.maintenance_amount },
    { key: "eb", label: "EB", color: "#268c5c", pick: (b) => b.eb_charges || b.eb_total },
    { key: "gst", label: "GST", color: "#9c45e3", pick: (b) => b.gst_18_percent || b.gst_amount },
    { key: "cash", label: "Cash amount", color: "#e34aa6", pick: (b) => b.cash_amount },
  ];

  // Paid paise of each charge over all bills.
  function getPaidByCharge(bills) {
    const paid = {};
    bills.forEach((bill) => {
      Object.entries(getBillChargePaid(bill)).forEach(([key, paise]) => {
        paid[key] = (paid[key] || 0) + paise;
      });
    });
    return paid;
  }

  function getRevenueParts(bills, totalBilled) {
    const parts = REVENUE_CHARGES.map(({ key, label, color, pick }) => ({
      key,
      label,
      color,
      value: bills.reduce((acc, b) => acc + Number(pick(b) || 0), 0),
    }));
    // Imported bills can carry a total that differs from their parts; show the gap instead of hiding it.
    const other = totalBilled - parts.reduce((acc, p) => acc + p.value, 0);
    if (Math.abs(other) >= 1) parts.push({ key: "other", label: "Other", color: "#999999", value: other });
    return parts;
  }

  // With "Both": one card for each branch below the total. A click opens that branch.
  function renderBranchCards() {
    const el = document.getElementById("dash-branches");
    el.classList.toggle("hidden", !showsAllBranches());
    if (!showsAllBranches()) {
      el.innerHTML = "";
      return;
    }
    const figure = (label, value, look = "") =>
      `<span><small class="dash-label">${label}</small><strong class="dash-money${look}">${dashMoney(value)}</strong></span>`;
    el.innerHTML = getBranches()
      .map((branch) => {
        const bills = state.bills.filter((bill) => bill.branch?.id === branch.id);
        const sum = (getAmount) => bills.reduce((total, bill) => total + getAmount(bill), 0);
        const active = state.shops.filter((s) => s.branch?.id === branch.id && s.agreement_status === "Active").length;
        return `
        <button type="button" class="dash-card dash-branch" data-open-branch="${escapeHtml(branch.id)}" aria-label="Open ${escapeHtml(branch.name)}">
          <span class="dash-branch-head"><b>${escapeHtml(branch.name)}</b><small class="dash-label">${active} ${active === 1 ? "shop" : "shops"}</small></span>
          <span class="dash-branch-figures">
            ${figure("Revenue this month", sum((bill) => Number(bill.monthly_total || 0)))}
            ${figure("Collected", sum(getBillPaidAmount), " dash-collected")}
            ${figure("Pending", sum(getBillPendingBalance), " dash-due")}
          </span>
        </button>`;
      })
      .join("");
  }

  function renderOverview() {
    const lastUpdatedEl = document.getElementById("sidebar-last-updated");
    if (lastUpdatedEl) {
      lastUpdatedEl.textContent = new Date().toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      });
    }

    renderDashboard();
    renderBranchCards();
    renderShopGraph();

    const warnBanner = document.getElementById("overview-warnings-banner");
    const warnList = document.getElementById("overview-warnings-list");
    if (state.lastWarnings.length > 0) {
      warnList.innerHTML = state.lastWarnings
        .map((w) => `<li>${escapeHtml(w)}</li>`)
        .join("");
      warnBanner.classList.remove("hidden");
    } else {
      warnBanner.classList.add("hidden");
    }

    const missingBills = state.bills.filter((b) => b.maintenance_missing_alert);
    const alertBanner = document.getElementById("overview-alerts-banner");
    const alertList = document.getElementById("overview-alerts-list");
    const alertMessages = missingBills
      .map((b) => b.alert_message)
      .filter(Boolean);

    if (alertMessages.length > 0) {
      alertList.innerHTML = alertMessages
        .map((m) => `<li>${escapeHtml(m)}</li>`)
        .join("");
      alertBanner.classList.remove("hidden");
    } else {
      alertBanner.classList.add("hidden");
    }
  }

  function maybeOpenMaintenanceModal() {
    const missingBills = state.bills.filter((b) => b.maintenance_missing_alert);
    if (missingBills.length === 0 || !canEditBills()) {
      closeModal("maintenance-modal");
      return;
    }

    const container = document.getElementById("maintenance-alert-rows");
    container.innerHTML = missingBills
      .map(
        (bill) => `
      <div class="alert-modal-row" data-bill-id="${escapeHtml(bill.id)}">
        <div>
          <strong>${escapeHtml(bill.shop_name)}</strong>
          <div class="muted">${escapeHtml(bill.billing_month)} · ${escapeHtml(
          withBranch((bill.shop_numbers || []).join(", "), bill)
        )}</div>
        </div>
        <div style="display:flex; gap:8px; align-items:center;">
          <input type="number" class="inline-input maint-modal-input" min="0" step="0.01" placeholder="Maint. ₹" />
          <button type="button" class="btn btn-primary btn-sm btn-save-modal-maint">Save</button>
        </div>
      </div>`
      )
      .join("");

    container.querySelectorAll(".btn-save-modal-maint").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const row = btn.closest(".alert-modal-row");
        const billId = row.dataset.billId;
        const val = parseFloat(row.querySelector(".maint-modal-input").value);
        if (Number.isNaN(val) || val <= 0) {
          showToast("Please enter a positive maintenance amount.", "error");
          return;
        }
        const shopName = row.querySelector("strong")?.textContent?.trim() || "this shop";
        const ok = await confirmAction(
          `Are you sure you want to save maintenance amount for "${shopName}"?`,
          "Confirm Maintenance Save",
          "Confirm"
        );
        if (!ok) return;
        const missingBill = missingBills.find((bill) => bill.id === billId);
        showMaintenanceSaving(missingBill, val);
        try {
          await apiRequest(`${API_BASE}/bills/${encodeURIComponent(billId)}`, {
            method: "PATCH",
            showLoader: false,
            branch: missingBill.branch?.id,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ maintenance: val }),
          });
          window.cftSaving.done();
          await loadBills({ showLoader: false });
          renderOverview();
          maybeOpenMaintenanceModal();
          loadAuditLogs("overview", 1);
        } catch (err) {
          window.cftSaving.fail();
          showToast(err.message, "error");
        }
      });
    });

    openModal("maintenance-modal");
  }

  function getShopMonogram(name) {
    const stopWords = new Set(["my", "the", "of", "and", "&", "in", "at", "for", "a", "an"]);
    const rawWords = String(name || "")
      .replace(/[^a-zA-Z0-9\s]/g, " ")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (rawWords.length === 0) return "SH";
    const sigWords = rawWords.filter((w) => !stopWords.has(w.toLowerCase()));
    const words = sigWords.length >= 2 ? sigWords : rawWords;
    if (words.length === 1) {
      return words[0].slice(0, 2).toUpperCase();
    }
    return words
      .slice(0, 3)
      .map((w) => w[0].toUpperCase())
      .join("");
  }

  async function sendWarningMail(shopId) {
    const bill = state.bills.find((b) => b.shop_id === shopId);
    if (!bill || state.warningMailStatus.has(shopId)) return;
    const shopName = bill.shop_name || "this shop";
    const shop = state.shops.find((s) => s.id === shopId);
    if (shop && !(shop.email_id || "").trim()) {
      showToast(`${shopName} has no email address saved. Add it on the Shops page.`, "error");
      return;
    }
    setWarningMailStatus(shopId, "sending");
    try {
      await sendBillMails(bill.billing_month || state.billingMonth, [shopId], "warning");
      setWarningMailStatus(shopId, "sent");
      setTimeout(() => setWarningMailStatus(shopId, ""), MAIL_SENT_MS);
      setTimeout(() => loadAuditLogs("billing", 1), 1500);
    } catch (err) {
      setWarningMailStatus(shopId, "");
      showToast(err.message || `Failed to send Warning Mail to ${shopName}.`, "error");
    }
  }

  // Mail buttons: while the mail is on its way the button is a circle, then a tick, then the button again (motion.js, playMail).
  const MAIL_TICK_PATH = "m5 13 4.5 4.5L19 7";
  const getSendIcon = (shape) => `<span class="mail-btn-icon" aria-hidden="true"><svg class="mail-btn-letter" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${shape}</svg><svg class="mail-btn-tick" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="${MAIL_TICK_PATH}" pathLength="100"/></svg></span>`;
  const MAIL_BTN_ICON = getSendIcon('<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7.5 8 6 8-6"/>');
  // A paper plane, for what goes by mail and on WhatsApp.
  const SEND_BTN_ICON = getSendIcon('<path d="M20.5 3.5 10.5 13.5M20.5 3.5l-6.3 17-3.7-7-7-3.7z"/>');
  const MAIL_WAIT_MS = 900;
  // The button opens again, before its window or its row goes away.
  const MAIL_OPEN_MS = 800;
  // The tick, and a moment to see it.
  const MAIL_SENT_MS = 1900;

  // `status` is "sending", "sent" or "" for the normal button.
  function setMailButton(btn, status, label) {
    if (!btn) return;
    // The button keeps its place while it is a circle.
    btn.style.width = status ? `${btn.offsetWidth}px` : "";
    window.cftMotion.playMail(btn, status);
    if (status) btn.dataset.mailStatus = status;
    else delete btn.dataset.mailStatus;
    // The old word fades out first.
    clearTimeout(btn.mailLabelTimer);
    const write = () => (btn.querySelector(".mail-btn-label").textContent = label);
    if (status === "sending") btn.mailLabelTimer = setTimeout(write, 180);
    else write();
  }

  // A list that is drawn again shows the mail buttons at work as circles.
  function resumeMailButtons(box) {
    box.querySelectorAll(".mail-btn[data-mail-status]").forEach((btn) => {
      if (!btn.mailOrb) window.cftMotion.playMail(btn, btn.dataset.mailStatus);
    });
  }

  // The server signs in to the mail server while somebody is about to send a mail, so the mail leaves at once.
  // It keeps the connection for 4 minutes.
  const MAIL_READY_MS = 180000;
  let mailReadyAt = -Infinity;
  function getMailReady() {
    if (!state.authToken || performance.now() - mailReadyAt < MAIL_READY_MS) return;
    const { billing, enquiries } = getEffectivePermissions();
    if (billing !== "write" && enquiries !== "write" && !canSendLinks()) return;
    mailReadyAt = performance.now();
    apiRequest(`${API_BASE}/mail/ready`, { showLoader: false }).catch(() => {}); // The mail itself shows a problem.
  }
  document.addEventListener("pointerover", (e) => {
    if (e.target.closest?.(".mail-btn, .sdb-dock-btn--mail")) getMailReady();
  });

  // The circle turns at least for a short moment, also when the server answers at once.
  async function waitForMail(request) {
    const [res] = await Promise.all([request, new Promise((resolve) => setTimeout(resolve, MAIL_WAIT_MS))]);
    return res;
  }

  // The server answers after the mails are really sent. A few shops at a time keep each answer quick.
  const MAIL_SHOPS_PER_REQUEST = 8;

  // Fails when no mail was sent. Otherwise the result says who got it, who was skipped and who failed.
  async function sendBillMails(month, shopIds, template, onProgress = () => {}) {
    const result = { sent_count: 0, skipped_shops: [], failed_shops: [] };
    for (let i = 0; i < shopIds.length; i += MAIL_SHOPS_PER_REQUEST) {
      const batch = shopIds.slice(i, i + MAIL_SHOPS_PER_REQUEST);
      try {
        const res = await waitForMail(
          apiRequest(`${API_BASE}/bills/send-emails`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ billing_month: month, shop_ids: batch, template_type: template }),
            showLoader: false,
          })
        );
        result.sent_count += res.sent_count;
        result.skipped_shops.push(...(res.skipped_shops || []));
        result.failed_shops.push(...(res.failed_shops || []));
      } catch (err) {
        if (result.sent_count === 0) throw err;
        const names = new Map(state.shops.map((s) => [s.id, s.shop_name]));
        result.failed_shops.push(...shopIds.slice(i).map((id) => `${names.get(id) || "A shop"}: ${err.message}`));
        break;
      }
      onProgress(result.sent_count);
    }
    if (result.sent_count === 0) {
      throw new Error(result.failed_shops[0] || result.skipped_shops[0] || "The mail was not sent.");
    }
    return result;
  }

  function getWarningMailLabel(status) {
    return status === "sending" ? "Sending" : status === "sent" ? "Sent" : "Mail";
  }

  // Kept in state as well, so the button shows the right step after a page or filter change.
  function setWarningMailStatus(shopId, status) {
    if (status) state.warningMailStatus.set(shopId, status);
    else state.warningMailStatus.delete(shopId);
    const btn = [...document.querySelectorAll("[data-warning-shop-id]")].find(
      (el) => el.dataset.warningShopId === shopId
    );
    setMailButton(btn, status, getWarningMailLabel(status));
  }

  const SHOPS_PER_PAGE = 9;

  function renderShopPager(
    prefix,
    page,
    total,
    filters = [],
    { perPage = SHOPS_PER_PAGE, noun = "shop", nouns = `${noun}s` } = {}
  ) {
    const pager = document.getElementById(prefix);
    const text = document.getElementById(`${prefix}-text`);
    const nav = document.getElementById(`${prefix}-nav`);
    if (!pager || !text || !nav) return;
    const pageCount = Math.ceil(total / perPage);
    pager.classList.toggle("hidden", pageCount <= 1);
    if (pageCount <= 1) {
      nav.innerHTML = "";
      return;
    }

    const first = (page - 1) * perPage + 1;
    const last = Math.min(total, page * perPage);
    const names = {
      paid: "paid",
      partial: "partially paid",
      pending: "pending",
      flagged: "flagged",
      active: "active",
      vacated: "vacated",
    };
    const kind = filters.length === 1 ? `${names[filters[0]]} ` : filters.length > 1 ? "filtered " : "";
    text.textContent = `Showing ${first === last ? `${noun} ${last}` : `${first} to ${last}`} of ${total} ${kind}${nouns}`;

    // Three page numbers at a time, starting from the open page: 1 2 3, then 2 3 4, then 3 4 5.
    const from = Math.max(1, Math.min(page, pageCount - 2));
    const pages = [from, from + 1, from + 2].filter((n) => n <= pageCount);
    const button = (target, label, content, attrs = "") =>
      `<button type="button" data-shop-page="${target}" aria-label="${label}"${attrs}>${content}</button>`;
    nav.innerHTML =
      button(page - 1, "Previous page", "&lsaquo;", page === 1 ? " disabled" : "") +
      pages.map((n) => button(n, `Page ${n} of ${pageCount}`, n, n === page ? ' aria-current="page"' : "")).join("") +
      button(page + 1, "Next page", "&rsaquo;", page === pageCount ? " disabled" : "");
  }

  // Round arrow buttons with the page number between them, used on Settlement and on the Dashboard.
  function renderRoundPager(prefix, page, perPage, total, nouns = "shops") {
    const pageCount = Math.ceil(total / perPage);
    document.getElementById(prefix).classList.toggle("hidden", pageCount <= 1);
    const first = (page - 1) * perPage + 1;
    const last = Math.min(total, page * perPage);
    document.getElementById(`${prefix}-text`).textContent = `${first === last ? last : `${first} to ${last}`} of ${total} ${nouns}`;
    const button = (target, label, path) =>
      `<button type="button" data-shop-page="${target}" aria-label="${label}"${target < 1 || target > pageCount ? " disabled" : ""}>${enquiryIcon(`<path d="${path}"/>`)}</button>`;
    document.getElementById(`${prefix}-nav`).innerHTML =
      button(page - 1, "Previous page", "m14.5 6-6 6 6 6") +
      `<b tabindex="-1" aria-current="page" aria-label="Page ${page} of ${pageCount}">${page}</b>` +
      button(page + 1, "Next page", "m9.5 6 6 6-6 6");
  }

  function initShopPager(prefix, listId, goToPage) {
    const nav = document.getElementById(`${prefix}-nav`);
    if (!nav) return;
    nav.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-shop-page]");
      if (!btn || btn.disabled) return;
      goToPage(Number(btn.dataset.shopPage));
      nav.querySelector("[aria-current]")?.focus({ preventScroll: true });
      document.getElementById(listId).scrollIntoView({ block: "start" });
    });
  }

  function getShopStatusMatches(bill) {
    const balance = getBillPendingBalance(bill);
    const paid = getBillPaidAmount(bill);
    return {
      paid: balance <= 0.01 && paid > 0,
      partial: paid > 0.01 && balance > 0.01,
      pending: paid <= 0.01 && balance > 0.01,
      flagged: Boolean(bill.exceeds_50_percent_advance),
    };
  }

  // The parts that shop cards on the Dashboard and on Monthly Bills have in common.
  function getShopCardParts(bill, topLineHtml = "") {
    const count = (what) => `data-count="bill-${escapeHtml(bill.shop_id)}-${what}"`;
    const balance = getBillPendingBalance(bill);
    const paidAmt = getBillPaidAmount(bill);
    const thisMonth = Number(bill.monthly_total || 0);
    // Taken from the balance so the three lines always add up to it.
    const fromEarlier = round2(balance + paidAmt - thisMonth);
    const isDue = balance > 0.01;
    const statusText = isDue
      ? paidAmt > 0.01
        ? "Partially paid"
        : "Pending"
      : paidAmt > 0
        ? "Paid"
        : "No dues";
    return {
      balance,
      thisMonth,
      fromEarlier,
      paidAmt,
      count,
      shopNums: (bill.shop_numbers || []).join(", ") || "-",
      statusText,
      pendingHtml: `
            <div>
              <span class="dash-label">${balance < -0.01 ? "Credit" : "Pending"}</span>
              <strong class="dash-money dash-shop-pending" ${count("pending")}>${dashMoney(Math.abs(balance))}</strong>
            </div>`,
      linesHtml: `
          <dl class="dash-shop-lines">
            ${topLineHtml}
            <div><dt>This month</dt><dd class="dash-money" ${count("month")}>${dashMoney(thisMonth)}</dd></div>
            <div><dt>From earlier months</dt><dd class="dash-money" ${count("earlier")}>${dashMoney(fromEarlier, fromEarlier < 0 ? "" : "+")}</dd></div>
            <div><dt>Collected</dt><dd class="dash-money is-collected" ${count("paid")}>${dashMoney(paidAmt, "\u2212")}</dd></div>
          </dl>`,
    };
  }

  // Flagged: the pending amount is more than half of the advance. Only roles with alerts see it.
  const isFlaggedBill = (bill) => canViewAdvanceAlerts() && Boolean(bill.exceeds_50_percent_advance);

  function flagHtml() {
    return `<span class="dash-flag" aria-hidden="true"><svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V4M5 4h13l-3 4.5L18 13H5"/></svg></span>`;
  }

  // The name of a flagged shop is red. The hidden word says the same to a screen reader.
  function shopNameButton(bill, hasFlag = false) {
    const isFlagged = isFlaggedBill(bill);
    return `<button type="button" class="dash-row-open${isFlagged ? " is-flagged-name" : ""}">${escapeHtml(bill.shop_name)}${isFlagged ? `<span class="dash-hide">, flagged</span>` : ""}</button>${isFlagged && hasFlag ? `<span class="dash-flag-spot" title="${escapeHtml(flagReason(bill))}">${flagHtml()}</span>` : ""}`;
  }

  function flagReason(bill) {
    const advance = Number(bill.advance_amount || 0);
    return advance > 0
      ? `Pending is ${Math.round((getBillPendingBalance(bill) / advance) * 100)}% of the advance`
      : "Pending is more than half of the advance";
  }

  // The signs differ in shape, not in colour: a full circle with a tick, a half circle, an empty circle.
  const statusSign = (inside) => `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" stroke-width="1.5"/>${inside}</svg>`;
  const STATUS_SIGNS = {
    paid: statusSign('<circle cx="8" cy="8" r="6.25" fill="currentColor"/><path d="m5.3 8.2 1.9 1.9 3.6-3.9" fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>'),
    partial: statusSign('<path d="M8 1.75a6.25 6.25 0 0 1 0 12.5z" fill="currentColor"/>'),
    pending: statusSign(""),
  };

  function shopStatusHtml(bill) {
    const text = getShopCardParts(bill).statusText;
    const look = { Paid: "paid", "Partially paid": "partial", Pending: "pending" }[text] || "none";
    return `<span class="dash-status">${STATUS_SIGNS[look] || ""}${text}</span>`;
  }

  function getLastPayment(shopId) {
    if (dashPast.key !== dashPastKey()) return null;
    return (dashPast.payments || [])
      .filter((p) => p.shop_id === shopId && Number(p.total) > 0 && paymentDay(p))
      .sort((a, b) => paymentDay(b).localeCompare(paymentDay(a)))[0];
  }

  // This month beside last month for one shop, in the box beside the mouse.
  function shopRowTip(bill) {
    const c = dashCompare;
    const old = c.shops.get(bill.shop_id);
    const paid = getBillPaidAmount(bill);
    const pending = getBillPendingBalance(bill);
    const earlier = round2(pending + paid - Number(bill.monthly_total || 0));
    const money = (value) => (value < -0.004 ? `${plainMoney(-value)} credit` : plainMoney(value));
    const line = (label, now, before, good, isFair) =>
      `<tr><th scope="row">${label}</th><td>${old ? money(before) : "-"}</td><td><b>${money(now)}</b></td><td>${old ? changeHtml(now, before, good, isFair) : ""}</td></tr>`;
    const last = getLastPayment(bill.shop_id);
    const notes = [
      !c.isLoaded ? `Loading ${c.name}.` : !old ? `No bill in ${c.name}.` : c.isRunning ? c.isFair ? `Collected and pending as ${c.pendingWhen}.` : `${c.name} is shown as a whole month.` : "",
      isFlaggedBill(bill) ? `${flagReason(bill)}.` : "",
      last ? `Last payment ${plainMoney(last.total)} on ${graphDateLabel(paymentDay(last))}.` : "",
    ].filter(Boolean);
    return `
      <strong${isFlaggedBill(bill) ? ` class="is-flagged-name"` : ""}>${escapeHtml(bill.shop_name)}</strong>
      <table>
        <tr><td></td><th scope="col">${c.name}</th><th scope="col">${longMonth(state.billingMonth)}</th><th scope="col">Change</th></tr>
        ${line("Bill", Number(bill.monthly_total || 0), old?.billed, "up", true)}
        ${line("Collected", paid, old?.collected, "up", c.isFair)}
        ${line("Pending", pending, old?.pending, "down", c.isFair)}
      </table>
      ${Math.abs(earlier) >= 0.01 ? `<div><span>${earlier < 0 ? "Credit from" : "From"} earlier months</span><b>${plainMoney(Math.abs(earlier))}</b></div>` : ""}
      ${notes.length ? `<p>${notes.join(" ")}</p>` : ""}`;
  }

  // One shop as a card. The ring is the paid part of everything the shop has to pay.
  function shopCardHtml(bill, i) {
    const pending = getBillPendingBalance(bill);
    const paid = Math.max(0, getBillPaidAmount(bill));
    const dues = paid + Math.max(0, pending);
    const share = dues > 0 ? (paid / dues) * 100 : 100;
    // 100% only when nothing is left to pay.
    const percent = pending > 0.01 ? Math.min(99, Math.round(share)) : 100;
    return `
        <div class="shop-card-plain" data-card="${escapeHtml(bill.shop_id)}" data-quick-shop-id="${escapeHtml(bill.shop_id)}" ${tipAttr(`shop-${i}`, shopRowTip(bill))}>
          <svg class="shop-card-ring" viewBox="0 0 96 96" aria-hidden="true">
            <circle cx="48" cy="48" r="40"/>
            ${percent > 0 ? `<circle class="is-paid" data-part="ring" data-value="${percent}" cx="48" cy="48" r="40" pathLength="100" stroke-dasharray="${percent} 100" transform="rotate(-90 48 48)"/>` : ""}
            <text x="48" y="50" data-count="ring-${escapeHtml(bill.shop_id)}">${percent}%</text>
            <text class="is-small" x="48" y="65">paid</text>
          </svg>
          <div class="shop-card-text">
            <div class="shop-card-top">
              <div>
                ${shopNameButton(bill)}
                <small>${escapeHtml(withBranch((bill.shop_numbers || []).join(", ") || "-", bill))}</small>
              </div>
              <div class="shop-card-status">${shopStatusHtml(bill)}</div>
            </div>
            <div class="shop-card-money">
              <div><small>${pending < -0.01 ? "Credit" : "Pending"}</small><strong class="dash-money" data-count="card-${escapeHtml(bill.shop_id)}">${plainMoney(Math.abs(pending))}</strong></div>
            </div>
          </div>
        </div>`;
  }

  function renderDashboardQuickShopsList() {
    const grid = document.getElementById("dashboard-quick-shops-grid");
    document.getElementById("dashboard-shop-pager").classList.add("hidden");
    const listCard = document.getElementById("dashboard-quick-shops-card");
    listCard.classList.remove("is-cards");
    const view = DASH_VIEWS[state.quickShopView];
    document.getElementById("dash-list-title").textContent = view ? view.title : "All Shops";
    document.getElementById("btn-dash-show-all").classList.toggle("hidden", !view);
    const showEmpty = (text) => {
      grid.innerHTML = `<div class="shop-overview-empty">${escapeHtml(text)}</div>`;
    };

    if (!state.bills || state.bills.length === 0) {
      showEmpty(`No bills for ${formatMonthFull(state.billingMonth)}.`);
      return;
    }

    const showAdvAlerts = canViewAdvanceAlerts();
    document.querySelector("#shop-filter .shop-filter-flagged").classList.toggle("hidden", !showAdvAlerts);
    const filters = state.quickShopFilters.filter((f) => f !== "flagged" || showAdvAlerts);
    const query = state.quickShopSearch.trim().toLowerCase();
    const matchingBills = state.bills.filter((bill) => {
      const matches = getShopStatusMatches(bill);
      if (view && !view.has(bill)) return false;
      if (filters.length > 0 && !filters.some((f) => matches[f])) return false;
      return `${bill.shop_name || ""} ${(bill.shop_numbers || []).join(" ")}`.toLowerCase().includes(query);
    });
    const bills =
      view && !state.quickShopSort
        ? [...matchingBills].sort((a, b) => view.value(b) - view.value(a))
        : state.quickShopSort
          ? sortBillsByPending(matchingBills, state.quickShopSort)
          : orderByShopNumber(matchingBills);
    if (bills.length === 0) {
      showEmpty(view && !query && !filters.length ? "No shops here." : "No shops match.");
      return;
    }

    // The filter covers every shop first; only its result is cut into pages.
    const pageKey = [state.billingMonth, state.quickShopView, state.quickShopSort, query, ...filters].join("|");
    if (state.quickShopPageKey !== pageKey) Object.assign(state, { quickShopPageKey: pageKey, quickShopPage: 1 });
    state.quickShopPage = Math.min(state.quickShopPage, Math.ceil(bills.length / DASH_SHOPS_PER_PAGE));
    const from = (state.quickShopPage - 1) * DASH_SHOPS_PER_PAGE;
    const shown = bills.slice(from, from + DASH_SHOPS_PER_PAGE);
    renderRoundPager("dashboard-shop-pager", state.quickShopPage, DASH_SHOPS_PER_PAGE, bills.length);
    if (getShopView("overview") === "cards") {
      listCard.classList.add("is-cards");
      showShops(grid, "overview", `<div class="shop-cards-plain">${shown.map(shopCardHtml).join("")}</div>`);
      return;
    }
    grid.dataset.shopView = "list";

    const c = dashCompare;
    const isPendingView = state.quickShopView === "pending";
    // Always with paise, so that the rupees of all shops stand exactly below each other.
    const money = (value) => (value < -0.004 ? `<span class="is-credit">Credit</span> ${dashMoney(-value)}` : dashMoney(value));
    // Without a single bill in the month before there is nothing to compare, so its two columns are left out.
    const hasPast = !c.isLoaded || state.bills.some((bill) => c.shops.has(bill.shop_id));
    const isShown = (look) => hasPast || !["old", "change"].includes(look);
    const heads = isPendingView
      ? ["From this month", "From earlier months", `Pending ${c.pendingWhen}`, "Pending now", "Change"]
      : [c.name, longMonth(state.billingMonth), "Change", "Collected", "Pending"];
    const cells = (bill) => {
      const old = c.shops.get(bill.shop_id);
      const pending = getBillPendingBalance(bill);
      const none = `<span class="is-none">${c.isLoaded ? "No bill" : "-"}</span>`;
      if (isPendingView) {
        const earlier = getEarlierPending(bill);
        return [
          ["wide", money(round2(pending - earlier))],
          ["wide", money(earlier)],
          ["old", old ? money(old.pending) : none],
          ["main", money(pending)],
          ["change", old ? changeHtml(pending, old.pending, "down", c.isFair) : ""],
        ];
      }
      return [
        ["old", old ? money(old.billed) : none],
        ["bill", money(Number(bill.monthly_total || 0))],
        ["change", old ? changeHtml(Number(bill.monthly_total || 0), old.billed) : ""],
        ["wide", money(getBillPaidAmount(bill))],
        ["main", money(pending)],
      ];
    };
    const looks = isPendingView ? ["wide", "wide", "old", "main", "change"] : ["old", "bill", "change", "wide", "main"];

    grid.innerHTML = `
      <table class="dash-table">
        <thead><tr><th scope="col">Shop</th><th scope="col" class="is-status">Status</th>${heads.map((head, i) => (isShown(looks[i]) ? `<th scope="col" class="is-${looks[i]}">${head}</th>` : "")).join("")}<th scope="col" class="is-number"><span class="dash-hide">Shop number</span></th></tr></thead>
        <tbody>
          ${shown
            .map((bill) => {
              const numbers = escapeHtml(withBranch((bill.shop_numbers || []).join(", ") || "-", bill));
              return `
          <tr class="dash-row" data-quick-shop-id="${escapeHtml(bill.shop_id)}">
            <td><div class="dash-shop-cell">${shopNameButton(bill, true)}<small>${numbers}</small></div></td>
            <td class="is-status">${shopStatusHtml(bill)}</td>
            ${cells(bill).filter(([look]) => isShown(look)).map(([look, html]) => `<td class="is-${look}">${html}</td>`).join("")}
            <td class="is-number">${numbers}</td>
          </tr>`;
            })
            .join("")}
        </tbody>
      </table>`;
  }

  // Lowest or highest pending amount first, as shown on the cards; without an order the bills stay as they are.
  function sortBillsByPending(bills, order) {
    if (!order) return bills;
    const direction = order === "asc" ? 1 : -1;
    return [...bills].sort((a, b) => direction * (getBillPendingBalance(a) - getBillPendingBalance(b)));
  }

  // "Highest first" orders of the Monthly Bills filter. The amount is the one charged on that month's bill.
  const BILL_TOP_SORTS = {
    bill: { value: (bill) => Number(bill.monthly_total || 0) },
    rent: { line: "Rent", value: (bill) => Number(bill.rs_licensing_fee || bill.rs_fee || 0) },
    sales: { line: "Sales", value: (bill) => Number(bill.monthly_sales || 0) },
  };

  function sortBills(bills, order) {
    const top = BILL_TOP_SORTS[order];
    return top ? [...bills].sort((a, b) => top.value(b) - top.value(a)) : sortBillsByPending(bills, order);
  }

  // One Filter button with tick boxes and a sort order. Returns a function that ticks the given statuses from outside.
  function initShopFilter(wrapId, onChange) {
    const wrap = document.getElementById(wrapId);
    if (!wrap) return null;
    const btn = wrap.querySelector(".shop-filter-toggle");
    const menu = wrap.querySelector(".shop-filter-menu");
    const label = wrap.querySelector(".shop-filter-label");
    const boxes = [...menu.querySelectorAll("input[type=checkbox]")];
    const sorts = [...menu.querySelectorAll("input[type=radio]")];

    const setOpen = (open) => {
      menu.classList.toggle("hidden", !open);
      btn.setAttribute("aria-expanded", String(open));
    };
    const apply = () => {
      const picked = boxes.filter((box) => box.checked);
      const sort = sorts.find((option) => option.checked && option.value);
      const active = sort ? [...picked, sort] : picked;
      label.textContent =
        active.length === 0
          ? "Filter"
          : active.length === 1
            ? active[0].nextElementSibling.textContent
            : `${active.length} selected`;
      btn.classList.toggle("is-active", active.length > 0);
      onChange(picked.map((box) => box.value), sort ? sort.value : "");
    };
    const setPicked = (statuses) => {
      boxes.forEach((box) => {
        box.checked = statuses.includes(box.value);
      });
      apply();
    };

    btn.addEventListener("click", () => setOpen(menu.classList.contains("hidden")));
    menu.addEventListener("change", apply);
    wrap.querySelector(".shop-filter-clear").addEventListener("click", () => {
      sorts.forEach((option) => {
        option.checked = !option.value;
      });
      setPicked([]);
      setOpen(false);
      btn.focus();
    });
    document.addEventListener("click", (e) => {
      if (!wrap.contains(e.target)) setOpen(false);
    });
    wrap.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      btn.focus();
    });
    return setPicked;
  }

  // --- Card view and List view, on every page with shops ---
  // The page opens in the view that is written here. The last choice for each page is kept in this browser.
  const SHOP_VIEWS = {
    overview: { start: "list", key: "cft_dash_shop_look", render: () => renderDashboardQuickShopsList() },
    billing: { start: "cards", render: () => renderBillingCardsGrid() },
    eb: { start: "cards", render: () => renderAllEbSummaryTable() },
    collections: { start: "cards", render: () => renderCollectShops() },
    shops: { start: "cards", render: () => renderShopsCards() },
    settlement: { start: "cards", render: () => renderSettlements() },
    "shop-history": { start: "list", key: "cft_view_shop-list", render: () => renderShopHistory() },
    enquiries: { start: "cards", render: () => showEnquiryView() },
    access: { start: "cards", render: () => renderUsersList() },
  };
  const getViewKey = (page) => SHOP_VIEWS[page].key || `cft_view_${page}`;

  function getShopView(page) {
    const saved = localStorage.getItem(getViewKey(page));
    return ["cards", "list"].includes(saved) ? saved : SHOP_VIEWS[page].start;
  }

  // Puts the shops of a page in their box, in the chosen view, and lets their numbers count.
  function showShops(box, page, html, hasShops = true) {
    const view = getShopView(page);
    const isFresh = box.dataset.shopView !== view;
    box.dataset.shopView = view;
    box.classList.toggle("is-list", hasShops && view === "list");
    box.innerHTML = html;
    window.cftMotion.playCards(box, { isFresh });
  }

  // The heading of a list. Each column is [heading, look]; the looks are in the "List view" part of dashboard-clean.css.
  function listHeadHtml(line, columns) {
    return `<div class="shop-line-head ${line}" aria-hidden="true">${columns.map(([text, look = ""]) => `<span class="${look}">${text}</span>`).join("")}</div>`;
  }

  function lineNameHtml(name, number, extra = "") {
    return `<span class="is-name"><strong title="${escapeHtml(name)}">${escapeHtml(name)}</strong><small>${escapeHtml(number)}</small>${extra}</span>`;
  }

  const VIEW_ICON = (path) =>
    `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
  const VIEW_OPTIONS = [
    ["list", "List view", '<path d="M4 6h16M4 12h16M4 18h16"/>'],
    ["cards", "Card view", '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>'],
  ];

  // The "View" button beside "Filter".
  function initViewMenu(wrap) {
    const page = wrap.dataset.viewPage;
    wrap.innerHTML = `
      <button type="button" id="btn-view-${page}" class="shop-filter-toggle" aria-haspopup="menu" aria-expanded="false" aria-controls="view-menu-${page}">
        ${VIEW_ICON('<rect x="3.5" y="4.5" width="5.5" height="5.5" rx="1.4"/><rect x="3.5" y="14" width="5.5" height="5.5" rx="1.4"/><path d="M13 7.25h7.5M13 16.75h7.5"/>')}
        <span>View</span>
        <svg class="shop-tool-arrow" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
      </button>
      <div id="view-menu-${page}" class="shop-filter-menu shop-view-menu hidden" role="menu" aria-label="View">
        ${VIEW_OPTIONS.map(
          ([view, name, path]) =>
            `<button type="button" role="menuitemradio" data-shop-look="${view}">${VIEW_ICON(path)}<span>${name}</span><svg class="shop-view-tick" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></button>`
        ).join("")}
      </div>`;
    const [btn, menu] = wrap.children;
    const looks = [...menu.children];

    const setOpen = (open) => {
      menu.classList.toggle("hidden", !open);
      btn.setAttribute("aria-expanded", String(open));
    };
    const markLook = () => looks.forEach((look) => look.setAttribute("aria-checked", String(look.dataset.shopLook === getShopView(page))));

    btn.addEventListener("click", () => setOpen(menu.classList.contains("hidden")));
    looks.forEach((look) =>
      look.addEventListener("click", () => {
        localStorage.setItem(getViewKey(page), look.dataset.shopLook);
        markLook();
        setOpen(false);
        btn.focus();
        hideDashTip();
        SHOP_VIEWS[page].render();
      })
    );
    document.addEventListener("click", (e) => {
      if (!wrap.contains(e.target)) setOpen(false);
    });
    wrap.addEventListener("keydown", (e) => {
      if (menu.classList.contains("hidden")) return;
      if (e.key === "Escape") {
        // Only the menu closes, not the choosing of shops behind it.
        e.stopPropagation();
        setOpen(false);
        btn.focus();
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const step = e.key === "ArrowDown" ? 1 : -1;
        const from = looks.indexOf(document.activeElement);
        looks[from < 0 ? 0 : (from + step + looks.length) % looks.length].focus();
      }
    });
    markLook();
  }

  function initDashboardShopList() {
    document.getElementById("dash-branches").addEventListener("click", (e) => {
      const card = e.target.closest("[data-open-branch]");
      if (card) openBranch(card.dataset.openBranch);
    });
    const renderList = () => {
      hideDashTip();
      markDashView();
      renderDashboardStatusCounts();
      renderDashboardQuickShopsList();
    };
    const setPicked = initShopFilter("shop-filter", (statuses, sort) => {
      state.quickShopFilters = statuses;
      state.quickShopSort = sort;
      if (statuses.length === 0 && !sort) state.quickShopView = "";
      renderList();
    });
    document.querySelectorAll("[data-view-page]").forEach(initViewMenu);
    // A click on Collected, Pending or Flagged shows its shops in the list below. A second click shows all shops again.
    document.getElementById("dash-boxes").addEventListener("click", (e) => {
      const box = e.target.closest("[data-dash-view]");
      if (!box) return;
      // The total belongs to every shop, so that box always shows all of them.
      const isSame = box.dataset.dashView === state.quickShopView;
      const view = isSame || box.dataset.dashView === "revenue" ? "" : box.dataset.dashView;
      setPicked([]);
      state.quickShopView = view;
      renderList();
      const list = document.getElementById("dashboard-quick-shops-card");
      if (view && list.getBoundingClientRect().top > window.innerHeight * 0.6) list.scrollIntoView({ block: "start" });
    });
    document.getElementById("btn-dash-show-all").addEventListener("click", () => {
      state.quickShopView = "";
      setPicked([]);
    });
    document.getElementById("dash-search-input").addEventListener("input", (e) => {
      state.quickShopSearch = e.target.value;
      renderDashboardQuickShopsList();
    });
    const grid = document.getElementById("dashboard-quick-shops-grid");
    grid.addEventListener("click", (e) => {
      const row = e.target.closest("[data-quick-shop-id]");
      if (row) openShopFinancialModal(row.dataset.quickShopId);
    });
    grid.addEventListener("focusin", (e) => {
      const row = e.target.closest(".shop-card-plain");
      if (row && e.target.matches(":focus-visible")) showDashTip(row);
    });
    initShopPager("dashboard-shop-pager", "dashboard-quick-shops-card", (page) => {
      state.quickShopPage = page;
      renderDashboardQuickShopsList();
    });
  }

  function openShopFinancialModal(shopId) {
    if (!state.bills.some((b) => b.shop_id === shopId)) return;
    hideDashTip();
    dashPanelShopId = shopId;
    renderShopPanel();
    openModal("shop-financial-modal");
    document.getElementById("shop-financial-modal-body").scrollTop = 0;
  }

  // The charges of one bill, in the same order everywhere.
  function getBillCharges(bill) {
    const order = ["rent", "cash", "gst", "maint", "eb", "other"];
    return getRevenueParts([bill], Number(bill.monthly_total || 0))
      .filter((p) => Math.abs(p.value) > 0.004)
      .sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  }

  // The pop-up with everything about one shop.
  function renderShopPanel() {
    const bill = state.bills.find((b) => b.shop_id === dashPanelShopId);
    if (!bill) {
      closeModal("shop-financial-modal");
      return;
    }
    const month = state.billingMonth;
    const total = Number(bill.monthly_total || 0);
    const paid = getBillPaidAmount(bill);
    const balance = getBillPendingBalance(bill);
    // Taken from the balance so the amounts always add up to it.
    const fromEarlier = round2(balance + paid - total);
    const isDue = balance > 0.01;

    const names = { gst: "GST (18%)" };
    const signed = (value) => `${value < -0.004 ? "\u2212" : ""}${plainMoney(Math.abs(value))}`;
    const row = (label, value, icon = "") => `<li>${icon}<span>${label}</span><b>${signed(value)}</b></li>`;
    const charges = getBillCharges(bill).map((p) => row(names[p.key] || p.label, p.value, chargeIcon(p.key)));
    if (Math.abs(fromEarlier) > 0.01) charges.push(row(fromEarlier > 0 ? "From earlier months" : "Credit from earlier months", fromEarlier));
    if (balance < -0.01) charges.push(row("Paid too much", -balance));

    const days = Number(bill.total_days_in_month || getDaysInMonth(month));
    const billedDays = Number(bill.billed_days ?? days);
    const [label, amount] = isDue ? ["Pending", balance] : paid > 0.01 ? ["Fully paid", paid] : ["Nothing to pay", 0];

    document.getElementById("shop-financial-modal-title").textContent = bill.shop_name || "Shop";
    document.getElementById("shop-financial-modal-sub").textContent = [
      withBranch((bill.shop_numbers || []).join(", "), bill),
      formatMonthFull(month),
    ]
      .filter(Boolean)
      .join(", ");
    // The green box already says that it is paid.
    document.getElementById("shop-financial-modal-status").innerHTML = isDue ? shopStatusHtml(bill) : "";
    document.getElementById("shop-financial-modal-body").innerHTML = `
      <div class="shop-pop-main${isDue ? "" : " is-paid"}">
        <span>${label}</span>
        <strong class="dash-money">${plainMoney(amount)}</strong>
        ${isFlaggedBill(bill) ? `<p>${flagHtml()}${flagReason(bill)}</p>` : ""}
      </div>
      <ul class="shop-pop-charges">${charges.join("")}</ul>
      ${billedDays < days ? `<p class="shop-pop-days">Billed for ${billedDays} of ${days} days</p>` : ""}
      ${isDue ? `<p class="shop-pop-paid"><span>Paid so far</span><span><b>${plainMoney(paid)}</b> of <b>${plainMoney(round2(balance + paid))}</b></span></p>` : ""}`;

    // With "Both" the shop can be in the other branch, so its bill is opened from the page of that branch.
    const canOpen = !showsAllBranches() && canSeeBillPayments();
    const foot = document.getElementById("shop-financial-modal-foot");
    foot.classList.toggle("hidden", !canOpen);
    foot.innerHTML = canOpen ? `<button type="button" class="is-main" data-panel-open="bill">Open bill</button>` : "";
  }

  function initShopPanel() {
    document.getElementById("shop-financial-modal-foot").addEventListener("click", (e) => {
      if (e.target.closest("[data-panel-open=bill]")) openBillView(dashPanelShopId);
    });
    document.getElementById("bill-view-modal").addEventListener("click", (e) => {
      const target = e.target.closest("[data-bill-view]")?.dataset.billView;
      if (target === "back") closeModal("bill-view-modal");
      if (target === "close") closeBillAndShop();
      if (target === "retry") loadBillPayments();
      if (target === "edit") openShopBillingDashboard(billView.shopId).catch((err) => showToast(err.message, "error"));
    });
  }

  // --- The opened bill: the charges and how it was paid ---
  const PAY_ICONS = {
    Cash: CHARGE_ICONS.cash,
    UPI: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M11 18h2"/>',
    Card: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 9.5h19M6.5 15h4"/>',
    "Bank transfer": '<path d="M3 9.5 12 4l9 5.5zM5.5 10v7M10 10v7M14 10v7M18.5 10v7M3.5 20h17"/>',
  };
  const billView = { shopId: "", month: "", paid: 0, payments: null, error: "", loadId: 0 };

  // The MD chooses on the Access page who sees how a bill was paid.
  // Money is never collected here, only on the Collections page.
  function canSeeBillPayments() {
    const { billing, payment_details: level = "none" } = getEffectivePermissions();
    return billing !== "none" && level !== "none";
  }

  const isBillViewOpen = () => !document.getElementById("bill-view-modal").classList.contains("hidden");
  const getBillViewBill = () =>
    state.bills.find((b) => b.shop_id === billView.shopId && b.billing_month === billView.month);

  function openBillView(shopId) {
    Object.assign(billView, { shopId, month: state.billingMonth });
    if (!getBillViewBill()) return;
    loadBillPayments();
    openModal("bill-view-modal");
    document.getElementById("bill-view-body").scrollTop = 0;
  }

  // The bill lies on top of the shop, so both leave together, with one step back for each in the browser.
  function closeBillAndShop() {
    const isTop = window.history.state?.modalId === "bill-view-modal";
    closeModal("bill-view-modal", true);
    closeModal("shop-financial-modal", true);
    if (!isTop) return;
    _ignoringGlobalPopstate = true;
    window.history.go(-2);
  }

  async function loadBillPayments() {
    const loadId = (billView.loadId += 1);
    Object.assign(billView, { payments: null, error: "", paid: getBillPaidAmount(getBillViewBill()) });
    renderBillView();
    const params = new URLSearchParams({ shop_id: billView.shopId, billing_month: billView.month });
    let answer = null;
    let error = "";
    try {
      answer = await apiRequest(`${API_BASE}/payments/of-bill?${params}`, { showLoader: false, cache: "no-store" });
    } catch (err) {
      error = err.message || "Request failed";
    }
    if (loadId !== billView.loadId) return;
    Object.assign(billView, { payments: answer?.items || [], error });
    if (isBillViewOpen()) renderBillView();
  }

  // After a payment or a change in the bill the payments are read again.
  function refreshBillView() {
    const bill = getBillViewBill();
    if (!bill || !canSeeBillPayments()) closeModal("bill-view-modal");
    else if (Math.abs(getBillPaidAmount(bill) - billView.paid) > 0.004) loadBillPayments();
    else renderBillView();
  }

  function getBillPaymentRows(paid) {
    const rows = billView.payments.map((p) => ({
      how: getPaidHowText(p).replace(/^UPI.*/, "UPI"),
      when: p.received_at ? `${graphDateLabel(paymentDay(p))}, ${formatCollectionTime(p.received_at)}` : "Not recorded",
      who: p.collector || "Not recorded",
      amount: Number(p.total || 0),
    }));
    // Money from an Excel file, or from before payments were saved one by one.
    const missing = round2(paid - sumOf(rows, (row) => row.amount));
    if (Math.abs(missing) > 0.01) {
      rows.push({ how: missing > 0 ? "Not recorded" : "Lowered in the bill", when: "Not recorded", who: "Not recorded", amount: missing });
    }
    return rows;
  }

  function billPaymentsHtml(paid) {
    if (!billView.payments) return `<h4>Payments</h4><p class="bill-view-note" role="status">Loading the payments.</p>`;
    if (billView.error) {
      return `<h4>Payments</h4><p class="bill-view-note" role="alert">The payments could not be loaded. ${escapeHtml(billView.error)} <button type="button" data-bill-view="retry">Try again</button></p>`;
    }
    const rows = getBillPaymentRows(paid);
    const parts = rows.filter((row) => row.amount > 0).length;
    if (!rows.length) return `<h4>Payments</h4><p class="bill-view-note">Nothing is paid yet.</p>`;
    let no = 0;
    return `
      <h4>Paid in ${parts} ${parts === 1 ? "part" : "parts"}</h4>
      <table class="bill-view-table">
        <thead><tr><th scope="col">Part</th><th scope="col">Date and time</th><th scope="col">Paid by</th><th scope="col">Paid to</th><th scope="col">Amount</th></tr></thead>
        <tbody>
          ${rows
            .map(
              (row) => `
          <tr>
            <td class="is-no">${row.amount > 0 ? (no += 1) : ""}</td>
            <td class="is-when">${row.when}</td>
            <td class="is-how"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PAY_ICONS[row.how] || CHARGE_ICONS.other}</svg>${escapeHtml(row.how)}</td>
            <td class="is-who">${escapeHtml(row.who)}</td>
            <td class="is-amount">${row.amount < 0 ? "\u2212" : ""}${plainMoney(Math.abs(row.amount))}</td>
          </tr>`
            )
            .join("")}
        </tbody>
      </table>`;
  }

  function renderBillView() {
    const bill = getBillViewBill();
    const paid = getBillPaidAmount(bill);
    const balance = getBillPendingBalance(bill);
    const fromEarlier = round2(balance + paid - Number(bill.monthly_total || 0));
    const charges = getBillCharges(bill);
    if (Math.abs(fromEarlier) > 0.01) charges.push({ key: "other", label: fromEarlier > 0 ? "Earlier months" : "Earlier credit", value: fromEarlier });
    const totals = [
      ["Bill total", round2(balance + paid)],
      ["Paid", paid],
      [balance < -0.01 ? "Paid too much" : "Pending", Math.abs(balance)],
    ];

    document.getElementById("bill-view-title").textContent = bill.shop_name || "Shop";
    document.getElementById("bill-view-sub").textContent = [(bill.shop_numbers || []).join(", "), formatMonthFull(billView.month)].filter(Boolean).join(", ");
    document.getElementById("bill-view-status").innerHTML = shopStatusHtml(bill);
    document.getElementById("bill-view-body").innerHTML = `
      <dl class="bill-view-totals">${totals.map(([label, amount]) => `<div><dt>${label}</dt><dd>${plainMoney(amount)}</dd></div>`).join("")}</dl>
      <ul class="bill-view-charges">
        ${charges.map((p) => `<li>${chargeIcon(p.key)}<span>${p.label}</span><b>${p.value < 0 ? "\u2212" : ""}${plainMoney(Math.abs(p.value))}</b></li>`).join("")}
      </ul>
      ${billPaymentsHtml(paid)}`;
    document.getElementById("bill-view-edit").classList.toggle("hidden", !canEditBills());
  }

  // --- Excel Upload ---
  function initExcelUpload() {
    const dropZone = document.getElementById("drop-zone");
    const fileInput = document.getElementById("excel-file-input");
    const browseBtn = document.getElementById("btn-browse-file");
    const fileLabel = document.getElementById("selected-file-name");
    const form = document.getElementById("excel-upload-form");

    function setFile(file) {
      state.selectedFile = file || null;
      fileLabel.textContent = file
        ? `${file.name} (${Math.round(file.size / 1024)} KB)`
        : "No file selected";
    }

    browseBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      fileInput.click();
    });
    dropZone.addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", () => setFile(fileInput.files[0]));

    dropZone.addEventListener("dragover", (e) => {
      e.preventDefault();
      dropZone.classList.add("drag-over");
    });
    dropZone.addEventListener("dragleave", () =>
      dropZone.classList.remove("drag-over")
    );
    dropZone.addEventListener("drop", (e) => {
      e.preventDefault();
      dropZone.classList.remove("drag-over");
      if (e.dataTransfer.files.length > 0) {
        setFile(e.dataTransfer.files[0]);
      }
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!state.selectedFile) {
        showToast("Please select an .xlsx or .csv file first.", "error");
        return;
      }
      const isCsv = state.selectedFile.name.toLowerCase().endsWith(".csv");
      const previewFd = new FormData();
      previewFd.append("file", state.selectedFile);

      const btn = document.getElementById("btn-upload-excel");
      btn.disabled = true;
      btn.textContent = "Checking...";
      try {
        const preview = await apiRequest(`${API_BASE}/shops/import/preview`, {
          method: "POST",
          body: previewFd,
        });

        const summary = preview.summary || {};
        const newCount = summary.new_count || 0;
        const unchangedCount = summary.unchanged_count || 0;
        const conflictCount = summary.conflict_count || 0;

        if (conflictCount > 0) {
          closeModal("import-data-modal");
          updateShopsImportStatusPill(
            `${newCount} new \u00B7 ${unchangedCount} unchanged \u00B7 ${conflictCount} needs review`,
            true
          );
          openShopImportConflictModal(preview, state.selectedFile);
          return;
        }

        // Zero conflicts: never open conflict modal
        if (newCount > 0) {
          await apiRequest(`${API_BASE}/shops/import/apply`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              new_shops: preview.new_shops || [],
              resolutions: [],
            }),
          });
        }

        if (!isCsv) {
          const formData = new FormData();
          formData.append("file", state.selectedFile);
          formData.append("mode", "full");
          const res = await apiRequest(`${API_BASE}/upload/excel`, {
            method: "POST",
            body: formData,
          });
          state.lastWarnings = res.warnings || [];
          state.lastAlerts = res.alerts || [];
          if (res.billing_month) {
            state.billingMonth = res.billing_month;
            localStorage.setItem("cft_billing_month", res.billing_month);
          }
          document.getElementById("sum-month").textContent = res.billing_month;
          document.getElementById("sum-shops").textContent = res.shops_upserted;
          document.getElementById("sum-eb").textContent = res.eb_records_upserted;
          document.getElementById("sum-bills").textContent = res.bills_upserted;
          document.getElementById("upload-summary-box").classList.remove("hidden");
        }

        closeModal("import-data-modal");
        if (unchangedCount === 1 && newCount === 0 && (preview.unchanged_shops || []).length === 1) {
          const shopName = preview.unchanged_shops[0].shop_name || "Shop";
          const msg = `${shopName} \u2014 No changes detected (unchanged)`;
          updateShopsImportStatusPill(msg, false);
          showToast(msg, "info");
        } else {
          const msg = `${newCount} new \u00B7 ${unchangedCount} unchanged \u00B7 0 needs review`;
          updateShopsImportStatusPill(msg, false);
          showToast(
            newCount > 0
              ? `Imported ${newCount} new shop(s). ${unchangedCount} unchanged.`
              : `No shop changes detected (${unchangedCount} unchanged).`,
            newCount > 0 ? "success" : "info"
          );
        }

        await loadAllData(true);
        loadAuditLogs("shops", 1);
        loadAuditLogs("overview", 1);
      } catch (err) {
        showToast(err.message, "error");
      } finally {
        btn.disabled = false;
        btn.textContent = "Upload Full Workbook";
      }
    });

    initShopImportConflictModal();

  }

  const shopImportState = {
    preview: null,
    file: null,
    currentIndex: 0,
    decisions: {}, // { [shopKey]: { [field]: "current" | "uploaded" } }
  };

  function getConflictShopKey(conflict) {
    return String(conflict.shop_id || conflict.shop_numbers || conflict.shop_name || "");
  }

  function updateShopsImportStatusPill(text, isReview = false) {
    const pill = document.getElementById("shops-import-status-pill");
    const textEl = document.getElementById("shops-import-status-text");
    if (!pill || !textEl) return;
    textEl.textContent = cleanMojibake(text);
    pill.classList.toggle("is-review", Boolean(isReview));
    pill.classList.remove("hidden");
  }

  function formatImportFieldValue(field, val) {
    if (val === null || val === undefined || val === "") return "—";
    const currencyFields = new Set([
      "advance",
      "advance_amount",
      "rs_licensing_fee",
      "fixed_rs_licensing_fee",
      "gst_licensing_fee",
      "default_gst_licensing_fee",
      "maintenance",
      "default_maintenance",
      "fixed_rent",
    ]);
    if (currencyFields.has(field)) {
      const n = Number(val);
      if (Number.isFinite(n)) return formatCurrency(n);
    }
    if (field === "rev_share_pct" || field === "revenue_share_percent") {
      const n = Number(val);
      if (Number.isFinite(n)) return `${n}%`;
    }
    return cleanMojibake(String(val));
  }

  function openShopImportConflictModal(preview, file) {
    shopImportState.preview = preview;
    shopImportState.file = file || null;
    shopImportState.currentIndex = 0;
    shopImportState.decisions = {};

    (preview.conflicts || []).forEach((c) => {
      const key = getConflictShopKey(c);
      const map = {};
      (c.diffs || []).forEach((d) => {
        map[d.field] = "current";
      });
      shopImportState.decisions[key] = map;
    });

    const summary = preview.summary || {};
    const summaryPill = document.getElementById("sic-summary-pill");
    if (summaryPill) {
      summaryPill.textContent = `${summary.new_count || 0} new \u00B7 ${summary.unchanged_count || 0} unchanged \u00B7 ${summary.conflict_count || 0} needs review`;
    }

    renderShopImportConflictStep();
    openModal("shop-import-conflict-modal");
  }

  function renderShopImportConflictStep() {
    const conflicts = (shopImportState.preview && shopImportState.preview.conflicts) || [];
    const total = conflicts.length;
    if (!total) return;

    const idx = Math.max(0, Math.min(shopImportState.currentIndex, total - 1));
    shopImportState.currentIndex = idx;
    const conflict = conflicts[idx];
    const shopKey = getConflictShopKey(conflict);

    const stepPill = document.getElementById("sic-step-pill");
    const subtitle = document.getElementById("sic-shop-subtitle");
    const container = document.getElementById("sic-diffs-container");
    const prevBtn = document.getElementById("btn-sic-prev");
    const nextBtn = document.getElementById("btn-sic-next");

    if (stepPill) stepPill.textContent = `Shop ${idx + 1} of ${total}`;
    if (subtitle) {
      subtitle.textContent = `${conflict.shop_name || "Shop"} (${conflict.shop_numbers || "-"}) \u00B7 ${(conflict.diffs || []).length} field(s) differ`;
    }
    if (prevBtn) prevBtn.disabled = idx === 0;
    if (nextBtn) nextBtn.disabled = idx >= total - 1;

    if (!container) return;
    const selMap = shopImportState.decisions[shopKey] || {};
    container.innerHTML = (conflict.diffs || [])
      .map((d) => {
        const choice = selMap[d.field] || "current";
        const curText = escapeHtml(formatImportFieldValue(d.field, d.current_value));
        const newText = escapeHtml(formatImportFieldValue(d.field, d.uploaded_value));
        return `
          <div class="sic-diff-row" data-field="${escapeHtml(d.field)}">
            <div class="sic-diff-label">${escapeHtml(d.label || d.field)}</div>
            <div class="sic-option-grid">
              <button type="button" class="sic-option-card ${choice === "current" ? "is-selected" : ""}" data-sic-choice="current" data-sic-field="${escapeHtml(d.field)}" aria-pressed="${choice === "current"}">
                <span class="sic-option-head">
                  <span class="sic-option-tag">Keep Current</span>
                  <span class="sic-option-radio" aria-hidden="true">${choice === "current" ? "\u2713" : ""}</span>
                </span>
                <span class="sic-option-value">${curText}</span>
              </button>
              <button type="button" class="sic-option-card is-new ${choice === "uploaded" ? "is-selected" : ""}" data-sic-choice="uploaded" data-sic-field="${escapeHtml(d.field)}" aria-pressed="${choice === "uploaded"}">
                <span class="sic-option-head">
                  <span class="sic-option-tag">Use Uploaded</span>
                  <span class="sic-option-radio" aria-hidden="true">${choice === "uploaded" ? "\u2713" : ""}</span>
                </span>
                <span class="sic-option-value">${newText}</span>
              </button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function initShopImportConflictModal() {
    const dismissBtn = document.getElementById("btn-dismiss-import-status");
    if (dismissBtn) {
      dismissBtn.addEventListener("click", () => {
        document.getElementById("shops-import-status-pill")?.classList.add("hidden");
      });
    }

    const container = document.getElementById("sic-diffs-container");
    if (container) {
      container.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-sic-choice]");
        if (!btn) return;
        e.preventDefault();
        e.stopPropagation();
        const conflicts = (shopImportState.preview && shopImportState.preview.conflicts) || [];
        const conflict = conflicts[shopImportState.currentIndex];
        if (!conflict) return;
        const shopKey = getConflictShopKey(conflict);
        const field = btn.dataset.sicField;
        const choice = btn.dataset.sicChoice;
        if (!shopImportState.decisions[shopKey]) {
          shopImportState.decisions[shopKey] = {};
        }
        shopImportState.decisions[shopKey][field] = choice;
        renderShopImportConflictStep();
      });
    }

    document.getElementById("btn-sic-keep-all")?.addEventListener("click", () => {
      const conflicts = (shopImportState.preview && shopImportState.preview.conflicts) || [];
      const conflict = conflicts[shopImportState.currentIndex];
      if (!conflict) return;
      const shopKey = getConflictShopKey(conflict);
      if (!shopImportState.decisions[shopKey]) {
        shopImportState.decisions[shopKey] = {};
      }
      (conflict.diffs || []).forEach((d) => {
        shopImportState.decisions[shopKey][d.field] = "current";
      });
      renderShopImportConflictStep();
    });

    document.getElementById("btn-sic-accept-all")?.addEventListener("click", () => {
      const conflicts = (shopImportState.preview && shopImportState.preview.conflicts) || [];
      const conflict = conflicts[shopImportState.currentIndex];
      if (!conflict) return;
      const shopKey = getConflictShopKey(conflict);
      if (!shopImportState.decisions[shopKey]) {
        shopImportState.decisions[shopKey] = {};
      }
      (conflict.diffs || []).forEach((d) => {
        shopImportState.decisions[shopKey][d.field] = "uploaded";
      });
      renderShopImportConflictStep();
    });

    document.getElementById("btn-sic-prev")?.addEventListener("click", () => {
      if (shopImportState.currentIndex > 0) {
        shopImportState.currentIndex -= 1;
        renderShopImportConflictStep();
      }
    });

    document.getElementById("btn-sic-next")?.addEventListener("click", () => {
      const conflicts = (shopImportState.preview && shopImportState.preview.conflicts) || [];
      if (shopImportState.currentIndex < conflicts.length - 1) {
        shopImportState.currentIndex += 1;
        renderShopImportConflictStep();
      }
    });

    document.getElementById("btn-sic-apply")?.addEventListener("click", async () => {
      const preview = shopImportState.preview;
      if (!preview) return;
      const applyBtn = document.getElementById("btn-sic-apply");
      if (applyBtn) {
        applyBtn.disabled = true;
        applyBtn.textContent = "Applying...";
      }
      try {
        const resolutions = (preview.conflicts || []).map((c) => {
          const shopKey = getConflictShopKey(c);
          const selMap = shopImportState.decisions[shopKey] || {};
          const selectedFields = {};
          (c.diffs || []).forEach((d) => {
            if (selMap[d.field] === "uploaded") {
              selectedFields[d.field] = d.raw_uploaded !== undefined ? d.raw_uploaded : d.uploaded_value;
            }
          });
          return {
            shop_id: c.shop_id,
            selected_fields: selectedFields,
          };
        });

        const res = await apiRequest(`${API_BASE}/shops/import/apply`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            new_shops: preview.new_shops || [],
            resolutions,
          }),
        });

        if (shopImportState.file && !shopImportState.file.name.toLowerCase().endsWith(".csv")) {
          const wbFd = new FormData();
          wbFd.append("file", shopImportState.file);
          wbFd.append("mode", "full");
          wbFd.append("skip_profile", "true");
          const wbRes = await apiRequest(`${API_BASE}/upload/excel`, {
            method: "POST",
            body: wbFd,
          });
          if (wbRes && wbRes.billing_month) {
            state.billingMonth = wbRes.billing_month;
            localStorage.setItem("cft_billing_month", wbRes.billing_month);
          }
        }

        closeModal("shop-import-conflict-modal");
        const created = res.created_count || 0;
        const updated = res.updated_count || 0;
        const unchanged = (preview.summary && preview.summary.unchanged_count) || 0;
        updateShopsImportStatusPill(
          `${created} new \u00B7 ${updated} updated \u00B7 ${unchanged} unchanged`,
          false
        );
        showToast(`Import applied: ${created} created, ${updated} updated.`, "success");
        await loadAllData(true);
        loadAuditLogs("shops", 1);
        loadAuditLogs("overview", 1);
      } catch (err) {
        showToast(err.message || "Failed to apply import changes.", "error");
      } finally {
        if (applyBtn) {
          applyBtn.disabled = false;
          applyBtn.textContent = "Apply Selected Changes";
        }
      }
    });
  }

  function initExtraExcelUpload() {
    const dropZone = document.getElementById("extra-drop-zone");
    const fileInput = document.getElementById("extra-excel-file-input");
    const browseBtn = document.getElementById("btn-browse-extra-file");
    const fileLabel = document.getElementById("selected-extra-file-name");
    const form = document.getElementById("extra-upload-form");

    function setFile(file) {
      state.selectedExtraFile = file || null;
      fileLabel.textContent = file
        ? `${file.name} (${Math.round(file.size / 1024)} KB)`
        : "No file selected";
    }

    browseBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      fileInput.click();
    });
    dropZone.addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", () => setFile(fileInput.files[0]));

    dropZone.addEventListener("dragover", (e) => {
      e.preventDefault();
      dropZone.classList.add("drag-over");
    });
    dropZone.addEventListener("dragleave", () =>
      dropZone.classList.remove("drag-over")
    );
    dropZone.addEventListener("drop", (e) => {
      e.preventDefault();
      dropZone.classList.remove("drag-over");
      if (e.dataTransfer.files.length > 0) {
        setFile(e.dataTransfer.files[0]);
      }
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!state.selectedExtraFile) {
        showToast("Please select an extra .xlsx file first.", "error");
        return;
      }
      const ok = await confirmAction(
        "Are you sure you want to merge this extra shop/sales Excel file?",
        "Confirm Extra Excel Merge",
        "Confirm"
      );
      if (!ok) return;

      const formData = new FormData();
      formData.append("file", state.selectedExtraFile);

      const btn = document.getElementById("btn-upload-extra-excel");
      btn.disabled = true;
      btn.textContent = "Merging...";
      try {
        const res = await apiRequest(`${API_BASE}/upload/excel-extra`, {
          method: "POST",
          body: formData,
        });

        const detectedEl = document.getElementById("extra-sum-month");
        if (detectedEl) {
          const monthsText =
            res.detected_months && res.detected_months.length > 0
              ? res.detected_months.join(", ")
              : res.billing_month || "-";
          detectedEl.textContent = monthsText;
        }
        document.getElementById("extra-sum-shops").textContent =
          res.shops_updated ?? 0;
        document.getElementById("extra-sum-bills").textContent =
          res.sales_bills_updated ?? 0;

        const detailsEl = document.getElementById("extra-updated-list");
        const mappings = res.detected_mappings || [];
        const details = res.updated_details || [];
        const listItems = [];
        if (mappings.length > 0) {
          listItems.push(
            `<li><strong>Detected Columns:</strong> ${escapeHtml(
              mappings.join(", ")
            )}</li>`
          );
        }
        details.forEach((d) => {
          listItems.push(`<li>${escapeHtml(d)}</li>`);
        });
        detailsEl.innerHTML =
          listItems.length > 0
            ? listItems.join("")
            : `<li>No new missing fields or sales changes detected.</li>`;

        const unmatchedBox = document.getElementById("extra-unmatched-box");
        const unmatchedList = document.getElementById("extra-unmatched-list");
        const unmatched = res.unmatched_shops || [];
        if (unmatched.length > 0) {
          unmatchedList.innerHTML = unmatched
            .map((u) => `<li>${escapeHtml(u)}</li>`)
            .join("");
          unmatchedBox.classList.remove("hidden");
        } else {
          unmatchedBox.classList.add("hidden");
        }

        document
          .getElementById("extra-upload-summary-box")
          .classList.remove("hidden");
        closeModal("import-data-modal");
        showToast("Extra shop / sales data merged successfully.");
        await loadAllData(true);
        loadAuditLogs("overview", 1);
      } catch (err) {
        showToast(err.message, "error");
      } finally {
        btn.disabled = false;
        btn.textContent = "Upload & Merge Extra Data";
      }
    });

  }


  // --- Shops Master (Inline + Modal Editing) ---
  function populateShopDropdowns() {
    const ebSelect = document.getElementById("eb-shop-select");
    const billSelect = document.getElementById("bill-shop-filter");
    const prevEb = state.selectedEbShopId || ebSelect.value;
    const prevBill = billSelect ? billSelect.value : "";

    const optionsHtml = state.shops
      .map(
        (s) =>
          `<option value="${escapeHtml(s.id)}">${escapeHtml(
            s.shop_name
          )} (${escapeHtml((s.shop_numbers || []).join(", ") || "-")})</option>`
      )
      .join("");

    ebSelect.innerHTML =
      state.shops.length > 0
        ? optionsHtml
        : `<option value="">No shops available</option>`;
    if (billSelect) {
      billSelect.innerHTML = `<option value="">All Shops</option>${optionsHtml}`;
    }

    if (prevEb && state.shops.some((s) => s.id === prevEb)) {
      ebSelect.value = prevEb;
      state.selectedEbShopId = prevEb;
    } else if (state.shops.length > 0) {
      ebSelect.value = state.shops[0].id;
      state.selectedEbShopId = state.shops[0].id;
    } else {
      state.selectedEbShopId = "";
    }

    if (billSelect && prevBill && state.shops.some((s) => s.id === prevBill)) {
      billSelect.value = prevBill;
    }
  }

  // --- Shops Master (Card Grid + Multi-Select + View/Edit Modal) ---
  function syncShopSelectionUI() {
    const visibleIds = new Set(state.shops.map((s) => s.id));
    // Prune stale IDs no longer in the visible shop list
    Array.from(state.selectedShopIds).forEach((id) => {
      if (!visibleIds.has(id)) {
        state.selectedShopIds.delete(id);
      }
    });

    const matchingShops = getMatchingShops();
    const matchingSelected = matchingShops.filter((s) => state.selectedShopIds.has(s.id)).length;
    const selectedCount = state.selectedShopIds.size;

    const selectToggleBtn = document.getElementById("btn-toggle-shop-select");
    const selectionControls = document.getElementById("shop-selection-controls");
    const canWriteShops = getEffectivePermissions().shops === "write";
    if (!canWriteShops) {
      state.isShopSelectionMode = false;
      state.selectedShopIds.clear();
    }
    if (selectToggleBtn) {
      selectToggleBtn.classList.toggle("hidden", !canWriteShops);
      selectToggleBtn.setAttribute("aria-pressed", String(state.isShopSelectionMode));
    }
    if (selectionControls) {
      selectionControls.classList.toggle(
        "hidden",
        !canWriteShops || !state.isShopSelectionMode
      );
    }

    const selectAllEl = document.getElementById("select-all-shops");
    const deleteBtn = document.getElementById("btn-delete-selected-shops");

    if (selectAllEl) {
      selectAllEl.disabled = matchingShops.length === 0;
      selectAllEl.checked = matchingShops.length > 0 && matchingSelected === matchingShops.length;
      selectAllEl.indeterminate = matchingSelected > 0 && matchingSelected < matchingShops.length;
    }
    if (deleteBtn) {
      deleteBtn.disabled = selectedCount === 0;
    }
    document.getElementById("selected-shops-count").textContent =
      selectedCount === 0 ? "Click the shops" : `${selectedCount} ${selectedCount === 1 ? "shop" : "shops"} selected`;
  }

  let newDataExpiryTimer = null;

  function isShopRecentlyUpdated(shop) {
    if (!shop || !shop.last_updated_at) return false;
    const fields = shop.last_updated_fields || [];
    if (fields.length === 0) return false;
    const ageMs = Date.now() - new Date(shop.last_updated_at).getTime();
    return ageMs >= 0 && ageMs <= 60000;
  }

  function isShopVacated(shop) {
    return (shop.agreement_status || "Active") === "Vacated";
  }

  // The shops that match both the filter and the search, on all pages.
  function getMatchingShops() {
    const statuses = state.shopStatusFilters || [];
    const query = (state.shopSearchQuery || "").trim().toLowerCase();
    return state.shops.filter((shop) => {
      if (statuses.length && !statuses.includes(isShopVacated(shop) ? "vacated" : "active")) return false;
      return `${shop.shop_name || ""} ${(shop.shop_numbers || []).join(" ")} ${shop.shop_numbers_raw || ""}`
        .toLowerCase()
        .includes(query);
    });
  }

  function renderShopsCards() {
    const countPill = document.getElementById("sidebar-shops-count");
    if (countPill) {
      countPill.textContent = String(state.shops.length);
    }
    const vacatedCount = state.shops.filter(isShopVacated).length;
    document.getElementById("shops-active-count").textContent = state.shops.length - vacatedCount;
    document.getElementById("shops-vacated-count").textContent = vacatedCount;
    document.getElementById("shops-active-text").textContent = `of ${state.shops.length} shops`;

    clearTimeout(newDataExpiryTimer);
    newDataExpiryTimer = null;

    const matching = getMatchingShops();
    const pageCount = Math.max(1, Math.ceil(matching.length / SHOPS_PER_PAGE));
    state.shopPage = Math.max(1, Math.min(state.shopPage || 1, pageCount));
    const pageStart = (state.shopPage - 1) * SHOPS_PER_PAGE;
    renderRoundPager("shops-pager", state.shopPage, SHOPS_PER_PAGE, matching.length);
    syncShopSelectionUI();

    const grid = document.getElementById("shops-card-grid");
    if (matching.length === 0) {
      grid.classList.remove("is-list");
      grid.innerHTML = `<div class="shop-overview-empty">${
        state.shops.length === 0
          ? "No shops yet. Add a shop or import an Excel file."
          : "No shop matches the filter or the search."
      }</div>`;
      return;
    }

    const selecting = state.isShopSelectionMode;
    let minRemainingMs = Infinity;
    const isList = getShopView("shops") === "list";
    const head = listHeadHtml("is-shops", [["Shop"], ["Owner"], ["Mobile number"], ["Rent", "is-money"], ["Status"], [""]]);
    const tiles = matching
      .slice(pageStart, pageStart + SHOPS_PER_PAGE)
      .map((shop) => {
        const name = escapeHtml(shop.shop_name);
        const isVacated = isShopVacated(shop);
        const isSelected = selecting && state.selectedShopIds.has(shop.id);
        const isNew = isShopRecentlyUpdated(shop);
        if (isNew) {
          const remaining = 60000 - (Date.now() - new Date(shop.last_updated_at).getTime());
          if (remaining > 0) minRemainingMs = Math.min(minRemainingMs, remaining);
        }
        const shopNums = (shop.shop_numbers || []).join(", ") || shop.shop_numbers_raw || "-";
        const marks = `${isVacated ? " is-vacated" : ""}${isSelected ? " is-selected" : ""}`;
        const attrs = `data-shop-id="${escapeHtml(shop.id)}" data-card="${escapeHtml(shop.id)}" tabindex="0" role="button" aria-label="${selecting ? `Select ${name}` : name}, ${isVacated ? "vacated" : "active"}"${selecting ? ` aria-pressed="${isSelected}"` : ""}`;
        const status = `<span class="dash-status">${STATUS_SIGNS[isVacated ? "pending" : "paid"]}${isVacated ? "Vacated" : "Active"}</span>${isNew ? '<span class="shop-tile-new">New</span>' : ""}`;
        const check = selecting ? `<span class="bill-tick" aria-hidden="true">${ICON_CHECK_SVG}</span>` : "";
        if (isList) {
          const rent = Number(shop.fixed_rs_licensing_fee || 0);
          return `
        <article class="shop-line is-shops${marks}" ${attrs}>
          <span class="is-name"><span><strong class="bill-name" title="${name}">${name}</strong><small>${escapeHtml(shopNums)}</small></span></span>
          <span class="is-side is-text">${escapeHtml(shop.owner_name || "Not given")}</span>
          <span class="is-side is-text">${escapeHtml(shop.contact_number || "Not given")}</span>
          <span class="is-side is-money dash-money"${rent ? ` data-count="shop-${escapeHtml(shop.id)}-rent"` : ""}>${rent ? plainMoney(rent) : "-"}</span>
          <span class="is-main">${status}</span>
          <span class="is-act">${check}</span>
        </article>`;
        }
        return `
        <article class="bill-card is-shop${marks}" ${attrs}>
          <div class="is-name"><strong class="bill-name" title="${name}">${name}</strong><small>${escapeHtml(shopNums)}</small></div>
          ${selecting ? check : status}
        </article>`;
      })
      .join("");
    showShops(grid, "shops", isList ? head + tiles : tiles);

    if (minRemainingMs < Infinity) {
      newDataExpiryTimer = setTimeout(renderShopsCards, minRemainingMs + 250);
    }
  }

  function initShopsList() {
    const grid = document.getElementById("shops-card-grid");
    const openOrSelect = (tile) => {
      const shopId = tile.dataset.shopId;
      if (!state.isShopSelectionMode) {
        const shop = state.shops.find((s) => s.id === shopId);
        if (shop) openShopViewModal(shop);
        return;
      }
      const isSelected = !state.selectedShopIds.has(shopId);
      if (isSelected) state.selectedShopIds.add(shopId);
      else state.selectedShopIds.delete(shopId);
      tile.classList.toggle("is-selected", isSelected);
      tile.setAttribute("aria-pressed", String(isSelected));
      syncShopSelectionUI();
    };
    grid.addEventListener("click", (e) => {
      const tile = e.target.closest("[data-card]");
      if (tile) openOrSelect(tile);
    });
    grid.addEventListener("keydown", (e) => {
      const tile = e.target.closest("[data-card]");
      if (!tile || (e.key !== "Enter" && e.key !== " ")) return;
      e.preventDefault();
      openOrSelect(tile);
    });

    const shopSearchEl = document.getElementById("shop-search-input");
    shopSearchEl.addEventListener("input", () => {
      state.shopSearchQuery = shopSearchEl.value;
      state.shopPage = 1;
      renderShopsCards();
    });
    initShopFilter("shops-status-filter", (statuses) => {
      state.shopStatusFilters = statuses;
      state.shopPage = 1;
      renderShopsCards();
    });
    initShopPager("shops-pager", "tab-shops", (page) => {
      state.shopPage = page;
      renderShopsCards();
    });
  }

  const ICON_PENCIL_SVG = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>`;
  const ICON_CHECK_SVG = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;

  function syncShopDockState(isEditMode, isNewShop = false) {
    const canWrite = getEffectivePermissions().shops === "write";
    const editBtn = document.getElementById("btn-modal-edit-shop");
    const delBtn = document.getElementById("btn-modal-delete-shop");
    const copyBtn = document.getElementById("btn-modal-copy-shop");
    if (editBtn) {
      editBtn.classList.toggle("hidden", !canWrite);
      editBtn.classList.toggle("sdb-dock-btn--save-active", isEditMode);
      editBtn.innerHTML = isEditMode ? ICON_CHECK_SVG : ICON_PENCIL_SVG;
      editBtn.dataset.tooltip = isEditMode ? "Save Changes" : "Edit Shop";
      editBtn.setAttribute("aria-label", isEditMode ? "Save Changes" : "Edit Shop");
    }
    if (delBtn) {
      delBtn.classList.toggle("hidden", !canWrite || isNewShop);
    }
    if (copyBtn) {
      copyBtn.classList.toggle("hidden", isNewShop);
    }
  }

  // --- Shop window: one form for adding, looking at and editing a shop ---
  const SHOP_WINDOW_FIELDS = {
    "shop-name": "shop_name",
    "shop-agreement-date": "agreement_date",
    "shop-size": "shop_size",
    "shop-owner-name": "owner_name",
    "shop-owner-id-proof": "owner_id_proof",
    "shop-contact": "contact_number",
    "shop-email": "email_id",
    "shop-address": "address",
    "shop-gst-number": "gst_number",
    "shop-advance": "advance_amount",
    "shop-fixed-rs": "fixed_rs_licensing_fee",
    "shop-rev-share": "revenue_share_percent",
    "shop-default-gst": "default_gst_licensing_fee",
    "shop-default-maint": "default_maintenance",
  };
  const SHOP_REQUIRED_FIELDS = [
    ["shop-numbers-raw", "shop number"],
    ["shop-name", "shop name"],
    ["shop-agreement-date", "joining date"],
    ["shop-menu-highlights", "menu"],
    ["shop-owner-id-proof", "Aadhaar number"],
    ["shop-address", "address"],
  ];
  const SHOP_AGREEMENT_MONTHS = 11;

  let shopMenu = null;

  function isShopWindowEditing() {
    return document.getElementById("shop-win").dataset.mode !== "view";
  }

  function splitFoods(text) {
    return String(text || "")
      .split(/[,;\n]+/)
      .map((food) => food.trim())
      .filter(Boolean);
  }

  // Same rule as the server: 11 months later, or the last day of that month if it is shorter.
  function getVacateDate(joiningDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(joiningDate || "")) return "";
    const [year, month, day] = joiningDate.split("-").map(Number);
    const lastDay = new Date(Date.UTC(year, month + SHOP_AGREEMENT_MONTHS, 0)).getUTCDate();
    return new Date(Date.UTC(year, month - 1 + SHOP_AGREEMENT_MONTHS, Math.min(day, lastDay)))
      .toISOString()
      .slice(0, 10);
  }

  function fillShopWindow(shop, mode) {
    const isView = mode === "view";
    document.getElementById("shop-win").dataset.mode = mode;
    document.getElementById("shop-modal-title").textContent = {
      add: "Add shop",
      edit: "Edit shop",
      view: "Shop details",
    }[mode];
    document.getElementById("btn-save-shop").textContent = mode === "add" ? "Add shop" : "Save shop";
    document.getElementById("shop-form-id").value = shop?.id ?? "";

    Object.entries(SHOP_WINDOW_FIELDS).forEach(([id, key]) => {
      const el = document.getElementById(id);
      const isNumber = el.dataset.type === "number";
      let value = shop?.[key] ?? (isNumber && key !== "default_maintenance" ? 0 : "");
      if (isView && value !== "") {
        if (isNumber) value = key === "revenue_share_percent" ? `${Number(value)}%` : `₹${Number(value).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
        else if (el.dataset.type === "date") value = graphDateLabel(value);
        else if (key === "owner_id_proof") value = hideIdProof(value);
      }
      el.type = isView ? "text" : el.dataset.type;
      el.readOnly = isView;
      el.placeholder = isView ? "Not given" : "";
      el.value = value;
      el.title = isView ? value : "";
    });

    const status = document.getElementById("shop-status-text");
    status.value = shop?.agreement_status || "";
    status.closest(".shop-win-field").classList.toggle("hidden", !shop);

    const recent = new Set(
      isView && isShopRecentlyUpdated(shop) ? shop.last_updated_fields || [] : []
    );
    document.querySelectorAll("#shop-form [data-shop-field]").forEach((field) => {
      field.classList.toggle("is-new", recent.has(field.dataset.shopField));
      field.classList.remove("is-missing");
    });
    document.getElementById("shop-form-message").textContent = "";

    // Extra columns that came with an Excel upload.
    const others = isView ? Object.entries(shop.custom_fields || {}) : [];
    const otherBox = document.getElementById("shop-other-details");
    otherBox.classList.toggle("hidden", others.length === 0);
    otherBox.innerHTML = `<h4>Other details</h4>${others
      .map(
        ([label, value]) =>
          `<label class="shop-win-field${recent.has(label) ? " is-new" : ""}">${escapeHtml(label)}<input type="text" readonly value="${escapeHtml(String(value))}" /></label>`
      )
      .join("")}`;

    document.getElementById("shop-address-text").textContent = shop?.address || "Not given";
    shopMenu.reset(shop?.menu_highlights ?? "");
    renderShopNameWarning();
    renderAadhaarWarning(document.getElementById("shop-owner-id-proof"), shop?.owner_id_proof);
    document.getElementById("shop-form").scrollTop = 0;
  }

  function openShopViewModal(shop) {
    state.activeShopModalId = shop.id;
    syncShopDockState(false, false);
    fillShopWindow(shop, "view");
    document.getElementById("shop-numbers-select").classList.add("hidden");
    const numInput = document.getElementById("shop-numbers-raw");
    numInput.classList.remove("hidden");
    numInput.readOnly = true;
    numInput.value = (shop.shop_numbers || []).join(", ") || shop.shop_numbers_raw || "-";
    renderShopPreview();
    openModal("shop-modal");
  }

  // --- Food list for the Menu box ---
  // Wrong spellings and other names: see food-search.js, which the enquiry form of the customers uses too.
  const { COMMON_WORDS: COMMON_FOOD_WORDS, toKey: foodKey, getNames: foodNames } = window.FoodSearch;
  const findFood = (name) => window.FoodSearch.find(state.foods || [], name);
  const searchFoods = (text, isExact) => window.FoodSearch.search(state.foods, text, isExact);

  // From 0 to 1: how many pairs of letters two names share.
  function nameLikeness(a, b) {
    const pairs = (text) => Array.from({ length: Math.max(0, text.length - 1) }, (_, i) => text.slice(i, i + 2));
    const left = pairs(a);
    const right = pairs(b);
    const total = left.length + right.length;
    const shared = left.filter((pair) => {
      const at = right.indexOf(pair);
      if (at >= 0) right.splice(at, 1);
      return at >= 0;
    }).length;
    return total ? (2 * shared) / total : 0;
  }

  function getCloseFoods(name) {
    const key = foodKey(name);
    if (key.length < 3) return [];
    const words = key.split(" ").filter((word) => word.length > 2 && !COMMON_FOOD_WORDS.has(word));
    const score = (food) =>
      Math.max(
        ...foodNames(food).map((n) => {
          const other = foodKey(n);
          const likeness = nameLikeness(key, other);
          return words.some((word) => other.split(" ").includes(word)) ? 0.6 + 0.4 * likeness : likeness;
        })
      );
    return (state.foods || [])
      .map((food) => [score(food), food])
      .filter(([s]) => s >= 0.6)
      .sort((a, b) => b[0] - a[0])
      .slice(0, 3)
      .map(([, food]) => food);
  }

  async function loadFoods() {
    try {
      const [foods, categories] = await Promise.all([
        apiRequest(`${API_BASE}/foods`, { showLoader: false }),
        // Without them the types come from the foods.
        apiRequest(`${API_BASE}/foods/categories`, { showLoader: false }).catch(() => []),
      ]);
      state.foods = foods;
      state.foodCategories = categories;
    } catch (err) {
      // Without the list the Menu boxes still take typed foods.
      state.foods = null;
    }
    foodPickers.forEach((picker) => picker.refreshList());
  }

  // The types of menu, also the ones that have no food yet. "Other" comes last.
  function getFoodCategories() {
    const names = [...(state.foodCategories || []), ...(state.foods || []).map((food) => food.category)];
    const types = [...new Set(names)];
    return [...types.filter((type) => type !== "Other"), ...types.filter((type) => type === "Other")];
  }

  const foodPickers = [];

  // A Menu box: chips, the list of foods, and "Others" for a food that is not in the list.
  // The page holds #<prefix>-field with the hidden #<prefix>-highlights and #<prefix>-chips.
  function createFoodPicker(
    prefix,
    { canEdit, onChange, setMessage, getCategory = () => "", describeFood = null, onOpen = () => {}, staysOpen = () => false }
  ) {
    const el = (part) => document.getElementById(`${prefix}-${part}`);
    const field = el("field");
    const stored = el("highlights");
    const chips = el("chips");
    chips.innerHTML = `<input type="text" id="${prefix}-input" class="shop-win-food-input" role="combobox" aria-expanded="false" aria-controls="${prefix}-list" aria-autocomplete="list" autocomplete="off" />`;
    chips.insertAdjacentHTML(
      "afterend",
      `<div id="${prefix}-list" class="food-panel food-list hidden" role="listbox" aria-label="Foods"></div>
      <div id="${prefix}-new" class="food-panel food-new hidden" role="group" aria-label="New food">
        <div>
          <label class="food-new-name">Food name<input type="text" id="${prefix}-new-name" maxlength="60" autocomplete="off" /></label>
          <div class="food-new-same"></div>
        </div>
        <div class="food-new-where">
          <p>Where does it belong?</p>
          <div class="food-new-categories"></div>
        </div>
        <div class="food-new-actions">
          <button type="button" class="food-new-back">Back</button>
          <button type="button" class="food-new-save" disabled>Save food</button>
        </div>
      </div>`
    );
    const input = el("input");
    const list = el("list");
    const panel = el("new");
    const nameInput = el("new-name");
    const sameBox = panel.querySelector(".food-new-same");
    const whereBox = panel.querySelector(".food-new-where");
    const categoryBox = panel.querySelector(".food-new-categories");
    const saveBtn = panel.querySelector(".food-new-save");
    const isListOpen = () => !list.classList.contains("hidden");
    const isAdding = () => !panel.classList.contains("hidden");
    const getOptions = () => [...list.querySelectorAll("[role=option]")];

    const getFoods = () => splitFoods(stored.value);

    function render() {
      const foods = getFoods();
      chips.querySelectorAll(":scope > span").forEach((chip) => chip.remove());
      input.insertAdjacentHTML(
        "beforebegin",
        foods
          .map(
            (food, i) =>
              `<span>${escapeHtml(food)}<button type="button" data-food-index="${i}" aria-label="Remove ${escapeHtml(food)}">&times;</button></span>`
          )
          .join("")
      );
      const isView = !canEdit();
      input.readOnly = isView;
      input.classList.toggle("hidden", isView && foods.length > 0);
      input.placeholder = isView ? "Not given" : foods.length ? "Add a food" : "Choose or type a food";
    }

    function setFoods(foods) {
      stored.value = foods
        .filter((food, i) => foods.findIndex((other) => other.toLowerCase() === food.toLowerCase()) === i)
        .join(", ");
      render();
      onChange();
    }

    function reset(text = "") {
      stored.value = text;
      input.value = "";
      close();
      render();
    }

    function close() {
      list.classList.add("hidden");
      panel.classList.add("hidden");
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
    }

    function openList() {
      if (!canEdit() || !state.foods || isAdding()) return;
      onOpen();
      const groups = new Map();
      const category = input.value.trim() ? "" : getCategory();
      searchFoods(input.value).forEach((food) => {
        if (category && food.category !== category) return;
        if (!groups.has(food.category)) groups.set(food.category, []);
        groups.get(food.category).push(food);
      });
      const picked = new Set(getFoods().map(foodKey));
      let count = 0;
      const option = (food) => `
        <button type="button" id="${prefix}-option-${count++}" role="option" tabindex="-1" aria-selected="false" data-food="${escapeHtml(food.name)}"${picked.has(foodKey(food.name)) ? ' class="is-picked"' : ""}>
          ${escapeHtml(food.name)}
          ${describeFood ? describeFood(food) : food.other_names.length ? `<small>Also ${escapeHtml(food.other_names.join(", ").toLowerCase())}</small>` : ""}
        </button>`;
      const found = [...groups]
        .map(([name, foods]) => `${category ? "" : `<p>${escapeHtml(name)}</p>`}${foods.map(option).join("")}`)
        .join("");
      list.innerHTML = `
        <div class="food-options">${found || `<p>${category ? "No food here yet. Add one with Others." : "This food is not in the list yet."}</p>`}</div>
        <button type="button" id="${prefix}-option-${count}" role="option" tabindex="-1" aria-selected="false" class="food-others" data-food-others>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Others
        </button>`;
      list.classList.remove("hidden");
      input.setAttribute("aria-expanded", "true");
      // Enter takes the first food, but not one that is only related to the typed words.
      markOption(input.value.trim() && (!found || searchFoods(input.value, true).length) ? 0 : -1);
    }

    function markOption(index) {
      const options = getOptions();
      options.forEach((option, i) => option.setAttribute("aria-selected", String(i === index)));
      if (options[index]) {
        input.setAttribute("aria-activedescendant", options[index].id);
        options[index].scrollIntoView({ block: "nearest" });
      } else {
        input.removeAttribute("aria-activedescendant");
      }
    }

    function pick(name) {
      input.value = "";
      close();
      setFoods([...getFoods(), name]);
    }

    function openNewFood() {
      // A typed food may belong anywhere, also when a type is chosen above the list.
      const chosen = (!input.value.trim() && getCategory()) || "Other";
      nameInput.value = input.value.trim();
      input.value = "";
      close();
      const categories = getFoodCategories().filter((c) => c !== "Other");
      categoryBox.innerHTML = [...categories, "Other"]
        .map(
          (category) =>
            `<button type="button" data-food-category="${escapeHtml(category)}" aria-pressed="${category === chosen}">${escapeHtml(category)}</button>`
        )
        .join("");
      panel.classList.remove("hidden");
      renderCloseFoods();
      nameInput.focus();
    }

    function renderCloseFoods() {
      const closeFoods = getCloseFoods(nameInput.value.trim());
      const wanted = closeFoods.map((food) => food.name).join("|");
      if (sameBox.dataset.foods !== wanted) {
        sameBox.dataset.foods = wanted;
        const choice = (value, title, note = "") => `
          <button type="button" data-food-same="${escapeHtml(value)}" aria-pressed="false"><i></i><span>${escapeHtml(title)}${note ? `<small>${escapeHtml(note)}</small>` : ""}</span></button>`;
        sameBox.innerHTML = closeFoods.length
          ? `<p>Is it the same as one of these?</p>${closeFoods
              .map((food) =>
                choice(
                  food.name,
                  `Yes, same as ${food.name.toLowerCase()}`,
                  food.other_names.length ? `Also ${food.other_names.join(", ").toLowerCase()}` : ""
                )
              )
              .join("")}${choice("", "No, it is a new food")}`
          : "";
      }
      syncNewFood();
    }

    function syncNewFood() {
      const chosen = sameBox.querySelector('[aria-pressed="true"]');
      const isNew = !sameBox.dataset.foods || chosen?.dataset.foodSame === "";
      whereBox.classList.toggle("hidden", !isNew);
      saveBtn.disabled = !nameInput.value.trim() || (!isNew && !chosen);
    }

    async function saveNewFood() {
      if (saveBtn.disabled) return;
      const same = sameBox.querySelector('[aria-pressed="true"]')?.dataset.foodSame;
      saveBtn.disabled = true;
      saveBtn.textContent = "Saving";
      try {
        const saved = await apiRequest(`${API_BASE}/foods`, {
          method: "POST",
          showLoader: false,
          body: JSON.stringify({
            name: nameInput.value,
            ...(same
              ? { same_as: same }
              : { category: categoryBox.querySelector('[aria-pressed="true"]').dataset.foodCategory }),
          }),
        });
        const at = state.foods.findIndex((food) => food.name === saved.name);
        if (at >= 0) state.foods[at] = saved;
        else state.foods.push(saved);
        // The window may have been closed while the food was being saved.
        if (isAdding()) {
          setMessage("");
          pick(saved.name);
          input.focus();
          close();
        }
      } catch (err) {
        showToast(err.message, "error");
      } finally {
        saveBtn.textContent = "Save food";
        syncNewFood();
      }
    }

    function addTyped() {
      const typed = splitFoods(input.value);
      input.value = "";
      if (typed.length) setFoods([...getFoods(), ...typed]);
    }

    // Takes what is still typed when the window is saved. False: a food must be finished first.
    function finishTyped() {
      const typed = input.value.trim();
      if (!isAdding() && (!typed || !state.foods)) {
        addTyped();
        return true;
      }
      const known = !isAdding() && findFood(typed);
      if (known) {
        pick(known.name);
        return true;
      }
      if (!isAdding()) openNewFood();
      setMessage("Please save the new food first, or press Back.");
      return false;
    }

    chips.addEventListener("click", (e) => {
      const remove = e.target.closest("[data-food-index]");
      if (remove) {
        const foods = getFoods();
        foods.splice(Number(remove.dataset.foodIndex), 1);
        setFoods(foods);
      }
      if (canEdit()) {
        input.focus();
        openList(); // The box may already have the cursor.
      }
    });
    input.addEventListener("focus", openList);
    input.addEventListener("input", openList);
    input.addEventListener("keydown", (e) => {
      if (!canEdit()) return;
      if (e.key === "Backspace" && !input.value) {
        setFoods(getFoods().slice(0, -1));
        openList();
      } else if (e.key === "Escape" && isListOpen() && !staysOpen()) {
        e.stopPropagation();
        close();
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (!isListOpen()) openList();
        const options = getOptions();
        const at = options.findIndex((option) => option.getAttribute("aria-selected") === "true");
        const step = e.key === "ArrowDown" ? 1 : -1;
        const next = at < 0 && step < 0 ? options.length - 1 : (at + step + options.length) % options.length;
        if (options.length) markOption(next);
      } else if (e.key === "Enter" || e.key === ",") {
        e.preventDefault();
        if (!state.foods) addTyped();
        else if (isListOpen()) list.querySelector('[aria-selected="true"]')?.click();
      }
    });
    // Keeps the cursor in the Menu box while the list is used with the mouse.
    list.addEventListener("mousedown", (e) => {
      if (e.target.closest("button")) e.preventDefault();
    });
    list.addEventListener("click", (e) => {
      const option = e.target.closest("[role=option]");
      if (!option) return;
      if (option.hasAttribute("data-food-others")) {
        openNewFood();
        return;
      }
      pick(option.dataset.food);
      input.focus();
      close(); // The cursor may have come back from another button, which opens the list.
    });
    field.addEventListener("focusout", (e) => {
      if (isListOpen() && !staysOpen() && !field.contains(e.relatedTarget)) close();
    });

    nameInput.addEventListener("input", renderCloseFoods);
    panel.addEventListener("click", (e) => {
      const choice = e.target.closest("[aria-pressed]");
      if (choice) {
        choice.parentElement.querySelectorAll("[aria-pressed]").forEach((other) => {
          other.setAttribute("aria-pressed", String(other === choice));
        });
        syncNewFood();
      } else if (e.target.closest(".food-new-save")) {
        saveNewFood();
      } else if (e.target.closest(".food-new-back")) {
        input.value = nameInput.value.trim();
        setMessage("");
        close();
        input.focus();
      }
    });
    panel.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        panel.querySelector(".food-new-back").click();
      } else if (e.key === "Enter" && e.target === nameInput) {
        e.preventDefault();
        saveNewFood();
      }
    });

    const picker = {
      focus: () => {
        input.focus();
        if (staysOpen()) openList();
      },
      open: openList,
      clearTyped: () => {
        input.value = "";
      },
      getFoods,
      setFoods,
      reset,
      finishTyped,
      refreshList: () => {
        if (isListOpen() || (document.activeElement === input && !getFoods().length)) openList();
      },
    };
    foodPickers.push(picker);
    return picker;
  }

  function renderShopPreview() {
    const value = (id) => document.getElementById(id).value.trim();
    const shop = state.shops.find((s) => s.id === value("shop-form-id"));
    const isView = !isShopWindowEditing();
    const joining = isView ? shop?.agreement_date : value("shop-agreement-date");
    const vacate = isView ? shop?.agreement_expiry_date : getVacateDate(joining);
    const foods = splitFoods(value("shop-menu-highlights"));

    document.getElementById("shop-preview-name").textContent = value("shop-name") || "Shop name";
    document.getElementById("shop-preview-number").textContent = value("shop-numbers-raw");
    document.getElementById("shop-preview-foods").innerHTML = foods.length
      ? foods.map((food) => `<span>${escapeHtml(food)}</span>`).join("")
      : '<span class="is-empty">No menu yet</span>';
    document.getElementById("shop-preview-proof").textContent = hideIdProof(value("shop-owner-id-proof")) || "-";
    document.getElementById("shop-preview-owner").textContent = value("shop-owner-name") || "-";

    document.getElementById("shop-vacate-date").value = vacate ? graphDateLabel(vacate) : "";
    document.getElementById("shop-vacate-date").placeholder = isView ? "Not given" : "Fills by itself";
    document.getElementById("shop-preview-term").classList.toggle("is-empty", !vacate);
    document.getElementById("shop-preview-join").textContent = vacate ? graphDateLabel(joining) : "-";
    document.getElementById("shop-preview-vacate").textContent = vacate ? graphDateLabel(vacate) : "-";
    const daysLeft = shop && vacate ? getDaysUntil(vacate) : null;
    const length = (new Date(vacate) - new Date(joining)) / 86400000;
    document.getElementById("shop-preview-term").style.setProperty("--done", daysLeft === null ? "0%" : `${Math.min(100, Math.max(0, 100 - (100 * daysLeft) / length))}%`);
    document.getElementById("shop-preview-left").textContent =
      daysLeft === null
        ? `${SHOP_AGREEMENT_MONTHS} months`
        : daysLeft < 0
        ? "Vacated"
        : `${daysLeft} ${daysLeft === 1 ? "day" : "days"} left`;
  }

  // Marks the empty required fields and returns their names.
  function showMissingShopFields() {
    const missing = SHOP_REQUIRED_FIELDS.filter(([id]) => {
      const el = document.getElementById(id);
      const isMissing = !el.value.trim();
      el.closest(".shop-win-field").classList.toggle("is-missing", isMissing);
      return isMissing;
    });
    document.getElementById("shop-form-message").textContent = missing.length
      ? `Please fill in: ${missing.map(([, label]) => label).join(", ")}.`
      : "";
    if (missing.length) {
      const first = missing[0][0];
      document.getElementById(first === "shop-menu-highlights" ? "shop-menu-input" : first).focus();
    }
    return missing;
  }

  // The active shop that already has the typed name. A vacated shop's name can be used again.
  function getShopWithSameName() {
    const key = (name) => String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const name = key(document.getElementById("shop-name").value);
    const vacate = getVacateDate(document.getElementById("shop-agreement-date").value);
    if (!name || !isShopWindowEditing() || (vacate && getDaysUntil(vacate) < 0)) return null;
    const ownId = document.getElementById("shop-form-id").value;
    return state.shops.find((s) => s.id !== ownId && !isShopVacated(s) && key(s.shop_name) === name) || null;
  }

  // --- Aadhaar number of the owner ---
  const getAadhaarDigits = (value) => String(value || "").replace(/[\s-]/g, "");

  // Same rule as the server. Another ID proof that was saved before may stay as it is.
  function getAadhaarError(value, saved) {
    const text = String(value || "").trim();
    if (!text || text === String(saved || "").trim()) return "";
    const digits = getAadhaarDigits(text);
    return /^[0-9]{12}$/.test(digits) ? "" : "The Aadhaar number must have 12 digits.";
  }

  // "XXXX XXXX 9012": only the last 4 letters or digits of a number stay readable.
  function hideIdProof(value) {
    const text = String(value || "");
    const isInNumber = [...text].map(() => false);
    for (const word of text.matchAll(/[a-z0-9]*[0-9][a-z0-9]*/gi)) isInNumber.fill(true, word.index, word.index + word[0].length);
    let left = isInNumber.filter(Boolean).length - 4;
    return [...text].map((letter, i) => (isInNumber[i] && left-- > 0 ? "X" : letter)).join("");
  }

  // Writes the digits in groups of four and keeps the cursor behind the same digit.
  function groupAadhaarDigits(input) {
    if (/[^0-9\s-]/.test(input.value)) return;
    const digitsBefore = getAadhaarDigits(input.value.slice(0, input.selectionStart)).length;
    const grouped = getAadhaarDigits(input.value).replace(/([0-9]{4})(?=[0-9])/g, "$1 ");
    if (grouped === input.value) return;
    input.value = grouped;
    const cursor = digitsBefore + Math.floor(Math.max(0, digitsBefore - 1) / 4);
    input.setSelectionRange(cursor, cursor);
  }

  function renderFieldWarning(warning, text) {
    warning.classList.toggle("hidden", !text);
    warning.innerHTML = text
      ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.2M12 16.4v.1"/></svg><span>${escapeHtml(text)}</span>`
      : "";
    warning.closest(".shop-win-field").classList.toggle("is-taken", Boolean(text));
  }

  // Waits for all 12 digits, so that nobody is warned while typing.
  function renderAadhaarWarning(input, saved) {
    const isComplete = getAadhaarDigits(input.value).length >= 12;
    const isShown = isComplete && !input.readOnly;
    renderFieldWarning(document.getElementById(`${input.id}-warning`), isShown ? getAadhaarError(input.value, saved) : "");
  }

  function getSavedShopIdProof() {
    const shopId = document.getElementById("shop-form-id").value;
    return state.shops.find((shop) => shop.id === shopId)?.owner_id_proof || "";
  }

  function renderShopNameWarning() {
    const other = getShopWithSameName();
    renderFieldWarning(
      document.getElementById("shop-name-warning"),
      other
        ? `${(other.shop_numbers || []).join(", ") || "Another shop"} is already using this name. Please choose another name.`
        : ""
    );
    return other;
  }

  function onShopFormInput(e) {
    const aadhaar = document.getElementById("shop-owner-id-proof");
    if (e?.target === aadhaar) groupAadhaarDigits(aadhaar);
    renderAadhaarWarning(aadhaar, getSavedShopIdProof());
    renderShopPreview();
    renderShopNameWarning();
    document.querySelectorAll("#shop-form .is-missing").forEach((field) => {
      const id = SHOP_REQUIRED_FIELDS.map(([el]) => el).find((el) =>
        field.contains(document.getElementById(el))
      );
      if (document.getElementById(id).value.trim()) field.classList.remove("is-missing");
    });
    if (!document.querySelector("#shop-form .is-missing")) {
      document.getElementById("shop-form-message").textContent = "";
    }
  }

  function initShopWindow() {
    const form = document.getElementById("shop-form");
    form.addEventListener("input", onShopFormInput);
    form.addEventListener("change", onShopFormInput);
    shopMenu = createFoodPicker("shop-menu", {
      canEdit: isShopWindowEditing,
      onChange: onShopFormInput,
      setMessage: (text) => {
        document.getElementById("shop-form-message").textContent = text;
      },
    });
  }

  function computeShopNumberSlots() {
    const usedNums = new Set();
    let maxNum = 0;
    (state.shops || []).forEach((s) => {
      const nums = s.shop_numbers || [];
      nums.forEach((n) => {
        const m = String(n).match(/\d+/);
        if (m) {
          const val = parseInt(m[0], 10);
          if (val > 0) {
            usedNums.add(val);
            if (val > maxNum) maxNum = val;
          }
        }
      });
      if (s.sno && Number(s.sno) > 0) {
        const val = parseInt(s.sno, 10);
        usedNums.add(val);
        if (val > maxNum) maxNum = val;
      }
    });
    // An approved person already holds these numbers.
    (state.shopSlots || [])
      .filter((slot) => slot.booked_by)
      .forEach((slot) => (slot.shop_number.match(/\d+/g) || []).forEach((n) => usedNums.add(Number(n))));
    const nextNumber = maxNum + 1;
    const vacantNumbers = [];
    for (let i = 1; i < maxNum; i += 1) {
      if (!usedNums.has(i)) vacantNumbers.push(i);
    }
    return { nextNumber, vacantNumbers };
  }

  async function refreshDeletedSlots() {
    try {
      const slots = await apiRequest(`${API_BASE}/shops/deleted-slots`);
      state.deletedSlots = {};
      if (Array.isArray(slots)) {
        slots.forEach((slot) => {
          if (slot && slot.shop_number !== undefined) {
            state.deletedSlots[Number(slot.shop_number)] = slot.last_shop_size || "";
          }
        });
      }
    } catch (_err) {
      // keep existing cached deletedSlots
    }
  }

  function openShopEditForm(shop = null) {
    state.joiningEnquiryId = null;
    state.activeShopModalId = shop ? shop.id : null;
    syncShopDockState(true, !shop);

    const numInput = document.getElementById("shop-numbers-raw");
    const numSelect = document.getElementById("shop-numbers-select");
    const lockTooltip = "Primary identifier — cannot be edited after creation (delete shop to free this number).";
    let defaultSno = shop?.sno ?? "";
    let defaultNumRaw = shop?.shop_numbers_raw ?? "";

    if (!shop) {
      if (numInput) {
        numInput.readOnly = false;
        numInput.tabIndex = 0;
        numInput.classList.remove("input-readonly-locked");
        numInput.removeAttribute("title");
      }
      const { nextNumber, vacantNumbers } = computeShopNumberSlots();
      defaultSno = nextNumber;
      defaultNumRaw = `Shop ${nextNumber}`;
      if (numSelect && numInput) {
        if (vacantNumbers.length > 0) {
          const allOptions = [nextNumber, ...vacantNumbers];
          numSelect.innerHTML = allOptions
            .map((n) => `<option value="Shop ${n}">Shop ${n}</option>`)
            .join("");
          numSelect.value = defaultNumRaw;
          numSelect.classList.remove("hidden");
          numInput.classList.add("hidden");
          numInput.required = false;
        } else {
          numSelect.innerHTML = "";
          numSelect.classList.add("hidden");
          numInput.classList.remove("hidden");
          numInput.required = true;
        }
      }
    } else if (numSelect && numInput) {
      numSelect.innerHTML = "";
      numSelect.classList.add("hidden");
      numInput.classList.remove("hidden");
      numInput.required = true;
      numInput.readOnly = true;
      numInput.tabIndex = -1;
      numInput.classList.add("input-readonly-locked");
      numInput.title = lockTooltip;
    }

    document.getElementById("shop-sno").value = defaultSno;
    fillShopWindow(shop, shop ? "edit" : "add");
    numInput.value = defaultNumRaw;
    renderShopPreview();
    state.shopInitialSnapshot = getShopFormSnapshot();
    openModal("shop-modal");
    loadFoods();
  }

  function getShopFormSnapshot() {
    const ids = [
      "shop-sno",
      "shop-name",
      "shop-numbers-raw",
      "shop-agreement-date",
      "shop-owner-name",
      "shop-owner-id-proof",
      "shop-address",
      "shop-contact",
      "shop-email",
      "shop-gst-number",
      "shop-size",
      "shop-menu-highlights",
      "shop-advance",
      "shop-fixed-rs",
      "shop-rev-share",
      "shop-default-gst",
      "shop-default-maint",
    ];
    const snap = {};
    ids.forEach((id) => {
      const el = document.getElementById(id);
      snap[id] = el ? String(el.value ?? "") : "";
    });
    return snap;
  }

  function hasShopFormChanges() {
    if (!state.shopInitialSnapshot) return false;
    const current = getShopFormSnapshot();
    return Object.keys(current).some(
      (k) => current[k] !== state.shopInitialSnapshot[k]
    );
  }

  function attemptCloseShopModal() {
    if (isShopWindowEditing() && hasShopFormChanges()) {
      state.unsavedGuardContext = "shop";
      openModal("unsaved-changes-modal");
      return;
    }
    closeModal("shop-modal");
  }

  function applySavedShop(saved) {
    const old = state.shops.find((shop) => shop.id === saved.id);
    if (old) {
      // Only the full load works out the advance warnings.
      const { exceeds_50_percent_advance, advance_50_threshold, advance_50_alert_sent } = old;
      const shop = { ...saved, exceeds_50_percent_advance, advance_50_threshold, advance_50_alert_sent };
      state.shops = state.shops.map((item) => (item === old ? shop : item));
    } else {
      state.shops = [...state.shops, saved].sort((a, b) => (a.sno ?? -1) - (b.sno ?? -1));
    }
    renderShopsCards();
    populateShopDropdowns();
  }

  function deleteShops({ ids, label, sources, onDropped, request, message }) {
    const isKept = (shopId) => !ids.includes(shopId);
    return deleteWithUndo({
      label,
      sources,
      hide: {
        shops: (shops) => shops.filter((shop) => isKept(shop.id)),
        bills: (bills) => bills.filter((bill) => isKept(bill.shop_id)),
        allEbRecords: (records) => records.filter((record) => isKept(record.shop_id)),
      },
      render: () => {
        onDropped();
        window.cftMotion.moveCards("#shops-card-grid [data-card]", renderShopsCards);
        populateShopDropdowns();
        renderBillingCardsGrid();
        renderAllEbSummaryTable();
        renderOverview();
      },
      reload: () => loadAllData(false),
      findBack: () => document.querySelector(`#shops-card-grid [data-card][data-shop-id="${CSS.escape(ids[0])}"]`),
      request,
      onDeleted: async (result) => {
        showToast(message(result));
        loadAuditLogs("shops", 1);
        await refreshInBackground();
      },
    });
  }

  async function saveShopForm(closeAfterSave = false) {
    const formEl = document.getElementById("shop-form");
    if (!shopMenu.finishTyped()) return false;
    if (showMissingShopFields().length > 0 || !formEl.reportValidity()) return false;
    if (renderShopNameWarning()) {
      document.getElementById("shop-name").focus();
      return false;
    }
    const aadhaar = document.getElementById("shop-owner-id-proof");
    const aadhaarError = getAadhaarError(aadhaar.value, getSavedShopIdProof());
    if (aadhaarError) {
      aadhaar.closest(".shop-win-field").classList.add("is-missing");
      document.getElementById("shop-form-message").textContent = aadhaarError;
      aadhaar.focus();
      return false;
    }

    const shopId = document.getElementById("shop-form-id").value;
    const snoVal = document.getElementById("shop-sno").value;
    const maintVal = document.getElementById("shop-default-maint").value;
    const payload = {
      shop_name: document.getElementById("shop-name").value.trim(),
      agreement_date:
        document.getElementById("shop-agreement-date").value || null,
      owner_name:
        document.getElementById("shop-owner-name").value.trim() || null,
      owner_id_proof:
        document.getElementById("shop-owner-id-proof").value.trim() || null,
      address: document.getElementById("shop-address").value.trim() || null,
      contact_number:
        document.getElementById("shop-contact").value.trim() || null,
      email_id: document.getElementById("shop-email").value.trim() || null,
      gst_number:
        document.getElementById("shop-gst-number").value.trim() || null,
      shop_size:
        document.getElementById("shop-size").value.trim() || null,
      menu_highlights:
        document.getElementById("shop-menu-highlights").value.trim() || null,
      advance_amount: parseFloat(
        document.getElementById("shop-advance").value || "0"
      ),
      fixed_rs_licensing_fee: parseFloat(
        document.getElementById("shop-fixed-rs").value || "0"
      ),
      revenue_share_percent: parseFloat(
        document.getElementById("shop-rev-share").value || "0"
      ),
      default_gst_licensing_fee: parseFloat(
        document.getElementById("shop-default-gst").value || "0"
      ),
      default_maintenance: maintVal !== "" ? parseFloat(maintVal) : null,
    };
    if (!shopId) {
      payload.sno = snoVal ? parseInt(snoVal, 10) : null;
      payload.shop_numbers_raw = document
        .getElementById("shop-numbers-raw")
        .value.trim();
    }

    showShopSaving(shopId, payload);
    try {
      let savedShop;
      let enquiryClosed = null;
      if (shopId) {
        savedShop = await apiRequest(
          `${API_BASE}/shops/${encodeURIComponent(shopId)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
            showLoader: false,
          }
        );
      } else {
        savedShop = await apiRequest(`${API_BASE}/shops`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          showLoader: false,
        });
        // The shop of an approved person is open now, so they leave the enquiries.
        if (state.joiningEnquiryId) {
          enquiryClosed = postEnquiry(`/${state.joiningEnquiryId}/close`, { result: "joined" }).catch((err) =>
            showToast(err.message, "error")
          );
        }
      }
      applySavedShop(savedShop);
      Promise.resolve(enquiryClosed).then(refreshInBackground);
      loadAuditLogs("shops", 1);
      if (closeAfterSave) {
        closeModal("shop-modal");
      } else {
        const refreshed =
          state.shops.find((s) => s.id === savedShop.id) || savedShop;
        openShopViewModal(refreshed);
      }
      window.cftSaving.done(shopSavingRow(savedShop));
      return true;
    } catch (err) {
      window.cftSaving.fail();
      showToast(err.message, "error");
      return false;
    }
  }

  // --- Enquiries: people who want to open a shop, and the waiting line for each food ---
  const SHOP_ICON_PATH =
    '<path d="M4 10v9a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-9M3 9l2-5h14l2 5a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z"/>';
  let enquiryMenu = null;

  async function loadEnquiries() {
    if (getEffectivePermissions().enquiries === "none") {
      Object.assign(state, { enquiries: [], unsentRejections: [], shopSlots: [], foodSellers: null });
      return;
    }
    try {
      const answers = await requestEachBranch(`${API_BASE}/enquiries`, { showLoader: false });
      const join = (key) => answers.flatMap((data) => data[key] || []);
      state.enquiries = join("enquiries");
      if (!showsAllBranches()) countNewEnquiries(state.branch, state.enquiries);
      else getBranches().forEach(({ id }) => countNewEnquiries(id, state.enquiries.filter((e) => e.branch?.id === id)));
      state.isEnquiryLoadFailed = false;
      state.foodSellers = answers[0].sellers;
      state.unsentRejections = join("unsent_rejections");
      state.shopSlots = join("shops");
    } catch (err) {
      state.isEnquiryLoadFailed = true;
      if (document.getElementById("tab-enquiries").classList.contains("active")) showToast(err.message, "error");
    }
    renderEnquiriesPage();
    renderVacateNotices();
    renderComingShops();
    renderEnquiryDetails();
    if (isEnquiriesPageOpen()) loadEnquiryLog();
    if (booking && !document.getElementById("enquiry-modal").classList.contains("hidden")) {
      enquiryMenu.refreshList();
      renderBooking();
    }
  }

  // --- Live: a new enquiry is shown at once, without loading the page again (Socket.IO) ---
  // An open connection uses paid server time, so there is one only while somebody looks at the Enquiries page.
  const LIVE_IDLE_MS = 30 * 60 * 1000;
  const LIVE_RETRY_MS = 60 * 1000;
  // The list is also loaded now and then, so an enquiry is never hidden for long when the connection fails.
  const LIVE_CHECK_MS = 30 * 1000;
  const live = { socket: null, token: "", lastMoveAt: Date.now(), retryTimer: 0, isLoading: false, isStale: false };
  // For each branch: the enquiries on the last list, and how many nobody has opened yet.
  // `opened` are the ones opened here, also while the server does not know it yet.
  const newEnquiries = { known: new Map(), counts: new Map(), opened: new Set(), at: 0 };
  const NEW_COUNT_MS = 60 * 1000;

  const isEnquiriesPageOpen = () => document.querySelector(".nav-tab.active")?.dataset.tab === "enquiries";

  // Nobody has opened it yet. The ones that this user typed in are not new to them.
  function isNewEnquiry(enquiry) {
    return (
      enquiry.status === "waiting" &&
      !enquiry.seen_at &&
      !newEnquiries.opened.has(enquiry.id) &&
      (!enquiry.created_by?.email || enquiry.created_by.email !== state.currentUser?.email)
    );
  }

  function countNewEnquiries(branch, enquiries) {
    newEnquiries.known.set(branch, new Set(enquiries.map(({ id }) => id)));
    newEnquiries.counts.set(branch, enquiries.filter(isNewEnquiry).length);
    renderNewEnquiries();
  }

  // The red number beside Enquiries in the side menu, and on the button of the other branch.
  function renderNewEnquiries() {
    const branches = canChangeBranch() ? getBranches().map(({ id }) => id) : [state.branch];
    const count = branches.reduce((sum, id) => sum + (newEnquiries.counts.get(id) || 0), 0);
    const badge = document.getElementById("sidebar-enquiries-count");
    badge.innerHTML = `${count}<span class="sr-only"> new</span>`;
    badge.classList.toggle("hidden", !count);
    if (state.currentUser) renderBranch();
  }

  // On the other pages only the number is asked, and only while somebody uses the website.
  async function loadNewCounts() {
    const isWanted =
      state.authToken &&
      state.currentUser &&
      !document.hidden &&
      getEffectivePermissions().enquiries !== "none" &&
      Date.now() - live.lastMoveAt < LIVE_IDLE_MS;
    if (!isWanted || Date.now() - newEnquiries.at < NEW_COUNT_MS / 2) return;
    newEnquiries.at = Date.now();
    const branches = canChangeBranch() ? getBranches().map(({ id }) => id) : [state.branch];
    await Promise.all(
      branches.map(async (branch) => {
        try {
          const url = `${API_BASE}/enquiries/new-count?check=${Date.now()}`; // Never a kept answer.
          const { count } = await apiRequest(url, { ...(branch ? { branch } : {}), showLoader: false });
          newEnquiries.counts.set(branch, count);
        } catch (_err) {
          // The next check tries it again.
        }
      })
    );
    if (state.currentUser) renderNewEnquiries();
  }

  function markEnquirySeen(enquiry) {
    if (!isNewEnquiry(enquiry)) return;
    newEnquiries.opened.add(enquiry.id);
    if (!showsAllBranches()) countNewEnquiries(state.branch, state.enquiries || []);
    renderEnquiriesPage();
    postEnquiry(`/${enquiry.id}/seen`).catch(() => newEnquiries.opened.delete(enquiry.id));
  }

  function wantsLiveEnquiries() {
    return (
      Boolean(state.authToken && state.currentUser) &&
      !document.hidden &&
      document.querySelector(".nav-tab.active")?.dataset.tab === "enquiries" &&
      getEffectivePermissions().enquiries !== "none" &&
      Date.now() - live.lastMoveAt < LIVE_IDLE_MS
    );
  }

  function updateLiveEnquiries() {
    const isWanted = wantsLiveEnquiries();
    if (live.socket && (!isWanted || live.token !== state.authToken)) {
      clearTimeout(live.retryTimer);
      live.socket.disconnect();
      live.socket = null;
    }
    if (!isWanted || live.socket || !window.io) return;
    const socket = window.io(API_BASE_URL || window.location.origin, {
      transports: ["websocket"],
      auth: { token: state.authToken },
      forceNew: true,
      reconnectionDelayMax: 30000,
    });
    // The server also sends this after every new connection, so nothing from the time before is missed.
    socket.on("enquiries_changed", ({ branch }) => {
      if (showsAllBranches() || branch === state.branch) refreshEnquiries();
      else checkOtherBranch(branch);
    });
    socket.on("connect_error", () => {
      // After a refusal, Socket.IO does not try again by itself.
      if (socket.active || live.socket !== socket) return;
      clearTimeout(live.retryTimer);
      live.retryTimer = setTimeout(() => socket.connect(), LIVE_RETRY_MS);
    });
    Object.assign(live, { socket, token: state.authToken });
  }

  // One after the other, so that an older answer never replaces a newer one.
  async function refreshEnquiries() {
    live.isStale = true;
    if (live.isLoading) return;
    live.isLoading = true;
    try {
      while (live.isStale && state.authToken) {
        live.isStale = false;
        // Answers that were kept from before the change are out of date.
        writeCount += 1;
        apiCache.clear();
        await loadEnquiries();
      }
    } finally {
      live.isLoading = false;
    }
  }

  // The page shows one branch. An enquiry for the other one is told, and counted on its button at the top.
  async function checkOtherBranch(branch) {
    if (!canChangeBranch()) return;
    try {
      const url = `${API_BASE}/enquiries?check=${Date.now()}`; // Never a kept answer.
      const { enquiries } = await apiRequest(url, { branch, showLoader: false });
      const before = newEnquiries.known.get(branch);
      countNewEnquiries(branch, enquiries);
      const added = before ? enquiries.filter(({ id }) => !before.has(id)) : [];
      if (!added.length || branch === state.branch) return;
      const place = getBranches().find(({ id }) => id === branch)?.name;
      showToast(added.length === 1 ? `New enquiry in ${place}: ${added[0].name}` : `${added.length} new enquiries in ${place}`);
    } catch (_err) {
      // The next check tries it again.
    }
  }

  function checkEnquiries() {
    if (!wantsLiveEnquiries()) return;
    refreshEnquiries();
    getBranches().forEach(({ id }) => {
      if (id !== state.branch) checkOtherBranch(id);
    });
  }

  function initLiveEnquiries() {
    document.addEventListener("visibilitychange", () => {
      live.lastMoveAt = Date.now();
      updateLiveEnquiries();
      // An enquiry may have come while another tab was in front.
      checkEnquiries();
    });
    setInterval(checkEnquiries, LIVE_CHECK_MS);
    // On the Enquiries page the list itself is loaded all the time.
    setInterval(() => !isEnquiriesPageOpen() && loadNewCounts(), NEW_COUNT_MS);
    ["pointermove", "pointerdown", "keydown", "wheel", "touchstart"].forEach((type) =>
      document.addEventListener(
        type,
        () => {
          const wasIdle = Date.now() - live.lastMoveAt >= LIVE_IDLE_MS;
          live.lastMoveAt = Date.now();
          if (wasIdle) updateLiveEnquiries();
        },
        { passive: true }
      )
    );
    setInterval(updateLiveEnquiries, 60 * 1000);
  }

  function canWriteEnquiries() {
    return getEffectivePermissions().enquiries === "write";
  }

  // The MD chooses on the Access page who sends links. It needs the Enquiries page.
  function canSendLinks() {
    const { enquiries, send_enquiry_link: level } = getEffectivePermissions();
    return enquiries !== "none" && level === "write";
  }

  function shortDate(isoDate) {
    return graphDateLabel(String(isoDate).slice(0, 10));
  }

  function daysLeftText(days) {
    if (days <= 0) return "today";
    if (days <= 60) return `in ${days} ${days === 1 ? "day" : "days"}`;
    return `in ${Math.round(days / 30.4)} months`;
  }

  const enquiryIcon = (path) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;

  const enquiryInitial = (name) => escapeHtml([...name.trim()][0]?.toUpperCase() || "?");

  // --- The Enquiries page: Approval (who waits) and Enquiry (everything that came in, and the links) ---
  const APPROVAL_PEOPLE_PER_PAGE = 7;
  const APPROVAL_SHOPS_PER_PAGE = 4;
  // The last place in the street is "Any shop".
  const STREET_SHOPS_PER_PAGE = 5;
  const STREET_PEOPLE = 2;
  const APPROVAL_FOODS_SHOWN = 14;
  const ENQUIRY_ROWS_PER_PAGE = 8;
  // The person who is open by itself counts as opened after this time on the screen.
  const SEEN_AFTER_MS = 2500;
  const ENQUIRY_SOURCES = [
    ["all", "All"],
    ["link", "From the link"],
    ["staff", "By staff"],
  ];
  const ENQUIRY_STATUSES = [
    ["all", "All"],
    ["waiting", "Waiting"],
    ["approved", "Approved"],
    ["rejected", "Rejected"],
    ["not_filled", "Link not filled yet"],
    ["not_interested", "Booking removed"],
  ];
  // The lists of the Approval tab.
  const APPROVAL_VIEWS = ["waiting", "approved", "rejected"];
  const desk = {};
  // The shop that the approver chose for a person: enquiry id -> shop number.
  const chosenShops = new Map();
  let seenTimer = 0;

  function resetEnquiryDesk() {
    clearTimeout(seenTimer);
    chosenShops.clear();
    removedFoods.clear();
    resetTerms();
    Object.assign(desk, {
      tab: "enquiry",
      search: "",
      from: "all",
      status: "all",
      view: "waiting",
      // The shop whose line is shown in the Approval tab. "" is "Any shop", null: the first shop somebody asked for.
      shop: null,
      peoplePage: 0,
      rowPage: 1,
      streetPage: 0,
      streetShop: null,
      tilePage: 0,
      // "From the link" shows when each link was sent, opened and filled, until a view is chosen.
      isLinkLog: false,
      // A new enquiry is kept back until the saving pop-up is gone. Then its card drops in.
      heldId: "",
      personId: "",
      // Phones show the list first, and one person after a tap.
      isPersonOpen: false,
      showsAllFoods: false,
      // Every enquiry and every link of the branch, or null until it is loaded.
      log: null,
      logError: "",
    });
    document.getElementById("enquiry-search").value = "";
  }

  // Draws only what changed, so a refresh does not take the focus away.
  const drawn = new WeakMap();
  function draw(id, html) {
    const box = document.getElementById(id);
    if (drawn.get(box) === html && (box.firstChild || !html)) return false;
    drawn.set(box, html);
    const active = box.contains(document.activeElement) ? document.activeElement : null;
    const [key, value] = Object.entries(active?.dataset || {})[0] || [];
    box.innerHTML = html;
    const attribute = key && `data-${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
    if (attribute) box.querySelector(`[${attribute}="${CSS.escape(value)}"]:not(:disabled)`)?.focus({ preventScroll: true });
    return true;
  }

  // Only who can approve has the Approval tab.
  const getDeskTab = () => (canApproveEnquiries() ? desk.tab : "enquiry");
  const isFromLink = (entry) => entry.source === "link";
  const isPhoneView = () => window.innerWidth <= 860;

  // The name of the MD's login is "MD / Owner".
  const staffName = (name) => (!name ? "staff" : ["MD / Owner", "Owner"].includes(name) ? "MD" : name);

  function describeSource(entry) {
    if (isFromLink(entry)) return "From the link";
    return entry.created_by?.role ? formatRoleLabel(entry.created_by.role) : "Staff";
  }

  function matchesDesk(entry) {
    const text = [entry.name, entry.phone, entry.email, entry.shop_name, entry.shop_number, ...entry.foods].join(" ").toLowerCase();
    return desk.search
      .toLowerCase()
      .split(/\s+/)
      .every((word) => text.includes(word));
  }

  const isFromChosenSource = (entry) => desk.from === "all" || isFromLink(entry) === (desk.from === "link");

  const hasStatus = (entry, status) => ENQUIRY_STATUS_FILTERS[status](entry);

  // The Filter button. `entries` are the ones that match the search. The lists of the Approval tab are the status there.
  function renderDeskFilter(entries, hasStatuses) {
    const isActive = [desk.from !== "all", hasStatuses && desk.status !== "all"].filter(Boolean).length;
    document.getElementById("enquiry-filter-count").textContent = isActive || "";
    document.getElementById("btn-enquiry-filter").classList.toggle("is-active", isActive > 0);
    const group = (title, name, options, matches) =>
      `<fieldset><legend>${title}</legend>${options
        .map(
          ([value, label]) =>
            `<label><input type="radio" name="${name}" value="${value}" data-${name}="${value}"${desk[name.slice(5)] === value ? " checked" : ""} /><span>${label}</span><small>${entries.filter((entry) => matches(entry, value)).length}</small>${enquiryIcon('<path d="m5 12.5 4.5 4.5L19 7.5"/>')}</label>`
        )
        .join("")}</fieldset>`;
    const ofStatus = (entry, status) => !hasStatuses || hasStatus(entry, status);
    const isFrom = (entry, source) => source === "all" || isFromLink(entry) === (source === "link");
    draw(
      "enquiry-filter-menu",
      group("Came from", "desk-from", ENQUIRY_SOURCES, (entry, source) => isFrom(entry, source) && ofStatus(entry, desk.status)) +
        (hasStatuses
          ? group("Status", "desk-status", ENQUIRY_STATUSES, (entry, status) => isFromChosenSource(entry) && hasStatus(entry, status))
          : "")
    );
  }

  // What is chosen in the filter, and the way back.
  function renderChosen(id, texts, count, noun, nouns) {
    const chosen = texts.filter(Boolean).join(", ");
    draw(
      id,
      chosen
        ? `<p class="eq-chosen"><strong>${escapeHtml(chosen)}</strong><span>${count} ${count === 1 ? noun : nouns}</span><button type="button" data-desk-show-all="1">Show all</button></p>`
        : ""
    );
  }

  const getChosenLabel = (options, value) => (value === "all" ? "" : options.find(([key]) => key === value)[1]);

  function setDeskFilterOpen(isOpen) {
    document.getElementById("enquiry-filter-menu").classList.toggle("hidden", !isOpen);
    document.getElementById("btn-enquiry-filter").setAttribute("aria-expanded", String(isOpen));
  }

  async function loadEnquiryLog() {
    const { branch } = state;
    try {
      const { log } = await apiRequest(`${API_BASE}/enquiries/log`, { showLoader: false });
      if (branch !== state.branch) return;
      Object.assign(desk, { log, logError: "" });
    } catch (err) {
      if (branch !== state.branch) return;
      desk.logError = err.message;
    }
    renderEnquiriesPage();
    renderEnquiryDetails();
  }

  const isShownEnquiry = (entry) => entry.id !== desk.heldId;
  const getWaiting = () => (state.enquiries || []).filter((e) => e.status === "waiting" && isShownEnquiry(e));

  function renderEnquiriesPage() {
    const tab = getDeskTab();
    const waiting = getWaiting();
    document.getElementById("enquiry-tabs").classList.toggle("hidden", !canApproveEnquiries());
    document.querySelectorAll("[data-desk-tab]").forEach((button) => {
      button.setAttribute("aria-selected", String(button.dataset.deskTab === tab));
      button.tabIndex = button.dataset.deskTab === tab ? 0 : -1;
    });
    const show = (id, isShown) => document.getElementById(id).classList.toggle("hidden", !isShown);
    show("desk-approval", tab === "approval");
    show("desk-enquiry", tab === "enquiry");
    show("approval-views", tab === "approval");
    document.querySelector('#tab-enquiries [data-view-page="enquiries"]').classList.toggle("hidden", tab !== "enquiry");
    document.getElementById("approval-count").textContent = waiting.length;
    document.getElementById("enquiry-count").textContent = desk.log ? desk.log.filter(isShownEnquiry).length : "";
    show("btn-new-enquiry", canWriteEnquiries() && tab === "enquiry");
    show("btn-enquiry-link", canSendLinks() && tab === "enquiry");
    if (tab === "approval") renderApprovalTab(waiting);
    else renderEnquiryTab(waiting);
  }

  // The "View" button: cards or lines. It also ends the list of the links.
  function showEnquiryView() {
    Object.assign(desk, { isLinkLog: false, rowPage: 1 });
    renderEnquiriesPage();
  }

  // --- The street: the shops that can be given, and the people who asked for them standing in line ---
  const placeInLine = (index) => `${index + 1}${["st", "nd", "rd"][index] || "th"}`;

  // The people of a shop. "" are the ones who take any shop.
  const getLine = (groups, shop) => groups.find((one) => (shop ? one.shop && isSameShopNumber(one.shop, shop) : !one.shop))?.people || [];

  function renderStreetPlace({ shop, slot, people }, chosen, openId) {
    const isApproval = chosen !== undefined;
    const isChosen = isApproval && chosen === shop;
    const count = people.length;
    // A long line shows one letter: the open person, else the first one.
    const shown = count > STREET_PEOPLE ? [people.find((one) => isApproval && one.id === openId) || people[0]] : people;
    const line = shown.map((one) => `<i${isApproval && one.id === openId ? ' class="is-now"' : ""} data-in-line="${escapeHtml(one.id)}">${escapeHtml([...one.name.trim()][0]?.toUpperCase() || "")}</i>`).join("");
    const more = count > shown.length ? `<i>+${count - shown.length}</i>` : "";
    const isOpen = !slot || slot.state !== "free";
    const status = !shop ? "No wish" : !slot || slot.booked_by || !["free", "vacating"].includes(slot.state) ? "Not free now" : slot.free_from ? `From ${shortDate(slot.free_from).replace(/ \d{4}$/, "")}` : "Empty now";
    const note = count ? `${countPeople(count)} asked` : "Nobody asked yet";
    const inner = `${window.enquiryArt.mark(shop, isOpen)}<span class="eq-slot-name"><strong>${escapeHtml(shop || "Any shop")}</strong><small>${escapeHtml(status)}</small></span>${count ? `<span class="eq-line">${line}${more}</span>` : ""}`;
    const look = `eq-slot${isChosen ? " is-on" : ""}`;
    const name = escapeHtml(`${shop || "Any shop"}, ${status}, ${note}`);
    if (isApproval) return `<button type="button" class="${look}" data-line-shop="${escapeHtml(shop)}" aria-pressed="${isChosen}" aria-label="${name}">${inner}</button>`;
    return canWriteEnquiries()
      ? `<button type="button" class="${look}" data-ask-shop="${escapeHtml(shop)}" title="New enquiry for ${escapeHtml(shop || "any shop")}" aria-label="New enquiry. ${name}">${inner}</button>`
      : `<div class="${look}">${inner}</div>`;
  }

  // In the Approval tab `chosen` is the shop whose line is shown.
  function renderStreet(waiting, chosen, openId) {
    const groups = getShopGroups(waiting);
    const shops = getAvailableShops().map((slot) => ({ shop: slot.shop_number, slot, people: getLine(groups, slot.shop_number) }));
    const count = shops.length;
    const anyone = getLine(groups, "");
    // People can also wait for a shop that cannot be given now. The approver must see them too.
    if (chosen !== undefined) {
      groups
        .filter(({ shop }) => shop && !shops.some((one) => isSameShopNumber(one.shop, shop)))
        .forEach(({ shop, people }) => shops.push({ shop, slot: getShopSlot(shop), people }));
    }
    // "Any shop" stands there only when somebody takes any shop.
    if (anyone.length) shops.push({ shop: "", slot: null, people: anyone });
    if (chosen !== undefined) {
      const at = shops.findIndex(({ shop }) => shop === chosen);
      if (desk.streetShop !== chosen && at >= 0) desk.streetPage = Math.floor(at / STREET_SHOPS_PER_PAGE);
      desk.streetShop = chosen;
    }
    // On a phone the row moves under the finger, so all shops stand in it.
    const page = getPage(shops, desk.streetPage, isPhoneView() ? Math.max(1, shops.length) : STREET_SHOPS_PER_PAGE);
    desk.streetPage = page.at;
    const title =
      chosen !== undefined && waiting.length
        ? "Choose a shop to see who asked"
        : count
          ? `${count} ${count === 1 ? "shop" : "shops"} available`
          : "No shop is empty or vacates in the next 30 days";
    const header = `<header><h3>${title}</h3>${page.pageCount > 1 ? `<nav class="eq-arrows" aria-label="More shops">${lineArrows("street-page", page.at, page.pageCount, "shops")}</nav>` : ""}</header>`;
    if (draw("enquiry-shops", header + `<div>${page.shown.map((place) => renderStreetPlace(place, chosen, openId)).join("")}</div>`) && isPhoneView()) {
      const on = document.querySelector("#enquiry-shops .is-on");
      if (on) on.parentElement.scrollLeft = on.offsetLeft - 16;
    }
  }

  // --- The Approval tab ---
  // The people who wait, grouped by the shop they asked for. Who asked first stands first.
  function getShopGroups(waiting) {
    const groups = [];
    const since = (enquiry) => String(enquiry.line_since || enquiry.created_at);
    for (const enquiry of [...waiting].sort((a, b) => since(a).localeCompare(since(b)))) {
      const shop = enquiry.shop_number || "";
      const group = groups.find((one) => (shop ? isSameShopNumber(one.shop, shop) : !one.shop));
      if (group) group.people.push(enquiry);
      else groups.push({ shop, people: [enquiry] });
    }
    return groups.sort((a, b) => !a.shop - !b.shop || a.shop.localeCompare(b.shop, undefined, { numeric: true }));
  }

  const getDecisionTime = (entry) => String(entry.decided_at || entry.approved_at || entry.created_at);

  function renderApprovalTab(waiting) {
    const groups = getShopGroups(waiting);
    const lists = {
      waiting: groups.flatMap(({ people }) => people),
      ...Object.fromEntries(
        ["approved", "rejected"].map((view) => [
          view,
          (desk.log || []).filter((e) => hasStatus(e, view)).sort((a, b) => getDecisionTime(b).localeCompare(getDecisionTime(a))),
        ])
      ),
    };
    const isWaitingView = desk.view === "waiting";
    // The buttons stay, so that the glass can slide from one to the next.
    document.querySelectorAll("#approval-views [data-desk-view]").forEach((button) => {
      const { deskView: view } = button.dataset;
      button.setAttribute("aria-pressed", String(view === desk.view));
      button.querySelector("small").textContent = view === "waiting" || desk.log ? lists[view].length : "";
    });
    const people = lists[desk.view].filter(matchesDesk);
    renderDeskFilter(people, false);
    // One shop has one line. A search or the filter looks at every shop.
    const isEverywhere = !isWaitingView || Boolean(desk.search) || desk.from !== "all";
    const isKnown = desk.shop !== null && (desk.shop === "" || getShopSlot(desk.shop) || getLine(groups, desk.shop).length);
    if (isWaitingView && !isEverywhere && !isKnown) {
      const first = getAvailableShops().find((slot) => getLine(groups, slot.shop_number).length)?.shop_number;
      desk.shop = first ?? groups[0]?.shop ?? null;
    }
    const shown = people.filter(
      (e) => isFromChosenSource(e) && (isEverywhere || (desk.shop ? Boolean(e.shop_number) && isSameShopNumber(e.shop_number, desk.shop) : !e.shop_number))
    );
    renderChosen("approval-chosen", [getChosenLabel(ENQUIRY_SOURCES, desk.from)], shown.length, "person", "people");
    let at = shown.findIndex((e) => e.id === desk.personId);
    if (at < 0) {
      at = 0;
      Object.assign(desk, { personId: shown[0]?.id || "", isPersonOpen: false, tilePage: 0, showsAllFoods: false });
    }
    const enquiry = shown[at];
    const page = getPage(shown, desk.peoplePage, APPROVAL_PEOPLE_PER_PAGE);
    desk.peoplePage = page.at;
    const street = document.getElementById("enquiry-shops");
    street.classList.toggle("hidden", !isWaitingView);
    if (isWaitingView) {
      const asked = isEverywhere ? enquiry?.shop_number || "" : desk.shop;
      const slot = getAvailableShops().find((one) => asked && isSameShopNumber(one.shop_number, asked));
      const group = groups.find((one) => one.shop && asked && isSameShopNumber(one.shop, asked));
      renderStreet(waiting, asked === null || (isEverywhere && !enquiry) ? null : slot?.shop_number || group?.shop || asked, enquiry?.id);
    }
    const title = `${countPeople(shown.length)} ${desk.view}`;
    draw("approval-list", isWaitingView ? renderWaitingRows(page.shown, groups) : `${shown.length ? `<h3 class="eq-line-title">${title}</h3>` : ""}<div class="eq-queue is-decided">${page.shown.map(renderDecidedRow).join("")}</div>`);
    draw("approval-list-nav", page.pageCount > 1 ? `<span>${page.at + 1} of ${page.pageCount}</span>${lineArrows("people-page", page.at, page.pageCount, "people")}` : "");
    const split = document.getElementById("desk-approval");
    split.classList.toggle("is-empty", !shown.length);
    document.getElementById("tab-enquiries").classList.toggle("is-person-open", desk.isPersonOpen);
    document.getElementById("approval-empty").textContent = getNobodyText(lists[desk.view].length > 0, isEverywhere);
    draw("approval-person", !enquiry ? "" : isWaitingView ? renderApprovalPerson(enquiry, waiting) : renderDecidedPerson(enquiry));
    watchOpenPerson(enquiry);
  }

  function getNobodyText(hasPeople, isEverywhere) {
    if (hasPeople) return isEverywhere ? "Nobody matches this." : desk.shop ? `Nobody asked for ${desk.shop} yet.` : "Nobody takes any shop.";
    if (desk.view === "waiting") {
      return state.isEnquiryLoadFailed
        ? "The enquiries could not be loaded. They are asked again by themselves."
        : "Nobody is waiting for an approval.";
    }
    if (desk.logError) return `The enquiries could not be loaded. ${desk.logError}`;
    return desk.log ? `Nobody is ${desk.view} yet.` : "Loading the enquiries";
  }

  // The first person is open by itself, so it needs a moment on the screen before it counts as opened.
  function watchOpenPerson(enquiry) {
    clearTimeout(seenTimer);
    if (!enquiry || !isNewEnquiry(enquiry) || !isEnquiriesPageOpen() || (isPhoneView() && !desk.isPersonOpen)) return;
    seenTimer = setTimeout(() => {
      if (document.hidden || !isEnquiriesPageOpen() || getDeskTab() !== "approval" || desk.personId !== enquiry.id) return;
      markEnquirySeen(enquiry);
    }, SEEN_AFTER_MS);
  }

  // One person in the line. `mark` is the place in the line, or the first letter of the name.
  function renderPersonRow(enquiry, mark, note, side) {
    return `
      <button type="button" data-ask-person="${escapeHtml(enquiry.id)}" aria-pressed="${enquiry.id === desk.personId}">
        <b>${mark}</b>
        <span><strong>${escapeHtml(enquiry.name)}</strong><small>${escapeHtml(note)}</small></span>
        <span class="eq-side">${side}</span>
      </button>`;
  }

  // A heading for each shop, and the people who asked for it. The numbers count everybody, also when a filter hides some.
  // A heading for each shop, and the people who asked for it. The numbers count everybody, also when a filter hides some.
  function renderWaitingRows(shown, groups) {
    return groups
      .map(({ shop, people }) => {
        const rows = shown
          .filter((enquiry) => people.some(({ id }) => id === enquiry.id))
          .map((enquiry) => {
            const mark = shop ? placeInLine(people.findIndex(({ id }) => id === enquiry.id)) : enquiryInitial(enquiry.name);
            const start = enquiry.joining_date ? `Start ${shortDate(enquiry.joining_date).replace(/ \d{4}$/, "")}` : "No start date";
            const side = `${isNewEnquiry(enquiry) ? '<em class="eq-new">New</em>' : `<small>${escapeHtml(agoTime(enquiry.line_since || enquiry.created_at))}</small>`}<small>${escapeHtml(start)}</small>`;
            return renderPersonRow(enquiry, mark, enquiry.foods.join(", ") || "No foods", side);
          });
        const title = shop ? `${countPeople(people.length)} asked for ${escapeHtml(shop)}` : `${countPeople(people.length)} ${people.length === 1 ? "takes" : "take"} any shop`;
        return rows.length ? `<h3 class="eq-line-title">${title}</h3><div class="eq-queue${shop ? "" : " is-decided"}">${rows.join("")}</div>` : "";
      })
      .join("");
  }

  function renderDecidedRow(entry) {
    const note = entry.status === "rejected" ? describeRejection(entry).replace(/^Reasons?: /, "") : `${entry.shop_number || "No shop yet"}${entry.status === "joined" ? ", joined" : ""}`;
    return renderPersonRow(entry, enquiryInitial(entry.name), note, `<small>${escapeHtml(agoTime(getDecisionTime(entry)))}</small>`);
  }

  // The chosen shop, the day on which this person can start there, and the foods that are sold on that day.
  function getApproval(enquiry) {
    const shops = getAvailableShops();
    const asked = shops.find((slot) => isSameShopNumber(slot.shop_number, enquiry.shop_number));
    const slot = shops.find((one) => one.shop_number === chosenShops.get(enquiry.id)) || asked || null;
    const joinsOn = [getTodayLocalDateStr(), slot?.free_from || "", enquiry.joining_date || ""].sort().pop();
    const isThere = ({ vacates_on: day }) => !day || day >= joinsOn || getDaysUntil(day) > VACATE_NOTICE_DAYS;
    const getSellers = (food) => (state.foodSellers?.[food] || []).filter(isThere);
    const taken = new Map(enquiry.foods.map((food) => [food, getSellers(food)]).filter(([, sellers]) => sellers.length));
    const kept = getKeptFoods(enquiry);
    const sold = kept.filter((food) => taken.has(food));
    const problem = !slot
      ? `Choose a shop for ${enquiry.name}.`
      : kept.length
        ? ""
        : "Keep at least one food, or reject the enquiry.";
    return { shops, asked, slot, joinsOn, taken, kept, sold, problem };
  }

  const describeSellers = ([first, ...others]) =>
    `${first.shop_number || first.name || "Food Town"}${others.length ? ` and ${others.length} more` : ""}`;

  // Only a hint: the approver decides whether a sold food stays in the menu.
  function describeSold(sold) {
    if (!sold.length) return "";
    const names = sold.length > 2 ? `${sold.length} foods` : sold.join(" and ");
    return `${names} ${sold.length > 1 ? "are" : "is"} already sold in Food Town.`;
  }

  function renderApprovalFoods(enquiry, { taken, kept, sold }) {
    // The sold ones first: the approver keeps or removes them.
    const foods = [...enquiry.foods].sort((a, b) => taken.has(b) - taken.has(a));
    const shown = desk.showsAllFoods ? foods : foods.slice(0, Math.max(APPROVAL_FOODS_SHOWN, taken.size > 40 ? 0 : taken.size));
    const chips = shown.map((food) => {
      const name = escapeHtml(food);
      if (!kept.includes(food)) return `<li class="is-removed"><s>${name}</s><button type="button" data-food-toggle="${name}" aria-label="Add ${name} back">Add back</button></li>`;
      if (!taken.has(food)) return `<li>${name}</li>`;
      return `<li class="is-sold">${name}, already in ${escapeHtml(describeSellers(taken.get(food)))}<button type="button" data-food-toggle="${name}" aria-label="Remove ${name}">Remove</button></li>`;
    });
    const more = foods.length - shown.length;
    if (more || (desk.showsAllFoods && foods.length > APPROVAL_FOODS_SHOWN)) {
      chips.push(`<li class="is-more"><button type="button" data-all-foods="1">${more ? `Show ${more} more` : "Show fewer"}</button></li>`);
    }
    const removeAll = sold.length > 1 ? `<button type="button" data-remove-sold="1">Remove all ${sold.length} sold foods</button>` : "";
    return `<h4>Foods${removeAll}</h4><ul class="eq-foods">${chips.join("")}</ul>`;
  }

  function renderApprovalShops(enquiry, { shops, asked, slot }) {
    const wish = enquiry.shop_number;
    const sorted = asked ? [asked, ...shops.filter((one) => one !== asked)] : shops;
    const page = getPage(sorted, desk.tilePage, APPROVAL_SHOPS_PER_PAGE);
    desk.tilePage = page.at;
    const hint = !shops.length
      ? "No shop is empty or vacates in the next 30 days"
      : wish && !asked
        ? `They asked for ${wish}, which cannot be given now. Choose another shop`
        : wish
          ? "Keep the customer’s choice or give another shop"
          : "The customer takes any shop";
    const tiles = page.shown.map(
      (one) => `
        <button type="button" role="radio" aria-checked="${one === slot}" data-give-shop="${escapeHtml(one.shop_number)}">
          ${window.enquiryArt.mark(one.shop_number, one.state !== "free")}
          <strong>${escapeHtml(one.shop_number)}</strong><small>${escapeHtml(describeSlot(one))}</small>
          ${one === asked ? `<small>${isFromLink(enquiry) ? "Customer chose this" : "Asked for this"}</small>` : ""}
        </button>`
    );
    const nav = page.pageCount > 1 ? `<span class="eq-arrows">${lineArrows("tile-page", page.at, page.pageCount, "shops")}</span>` : "";
    return `<h4>Shop<small>${escapeHtml(hint)}</small>${nav}</h4><div class="eq-pick" role="radiogroup" aria-label="Shop">${tiles.join("")}</div>`;
  }

  function renderFacts(facts) {
    return facts
      .map(([label, value, href]) => {
        const text = escapeHtml(value || "Not given");
        return `<div><dt>${label}</dt><dd${value ? "" : ' class="is-none"'}>${value && href ? `<a href="${escapeHtml(href)}">${text}</a>` : text}</dd></div>`;
      })
      .join("");
  }

  const phoneLink = (phone) => `tel:${String(phone || "").replace(/[^\d+]/g, "")}`;
  const PHOTO_ICON = '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="m4 17 5-5 4 4 3-3 4 4"/>';

  const BACK_TO_PEOPLE = () => `<button type="button" class="eq-btn eq-back" data-desk-back="1">${enquiryIcon('<path d="m15 6-6 6 6 6"/>')}All people</button>`;

  // Everybody who asked for the shop that is chosen now, to compare them.
  function renderSameShop(enquiry, slot, waiting) {
    const people = slot ? getShopGroups(waiting).find(({ shop }) => shop && isSameShopNumber(shop, slot.shop_number))?.people || [] : [];
    // The line of the asked shop already stands at the left.
    if (!people.some(({ id }) => id !== enquiry.id) || (enquiry.shop_number && isSameShopNumber(enquiry.shop_number, slot.shop_number))) return "";
    const rows = people.map((person, index) => {
      const isOpen = person.id === enquiry.id;
      return `
        <li><button type="button" data-compare-person="${escapeHtml(person.id)}"${isOpen ? ' aria-current="true"' : ""}>
          <span>${index + 1}${["st", "nd", "rd"][index] || "th"}</span><strong>${escapeHtml(person.name)}</strong>
          <span>${escapeHtml(person.foods.join(", ") || "No foods")}</span>
          <span>${person.joining_date ? `Start ${escapeHtml(shortDate(person.joining_date).replace(/ \d{4}$/, ""))}` : "No start date"}</span>
          <span>${recentTime(person.line_since || person.created_at)}</span>
        </button></li>`;
    });
    const count = `${people.length} ${people.length === 1 ? "person" : "people"} asked for ${escapeHtml(slot.shop_number)}`;
    return `<h4>${count}<small>Press a name to open that person</small></h4><ol class="eq-same">${rows.join("")}</ol>`;
  }

  // An approved or rejected person: what was decided, and what happened.
  function renderDecidedPerson(entry) {
    const isRejected = entry.status === "rejected";
    const from = isFromLink(entry) ? "from the enquiry link" : `added by ${staffName(entry.created_by?.name)}`;
    const about = [entry.shop_name, from].filter(Boolean).join(", ");
    const foods = renderDetailFoods(entry);
    return `
      ${BACK_TO_PEOPLE()}
      <div class="eq-big">
        ${window.enquiryArt.clip}
        <header>
          <div><h3>${escapeHtml(entry.name)}</h3><p>${escapeHtml(about[0].toUpperCase() + about.slice(1))}</p></div>
          <span class="sr-only">${escapeHtml(describeStatus(entry)[0])}</span>${window.enquiryArt.stamp(!isRejected)}
        </header>
        <dl>${renderFacts([
          ["Phone", entry.phone, phoneLink(entry.phone)],
          ["Email", entry.email, `mailto:${entry.email}`],
          isRejected ? ["Shop asked", getAskedShop(entry)] : ["Shop given", entry.shop_number],
          [isRejected ? "Wanted to start" : "Joining date", entry.joining_date && shortDate(entry.joining_date)],
        ])}</dl>
        <div class="eq-halves">
          <div>${foods ? `<h4>Foods</h4><ul class="eq-foods">${foods}</ul>` : ""}</div>
          <div><h4>What happened</h4><ol class="eq-steps-done">${renderTimeline(entry)}</ol></div>
        </div>
        <footer class="line-buttons">${getDetailButtons(entry).join("")}</footer>
      </div>`;
  }

  function renderApprovalPerson(enquiry, waiting) {
    const approval = getApproval(enquiry);
    const { slot, sold, problem } = approval;
    const soldText = problem ? "" : describeSold(sold);
    const others = slot
      ? (state.enquiries || []).filter((e) => e.status === "waiting" && e.id !== enquiry.id && isSameShopNumber(e.shop_number, slot.shop_number)).length
      : 0;
    const note =
      problem ||
      (soldText && `${soldText} You can keep or remove ${sold.length > 1 ? "them" : "it"}.`) ||
      `${slot.shop_number} for ${enquiry.name}. ${others ? `${others} more ${others === 1 ? "person" : "people"} asked for it and ${others === 1 ? "keeps" : "keep"} waiting.` : "Next: agreement details and rent."}`;
    const from = isFromLink(enquiry) ? "from the enquiry link" : `added by ${staffName(enquiry.created_by?.name)}`;
    const about = [enquiry.shop_name, from, recentTime(enquiry.created_at).replace(/^[TY]/, (letter) => letter.toLowerCase())].filter(Boolean).join(", ");
    const place = getBranches().find(({ id }) => id === state.branch)?.name || "";
    return `
      ${BACK_TO_PEOPLE()}
      <div class="eq-big">
        ${window.enquiryArt.clip}
        <header>
          <div><h3>${escapeHtml(enquiry.name)}</h3><p>${escapeHtml(about[0].toUpperCase() + about.slice(1))}</p></div>
          ${enquiry.menu_photo_id ? `<button type="button" class="eq-btn" data-line-action="photo" data-id="${escapeHtml(enquiry.id)}">${enquiryIcon(PHOTO_ICON)}Menu photo</button>` : ""}
          ${canWriteEnquiries() ? `<button type="button" class="eq-btn" data-line-action="edit" data-id="${escapeHtml(enquiry.id)}">Change</button>` : ""}
        </header>
        <dl>${renderFacts([
          ["Phone", enquiry.phone, phoneLink(enquiry.phone)],
          ["Email", enquiry.email, `mailto:${enquiry.email}`],
          ["Wants to start", enquiry.joining_date && shortDate(enquiry.joining_date)],
          ["Place", place],
        ])}</dl>
        ${renderApprovalFoods(enquiry, approval)}
        ${renderApprovalShops(enquiry, approval)}
        ${renderSameShop(enquiry, slot, waiting)}
        <footer>
          <p${problem || soldText ? ' class="is-problem"' : ""}>${escapeHtml(note)}</p>
          <button type="button" class="eq-btn" data-line-action="reject" data-id="${escapeHtml(enquiry.id)}">Reject</button>
          <button type="button" class="eq-main" data-line-action="approve" data-id="${escapeHtml(enquiry.id)}"${problem ? " disabled" : ""}>Approve</button>
        </footer>
      </div>`;
  }

  // --- The Enquiry tab ---
  const ENQUIRY_STATUS_FILTERS = {
    all: () => true,
    waiting: (e) => e.status === "waiting",
    approved: (e) => ["approved", "joined"].includes(e.status),
    rejected: (e) => e.status === "rejected",
    not_filled: (e) => e.status === "not_filled",
    not_interested: (e) => e.status === "not_interested",
  };

  // The text and the colour of the status, and a short note for the line below.
  function describeStatus(entry) {
    const shop = entry.shop_number || "";
    const noMail = entry.mail_error ? "Mail not sent" : "";
    const { link } = entry;
    return {
      waiting: () => ["Waiting", ""],
      approved: () => ["Approved", "is-green", [shop, noMail].filter(Boolean).join(", ")],
      joined: () => ["Joined", "is-green", shop],
      rejected: () => ["Rejected", "is-red", noMail],
      not_interested: () => ["Booking removed", "is-grey"],
      not_filled: () => link.is_expired ? ["Link expired", "is-red"] : [entry.mail_error ? "Mail not sent" : link.opened_at ? "Not filled yet" : "Not opened yet", entry.mail_error ? "is-red" : "is-grey"],
    }[entry.status]();
  }

  // A small dot and plain text.
  // A round mark and plain text.
  function renderStatus(entry) {
    const [status, , note] = describeStatus(entry);
    return `<span class="eq-status is-${entry.status}"><b>${escapeHtml(status)}</b>${note ? `<small>, ${escapeHtml(note)}</small>` : ""}</span>`;
  }

  // What the person wished for. Older approvals did not keep it.
  function getAskedShop(entry) {
    if (entry.status === "not_filled") return "";
    return (entry.asked_shop_number ?? entry.shop_number) || "Any shop";
  }

  const lowerFirst = (text) => text.replace(/^[JTY]/, (letter) => letter.toLowerCase());

  // The two lines at the bottom of a menu card: the shop, and the place in the line or what was decided.
  function describeCard(entry, groups) {
    const { link } = entry;
    const noMail = entry.mail_error ? ", mail not sent" : "";
    if (entry.status === "not_filled") {
      const [status] = describeStatus(entry);
      return [status, link.sent_at ? `Link ${link.is_expired ? "worked" : "works"} until ${shortDate(link.last_day).replace(/ \d{4}$/, "")}` : "Send the link again"];
    }
    if (entry.status === "waiting") {
      const line = entry.shop_number ? getLine(groups, entry.shop_number) : [];
      const at = line.findIndex(({ id }) => id === entry.id);
      return [getAskedShop(entry), `${at < 0 ? "Waiting" : `${placeInLine(at)} in line`}, ${lowerFirst(agoTime(entry.line_since || entry.created_at))}`];
    }
    const text = { approved: `Approved${noMail}`, joined: "Joined", rejected: `Rejected${noMail}`, not_interested: "Booking removed" }[entry.status];
    return [(entry.status === "rejected" ? getAskedShop(entry) : entry.shop_number) || "No shop number", text];
  }

  // The menu card on its clip. The same card stands in the windows.
  function menuCardHtml({ name, place, foods, shop, note, end = "", extra = "" }) {
    const bar = (width) => `<i style="width:${width}%"></i>`;
    return `${window.enquiryArt.clip}
      <strong class="eq-card-name"><span>${name ? escapeHtml(name) : bar(62)}</span>${extra}</strong>
      <span class="eq-card-place">${place === null ? bar(44) : escapeHtml(place || "No shop name yet")}</span>
      <span class="eq-card-foods">${foods.length ? foods : bar(78) + bar(56)}</span>
      <span class="eq-card-end"><span><b>${shop ? escapeHtml(shop) : bar(100)}</b><small>${escapeHtml(note || "")}</small></span>${end}</span>`;
  }

  function renderEnquiryCard(entry, groups) {
    const isLink = entry.status === "not_filled";
    const isOff = ["rejected", "not_interested"].includes(entry.status);
    const [shop, note] = describeCard(entry, groups);
    const { link } = entry;
    const reached = isLink && (link.opened_at ? `Opened ${lowerFirst(recentTime(link.opened_at))}` : link.sent_at ? `Sent ${lowerFirst(recentTime(link.sent_at))}` : "Link not sent");
    const foods = [...entry.foods, ...(entry.removed_foods || [])].join(", ");
    return `
      <button type="button" class="eq-card${isLink ? " is-link" : ""}${isOff ? " is-off" : ""}" data-open-enquiry="${escapeHtml(entry.id)}" data-card="${escapeHtml(entry.id)}" aria-haspopup="dialog">
        ${menuCardHtml({
          name: entry.name,
          place: isLink ? reached : entry.shop_name,
          foods: isLink ? "" : escapeHtml(foods || "No foods"),
          shop,
          note,
          extra: isNewEnquiry(entry) ? '<em class="eq-new">New</em>' : "",
          end: ["waiting", "not_filled"].includes(entry.status) ? "" : window.enquiryArt.stamp(!isOff),
        })}
      </button>`;
  }

  function renderEnquiryTab(waiting) {
    document.getElementById("tab-enquiries").classList.remove("is-person-open");
    document.getElementById("enquiry-shops").classList.remove("hidden");
    renderStreet(waiting);
    const log = (desk.log || []).filter(isShownEnquiry);
    const found = log.filter(matchesDesk);
    renderDeskFilter(found, true);
    const shown = found.filter((entry) => hasStatus(entry, desk.status) && isFromChosenSource(entry));
    const chosen = [getChosenLabel(ENQUIRY_STATUSES, desk.status), getChosenLabel(ENQUIRY_SOURCES, desk.from)];
    renderChosen("enquiry-chosen", chosen, shown.length, "enquiry", "enquiries");
    const pageCount = Math.max(1, Math.ceil(shown.length / ENQUIRY_ROWS_PER_PAGE));
    desk.rowPage = Math.min(desk.rowPage, pageCount);
    const from = (desk.rowPage - 1) * ENQUIRY_ROWS_PER_PAGE;
    const rows = shown.slice(from, from + ENQUIRY_ROWS_PER_PAGE);
    const isLog = desk.from === "link" && desk.isLinkLog;
    const look = isLog ? "log" : getShopView("enquiries");
    const heads = isLog
      ? ["Customer", "Link sent to", "Shop asked", "What happened", "Status"]
      : ["Customer", "Foods", "Shop asked", "Enquired by", "Received", "Status"];
    const head = `<div class="eq-row is-head${isLog ? " is-log" : ""}" aria-hidden="true">${heads.map((text) => `<span>${text}</span>`).join("")}<span></span></div>`;
    const groups = getShopGroups(waiting);
    const box = document.getElementById("enquiry-rows");
    const isFresh = box.dataset.shopView !== look;
    box.dataset.shopView = look;
    const html = !shown.length
      ? renderNoEnquiry()
      : look === "cards"
        ? rows.map((entry) => renderEnquiryCard(entry, groups)).join("")
        : head + rows.map((entry) => renderEnquiryRow(entry, isLog)).join("");
    box.classList.toggle("is-nothing", !shown.length);
    if (draw("enquiry-rows", html) && isEnquiriesPageOpen()) window.cftMotion.playCards(box, { isFresh });
    renderEnquiryPager(shown.length, pageCount);
  }

  function renderNoEnquiry() {
    const isFirst = desk.log && !desk.log.length && !desk.logError;
    const text = desk.logError
      ? `The enquiries could not be loaded. ${desk.logError}`
      : !desk.log
        ? "Loading the enquiries"
        : isFirst
          ? "Nobody has enquired yet"
          : "Nothing matches this.";
    const hint = [canWriteEnquiries() && "press New enquiry", canSendLinks() && "send an enquiry link to a customer"].filter(Boolean).join(", or ");
    const card = `<div class="eq-card is-link" aria-hidden="true">${window.enquiryArt.clip}<span class="eq-card-foods"><i style="width:80%"></i><i style="width:55%"></i><i style="width:68%"></i></span></div>`;
    return `<div class="eq-nothing">${isFirst ? card : ""}<strong>${escapeHtml(text)}</strong>${isFirst && hint ? `<p>${hint[0].toUpperCase()}${hint.slice(1)}.</p>` : ""}</div>`;
  }

  // "1 to 8 of 14 enquiries" and the round page buttons.
  function renderEnquiryPager(total, pageCount) {
    const page = desk.rowPage;
    document.getElementById("enquiry-pager").classList.toggle("hidden", !total);
    const first = (page - 1) * ENQUIRY_ROWS_PER_PAGE + 1;
    const last = Math.min(total, page * ENQUIRY_ROWS_PER_PAGE);
    const range = pageCount < 2 ? "" : `${first === last ? last : `${first} to ${last}`} of `;
    document.getElementById("enquiry-pager-text").textContent = `${range}${total} ${total === 1 ? "enquiry" : "enquiries"}`;
    renderPageNumbers("enquiry-pager-nav", page, pageCount);
  }

  // Arrows with up to three page numbers between them. One page needs no buttons.
  function renderPageNumbers(navId, page, pageCount) {
    const arrow = (target, label, path) =>
      `<button type="button" data-shop-page="${target}" aria-label="${label}"${target < 1 || target > pageCount ? " disabled" : ""}>${enquiryIcon(`<path d="${path}"/>`)}</button>`;
    const start = Math.max(1, Math.min(page - 1, pageCount - 2));
    const numbers = Array.from({ length: Math.min(3, pageCount) }, (_, i) => start + i)
      .map((target) => `<button type="button" data-shop-page="${target}" aria-label="Page ${target}"${target === page ? ' aria-current="page"' : ""}>${target}</button>`)
      .join("");
    draw(navId, pageCount < 2 ? "" : arrow(page - 1, "Previous page", "m14.5 6-6 6 6 6") + numbers + arrow(page + 1, "Next page", "m9.5 6 6 6-6 6"));
  }

  // The way of a link: sent, opened, filled.
  function renderLinkTrack(link) {
    const steps = [
      ["Sent", "Not sent", link.sent_at],
      ["Opened", "Not opened yet", link.opened_at],
      ["Filled", "Not filled yet", link.used_at],
    ];
    return `<span class="eq-track">${steps
      .map(([done, open, time], i) => `<span class="${time ? "" : "is-open"}${steps[i + 1]?.[2] ? "" : " is-last"}">${time ? `${done}<br>${escapeHtml(recentTime(time))}` : open}</span>`)
      .join("")}</span>`;
  }

  function renderEnquiryRow(entry, isLog) {
    const cell = (label, text, none = "Not yet") =>
      `<span data-label="${label}"${text ? "" : ' class="is-none"'}>${escapeHtml(text || none)}</span>`;
    const link = entry.link || {};
    const cells = isLog
      ? [cell("Sent to", link.sent_at && getLinkTarget(link), "Not sent"), cell("Shop asked", getAskedShop(entry)), renderLinkTrack(link)]
      : [
          cell("Foods", [...entry.foods, ...(entry.removed_foods || [])].join(", ")),
          cell("Shop asked", getAskedShop(entry)),
          cell("Enquired by", describeSource(entry)),
          cell("Received", entry.status === "not_filled" ? "" : recentTime(entry.created_at)),
        ];
    return `
      <button type="button" class="eq-row${isLog ? " is-log" : ""}" data-open-enquiry="${escapeHtml(entry.id)}" data-card="${escapeHtml(entry.id)}" aria-haspopup="dialog">
        <strong><span>${escapeHtml(entry.name)}</span>${isNewEnquiry(entry) ? '<em class="eq-new">New</em>' : ""}</strong>
        ${cells.join("")}
        ${renderStatus(entry)}
        ${enquiryIcon('<path d="m9 6 6 6-6 6"/>')}
      </button>`;
  }

  // --- Going from one place to the other ---
  function showApprovalTab(changes) {
    const filters = { view: "waiting", search: "", from: "all", shop: null, peoplePage: 0, tilePage: 0, showsAllFoods: false };
    Object.assign(desk, { ...filters, tab: "approval", ...changes });
    document.getElementById("enquiry-search").value = "";
    if (!isEnquiriesPageOpen()) document.querySelector('.nav-tab[data-tab="enquiries"]').click();
    renderEnquiriesPage();
  }

  function showInApproval(enquiry) {
    const people = getLine(getShopGroups(getWaiting()), enquiry.shop_number || "");
    const at = Math.max(0, people.findIndex(({ id }) => id === enquiry.id));
    showApprovalTab({ shop: enquiry.shop_number || "", personId: enquiry.id, isPersonOpen: true, peoplePage: Math.floor(at / APPROVAL_PEOPLE_PER_PAGE) });
  }

  // From the bell: the people who asked for one shop, or the person who has it.
  function openShopRequests(shopNumber) {
    const people = getShopPeople(shopNumber);
    const booked = people.find((e) => e.status === "approved");
    const isAsked = people.some((e) => e.status === "waiting");
    showApprovalTab({ shop: isAsked && !booked ? shopNumber || "" : null, personId: "", isPersonOpen: false });
    if (booked) openEnquiryDetails(booked.id);
  }

  function openAskedPerson(id) {
    const enquiry = (state.enquiries || []).find((e) => e.id === id);
    Object.assign(desk, { personId: id, isPersonOpen: true, tilePage: 0, showsAllFoods: false });
    if (enquiry && isNewEnquiry(enquiry)) markEnquirySeen(enquiry);
    else renderEnquiriesPage();
    if (isPhoneView()) document.getElementById("tab-enquiries").scrollIntoView({ block: "start" });
  }

  function initEnquiryDesk(onAction, step) {
    const page = document.getElementById("tab-enquiries");
    const search = document.getElementById("enquiry-search");
    search.addEventListener("input", () => {
      Object.assign(desk, { search: search.value.trim(), peoplePage: 0, rowPage: 1 });
      renderEnquiriesPage();
    });
    const filter = document.getElementById("enquiry-filter");
    const filterButton = document.getElementById("btn-enquiry-filter");
    filterButton.addEventListener("click", () => setDeskFilterOpen(filterButton.getAttribute("aria-expanded") !== "true"));
    filter.addEventListener("change", ({ target }) => {
      const isFrom = target.name === "desk-from";
      Object.assign(desk, { [isFrom ? "from" : "status"]: target.value, peoplePage: 0, rowPage: 1 });
      if (isFrom) desk.isLinkLog = target.value === "link";
      renderEnquiriesPage();
    });
    filter.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      setDeskFilterOpen(false);
      filterButton.focus();
    });
    // The menu is drawn again after a choice, so the clicked part may be gone from the page.
    document.addEventListener("click", (e) => {
      if (e.target.isConnected && !filter.contains(e.target)) setDeskFilterOpen(false);
    });
    document.getElementById("enquiry-tabs").addEventListener("keydown", (e) => {
      if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
      const other = document.querySelector('[data-desk-tab][aria-selected="false"]');
      other.click();
      other.focus();
    });
    initShopPager("enquiry-pager", "tab-enquiries", (rowPage) => {
      desk.rowPage = rowPage;
      renderEnquiriesPage();
    });
    const onClick = (e) => {
      if (onAction(e)) return;
      const button = e.target.closest("button");
      if (!button) return;
      const { deskTab, deskView, deskShowAll, askPerson, comparePerson, openEnquiry, askShop, lineShop, giveShop, foodToggle } = button.dataset;
      if (openEnquiry) return void openEnquiryDetails(openEnquiry);
      if (askPerson) return void openAskedPerson(askPerson);
      if (comparePerson) return void showInApproval(findEnquiry(comparePerson));
      if (askShop !== undefined) return void openEnquiryWindow(null, askShop || null);
      const enquiry = (state.enquiries || []).find((p) => p.id === desk.personId);
      if (deskTab) Object.assign(desk, { tab: deskTab, isPersonOpen: false });
      else if (lineShop !== undefined) Object.assign(desk, { shop: lineShop, streetShop: lineShop, search: "", from: "all", personId: "", peoplePage: 0, isPersonOpen: false });
      else if (deskView) Object.assign(desk, { view: deskView, shop: null, personId: "", peoplePage: 0, isPersonOpen: false });
      else if (deskShowAll) Object.assign(desk, { from: "all", status: "all", isLinkLog: false, peoplePage: 0, rowPage: 1 });
      else if (button.dataset.deskBack) desk.isPersonOpen = false;
      else if (button.dataset.allFoods) desk.showsAllFoods = !desk.showsAllFoods;
      else if (giveShop) chosenShops.set(desk.personId, giveShop);
      else if (foodToggle && enquiry) toggleFood(enquiry, foodToggle);
      else if (button.dataset.removeSold && enquiry) getApproval(enquiry).sold.forEach((food) => toggleFood(enquiry, food));
      desk.peoplePage += step(e, "people-page");
      desk.tilePage += step(e, "tile-page");
      desk.streetPage += step(e, "street-page");
      if (lineShop !== undefined) search.value = "";
      renderEnquiriesPage();
    };
    page.addEventListener("click", onClick);
    // The two tabs stand in the top bar, outside the page.
    document.getElementById("enquiry-tabs").addEventListener("click", onClick);
    window.addEventListener("resize", () => isEnquiriesPageOpen() && renderEnquiriesPage());
  }

  // --- The New enquiry window: menu, then the shop and the details ---
  // With "Any shop" this is one row.
  const BOOKING_SHOPS_PER_PAGE = 4;
  const CARD_FOODS = 6;
  const MENU_FOODS_PER_PAGE = 2;
  // Only these have to be filled in. The approver adds everything for the agreement.
  const BOOKING_FIELDS = [
    ["name", "customer name"],
    ["phone", "phone number"],
  ];
  let booking = null;

  const bookingField = (part) => document.getElementById(`enquiry-${part}`);

  // The MD chooses on the Access page which roles can do this.
  function canApproveEnquiries() {
    const perms = getEffectivePermissions();
    return perms.enquiries !== "none" && perms.approve_enquiries === "write";
  }

  function addDays(isoDate, days) {
    return new Date(Date.parse(isoDate) + days * 86400000).toISOString().slice(0, 10);
  }

  function shopNumberKeys(shopNumber) {
    return String(shopNumber || "")
      .toLowerCase()
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
  }

  function isSameShopNumber(a, b) {
    const keys = shopNumberKeys(b);
    return shopNumberKeys(a).some((key) => keys.includes(key));
  }

  function getShopSlot(shopNumber) {
    const matches = (state.shopSlots || []).filter((slot) => isSameShopNumber(slot.shop_number, shopNumber));
    return matches.find((slot) => slot.shop_id) || matches[0] || null;
  }

  // "Shop 3, Shop 4" is "3, 4" in the small number boxes.
  function shortShopNumber(shopNumber) {
    return String(shopNumber || "").replace(/shop\s*/gi, "");
  }

  function countPeople(count) {
    return `${count} ${count === 1 ? "person" : "people"}`;
  }

  // Who uses a food now. "free": nobody. "notice": all its shops are in the notice period.
  // "taken": at least one shop stays longer. `ownId` is the enquiry that is being changed.
  function getMenuUse(food, ownId = booking?.id) {
    const sellers = (state.foodSellers?.[food] || [])
      .filter((seller) => !seller.enquiry_id || seller.enquiry_id !== ownId)
      .map((seller) => ({ ...seller, daysLeft: getDaysUntil(seller.vacates_on) }))
      .sort((a, b) => (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity));
    const isLeaving = (seller) =>
      !seller.enquiry_id && seller.daysLeft !== null && seller.daysLeft <= VACATE_NOTICE_DAYS;
    return { food, sellers, status: !sellers.length ? "free" : sellers.every(isLeaving) ? "notice" : "taken" };
  }

  // Which foods are already here, and from which day the whole menu is free.
  function getMenuAnswer() {
    const checks = enquiryMenu.getFoods().map((food) => getMenuUse(food));
    const sold = checks.filter((check) => check.sellers.length);
    if (!sold.length) return { result: "free", checks, sold };
    if (sold.length < checks.length) return { result: "part", checks, sold };
    const sellers = sold.flatMap((check) => check.sellers);
    const last = sellers.reduce((a, b) => (!b.vacates_on || (a.vacates_on && b.vacates_on > a.vacates_on) ? b : a));
    if (last.enquiry_id || !last.vacates_on) return { result: "booked", checks, sold, last };
    const slot = getShopSlot(last.shop_number);
    const isOpen = slot && !slot.booked_by;
    const inNotice = sold.every((check) => check.status === "notice");
    return {
      result: !inNotice ? "later" : isOpen ? "confirm" : "elsewhere",
      checks,
      sold,
      last,
      from: addDays(last.vacates_on, 1),
      slot: isOpen ? slot : null,
    };
  }

  // Shops that can be given now: the empty ones, then those in their notice period.
  function getAvailableShops() {
    const open = (state.shopSlots || []).filter((slot) => !slot.booked_by);
    const vacating = open.filter((slot) => slot.state === "vacating").sort((a, b) => a.days_left - b.days_left);
    return [...open.filter((slot) => slot.state === "free"), ...vacating];
  }

  function getFirstJoiningDate() {
    const slot = getShopSlot(booking.shop);
    return [getTodayLocalDateStr(), slot?.free_from || "", booking.from || ""].sort().pop();
  }

  function openEnquiryWindow(enquiry = null, shop = null) {
    booking = {
      id: enquiry?.id || null,
      name: enquiry?.name || "",
      shopType: enquiry?.shop_type || null,
      step: 0,
      // A wish. Without one the approver chooses the shop.
      shop: enquiry ? enquiry.shop_number || null : shop,
      from: "",
      page: 0,
      type: "",
      openFood: null,
      foodPage: 0,
      sellerPage: 0,
      isChanged: false,
      // The photo of the menu: { id, url }. The id comes when it is uploaded.
      photo: null,
      isReadingPhoto: false,
    };
    document.getElementById("enquiry-modal-title").textContent = enquiry ? "Change enquiry" : "New enquiry";
    const values = {
      name: enquiry?.name,
      phone: enquiry?.phone,
      email: enquiry?.email,
      "shop-name": enquiry?.shop_name,
    };
    Object.entries(values).forEach(([part, value]) => {
      bookingField(part).value = value ?? "";
    });
    setJoiningDate(enquiry?.joining_date || "");
    document.querySelectorAll("#enquiry-form .is-missing").forEach((field) => field.classList.remove("is-missing"));
    enquiryMenu.reset((enquiry?.foods || []).join(", "));
    if (enquiry?.menu_photo_id) showSavedPhoto(enquiry);
    showNewType(false);
    openModal("enquiry-modal");
    loadFoods().then(() => booking && renderMenuTypes());
    loadEnquiries();
    showBookingStep(enquiry ? 1 : 0);
  }

  function setEnquiryMessage(text) {
    document.getElementById("enquiry-message").textContent = text;
  }

  function showBookingStep(step) {
    booking.step = step;
    setEnquiryMessage("");
    closeJoiningCalendar();
    if (step === 1) keepJoiningDatePossible();
    renderBooking();
    // With a menu chosen, the open food list would cover the answer below it.
    const focusMenu = () => {
      if (!enquiryMenu.getFoods().length) return enquiryMenu.focus();
      return (document.querySelector("#booking-check .booking-sure button") || enquiryMenu).focus();
    };
    const focusAt = [focusMenu, () => bookingField("name").focus()];
    // Phones would open the keyboard at once.
    if (window.innerWidth > 860) focusAt[step]();
    else if (step === 0 && !enquiryMenu.getFoods().length) enquiryMenu.open();
  }

  // The shop may be free later than the chosen day.
  function keepJoiningDatePossible() {
    const chosen = bookingField("joining-date").value;
    if (chosen && chosen < getFirstJoiningDate()) setJoiningDate(getFirstJoiningDate());
  }

  function renderBooking() {
    if (!booking) return;
    const { step } = booking;
    document.querySelectorAll("#enquiry-form [data-booking-step]").forEach((section) => {
      section.classList.toggle("hidden", Number(section.dataset.bookingStep) !== step);
    });
    document.querySelectorAll("#booking-steps li").forEach((item, i) => {
      item.classList.toggle("is-now", i === step);
      item.classList.toggle("is-done", i < step);
      item.toggleAttribute("aria-current", i === step);
    });

    renderBookingCard();
    const answer = getMenuAnswer();
    if (step === 0) {
      renderMenuTypes();
      renderMenuAnswer(answer);
      renderBookingPhoto();
    }
    if (step === 1) renderBookingShops();

    const show = (id, isShown) => document.getElementById(id).classList.toggle("hidden", !isShown);
    const canGoOn = step === 0 && isPhotoList() && !booking.isReadingPhoto;
    document.querySelector("#enquiry-form .eq-actions").classList.toggle("is-empty", step === 0 && !canGoOn);
    show("btn-booking-back", step > 0);
    show("btn-booking-next", canGoOn);
    show("btn-booking-send", step === 1);
    document.getElementById("btn-booking-send").textContent = booking.id ? "Save changes" : "Save enquiry";
  }

  // One food on each line of the large menu card.
  function cardFoods(foods) {
    const shown = foods.slice(0, foods.length > CARD_FOODS ? CARD_FOODS - 1 : CARD_FOODS).map((food) => `<span>${escapeHtml(food)}</span>`);
    if (foods.length > CARD_FOODS) shown.push(`<span>and ${foods.length - CARD_FOODS + 1} more</span>`);
    return shown.join("");
  }

  // The card at the left of the window fills while the form is filled in.
  function renderBookingCard() {
    if (!booking) return;
    const value = (part) => bookingField(part).value.trim();
    const joining = value("joining-date");
    const hasShop = booking.step === 1 || Boolean(booking.shop);
    draw(
      "enquiry-card",
      menuCardHtml({
        name: value("name"),
        place: value("shop-name") || null,
        foods: cardFoods(enquiryMenu.getFoods()),
        shop: hasShop ? booking.shop || "Any shop" : "",
        note: joining ? `Starts ${shortDate(joining)}` : "",
      })
    );
  }

  // The types of menu above the food list. One row; the arrows move it.
  function renderMenuTypes() {
    const types = getFoodCategories();
    if (!types.includes(booking.type)) booking.type = types[0] || "";
    const row = document.getElementById("booking-types");
    const hadFocus = row.contains(document.activeElement);
    row.innerHTML = types
      .map(
        (type) =>
          `<button type="button" data-booking-type="${escapeHtml(type)}" aria-pressed="${type === booking.type}">${escapeHtml(type)}</button>`
      )
      .join("");
    const chosen = row.querySelector('[aria-pressed="true"]');
    if (hadFocus) chosen?.focus({ preventScroll: true });
    // The list is hidden until this call has ended, and a hidden row has no width.
    requestAnimationFrame(() => {
      const from = row.getBoundingClientRect();
      const at = chosen?.getBoundingClientRect();
      if (at?.width && (at.left < from.left || at.right > from.right)) {
        row.scrollLeft += at.left < from.left ? at.left - from.left : at.right - from.right;
      }
      syncTypeArrows();
    });
  }

  function syncTypeArrows() {
    const row = document.getElementById("booking-types");
    const end = row.scrollWidth - row.clientWidth;
    const canGo = { "-1": row.scrollLeft > 1, 1: row.scrollLeft < end - 1 };
    row.classList.toggle("has-before", canGo["-1"]);
    row.classList.toggle("has-after", canGo[1]);
    document.querySelectorAll("[data-type-step]").forEach((arrow) => {
      arrow.disabled = !canGo[arrow.dataset.typeStep];
    });
  }

  // Moves by as many whole types as fit, so the first hidden type comes into view.
  function moveTypes(step) {
    const row = document.getElementById("booking-types");
    const view = row.getBoundingClientRect();
    const spots = [...row.children].map((button) => button.getBoundingClientRect());
    const next =
      step > 0
        ? spots.find((spot) => spot.right > view.right + 1)
        : spots.filter((spot) => spot.left < view.left - 1).pop();
    if (!next) return;
    row.scrollBy({ left: step > 0 ? next.left - view.left : next.right - view.right, behavior: "smooth" });
  }

  function showNewType(isShown) {
    document.getElementById("booking-type-new").classList.toggle("hidden", !isShown);
    document.getElementById("booking-type-row").classList.toggle("hidden", isShown);
    const input = document.getElementById("booking-type-name");
    input.value = "";
    document.getElementById("btn-type-save").disabled = true;
    if (isShown) input.focus();
  }

  async function saveNewType() {
    const button = document.getElementById("btn-type-save");
    const name = document.getElementById("booking-type-name").value.trim();
    if (!name || button.disabled) return;
    button.disabled = true;
    button.textContent = "Saving";
    try {
      const saved = await apiRequest(`${API_BASE}/foods/categories`, {
        method: "POST",
        showLoader: false,
        body: JSON.stringify({ name }),
      });
      if (!getFoodCategories().includes(saved.name)) {
        state.foodCategories = [...getFoodCategories().filter((type) => type !== "Other"), saved.name];
      }
      booking.type = saved.name;
      showNewType(false);
      enquiryMenu.open();
    } catch (err) {
      showToast(err.message, "error");
      button.disabled = false;
    } finally {
      button.textContent = "Save type";
    }
  }

  function countShops(count) {
    return `${count} ${count === 1 ? "shop" : "shops"}`;
  }

  function daysLeftLabel(days) {
    return `${days} ${days === 1 ? "day" : "days"} left`;
  }

  // The line under a food in the list: how many shops use it now.
  function describeMenuUse(food) {
    if (!state.foodSellers) return "";
    const use = getMenuUse(food.name);
    if (use.status === "free") return '<small class="menu-use is-free">Nobody uses it</small>';
    const count = countShops(use.sellers.length);
    const notice =
      use.status === "notice" ? `, ${daysLeftLabel(use.sellers.at(-1).daysLeft)}` : use.sellers.length === 1 ? " uses it" : " use it";
    return `<small class="menu-use is-${use.status}">${count}${notice}</small>`;
  }

  function renderMenuSeller(seller) {
    const isLeaving = !seller.enquiry_id && seller.daysLeft !== null && seller.daysLeft <= VACATE_NOTICE_DAYS;
    const text = seller.enquiry_id
      ? "Booked, not joined yet"
      : seller.vacates_on
        ? `Vacates on ${shortDate(seller.vacates_on)}`
        : "No vacate date";
    return `
      <li>
        <b>${escapeHtml(shortShopNumber(seller.shop_number))}</b>
        <div><strong>${escapeHtml(seller.name)}</strong><small>${escapeHtml(text)}</small></div>
        ${seller.enquiry_id ? "" : `<em class="${isLeaving ? "is-notice" : ""}">${isLeaving ? "In notice period" : "Not in notice period"}</em>`}
        ${seller.enquiry_id || seller.daysLeft === null ? "" : `<span class="booking-days"><b>${seller.daysLeft}</b><small>${seller.daysLeft === 1 ? "day left" : "days left"}</small></span>`}
      </li>`;
  }

  // One food of the menu: how many shops use it. The open one also lists the shops.
  function renderMenuFood(check, isOpen, sellersPerPage) {
    const count = check.sellers.length;
    const text = count
      ? `${countShops(count)} ${count === 1 ? "uses" : "use"} this menu`
      : "No one is using this menu";
    const label = { free: "Can be used", notice: "In notice period", taken: "Already available" }[check.status];
    const page = getPage(check.sellers, booking.sellerPage, sellersPerPage);
    const nav = isOpen ? menuNav("sellerPage", page, "shops") : "";
    const head = `
      <i>${enquiryIcon(count ? SHOP_ICON_PATH : '<path d="m5 13 4.5 4.5L19 7"/>')}</i>
      <span><strong>${escapeHtml(check.food)}</strong><small>${text}</small></span>
      ${nav ? "" : `<em>${label}</em>`}`;
    return `
      <section class="menu-food is-${check.status}">
        ${count ? `<button type="button" data-menu-food="${escapeHtml(check.food)}" aria-expanded="${isOpen}">${head}</button>` : `<div>${head}</div>`}
        ${isOpen && count ? `<ul>${page.shown.map(renderMenuSeller).join("")}</ul>${nav}` : ""}
      </section>`;
  }

  function menuNav(name, { at, pageCount }, noun) {
    if (pageCount < 2) return "";
    const arrow = (step, path, label, isOff) =>
      `<button type="button" data-menu-page="${name}" data-step="${step}" aria-label="${label} ${noun}"${isOff ? " disabled" : ""}>${enquiryIcon(path)}</button>`;
    return `<nav class="line-nav" aria-label="More ${noun}">
      <span>${at + 1} of ${pageCount}</span>
      ${arrow(-1, '<path d="m15 6-6 6 6 6"/>', "Previous", at === 0)}${arrow(1, '<path d="m9 6 6 6-6 6"/>', "Next", at === pageCount - 1)}
    </nav>`;
  }

  // What the user can do with the menu. Only a menu that can be used leads to the shops.
  function getMenuQuestion(answer) {
    const before = answer.slot?.enquiry_count || 0;
    const again = { choice: "again", label: "Choose another menu" };
    const soldNames = answer.sold.map((check) => check.food.toLowerCase()).join(", ");
    return {
      free: () => ({
        title: "This menu can be used in Food Town",
        text: getNoMenuNote(),
        buttons: [{ choice: "free", label: "Next" }],
      }),
      confirm: () => ({
        title: `${answer.slot.shop_number} is available only from ${shortDate(answer.from)}`,
        text: `${before ? `${countPeople(before)} enquired before. ` : ""}Do you want to confirm your enquiry?`,
        buttons: [{ choice: "confirm", label: "Yes, confirm" }, again],
      }),
      elsewhere: () => ({
        title: `This menu can be used from ${shortDate(answer.from)}`,
        text: `${answer.last.shop_number} is already booked for the next person. Do you want another shop?`,
        buttons: [{ choice: "elsewhere", label: "Choose another shop" }, again],
      }),
      later: () => ({
        title: "Already available in Food Town",
        text: `${answer.last.shop_number} stays until ${shortDate(answer.last.vacates_on)}. You can still take the enquiry. It can be approved when the menu is free.`,
        buttons: [
          { choice: "sold", label: "Next" },
          ...(answer.slot ? [{ choice: "wait", label: `Wait for ${answer.slot.shop_number}` }] : []),
          again,
        ],
      }),
      part: () => ({
        title: "You can continue",
        text: `Already available: ${soldNames}. The approver can keep or remove it.`,
        buttons: [
          { choice: "part", label: "Next" },
          { choice: "without", label: `Remove ${answer.sold.length === 1 ? soldNames : "them"}` },
        ],
      }),
      booked: () => ({
        title: "Already available in Food Town",
        text: "You can still take the enquiry. It can be approved when the menu is free.",
        buttons: [{ choice: "sold", label: "Next" }, again],
      }),
    }[answer.result]();
  }

  // --- The photo of the menu: the foods are read from it ---
  // The photo with its foods. While a food is being added, the usual Menu box is there instead.
  function isPhotoList() {
    return Boolean(booking.photo) && !booking.isAddingFood && (booking.isReadingPhoto || enquiryMenu.getFoods().length > 0);
  }

  function renderBookingPhoto() {
    const { photo, isReadingPhoto } = booking;
    const isList = isPhotoList();
    document.querySelector('#enquiry-form [data-booking-step="0"]').classList.toggle("has-photo-list", isList);
    document.getElementById("menu-photo-title").textContent = photo ? "Menu photo added" : "Upload the menu photo";
    document.getElementById("menu-photo-text").textContent =
      booking.photoNote || (photo ? "It is saved with the enquiry" : `Up to ${window.FOODS_PER_PHOTO} foods are read from the photo`);
    document.getElementById("btn-menu-photo").textContent = photo ? "Change photo" : "Choose photo";
    const image = document.getElementById("menu-photo-image");
    image.classList.toggle("hidden", !photo?.url);
    if (photo?.url) image.src = photo.url;
    document.getElementById("menu-photo-reading").classList.toggle("hidden", !isReadingPhoto);
    document.getElementById("btn-menu-photo-change").classList.toggle("hidden", isReadingPhoto);
    document.getElementById("btn-photo-food").classList.toggle("hidden", isReadingPhoto);
    if (!isList) return;
    const more = document.getElementById("menu-photo-more");
    more.classList.toggle("hidden", !booking.photoNote);
    more.textContent = booking.photoNote || "";
    document.getElementById("menu-photo-foods").innerHTML = enquiryMenu
      .getFoods()
      .map(
        (food, i) => `<li><span>${escapeHtml(food)}</span>${getMenuUse(food).sellers.length ? "<em>Already available</em>" : ""}
          <button type="button" data-photo-food="${i}" aria-label="Remove ${escapeHtml(food)}">${enquiryIcon('<path d="M18 6 6 18M6 6l12 12"/>')}</button></li>`
      )
      .join("");
  }

  // The answers of the photo belong to the window that asked for them, also when it was closed in between.
  async function addMenuPhoto(file) {
    const asked = booking;
    let url;
    try {
      url = await window.shrinkMenuPhoto(file);
    } catch (err) {
      setEnquiryMessage(err.message);
      return;
    }
    if (booking !== asked) return;
    const before = asked.photo;
    const typed = enquiryMenu.getFoods().filter((food) => !before?.foods?.includes(food));
    const photo = { url, id: null, foods: [] };
    Object.assign(asked, { photo, isReadingPhoto: true, isAddingFood: false, photoNote: "", isChanged: true });
    enquiryMenu.reset(typed.join(", "));
    setEnquiryMessage("");
    renderBooking();
    try {
      const answer = await apiRequest(`${API_BASE}/enquiries/menu-photo`, {
        method: "POST",
        showLoader: false,
        body: JSON.stringify({ photo: url }),
      });
      if (booking !== asked) return;
      photo.id = answer.photo_id;
      asked.isReadingPhoto = false;
      const known = new Set(typed.map(foodKey));
      photo.foods = (answer.foods || [])
        .map((name) => (state.foods && window.FoodSearch.guess(state.foods, name)?.name) || name)
        .filter((name) => !known.has(foodKey(name)) && known.add(foodKey(name)));
      asked.photoNote = window.describeMissedFoods(answer);
      if (photo.foods.length) enquiryMenu.setFoods([...typed, ...photo.foods]);
      else asked.photoNote = "The foods could not be read. Please choose them below.";
    } catch (err) {
      if (booking !== asked) return;
      Object.assign(asked, { photo: before, isReadingPhoto: false });
      setEnquiryMessage(`The photo was not added. ${err.message}`);
    }
    renderBooking();
    if (!enquiryMenu.getFoods().length) enquiryMenu.focus();
  }

  async function loadMenuPhoto(enquiry) {
    return URL.createObjectURL(await apiRequest(`${API_BASE}/enquiries/${enquiry.id}/menu-photo`, { showLoader: false }));
  }

  async function showSavedPhoto(enquiry) {
    const asked = booking;
    asked.photo = { id: enquiry.menu_photo_id, isSaved: true, foods: [] };
    try {
      const url = await loadMenuPhoto(enquiry);
      // Somebody may have chosen another photo in the meantime.
      if (asked.photo.isSaved) asked.photo.url = url;
      if (booking === asked) renderBooking();
    } catch {
      // The foods are there without the photo too.
    }
  }

  async function openPersonPhoto(enquiry) {
    const url = await loadMenuPhoto(enquiry);
    document.getElementById("photo-title").textContent = `Menu of ${enquiry.name}`;
    document.getElementById("photo-large").src = url;
    openModal("photo-modal");
  }

  function initBookingPhoto() {
    const file = document.getElementById("menu-photo-file");
    ["btn-menu-photo", "btn-menu-photo-change"].forEach((id) => {
      document.getElementById(id).addEventListener("click", () => file.click());
    });
    file.addEventListener("change", () => {
      const [photo] = file.files;
      file.value = "";
      if (photo && booking) addMenuPhoto(photo);
    });
    document.getElementById("btn-photo-food").addEventListener("click", () => {
      booking.isAddingFood = true;
      renderBooking();
      enquiryMenu.focus();
      enquiryMenu.open();
    });
    document.getElementById("menu-photo-foods").addEventListener("click", (e) => {
      const button = e.target.closest("[data-photo-food]");
      if (!button) return;
      const foods = enquiryMenu.getFoods();
      foods.splice(Number(button.dataset.photoFood), 1);
      enquiryMenu.setFoods(foods);
    });
  }

  // --- Generate enquiry link: the customer fills in the form themselves. One link takes one enquiry. ---
  const LINKS_PER_PAGE = 4;
  const LINK_STATES = { filled: "Filled", opened: "Opened", sent: "Sent", not_sent: "Not sent", expired: "Expired" };
  const sentLinks = { list: null, page: 0, error: "" };
  const linkMessage = (text) => {
    document.getElementById("link-message").textContent = text;
  };

  // The form lies beside this page. On a test computer that can be in a folder, such as /CFT-Frontend/.
  const linksUrl = (path = "") =>
    `${API_BASE}/enquiry-links${path}?folder=${encodeURIComponent(new URL(".", window.location.href).pathname)}`;

  async function loadSentLinks() {
    try {
      sentLinks.list = await apiRequest(linksUrl(), { showLoader: false });
      sentLinks.error = "";
    } catch (err) {
      sentLinks.error = err.message;
    }
    renderSentLinks();
  }

  // Links from a test website lead to that computer, which no customer can open.
  function renderLinkTestNote() {
    const isLocal = (host) => ["localhost", "127.0.0.1"].includes(host);
    const [link] = sentLinks.list || [];
    const note = document.getElementById("link-test-note");
    note.classList.toggle("hidden", !isLocal(window.location.hostname));
    note.textContent = `This is the test website. The link opens only on this computer${link && !isLocal(new URL(link.url).hostname) ? " and on phones in the same Wi-Fi" : ""}.`;
  }

  function renderSentLinks() {
    const links = sentLinks.list || [];
    renderLinkTestNote();
    const page = getPage(links, sentLinks.page, LINKS_PER_PAGE);
    sentLinks.page = page.at;
    const again = (link) => {
      if (link.state === "filled" || !canSendLinks()) return "";
      return `<button type="button" class="mail-btn mail-btn--small" data-link-again="${escapeHtml(link.id)}">${SEND_BTN_ICON}<span class="mail-btn-label" aria-live="polite">Send again</span></button>`;
    };
    document.getElementById("sent-links").classList.toggle("hidden", !links.length && !sentLinks.error);
    document.getElementById("sent-links-list").innerHTML = sentLinks.error
      ? `<li><p>The sent links could not be loaded. ${escapeHtml(sentLinks.error)}</p></li>`
      : page.shown
          .map((link) => {
            const problem = link.mail_error ? "The mail was not sent" : link.state === "expired" ? `Expired on ${shortDate(link.last_day)}` : link.state === "not_sent" ? "Not sent" : "";
            const where = problem || (link.state === "filled" ? getLinkTarget(link) : `Works until ${shortDate(link.last_day)}`);
            const times = { sent_at: link.sent_at, opened_at: link.opened_at, used_at: link.used_at };
            // The list may say only how far a link has come.
            const hasTimes = link.sent_at !== undefined && (link.opened_at || !["opened", "filled"].includes(link.state));
            const track = hasTimes && (link.used_at || link.state !== "filled") ? renderLinkTrack(times) : `<small>${LINK_STATES[link.state]}</small>`;
            return `<li><div><strong>${escapeHtml(link.name)}</strong><small>${escapeHtml(where)}</small>${again(link)}</div>${track}</li>`;
          })
          .join("");
    document.getElementById("sent-links-nav").innerHTML = lineNav("links-page", page, "links");
  }

  function openLinkWindow() {
    document.getElementById("link-form").reset();
    linkMessage("");
    Object.assign(sentLinks, { page: 0 });
    renderSentLinks();
    openModal("link-modal");
    document.getElementById("link-name").focus();
    getMailReady();
    loadSentLinks();
  }

  function sendLink(path, customer = {}) {
    return apiRequest(linksUrl(path), { method: "POST", showLoader: false, body: JSON.stringify(customer) });
  }

  // The number as WhatsApp needs it, with the country code. Ten digits are an Indian mobile number.
  function getWhatsAppNumber(phone) {
    const isForeign = /^\s*(\+|00)/.test(phone);
    const digits = phone.replace(/\D/g, "").replace(/^0+/, "");
    if (!isForeign && digits.length === 10) return /^[6-9]/.test(digits) ? `91${digits}` : "";
    return digits.length >= 11 && digits.length <= 15 ? digits : "";
  }

  // The tab has to open with the click, because browsers block a tab that opens later.
  function openWhatsAppTab() {
    const tab = window.open("about:blank", "_blank");
    if (!tab) throw new Error("Your browser did not open WhatsApp. Please allow pop-ups for this website.");
    tab.document.title = "WhatsApp";
    tab.document.body.textContent = "WhatsApp opens in a moment.";
    return tab;
  }

  // The chat opens with the text ready. Without a number the staff choose the chat.
  function showWhatsAppChat(tab, link) {
    tab.opener = null;
    tab.location.href = `https://wa.me/${getWhatsAppNumber(link.phone || "")}?text=${encodeURIComponent(link.whatsapp_text)}`;
  }

  // The first links did not save the way. They went by mail, or without a mail ID on WhatsApp.
  const usesWhatsApp = ({ email, send_by: way }) => way === "whatsapp" || !email;

  // Where the link went, for the lists.
  const getLinkTarget = (link) => (usesWhatsApp(link) ? `WhatsApp ${link.phone || ""}`.trim() : link.email);

  // Runs one of the buttons, and nothing else can be pressed until it has ended.
  async function runLink(task) {
    const win = document.getElementById("link-win");
    if (win.inert) return;
    win.inert = true;
    linkMessage("");
    try {
      await task();
    } catch (err) {
      linkMessage(err.message);
    }
    win.inert = false;
    await Promise.all([loadSentLinks(), loadEnquiryLog()]);
  }

  // The mail goes out, or the WhatsApp chat opens. A failed mail shows its reason, and the button comes back.
  async function deliverLink(btn, customer, request) {
    const tab = usesWhatsApp(customer) ? openWhatsAppTab() : null;
    const label = btn.querySelector(".mail-btn-label").textContent;
    setMailButton(btn, "sending", "Sending");
    try {
      const link = await waitForMail(request()).catch((err) => {
        tab?.close();
        throw err;
      });
      if (tab) showWhatsAppChat(tab, link);
      if (link.mail_error) throw new Error(`The mail to ${link.name} was not sent. ${link.mail_error}`);
      setMailButton(btn, "sent", tab ? "Opened" : "Mail sent");
      await new Promise((resolve) => setTimeout(resolve, MAIL_SENT_MS));
    } finally {
      setMailButton(btn, "", label);
    }
  }

  function initLinkWindow() {
    const form = document.getElementById("link-form");
    const name = document.getElementById("link-name");
    const email = document.getElementById("link-email");
    const phone = document.getElementById("link-phone");
    const button = document.getElementById("btn-link-send");
    const read = () => {
      const stop = (field, text) => {
        linkMessage(text);
        field.focus();
        return null;
      };
      const way = form.elements.send_by.value;
      const customer = { name: name.value.trim(), email: email.value.trim() || null, phone: phone.value.trim() || null, send_by: way };
      if (!customer.name) return stop(name, "Please type the customer name.");
      if (way === "whatsapp" && !customer.phone) return stop(phone, "Please type the mobile number.");
      if (way === "mail" && !customer.email) return stop(email, "Please type the mail ID.");
      if (customer.email && !email.checkValidity()) return stop(email, "Please check the mail ID.");
      if (customer.phone && !getWhatsAppNumber(customer.phone)) return stop(phone, "Please check the mobile number.");
      return customer;
    };
    document.getElementById("btn-enquiry-link").addEventListener("click", openLinkWindow);
    button.innerHTML = `${SEND_BTN_ICON}<span class="mail-btn-label" aria-live="polite">Generate and send</span>`;
    form.addEventListener("input", () => linkMessage(""));
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const customer = read();
      if (!customer) return;
      runLink(async () => {
        await deliverLink(button, customer, () => sendLink("", customer));
        form.reset();
      });
    });
    document.getElementById("sent-links").addEventListener("click", (e) => {
      const arrow = e.target.closest("[data-links-page]");
      if (arrow) {
        sentLinks.page += Number(arrow.dataset.linksPage);
        renderSentLinks();
      }
      const again = e.target.closest("[data-link-again]");
      const link = again && sentLinks.list.find(({ id }) => id === again.dataset.linkAgain);
      if (link) runLink(() => deliverLink(again, link, () => sendLink(`/${link.id}/send`)));
    });
  }

  // Shops without a saved menu could be selling the food too.
  function getNoMenuNote() {
    const count = (state.shops || []).filter(
      (shop) => (shop.agreement_status || "Active") === "Active" && !(shop.menu_highlights || "").trim()
    ).length;
    return count ? `${countShops(count)} ${count === 1 ? "has" : "have"} no menu saved, so please check ${count === 1 ? "it" : "them"} too.` : "";
  }

  function renderMenuAnswer(answer) {
    const box = document.getElementById("booking-check");
    if (!answer.checks.length) {
      box.innerHTML = "";
      return;
    }
    if (!state.foodSellers) {
      box.innerHTML = state.isEnquiryLoadFailed
        ? `<div class="booking-sure"><strong>The shops could not be checked</strong>
          <p>Please start the backend again.</p>
          <div><button type="button" class="is-main" data-booking-answer="retry">Try again</button></div></div>`
        : '<p class="booking-wait">Checking the shops</p>';
      return;
    }
    // The used foods first: they are what the person has to know.
    const checks = [...answer.checks].sort((a, b) => (b.sellers.length > 0) - (a.sellers.length > 0));
    const page = getPage(checks, booking.foodPage, MENU_FOODS_PER_PAGE);
    booking.foodPage = page.at;
    const open = page.shown.find((check) => check.food === booking.openFood) || page.shown.find((check) => check.sellers.length);
    // As many shops as the window can show without scrolling.
    const getRoom = (check) => (answer.checks.length > 1 ? 1 : check.sellers.length > 3 ? 2 : 3);
    const foods = page.shown.map((check) => renderMenuFood(check, check === open, getRoom(check)));
    const ask = getMenuQuestion(answer);
    box.innerHTML = `${foods.join("")}
      <div class="booking-sure">
        ${menuNav("foodPage", page, "foods")}
        <strong>${escapeHtml(ask.title)}</strong>
        ${ask.text ? `<p>${escapeHtml(ask.text)}</p>` : ""}
        <div>${ask.buttons
          .map(({ choice, label }, i) => `<button type="button"${i ? "" : ' class="is-main"'} data-booking-answer="${choice}">${escapeHtml(label)}</button>`)
          .join("")}</div>
      </div>`;
  }

  function answerMenuQuestion(choice) {
    const answer = getMenuAnswer();
    if (choice === "retry") {
      loadEnquiries();
    } else if (choice === "again") {
      enquiryMenu.setFoods([]);
      enquiryMenu.focus();
    } else if (choice === "confirm" || choice === "wait") {
      booking.from = answer.from;
      booking.shop = answer.slot.shop_number;
      showBookingStep(1);
    } else {
      if (choice === "without") {
        enquiryMenu.setFoods(answer.checks.filter((check) => !check.sellers.length).map((check) => check.food));
      }
      // A sold menu does not decide the joining date: the enquiry is taken for any shop.
      goToShops(choice === "sold" ? "" : answer.from || "");
    }
  }

  function goToShops(from) {
    booking.from = from;
    showBookingStep(1);
  }

  function describeSlot(slot) {
    return slot.free_from ? `From ${shortDate(slot.free_from).replace(/ \d{4}$/, "")}` : "Empty now";
  }

  function renderBookingShops() {
    const shops = getAvailableShops();
    // The wish of before stays, also when that shop is not free soon.
    const chosen = getShopSlot(booking.shop);
    if (chosen && !shops.some((slot) => slot.shop_number === chosen.shop_number)) shops.unshift(chosen);
    const page = getPage(shops, booking.page, BOOKING_SHOPS_PER_PAGE);
    booking.page = page.at;
    const tile = (value, name, text, art, isChosen) =>
      `<button type="button" role="radio" aria-checked="${isChosen}" data-booking-shop="${escapeHtml(value)}">${art}<strong>${escapeHtml(name)}</strong><small>${escapeHtml(text)}</small></button>`;
    const { mark } = window.enquiryArt;
    draw(
      "booking-shops",
      tile("", "Any shop", shops.length ? "No wish" : "No shop is free now", mark("", true), !chosen) +
        page.shown.map((slot) => tile(slot.shop_number, slot.shop_number, describeSlot(slot), mark(slot.shop_number, slot.state !== "free"), slot === chosen)).join("")
    );
    document.getElementById("booking-shops-nav").innerHTML =
      page.pageCount > 1 ? lineArrows("booking-page", page.at, page.pageCount, "shops") : "";
  }

  // Arrow buttons for the lists of the enquiry windows.
  function lineArrows(name, page, pageCount, noun) {
    const arrow = (step, label, path, isOff) =>
      `<button type="button" data-${name}="${step}" aria-label="${label} ${noun}"${isOff ? " disabled" : ""}>${enquiryIcon(path)}</button>`;
    return `${arrow(-1, "Previous", '<path d="m15 6-6 6 6 6"/>', page === 0)}${arrow(1, "Next", '<path d="m9 6 6 6-6 6"/>', page >= pageCount - 1)}`;
  }

  // --- Joining date: days before the shop is free cannot be chosen ---
  function setJoiningDate(isoDate) {
    bookingField("joining-date").value = isoDate;
    const button = document.getElementById("btn-joining-date");
    button.querySelector("span").textContent = isoDate ? shortDate(isoDate) : "Not chosen";
    button.classList.toggle("is-empty", !isoDate);
  }

  function closeJoiningCalendar() {
    document.getElementById("joining-calendar").classList.add("hidden");
    document.getElementById("btn-joining-date").setAttribute("aria-expanded", "false");
  }

  function openJoiningCalendar() {
    booking.month = (bookingField("joining-date").value || getFirstJoiningDate()).slice(0, 7);
    renderJoiningCalendar();
    document.getElementById("joining-calendar").classList.remove("hidden");
    document.getElementById("btn-joining-date").setAttribute("aria-expanded", "true");
    document.querySelector("#joining-calendar [data-joining-day]:not(:disabled)")?.focus();
  }

  function renderJoiningCalendar() {
    const first = getFirstJoiningDate();
    const chosen = bookingField("joining-date").value;
    const [year, month] = booking.month.split("-").map(Number);
    const dayCount = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const blanks = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
    const days = Array.from({ length: dayCount }, (_, i) => {
      const iso = `${booking.month}-${String(i + 1).padStart(2, "0")}`;
      return `<button type="button" data-joining-day="${iso}" aria-label="${shortDate(iso)}"${iso === chosen ? ' aria-pressed="true"' : ""}${iso < first ? " disabled" : ""}>${i + 1}</button>`;
    });
    document.getElementById("joining-calendar").innerHTML = `
      <header>
        <strong>${escapeHtml(graphMonthName(booking.month, { month: "long", year: "numeric" }))}</strong>
        ${lineArrows("joining-month", booking.month <= first.slice(0, 7) ? 0 : 1, 3, "month")}
      </header>
      <div>${["M", "T", "W", "T", "F", "S", "S"].map((day) => `<i>${day}</i>`).join("")}${"<span></span>".repeat(blanks)}${days.join("")}</div>
      ${chosen ? '<button type="button" class="booking-no-date" data-joining-day="">No date yet</button>' : ""}`;
  }

  // --- Saving ---
  function hasEnquiryChanges() {
    return Boolean(booking && (booking.isChanged || (!booking.id && enquiryMenu.getFoods().length)));
  }

  function attemptCloseEnquiryModal() {
    if (!document.getElementById("joining-calendar").classList.contains("hidden")) {
      closeJoiningCalendar();
      return;
    }
    if (hasEnquiryChanges()) {
      state.unsavedGuardContext = "enquiry";
      openModal("unsaved-changes-modal");
      return;
    }
    closeModal("enquiry-modal");
  }

  // The active shop, or approved person, that has this shop name on the joining date.
  function getEnquiryNameUser(shopName, joiningDate) {
    const key = shopName.toLowerCase().replace(/\s+/g, " ");
    if (!key) return null;
    const isSame = (other) => String(other || "").trim().toLowerCase().replace(/\s+/g, " ") === key;
    const slot = (state.shopSlots || []).find((s) => s.shop_id && isSame(s.shop_name) && s.vacates_on >= joiningDate);
    const person = (state.enquiries || []).find(
      (e) => e.status === "approved" && e.id !== booking.id && isSame(e.shop_name)
    );
    return slot?.shop_number || person?.shop_number || null;
  }

  // Shows the first step that is not finished, and says what is missing there.
  function checkEnquiryForm() {
    const stopAt = (step, message) => {
      if (booking.step !== step) showBookingStep(step);
      setEnquiryMessage(message);
      return false;
    };
    if (!enquiryMenu.finishTyped()) return false;
    if (!enquiryMenu.getFoods().length) return stopAt(0, "Please choose the menu first.");
    if (booking.isReadingPhoto) return stopAt(0, "The menu photo is still being read.");
    const missing = BOOKING_FIELDS.filter(([part]) => {
      const isMissing = !bookingField(part).value.trim();
      bookingField(part).closest(".shop-win-field").classList.toggle("is-missing", isMissing);
      return isMissing;
    }).map(([, label]) => label);
    if (missing.length) return stopAt(1, `Please fill in: ${missing.join(" and ")}.`);
    if (!bookingField("email").checkValidity()) {
      bookingField("email").closest(".shop-win-field").classList.add("is-missing");
      return stopAt(1, "Please check the mail ID.");
    }
    const user = getEnquiryNameUser(bookingField("shop-name").value.trim(), bookingField("joining-date").value || getFirstJoiningDate());
    if (user) {
      bookingField("shop-name").closest(".shop-win-field").classList.add("is-missing");
      return stopAt(1, `${user} is already using this name. Please choose another name.`);
    }
    return true;
  }

  // The person waits now. They are approved in the Approval tab.
  async function saveEnquiry() {
    if (!checkEnquiryForm()) return;
    const value = (part) => bookingField(part).value.trim();
    const body = {
      name: value("name"),
      phone: value("phone"),
      email: value("email") || null,
      shop_type: booking.shopType,
      foods: enquiryMenu.getFoods(),
      shop_number: booking.shop,
      shop_name: value("shop-name") || null,
      joining_date: value("joining-date") || null,
      // A photo that is already saved with the enquiry stays without being sent again.
      menu_photo_id: booking.photo?.isSaved ? null : booking.photo?.id || null,
    };
    const isNew = !booking.id;
    window.cftSaving.show("enquiry", {
      name: body.name,
      label: "Shop asked",
      value: body.shop_number || "Any shop",
      art: { name: body.name, foods: body.foods },
    });
    let saved;
    try {
      saved = await (isNew ? postEnquiry("", body) : sendEnquiry("PUT", `/${booking.id}`, body));
    } catch (err) {
      window.cftSaving.fail();
      setEnquiryMessage(err.message);
      loadEnquiries();
      return;
    }
    booking = null;
    closeModal("enquiry-modal");
    // The new card waits until the pop-up is gone, and then drops in before their eyes.
    if (isNew && saved?.id && isEnquiriesPageOpen()) desk.heldId = saved.id;
    const loaded = loadEnquiries().then(loadEnquiryLog);
    await window.cftSaving.done();
    await loaded;
    showArrival();
  }

  // The cards make room, the new one drops into its place, and the person walks into the line of the shop.
  function showArrival() {
    const id = desk.heldId;
    if (!id) return;
    const cards = () => [...document.querySelectorAll("#enquiry-rows [data-card]")];
    const places = new Map(cards().map((card) => [card.dataset.card, card.getBoundingClientRect()]));
    desk.heldId = "";
    const box = document.getElementById("enquiry-rows");
    (box.playedCards ||= new Set()).add(id);
    renderEnquiriesPage();
    if (!isEnquiriesPageOpen()) return;
    const easing = "cubic-bezier(0.3, 0.1, 0.1, 1)";
    cards().forEach((card) => {
      if (card.dataset.card === id) {
        const isCard = card.classList.contains("eq-card");
        card.animate(
          [
            { opacity: 0, transform: isCard ? "translateY(-46px) rotate(-3deg)" : "translateY(-20px)" },
            { opacity: 1, transform: isCard ? "translateY(4px) rotate(0.6deg)" : "none", offset: 0.7 },
            { opacity: 1, transform: "none" },
          ],
          { duration: 620, delay: 240, easing, fill: "backwards" }
        );
        return;
      }
      const before = places.get(card.dataset.card);
      if (!before) return;
      const now = card.getBoundingClientRect();
      const [x, y] = [before.left - now.left, before.top - now.top];
      if (x || y) card.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }], { duration: 460, easing });
    });
    const walker = document.querySelector(`#enquiry-shops [data-in-line="${CSS.escape(id)}"]`);
    if (!walker) return;
    const steps = Array.from({ length: 9 }, (_, i) => ({
      opacity: Math.min(1, i / 2),
      transform: `translate(${64 * (1 - i / 8)}px, ${i % 2 ? -4 : 0}px)`,
    }));
    walker.animate(steps, { duration: 900, delay: 420, fill: "backwards" });
  }

  function sendEnquiry(method, path, body = {}) {
    return apiRequest(`${API_BASE}/enquiries${path}`, {
      method,
      showLoader: false,
      body: JSON.stringify(body),
    });
  }

  function postEnquiry(path, body = {}) {
    return sendEnquiry("POST", path, body);
  }

  // Enquiries from before the three steps have no shop. When one of them was approved, the shop is added by hand.
  function openShopFormForEnquiry(enquiry) {
    openShopEditForm(null);
    state.joiningEnquiryId = enquiry.id;
    document.getElementById("shop-owner-name").value = enquiry.name;
    document.getElementById("shop-contact").value = enquiry.phone || "";
    document.getElementById("shop-email").value = enquiry.email || "";
    shopMenu.reset(enquiry.foods.join(", "));
    renderShopPreview();
  }

  // --- Approving and rejecting ---
  // The pop-up shows the saving. The window with the form stays open behind it when it did not work.
  async function runDecision(enquiry, action, saving, windowId, request, onError) {
    const isReject = action === "reject";
    window.cftSaving.show(isReject ? "rejection" : "approval", { name: enquiry.name, ...saving });
    let decided;
    try {
      decided = await request();
    } catch (err) {
      window.cftSaving.fail();
      onError(err.message);
      loadEnquiries();
      return null;
    }
    closeModal(windowId);
    // A person who joins today has a shop now.
    const loaded = Promise.all([decided.status === "joined" ? loadShops().catch(() => {}) : null, loadEnquiries()]);
    await window.cftSaving.done();
    const { name, mail_error: mailError } = decided;
    if (mailError) showToast(`${name} is ${isReject ? "rejected" : "approved"}, but the mail was not sent. ${mailError}`, "error");
    await loaded;
    return decided;
  }

  // --- The last step of the approval: the details for the agreement and the rent. They go into the shop. ---
  let termsEnquiryId = null;

  const getTermsEnquiry = () => (state.enquiries || []).find((p) => p.id === termsEnquiryId);

  function resetTerms() {
    termsEnquiryId = null;
    document.getElementById("terms-form").reset();
  }

  function openTerms(enquiry) {
    const form = document.getElementById("terms-form");
    const { slot, joinsOn } = getApproval(enquiry);
    if (!slot) return;
    const field = form.elements;
    // Everything that was typed stays when the window was closed only to change the shop.
    if (termsEnquiryId !== enquiry.id) {
      form.reset();
      termsEnquiryId = enquiry.id;
      Object.entries({
        joining_date: joinsOn,
        shop_name: enquiry.shop_name,
        title: enquiry.title,
        relation: enquiry.relation,
        guardian_name: enquiry.guardian_name,
        owner_id_proof: enquiry.owner_id_proof,
        pan_number: enquiry.pan_number,
        address: enquiry.address,
        rent: enquiry.rent,
      }).forEach(([name, value]) => {
        field[name].value = value ?? "";
      });
    }
    // The rent of the present owner is a start for the new one.
    if (!field.rent.value) field.rent.value = slot.rent || "";
    field.joining_date.min = [getTodayLocalDateStr(), slot.free_from || ""].sort().pop();
    if (field.joining_date.value < field.joining_date.min) field.joining_date.value = field.joining_date.min;
    field.email.closest(".shop-win-field").classList.toggle("hidden", Boolean(enquiry.email));
    if (enquiry.email) field.email.value = "";
    form.querySelectorAll(".is-missing").forEach((box) => box.classList.remove("is-missing"));
    renderAadhaarWarning(field.owner_id_proof, enquiry.owner_id_proof || "");
    setTermsMessage("");
    document.getElementById("terms-title").textContent = `Approve ${enquiry.name}`;
    document.getElementById("terms-for").textContent = `${slot.shop_number} for ${enquiry.name}`;
    renderTermsShop();
    const others = getLine(getShopGroups(getWaiting()), slot.shop_number).filter(({ id }) => id !== enquiry.id).length;
    document.getElementById("terms-others").textContent = others
      ? `${others} more ${others === 1 ? "person" : "people"} asked for ${slot.shop_number} and ${others === 1 ? "keeps" : "keep"} waiting.`
      : "";
    document.getElementById("terms-menu").textContent = getKeptFoods(enquiry).join(", ");
    const { sold } = getApproval(enquiry);
    const soldText = describeSold(sold);
    document.getElementById("terms-sold").textContent = soldText && `${soldText} ${sold.length > 1 ? "They stay" : "It stays"} in the menu.`;
    document.getElementById("terms-sold").classList.toggle("hidden", !soldText);
    document.getElementById("terms-mail").textContent = enquiry.email
      ? `${enquiry.name} gets the approval mail with the agreement.`
      : "Without a mail ID no mail is sent. You can send the details on WhatsApp after the approval.";
    openModal("terms-modal");
    if (window.innerWidth > 860) (["shop_name", "title", "advance"].map((name) => field[name]).find((box) => !box.value) || field.advance).focus();
  }

  // The shop at the left gets its name board while the name is typed.
  function renderTermsShop() {
    const enquiry = getTermsEnquiry();
    if (!enquiry) return;
    const name = document.getElementById("terms-form").elements.shop_name.value.trim();
    draw("terms-shop", window.enquiryArt.stall(name || getApproval(enquiry).slot?.shop_number, true));
  }

  function setTermsMessage(text) {
    document.getElementById("terms-message").textContent = text;
  }

  // What is typed in the form, or null when something is missing or wrong.
  function readTerms(enquiry) {
    const inputs = [...document.querySelectorAll("#terms-form :is(input, select)")].filter((input) => !input.closest(".hidden"));
    const isOptional = (input) => input.name === "email";
    const check = (input) => {
      const value = input.value.trim();
      if (!value) return isOptional(input) && !input.validity.badInput ? "" : "Please fill in the marked boxes. For an amount, type 0 if there is none.";
      if (input.name === "owner_id_proof") return getAadhaarError(value, enquiry.owner_id_proof);
      if (input.name === "pan_number" && value !== enquiry.pan_number && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(value)) {
        return "The PAN number must have 5 letters, 4 digits and 1 letter, like ABCDE1234F.";
      }
      if (input.checkValidity()) return "";
      if (input.name === "email") return "Please check the mail ID.";
      return input.name === "joining_date" ? `The shop can be used from ${shortDate(input.min)}.` : "Please check the marked numbers.";
    };
    const wrong = inputs.map((input) => ({ input, message: check(input) })).filter(({ message }) => message);
    inputs.forEach((input) =>
      input.closest(".shop-win-field").classList.toggle("is-missing", wrong.some((one) => one.input.closest(".shop-win-field") === input.closest(".shop-win-field")))
    );
    if (wrong.length) {
      setTermsMessage(wrong[0].message);
      wrong[0].input.focus();
      return null;
    }
    return {
      foods: getKeptFoods(enquiry),
      shop_number: getApproval(enquiry).slot?.shop_number || null,
      ...Object.fromEntries(
        inputs.map((input) => [input.name, input.type === "number" ? parseFloat(input.value) : input.value.trim() || null])
      ),
    };
  }

  async function approveEnquiry(enquiry, terms) {
    const approved = await runDecision(
      enquiry,
      "approve",
      { label: "Shop given", value: terms.shop_number, art: { sign: terms.shop_number } },
      "terms-modal",
      () => postEnquiry(`/${enquiry.id}/approve`, terms),
      setTermsMessage
    );
    if (!approved) return;
    resetTerms();
    await offerRentalDetails(approved);
  }

  function initTerms() {
    const form = document.getElementById("terms-form");
    form.addEventListener("input", (e) => {
      const { target } = e;
      target.closest(".shop-win-field").classList.remove("is-missing");
      setTermsMessage("");
      if (target.name === "shop_name") renderTermsShop();
      if (target.name === "owner_id_proof") {
        groupAadhaarDigits(target);
        renderAadhaarWarning(target, getTermsEnquiry()?.owner_id_proof || "");
      }
      if (target.name === "pan_number") {
        const cursor = target.selectionStart;
        target.value = target.value.toUpperCase();
        target.setSelectionRange(cursor, cursor);
      }
      // The usual choice for the title. It can still be changed.
      if (target.name === "title") form.elements.relation.value = { "Mr.": "S/o.", "Mrs.": "W/o.", "Ms.": "D/o." }[target.value] || "";
    });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const enquiry = getTermsEnquiry();
      const terms = enquiry && readTerms(enquiry);
      if (!terms) return;
      approveEnquiry(enquiry, terms);
    });
    document.getElementById("btn-terms-agreement").addEventListener("click", () => {
      const enquiry = getTermsEnquiry();
      const terms = enquiry && readTerms(enquiry);
      if (!terms) return;
      const { shop_name, shop_number } = terms;
      openAgreement({ ...enquiry, shop_name, shop_number }, terms).catch((err) => setTermsMessage(err.message));
    });
  }

  // --- The legal agreement: the same PDF that goes with the approval mail, all pages to scroll through ---
  let agreementUrl = "";
  const STAMP_NOTE = "Scroll down to read it: the top of page 1 is empty for the stamp paper.";

  // Approved people whose agreement can be opened. Older approvals do not have all the details for it.
  function hasAgreement(enquiry) {
    return canApproveEnquiries() && ["approved", "joined"].includes(enquiry.status) && enquiry.advance != null && Boolean(enquiry.pan_number);
  }

  // The first approvals did not save the rental details.
  const canSendDetails = (enquiry) =>
    canApproveEnquiries() && ["approved", "joined"].includes(enquiry.status) && enquiry.advance != null;

  // The WhatsApp chat opens with the rental details. They say that the agreement is in the mail, if it went.
  async function sendRentalDetails(enquiry) {
    if (!getWhatsAppNumber(enquiry.phone || "")) throw new Error(`Please check the phone number of ${enquiry.name}.`);
    const tab = openWhatsAppTab();
    try {
      const message = await postEnquiry(`/${enquiry.id}/rental-details`);
      showWhatsAppChat(tab, message);
      if (!message.is_agreement_mailed) showToast("No agreement was sent by mail, so the message has only the rental details.", "info");
    } catch (err) {
      tab.close();
      throw err;
    }
    await loadEnquiries();
  }

  // After an approval. The staff can also do it later, in the details of the enquiry.
  async function offerRentalDetails(enquiry) {
    if (!canSendDetails(enquiry) || !getWhatsAppNumber(enquiry.phone || "")) return;
    const agreement = enquiry.agreement_sent ? " It says that the agreement is in their mail." : "";
    const text = `WhatsApp opens for ${enquiry.name} on ${enquiry.phone} with the rental details.${agreement} You press Send there.`;
    if (!(await confirmAction(text, "Send the details on WhatsApp?", "Open WhatsApp"))) return;
    await sendRentalDetails(enquiry).catch((err) => showToast(err.message, "error"));
  }

  // Before the approval it needs the rental details from the form. Nothing is saved or sent.
  async function openAgreement(enquiry, terms = null) {
    const pdf = await apiRequest(`${API_BASE}/enquiries/${enquiry.id}/agreement`, {
      method: "POST",
      ...(terms ? { body: JSON.stringify(terms) } : {}),
    });
    const sent = enquiry.agreement_sent ? "It was sent with the approval mail." : "It is not sent yet.";
    const note = `${enquiry.shop_number}, ${enquiry.name}. ${terms ? "It goes with the mail when you approve." : sent} ${STAMP_NOTE}`;
    showAgreement(pdf, enquiry.shop_name, enquiry.shop_number, note);
  }

  // The same file name as in the approval mail.
  const getAgreementFileName = (shopName, shopNumber) =>
    `${["Agreement", shopNumber, shopName].filter(Boolean).join(" - ").replace(/[\\/:*?"<>|]/g, "")}.pdf`;

  function showAgreement(pdf, shopName, shopNumber, note) {
    URL.revokeObjectURL(agreementUrl);
    agreementUrl = URL.createObjectURL(pdf);
    document.getElementById("agreement-title").textContent = `Agreement of ${shopName}`;
    document.getElementById("agreement-note").textContent = note;
    const download = document.getElementById("agreement-download");
    download.href = agreementUrl;
    download.download = getAgreementFileName(shopName, shopNumber);
    const pages = document.getElementById("agreement-pages");
    if (navigator.pdfViewerEnabled === false || matchMedia("(pointer: coarse)").matches) {
      // Phones and tablets cannot show a PDF inside a page, or show only its first page.
      pages.innerHTML = `<a href="${agreementUrl}" target="_blank" rel="noopener">Open the agreement</a>`;
    } else {
      // A new frame every time, because a new address in the old one would count as a step for the Back button.
      pages.innerHTML = `<iframe src="${agreementUrl}#toolbar=0&navpanes=0&view=FitH" title="All pages of the agreement"></iframe>`;
    }
    openModal("agreement-modal");
  }

  // --- Rejecting: the reason goes to the person by mail, and the next one in the line moves up ---
  let rejectEnquiryId = null;

  function openReject(enquiry) {
    const form = document.getElementById("reject-form");
    rejectEnquiryId = enquiry.id;
    form.reset();
    showRejectNote();
    const [shop, note] = describeCard(enquiry, getShopGroups(getWaiting()));
    draw("reject-card", menuCardHtml({ name: enquiry.name, place: enquiry.shop_name, foods: cardFoods(enquiry.foods), shop, note: enquiry.joining_date ? `Wants to start on ${shortDate(enquiry.joining_date)}` : note }));
    document.getElementById("reject-title").textContent = `Reject ${enquiry.name}`;
    openModal("reject-modal");
    form.elements.reason[0].focus();
  }

  const getTickedReasons = (form) => [...form.querySelectorAll('[name="reason"]:checked')].map((box) => box.value);

  function showRejectNote() {
    const form = document.getElementById("reject-form");
    form.elements.note.classList.toggle("hidden", !getTickedReasons(form).includes("other"));
    form.elements.note.classList.remove("is-missing");
    document.getElementById("reject-message").textContent = "";
  }

  function initReject() {
    const form = document.getElementById("reject-form");
    form.addEventListener("change", (e) => {
      if (e.target.name !== "reason") return;
      showRejectNote();
      if (e.target.value === "other" && e.target.checked) form.elements.note.focus();
    });
    form.addEventListener("input", (e) => {
      if (e.target.name !== "note") return;
      e.target.classList.remove("is-missing");
      document.getElementById("reject-message").textContent = "";
    });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const enquiry = findEnquiry(rejectEnquiryId);
      const reasons = getTickedReasons(form);
      const isOther = reasons.includes("other");
      const note = form.elements.note.value.trim();
      const message = !reasons.length ? "Please tick a reason." : isOther && !note ? "Please type the reason." : "";
      document.getElementById("reject-message").textContent = message;
      if (message && isOther) {
        form.elements.note.classList.add("is-missing");
        form.elements.note.focus();
      }
      if (message || !enquiry) return;
      const names = { date: "Joining date", menu: "Menu taken", other: "Other reason" };
      runDecision(
        enquiry,
        "reject",
        { label: "Reason", value: reasons.length > 1 ? `${reasons.length} reasons` : names[reasons[0]], art: { name: enquiry.name, foods: enquiry.foods } },
        "reject-modal",
        () => postEnquiry(`/${enquiry.id}/reject`, { reasons, note: isOther ? note : null }),
        (text) => {
          document.getElementById("reject-message").textContent = text;
        }
      );
    });
  }

  // A mail button in the row of a person. A failed mail shows its reason and the button comes back.
  async function sendEnquiryMail(btn, enquiry, path) {
    const row = btn.closest(".line-buttons");
    row.inert = true;
    const label = btn.querySelector(".mail-btn-label").textContent;
    setMailButton(btn, "sending", "Sending");
    try {
      const sent = await waitForMail(postEnquiry(`/${enquiry.id}/${path}`));
      if (sent.mail_error) throw new Error(sent.mail_error);
      setMailButton(btn, "sent", "Mail sent");
      await new Promise((resolve) => setTimeout(resolve, MAIL_SENT_MS));
    } catch (err) {
      showToast(`The mail to ${enquiry.name} was not sent. ${err.message}`, "error");
    }
    setMailButton(btn, "", label);
    await new Promise((resolve) => setTimeout(resolve, MAIL_OPEN_MS));
    row.inert = false;
    await loadEnquiries();
  }

  // --- The people of a shop ---
  const NOTICE_SHOPS_PER_PAGE = 3;
  const NOTICE_NAMES = 3;
  const NOTICE_QUIET_SHOPS = 14;
  // Foods that the approver took out of a menu: enquiry id -> names. They are saved with the approval.
  const removedFoods = new Map();
  let noticePage = 0;

  // The newest state of an enquiry, also when it is decided and only in the log.
  function findEnquiry(id) {
    const now = (state.enquiries || []).find((p) => p.id === id);
    const logged = (desk.log || []).find((p) => p.id === id);
    return now && logged ? { ...logged, ...now } : now || logged;
  }

  // The approved person first, then the waiting people in the order in which they asked.
  function getShopPeople(shopNumber, branch = null) {
    return [...(state.enquiries || []), ...(state.unsentRejections || [])]
      .filter((e) => !branch || e.branch?.id === branch.id)
      .filter((e) => (shopNumber ? isSameShopNumber(e.shop_number, shopNumber) : !e.shop_number))
      .sort((a, b) => (b.status === "approved") - (a.status === "approved"));
  }

  function lineMailButton(action, enquiry, label, isMain = false, icon = MAIL_BTN_ICON) {
    return `<button type="button" class="mail-btn mail-btn--small${isMain ? " mail-btn--main" : ""}" data-line-action="${action}" data-id="${escapeHtml(enquiry.id)}">${icon}<span class="mail-btn-label" aria-live="polite">${label}</span></button>`;
  }

  function lineButton(action, enquiry, label, isMain = false) {
    return `<button type="button" data-line-action="${action}" data-id="${escapeHtml(enquiry.id)}"${isMain ? ' class="is-main"' : ""}>${label}</button>`;
  }

  function getKeptFoods(enquiry) {
    const removed = removedFoods.get(enquiry.id) || [];
    return enquiry.foods.filter((food) => !removed.includes(food));
  }

  function toggleFood(enquiry, food) {
    const removed = removedFoods.get(enquiry.id) || [];
    removedFoods.set(enquiry.id, removed.includes(food) ? removed.filter((name) => name !== food) : [...removed, food]);
  }

  function describeRejection(enquiry) {
    const texts = {
      date: "The joining date is not available",
      menu: "The menu is already taken",
      other: enquiry.reject_note?.replace(/\.$/, ""),
      given: `${enquiry.shop_number} was given to another person`,
    };
    const reasons = (enquiry.reject_reasons || []).map((reason) => texts[reason]).filter(Boolean);
    return `${reasons.length > 1 ? "Reasons" : "Reason"}: ${reasons.join(". ") || "Not saved"}.`;
  }

  function getPage(list, page, perPage) {
    const pageCount = Math.max(1, Math.ceil(list.length / perPage));
    const at = Math.max(0, Math.min(page, pageCount - 1));
    return { at, pageCount, shown: list.slice(at * perPage, (at + 1) * perPage) };
  }

  function lineNav(name, { at, pageCount }, noun) {
    return pageCount > 1 ? `<nav class="line-nav" aria-label="More ${noun}">${lineArrows(name, at, pageCount, noun)}</nav>` : "";
  }

  // --- The details of one enquiry or link: what happened with it, and everything the person told us ---
  let openEnquiryId = null;

  function openEnquiryDetails(id) {
    openEnquiryId = id;
    openModal("person-modal");
    renderEnquiryDetails();
    if (!desk.log) loadEnquiryLog();
    const enquiry = (state.enquiries || []).find((e) => e.id === id);
    if (enquiry) markEnquirySeen(enquiry);
  }

  // What happened, one step after the other. A step without a time has not happened yet.
  function getTimeline(entry) {
    const { link } = entry;
    const steps = [];
    if (link) {
      steps.push(
        link.sent_at
          ? [`Link sent${link.sent_by ? ` by ${staffName(link.sent_by)}` : ""}`, `${recentTime(link.sent_at)}. To ${getLinkTarget(link)}`]
          : ["Link not sent", entry.status === "not_filled" && entry.mail_error ? entry.mail_error : "", true],
        // It went out before, and failed when it was sent again.
        ...(link.sent_at && link.mail_error ? [["Mail not sent again", link.mail_error, true]] : []),
        link.opened_at ? ["Opened", recentTime(link.opened_at)] : ["Not opened yet", "", true],
        link.used_at
          ? ["Form filled", recentTime(link.used_at)]
          : link.is_expired
            ? ["Link expired", `It worked until ${shortDate(link.last_day)}. Send it again for 3 more days.`]
            : ["Not filled yet", link.sent_at ? `The link works until ${shortDate(link.last_day)}` : "", true]
      );
    } else {
      steps.push([isFromLink(entry) ? "Form filled" : `Added by ${staffName(entry.created_by?.name)}`, recentTime(entry.created_at)]);
    }
    if (entry.status === "not_filled") return steps;
    if (entry.status === "waiting") return [...steps, ["Waiting for approval", "No decision yet", true]];
    const isRejected = entry.status === "rejected";
    const by = entry.decided_by || entry.approved_by?.name;
    const when = recentTime(entry.decided_at || entry.approved_at);
    steps.push([`${isRejected ? "Rejected" : "Approved"}${by ? ` by ${staffName(by)}` : ""}`, [when, isRejected ? describeRejection(entry) : ""].filter(Boolean).join(". ")]);
    if (entry.mail_error) steps.push(["Mail not sent", entry.mail_error, true]);
    if (isRejected) return steps;
    if (entry.details_sent_at) {
      const agreement = entry.agreement_sent ? ". It says that the agreement is in the mail" : "";
      steps.push([`Details on WhatsApp by ${staffName(entry.details_sent_by?.name)}`, `${recentTime(entry.details_sent_at)}${agreement}`]);
    }
    if (entry.status === "joined") steps.push(["Joined", entry.joining_date ? shortDate(entry.joining_date) : ""]);
    else if (entry.status === "not_interested") {
      steps.push([`Booking removed${entry.closed_by_name ? ` by ${staffName(entry.closed_by_name)}` : ""}`, recentTime(entry.closed_at)]);
    } else {
      steps.push([entry.join_problem ? "Not joined yet" : "Joins later", entry.join_problem || (entry.joining_date ? `On ${shortDate(entry.joining_date)}` : ""), true]);
    }
    return steps;
  }

  function renderTimeline(entry) {
    const steps = getTimeline(entry);
    return steps
      .map(([title, text, isOpen], i) => {
        const look = [isOpen && "is-open", steps[i + 1]?.[2] && "is-before-open"].filter(Boolean).join(" ");
        return `<li${look ? ` class="${look}"` : ""}>${escapeHtml(title)}${text ? `<small>${escapeHtml(text)}</small>` : ""}</li>`;
      })
      .join("");
  }

  function renderDetailFoods(entry) {
    const taken = entry.status === "waiting" ? getApproval(entry).taken : new Map((entry.reject_foods || []).map((food) => [food, null]));
    const chip = (food) => {
      const sellers = taken.get(food);
      if (!taken.has(food)) return `<li>${escapeHtml(food)}</li>`;
      return `<li class="is-sold">${escapeHtml(food)}, already ${sellers ? `in ${escapeHtml(describeSellers(sellers))}` : "taken"}</li>`;
    };
    return [...entry.foods.map(chip), ...(entry.removed_foods || []).map((food) => `<li class="is-removed"><s>${escapeHtml(food)}</s>Removed</li>`)].join("");
  }

  function getDetailButtons(entry) {
    const isWaiting = entry.status === "waiting";
    const isApprover = canApproveEnquiries();
    const slot = getShopSlot(entry.shop_number);
    const canMail = isWaiting && entry.can_approve && entry.place === 1 && slot?.state === "vacating" && entry.email && isApprover;
    const canSendAgain = isApprover && entry.email && entry.mail_error && ["approved", "rejected"].includes(entry.status);
    return [
      entry.menu_photo_id ? lineButton("photo", entry, `${enquiryIcon(PHOTO_ICON)}Menu photo`) : "",
      hasAgreement(entry) ? lineButton("agreement", entry, "View agreement") : "",
      entry.status === "approved" && isApprover ? lineButton("drop", entry, "Remove booking") : "",
      canMail ? lineMailButton("notice", entry, entry.informed_at ? "Notice mail sent" : "Send notice mail") : "",
      isWaiting && canWriteEnquiries() ? lineButton("edit", entry, "Change") : "",
      canSendDetails(entry) ? lineButton("details", entry, entry.details_sent_at ? "Send on WhatsApp again" : "Send on WhatsApp", true) : "",
      canSendAgain ? lineMailButton("mail", entry, "Send mail again", true) : "",
      entry.status === "not_filled" && canSendLinks()
        ? lineMailButton("send-link", entry, "Send link again", true, SEND_BTN_ICON)
        : "",
      entry.status === "approved" && isApprover && !entry.shop_number ? lineButton("add-shop", entry, "Add shop", true) : "",
      isWaiting && isApprover ? lineButton("go", entry, "Go to approval", true) : "",
    ];
  }

  function renderEnquiryDetails() {
    const modal = document.getElementById("person-modal");
    if (modal.classList.contains("hidden")) return;
    const entry = findEnquiry(openEnquiryId);
    if (!entry) {
      // It was removed in the meantime. A link becomes an enquiry with its own id when it is filled.
      if (desk.log) closeModal("person-modal");
      return;
    }
    const isLink = entry.status === "not_filled";
    const isApproved = ["approved", "joined", "not_interested"].includes(entry.status);
    document.getElementById("person-name").textContent = entry.name;
    document.getElementById("person-date").textContent = isLink
      ? "Enquiry link, not filled yet"
      : isFromLink(entry)
        ? "Enquiry from the link"
        : "Enquiry by staff";
    draw("person-timeline", renderTimeline(entry));
    const [shop, note] = describeCard(entry, getShopGroups(getWaiting()));
    const isOff = ["rejected", "not_interested"].includes(entry.status);
    const card = document.getElementById("person-card");
    card.className = `eq-card is-large${isLink ? " is-link" : ""}${isOff ? " is-off" : ""}`;
    draw(
      "person-card",
      menuCardHtml({
        name: entry.name,
        place: isLink ? "Enquiry link" : entry.shop_name,
        foods: isLink ? "" : cardFoods([...entry.foods, ...(entry.removed_foods || [])]),
        shop,
        note,
        end: ["waiting", "not_filled"].includes(entry.status) ? "" : window.enquiryArt.stamp(!isOff),
      })
    );
    const count = entry.foods.length + (entry.removed_foods || []).length;
    draw(
      "person-details",
      isLink
        ? renderFacts([
            ["Mail ID", entry.email, `mailto:${entry.email}`],
            ["Mobile number", entry.link.phone, phoneLink(entry.link.phone)],
          ])
        : renderFacts([
            ["Phone", entry.phone, phoneLink(entry.phone)],
            ["Email", entry.email, `mailto:${entry.email}`],
            ["Shop name", entry.shop_name],
            ["Shop asked", getAskedShop(entry)],
            ...(isApproved ? [["Shop given", entry.shop_number]] : []),
            [isApproved ? "Joining date" : "Wants to start", entry.joining_date && shortDate(entry.joining_date)],
            ["Foods", `${count}${entry.menu_photo_id ? ", with a menu photo" : ""}`],
          ])
    );
    // The card at the left shows a short menu already. A phone has no room for the card.
    const isOnCard = count <= CARD_FOODS && !(entry.removed_foods || []).length && !(entry.reject_foods || []).length;
    for (const id of ["person-foods-title", "person-foods"]) {
      document.getElementById(id).classList.toggle("hidden", isLink);
      document.getElementById(id).classList.toggle("is-on-card", isOnCard);
    }
    draw("person-foods", isLink ? "" : renderDetailFoods(entry));
    draw("person-actions", getDetailButtons(entry).join(""));
  }

  // The same link once more. It stays one enquiry for each link.
  async function sendLinkAgain(btn, entry) {
    try {
      await deliverLink(btn, entry.link, () => sendLink(`/${entry.id}/send`));
    } catch (err) {
      showToast(err.message, "error");
    }
    await loadEnquiryLog();
  }

  // --- Coming shops: the approved people, by the month in which they join ---
  const COMING_MONTHS_SHOWN = 6;
  const COMING_SHOPS_PER_PAGE = 4;
  // `from` is the first month of the row, `month` the picked one ("2027-02").
  const coming = { from: "", month: "", page: 0 };

  // Somebody who should have joined already is listed in the present month.
  function getComingShops() {
    const thisMonth = getTodayLocalDateStr().slice(0, 7);
    return (state.enquiries || [])
      .map((enquiry) => ({ enquiry, date: String(enquiry.joins_on || enquiry.joining_date || "").slice(0, 10) }))
      .filter(({ enquiry, date }) => enquiry.status === "approved" && date)
      .map((entry) => ({ ...entry, month: entry.date.slice(0, 7) < thisMonth ? thisMonth : entry.date.slice(0, 7) }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  // The first month of the shown row that has shops, or else the first one.
  function pickComingMonth() {
    const months = Array.from({ length: COMING_MONTHS_SHOWN }, (_, i) => shiftMonth(coming.from, i));
    coming.month = getComingShops().find(({ month }) => months.includes(month))?.month || months[0];
    coming.page = 0;
  }

  function openComingShops() {
    coming.from = getTodayLocalDateStr().slice(0, 7);
    pickComingMonth();
    renderComingShops();
    openModal("coming-modal");
    loadEnquiries();
  }

  function renderComingShop({ enquiry, date }) {
    const days = getDaysUntil(date);
    const [day, month] = shortDate(date).split(" ");
    const shop = enquiry.shop_number ? `Shop ${shortShopNumber(enquiry.shop_number)}` : "No shop number";
    return `
      <li>
        <button type="button" data-coming-id="${escapeHtml(enquiry.id)}" aria-haspopup="dialog">
          <span class="coming-day"><b>${day}</b><i>${month}</i></span>
          <span class="coming-name"><strong>${escapeHtml(enquiry.shop_name || enquiry.name)}</strong><small>${escapeHtml(`${shop}, ${enquiry.name}`)}</small></span>
          <em${days < 0 ? ' class="is-late"' : ""}>${days < 0 ? "Not joined yet" : daysLeftText(days)}</em>
          <span class="coming-menu">${enquiry.foods.map((food) => `<span>${escapeHtml(food)}</span>`).join("")}</span>
        </button>
      </li>`;
  }

  function renderComingShops() {
    const all = getComingShops();
    const badge = document.getElementById("coming-shops-count");
    badge.textContent = all.length;
    badge.classList.toggle("hidden", !all.length);
    if (!coming.from) return;

    const monthName = (month) => shortDate(`${month}-01`).slice(2);
    const months = Array.from({ length: COMING_MONTHS_SHOWN }, (_, i) => shiftMonth(coming.from, i));
    const arrow = (step, label, path, isOff) =>
      `<button type="button" class="coming-step" data-coming-step="${step}" aria-label="${label} months"${isOff ? " disabled" : ""}>${enquiryIcon(path)}</button>`;
    document.getElementById("coming-months").innerHTML =
      arrow(-1, "Earlier", '<path d="m15 6-6 6 6 6"/>', coming.from <= getTodayLocalDateStr().slice(0, 7)) +
      months
        .map((month) => {
          const count = all.filter((entry) => entry.month === month).length;
          return `<button type="button" data-coming-month="${month}" aria-pressed="${month === coming.month}">${monthName(month)}<small>${count ? `${count} ${count === 1 ? "shop" : "shops"}` : "No shops"}</small></button>`;
        })
        .join("") +
      arrow(1, "Later", '<path d="m9 6 6 6-6 6"/>', false);

    const page = getPage(all.filter((entry) => entry.month === coming.month), coming.page, COMING_SHOPS_PER_PAGE);
    coming.page = page.at;
    document.getElementById("coming-list").innerHTML = page.shown.length
      ? page.shown.map(renderComingShop).join("")
      : `<li class="coming-nobody"><strong>No shop is coming in ${monthName(coming.month)}</strong><span>An approved enquiry is shown here in the month of its joining date.</span></li>`;
    const nav = lineNav("coming-page", page, "shops");
    document.getElementById("coming-nav").innerHTML = nav && `<span>Page ${page.at + 1} of ${page.pageCount}</span>${nav}`;
  }

  // --- Times. The server sends UTC without saying so, and the page shows the time of this computer. ---
  function toLocalTime(value) {
    const time = new Date(/(Z|[+-]\d\d:\d\d)$/.test(value) ? value : `${value}Z`);
    const day = `${time.getFullYear()}-${String(time.getMonth() + 1).padStart(2, "0")}-${String(time.getDate()).padStart(2, "0")}`;
    const clock = time.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }).toUpperCase();
    return { time, day, clock };
  }

  // "Today 2:05 PM", "Yesterday 11:30 AM", "27 Dec", and with the year when it is another one.
  function recentTime(value) {
    if (!value) return "";
    const { day, clock } = toLocalTime(value);
    const today = getTodayLocalDateStr();
    if (day === today) return `Today ${clock}`;
    if (day === addDays(today, -1)) return `Yesterday ${clock}`;
    return day.slice(0, 4) === today.slice(0, 4) ? shortDate(day).replace(/ \d{4}$/, "") : shortDate(day);
  }

  function agoTime(value) {
    const minutes = Math.floor((Date.now() - toLocalTime(value).time) / 60000);
    if (minutes < 1) return "Just now";
    return minutes < 60 ? `${minutes} min ago` : recentTime(value).replace(/^Today |(?<=^Yesterday) .*/, "");
  }

  // --- The bell: available shops, shops that vacate in the next 30 days, and who enquired ---
  function getVacatingShops() {
    return (state.shopSlots || []).filter((slot) => slot.state === "vacating").sort((a, b) => a.days_left - b.days_left);
  }

  function renderVacateNotices() {
    const wrap = document.getElementById("vacate-notice-wrap");
    const isSettlementBell = isOnSettlementPage();
    const allowed = isSettlementBell ? canOpenSettlements() : canViewVacateNotices();
    wrap.classList.toggle("hidden", !allowed);
    if (!allowed) {
      closeVacateNotices();
      return;
    }
    if (isSettlementBell) {
      renderSettlementNotices();
      return;
    }
    const leaving = getVacatingShops();
    const available = (state.shopSlots || []).filter((slot) => slot.state === "free" && !slot.booked_by);
    renderNoticeHead("Shops", leaving.length, `${available.length} available now, ${leaving.length} going to vacate in ${VACATE_NOTICE_DAYS} days`);

    // Shops that vacate, then empty shops that somebody asked for. The other empty shops share one card.
    const hasPeople = (slot) => getShopPeople(slot.shop_number, slot.branch).length > 0;
    const page = getPage([...leaving, ...available.filter(hasPeople)], noticePage, NOTICE_SHOPS_PER_PAGE);
    noticePage = page.at;
    document.getElementById("vacate-notice-list").innerHTML =
      page.shown.map(renderNoticeShop).join("") +
      lineNav("notice-page", page, "shops") +
      renderQuietShops(available.filter((slot) => !hasPeople(slot)));
  }

  function renderNoticeHead(title, count, summary) {
    const countEl = document.getElementById("vacate-notice-count");
    countEl.textContent = String(count);
    countEl.classList.toggle("hidden", count === 0);
    const btn = document.getElementById("btn-vacate-notice");
    btn.title = title;
    btn.setAttribute("aria-label", `${title}: ${summary}`);
    document.getElementById("vacate-notice-title").textContent = title;
    document.getElementById("vacate-notice-text").textContent = summary;
  }

  // One shop in the bell, for information. A click opens its people in the Approval tab.
  function renderNoticeShop(slot) {
    const people = getShopPeople(slot.shop_number, slot.branch);
    const isFree = slot.state === "free";
    const waiting = people.filter((e) => e.status === "waiting");
    const names = waiting.slice(0, NOTICE_NAMES).map((e, i) => `<span><i>${i + 1}</i>${escapeHtml(e.name)}</span>`);
    if (waiting.length > NOTICE_NAMES) names.push(`<span>${waiting.length - NOTICE_NAMES} more</span>`);
    const booked = people.find((e) => e.status === "approved");
    const count = booked
      ? `Booked for ${escapeHtml(booked.name)}`
      : waiting.length
        ? `${countPeople(waiting.length)} enquired`
        : "Nobody enquired yet";
    return `
      <button type="button" class="notice-shop${people.length ? "" : " is-empty"}" data-notice-shop="${escapeHtml(slot.shop_number)}" data-notice-branch="${escapeHtml(slot.branch?.id || "")}">
        <b>${escapeHtml(shortShopNumber(slot.shop_number))}</b>
        <span><strong>${isFree ? "Available now" : escapeHtml(slot.shop_name)}</strong><small>${escapeHtml(withBranch(isFree ? "Empty shop" : `Vacates on ${shortDate(slot.vacates_on)}`, slot))}</small></span>
        ${isFree ? "" : `<span class="booking-days"><b>${slot.days_left}</b><small>${slot.days_left === 1 ? "day left" : "days left"}</small></span>`}
        <span class="notice-people"><em>${count}</em>${booked ? "" : names.join("")}</span>
      </button>`;
  }

  function renderQuietShops(slots) {
    if (!slots.length) return "";
    const shown = slots.slice(0, NOTICE_QUIET_SHOPS);
    const more = slots.length - shown.length;
    return `
      <div class="notice-quiet">
        <strong>Available, nobody enquired yet</strong>
        <div>${shown.map((slot) => `<button type="button" data-notice-shop="${escapeHtml(slot.shop_number)}" data-notice-branch="${escapeHtml(slot.branch?.id || "")}" aria-label="${escapeHtml(withBranch(slot.shop_number, slot))}">${escapeHtml(branchLetter(slot) + shortShopNumber(slot.shop_number))}</button>`).join("")}${more ? `<small>and ${more} more</small>` : ""}</div>
      </div>`;
  }

  async function runLineAction(action, enquiry, btn) {
    const openAfter = async (open) => {
      for (const id of ["person-modal", "coming-modal"]) {
        if (document.getElementById(id).classList.contains("hidden")) continue;
        closeModal(id);
        // Closing a window goes one step back in the browser history, so the next one waits for that.
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
      open();
    };
    if (action === "approve") openTerms(enquiry);
    if (action === "reject") openReject(enquiry);
    // The mail about the approval or the rejection once more, when it failed the first time.
    if (action === "mail") await sendEnquiryMail(btn, enquiry, "decision-mail");
    if (action === "notice") await sendEnquiryMail(btn, enquiry, "inform");
    if (action === "send-link") await sendLinkAgain(btn, enquiry);
    if (action === "go") openAfter(() => showInApproval(enquiry));
    if (action === "edit") openAfter(() => openEnquiryWindow(enquiry));
    if (action === "add-shop") openAfter(() => openShopFormForEnquiry(enquiry));
    if (action === "agreement") await openAgreement(enquiry).catch((err) => showToast(err.message, "error"));
    if (action === "details") {
      btn.disabled = true; // One click opens one chat.
      await sendRentalDetails(enquiry).catch((err) => showToast(err.message, "error"));
      btn.disabled = false;
    }
    if (action === "photo") await openPersonPhoto(enquiry).catch((err) => showToast(err.message, "error"));
    if (action === "drop") {
      const where = enquiry.shop_number ? ` ${enquiry.shop_number} is open for the next person.` : "";
      if (!(await confirmAction(`${enquiry.name} is not joining any more.${where} No mail is sent.`, "Remove the booking?", "Remove booking", window.enquiryArt.stall(enquiry.shop_number || "Shop", false)))) return;
      await removeBooking(enquiry);
    }
  }

  async function removeBooking(enquiry) {
    const shop = enquiry.shop_number || "No shop number";
    window.cftSaving.show("booking", { name: enquiry.name, label: "Free again", value: shop, art: { sign: shop, name: enquiry.shop_name || enquiry.name } });
    try {
      await postEnquiry(`/${enquiry.id}/close`, { result: "not_interested" });
    } catch (err) {
      window.cftSaving.fail();
      showToast(err.message, "error");
      loadEnquiries();
      return;
    }
    const loaded = loadEnquiries();
    await window.cftSaving.done();
    await loaded;
  }

  function initBooking() {
    enquiryMenu = createFoodPicker("enquiry-menu", {
      canEdit: () => true,
      onChange: () => {
        if (!booking) return;
        booking.isChanged = true;
        booking.from = "";
        booking.isAddingFood = false;
        Object.assign(booking, { openFood: null, foodPage: 0, sellerPage: 0 });
        setEnquiryMessage("");
        renderBooking();
      },
      setMessage: setEnquiryMessage,
      getCategory: () => booking?.type || "",
      describeFood: describeMenuUse,
      onOpen: renderMenuTypes,
      // Without a menu the list is all there is to see.
      staysOpen: () => !enquiryMenu.getFoods().length,
    });
    const form = document.getElementById("enquiry-form");
    form.addEventListener("submit", (e) => e.preventDefault());
    const typeRow = document.getElementById("booking-type-row");
    // Keeps the cursor in the Menu box, so that the list stays open.
    typeRow.addEventListener("mousedown", (e) => e.preventDefault());
    typeRow.addEventListener("click", (e) => {
      const arrow = e.target.closest("[data-type-step]");
      if (arrow) moveTypes(Number(arrow.dataset.typeStep));
      if (e.target.closest("#btn-add-type")) showNewType(true);
    });
    document.getElementById("booking-types").addEventListener("scroll", syncTypeArrows);
    window.addEventListener("resize", syncTypeArrows);
    const closeNewType = () => {
      showNewType(false);
      enquiryMenu.focus();
    };
    const typeInput = document.getElementById("booking-type-name");
    typeInput.addEventListener("input", () => {
      document.getElementById("btn-type-save").disabled = !typeInput.value.trim();
    });
    typeInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        saveNewType();
      } else if (e.key === "Escape") {
        e.stopPropagation();
        closeNewType();
      }
    });
    document.getElementById("btn-type-save").addEventListener("click", saveNewType);
    document.getElementById("btn-type-cancel").addEventListener("click", closeNewType);
    form.addEventListener("input", (e) => {
      if (e.target.closest("#enquiry-menu-field")) return;
      booking.isChanged = true;
      renderBookingCard();
      e.target.closest(".shop-win-field")?.classList.remove("is-missing");
      setEnquiryMessage("");
    });
    form.addEventListener("click", (e) => {
      const answer = e.target.closest("[data-booking-answer]");
      if (answer) answerMenuQuestion(answer.dataset.bookingAnswer);
      const type = e.target.closest("[data-booking-type]");
      if (type) {
        booking.type = type.dataset.bookingType;
        enquiryMenu.clearTyped();
        enquiryMenu.open();
      }
      const food = e.target.closest("[data-menu-food]");
      if (food) {
        booking.openFood = food.dataset.menuFood;
        booking.sellerPage = 0;
        renderBooking();
      }
      const turn = e.target.closest("[data-menu-page]");
      if (turn) {
        booking[turn.dataset.menuPage] += Number(turn.dataset.step);
        if (turn.dataset.menuPage === "foodPage") booking.sellerPage = 0;
        renderBooking();
      }
      const shop = e.target.closest("[data-booking-shop]");
      if (shop) {
        booking.shop = shop.dataset.bookingShop || null;
        booking.isChanged = true;
        keepJoiningDatePossible();
        setEnquiryMessage("");
        renderBooking();
        document.querySelector("#booking-shops [aria-checked=true]")?.focus();
      }
      const page = e.target.closest("[data-booking-page]");
      if (page) {
        booking.page += Number(page.dataset.bookingPage);
        renderBookingShops();
      }
    });
    document.getElementById("btn-booking-back").addEventListener("click", () => {
      showBookingStep(0);
    });
    document.getElementById("btn-booking-next").addEventListener("click", () => goToShops(""));
    document.getElementById("btn-booking-send").addEventListener("click", saveEnquiry);

    const calendar = document.getElementById("joining-calendar");
    const dateButton = document.getElementById("btn-joining-date");
    dateButton.addEventListener("click", () =>
      calendar.classList.contains("hidden") ? openJoiningCalendar() : closeJoiningCalendar()
    );
    calendar.addEventListener("click", (e) => {
      const step = e.target.closest("[data-joining-month]");
      if (step) {
        booking.month = shiftMonth(booking.month, Number(step.dataset.joiningMonth));
        renderJoiningCalendar();
        return;
      }
      const day = e.target.closest("[data-joining-day]");
      if (!day) return;
      setJoiningDate(day.dataset.joiningDay);
      booking.isChanged = true;
      renderBookingCard();
      dateButton.closest(".shop-win-field").classList.remove("is-missing");
      setEnquiryMessage("");
      closeJoiningCalendar();
      dateButton.focus();
    });
    document.addEventListener("click", (e) => {
      if (e.target.isConnected && !calendar.contains(e.target) && !dateButton.contains(e.target)) closeJoiningCalendar();
    });

    initLines();
  }

  function initLines() {
    initTerms();
    initReject();
    const step = (e, name) => {
      const arrow = e.target.closest(`[data-${name}]`);
      return arrow ? Number(arrow.getAttribute(`data-${name}`)) : 0;
    };
    // The lists are drawn again after a click, so the same button gets the focus back.
    const keepFocus = (box, render) => {
      const { dataset } = document.activeElement || {};
      const [key, value] = Object.entries(dataset || {})[0] || [];
      render();
      const attribute = key && `data-${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
      if (attribute) box.querySelector(`[${attribute}="${CSS.escape(value)}"]:not(:disabled)`)?.focus();
    };
    const onAction = (e) => {
      const button = e.target.closest("[data-line-action]");
      if (!button) return false;
      const enquiry = findEnquiry(button.dataset.id);
      if (enquiry) runLineAction(button.dataset.lineAction, enquiry, button);
      return true;
    };

    document.getElementById("person-actions").addEventListener("click", (e) => {
      onAction(e);
    });

    initEnquiryDesk(onAction, step);

    document.getElementById("btn-coming-shops").addEventListener("click", openComingShops);
    const comingWin = document.getElementById("coming-win");
    comingWin.addEventListener("click", (e) => {
      const shop = e.target.closest("[data-coming-id]");
      if (shop) {
        const enquiry = findEnquiry(shop.dataset.comingId);
        if (enquiry) openEnquiryDetails(enquiry.id);
        return;
      }
      const month = e.target.closest("[data-coming-month]");
      if (month) Object.assign(coming, { month: month.dataset.comingMonth, page: 0 });
      const monthStep = step(e, "coming-step");
      if (monthStep) {
        coming.from = shiftMonth(coming.from, monthStep * COMING_MONTHS_SHOWN);
        pickComingMonth();
      }
      coming.page += step(e, "coming-page");
      if (month || e.target.closest("#coming-win button")) keepFocus(comingWin, renderComingShops);
    });

    const drawer = document.getElementById("vacate-notice-list");
    drawer.addEventListener("click", async (e) => {
      const due = e.target.closest("[data-notice-settlement]");
      if (due) {
        await openNoticeSettlement(due.dataset);
        return;
      }
      const shop = e.target.closest("[data-notice-shop]");
      if (shop) {
        closeVacateNotices();
        // With "Both", the shop is opened in its own branch.
        if (shop.dataset.noticeBranch) await openBranch(shop.dataset.noticeBranch);
        openShopRequests(shop.dataset.noticeShop);
        return;
      }
      noticePage += step(e, "notice-page");
      if (e.target.closest("button")) keepFocus(drawer, renderVacateNotices);
    });
  }

  function initEnquiries() {
    resetEnquiryDesk();
    initBooking();
    initBookingPhoto();
    initLinkWindow();

    ["btn-new-enquiry", "btn-plus-enquiry"].forEach((id) =>
      document.getElementById(id).addEventListener("click", () => openEnquiryWindow())
    );
  }

  // --- Settlement: what a shop gets back from its advance when its 11 months are over ---
  const SETTLEMENTS_PER_PAGE = { list: 9, cards: 8 };
  const SETTLEMENT_MONTHS = 12;
  const settlementPage = { month: "", data: null, error: "", onlyUnsettled: false, filters: [], sort: "", at: 1, opened: null, repair: 0, isSaving: false };

  // The MD chooses on the Access page which roles can do this.
  function canOpenSettlements() {
    return (getEffectivePermissions().settlement || "none") !== "none";
  }

  function wholeMoney(value) {
    return formatCurrency(Math.abs(value)).replace(/\.00$/, "");
  }

  const isSettled = (settlement) => settlement.is_paid || settlement.amount === 0;

  function settlementAmountLabel({ amount, is_paid: isPaid }) {
    if (amount < 0) return isPaid ? "They paid you" : "They pay you";
    return isPaid ? "You paid back" : "You pay back";
  }

  // The older settlements that are not paid, for the side menu, and this month's shops for the bell.
  async function loadOverdueSettlements() {
    if (!canOpenSettlements()) {
      Object.assign(state, { overdueSettlements: [], leavingSettlements: [] });
    } else {
      try {
        const answers = await requestEachBranch(`${API_BASE}/settlements`, { showLoader: false });
        state.overdueSettlements = answers.flatMap((data) => data.overdue);
        state.leavingSettlements = answers.flatMap((data) => data.settlements);
      } catch (err) {
        // The page itself shows the error. The bell keeps what it had.
        console.warn("Settlements could not be loaded:", err.message);
      }
    }
    renderOverdueSettlements();
  }

  function renderOverdueSettlements() {
    const count = canOpenSettlements() ? state.overdueSettlements.length : 0;
    const badge = document.getElementById("sidebar-settlement-count");
    badge.textContent = String(count);
    badge.title = `${count} not paid yet`;
    badge.classList.toggle("hidden", count === 0);
    renderVacateNotices();
  }

  // Without a month, the present one opens.
  async function loadSettlements(month = "") {
    if (!canOpenSettlements()) return;
    settlementPage.month = month;
    const branch = state.branch;
    const isStillOpen = () => settlementPage.month === month && state.branch === branch;
    try {
      const data = await apiRequest(`${API_BASE}/settlements${month ? `?month=${month}` : ""}`, { showLoader: false });
      if (!isStillOpen()) return;
      Object.assign(settlementPage, { month: data.month, data, error: "" });
      if (!showsAllBranches()) {
        state.overdueSettlements = data.overdue;
        if (data.month === data.current_month) state.leavingSettlements = data.settlements;
      }
    } catch (err) {
      if (!isStillOpen()) return;
      Object.assign(settlementPage, { data: null, error: err.message });
    }
    renderSettlements();
    renderOverdueSettlements();
  }

  async function openSettlementMonth(month, onlyUnsettled = false) {
    Object.assign(settlementPage, { onlyUnsettled, at: 1 });
    document.getElementById("settlement-search-input").value = "";
    // "Paid" would hide every shop that is not settled.
    if (onlyUnsettled) settlementPage.setFilters([]);
    await loadSettlements(month);
  }

  // All shops of the month, or only the unpaid ones after a click in "Not settled".
  function getMonthSettlements() {
    const all = settlementPage.data?.settlements || [];
    const shown = settlementPage.onlyUnsettled ? all.filter((s) => !isSettled(s)) : all;
    return [...shown].sort((a, b) => a.leaving_date.localeCompare(b.leaving_date));
  }

  // Paid or not paid, and who pays. "You need to pay" alone means the shops that still wait for their money.
  function matchesSettlementFilter(s) {
    const { filters } = settlementPage;
    const isPicked = (...names) => names.some((name) => filters.includes(name));
    if (isPicked("paid", "unpaid") && !isPicked(isSettled(s) ? "paid" : "unpaid")) return false;
    if (!isPicked("you", "they")) return true;
    if (!isPicked("paid") && isSettled(s)) return false;
    return s.amount !== 0 && isPicked(s.amount > 0 ? "you" : "they");
  }

  // The highest amounts that are still to pay in the chosen direction, then the other shops by their leaving date.
  function sortSettlements(list) {
    const sign = { you: 1, they: -1 }[settlementPage.sort];
    if (!sign) return list;
    const open = (s) => (isSettled(s) ? 0 : Math.max(0, s.amount * sign));
    return [...list].sort((a, b) => open(b) - open(a));
  }

  function getShownSettlements() {
    const query = document.getElementById("settlement-search-input").value.trim().toLowerCase();
    return sortSettlements(getMonthSettlements().filter(matchesSettlementFilter)).filter((s) => {
      if (!query) return true;
      if (/^\d+[a-z]?$/.test(query)) return s.shop_numbers.some((n) => n.toLowerCase().split(" ").pop() === query);
      return [s.shop_name, s.owner_name, ...s.shop_numbers].some((text) => String(text || "").toLowerCase().includes(query));
    });
  }

  function renderSettlements() {
    // The last unpaid shop is settled now: "Not settled" goes away and the whole month is shown again.
    if (settlementPage.data?.overdue.length === 0) settlementPage.onlyUnsettled = false;
    const { data, error, onlyUnsettled } = settlementPage;
    const month = data?.month || settlementPage.month || getTodayLocalDateStr().slice(0, 7);
    const isPresent = !data || data.month === data.current_month;
    const [labelMonth, labelYear] = formatMonthFull(month).split(" ");
    document.getElementById("settlement-month-label").innerHTML = `${labelMonth} ${labelYear}`;
    renderSettlementMonths(month);

    const all = getMonthSettlements();
    const pick = (isPaid, sign) => all.filter((s) => s.is_paid === isPaid && s.amount * sign > 0);
    const monthName = formatMonthFull(month).split(" ")[0];
    const toPay = ["is-open", isPresent ? `To pay back in ${monthName}` : `Still to pay back from ${monthName}`, pick(false, 1)];
    const paid = ["is-done", isPresent ? "Already paid back" : `Paid back in ${monthName}`, pick(true, 1)];
    // The first one is the big amount. In an earlier month that is what was paid back.
    const parts = isPresent || onlyUnsettled ? [toPay, paid] : [paid, toPay];
    parts.push(["is-in", "Shops pay you", pick(false, -1)], ["is-in is-done", "Shops paid you", pick(true, -1)]);
    const sumOfShops = (list) => list.reduce((sum, s) => sum + Math.abs(s.amount), 0);
    const [, mainLabel, mainShops] = parts[0];
    // One line for the whole month: each part is as long as its share of the money.
    const line = parts
      .filter(([, , list]) => list.length > 0)
      .map(([look, label, list]) => {
        const text = list === mainShops ? `${list.length} ${list.length === 1 ? "shop" : "shops"}` : `${label}<b class="dash-money">${plainMoney(sumOfShops(list))}</b>`;
        return `<div class="${look}" style="flex-grow: ${Math.round(sumOfShops(list))}"><i></i><span>${text}</span></div>`;
      })
      .join("");
    document.getElementById("settlement-sum").innerHTML = `
      <p>${mainLabel}</p>
      <b class="dash-money">${plainMoney(sumOfShops(mainShops))}</b>
      <div class="slip-flow">${line || '<div class="is-empty"><i></i><span></span></div>'}</div>`;

    const shown = getShownSettlements();
    const perPage = SETTLEMENTS_PER_PAGE[getShopView("settlement")];
    settlementPage.at = Math.min(settlementPage.at, Math.max(1, Math.ceil(shown.length / perPage)));
    const first = (settlementPage.at - 1) * perPage;
    // One scale for all shops of the month, so the lines can be compared.
    const longest = Math.max(1, ...all.map((s) => Math.abs(s.amount)));
    const rows = shown
      .slice(first, first + perPage)
      .map((settlement) => renderSettlementRow(settlement, longest))
      .join("");
    const isList = getShopView("settlement") === "list";
    const head = isList && rows ? `<li class="shop-line-head is-settle" aria-hidden="true"><span>Shop</span><span>Leaves on</span><span></span><span class="is-money">Amount</span><span></span></li>` : "";
    showShops(document.getElementById("settlement-rows"), "settlement", head + rows, false);
    renderRoundPager("settlement-pager", settlementPage.at, perPage, shown.length);
    let empty = "";
    if (error) empty = error;
    else if (!data) empty = "Loading the settlements";
    else if (!all.length && onlyUnsettled) empty = `All shops of ${formatMonthFull(month)} are settled.`;
    else if (!all.length) empty = isPresent ? "No shop leaves this month." : `No shop left in ${formatMonthFull(month)}.`;
    else if (!shown.length) empty = "No shop matches the filter or the search.";
    const emptyEl = document.getElementById("settlement-empty");
    emptyEl.textContent = empty;
    emptyEl.classList.toggle("hidden", !empty);
  }

  // The month list, and "Not settled" with the earlier months where a shop is not paid yet.
  function renderSettlementMonths(month) {
    const { data, onlyUnsettled } = settlementPage;
    const current = data?.current_month || getTodayLocalDateStr().slice(0, 7);
    // The amounts of a future month are not known yet, so the list starts with the present month.
    document.getElementById("settlement-months").innerHTML = Array.from({ length: SETTLEMENT_MONTHS }, (_, i) => shiftYearMonth(current, -i))
      .map((key) => dropOption(`data-month="${key}"`, key === month && !onlyUnsettled, formatMonthFull(key)))
      .join("");

    const counts = new Map();
    (data?.overdue || []).forEach((s) => {
      const key = s.leaving_date.slice(0, 7);
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    document.getElementById("settlement-unsettled").classList.toggle("hidden", counts.size === 0);
    document.getElementById("settlement-unsettled-count").textContent = data?.overdue.length || "";
    document.getElementById("btn-settlement-unsettled").classList.toggle("is-on", onlyUnsettled);
    document.getElementById("settlement-unsettled-months").innerHTML = [...counts]
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([key, count]) =>
        dropOption(`data-month="${key}"`, key === month && onlyUnsettled, formatMonthFull(key), `<small>${count} ${count === 1 ? "shop" : "shops"}</small>`)
      )
      .join("");
  }

  function renderSettlementRow(s, longest) {
    const kind = isSettled(s) ? " is-settled" : s.amount < 0 ? " is-shop-pays" : "";
    const id = `${escapeHtml(s.shop_id)}-${s.leaving_date}`;
    const [day, monthName] = shortDate(s.leaving_date).split(" ");
    // A paid amount is final: it stands there at once and does not count up. Without data-card its slip stays still, too.
    const count = isSettled(s) ? "" : ` data-count="settle-${id}"`;
    if (getShopView("settlement") === "cards") {
      return `
      <li${isSettled(s) ? "" : ` data-card="${id}"`}>
        <button type="button" class="settle-row slip${kind}${settlementPage.justPaid === id ? " is-tearing" : ""}" data-settlement="${escapeHtml(s.shop_id)}" data-leaving="${s.leaving_date}">
          <span class="slip-up">
            <span class="slip-day"><small>${monthName}</small><b>${day}</b></span>
            <span class="slip-name"><strong title="${escapeHtml(s.shop_name)}">${escapeHtml(s.shop_name)}</strong><small>${escapeHtml(s.shop_numbers.join(", "))}</small></span>
          </span>
          <span class="slip-down">
            <small>${settlementAmountLabel(s)}</small>
            <b class="dash-money"${count}>${plainMoney(Math.abs(s.amount))}</b>
            ${isSettled(s) ? `<i class="slip-stamp" aria-hidden="true">${enquiryIcon('<path d="m5 12.5 4.5 4.5L19 7.5"/>')}</i>` : ""}
          </span>
        </button>
      </li>`;
    }
    const width = (Math.abs(s.amount) / longest) * 100;
    return `
      <li data-card="${id}">
        <button type="button" class="settle-row${kind}" data-settlement="${escapeHtml(s.shop_id)}" data-leaving="${s.leaving_date}">
          <span class="settle-name"><strong>${escapeHtml(s.shop_name)}</strong><small>${escapeHtml(s.shop_numbers.join(", "))}</small></span>
          <span class="settle-date">${shortDate(s.leaving_date).split(" ").slice(0, 2).join(" ")}</span>
          <span class="settle-line" aria-hidden="true"><i data-part="line" data-value="${width}" style="width: ${width}%"></i></span>
          <span class="settle-amount"><small>${isSettled(s) ? enquiryIcon('<path d="m5 12.5 4.5 4.5L19 7.5"/>') : ""}${settlementAmountLabel(s)}</small><b class="dash-money"${count}>${plainMoney(Math.abs(s.amount))}</b></span>
          ${enquiryIcon('<path d="m9 6 6 6-6 6"/>')}
        </button>
      </li>`;
  }

  // --- The full settlement of one shop ---
  function openSettlement(settlement) {
    if (!settlement) return;
    Object.assign(settlementPage, { opened: settlement, repair: settlement.repair, isSaving: false });
    renderSettlementWindow();
    openModal("settlement-modal");
  }

  function renderSettlementWindow() {
    const s = settlementPage.opened;
    const days = s.days_left;
    const text = (id, value) => (document.getElementById(id).textContent = value);
    const money = (id, value) => (document.getElementById(id).innerHTML = plainMoney(value));
    text("settlement-shop", s.shop_name);
    const ends = days < 0 ? `ended on ${shortDate(s.leaving_date)}` : `ends on ${shortDate(s.leaving_date)}, ${days === 0 ? "today" : `${days} ${days === 1 ? "day" : "days"} left`}`;
    text("settlement-number", `${[s.shop_numbers.join(", "), s.owner_name].filter(Boolean).join(", ")}. Agreement ${ends}`);

    const charges = s.charges;
    const month = formatMonthFull(s.leaving_date.slice(0, 7)).split(" ")[0];
    const lines = [];
    if (s.older_pending !== 0 || !charges) {
      lines.push(["older", s.older_month ? `Older pending, up to ${formatMonthFull(s.older_month)}` : "Older pending", plainMoney(s.older_pending)]);
    }
    if (charges) {
      const forDays = charges.billed_days < charges.total_days ? ` for ${charges.billed_days} ${charges.billed_days === 1 ? "day" : "days"}` : "";
      lines.push(["rent", `Rent${forDays}`, plainMoney(charges.rent)]);
      lines.push(["maint", `Maintenance${forDays}`, plainMoney(charges.maintenance)]);
      lines.push(["eb", `EB${forDays}`, s.has_eb_reading ? plainMoney(charges.eb) : "Reading not entered yet"]);
      if (charges.cash) lines.push(["cash", "Cash amount", plainMoney(charges.cash)]);
      lines.push(["gst", "GST", plainMoney(charges.gst)]);
    }
    text("settlement-stay", charges ? `${charges.billed_days} of ${charges.total_days} days in ${month}` : "");
    document.getElementById("settlement-lines").innerHTML = lines
      .map(([key, label, value]) => `<div><dt>${chargeIcon(key)}${label}</dt><dd>${value}</dd></div>`)
      .join("");

    // Advance - total + paid = the amount in the coloured box.
    const paid = charges?.paid || 0;
    money("settlement-advance", s.advance);
    money("settlement-total", round2(s.pending + paid));
    money("settlement-already-paid", paid);

    const repair = document.getElementById("settlement-repair");
    repair.classList.toggle("hidden", s.is_paid && !s.repair);
    repair.innerHTML = s.is_paid
      ? `<span>Repair of major damage</span><b>&minus; ${wholeMoney(s.repair)}</b>`
      : `<label for="settlement-repair-input">Repair of major damage<small>Only if the shop caused it</small></label>
         <span class="settle-input">&#8377;<input type="number" id="settlement-repair-input" min="0" step="0.01" inputmode="decimal" placeholder="0" value="${settlementPage.repair || ""}" /></span>`;
    renderSettlementAmount();
  }

  const openedSettlementAmount = () => Math.round((settlementPage.opened.amount - (settlementPage.opened.is_paid ? 0 : settlementPage.repair)) * 100) / 100;

  // Drawn on its own, so that the typing in the repair box goes on.
  function renderSettlementAmount(isAsking = false) {
    const s = settlementPage.opened;
    const amount = openedSettlementAmount();
    const neededLabel = amount < 0 ? "They need to pay you" : "You need to pay them";
    document.getElementById("settlement-amount-label").textContent = s.is_paid ? settlementAmountLabel({ ...s, amount }) : neededLabel;
    document.getElementById("settlement-amount").innerHTML = plainMoney(Math.abs(amount));
    const note = document.getElementById("settlement-note");
    const btn = document.getElementById("btn-settlement-paid");
    const canPay = getEffectivePermissions().settlement === "write";
    btn.classList.toggle("hidden", s.is_paid || !canPay);
    document.getElementById("settlement-stamp").classList.toggle("hidden", !s.is_paid);
    btn.disabled = s.days_left > 0 || settlementPage.isSaving;
    btn.dataset.asking = String(isAsking);
    if (settlementPage.isSaving) btn.textContent = "Saving";
    else if (isAsking) btn.textContent = amount < 0 ? `Yes, ${wholeMoney(amount)} is received` : `Yes, ${wholeMoney(amount)} is paid`;
    else btn.textContent = amount < 0 ? "Mark as received" : "Mark as paid back";
    if (s.is_paid) note.textContent = `${amount < 0 ? "Received" : "Paid"} on ${shortDate(s.paid_on)}${s.paid_by ? `, marked by ${s.paid_by}` : ""}. This amount does not change any more.`;
    else if (s.days_left > 0) note.textContent = `Opens on the last day, ${shortDate(s.leaving_date)}`;
    else note.textContent = "Not paid yet";
  }

  async function markSettlementPaid() {
    const s = settlementPage.opened;
    if (settlementPage.isSaving) return;
    const input = document.getElementById("settlement-repair-input");
    if (!input.checkValidity()) {
      input.reportValidity();
      return;
    }
    if (document.getElementById("btn-settlement-paid").dataset.asking !== "true") {
      renderSettlementAmount(true);
      return;
    }
    settlementPage.isSaving = true;
    renderSettlementAmount();
    showSettlementSaving(s, openedSettlementAmount());
    try {
      await apiRequest(`${API_BASE}/settlements/pay`, {
        method: "POST",
        body: JSON.stringify({
          shop_id: s.shop_id,
          leaving_date: s.leaving_date,
          amount: openedSettlementAmount(),
          repair: settlementPage.repair,
        }),
        showLoader: false,
      });
      closeModal("settlement-modal");
      settlementPage.justPaid = `${escapeHtml(s.shop_id)}-${s.leaving_date}`;
      await window.cftSaving.done(); // The slip on the page is torn when it can be seen again.
    } catch (err) {
      window.cftSaving.fail();
      showToast(`Not marked as paid. ${err.message}`, "error");
    } finally {
      settlementPage.isSaving = false;
      if (settlementPage.opened === s) renderSettlementAmount();
    }
    await loadSettlements(settlementPage.month);
    // The slip is torn once, not again with the next search or page.
    settlementPage.justPaid = null;
  }

  const isOnSettlementPage = () => document.getElementById("app-main-shell").classList.contains("is-settlement");

  // The bell of the Settlement page: the shops that vacate this month, until they are paid. Nothing else.
  function renderSettlementNotices() {
    const leaving = state.leavingSettlements.filter((s) => !isSettled(s));
    const count = leaving.length;
    renderNoticeHead(
      "Leaving this month",
      count,
      count === 0 ? "No shop is waiting for its settlement this month" : `${count} ${count === 1 ? "shop" : "shops"} in ${formatMonthFull(getTodayLocalDateStr().slice(0, 7))}`,
    );
    document.getElementById("vacate-notice-list").innerHTML = leaving.map(renderNoticeSettlement).join("");
  }

  function renderNoticeSettlement(s) {
    return `
      <button type="button" class="notice-shop" data-notice-settlement="${escapeHtml(s.shop_id)}" data-leaving="${s.leaving_date}">
        <b>${escapeHtml(shortShopNumber(s.shop_numbers.join(", ")))}</b>
        <span><strong>${escapeHtml(s.shop_name)}</strong><small>${s.days_left < 0 ? "Left" : "Leaves"} on ${shortDate(s.leaving_date)}</small></span>
      </button>`;
  }

  async function openNoticeSettlement({ noticeSettlement: shopId, leaving }) {
    closeVacateNotices();
    await openSettlementMonth(leaving.slice(0, 7));
    openSettlement(findSettlement(shopId, leaving));
  }

  function findSettlement(shopId, leaving) {
    return settlementPage.data?.settlements.find((s) => s.shop_id === shopId && s.leaving_date === leaving);
  }

  function initSettlements() {
    initDropMenu("btn-settlement-month", ({ month }) => openSettlementMonth(month));
    initDropMenu("btn-settlement-unsettled", ({ month }) => openSettlementMonth(month, true));
    document.getElementById("settlement-search-input").addEventListener("input", () => {
      settlementPage.at = 1;
      renderSettlements();
    });
    document.getElementById("tab-settlement").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-settlement]");
      if (btn) openSettlement(findSettlement(btn.dataset.settlement, btn.dataset.leaving));
    });
    settlementPage.setFilters = initShopFilter("settlement-filter", (filters, sort) => {
      Object.assign(settlementPage, { filters, sort, at: 1 });
      renderSettlements();
    });
    initShopPager("settlement-pager", "tab-settlement", (page) => {
      settlementPage.at = page;
      renderSettlements();
    });
    document.getElementById("settlement-repair").addEventListener("input", (e) => {
      settlementPage.repair = Math.max(0, Math.round(Number(e.target.value || 0) * 100) / 100);
      renderSettlementAmount();
    });
    document.getElementById("btn-settlement-paid").addEventListener("click", markSettlementPaid);
  }

  // --- Shop history: every owner is a paper folder, sorted by the year of joining ---
  const HISTORY_FOLDERS_PER_PAGE = 8;
  const HISTORY_LINES_PER_PAGE = 10;
  const HISTORY_SHOPS_PER_PAGE = 8;
  const HISTORY_OWNERS_PER_PAGE = 3;
  const HISTORY_MONTHS_PER_PAGE = 3;
  const HISTORY_FOODS_SHOWN = 4;
  // The server takes this much text for all files together, about 3 MB of files.
  const MAX_AGREEMENT_TEXT = 4200000;
  const ARROW_LEFT = '<path d="m15 6-6 6 6 6"/>';
  const ARROW_RIGHT = '<path d="m9 6 6 6-6 6"/>';
  // The folder that is open in the window. Its lists begin with the first page again for every owner.
  const openFolder = { shop: "", owner: "", ownerPage: 0, monthPage: 0, allFoods: false, listPage: 0 };

  async function loadShopHistory() {
    if (getEffectivePermissions().shops === "none") return;
    try {
      state.shopHistory = withoutDeleted(
        "shopHistory",
        (await apiRequest(`${API_BASE}/shop-history`, { showLoader: false })).shops
      );
    } catch (err) {
      showToast(err.message, "error");
    }
    renderShopHistory();
  }

  function matchesHistorySearch(person) {
    const query = document.getElementById("history-search-input").value.trim().toLowerCase();
    if (!query) return true;
    if (/^20\d\d$/.test(query)) return getHistoryYears(person).includes(query);
    if (/^\d+[a-z]?$/.test(query)) return person.numbers.some((n) => shopNumberOnly(n).toLowerCase() === query);
    return [...person.numbers, person.shop_name, person.owner_name, person.menu].some((text) =>
      String(text || "").toLowerCase().includes(query)
    );
  }

  const shopNumberOnly = (number) => number.split(" ").pop();
  const getHistoryKey = (owner) => owner.id || owner.shop_id;
  // Every year in which the shop worked with us. Who joined in 2025 and left in 2027 is in 2025, 2026 and 2027.
  function getHistoryYears({ joined, left, status }) {
    const today = getTodayLocalDateStr();
    const end = status === "active" || left > today ? today : left;
    const first = Number((joined || end || "").slice(0, 4));
    const last = Math.max(first, Number((end || joined || "").slice(0, 4)));
    return first ? Array.from({ length: last - first + 1 }, (_, i) => String(first + i)) : [];
  }

  const isHistoryWindowOpen = () => !document.getElementById("history-modal").classList.contains("hidden");

  // Everyone once, with all their shop numbers. The lowest number first, and in one number the present owner first.
  function getHistoryPeople() {
    const people = new Map();
    (state.shopHistory || []).forEach(({ shop_number: number, owners }) => {
      owners.forEach((owner) => {
        const key = getHistoryKey(owner);
        if (!people.has(key)) people.set(key, { ...owner, numbers: [], ownersSoFar: 0 });
        const person = people.get(key);
        person.numbers.push(number);
        person.ownersSoFar = Math.max(person.ownersSoFar, owners.length);
      });
    });
    const inOrder = (a, b) => a.localeCompare(b, undefined, { numeric: true });
    people.forEach((person) => person.numbers.sort(inOrder));
    return [...people.values()].sort(
      (a, b) =>
        inOrder(shopNumberOnly(a.numbers[0]), shopNumberOnly(b.numbers[0])) ||
        (a.status === "left") - (b.status === "left") ||
        (b.joined || b.left || "").localeCompare(a.joined || a.left || "")
    );
  }

  // [words, date in words, colour of the dot]
  function getOwnerStatus(owner) {
    const end = owner.left ? shortDate(owner.left) : "";
    if (owner.status === "left") return ["Left", end, "is-off"];
    if (owner.status === "vacated") return ["Vacated", end, "is-off"];
    const days = owner.left ? getDaysUntil(owner.left) : null;
    return days !== null && days <= VACATE_NOTICE_DAYS
      ? [`Vacates ${daysLeftText(days)}`, end, "is-soon"]
      : ["Working now", end, ""];
  }

  function historyArrow(name, step, label, isOff) {
    return `<button type="button" class="eq-btn eq-round" ${name}="${step}" aria-label="${label}"${isOff ? " disabled" : ""}>${enquiryIcon(step < 0 ? ARROW_LEFT : ARROW_RIGHT)}</button>`;
  }

  function renderShopHistory() {
    const people = getHistoryPeople();
    document.getElementById("btn-add-past-owner").classList.toggle("hidden", getEffectivePermissions().shops !== "write");

    const found = people.filter(matchesHistorySearch);
    renderHistoryYearMenu(people);
    const year = state.historyYear;
    const inYear = year ? found.filter((p) => getHistoryYears(p).includes(year)) : found;
    const isEmpty = !inYear.length;
    document.getElementById("history-empty").textContent = !isEmpty
      ? ""
      : !state.shopHistory
        ? "Loading the shop history."
        : people.length
          ? `No shop found${year ? ` in ${year}` : ""}.`
          : "No shops yet.";

    const isList = getShopView("shop-history") === "list";
    const perPage = isList ? HISTORY_LINES_PER_PAGE : HISTORY_FOLDERS_PER_PAGE;
    const pageCount = Math.max(1, Math.ceil(inYear.length / perPage));
    state.historyPage = Math.min(Math.max(1, state.historyPage || 1), pageCount);
    const from = (state.historyPage - 1) * perPage;
    const shown = inYear.slice(from, from + perPage);
    const html = isList && shown.length ? historyLinesHtml(shown) : shown.map((p) => folderHtml(p)).join("");
    showShops(document.getElementById("history-rows"), "shop-history", html, !isEmpty);

    document.getElementById("history-pager").classList.toggle("hidden", isEmpty);
    const range = pageCount < 2 ? "" : `${shown.length === 1 ? from + 1 : `${from + 1} to ${from + shown.length}`} of `;
    const nouns = inYear.length === 1 ? "shop" : "shops";
    document.getElementById("history-pager-text").textContent =
      `${range}${inYear.length} ${nouns} that worked with us${year ? ` in ${year}` : ""}`;
    renderPageNumbers("history-pager-nav", state.historyPage, pageCount);

    if (isHistoryWindowOpen()) renderHistoryWindow();
  }

  // The menu of the Year button: every year with a shop, the newest first.
  function renderHistoryYearMenu(people) {
    const counts = new Map();
    people.forEach((p) => getHistoryYears(p).forEach((year) => counts.set(year, (counts.get(year) || 0) + 1)));
    if (state.shopHistory && !counts.has(state.historyYear)) state.historyYear = "";
    const option = (year, name, count) =>
      `<button type="button" role="menuitemradio" data-history-year="${year}" aria-checked="${year === state.historyYear}"><span>${name}</span><small>${count} ${count === 1 ? "shop" : "shops"}</small></button>`;
    const years = [...counts].sort(([a], [b]) => b - a);
    draw("history-year-menu", option("", "All years", people.length) + years.map(([year, count]) => option(year, year, count)).join(""));
    document.getElementById("history-year-name").textContent = state.historyYear || "All years";
    document.getElementById("btn-history-year").classList.toggle("is-on", state.historyYear !== "");
  }

  function initHistoryYearMenu() {
    const btn = document.getElementById("btn-history-year");
    const menu = document.getElementById("history-year-menu");
    const wrap = btn.parentElement;
    const setOpen = (isOpen) => {
      menu.classList.toggle("hidden", !isOpen);
      btn.setAttribute("aria-expanded", String(isOpen));
    };
    btn.addEventListener("click", () => setOpen(menu.classList.contains("hidden")));
    menu.addEventListener("click", (e) => {
      const option = e.target.closest("button");
      if (!option) return;
      Object.assign(state, { historyYear: option.dataset.historyYear, historyPage: 1 });
      setOpen(false);
      btn.focus();
      renderShopHistory();
    });
    document.addEventListener("click", (e) => {
      if (!wrap.contains(e.target)) setOpen(false);
    });
    wrap.addEventListener("keydown", (e) => {
      if (menu.classList.contains("hidden")) return;
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
        btn.focus();
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const options = [...menu.children];
        const from = options.indexOf(document.activeElement);
        const step = e.key === "ArrowDown" ? 1 : -1;
        options[from < 0 ? 0 : (from + step + options.length) % options.length].focus();
      }
    });
  }

  function folderDates({ joined, left, status }) {
    if (joined && left) return `${shortDate(joined)} to ${shortDate(left)}`;
    return joined ? `${status === "left" ? "From" : "Since"} ${shortDate(joined)}` : left ? `Until ${shortDate(left)}` : "No dates given";
  }

  function folderHtml(person) {
    const [status, , look] = getOwnerStatus(person);
    const label = `Shop ${person.numbers.map(shopNumberOnly).join(", ")}`;
    return `
      <button type="button" class="hs-folder${person.status === "left" ? " is-past" : ""}" data-card="${escapeHtml(getHistoryKey(person))}" data-history-open="${escapeHtml(person.numbers[0])}">
        <span class="hs-label"><b>${escapeHtml(label)}</b>${person.ownersSoFar > 1 ? `<small>${person.ownersSoFar} owners so far</small>` : ""}</span>
        <span class="hs-front">
          <strong>${escapeHtml(person.shop_name)}</strong>
          <span class="hs-menu">${escapeHtml(person.menu || "Menu not given")}</span>
          <span class="hs-status"><i class="hs-dot ${look}"></i>${status}</span>
          <span class="hs-dates">${escapeHtml(folderDates(person))}</span>
        </span>
      </button>`;
  }

  // The List view: who worked in which shop number, and from when until when.
  function historyLinesHtml(shown) {
    const head = '<div class="hs-line is-head" aria-hidden="true"><span>Shop</span><span>Name</span><span>Owner</span><span>Joined</span><span>Left</span></div>';
    return head + shown.map((person) => {
      const [status, until, look] = getOwnerStatus(person);
      const label = person.numbers.map(shopNumberOnly).join(", ");
      const end = person.status === "active" ? `<i class="hs-dot ${look}"></i>${status}` : until ? `<span class="hs-word">Left </span>${until}` : "Not given";
      return `
        <button type="button" class="hs-line${person.status === "active" ? "" : " is-past"}" data-card="${escapeHtml(getHistoryKey(person))}" data-history-open="${escapeHtml(person.numbers[0])}" aria-label="${escapeHtml(`${person.shop_name}, Shop ${label}, ${status}. All details`)}">
          <b>${escapeHtml(label)}</b>
          <span class="hs-name"><strong>${escapeHtml(person.shop_name)}</strong><small>${escapeHtml(person.menu || "Menu not given")}</small></span>
          <span class="hs-who">${escapeHtml(person.owner_name || "Not given")}</span>
          <span class="hs-joined">${person.joined ? shortDate(person.joined) : "Not given"}</span>
          <span class="hs-until">${end}</span>
        </button>`;
    }).join("");
  }

  // --- The open folder: one tab for each owner of this shop number ---
  function findHistoryShop(number = openFolder.shop) {
    return (state.shopHistory || []).find((s) => s.shop_number === number);
  }

  function getOpenHistoryOwner() {
    return findHistoryShop()?.owners.find((o) => getHistoryKey(o) === openFolder.owner);
  }

  function chooseHistoryOwner(number, ownerKey) {
    const owners = findHistoryShop(number).owners;
    const place = Math.max(0, owners.findIndex((o) => getHistoryKey(o) === ownerKey));
    Object.assign(openFolder, {
      shop: number,
      owner: getHistoryKey(owners[place]),
      ownerPage: Math.floor(place / HISTORY_OWNERS_PER_PAGE),
      monthPage: 0,
      allFoods: false,
    });
  }

  function openHistoryFolder(number, ownerKey) {
    chooseHistoryOwner(number, ownerKey);
    toggleHistoryShops(false);
    renderHistoryWindow();
    openModal("history-modal");
  }

  function renderHistoryWindow() {
    const shop = findHistoryShop();
    const owner = getOpenHistoryOwner();
    if (!owner) {
      closeModal("history-modal");
      return;
    }
    renderHistoryTabs(shop, owner);
    draw("history-agreement", ownerAgreementHtml(owner));
    draw("history-owner", ownerDetailsHtml(owner, shop.shop_number));
  }

  function renderHistoryTabs({ shop_number: number, owners }, owner) {
    const shops = state.shopHistory;
    const at = shops.findIndex((s) => s.shop_number === number);
    const lastPage = Math.ceil(owners.length / HISTORY_OWNERS_PER_PAGE) - 1;
    openFolder.ownerPage = Math.min(openFolder.ownerPage, lastPage);
    const from = openFolder.ownerPage * HISTORY_OWNERS_PER_PAGE;
    const turn = (step, label, path) =>
      `<button type="button" class="is-turn" data-history-owners="${step}" aria-label="${label}">${enquiryIcon(path)}</button>`;
    const tabs = owners.slice(from, from + HISTORY_OWNERS_PER_PAGE).map((o) => {
      const time = o.status === "active" ? "now" : o.left ? `left ${formatMonthShort(o.left.slice(0, 7))}` : "left";
      return `<button type="button" data-history-owner="${escapeHtml(getHistoryKey(o))}" aria-pressed="${o === owner}"><span>${escapeHtml(o.shop_name)}</span><small>${time}</small></button>`;
    });
    if (from > 0) tabs.unshift(turn(-1, "Newer owners", ARROW_LEFT));
    if (openFolder.ownerPage < lastPage) tabs.push(turn(1, "Older owners", ARROW_RIGHT));
    const canAdd = getEffectivePermissions().shops === "write";
    draw(
      "history-tabs",
      `<div class="hs-tabs" role="group" aria-label="Owners of ${escapeHtml(number)}">${tabs.join("")}${
        canAdd
          ? `<button type="button" class="eq-btn eq-round" data-history-add aria-label="Add older owner of ${escapeHtml(number)}" title="Add older owner">${enquiryIcon('<path d="M12 5v14M5 12h14"/>')}</button>`
          : ""
      }</div>
      <div class="hs-step">
        ${historyArrow("data-history-step", -1, "Shop before", at <= 0)}
        <button type="button" id="btn-history-shops" class="eq-btn" aria-haspopup="true" aria-expanded="${isHistoryListOpen()}" aria-controls="history-shops">${escapeHtml(number)}${enquiryIcon('<path d="m6 9 6 6 6-6"/>')}</button>
        ${historyArrow("data-history-step", 1, "Next shop", at >= shops.length - 1)}
      </div>`
    );
  }

  const isHistoryListOpen = () => !document.getElementById("history-shops").classList.contains("hidden");

  // The list of all shop numbers, under the button with the number.
  function toggleHistoryShops(isOpen) {
    document.getElementById("history-shops").classList.toggle("hidden", !isOpen);
    document.getElementById("btn-history-shops")?.setAttribute("aria-expanded", String(isOpen));
    if (isOpen) {
      const at = state.shopHistory.findIndex((s) => s.shop_number === openFolder.shop);
      openFolder.listPage = Math.floor(at / HISTORY_SHOPS_PER_PAGE);
      renderHistoryShops();
      document.querySelector('#history-shops [aria-pressed="true"]')?.focus({ preventScroll: true });
    }
  }

  function renderHistoryShops() {
    const shops = state.shopHistory;
    const lastPage = Math.ceil(shops.length / HISTORY_SHOPS_PER_PAGE) - 1;
    openFolder.listPage = Math.min(Math.max(0, openFolder.listPage), lastPage);
    const from = openFolder.listPage * HISTORY_SHOPS_PER_PAGE;
    const shown = shops.slice(from, from + HISTORY_SHOPS_PER_PAGE);
    const rows = shown.map(({ shop_number: number, owners }) => {
      const now = owners.find((o) => o.status === "active");
      return `
        <button type="button" data-history-shop="${escapeHtml(number)}" aria-pressed="${number === openFolder.shop}">
          <b>${escapeHtml(shopNumberOnly(number))}</b>
          <span>${escapeHtml(now?.shop_name || "Empty now")}<small>${owners.length} ${owners.length === 1 ? "owner" : "owners"} so far</small></span>
        </button>`;
    });
    const nav =
      lastPage > 0
        ? `<footer><p>${from + 1} to ${from + shown.length} of ${shops.length} shops</p>${historyArrow("data-history-list", -1, "Shops before", openFolder.listPage === 0)}${historyArrow("data-history-list", 1, "More shops", openFolder.listPage === lastPage)}</footer>`
        : "";
    draw("history-shops", rows.join("") + nav);
  }

  function timeBetween(fromDate, toDate) {
    const [y1, m1, d1] = fromDate.slice(0, 10).split("-").map(Number);
    const [y2, m2, d2] = toDate.slice(0, 10).split("-").map(Number);
    let months = (y2 - y1) * 12 + m2 - m1;
    let days = d2 - d1;
    if (days < 0) {
      months -= 1;
      days += new Date(y2, m2 - 1, 0).getDate();
    }
    const part = (count, noun) => count > 0 && `${count} ${noun}${count === 1 ? "" : "s"}`;
    const parts = [part(Math.floor(months / 12), "year"), part(months % 12, "month"), part(days, "day")].filter(Boolean);
    return parts.slice(0, 2).join(", ") || "1 day";
  }

  // From joining until the end of the agreement. The round mark is today.
  function ownerTimeHtml(owner) {
    const { joined, left } = owner;
    const [status, , look] = getOwnerStatus(owner);
    const today = getTodayLocalDateStr();
    const isActive = owner.status === "active";
    const last = isActive ? today : left;
    let note = "";
    if (joined && last) {
      note = last < joined ? "Not started yet" : isActive ? `${timeBetween(joined, last)} so far` : `after ${timeBetween(joined, last)}`;
    }
    const share = !isActive
      ? 100
      : joined && left && left > joined
        ? Math.min(98.5, Math.max(1.5, ((Date.parse(today) - Date.parse(joined)) / (Date.parse(left) - Date.parse(joined))) * 100))
        : null;
    const end = (date, label) => `<div><b>${date ? shortDate(date) : "Not given"}</b>${label}</div>`;
    return `
      <div class="hs-span${isActive ? "" : " is-past"}">
        <div class="hs-track" aria-hidden="true">${share === null ? "" : `<i style="width:${share.toFixed(2)}%"></i>`}${isActive && share !== null ? `<s style="left:${share.toFixed(2)}%"></s>` : ""}</div>
        <div class="hs-ends">${end(joined, "Joined")}<div><b><i class="hs-dot ${look}"></i>${status}</b>${note}</div>${end(left, isActive ? "Agreement ends" : "Last day")}</div>
      </div>`;
  }

  function historyMoney(value) {
    if (value === null || value === undefined) return '<strong class="is-unknown">Not known</strong>';
    const [rupees, paise] = formatCurrency(value).split(".");
    return `<strong>${rupees}${Number(paise) ? `<i>.${paise}</i>` : ""}</strong>`;
  }

  function ownerMoneyHtml(owner) {
    const box = (label, value, note = "") =>
      `<div><dt>${label}</dt><dd>${historyMoney(value)}${note ? `<small>${note}</small>` : ""}</dd></div>`;
    const boxes = [
      box("Advance paid", owner.advance),
      box("Total paid", owner.total_paid, owner.total_paid === null ? "" : "from all bills"),
      box(owner.status === "left" ? "Pending when they left" : "Pending", owner.pending),
    ];
    if (owner.settlement) {
      const { amount, is_paid: isPaid, paid_on: paidOn } = owner.settlement;
      const label =
        amount < 0
          ? isPaid ? "Collected at the end" : "Still to collect"
          : isPaid ? "Advance paid back" : "Advance to pay back";
      boxes.push(box(label, Math.abs(amount), isPaid && paidOn ? `on ${shortDate(paidOn)}` : "after the pending amount"));
    }
    return `<dl class="hs-money">${boxes.join("")}</dl>`;
  }

  function ownerFoodsHtml(owner) {
    const foods = (owner.menu || "").split(",").map((food) => food.trim()).filter(Boolean);
    if (!foods.length) return '<p class="hs-none">Not given</p>';
    const more = foods.length - HISTORY_FOODS_SHOWN;
    const shown = openFolder.allFoods ? foods : foods.slice(0, HISTORY_FOODS_SHOWN);
    const button =
      more > 0
        ? `<button type="button" data-history-foods>${openFolder.allFoods ? "Show less" : `${more} more`}</button>`
        : "";
    return `<ul class="${openFolder.allFoods ? "is-all" : ""}">${shown.map((food) => `<li title="${escapeHtml(food)}">${escapeHtml(food)}</li>`).join("")}</ul>${button}`;
  }

  function ownerMonthsHtml(owner) {
    const none = (text) => `<h4>Payments by month</h4><p class="hs-none">${text}</p>`;
    if (getEffectivePermissions().billing === "none") return none("You cannot see the payments.");
    if (!owner.months) return none("Only the total is saved for this owner.");
    if (!owner.months.length) return none("No bills yet.");
    const lastPage = Math.ceil(owner.months.length / HISTORY_MONTHS_PER_PAGE) - 1;
    openFolder.monthPage = Math.min(Math.max(0, openFolder.monthPage), lastPage);
    const from = openFolder.monthPage * HISTORY_MONTHS_PER_PAGE;
    const rows = owner.months
      .slice(from, from + HISTORY_MONTHS_PER_PAGE)
      .map(
        (m) =>
          `<tr><th scope="row">${escapeHtml(formatMonthShort(m.month))}</th><td>${formatCurrency(m.bill)}</td><td>${formatCurrency(m.paid)}</td><td>${formatCurrency(m.pending)}</td></tr>`
      )
      .join("");
    const nav =
      lastPage > 0
        ? `<span>${historyArrow("data-history-months", -1, "Newer months", openFolder.monthPage === 0)}${historyArrow("data-history-months", 1, "Older months", openFolder.monthPage === lastPage)}</span>`
        : "";
    return `
      <h4>Payments by month${nav}</h4>
      <table>
        <thead><tr><th scope="col">Month</th><th scope="col">Bill</th><th scope="col">Paid</th><th scope="col">Pending</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>`;
  }

  const HISTORY_BIN = enquiryIcon('<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5M14 11v5"/>');

  // One line below the details. The real pages have the Aadhaar and PAN, and load only when somebody opens them.
  function ownerAgreementHtml(owner) {
    const canChange = canApproveEnquiries() && getEffectivePermissions().shops === "write";
    const line = (text, buttons = "") => `<h4>Agreement</h4><p>${text}</p>${buttons && `<div>${buttons}</div>`}`;
    const button = (action, name) => `<button type="button" class="eq-btn" data-history-agreement="${action}">${name}</button>`;
    if (!owner.agreement) return line("Not in the app", canChange ? button("add", "Add signed copy") : "");
    if (!canApproveEnquiries()) return line("You cannot open agreements. The MD can allow it in Access.");
    const isSigned = owner.agreement === "signed";
    const remove = `<button type="button" class="eq-btn eq-round" data-history-agreement="remove" aria-label="Remove the signed copy" title="Remove the signed copy">${HISTORY_BIN}</button>`;
    return line(
      isSigned ? "Signed copy" : "Made in the app",
      button("view", "View") + button("download", "Download") + (isSigned && canChange ? remove : "")
    );
  }

  // Everything about one owner of the open shop number.
  function ownerDetailsHtml(owner, number) {
    const field = (label, text) =>
      `<div><dt>${label}</dt><dd title="${escapeHtml(text)}">${escapeHtml(text)}</dd></div>`;
    const canDelete = owner.id && getEffectivePermissions().shops === "write";
    return `
      ${
        canDelete
          ? `<button type="button" class="eq-btn eq-round hs-bin" data-history-delete="${escapeHtml(owner.id)}" aria-label="Delete ${escapeHtml(owner.shop_name)} from the history" title="Delete from the history">${HISTORY_BIN}</button>`
          : ""
      }
      <h3 id="history-owner-name" class="${canDelete ? "has-bin" : ""}">${escapeHtml(owner.shop_name)}</h3>
      <p>${escapeHtml([owner.owner_name, number].filter(Boolean).join(", "))}</p>
      ${ownerTimeHtml(owner)}
      ${ownerMoneyHtml(owner)}
      <dl class="hs-facts">
        ${field("Phone", owner.phone || "Not given")}
        ${field("Email", owner.email || "Not given")}
        ${field("Rent", owner.rent === null || owner.rent === undefined ? "Not known" : `${formatCurrency(owner.rent).replace(/\.00$/, "")} a month`)}
      </dl>
      <div class="hs-parts">
        <section><h4>Menu</h4>${ownerFoodsHtml(owner)}</section>
        <section>${ownerMonthsHtml(owner)}</section>
      </div>`;
  }

  const getOwnerAgreementUrl = (owner) => `${API_BASE}/shop-history/${encodeURIComponent(getHistoryKey(owner))}/agreement`;

  async function openOwnerAgreement(owner, number, isDownload) {
    const pdf = await apiRequest(getOwnerAgreementUrl(owner));
    if (!isDownload) {
      const note = owner.agreement === "signed" ? "This is the signed copy." : STAMP_NOTE;
      showAgreement(pdf, owner.shop_name, number, `${[number, owner.owner_name].filter(Boolean).join(", ")}. ${note}`);
      return;
    }
    const link = document.createElement("a");
    link.href = URL.createObjectURL(pdf);
    link.download = getAgreementFileName(owner.shop_name, number);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  }

  function readAsText(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("This file cannot be opened. Please choose another one."));
      reader.readAsDataURL(file);
    });
  }

  // One PDF, or photos of the pages. The photos are made smaller first.
  async function readAgreementFiles(files) {
    const isPdf = (file) => file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    if (files.some(isPdf) && files.length > 1) throw new Error("Choose one PDF, or only photos.");
    if (files.length > 20) throw new Error("Choose up to 20 photos.");
    const texts = isPdf(files[0])
      ? [(await readAsText(files[0])).replace(/^data:[^,]*,/, "data:application/pdf;base64,")]
      : await Promise.all(files.map((file) => window.shrinkMenuPhoto(file, { maxSide: 1400, quality: 0.7 })));
    if (texts.join("").length > MAX_AGREEMENT_TEXT) {
      throw new Error(isPdf(files[0]) ? "This PDF is over 3 MB. Please scan it in a smaller size." : "These photos are too big. Please add fewer photos, or one PDF.");
    }
    return texts;
  }

  async function addSignedAgreement(owner, number, files) {
    window.cftSaving.show("signedCopy", {
      name: owner.shop_name,
      label: "Shop",
      value: shopNumberOnly(number),
      art: { shop: number, name: owner.shop_name },
    });
    try {
      const body = JSON.stringify({ files: await readAgreementFiles(files) });
      await apiRequest(getOwnerAgreementUrl(owner), { method: "POST", showLoader: false, body });
    } catch (err) {
      window.cftSaving.fail();
      showToast(err.message, "error");
      return;
    }
    const loaded = loadShopHistory();
    await window.cftSaving.done();
    await loaded;
  }

  async function removeSignedAgreement(owner) {
    const text = `The signed copy of ${owner.shop_name} will be deleted. ${UNDO_HINT}`;
    if (!(await confirmAction(text, "Remove the signed copy", "Yes, Remove"))) return;
    const key = getHistoryKey(owner);
    const { branch } = state;
    const getText = () => isHistoryWindowOpen() && openFolder.owner === key && document.querySelector("#history-agreement p");
    await deleteWithUndo({
      label: "Signed copy",
      sources: [getText()].filter(Boolean),
      hide: {
        shopHistory: (shops) =>
          shops.map((shop) => ({
            ...shop,
            owners: shop.owners.map((o) => (getHistoryKey(o) === key ? { ...o, agreement: null } : o)),
          })),
      },
      render: renderShopHistory,
      reload: loadShopHistory,
      findBack: () => getText() || undefined,
      request: () =>
        apiRequest(getOwnerAgreementUrl(owner), { method: "DELETE", branch, showLoader: false, isPendingDelete: true }),
      onDeleted: loadShopHistory,
    });
  }

  function handleAgreementAction(action) {
    const owner = getOpenHistoryOwner();
    const number = openFolder.shop;
    if (action === "add") {
      const input = document.getElementById("history-agreement-files");
      input.value = "";
      input.onchange = () => input.files.length && addSignedAgreement(owner, number, [...input.files]);
      input.click();
      return;
    }
    const task = action === "remove" ? removeSignedAgreement(owner) : openOwnerAgreement(owner, number, action === "download");
    task.catch((err) => showToast(err.message, "error"));
  }

  async function deletePastOwner(id) {
    const owner = state.shopHistory.flatMap((s) => s.owners).find((o) => o.id === id);
    const ok = await confirmAction(
      `${owner.shop_name} and its payments will be taken out of the shop history. ${UNDO_HINT}`,
      "Delete from the history",
      "Yes, Delete"
    );
    if (!ok) return;
    const { branch } = state;
    let isOpen = true;
    await deleteWithUndo({
      label: owner.shop_name,
      // The whole folder falls into the bin.
      sources: [document.querySelector("#history-modal .modal-card")],
      hide: {
        shopHistory: (shops) =>
          shops
            .map((shop) => ({ ...shop, owners: shop.owners.filter((o) => o.id !== id) }))
            .filter((shop) => shop.owners.length > 0),
      },
      render: () => {
        if (isOpen) closeModal("history-modal");
        isOpen = false;
        renderShopHistory();
      },
      reload: loadShopHistory,
      findBack: () => document.querySelector(`#history-rows [data-card="${CSS.escape(id)}"]`) || undefined,
      request: () =>
        apiRequest(`${API_BASE}/shop-history/${encodeURIComponent(id)}`, {
          method: "DELETE",
          branch,
          showLoader: false,
          isPendingDelete: true,
        }),
      onDeleted: loadShopHistory,
    });
  }

  // --- The window for an older owner, typed in by hand ---
  function getPastOwnerFields() {
    return [...document.querySelectorAll("#past-owner-form [name]")];
  }

  function openPastOwnerWindow(number = "") {
    document.getElementById("past-owner-form").reset();
    const today = getTodayLocalDateStr();
    getPastOwnerFields().forEach((el) => {
      el.closest(".shop-win-field").classList.remove("is-missing");
      if (el.type === "date") el.max = today;
    });
    document.getElementById("past-owner-message").textContent = "";
    const field = document.getElementById("past-owner-number");
    // This is also the value reset() goes back to, so the filled number does not count as typed.
    field.defaultValue = number;
    openModal("past-owner-modal");
    (number ? document.getElementById("past-owner-shop-name") : field).focus();
  }

  function attemptClosePastOwnerModal() {
    if (getPastOwnerFields().some((el) => el.value !== el.defaultValue)) {
      state.unsavedGuardContext = "past-owner";
      openModal("unsaved-changes-modal");
      return;
    }
    closeModal("past-owner-modal");
  }

  async function savePastOwner() {
    const form = document.getElementById("past-owner-form");
    const message = document.getElementById("past-owner-message");
    const fields = getPastOwnerFields();
    const missing = fields.filter((el) => el.required && !el.value.trim());
    fields.forEach((el) => el.closest(".shop-win-field").classList.toggle("is-missing", missing.includes(el)));
    if (missing.length) {
      message.textContent = "Please fill in the fields with a star.";
      missing[0].focus();
      return;
    }
    if (!form.reportValidity()) return;
    const body = Object.fromEntries(fields.map((el) => [el.name, el.value.trim() || null]));
    if (!/\d/.test(body.shop_number)) {
      message.textContent = "Type the shop number, for example 3.";
      return;
    }
    if (body.left < body.joined) {
      message.textContent = "The leaving date must be after the joining date.";
      return;
    }
    message.textContent = "";
    const number = body.shop_number.replace(/^shop\s*/i, "");
    window.cftSaving.show("pastOwner", {
      name: body.shop_name,
      label: `Shop ${number}`,
      value: `${formatMonthShort(body.joined.slice(0, 7))} to ${formatMonthShort(body.left.slice(0, 7))}`,
      art: { shop: `Shop ${number}`, name: body.shop_name, menu: body.menu || "" },
    });
    try {
      await apiRequest(`${API_BASE}/shop-history`, {
        method: "POST",
        showLoader: false,
        body: JSON.stringify(body),
      });
    } catch (err) {
      window.cftSaving.fail();
      message.textContent = err.message;
      return;
    }
    closeModal("past-owner-modal");
    document.getElementById("history-search-input").value = "";
    state.historyYear = "";
    // The page with the new owner opens.
    const loaded = loadShopHistory().then(() => {
      const at = getHistoryPeople().findIndex((p) => p.shop_name === body.shop_name && p.joined === body.joined);
      const perPage = getShopView("shop-history") === "list" ? HISTORY_LINES_PER_PAGE : HISTORY_FOLDERS_PER_PAGE;
      state.historyPage = Math.floor(Math.max(0, at) / perPage) + 1;
      renderShopHistory();
    });
    await window.cftSaving.done();
    await loaded;
  }

  function initShopHistory() {
    const byId = (id) => document.getElementById(id);
    // The clicked button was drawn again: keep the keyboard where it was.
    const focusAgain = (selector) => document.querySelector(selector)?.focus({ preventScroll: true });
    // At the last page this arrow is off, so the other one gets the keyboard.
    const arrowAgain = (name, step) =>
      focusAgain(document.querySelector(`[${name}="${step}"]:not(:disabled)`) ? `[${name}="${step}"]` : `[${name}]:not(:disabled)`);

    byId("history-search-input").addEventListener("input", () => {
      state.historyPage = 1;
      renderShopHistory();
    });
    initHistoryYearMenu();
    initShopPager("history-pager", "tab-shop-history", (page) => {
      state.historyPage = page;
      renderShopHistory();
    });
    byId("history-rows").addEventListener("click", (e) => {
      const card = e.target.closest("[data-history-open]");
      if (card) openHistoryFolder(card.dataset.historyOpen, card.dataset.card);
    });

    byId("history-modal").addEventListener("click", (e) => {
      const btn = e.target.closest("button");
      if (isHistoryListOpen() && !e.target.closest("#history-shops, #btn-history-shops")) toggleHistoryShops(false);
      if (!btn) return;
      const { historyOwner, historyOwners, historyAdd, historyStep, historyShop, historyList } = btn.dataset;
      const { historyMonths, historyFoods, historyAgreement, historyDelete } = btn.dataset;
      if (btn.id === "btn-history-shops") {
        toggleHistoryShops(!isHistoryListOpen());
      } else if (historyAgreement) {
        handleAgreementAction(historyAgreement);
      } else if (historyDelete) {
        deletePastOwner(historyDelete).catch((err) => showToast(err.message, "error"));
      } else if (historyAdd !== undefined) {
        openPastOwnerWindow(openFolder.shop);
      } else if (historyList) {
        openFolder.listPage += Number(historyList);
        renderHistoryShops();
        arrowAgain("data-history-list", historyList);
      } else if (historyShop) {
        chooseHistoryOwner(historyShop);
        toggleHistoryShops(false);
        renderHistoryWindow();
        focusAgain("#btn-history-shops");
      } else if (historyStep) {
        const at = state.shopHistory.findIndex((s) => s.shop_number === openFolder.shop);
        chooseHistoryOwner(state.shopHistory[at + Number(historyStep)].shop_number);
        renderHistoryWindow();
        arrowAgain("data-history-step", historyStep);
      } else if (historyOwner) {
        chooseHistoryOwner(openFolder.shop, historyOwner);
        renderHistoryWindow();
        focusAgain('#history-tabs [aria-pressed="true"]');
      } else if (historyOwners) {
        openFolder.ownerPage += Number(historyOwners);
        renderHistoryWindow();
        arrowAgain("data-history-owners", historyOwners);
      } else if (historyMonths) {
        openFolder.monthPage += Number(historyMonths);
        renderHistoryWindow();
        arrowAgain("data-history-months", historyMonths);
      } else if (historyFoods !== undefined) {
        openFolder.allFoods = !openFolder.allFoods;
        renderHistoryWindow();
        focusAgain("[data-history-foods]");
      }
    });

    byId("btn-add-past-owner").addEventListener("click", () => openPastOwnerWindow());
    const form = byId("past-owner-form");
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      savePastOwner();
    });
    form.addEventListener("input", (e) => {
      e.target.closest(".shop-win-field")?.classList.remove("is-missing");
      byId("past-owner-message").textContent = "";
    });
  }

  let pendingDeleteCallback = null;

  function openDeleteConfirmModal(targetLabel, onConfirm) {
    const msgEl = document.getElementById("delete-confirm-message");
    msgEl.textContent = `Are you sure you want to delete ${targetLabel}? This will permanently remove the shop along with all its EB readings and Monthly Billing records. The owner and the total paid stay in the shop history. ${UNDO_HINT}`;
    pendingDeleteCallback = onConfirm;
    const confirmBtn = document.getElementById("btn-confirm-delete-action");
    confirmBtn.disabled = false;
    confirmBtn.textContent = "Yes, Delete";
    openModal("delete-confirm-modal");
  }

  function initShopForm() {
    initShopsList();
    initShopWindow();
    initEnquiries();
    initShopHistory();
    initSettlements();
    document
      .getElementById("btn-confirm-delete-action")
      .addEventListener("click", async () => {
        if (!pendingDeleteCallback) return;
        const confirmBtn = document.getElementById("btn-confirm-delete-action");
        confirmBtn.disabled = true;
        confirmBtn.textContent = "Deleting...";
        try {
          const runDelete = pendingDeleteCallback;
          pendingDeleteCallback = null;
          closeModal("delete-confirm-modal");
          await runDelete();
        } catch (err) {
          showToast(err.message || "Failed to delete shop(s).", "error");
        } finally {
          confirmBtn.disabled = false;
          confirmBtn.textContent = "Yes, Delete";
        }
      });

    const enterShopsSelectMode = () => {
      state.isShopSelectionMode = true;
      state.selectedShopIds.clear();
      if (!window.history.state || !window.history.state.shopsSelectMode) {
        window.history.pushState({ shopsSelectMode: true }, "");
      }
      renderShopsCards();
    };

    const exitShopsSelectMode = (fromPopstate = false, forceExit = false) => {
      if (!state.isShopSelectionMode && !fromPopstate) return;
      if (!forceExit && state.isShopSelectionMode && state.selectedShopIds.size > 0) {
        if (fromPopstate) {
          window.history.pushState({ shopsSelectMode: true }, "");
        }
        state.bulkExitGuardContext = "shops";
        const msgEl = document.getElementById("bulk-mail-exit-msg");
        if (msgEl) {
          msgEl.textContent = `Please uncheck the selected shops (${state.selectedShopIds.size}) before exiting.`;
        }
        openModal("bulk-mail-exit-modal");
        return;
      }
      state.isShopSelectionMode = false;
      state.selectedShopIds.clear();
      renderShopsCards();
      if (!fromPopstate && window.history.state && window.history.state.shopsSelectMode) {
        _ignoringShopsPopstate = true;
        window.history.back();
      }
    };
    state._exitShopsSelectMode = exitShopsSelectMode;

    const shopNumSelectEl = document.getElementById("shop-numbers-select");
    const shopNumInputEl = document.getElementById("shop-numbers-raw");
    const shopSnoEl = document.getElementById("shop-sno");
    if (shopNumSelectEl) {
      shopNumSelectEl.addEventListener("change", () => {
        const val = shopNumSelectEl.value || "";
        if (shopNumInputEl) shopNumInputEl.value = val;
        const m = val.match(/\d+/);
        const shopSizeEl = document.getElementById("shop-size");
        if (m) {
          const num = parseInt(m[0], 10);
          if (shopSnoEl) shopSnoEl.value = String(num);
          if (shopSizeEl && !document.getElementById("shop-form-id")?.value) {
            const { nextNumber } = computeShopNumberSlots();
            if (num === nextNumber) {
              shopSizeEl.value = "";
            } else if (state.deletedSlots && state.deletedSlots[num] !== undefined) {
              shopSizeEl.value = state.deletedSlots[num];
            }
          }
        }
      });
    }
    if (shopNumInputEl) {
      shopNumInputEl.addEventListener("input", () => {
        if (document.getElementById("shop-form-id")?.value) return;
        const m = (shopNumInputEl.value || "").match(/\d+/);
        if (shopSnoEl && m) {
          shopSnoEl.value = String(parseInt(m[0], 10));
        }
      });
    }

    document
      .getElementById("btn-add-shop")
      .addEventListener("click", async () => {
        await refreshDeletedSlots();
        openShopEditForm(null);
      });
    const toggleSelectBtn = document.getElementById("btn-toggle-shop-select");
    if (toggleSelectBtn) {
      toggleSelectBtn.addEventListener("click", () => {
        if (state.isShopSelectionMode) exitShopsSelectMode();
        else enterShopsSelectMode();
      });
    }

    const cancelSelectBtn = document.getElementById("btn-cancel-shop-select");
    if (cancelSelectBtn) {
      cancelSelectBtn.addEventListener("click", () => {
        exitShopsSelectMode();
      });
    }

    document.addEventListener("click", (e) => {
      // A button that is already gone was a page button or a card, drawn again by its own click.
      if (!state.isShopSelectionMode || !e.target.isConnected) return;
      const bulkExitEl = document.getElementById("bulk-mail-exit-modal");
      if (bulkExitEl && !bulkExitEl.classList.contains("hidden")) return;
      const delConfirmEl = document.getElementById("delete-confirm-modal");
      if (delConfirmEl && !delConfirmEl.classList.contains("hidden")) return;
      const shopModalEl = document.getElementById("shop-modal");
      if (shopModalEl && !shopModalEl.classList.contains("hidden")) return;
      if (
        e.target.closest("#bulk-mail-exit-modal") ||
        e.target.closest("#delete-confirm-modal") ||
        e.target.closest(".bin-stage") ||
        e.target.closest("#shop-selection-controls") ||
        e.target.closest("#btn-toggle-shop-select") ||
        e.target.closest("#shops-card-grid [data-card]") ||
        e.target.closest(".view-menu") ||
        e.target.closest("#shops-pager") ||
        e.target.closest("#shops-list .bill-search") ||
        e.target.closest("#shops-status-filter") ||
        e.target.closest("#btn-add-shop")
      ) {
        return;
      }
      exitShopsSelectMode();
    });

    const selectToggleBtn = document.getElementById("btn-toggle-shop-select");
    const selectionControls = document.getElementById("shop-selection-controls");
    const canWriteShops = getEffectivePermissions().shops === "write";
    if (!canWriteShops) {
      state.isShopSelectionMode = false;
      state.selectedShopIds.clear();
    }
    if (selectToggleBtn) {
      selectToggleBtn.classList.toggle("hidden", !canWriteShops);
      selectToggleBtn.setAttribute("aria-pressed", String(state.isShopSelectionMode));
    }
    if (selectionControls) {
      selectionControls.classList.toggle(
        "hidden",
        !canWriteShops || !state.isShopSelectionMode
      );
    }

    const selectAllEl = document.getElementById("select-all-shops");
    selectAllEl.addEventListener("change", () => {
      // Only the shops that match the filter and the search.
      getMatchingShops().forEach((s) => {
        if (selectAllEl.checked) state.selectedShopIds.add(s.id);
        else state.selectedShopIds.delete(s.id);
      });
      renderShopsCards();
    });

    document
      .getElementById("btn-delete-selected-shops")
      .addEventListener("click", () => {
        const ids = Array.from(state.selectedShopIds);
        if (ids.length === 0) return;

        openDeleteConfirmModal(`${ids.length} selected shop(s)`, async () => {
          const cards = [...document.querySelectorAll("#shops-card-grid .is-selected")].filter((card) => {
            const box = card.getBoundingClientRect();
            return box.bottom > 0 && box.top < window.innerHeight;
          });
          const body = JSON.stringify({ shop_ids: ids });
          const { branch } = state;
          await deleteShops({
            ids,
            label: ids.length === 1 ? "1 shop" : `${ids.length} shops`,
            sources: cards,
            onDropped: () => {
              state.selectedShopIds.clear();
              state.isShopSelectionMode = false;
              if (ids.includes(state.selectedBillingShopId)) showBillingGridView();
              if (ids.includes(state.selectedEbShopId)) state.selectedEbShopId = "";
              syncShopSelectionUI();
            },
            request: () =>
              apiRequest(`${API_BASE}/shops/bulk-delete`, { method: "POST", body, branch, showLoader: false, isPendingDelete: true }),
            message: (result) =>
              `Deleted ${result.deleted_count ?? result.deleted_shops} shop(s), ${result.deleted_eb ?? result.deleted_eb_records} EB record(s), and ${result.deleted_bills} bill(s).`,
          });
        });
      });

    document
      .getElementById("btn-modal-edit-shop")
      .addEventListener("click", () => {
        if (isShopWindowEditing()) {
          document.getElementById("shop-form").requestSubmit();
          return;
        }
        const shop = state.shops.find((s) => s.id === state.activeShopModalId);
        if (shop) openShopEditForm(shop);
      });

    const copyShopBtn = document.getElementById("btn-modal-copy-shop");
    if (copyShopBtn) {
      copyShopBtn.addEventListener("click", async () => {
        const shop = state.shops.find((s) => s.id === state.activeShopModalId);
        if (!shop) return;
        const lines = [
          `Shop: ${shop.shop_name || "-"}`,
          `Contact: ${shop.contact_number || "-"}`,
          `Email: ${shop.email_id || "-"}`,
          `GSTIN: ${shop.gst_number || "-"}`,
        ].join("\n");
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(lines);
          }
          showToast("Shop details copied to clipboard.");
        } catch (_err) {
          showToast("Could not copy to clipboard.", "error");
        }
      });
    }

    const cancelShopEditBtn = document.getElementById("btn-cancel-shop-edit");
    if (cancelShopEditBtn) {
      cancelShopEditBtn.addEventListener("click", () => {
        const shop = state.shops.find((s) => s.id === state.activeShopModalId);
        if (shop) {
          openShopViewModal(shop);
        } else {
          closeModal("shop-modal");
        }
      });
    }

    document
      .getElementById("btn-modal-delete-shop")
      .addEventListener("click", () => {
        const shopId = state.activeShopModalId;
        if (!shopId) return;
        const shop = state.shops.find((s) => s.id === shopId);
        const shopLabel = shop ? `"${shop.shop_name}"` : "this shop";

        openDeleteConfirmModal(shopLabel, async () => {
          const { branch } = state;
          await deleteShops({
            ids: [shopId],
            label: shop ? shop.shop_name : "Shop",
            sources: [document.querySelector("#shop-modal .modal-card")],
            onDropped: () => {
              state.selectedShopIds.delete(shopId);
              if (state.selectedBillingShopId === shopId) showBillingGridView();
              if (state.selectedEbShopId === shopId) state.selectedEbShopId = "";
              if (state.activeShopModalId === shopId) closeModal("shop-modal");
            },
            request: () =>
              apiRequest(`${API_BASE}/shops/${encodeURIComponent(shopId)}`, {
                method: "DELETE",
                branch,
                showLoader: false,
                isPendingDelete: true,
              }),
            message: () => "Shop and linked EB/billing records deleted.",
          });
        });
      });

    document
      .getElementById("shop-form")
      .addEventListener("submit", async (e) => {
        e.preventDefault();
        await saveShopForm();
      });
  }

  // --- EB & Dynamic Sub-Meters ---
  function getEbShopNumberInfo(rec) {
    const shop = (state.shops || []).find((s) => s.id === rec.shop_id);
    const nums =
      (rec.shop_numbers && rec.shop_numbers.length ? rec.shop_numbers : null) ||
      (shop && shop.shop_numbers && shop.shop_numbers.length ? shop.shop_numbers : null);
    let raw =
      rec.shop_number ||
      rec.shop_no ||
      rec.unit_no ||
      (shop && (shop.shop_number || shop.shop_no || shop.unit_no)) ||
      (nums ? nums.join(", ") : "") ||
      rec.shop_numbers_raw ||
      (shop && shop.shop_numbers_raw) ||
      "";
    raw = String(raw).trim();
    const numMatch = raw.match(/\d+/);
    const sortKey = numMatch ? parseInt(numMatch[0], 10) : Number.MAX_SAFE_INTEGER;
    let label = "-";
    if (raw) {
      if (/^shop\s*-\s*/i.test(raw)) {
        label = raw.replace(/^shop\s*-\s*/i, "Shop-");
      } else if (/^shop\s+/i.test(raw)) {
        label = raw.replace(/^shop\s+/i, "Shop-");
      } else {
        label = `Shop-${raw}`;
      }
    }
    return { label, sortKey };
  }

  const EB_DIAL_MARKS = 36;

  function formatEbNumber(value) {
    return Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });
  }

  // Draws the marks of the dial from one position up to another, around three quarters of a circle.
  function ebDialMarks(from, to) {
    let path = "";
    for (let i = from; i < to; i++) {
      const angle = ((135 + (270 * i) / (EB_DIAL_MARKS - 1)) * Math.PI) / 180;
      const point = (r) =>
        `${(60 + r * Math.cos(angle)).toFixed(1)} ${(60 + r * Math.sin(angle)).toFixed(1)}`;
      path += `M${point(44)}L${point(55)}`;
    }
    return path;
  }

  // While the numbers count, the dial fills mark by mark.
  window.cftMotion.PARTS.dial = (svg, value) => {
    const filled = Math.round(value);
    svg.querySelector(".eb-dial-track").setAttribute("d", ebDialMarks(filled, EB_DIAL_MARKS));
    svg.querySelector(".eb-dial-value").setAttribute("d", ebDialMarks(0, filled));
  };

  // Only the shop, its charges and its units; the meters and readings are in the window behind it.
  function renderEbCard({ rec, shopInfo }, mostUnits) {
    const meters = rec.meters || [];
    const units = Number(rec.total_units || 0);
    const isOpen = !hasEbReading(rec);
    const shopNum =
      shopInfo.sortKey < 999999 ? `Shop ${shopInfo.sortKey}` : shopInfo.label || "Shop";
    const filled =
      units > 0 && mostUnits > 0 ? Math.max(1, Math.round((EB_DIAL_MARKS * units) / mostUnits)) : 0;
    const unitsText = formatEbNumber(units);
    const id = escapeHtml(rec.shop_id);
    const attrs = `data-shop-id="${id}" data-card="${id}" tabindex="0" role="button" aria-label="Open the EB meters of ${escapeHtml(rec.shop_name)}"`;
    const charges = `<strong data-count="eb-${id}-charges">${dashMoney(rec.total_eb_charges)}</strong>`;
    if (getShopView("eb") === "list") {
      const share = mostUnits > 0 ? Math.min(100, (units / mostUnits) * 100) : 0;
      return `
        <article class="shop-line is-eb${isOpen ? " is-open" : ""}" ${attrs}>
          ${lineNameHtml(rec.shop_name, shopNum)}
          <span class="is-side line-bar" aria-hidden="true"><i data-part="line" data-value="${share.toFixed(2)}" style="width: ${share.toFixed(2)}%"></i></span>
          <span class="is-state is-money">${isOpen ? (meters.length ? '<em class="is-missing">Not entered</em>' : "<em>Not started</em>") : `<span><b data-count="eb-${id}-units">${unitsText}</b> units</span>`}</span>
          <span class="is-money is-main">${charges}</span>
        </article>`;
    }
    const dialText = isOpen
      ? meters.length
        ? '<span class="is-missing">Not<br>entered</span>'
        : "<span>Not<br>started</span>"
      : `<b${unitsText.length > 5 ? ' class="is-long"' : ""} data-count="eb-${id}-units">${unitsText}</b>units`;
    return `
        <article class="eb-dial-card${isOpen ? " is-open" : ""}" ${attrs}>
          <div class="eb-dial-info">
            <div><h3 title="${escapeHtml(rec.shop_name)}">${escapeHtml(rec.shop_name)}</h3><span>${escapeHtml(shopNum)}</span></div>
            <div><span>EB charges</span>${charges}</div>
          </div>
          <div class="eb-dial">
            <svg data-part="dial" data-value="${filled}" viewBox="0 0 120 120" fill="none" stroke-width="4" stroke-linecap="round" aria-hidden="true">
              <path class="eb-dial-track" d="${ebDialMarks(filled, EB_DIAL_MARKS)}"/>
              <path class="eb-dial-value" d="${ebDialMarks(0, filled)}"/>
            </svg>
            <div>${dialText}</div>
          </div>
        </article>`;
  }

  // Offers the last reading of the month before, only when the previous reading is a different one.
  function getEbPrevHint(meter, canWrite) {
    if (!canWrite || meter.last_closing_reading == null) return "";
    const closing = Number(meter.last_closing_reading);
    if (Number(meter.previous_reading || 0) === closing) return "";
    return `<button type="button" class="eb-prev-use" data-eb-closing="${closing}">Use ${formatEbNumber(closing)}</button>`;
  }

  const hasEbReading = (rec) => (rec.meters || []).some((m) => Number(m.current_reading) > 0);

  function renderEbMonth() {
    const records = state.allEbRecords || [];
    const open = records.filter((rec) => !hasEbReading(rec)).length;
    const units = records.reduce((sum, rec) => sum + Number(rec.total_units || 0), 0);
    const charges = records.reduce((sum, rec) => sum + Number(rec.total_eb_charges || 0), 0);
    document.getElementById("eb-month-count").textContent =
      records.length === 0
        ? "No shops registered yet"
        : open === 0
          ? "Every shop has a reading"
          : `${records.length - open} of ${records.length} shops have a reading`;
    document.getElementById("eb-month-charges").innerHTML = dashMoney(charges);
    document.getElementById("eb-month-rate").textContent =
      units > 0 ? `${formatCurrency(charges / units)} for one unit` : "";
    document.getElementById("eb-month-units").textContent = formatEbNumber(units);
    document.getElementById("eb-month-open").textContent =
      open === 0 ? "" : `${open} ${open === 1 ? "shop has" : "shops have"} no reading yet`;
  }

  function renderAllEbSummaryTable() {
    const grid = document.getElementById("eb-cards-grid");
    if (!grid) return;
    renderEbMonth();
    document.getElementById("eb-list-count").textContent = "";

    renderRoundPager("eb-pager", 1, SHOPS_PER_PAGE, 0);

    if (!state.allEbRecords || state.allEbRecords.length === 0) {
      grid.classList.remove("is-list");
      grid.innerHTML = `<div class="shop-overview-empty">No shops registered yet.</div>`;
      return;
    }

    const searchQ = (state.ebSearchQuery || "").trim().toLowerCase();
    const ebFilter = state.ebFilter || [];
    const ebSort = state.ebSort || "";

    const sortedRecords = [...state.allEbRecords]
      .map((rec) => ({ rec, shopInfo: getEbShopNumberInfo(rec) }))
      .filter(({ rec, shopInfo }) => {
        const units = Number(rec.total_units || 0);
        if (ebFilter.length && !ebFilter.includes(units > 0 ? "consumed" : "zero")) return false;
        if (searchQ) {
          const hay = `${rec.shop_name || ""} ${shopInfo.label} ${shopInfo.sortKey}`.toLowerCase();
          if (!hay.includes(searchQ)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        // Sorted by units, a shop without a reading always comes last.
        const byReading = ebSort ? hasEbReading(b.rec) - hasEbReading(a.rec) : 0;
        if (byReading) return byReading;
        const byUnits = Number(a.rec.total_units || 0) - Number(b.rec.total_units || 0);
        if (ebSort && byUnits) return ebSort === "asc" ? byUnits : -byUnits;
        if (a.shopInfo.sortKey !== b.shopInfo.sortKey) {
          return a.shopInfo.sortKey - b.shopInfo.sortKey;
        }
        return String(a.rec.shop_name || "").localeCompare(String(b.rec.shop_name || ""));
      });

    if (sortedRecords.length < state.allEbRecords.length) {
      document.getElementById("eb-list-count").textContent = `${sortedRecords.length} of ${state.allEbRecords.length} shops`;
    }
    if (sortedRecords.length === 0) {
      grid.classList.remove("is-list");
      grid.innerHTML = `<div class="shop-overview-empty">No matching shops for ${escapeHtml(formatMonthFull(state.billingMonth))}.</div>`;
      return;
    }

    // Search and filter cover every shop first; only their result is split into pages.
    const pageKey = [state.billingMonth, searchQ, ebFilter, ebSort].join("|");
    if (state.ebPageKey !== pageKey) {
      state.ebPageKey = pageKey;
      state.ebPage = 1;
    }
    state.ebPage = Math.max(1, Math.min(state.ebPage, Math.ceil(sortedRecords.length / SHOPS_PER_PAGE)));
    renderRoundPager("eb-pager", state.ebPage, SHOPS_PER_PAGE, sortedRecords.length);

    // A full dial is the shop that used the most units this month.
    const mostUnits = Math.max(0, ...state.allEbRecords.map((rec) => Number(rec.total_units || 0)));
    const pageStart = (state.ebPage - 1) * SHOPS_PER_PAGE;
    const head = listHeadHtml("is-eb", [["Shop"], ["Used this month", "is-side"], ["Units", "is-money"], ["EB charges", "is-money"]]);
    const cards = sortedRecords
      .slice(pageStart, pageStart + SHOPS_PER_PAGE)
      .map((record) => renderEbCard(record, mostUnits))
      .join("");
    showShops(grid, "eb", getShopView("eb") === "list" ? head + cards : cards);

    grid.querySelectorAll("[data-card]").forEach((card) => {
      const openEbModal = async () => {
        const shopId = card.dataset.shopId;
        if (!shopId) return;
        state.selectedEbShopId = shopId;
        const selEl = document.getElementById("eb-shop-select");
        if (selEl) selEl.value = shopId;
        await loadEbReadings();
        setEbModalEditMode(false);
        openModal("eb-meter-editor-modal");
      };
      card.addEventListener("click", openEbModal);
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openEbModal();
        }
      });
    });
  }

  function updateLiveEbTotalsFromDom() {
    const tbody = document.getElementById("eb-tbody");
    let totalUnits = 0;
    let totalCharges = 0;

    tbody.querySelectorAll("tr[data-meter-id]").forEach((row) => {
      const prev = parseFloat(row.querySelector(".eb-prev-input").value || "0");
      const curr = parseFloat(row.querySelector(".eb-curr-input").value || "0");
      const rate = parseFloat(
        row.querySelector(".eb-rate-input")?.value ??
          row.querySelector(".eb-rate-cell")?.dataset.rate ??
          "14.5"
      );
      const units = Math.max(0, curr - prev);
      const amount = Math.round(units * rate * 100) / 100;

      row.querySelector(".eb-units-cell").innerHTML = `<strong>${units.toFixed(2)}</strong>`;
      row.querySelector(".eb-amount-cell").innerHTML = `<strong>${formatCurrency(
        amount
      )}</strong>`;

      totalUnits += units;
      totalCharges += amount;
    });

    document.getElementById("eb-total-units").textContent = formatEbNumber(totalUnits);
    document.getElementById("eb-total-charges").textContent =
      formatCurrency(totalCharges);
  }

  function getEbMeterTableSnapshot() {
    const rows = Array.from(document.querySelectorAll("#eb-tbody tr[data-meter-id]"));
    return JSON.stringify(
      rows.map((row) => ({
        meterId: row.dataset.meterId || "",
        prev: row.querySelector(".eb-prev-input")?.value ?? "",
        curr: row.querySelector(".eb-curr-input")?.value ?? "",
        rate:
          row.querySelector(".eb-rate-input")?.value ??
          row.querySelector(".eb-rate-cell")?.dataset.rate ??
          "",
      }))
    );
  }

  function hasEbMeterChanges() {
    return (
      state.ebModalEditMode &&
      state.ebMeterInitialSnapshot !== null &&
      getEbMeterTableSnapshot() !== state.ebMeterInitialSnapshot
    );
  }

  function setEbModalEditMode(isEdit) {
    state.ebModalEditMode = Boolean(isEdit);
    const inputs = document.querySelectorAll(
      "#eb-tbody .eb-prev-input, #eb-tbody .eb-curr-input, #eb-tbody .eb-rate-input"
    );
    inputs.forEach((inp) => {
      inp.readOnly = !state.ebModalEditMode;
      inp.tabIndex = state.ebModalEditMode ? 0 : -1;
    });

    const toggleBtn = document.getElementById("btn-eb-modal-edit-toggle");
    if (toggleBtn) {
      toggleBtn.classList.toggle("is-save", state.ebModalEditMode);
      if (state.ebModalEditMode) {
        toggleBtn.setAttribute("data-tooltip", "Save Changes");
        toggleBtn.setAttribute("aria-label", "Save Changes");
        toggleBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
        state.ebMeterInitialSnapshot = getEbMeterTableSnapshot();
      } else {
        toggleBtn.setAttribute("data-tooltip", "Edit Readings");
        toggleBtn.setAttribute("aria-label", "Edit Readings");
        toggleBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>`;
        state.ebMeterInitialSnapshot = null;
      }
    }
  }

  async function saveModifiedEbMeters(closeAfter = false) {
    if (!state.selectedEbShopId) return false;
    let initialRows = [];
    try {
      initialRows = JSON.parse(state.ebMeterInitialSnapshot || "[]");
    } catch (_e) {
      initialRows = [];
    }
    const initialById = new Map(initialRows.map((r) => [r.meterId, r]));
    const rows = Array.from(document.querySelectorAll("#eb-tbody tr[data-meter-id]"));
    const dirtyRows = rows.filter((row) => {
      const mid = row.dataset.meterId || "";
      const init = initialById.get(mid);
      if (!init) return true;
      const curRate =
        row.querySelector(".eb-rate-input")?.value ??
        row.querySelector(".eb-rate-cell")?.dataset.rate ??
        "";
      return (
        (row.querySelector(".eb-prev-input")?.value ?? "") !== init.prev ||
        (row.querySelector(".eb-curr-input")?.value ?? "") !== init.curr ||
        curRate !== init.rate
      );
    });

    if (dirtyRows.length === 0) {
      setEbModalEditMode(false);
      showToast("No changes to save");
      if (closeAfter) closeModal("eb-meter-editor-modal");
      return true;
    }

    // An empty current reading is fine: the month has simply not been read yet.
    const tooLow = dirtyRows.find((row) => {
      const current = parseFloat(row.querySelector(".eb-curr-input").value || "0");
      return current > 0 && current < parseFloat(row.querySelector(".eb-prev-input").value || "0");
    });
    if (tooLow) {
      showToast("The current reading must not be less than the previous reading.", "error");
      tooLow.querySelector(".eb-curr-input").focus();
      return false;
    }

    const ebShop = state.shops.find((s) => s.id === state.selectedEbShopId);
    const ebShopName = ebShop?.shop_name || "this shop";
    const ok = await confirmAction(
      `Are you sure you want to save ${dirtyRows.length} modified meter reading(s) for "${ebShopName}"?`,
      "Confirm Save EB Readings",
      "Save"
    );
    if (!ok) return false;

    const payloads = dirtyRows.map((row) => ({
      billing_month: state.billingMonth,
      previous_reading: parseFloat(row.querySelector(".eb-prev-input").value || "0"),
      current_reading: parseFloat(row.querySelector(".eb-curr-input").value || "0"),
      unit_rate: parseFloat(
        row.querySelector(".eb-rate-input")?.value ??
          row.querySelector(".eb-rate-cell")?.dataset.rate ??
          "14.5"
      ),
    }));
    showReadingSaving(payloads);
    try {
      for (const [i, payload] of payloads.entries()) {
        const { meterId } = dirtyRows[i].dataset;
        state.ebRecord = await apiRequest(
          `${API_BASE}/eb/${encodeURIComponent(state.selectedEbShopId)}/sub-meters/${encodeURIComponent(meterId)}`,
          {
            method: "PATCH",
            showLoader: false,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          }
        );
      }
      setEbModalEditMode(false);
      window.cftSaving.done();
      await refreshAfterReading();
      if (closeAfter) closeModal("eb-meter-editor-modal");
      return true;
    } catch (err) {
      window.cftSaving.fail();
      showToast(err.message, "error");
      return false;
    }
  }

  function attemptCloseEbMeterModal(fromPopstate = false) {
    if (state.ebModalEditMode && hasEbMeterChanges()) {
      if (fromPopstate) {
        window.history.pushState({ modalOpen: true, modalId: "eb-meter-editor-modal" }, "");
      }
      state.unsavedGuardContext = "eb-meter";
      openModal("unsaved-changes-modal");
      return;
    }
    setEbModalEditMode(false);
    closeModal("eb-meter-editor-modal", fromPopstate);
  }

  function getSubmeterFormSnapshot() {
    return JSON.stringify({
      name: document.getElementById("submeter-name")?.value ?? "",
      prev: document.getElementById("submeter-prev")?.value ?? "",
      curr: document.getElementById("submeter-curr")?.value ?? "",
      rate: document.getElementById("submeter-rate")?.value ?? "",
    });
  }

  function hasSubmeterChanges() {
    return (
      state.submeterInitialSnapshot !== null &&
      getSubmeterFormSnapshot() !== state.submeterInitialSnapshot
    );
  }

  function attemptCloseSubmeterModal(fromPopstate = false) {
    if (hasSubmeterChanges()) {
      if (fromPopstate) {
        window.history.pushState({ modalOpen: true, modalId: "submeter-modal" }, "");
      }
      state.unsavedGuardContext = "submeter";
      openModal("unsaved-changes-modal");
      return;
    }
    state.submeterInitialSnapshot = null;
    closeModal("submeter-modal", fromPopstate);
  }

  // --- Shop picker of the meter window. The hidden select keeps the value and its change event. ---
  function syncEbShopPicker() {
    const shop = state.shops.find((s) => s.id === state.selectedEbShopId);
    const toggle = document.getElementById("eb-shop-pick-toggle");
    toggle.querySelector("strong").textContent = shop ? shop.shop_name : "Select a shop";
    toggle.querySelector("span").textContent = shop ? (shop.shop_numbers || []).join(", ") : "";
  }

  function initEbShopPicker() {
    const wrap = document.getElementById("eb-shop-pick");
    const toggle = document.getElementById("eb-shop-pick-toggle");
    const menu = document.getElementById("eb-shop-pick-menu");
    const search = document.getElementById("eb-shop-pick-search");
    const list = document.getElementById("eb-shop-pick-list");
    const isOpen = () => toggle.getAttribute("aria-expanded") === "true";

    const renderList = () => {
      const query = search.value.trim().toLowerCase();
      const shops = state.shops.filter((s) =>
        `${s.shop_name} ${(s.shop_numbers || []).join(" ")}`.toLowerCase().includes(query)
      );
      list.innerHTML = shops.length
        ? shops
          .map((s) => {
            const number = (s.shop_numbers || []).join(", ").replace(/shop\s*/gi, "") || "-";
            const isCurrent = s.id === state.selectedEbShopId;
            return `<button type="button" data-shop-id="${escapeHtml(s.id)}"${isCurrent ? ' aria-current="true"' : ""}><span class="eb-shop-pick-no">${escapeHtml(number)}</span><span>${escapeHtml(s.shop_name)}</span>${isCurrent ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 13 4.5 4.5L19 7"/></svg>' : ""}</button>`;
          })
          .join("")
        : "<p>No matching shops.</p>";
    };
    const close = () => {
      if (!isOpen()) return;
      toggle.setAttribute("aria-expanded", "false");
      menu.hidePopover();
    };
    const open = () => {
      search.value = "";
      renderList();
      toggle.setAttribute("aria-expanded", "true");
      menu.showPopover();
      const box = toggle.getBoundingClientRect();
      menu.style.top = `${box.bottom + 8}px`;
      menu.style.left = `${Math.max(12, box.right - menu.offsetWidth)}px`;
      list.scrollTop = (list.querySelector("[aria-current]")?.offsetTop || 0) - list.offsetTop;
      search.focus();
    };
    const choose = (shopId) => {
      close();
      toggle.focus();
      if (shopId === state.selectedEbShopId) return;
      const select = document.getElementById("eb-shop-select");
      select.value = shopId;
      select.dispatchEvent(new Event("change"));
    };

    toggle.addEventListener("click", () => (isOpen() ? close() : open()));
    search.addEventListener("input", renderList);
    list.addEventListener("click", (e) => {
      const option = e.target.closest("[data-shop-id]");
      if (option) choose(option.dataset.shopId);
    });
    wrap.addEventListener("keydown", (e) => {
      if (!isOpen()) return;
      const options = [...list.querySelectorAll("button")];
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
        toggle.focus();
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const next = options.indexOf(document.activeElement) + (e.key === "ArrowDown" ? 1 : -1);
        (next < 0 ? search : options[Math.min(next, options.length - 1)])?.focus();
      } else if (e.key === "Enter" && document.activeElement === search && options[0]) {
        e.preventDefault();
        choose(options[0].dataset.shopId);
      }
    });
    document.addEventListener("click", (e) => {
      if (!wrap.contains(e.target)) close();
    });
    window.addEventListener("resize", close);
  }

  function renderEbTable() {
    syncEbShopPicker();
    const tbody = document.getElementById("eb-tbody");
    const rec = state.ebRecord;
    const preBanner = document.getElementById("eb-pre-agreement-banner");
    const preText = document.getElementById("eb-pre-agreement-text");
    const startBadgeEl = document.getElementById("eb-agreement-start-badge");
    const mainBtn = document.getElementById("btn-upsert-main-eb");
    const subBtn = document.getElementById("btn-add-submeter");
    const dateWiseBtn = document.getElementById("btn-date-wise-eb");
    const canWriteEb = getEffectivePermissions().eb === "write";

    const startMonth = rec?.agreement_start_month || null;
    if (startBadgeEl) {
      startBadgeEl.textContent = startMonth || "Not set";
    }

    if (dateWiseBtn) {
      dateWiseBtn.classList.toggle("hidden", !canWriteEb);
    }

    if (rec && rec.eb_active === false) {
      document.getElementById("eb-total-units").textContent = "0";
      document.getElementById("eb-total-charges").textContent = "₹0.00";
      preText.textContent = `EB billing for ${rec.shop_name} starts from ${rec.agreement_start_month || "-"
        }. No EB charges apply for ${rec.billing_month}.`;
      preBanner.classList.remove("hidden");
      if (mainBtn) mainBtn.disabled = true;
      if (subBtn) subBtn.disabled = true;
      if (dateWiseBtn) dateWiseBtn.disabled = true;
      tbody.innerHTML = `<tr><td colspan="7" class="empty-cell">Pre-agreement month (${escapeHtml(
        rec.billing_month
      )}). EB billing starts from ${escapeHtml(
        rec.agreement_start_month || "-"
      )}.</td></tr>`;
      return;
    }

    preBanner.classList.add("hidden");
    if (mainBtn) mainBtn.disabled = !canWriteEb;
    if (subBtn) subBtn.disabled = !canWriteEb;
    if (dateWiseBtn) dateWiseBtn.disabled = !canWriteEb;

    if (!rec || !rec.meters || rec.meters.length === 0) {
      document.getElementById("eb-total-units").textContent = "0";
      document.getElementById("eb-total-charges").textContent = "₹0.00";
      tbody.innerHTML = `<tr><td colspan="7" class="empty-cell">Select a shop to view or enter EB readings.</td></tr>`;
      return;
    }

    document.getElementById("eb-total-units").textContent = formatEbNumber(rec.total_units);
    document.getElementById("eb-total-charges").textContent = formatCurrency(
      rec.total_eb_charges
    );

    const MAIN_METER_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M6.7 17.3L4.9 19.1M4.9 14.3L2.5 15.1M4.6 10.8L2.1 10.4M5.9 7.6L3.9 6.1M8.6 5.3L7.5 3.1M12.0 4.5L12.0 2.0M15.4 5.3L16.5 3.1M18.1 7.6L20.1 6.1M19.4 10.8L21.9 10.4M19.1 14.3L21.5 15.1M17.3 17.3L19.1 19.1"/><path d="M12.8 6.8 9 12.7h2.6l-.6 4.5 4-6.1h-2.7z" fill="currentColor" stroke="none"/></svg>`;
    const SUB_METER_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3v5M15 3v5M6.5 8h11v3.5a5.5 5.5 0 0 1-11 0zM12 17v4"/></svg>`;

    tbody.innerHTML = rec.meters
      .map(
        (m) => `
      <tr data-meter-id="${escapeHtml(m.meter_id)}">
        <td><span class="eb-meter-name${m.meter_type === "main" ? "" : " is-sub"}"><span class="eb-meter-name-icon">${m.meter_type === "main" ? MAIN_METER_SVG : SUB_METER_SVG
          }</span><span>${escapeHtml(m.meter_name)}<small>${m.meter_type === "main" ? "Main meter" : "Sub meter"}</small></span></span></td>
        <td class="num"><input type="number" step="0.01" min="0" class="inline-input eb-prev-input" value="${m.previous_reading ?? 0
          }" ${state.ebModalEditMode ? "" : "readonly tabindex=\"-1\""} />${getEbPrevHint(m, canWriteEb)}</td>
        <td class="num"><input type="number" step="0.01" min="0" class="inline-input eb-curr-input" value="${m.current_reading ?? 0
          }" ${state.ebModalEditMode ? "" : "readonly tabindex=\"-1\""} /></td>
        <td class="num eb-units-cell"><strong>${Number(m.units || 0).toFixed(2)}</strong></td>
        <td class="num eb-rate-cell" data-rate="${m.unit_rate ?? 14.5}">${formatCurrency(m.unit_rate ?? 14.5)}</td>
        <td class="num eb-amount-cell"><strong>${formatCurrency(
            m.amount
          )}</strong></td>
        <td class="num">
          <div class="eb-meter-row-actions">
            ${rec.id
            ? `<button type="button" class="btn-del-meter eb-meter-del-icon-btn" data-tooltip="Delete Meter" aria-label="Delete Meter" ${canWriteEb ? "" : "disabled"}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>`
            : ""
          }
          </div>
        </td>
      </tr>`
      )
      .join("");

    tbody.querySelectorAll(".eb-prev-input, .eb-curr-input, .eb-rate-input").forEach((inp) => {
      inp.addEventListener("input", updateLiveEbTotalsFromDom);
    });

    tbody.querySelectorAll("[data-eb-closing]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!state.ebModalEditMode) setEbModalEditMode(true);
        btn.closest("tr").querySelector(".eb-prev-input").value = btn.dataset.ebClosing;
        btn.remove();
        updateLiveEbTotalsFromDom();
      });
    });

    tbody.querySelectorAll(".btn-del-meter").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const meterId = btn.closest("tr").dataset.meterId;
        const ebShop = state.shops.find((s) => s.id === state.selectedEbShopId);
        const ebShopName = ebShop?.shop_name || "this shop";
        const ok = await confirmAction(
          `Are you sure you want to remove this meter reading for "${ebShopName}"? ${UNDO_HINT}`,
          "Confirm Remove Meter",
          "Confirm"
        );
        if (!ok) return;
        const { selectedEbShopId: shopId, billingMonth: month, branch } = state;
        const meter = state.ebRecord.meters.find((m) => String(m.meter_id) === String(meterId));
        const isOpen = () => state.selectedEbShopId === shopId && state.billingMonth === month;
        await deleteWithUndo({
          label: meter?.meter_name || "Meter",
          sources: [btn.closest("tr")],
          hide: {
            ebRecord: (rec) => {
              const gone = isOpen() && rec.meters?.find((m) => String(m.meter_id) === String(meterId));
              if (!gone) return rec;
              return {
                ...rec,
                meters: rec.meters.filter((m) => m !== gone),
                total_units: Number(rec.total_units || 0) - Number(gone.units || 0),
                total_eb_charges: Number(rec.total_eb_charges || 0) - Number(gone.amount || 0),
              };
            },
          },
          render: renderEbTable,
          reload: loadEbReadings,
          findBack: () => document.querySelector(`#eb-tbody [data-meter-id="${CSS.escape(meterId)}"]`),
          request: () =>
            apiRequest(
              `${API_BASE}/eb/${encodeURIComponent(shopId)}/sub-meters/${encodeURIComponent(
                meterId
              )}?billing_month=${encodeURIComponent(month)}`,
              { method: "DELETE", branch, showLoader: false, isPendingDelete: true }
            ),
          onDeleted: async (record) => {
            if (isOpen()) {
              state.ebRecord = record;
              renderEbTable();
            }
            showToast("Meter removed and totals synced.");
            loadAuditLogs("eb", 1);
            await quietly(() => Promise.all([loadAllEbSummary(), loadBills()]));
            renderOverview();
          },
        });
      });
    });
  }

  function formatShortIsoDate(isoStr) {
    if (!isoStr || !/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) return isoStr || "-";
    const [y, m, d] = isoStr.split("-");
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const mName = months[parseInt(m, 10) - 1] || m;
    return `${d} ${mName}`;
  }

  function formatFullIsoDate(isoStr) {
    if (!isoStr || !/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) return isoStr || "-";
    const [y, m, d] = isoStr.split("-");
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const mName = months[parseInt(m, 10) - 1] || m;
    return `${d}-${mName}-${y}`;
  }

  function formatDateRangeLabel(fromDate, toDate, daysCount) {
    if (!fromDate || !toDate) return "-";
    const daysText = daysCount ? ` (${daysCount} ${daysCount === 1 ? "day" : "days"})` : "";
    return `${formatShortIsoDate(fromDate)} – ${formatShortIsoDate(toDate)}${daysText}`;
  }

  function computeDaysInclusive(fromDate, toDate) {
    if (!fromDate || !toDate) return 0;
    const fromDt = new Date(`${fromDate}T00:00:00Z`);
    const toDt = new Date(`${toDate}T00:00:00Z`);
    if (Number.isNaN(fromDt.getTime()) || Number.isNaN(toDt.getTime()) || toDt < fromDt) {
      return 0;
    }
    return Math.round((toDt - fromDt) / 86400000) + 1;
  }

  function updateDateWiseEbPreview() {
    const fromVal = document.getElementById("date-wise-eb-from")?.value || "";
    const toVal = document.getElementById("date-wise-eb-to")?.value || "";
    const prevVal = parseFloat(document.getElementById("date-wise-eb-prev")?.value || "0");
    const currVal = parseFloat(document.getElementById("date-wise-eb-curr")?.value || "0");
    const rateVal = parseFloat(document.getElementById("date-wise-eb-rate")?.value || "14.5");

    const days = computeDaysInclusive(fromVal, toVal);
    const daysBadge = document.getElementById("date-wise-eb-days-badge");
    if (daysBadge) {
      daysBadge.textContent = days > 0 ? `${days} ${days === 1 ? "Day" : "Days"}` : "Invalid Range";
    }

    const units =
      !Number.isNaN(prevVal) && !Number.isNaN(currVal)
        ? Math.max(0, currVal - prevVal)
        : 0;
    const rate = !Number.isNaN(rateVal) && rateVal > 0 ? rateVal : 0;
    const amount = round2(units * rate);

    const unitsEl = document.getElementById("date-wise-eb-preview-units");
    const periodEl = document.getElementById("date-wise-eb-preview-period");
    const amountEl = document.getElementById("date-wise-eb-preview-amount");
    if (unitsEl) unitsEl.textContent = units.toFixed(2);
    if (periodEl) {
      periodEl.textContent =
        days > 0
          ? `${formatShortIsoDate(fromVal)} to ${formatShortIsoDate(toVal)} (${days} ${days === 1 ? "day" : "days"})`
          : "-";
    }
    if (amountEl) amountEl.textContent = formatCurrency(amount);
  }

  async function fetchPreviousReadingForDateWise() {
    const shopId = state.selectedEbShopId;
    const fromVal = document.getElementById("date-wise-eb-from")?.value || "";
    const meterId = document.getElementById("date-wise-eb-meter")?.value || "main_1";
    const prevInput = document.getElementById("date-wise-eb-prev");
    const hintEl = document.getElementById("date-wise-eb-prev-hint");
    if (!shopId || !fromVal || !prevInput || !hintEl) return;

    hintEl.className = "date-wise-hint";
    hintEl.textContent = "Checking previous reading...";
    try {
      const res = await apiRequest(
        `${API_BASE}/eb/previous-reading?shop_id=${encodeURIComponent(shopId)}&meter_id=${encodeURIComponent(meterId)}&from_date=${encodeURIComponent(fromVal)}`
      );
      if (res && res.found && res.previous_reading !== null && res.previous_reading !== undefined) {
        prevInput.value = Number(res.previous_reading).toFixed(2);
        hintEl.className = "date-wise-hint date-wise-hint--found";
        hintEl.textContent = `Auto-filled from last reading on ${formatFullIsoDate(res.last_reading_date)}`;
      } else {
        prevInput.value = "";
        hintEl.className = "date-wise-hint";
        hintEl.textContent = "No previous reading found — enter manually";
      }
    } catch (_err) {
      hintEl.className = "date-wise-hint";
      hintEl.textContent = "No previous reading found — enter manually";
    }
    updateDateWiseEbPreview();
  }

  async function openDateWiseEbModal() {
    if (!state.selectedEbShopId) {
      showToast("Select a shop first.", "error");
      return;
    }
    const shop = (state.shops || []).find((s) => s.id === state.selectedEbShopId);
    const shopNums = (shop?.shop_numbers || []).join(", ");
    const shopTitle = shop
      ? `${shop.shop_name}${shopNums ? ` (${shopNums})` : ""}`
      : "Selected Shop";
    const labelEl = document.getElementById("date-wise-eb-shop-label");
    if (labelEl) labelEl.textContent = shopTitle;

    const meters = state.ebRecord?.meters || [];
    const meterSel = document.getElementById("date-wise-eb-meter");
    const meterWrap = document.getElementById("date-wise-eb-meter-wrap");
    if (meterSel) {
      if (meters.length > 0) {
        meterSel.innerHTML = meters
          .map(
            (m) =>
              `<option value="${escapeHtml(m.meter_id)}">${escapeHtml(m.meter_name)}</option>`
          )
          .join("");
      } else {
        meterSel.innerHTML = `<option value="main_1">Main Meter Reading - 1</option>`;
      }
      if (meterWrap) meterWrap.classList.toggle("hidden", meters.length <= 1);
    }

    const activeMonth = state.billingMonth || new Date().toISOString().slice(0, 7);
    const totalDays = getDaysInMonth(activeMonth);
    const defaultFrom = `${activeMonth}-01`;
    const defaultTo = `${activeMonth}-${String(totalDays).padStart(2, "0")}`;

    const selectedMeter = meters[0] || null;
    document.getElementById("date-wise-eb-from").value = selectedMeter?.from_date || defaultFrom;
    document.getElementById("date-wise-eb-to").value = selectedMeter?.to_date || defaultTo;
    document.getElementById("date-wise-eb-curr").value =
      selectedMeter?.current_reading !== undefined ? selectedMeter.current_reading : "";
    document.getElementById("date-wise-eb-rate").value =
      selectedMeter?.unit_rate ?? state.ebRecord?.unit_rate ?? 14.5;

    openModal("date-wise-eb-modal");
    await fetchPreviousReadingForDateWise();
  }

  function initEbControls() {
    initEbShopPicker();
    initShopPager("eb-pager", "eb-list", (page) => {
      state.ebPage = page;
      renderAllEbSummaryTable();
    });
    const ebSearchEl = document.getElementById("eb-search-input");
    ebSearchEl.addEventListener("input", () => {
      state.ebSearchQuery = ebSearchEl.value || "";
      renderAllEbSummaryTable();
    });
    initShopFilter("eb-filter", (picked, sort) => {
      state.ebFilter = picked;
      state.ebSort = sort;
      renderAllEbSummaryTable();
    });

    const dateWiseBtn = document.getElementById("btn-date-wise-eb");
    if (dateWiseBtn) {
      dateWiseBtn.addEventListener("click", () => openDateWiseEbModal());
    }
    const dwFrom = document.getElementById("date-wise-eb-from");
    const dwTo = document.getElementById("date-wise-eb-to");
    const dwMeter = document.getElementById("date-wise-eb-meter");
    const dwPrev = document.getElementById("date-wise-eb-prev");
    const dwCurr = document.getElementById("date-wise-eb-curr");
    const dwRate = document.getElementById("date-wise-eb-rate");
    if (dwFrom) dwFrom.addEventListener("change", () => fetchPreviousReadingForDateWise());
    if (dwMeter) {
      dwMeter.addEventListener("change", () => {
        const meters = state.ebRecord?.meters || [];
        const chosen = meters.find((m) => m.meter_id === dwMeter.value);
        if (chosen && dwRate) {
          dwRate.value = chosen.unit_rate ?? 14.5;
        }
        if (chosen && dwCurr) {
          dwCurr.value = chosen.current_reading ?? "";
        }
        fetchPreviousReadingForDateWise();
      });
    }
    [dwTo, dwPrev, dwCurr, dwRate].forEach((el) => {
      if (el) el.addEventListener("input", () => updateDateWiseEbPreview());
    });
    if (dwTo) dwTo.addEventListener("change", () => updateDateWiseEbPreview());

    const dwForm = document.getElementById("date-wise-eb-form");
    if (dwForm) {
      dwForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const fromDate = dwFrom.value;
        const toDate = dwTo.value;
        const days = computeDaysInclusive(fromDate, toDate);
        if (days <= 0) {
          showToast("To Date must be on or after From Date.", "error");
          return;
        }
        const prevVal = parseFloat(dwPrev.value);
        const currVal = parseFloat(dwCurr.value);
        const rateVal = parseFloat(dwRate.value || "14.5");
        if (Number.isNaN(prevVal) || Number.isNaN(currVal) || currVal < prevVal) {
          showToast("Current Reading must be greater than or equal to Previous Reading.", "error");
          return;
        }
        const ebShop = state.shops.find((s) => s.id === state.selectedEbShopId);
        const ebShopName = ebShop?.shop_name || "this shop";
        const ok = await confirmAction(
          `Are you sure you want to save date-wise EB reading (${formatShortIsoDate(fromDate)} to ${formatShortIsoDate(toDate)}, ${days} days) for "${ebShopName}"?`,
          "Confirm Save Date-Wise EB",
          "Confirm"
        );
        if (!ok) return;

        const meterId = dwMeter?.value || "main_1";
        const meterName = dwMeter?.options?.[dwMeter.selectedIndex]?.text || "Main Meter Reading - 1";
        showReadingSaving([{ previous_reading: prevVal, current_reading: currVal, unit_rate: rateVal }]);
        try {
          const res = await apiRequest(`${API_BASE}/eb/date-wise`, {
            method: "POST",
            showLoader: false,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              shop_id: state.selectedEbShopId,
              meter_id: meterId,
              meter_name: meterName,
              month: state.billingMonth,
              from_date: fromDate,
              to_date: toDate,
              previous_reading: prevVal,
              current_reading: currVal,
              unit_rate: rateVal,
            }),
          });
          if (res?.record) {
            state.ebRecord = res.record;
          }
          closeModal("date-wise-eb-modal");
          window.cftSaving.done();
          await refreshAfterReading();
        } catch (err) {
          window.cftSaving.fail();
          showToast(err.message, "error");
        }
      });
    }

    const ebEditToggleBtn = document.getElementById("btn-eb-modal-edit-toggle");
    if (ebEditToggleBtn) {
      ebEditToggleBtn.addEventListener("click", async () => {
        if (!state.ebModalEditMode) {
          if (getEffectivePermissions().eb !== "write") {
            showToast("Read-only permission for EB.", "error");
            return;
          }
          setEbModalEditMode(true);
        } else {
          await saveModifiedEbMeters(false);
        }
      });
    }

    document
      .getElementById("eb-shop-select")
      .addEventListener("change", (e) => {
        const nextShopId = e.target.value;
        if (state.ebModalEditMode && hasEbMeterChanges()) {
          state.pendingEbShopSwitchId = nextShopId;
          e.target.value = state.selectedEbShopId;
          state.unsavedGuardContext = "eb-shop-switch";
          openModal("unsaved-changes-modal");
          return;
        }
        state.selectedEbShopId = nextShopId;
        setEbModalEditMode(false);
        loadEbReadings();
      });

    document
      .getElementById("btn-add-submeter")
      .addEventListener("click", () => {
        if (!state.selectedEbShopId) {
          showToast("Select a shop first.", "error");
          return;
        }
        document.getElementById("submeter-form").reset();
        const existingMeters = state.ebRecord?.meters || [];
        let maxSubNum = 0;
        let subCount = 0;
        existingMeters.forEach((m) => {
          if (m.meter_type !== "main") subCount += 1;
          const match = String(m.meter_name || "").match(/sub-?meter\s*(\d+)/i);
          if (match) {
            maxSubNum = Math.max(maxSubNum, parseInt(match[1], 10));
          }
        });
        const nextSubNum = Math.max(subCount, maxSubNum) + 1;
        document.getElementById("submeter-name").value = `Sub-meter ${nextSubNum}`;
        document.getElementById("submeter-prev").value = "0";
        document.getElementById("submeter-curr").value = "0";
        document.getElementById("submeter-rate").value = "14.5";
        state.submeterInitialSnapshot = getSubmeterFormSnapshot();
        openModal("submeter-modal");
      });

    document
      .getElementById("submeter-form")
      .addEventListener("submit", async (e) => {
        e.preventDefault();
        const prevVal = document.getElementById("submeter-prev").value.trim();
        const payload = {
          billing_month: state.billingMonth,
          meter_name: document.getElementById("submeter-name").value.trim(),
          previous_reading: prevVal !== "" ? parseFloat(prevVal) : null,
          current_reading: parseFloat(
            document.getElementById("submeter-curr").value || "0"
          ),
          unit_rate: parseFloat(
            document.getElementById("submeter-rate").value || "14.5"
          ),
        };
        const ebShop = state.shops.find((s) => s.id === state.selectedEbShopId);
        const ebShopName = ebShop?.shop_name || "this shop";
        const ok = await confirmAction(
          `Are you sure you want to add sub-meter "${payload.meter_name}" for "${ebShopName}"?`,
          "Confirm Add Sub-Meter",
          "Confirm"
        );
        if (!ok) return;
        showReadingSaving([payload]);
        try {
          state.ebRecord = await apiRequest(
            `${API_BASE}/eb/${encodeURIComponent(
              state.selectedEbShopId
            )}/sub-meters`,
            {
              method: "POST",
              showLoader: false,
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
            }
          );
          state.submeterInitialSnapshot = null;
          closeModal("submeter-modal");
          window.cftSaving.done();
          await refreshAfterReading();
        } catch (err) {
          window.cftSaving.fail();
          showToast(err.message, "error");
        }
      });

    const upsertMainBtn = document.getElementById("btn-upsert-main-eb");
    if (upsertMainBtn) {
      upsertMainBtn.addEventListener("click", () => {
        if (!state.selectedEbShopId) {
          showToast("Select a shop first.", "error");
          return;
        }
        const firstMain = state.ebRecord?.meters?.[0];
        document.getElementById("main-eb-name").value =
          firstMain?.meter_name || "Main Meter Reading - 1";
        document.getElementById("main-eb-prev").value =
          firstMain?.previous_reading ?? "";
        document.getElementById("main-eb-curr").value =
          firstMain?.current_reading ?? 0;
        document.getElementById("main-eb-rate").value =
          firstMain?.unit_rate ?? 14.5;
        openModal("main-eb-modal");
      });
    }

    document
      .getElementById("main-eb-form")
      .addEventListener("submit", async (e) => {
        e.preventDefault();
        const rate = parseFloat(
          document.getElementById("main-eb-rate").value || "14.5"
        );
        const prevRaw = document.getElementById("main-eb-prev").value.trim();
        const payload = {
          billing_month: state.billingMonth,
          unit_rate: rate,
          meters: [
            {
              meter_name: document.getElementById("main-eb-name").value.trim(),
              meter_type: "main",
              previous_reading: prevRaw !== "" ? parseFloat(prevRaw) : null,
              current_reading: parseFloat(
                document.getElementById("main-eb-curr").value || "0"
              ),
              unit_rate: rate,
            },
          ],
        };
        const ebShop = state.shops.find((s) => s.id === state.selectedEbShopId);
        const ebShopName = ebShop?.shop_name || "this shop";
        const ok = await confirmAction(
          `Are you sure you want to save the meter reading for "${ebShopName}"?`,
          "Confirm Save Meter Reading",
          "Confirm"
        );
        if (!ok) return;
        showReadingSaving(payload.meters);
        try {
          state.ebRecord = await apiRequest(
            `${API_BASE}/eb/${encodeURIComponent(
              state.selectedEbShopId
            )}/readings`,
            {
              method: "POST",
              showLoader: false,
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
            }
          );
          closeModal("main-eb-modal");
          window.cftSaving.done();
          await refreshAfterReading();
        } catch (err) {
          window.cftSaving.fail();
          showToast(err.message, "error");
        }
      });
  }

  // --- Chart Helpers ---
  let chartDefaultsInitialized = false;

  function ensureChartJsDefaults() {
    if (chartDefaultsInitialized || typeof Chart === "undefined") return;
    if (typeof ChartDataLabels !== "undefined") {
      Chart.register(ChartDataLabels);
    }
    Chart.defaults.devicePixelRatio = Math.max(window.devicePixelRatio || 1, 2);
    Chart.defaults.font.family =
      'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    Chart.defaults.font.size = 12;
    Chart.defaults.font.weight = "600";
    Chart.defaults.color = "#1e293b";
    chartDefaultsInitialized = true;
  }

  function getRetinaDpr() {
    return Math.max(window.devicePixelRatio || 1, 2);
  }

  function formatRupeeLabel(val) {
    const num = Number(val || 0);
    return (
      "₹" +
      num.toLocaleString("en-IN", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
      })
    );
  }

  function formatMonthShort(ym) {
    if (!ym || typeof ym !== "string") return String(ym || "");
    const match = ym.match(/^(\d{4})-(\d{2})$/);
    if (!match) return ym;
    const year = match[1];
    const monthIdx = parseInt(match[2], 10) - 1;
    const names = [
      "Jan",
      "Feb",
      "Mar",
      "Apr",
      "May",
      "Jun",
      "Jul",
      "Aug",
      "Sep",
      "Oct",
      "Nov",
      "Dec",
    ];
    return monthIdx >= 0 && monthIdx < 12 ? `${names[monthIdx]} ${year}` : ym;
  }

  const doughnutCenterTextPlugin = {
    id: "doughnutCenterText",
    afterDraw(chart) {
      const cfg = chart.options?.plugins?.doughnutCenterText;
      if (!cfg || chart.config.type !== "doughnut") return;
      const meta = chart.getDatasetMeta(0);
      if (!meta || !meta.data || meta.data.length === 0) return;
      const { x, y } = meta.data[0];
      const ctx = chart.ctx;
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#64748b";
      ctx.font =
        '600 11px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText(cfg.title || "Monthly Total", x, y - 10);
      ctx.fillStyle = "#0f172a";
      ctx.font =
        '700 15px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText(cfg.value || "₹0", x, y + 10);
      ctx.restore();
    },
  };

  function buildDoughnutLegendOptions() {
    return {
      position: "bottom",
      labels: {
        padding: 16,
        boxWidth: 14,
        usePointStyle: true,
        color: "#1e293b",
        font: { size: 12, weight: "600" },
        generateLabels(chart) {
          const labels = chart.data?.labels || [];
          const dataset = chart.data?.datasets?.[0] || {};
          const dataArr = dataset.data || [];
          const bgArr = dataset.backgroundColor || [];
          return labels.map((lbl, idx) => {
            const val = Number(dataArr[idx] || 0);
            const meta = chart.getDatasetMeta(0);
            const hidden = meta?.data?.[idx]?.hidden || false;
            return {
              text: `${lbl}: ${formatRupeeLabel(val)}`,
              fillStyle: bgArr[idx] || "#64748b",
              strokeStyle: bgArr[idx] || "#64748b",
              lineWidth: 0,
              hidden,
              index: idx,
            };
          });
        },
      },
    };
  }

  function buildDoughnutDatalabelsOptions() {
    return {
      color: "#ffffff",
      font: { weight: "700", size: 12 },
      display(ctx) {
        const val = Number(ctx.dataset.data[ctx.dataIndex] || 0);
        const total = (ctx.dataset.data || []).reduce(
          (acc, n) => acc + Number(n || 0),
          0
        );
        return val > 0 && total > 0 && (val / total) * 100 >= 3;
      },
      formatter(value, ctx) {
        const total = (ctx.dataset.data || []).reduce(
          (acc, n) => acc + Number(n || 0),
          0
        );
        if (total <= 0) return "";
        return `${Math.round((Number(value) / total) * 100)}%`;
      },
    };
  }

  function formatCompactInr(val) {
    const num = Number(val || 0);
    if (num === 0) return "₹0";
    const abs = Math.abs(num);
    const sign = num < 0 ? "-" : "";
    if (abs >= 10000000) {
      return `${sign}₹${parseFloat((abs / 10000000).toFixed(2))}Cr`;
    }
    if (abs >= 100000) {
      return `${sign}₹${parseFloat((abs / 100000).toFixed(2))}L`;
    }
    if (abs >= 1000) {
      return `${sign}₹${parseFloat((abs / 1000).toFixed(1))}k`;
    }
    return `${sign}₹${Math.round(abs).toLocaleString("en-IN")}`;
  }

  function buildBarOptions(showLegend = true) {
    return {
      responsive: true,
      maintainAspectRatio: false,
      devicePixelRatio: getRetinaDpr(),
      interaction: {
        mode: "index",
        intersect: false,
      },
      layout: {
        padding: { top: 12, right: 12, left: 4, bottom: 0 },
      },
      plugins: {
        legend: {
          display: showLegend,
          position: "bottom",
          labels: {
            padding: 16,
            boxWidth: 14,
            usePointStyle: true,
            color: "#1e293b",
            font: { size: 12, weight: "600" },
          },
        },
        tooltip: { callbacks: buildCurrencyTooltipCallback(false) },
        datalabels: {
          display: false,
        },
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: {
            color: "#1e293b",
            font: { size: 12, weight: "600" },
            maxRotation: 20,
            autoSkip: false,
          },
        },
        y: {
          beginAtZero: true,
          grace: "10%",
          grid: { color: "rgba(148, 163, 184, 0.2)" },
          ticks: {
            color: "#475569",
            font: { size: 11, weight: "600" },
            callback(val) {
              return formatCompactInr(val);
            },
          },
        },
      },
    };
  }

  function destroyChart(key) {
    if (state.charts[key]) {
      state.charts[key].destroy();
      state.charts[key] = null;
    }
  }

  function destroyShopDashboardCharts() {
    destroyChart("shopBillPie");
    destroyChart("shopTrendBar");
  }

  function buildCurrencyTooltipCallback(includePct = false) {
    return {
      label(ctx) {
        const val = Number(ctx.parsed?.y ?? ctx.parsed ?? 0);
        const label = ctx.dataset?.label || ctx.label || "";
        if (!includePct) {
          return `${label}: ${formatCurrency(val)}`;
        }
        const total = (ctx.dataset?.data || []).reduce(
          (acc, n) => acc + Number(n || 0),
          0
        );
        const pct = total > 0 ? ((val / total) * 100).toFixed(1) : "0.0";
        return `${ctx.label}: ${formatCurrency(val)} (${pct}%)`;
      },
    };
  }

  // --- Monthly Billing & Ledger (View 1: Card Grid -> View 2: Full-Page Shop Dashboard) ---
  function round2(num) {
    return Math.round((Number(num || 0) + Number.EPSILON) * 100) / 100;
  }

  // Bills that match the Filter button and the search box, across all pages.
  function getFilteredBills() {
    const filters = state.billFilters.filter((f) => f !== "flagged" || canViewAdvanceAlerts());
    const query = (state.billSearchQuery || "").trim().toLowerCase();
    return state.bills.filter((bill) => {
      const matches = getShopStatusMatches(bill);
      if (filters.length > 0 && !filters.some((f) => matches[f])) return false;
      return `${bill.shop_name || ""} ${(bill.shop_numbers || []).join(" ")}`.toLowerCase().includes(query);
    });
  }

  function syncMailSelectionUI() {
    const selected = state.selectedMailShopIds;
    const billShopIds = new Set(state.bills.map((b) => b.shop_id));
    [...selected].forEach((id) => {
      if (!billShopIds.has(id)) selected.delete(id);
    });

    const shown = getFilteredBills();
    const shownSelected = shown.filter((b) => selected.has(b.shop_id)).length;
    const selectAllEl = document.getElementById("select-all-mail-shops");
    selectAllEl.disabled = shown.length === 0 || state.mailSending;
    selectAllEl.checked = shown.length > 0 && shownSelected === shown.length;
    selectAllEl.indeterminate = shownSelected > 0 && shownSelected < shown.length;

    document.getElementById("mail-type-toggle").disabled = state.mailSending;
    document.getElementById("btn-cancel-send-mail").disabled = state.mailSending;
    document.getElementById("btn-delete-bills").disabled = state.bills.length === 0;
    const deleteBtn = document.getElementById("btn-delete-selected-bills");
    const deleteWord = `Delete ${selected.size || ""} ${selected.size === 1 ? "bill" : "bills"}`.replace("  ", " ");
    deleteBtn.disabled = selected.size === 0;
    deleteBtn.setAttribute("aria-label", deleteWord);
    deleteBtn.querySelector(".open-btn-word > span").textContent = deleteWord;
    deleteBtn.querySelector("em").textContent = selected.size || "";
    if (state.mailSending) return;
    const sendBtn = document.getElementById("btn-send-selected-mails");
    sendBtn.disabled = selected.size === 0;
    setMailButton(
      sendBtn,
      "",
      selected.size === 0 ? "Select shops" : `Send to ${selected.size} ${selected.size === 1 ? "shop" : "shops"}`
    );
  }

  function renderBillMonthCard() {
    const bills = state.bills || [];
    const billShopIds = new Set(bills.map((b) => b.shop_id));
    // A shop that starts later has no bill for this month.
    const hasStarted = (s) => (s.member_since || s.agreement_date || "").slice(0, 7) <= state.billingMonth;
    const missing = (state.shops || []).filter(
      (s) => s.agreement_status === "Active" && hasStarted(s) && !billShopIds.has(s.id)
    ).length;
    const countEl = document.getElementById("billing-count-badge");
    const isDone = bills.length > 0 && missing === 0;
    countEl.classList.toggle("is-done", isDone);
    countEl.textContent =
      bills.length === 0
        ? "No bills generated yet"
        : missing > 0
          ? `${bills.length} of ${bills.length + missing} bills generated`
          : bills.length === 1
            ? "1 bill generated"
            : `All ${bills.length} bills generated`;
    document.getElementById("btn-generate-bills").title = isDone
      ? `All bills are already generated for ${state.billingMonth}`
      : `Generate ${missing} missing bill(s) for ${state.billingMonth}`;

    const collected = bills.reduce((acc, b) => acc + getBillPaidAmount(b), 0);
    const pending = bills.reduce((acc, b) => acc + getBillPendingBalance(b), 0);
    const total = collected + pending;
    const unpaid = bills.filter((b) => getBillPendingBalance(b) > 0.01).length;
    document.getElementById("bill-month-share").innerHTML =
      total > 0.004 ? `${Math.min(unpaid ? 99 : 100, Math.round((collected / total) * 100))}% of ${plainMoney(total)}` : "";
    document.getElementById("bill-month-left").textContent =
      bills.length === 0 ? "" : unpaid === 0 ? "Every shop has paid" : `${unpaid} ${unpaid === 1 ? "shop still has" : "shops still have"} to pay`;
    document.getElementById("bill-month-collected").innerHTML = dashMoney(collected);
    document.getElementById("bill-month-pending").innerHTML = dashMoney(pending);
  }

  function renderBillCard(bill, shopById) {
    // The rent or the sales are not on the card, so the card shows them while the shops are sorted by them.
    const top = BILL_TOP_SORTS[state.billSort];
    const card = getShopCardParts(bill);
    const isFlagged = isFlaggedBill(bill);
    const isSelected = state.mailMode && state.selectedMailShopIds.has(bill.shop_id);
    const name = escapeHtml(bill.shop_name);
    const maintDot = bill.maintenance_missing_alert
      ? `<span class="maint-alert-dot" title="${escapeHtml(bill.alert_message || "Missing maintenance")}">!</span>`
      : "";
    // A flagged shop has a red name and a mail button for the warning mail, nothing else.
    const nameHtml = `<strong class="bill-name"${isFlagged ? ` title="${escapeHtml(flagReason(bill))}"` : ""}><span${isFlagged ? ' class="is-flagged-name"' : ""}>${name}</span>${isFlagged ? '<span class="dash-hide">, flagged</span>' : ""}${maintDot}</strong>`;
    const email = (shopById.get(bill.shop_id)?.email_id || "").trim();
    const emailLine = state.mailMode && !state.isDeletingBills
      ? `<small class="bill-email">${email ? escapeHtml(email) : "No email saved"}</small>`
      : "";
    const mailStatus = state.warningMailStatus.get(bill.shop_id) || "";
    const warningHtml = isFlagged
      ? `<button type="button" class="mail-btn mail-btn--warning" title="Send warning mail to ${name}" data-warning-shop-id="${escapeHtml(bill.shop_id)}"${mailStatus ? ` data-mail-status="${mailStatus}"` : ""}${getEffectivePermissions().billing === "write" ? "" : " disabled"}>
              ${MAIL_BTN_ICON}<span class="mail-btn-label" aria-live="polite">${getWarningMailLabel(mailStatus)}</span>
            </button>`
      : "";
    const tickHtml = state.mailMode
      ? `<span class="bill-tick" aria-hidden="true"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="m5 13 4.5 4.5L19 7"/></svg></span>`
      : "";
    const attrs = `data-shop-id="${escapeHtml(bill.shop_id)}" data-card="${escapeHtml(bill.shop_id)}" tabindex="0" role="button" aria-label="${state.mailMode ? `Select ${name} ${state.isDeletingBills ? "to delete the bill" : "for mail"}` : `Edit monthly bill for ${name}`}${isFlagged ? ", flagged" : ""}"${state.mailMode ? ` aria-pressed="${isSelected}"` : ""}`;
    const mark = isSelected ? " is-selected" : "";
    const isCredit = card.balance < -0.01;
    const pendingHtml = `<b class="dash-money" ${card.count("pending")}>${dashMoney(Math.abs(card.balance))}</b>`;

    if (getShopView("billing") === "list") {
      const money = (what, value, note = "") => `<span class="is-money is-side"><span class="dash-money" ${card.count(what)}>${dashMoney(value)}</span>${note}</span>`;
      const earlier = Math.abs(card.fromEarlier) > 0.004
        ? `<small>${dashMoney(card.fromEarlier, card.fromEarlier < 0 ? "" : "+")} earlier</small>`
        : "";
      return `
        <article class="shop-line ${getBillLine()}${mark}" ${attrs}>
          <span class="is-name">${nameHtml}<small>${escapeHtml(card.shopNums)}</small>${emailLine}</span>
          <span class="is-state">${shopStatusHtml(bill)}</span>
          <span class="is-act">${tickHtml || warningHtml}</span>
          ${top?.line ? money(state.billSort, top.value(bill)) : ""}
          ${money("month", card.thisMonth, earlier)}
          ${money("paid", card.paidAmt)}
          <span class="is-money is-main">${pendingHtml}${isCredit ? "<small>Credit</small>" : ""}</span>
        </article>`;
    }

    const toPay = round2(card.balance + card.paidAmt);
    const note = isCredit
      ? "credit"
      : card.balance > 0.01
        ? `pending of ${plainMoney(toPay)}`
        : `${plainMoney(card.paidAmt)} collected`;
    return `
        <article class="bill-card${mark}" ${attrs}>
          <div class="bill-card-head">
            <span class="is-name">${nameHtml}<small>${escapeHtml(card.shopNums)}</small></span>
            ${shopStatusHtml(bill)}
          </div>
          ${emailLine}
          ${pendingHtml}
          <div class="bill-card-foot">
            <span>${note}${top?.line ? `<br>${top.line} ${plainMoney(top.value(bill))}` : ""}</span>
            ${tickHtml || warningHtml}
          </div>
        </article>`;
  }

  // Sorted by rent or sales, the list has one more column.
  const getBillLine = () => `is-bills${BILL_TOP_SORTS[state.billSort]?.line ? " has-top" : ""}`;

  function billListHead() {
    const top = BILL_TOP_SORTS[state.billSort]?.line;
    return listHeadHtml(getBillLine(), [
      ["Shop"],
      ["Status"],
      [""],
      ...(top ? [[top, "is-money"]] : []),
      [`Bill for ${formatMonthFull(state.billingMonth).split(" ")[0]}`, "is-money"],
      ["Collected", "is-money"],
      ["Pending", "is-money"],
    ]);
  }

  function renderBillingCardsGrid() {
    const grid = document.getElementById("billing-cards-grid");
    if (!grid) return;
    renderBillMonthCard();
    document
      .querySelector("#bill-status-filter .shop-filter-flagged")
      .classList.toggle("hidden", !canViewAdvanceAlerts());

    // Sorting by sales opens by itself once a bill of the month has its shop sales filled in.
    const salesOption = document.querySelector('#bill-status-filter input[value="sales"]');
    const hasSales = state.bills.some((bill) => BILL_TOP_SORTS.sales.value(bill) > 0);
    salesOption.disabled = !hasSales && !salesOption.checked;
    salesOption.parentElement.querySelector("small").textContent = hasSales ? "" : "No sales yet";

    const bills = sortBills(getFilteredBills(), state.billSort);
    const total = state.bills.length;
    document.getElementById("bill-list-count").textContent =
      bills.length === total
        ? ""
        : `${bills.length} of ${total} shops`;

    // The filter and the search cover every shop first; only their result is split into pages.
    const query = (state.billSearchQuery || "").trim().toLowerCase();
    const pageKey = [state.billingMonth, query, state.billSort, ...state.billFilters].join("|");
    if (state.billPageKey !== pageKey) {
      state.billPageKey = pageKey;
      state.billPage = 1;
    }
    state.billPage = Math.max(1, Math.min(state.billPage, Math.ceil(bills.length / SHOPS_PER_PAGE)));
    renderRoundPager("billing-pager", state.billPage, SHOPS_PER_PAGE, bills.length);

    const pageStart = (state.billPage - 1) * SHOPS_PER_PAGE;
    const shopById = new Map(state.shops.map((s) => [s.id, s]));
    grid.classList.toggle("is-few", bills.length > 0 && bills.length <= 2);
    const html =
      bills.length > 0
        ? (getShopView("billing") === "list" ? billListHead() : "") +
          bills
            .slice(pageStart, pageStart + SHOPS_PER_PAGE)
            .map((bill) => renderBillCard(bill, shopById))
            .join("")
        : `<div class="shop-overview-empty">${
            total === 0
              ? `No bills generated for ${escapeHtml(formatMonthFull(state.billingMonth))}.`
              : "No shops match this filter or search."
          }</div>`;
    showShops(grid, "billing", html, bills.length > 0);
    resumeMailButtons(grid);
    syncMailSelectionUI();
  }

  function initBillList() {
    const grid = document.getElementById("billing-cards-grid");
    if (!grid) return;
    initShopFilter("bill-status-filter", (statuses, sort) => {
      state.billFilters = statuses;
      state.billSort = sort;
      renderBillingCardsGrid();
    });
    initShopPager("billing-pager", "bill-list", (page) => {
      state.billPage = page;
      renderBillingCardsGrid();
    });

    const openCard = (card) => {
      const shopId = card.dataset.shopId;
      if (!state.mailMode) {
        openShopBillingDashboard(shopId);
        return;
      }
      if (state.mailSending) return;
      const isSelected = !state.selectedMailShopIds.has(shopId);
      if (isSelected) state.selectedMailShopIds.add(shopId);
      else state.selectedMailShopIds.delete(shopId);
      card.classList.toggle("is-selected", isSelected);
      card.setAttribute("aria-pressed", String(isSelected));
      syncMailSelectionUI();
    };
    grid.addEventListener("click", (e) => {
      const warningBtn = e.target.closest("[data-warning-shop-id]");
      if (warningBtn) {
        if (!warningBtn.disabled) sendWarningMail(warningBtn.dataset.warningShopId);
        return;
      }
      const card = e.target.closest("[data-card]");
      if (card) openCard(card);
    });
    grid.addEventListener("keydown", (e) => {
      if ((e.key !== "Enter" && e.key !== " ") || !e.target.matches("[data-card]")) return;
      e.preventDefault();
      openCard(e.target);
    });
  }

  async function performBillUndoRedo(billId, action) {
    if (!billId) return;
    try {
      const updated = await apiRequest(
        `${API_BASE}/bills/${encodeURIComponent(billId)}/${action}`,
        { method: "POST" }
      );
      await loadBills();
      renderOverview();
      if (state.selectedBillingShopId === updated.shop_id) {
        await openShopBillingDashboard(updated.shop_id);
      }
      showToast(
        action === "undo"
          ? "Reverted to previous bill state"
          : "Redid bill change"
      );
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  function showBillingGridView() {
    state.selectedBillingShopId = null;
    state.activeShopBill = null;
    destroyShopDashboardCharts();
    closeModal("shop-billing-modal");
    const sdbEl = document.getElementById("shop-billing-dashboard");
    if (sdbEl) sdbEl.classList.add("hidden");
    const gridView = document.getElementById("billing-grid-view");
    if (gridView) gridView.classList.remove("hidden");
  }

  function renderShopDashboardCharts(bill, historyBills) {
    if (typeof Chart === "undefined") return;
    ensureChartJsDefaults();
    destroyShopDashboardCharts();

    // Left Chart: Doughnut Breakdown of Active Month Bill
    if (bill) {
      const pieCtx = document
        .getElementById("shop-bill-pie-canvas")
        .getContext("2d");
      const pieValues = [
        Number(bill.rs_licensing_fee || 0),
        Number(bill.gst_18_percent || 0),
        Number(bill.maintenance || 0),
        Number(bill.eb_charges || 0),
      ];
      state.charts.shopBillPie = new Chart(pieCtx, {
        type: "doughnut",
        plugins: [doughnutCenterTextPlugin],
        data: {
          labels: ["RS / Lic. Fee", "GST (18%)", "Maintenance", "EB Charges"],
          datasets: [
            {
              data: pieValues,
              backgroundColor: ["#dc2626", "#f59e0b", "#1e293b", "#10b981"],
              borderWidth: 2,
              borderColor: "#ffffff",
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          devicePixelRatio: getRetinaDpr(),
          cutout: "60%",
          plugins: {
            legend: buildDoughnutLegendOptions(),
            tooltip: { callbacks: buildCurrencyTooltipCallback(true) },
            datalabels: buildDoughnutDatalabelsOptions(),
            doughnutCenterText: {
              title: "Monthly Total",
              value: formatRupeeLabel(bill.monthly_total || 0),
            },
          },
        },
      });
    }

    // Right Chart: Multi-Month Performance Trend
    if (historyBills && historyBills.length > 0) {
      const trendCtx = document
        .getElementById("shop-trend-bar-canvas")
        .getContext("2d");
      const hasAnySales = historyBills.some(
        (b) => Number(b.monthly_sales || 0) > 0
      );
      const trendDatasets = [];
      if (hasAnySales) {
        trendDatasets.push({
          label: "Monthly Sales",
          data: historyBills.map((b) => Number(b.monthly_sales || 0)),
          backgroundColor: "rgba(100, 116, 139, 0.8)",
          borderRadius: 6,
          maxBarThickness: 48,
        });
      }
      trendDatasets.push(
        {
          label: "RS / Lic. Fee",
          data: historyBills.map((b) => Number(b.rs_licensing_fee || 0)),
          backgroundColor: "rgba(220, 38, 38, 0.88)",
          borderRadius: 6,
          maxBarThickness: 48,
        },
        {
          label: "Total Billed",
          data: historyBills.map((b) => Number(b.monthly_total || 0)),
          backgroundColor: "rgba(245, 158, 11, 0.88)",
          borderRadius: 6,
          maxBarThickness: 48,
        }
      );

      state.charts.shopTrendBar = new Chart(trendCtx, {
        type: "bar",
        data: {
          labels: historyBills.map((b) => formatMonthShort(b.billing_month)),
          datasets: trendDatasets,
        },
        options: buildBarOptions(true),
      });
    }
  }

  function getDaysInMonth(billingMonth) {
    const m = /^(\d{4})-(\d{2})$/.exec((billingMonth || "").trim());
    if (!m) return 30;
    return new Date(Number(m[1]), Number(m[2]), 0).getDate();
  }

  function setBillingPeriodModeUI(mode) {
    state.billingPeriodMode = mode === "daywise" ? "daywise" : "full";
    const fullBtn = document.getElementById("btn-sdb-mode-full");
    const dayBtn = document.getElementById("btn-sdb-mode-daywise");
    const strip = document.getElementById("sdb-daywise-strip");
    if (fullBtn) {
      const isFull = state.billingPeriodMode === "full";
      fullBtn.classList.toggle("active", isFull);
      fullBtn.setAttribute("aria-selected", isFull ? "true" : "false");
    }
    if (dayBtn) {
      const isDay = state.billingPeriodMode === "daywise";
      dayBtn.classList.toggle("active", isDay);
      dayBtn.setAttribute("aria-selected", isDay ? "true" : "false");
    }
    if (strip) {
      strip.classList.toggle("hidden", state.billingPeriodMode !== "daywise");
    }
  }

  function getBilledDaysFromDateInput(totalDays, fallbackDays) {
    if (state.billingPeriodMode === "full") {
      return totalDays;
    }
    const fromEl = document.getElementById("sdb-from-date");
    const toEl = document.getElementById("sdb-to-date");
    if (fromEl && toEl && fromEl.value && toEl.value) {
      const fromMs = Date.parse(`${fromEl.value}T00:00:00Z`);
      const toMs = Date.parse(`${toEl.value}T00:00:00Z`);
      if (!Number.isNaN(fromMs) && !Number.isNaN(toMs)) {
        const days = Math.round((toMs - fromMs) / 86400000) + 1;
        return Math.min(totalDays, Math.max(1, days));
      }
    }
    const dateInput = document.getElementById("sdb-billed-days-input");
    if (!dateInput || !dateInput.value) return fallbackDays;
    const parts = dateInput.value.split("-");
    if (parts.length !== 3) return fallbackDays;
    const parsedDay = parseInt(parts[2], 10);
    if (Number.isNaN(parsedDay)) return fallbackDays;
    return Math.min(totalDays, Math.max(1, parsedDay));
  }

  function populateBilledDaysSelect(activeBill) {
    const fromEl = document.getElementById("sdb-from-date");
    const toEl = document.getElementById("sdb-to-date");
    if (!activeBill) {
      if (fromEl) fromEl.value = "";
      if (toEl) toEl.value = "";
      setBillingPeriodModeUI("full");
      return;
    }
    const ym = (activeBill.billing_month || state.billingMonth || "").trim();
    const totalDays = Number(
      activeBill.total_days_in_month || getDaysInMonth(ym)
    );
    const currentDays = Math.min(
      totalDays,
      Math.max(1, Number(activeBill.billed_days || totalDays))
    );
    const padDay = (d) => String(d).padStart(2, "0");
    if (/^\d{4}-\d{2}$/.test(ym) && fromEl && toEl) {
      const minDate = `${ym}-01`;
      const maxDate = `${ym}-${padDay(totalDays)}`;
      fromEl.min = minDate;
      fromEl.max = maxDate;
      toEl.min = minDate;
      toEl.max = maxDate;
      fromEl.value = minDate;
      toEl.value = `${ym}-${padDay(currentDays)}`;
    }
    setBillingPeriodModeUI(currentDays < totalDays ? "daywise" : "full");
  }

  // Bill window: amounts shown while not editing, and the calculation row at the bottom.
  function renderBillWindowTexts({ billedDays, revPct, revShareAmount, gst18, cashAmount, monthlyTotal, prevOut, totalPaid, totalBalance }) {
    const setText = (id, text) => {
      document.getElementById(id).textContent = text;
    };
    const setMoney = (id, amount) => {
      document.getElementById(id).innerHTML = plainMoney(amount);
    };
    document.querySelectorAll("#sdb-editor-grid [data-amount-of]").forEach((el) => {
      const input = document.getElementById(el.dataset.amountOf);
      el.innerHTML = plainMoney(Number(input.value) || 0);
    });
    setText("sdb-rev-pct-label", `${Number(revPct.toFixed(2))}%`);
    setText(
      "sdb-rent-title",
      state.billingPeriodMode === "daywise"
        ? `Rent for ${billedDays} ${billedDays === 1 ? "day" : "days"}`
        : "Rent"
    );
    setMoney("sdb-f-rev-amt", revShareAmount);
    setMoney("sdb-f-gst18", gst18);
    setMoney("sdb-f-cash", cashAmount);
    setMoney("sdb-f-monthly-total", monthlyTotal);
    setMoney("sdb-total-paid", totalPaid);
    setMoney("sdb-calc-bill", monthlyTotal);
    setMoney("sdb-calc-previous", prevOut);
    setMoney("sdb-calc-paid", totalPaid);
    // A bill that is paid shows what was paid, not a zero.
    const isPaid = Math.abs(totalBalance) < 0.01 && totalPaid > 0;
    setMoney("sdb-f-balance", isPaid ? totalPaid : Math.abs(totalBalance));
    setText("sdb-balance-label", isPaid ? "Fully paid" : totalBalance < 0 ? "Extra paid" : "Balance to pay");
    document.getElementById("sdb-calc").classList.toggle("is-paid", isPaid || totalBalance < 0);
  }

  // Day-wise bills divide rent, maintenance and EB charges by days. The full-month amounts of
  // maintenance and EB are kept on the inputs, so changing the days always starts from them.
  const DAYWISE_CHARGE_INPUTS = ["sdb-f-maint", "sdb-f-eb"];

  function getActiveBillDays() {
    const bill = state.activeShopBill;
    const totalDays = Number(bill.total_days_in_month || getDaysInMonth(bill.billing_month));
    const billedDays = getBilledDaysFromDateInput(totalDays, Number(bill.billed_days || totalDays));
    return { totalDays, billedDays };
  }

  function fillDaywiseCharges() {
    const { totalDays, billedDays } = getActiveBillDays();
    DAYWISE_CHARGE_INPUTS.forEach((id) => {
      const input = document.getElementById(id);
      const full = Number(input.dataset.fullMonth || 0);
      input.value = billedDays < totalDays ? round2((full / totalDays) * billedDays) : full;
    });
    // If the smaller EB charge is already overpaid, the extra counts towards the rent payment.
    const ebPaidInput = document.getElementById("sdb-f-eb-paid");
    const accPaidInput = document.getElementById("sdb-f-acc-paid");
    const paid = (Number(ebPaidInput.value) || 0) + (Number(accPaidInput.value) || 0);
    const ebPaid = Math.min(
      Number(ebPaidInput.dataset.entered || 0),
      Number(document.getElementById("sdb-f-eb").value) || 0,
      paid
    );
    ebPaidInput.value = round2(ebPaid);
    accPaidInput.value = round2(paid - ebPaid);
  }

  function rememberTypedCharge(input) {
    const typed = Number(input.value) || 0;
    if (input.id === "sdb-f-eb-paid") input.dataset.entered = typed;
    if (!DAYWISE_CHARGE_INPUTS.includes(input.id)) return;
    const { totalDays, billedDays } = getActiveBillDays();
    input.dataset.fullMonth = billedDays < totalDays ? round2((typed / billedDays) * totalDays) : typed;
  }

  function updateShopDashboardEditorAndValidate(showToastOnError = false) {
    const bill = state.activeShopBill;
    if (!bill) return true;

    const fixedRs = Number(bill.fixed_rs_licensing_fee || 0);
    const revPct = Number(bill.revenue_share_percent || 0);
    const origSales = Number(bill.monthly_sales || 0);
    const totalDays = Number(
      bill.total_days_in_month || getDaysInMonth(bill.billing_month)
    );
    const origBilledDays = Number(bill.billed_days || totalDays);
    const billedDays = getBilledDaysFromDateInput(totalDays, origBilledDays);
    const effectiveFixedRent =
      state.billingPeriodMode === "daywise"
        ? round2((fixedRs / totalDays) * billedDays)
        : fixedRs;

    const salesInput = document.getElementById("sdb-f-sales");
    const rsInput = document.getElementById("sdb-f-rs");
    const gstInput = document.getElementById("sdb-f-gst");
    const maintInput = document.getElementById("sdb-f-maint");
    const ebInput = document.getElementById("sdb-f-eb");
    const prevOutInput = document.getElementById("sdb-f-prev-out");
    const ebPaidInput = document.getElementById("sdb-f-eb-paid");
    const accPaidInput = document.getElementById("sdb-f-acc-paid");
    const gstPaidInput = document.getElementById("sdb-f-gst-paid");

    const sales = parseFloat(salesInput.value || "0");
    const revShareAmount = round2(sales * (revPct / 100));
    let rsFee = parseFloat(rsInput.value || "0");

    const origMode = origBilledDays < totalDays ? "daywise" : "full";
    if (
      (sales !== origSales ||
        billedDays !== origBilledDays ||
        state.billingPeriodMode !== origMode) &&
      !rsInput.dataset.manualEdit
    ) {
      rsFee = Math.max(effectiveFixedRent, revShareAmount);
      rsInput.value = rsFee;
    }

    const toNum = (val) => {
      const cleaned = String(val ?? "").replace(/[₹,\s]/g, "");
      const n = Number(cleaned);
      return Number.isFinite(n) ? n : 0;
    };

    const gstFee = toNum(gstInput.value);
    const gst18 = round2(gstFee * 0.18);
    // The cash part stays at its full-month amount in a day-wise bill.
    const fullMonthRent = Math.max(fixedRs, revShareAmount);
    const cashBase = billedDays < totalDays && fullMonthRent > 0 ? fullMonthRent : rsFee;
    const cashAmount = round2(cashBase - gstFee);
    const maint = maintInput.value !== "" ? toNum(maintInput.value) : 0;
    const ebCharges = toNum(ebInput.value);
    const prevOut = toNum(prevOutInput.value);
    const ebPaid = toNum(ebPaidInput.value);
    const accPaid = toNum(accPaidInput.value);
    const gstPaid = toNum(gstPaidInput.value);

    const monthlyTotal = round2(gst18 + rsFee + cashAmount + maint + ebCharges);
    const totalPaid = round2(ebPaid + accPaid + gstPaid);
    const totalBalance = round2(monthlyTotal + prevOut - totalPaid);

    // Update top KPI cards live
    document.getElementById("sdb-kpi-sales").textContent = formatCurrency(sales);
    document.getElementById("sdb-kpi-billed").textContent =
      formatCurrency(monthlyTotal);
    document.getElementById("sdb-kpi-paid").textContent =
      formatCurrency(totalPaid);
    document.getElementById("sdb-kpi-balance").textContent =
      formatCurrency(totalBalance);

    // Update collection progress bar
    const totalDuePool = Math.max(0, monthlyTotal + prevOut);
    const pct =
      totalDuePool > 0
        ? Math.min(100, Math.max(0, (totalPaid / totalDuePool) * 100))
        : 0;
    document.getElementById("sdb-progress-paid").textContent =
      formatCurrency(totalPaid);
    document.getElementById("sdb-progress-rem").textContent = formatCurrency(
      Math.max(0, totalBalance)
    );
    document.getElementById("sdb-progress-fill").style.width = `${pct.toFixed(
      1
    )}%`;

    const totalBalanceDue = Math.max(0, round2(monthlyTotal + prevOut - ebPaid - gstPaid));

    // Dynamic min/max bounds
    ebPaidInput.min = "0";
    ebPaidInput.max = String(Math.max(0, ebCharges));
    accPaidInput.min = "0";
    accPaidInput.max = String(totalBalanceDue);
    gstPaidInput.min = "0";
    gstPaidInput.max = String(Math.max(0, gst18));

    renderBillWindowTexts({ billedDays, revPct, revShareAmount, gst18, cashAmount, monthlyTotal, prevOut, totalPaid, totalBalance });

    const errors = [];
    let firstInvalidEl = null;

    const ebCard = document.getElementById("sdb-card-eb-paid");
    const ebErrEl = document.getElementById("sdb-err-eb-paid");
    const accCard = document.getElementById("sdb-card-acc-paid");
    const accErrEl = document.getElementById("sdb-err-acc-paid");
    const gstCard = document.getElementById("sdb-card-gst-paid");
    const gstErrEl = document.getElementById("sdb-err-gst-paid");

    ebPaidInput.classList.remove("inline-input-error");
    accPaidInput.classList.remove("inline-input-error");
    gstPaidInput.classList.remove("inline-input-error");
    if (ebCard) ebCard.classList.remove("sdb-mini-card--error");
    if (accCard) accCard.classList.remove("sdb-mini-card--error");
    if (gstCard) gstCard.classList.remove("sdb-mini-card--error");
    if (ebErrEl) {
      ebErrEl.textContent = "";
      ebErrEl.classList.add("hidden");
    }
    if (accErrEl) {
      accErrEl.textContent = "";
      accErrEl.classList.add("hidden");
    }
    if (gstErrEl) {
      gstErrEl.textContent = "";
      gstErrEl.classList.add("hidden");
    }

    if (Number.isNaN(ebPaid) || ebPaid < 0 || ebPaid > ebCharges) {
      const msg = `EB Paid Online cannot exceed EB Charges (${formatCurrency(ebCharges)})`;
      ebPaidInput.classList.add("inline-input-error");
      if (ebCard) ebCard.classList.add("sdb-mini-card--error");
      if (ebErrEl) {
        ebErrEl.textContent = msg;
        ebErrEl.classList.remove("hidden");
      }
      if (!firstInvalidEl) firstInvalidEl = ebPaidInput;
      errors.push(msg);
    }
    if (accPaid < 0 || accPaid > totalBalanceDue + 0.01) {
      const msg = `Paid Acc & Cash cannot exceed Total Balance Due (₹${totalBalanceDue.toFixed(2)})`;
      accPaidInput.classList.add("inline-input-error");
      if (accCard) accCard.classList.add("sdb-mini-card--error");
      if (accErrEl) {
        accErrEl.textContent = msg;
        accErrEl.classList.remove("hidden");
      }
      if (!firstInvalidEl) firstInvalidEl = accPaidInput;
      errors.push(msg);
    }
    if (gstPaid < 0 || gstPaid > gst18) {
      const msg = `Paid GST cannot exceed billed GST (${formatCurrency(gst18)})`;
      gstPaidInput.classList.add("inline-input-error");
      if (gstCard) gstCard.classList.add("sdb-mini-card--error");
      if (gstErrEl) {
        gstErrEl.textContent = msg;
        gstErrEl.classList.remove("hidden");
      }
      if (!firstInvalidEl) firstInvalidEl = gstPaidInput;
      errors.push(msg);
    }

    const saveBtn = document.getElementById("btn-sdb-save-bill");
    const banner = document.getElementById("billing-validation-banner");
    const bannerText = document.getElementById("billing-validation-text");

    if (errors.length > 0) {
      if (saveBtn) saveBtn.disabled = false;
      if (bannerText) bannerText.textContent = errors[0];
      if (banner) banner.classList.remove("hidden");
      if (showToastOnError) {
        showToast(errors[0], "error");
        if (firstInvalidEl) firstInvalidEl.focus();
      }
      return false;
    }

    if (saveBtn) saveBtn.disabled = false;
    if (banner) banner.classList.add("hidden");
    return true;
  }

  function renderShopHistoryTable(historyBills) {
    const tbody = document.getElementById("shop-history-tbody");
    if (!historyBills || historyBills.length === 0) {
      tbody.innerHTML = `<tr><td colspan="11" class="empty-cell">No billing history found for this shop.</td></tr>`;
      return;
    }

    tbody.innerHTML = historyBills
      .map((b) => {
        const totalPaid =
          Number(b.eb_paid_online || 0) +
          Number(b.paid_acc_and_cash || 0) +
          Number(b.paid_gst || 0);
        const isCurrent = b.billing_month === state.billingMonth;
        return `
        <tr class="${isCurrent ? "row-active-month" : ""}">
          <td><strong>${escapeHtml(b.billing_month)}</strong></td>
          <td class="num">${formatCurrency(b.monthly_sales)}</td>
          <td class="num">${formatCurrency(b.rs_licensing_fee)}</td>
          <td class="num">${formatCurrency(b.gst_18_percent)}</td>
          <td class="num">${formatCurrency(b.maintenance ?? 0)}</td>
          <td class="num">${formatCurrency(b.eb_charges)}</td>
          <td class="num col-total">${formatCurrency(b.monthly_total)}</td>
          <td class="num">${formatCurrency(b.previous_outstandings)}</td>
          <td class="num">${formatCurrency(totalPaid)}</td>
          <td class="num col-balance">${formatCurrency(b.total_balance)}</td>
          <td>
            <button type="button" class="btn btn-secondary btn-sm btn-open-hist-month" data-month="${escapeHtml(
          b.billing_month
        )}">
              ${isCurrent ? "Active" : "Open Month"}
            </button>
          </td>
        </tr>`;
      })
      .join("");

    tbody.querySelectorAll(".btn-open-hist-month").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = btn.dataset.month;
        if (m && m !== state.billingMonth) {
          setBillingMonth(m);
        }
      });
    });
  }

  const BILLING_PENCIL_SVG = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>`;
  const BILLING_CHECK_SVG = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;

  function getBillingModalSnapshot() {
    const ids = [
      "sdb-f-sales",
      "sdb-f-rs",
      "sdb-f-gst",
      "sdb-f-maint",
      "sdb-f-eb",
      "sdb-f-prev-out",
      "sdb-f-eb-paid",
      "sdb-f-acc-paid",
      "sdb-f-gst-paid",
    ];
    const snap = {
      billingMode: state.billingPeriodMode || "full",
      fromDate: document.getElementById("sdb-from-date")?.value || "",
      toDate: document.getElementById("sdb-to-date")?.value || "",
    };
    ids.forEach((id) => {
      const el = document.getElementById(id);
      const val = el ? parseFloat(el.value || "0") : 0;
      snap[id] = Number.isFinite(val) ? Number(val.toFixed(2)) : 0;
    });
    return snap;
  }

  function hasBillingModalChanges() {
    if (!state.billingInitialSnapshot) return true;
    // Day-wise bills saved before maintenance and EB were divided by days can be saved again.
    const bill = state.activeShopBill;
    if (bill && Number(bill.billed_days) < Number(bill.total_days_in_month) && bill.full_month_eb_charges == null) {
      return true;
    }
    const current = getBillingModalSnapshot();
    return Object.keys(current).some(
      (k) => current[k] !== state.billingInitialSnapshot[k]
    );
  }

  function setBillingModalEditMode(isEditing) {
    state.billingModalEditMode = Boolean(isEditing);
    if (state.billingModalEditMode) {
      state.billingInitialSnapshot = getBillingModalSnapshot();
    }
    const modalCard = document.querySelector("#shop-billing-modal .sdb-editor-modal-card");
    if (modalCard) {
      modalCard.classList.toggle("is-editing", state.billingModalEditMode);
    }

    const inputs = document.querySelectorAll("#sdb-editor-grid input");
    inputs.forEach((inp) => {
      inp.readOnly = !state.billingModalEditMode;
      inp.tabIndex = state.billingModalEditMode ? 0 : -1;
    });

    const canEdit = canEditBills();
    const fullModeBtn = document.getElementById("btn-sdb-mode-full");
    const dayModeBtn = document.getElementById("btn-sdb-mode-daywise");
    const fromDateEl = document.getElementById("sdb-from-date");
    const toDateEl = document.getElementById("sdb-to-date");
    if (fullModeBtn) fullModeBtn.disabled = !canEdit || !state.activeShopBill;
    if (dayModeBtn) dayModeBtn.disabled = !canEdit || !state.activeShopBill;
    if (fromDateEl) fromDateEl.disabled = !state.billingModalEditMode;
    if (toDateEl) toDateEl.disabled = !state.billingModalEditMode;

    const modePill = document.getElementById("sdb-mode-pill");
    if (modePill) {
      if (state.billingModalEditMode) {
        modePill.className = "sdb-mode-pill sdb-mode-pill--edit";
        modePill.innerHTML = `<span class="sdb-editing-dot" aria-hidden="true"></span>Editing`;
      } else {
        modePill.className = "sdb-mode-pill sdb-mode-pill--view";
        modePill.textContent = "View Only";
      }
    }

    const sendMailDockBtn = document.getElementById("btn-sdb-send-mail");
    if (sendMailDockBtn) {
      const canWrite = getEffectivePermissions().billing === "write";
      sendMailDockBtn.classList.toggle("hidden", !canWrite);
      sendMailDockBtn.disabled = !state.activeShopBill;
    }

    document.getElementById("btn-sdb-delete").classList.toggle("hidden", !canEdit || !state.activeShopBill);

    const editSaveBtn = document.getElementById("btn-sdb-save-bill");
    if (editSaveBtn) {
      editSaveBtn.classList.toggle("hidden", !canEdit);
      if (state.billingModalEditMode) {
        editSaveBtn.innerHTML = BILLING_CHECK_SVG;
        editSaveBtn.setAttribute("data-tooltip", "Save Changes");
        editSaveBtn.setAttribute("aria-label", "Save Changes");
        editSaveBtn.classList.add("sdb-dock-btn--save-active");
      } else {
        editSaveBtn.innerHTML = BILLING_PENCIL_SVG;
        editSaveBtn.setAttribute("data-tooltip", "Edit");
        editSaveBtn.setAttribute("aria-label", "Edit");
        editSaveBtn.classList.remove("sdb-dock-btn--save-active");
        editSaveBtn.disabled = false;
      }
    }

    const undoBtn = document.getElementById("btn-sdb-undo");
    const redoBtn = document.getElementById("btn-sdb-redo");
    const bill = state.activeShopBill;
    if (undoBtn) {
      undoBtn.classList.toggle("hidden", !canEdit);
      undoBtn.disabled = !state.billingModalEditMode || !(bill && bill.can_undo);
    }
    if (redoBtn) {
      redoBtn.classList.toggle("hidden", !canEdit);
      redoBtn.disabled = !state.billingModalEditMode || !(bill && bill.can_redo);
    }
  }

  async function openShopBillingDashboard(shopId) {
    state.selectedBillingShopId = shopId;

    const shop = state.shops.find((s) => s.id === shopId);
    // The loader only comes when the bill takes long, and it is gone before the window opens.
    let isLoaderAsked = false;
    const slowTimer = setTimeout(() => {
      isLoaderAsked = true;
      showGlobalLoader();
    }, 500);
    let historyBills;
    try {
      historyBills = await apiRequest(`${API_BASE}/bills?shop_id=${encodeURIComponent(shopId)}`, { showLoader: false });
    } finally {
      clearTimeout(slowTimer);
      if (isLoaderAsked) hideGlobalLoader(true);
    }
    // Another card was clicked in the meantime.
    if (state.selectedBillingShopId !== shopId) return;
    state.selectedShopHistoryBills = historyBills;

    const activeBill =
      historyBills.find((b) => b.billing_month === state.billingMonth) || null;
    state.activeShopBill = activeBill;
    document.getElementById("sdb-calc").classList.toggle("hidden", !activeBill);

    const shopName = shop?.shop_name || activeBill?.shop_name || "Shop Billing";
    const shopNums =
      (shop?.shop_numbers || activeBill?.shop_numbers || []).join(", ") || "-";
    const shopTitleEl = document.getElementById("sdb-shop-title");
    if (shopTitleEl) shopTitleEl.textContent = shopName;
    const shopNumsEl = document.getElementById("sdb-shop-numbers");
    if (shopNumsEl) shopNumsEl.textContent = shopNums;

    const modalTitleEl = document.getElementById("sdb-modal-title");
    if (modalTitleEl) modalTitleEl.textContent = shopName;
    document.getElementById("sdb-modal-meta").textContent = `${shopNums}, ${formatMonthFull(state.billingMonth)}`;

    const noBillCard = document.getElementById("sdb-no-bill-card");
    const editorGrid = document.getElementById("sdb-editor-grid");
    const saveBtn = document.getElementById("btn-sdb-save-bill");
    const undoBtn = document.getElementById("btn-sdb-undo");
    const redoBtn = document.getElementById("btn-sdb-redo");
    const stepBadge = document.getElementById("sdb-history-step");
    const genSingleBtn = document.getElementById("btn-sdb-generate-single");
    document.getElementById("billing-validation-banner").classList.add("hidden");

    if (!activeBill) {
      populateBilledDaysSelect(null);
      noBillCard.classList.remove("hidden");
      editorGrid.classList.add("hidden");
      if (saveBtn) saveBtn.classList.add("hidden");
      if (undoBtn) undoBtn.classList.add("hidden");
      if (redoBtn) redoBtn.classList.add("hidden");
      if (stepBadge) stepBadge.classList.add("hidden");
      genSingleBtn.classList.remove("hidden");

      document.getElementById("sdb-kpi-sales").textContent = "₹0.00";
      document.getElementById("sdb-kpi-billed").textContent = "₹0.00";
      document.getElementById("sdb-kpi-paid").textContent = "₹0.00";
      document.getElementById("sdb-kpi-balance").textContent = "₹0.00";
      document.getElementById("sdb-progress-paid").textContent = "₹0.00";
      document.getElementById("sdb-progress-rem").textContent = "₹0.00";
      document.getElementById("sdb-progress-fill").style.width = "0%";
    } else {
      populateBilledDaysSelect(activeBill);
      noBillCard.classList.add("hidden");
      editorGrid.classList.remove("hidden");
      if (saveBtn) saveBtn.classList.remove("hidden");
      if (undoBtn) undoBtn.classList.remove("hidden");
      if (redoBtn) redoBtn.classList.remove("hidden");
      if (stepBadge) stepBadge.classList.remove("hidden");
      genSingleBtn.classList.add("hidden");

      if (undoBtn) undoBtn.disabled = !activeBill.can_undo;
      if (redoBtn) redoBtn.disabled = !activeBill.can_redo;
      if (stepBadge) {
        stepBadge.textContent = `Step ${activeBill.current_step || 1} of ${activeBill.total_steps || 1}`;
      }

      const rsInput = document.getElementById("sdb-f-rs");
      delete rsInput.dataset.manualEdit;

      document.getElementById("sdb-f-sales").value =
        activeBill.monthly_sales ?? 0;
      rsInput.value = activeBill.rs_licensing_fee ?? 0;
      document.getElementById("sdb-f-gst").value =
        activeBill.gst_licensing_fee ?? 0;

      const maintInput = document.getElementById("sdb-f-maint");
      maintInput.value = activeBill.maintenance ?? 0;
      maintInput.dataset.fullMonth = activeBill.full_month_maintenance ?? activeBill.maintenance ?? 0;
      maintInput.classList.toggle(
        "inline-input-missing",
        Boolean(activeBill.maintenance_missing_alert)
      );

      let ebPaidInit = Number(activeBill.eb_paid_online ?? 0);
      let accPaidInit = Number(activeBill.paid_acc_and_cash ?? 0);
      let gstPaidInit = Number(activeBill.paid_gst ?? 0);
      const ebChargesInit = Number(activeBill.eb_charges ?? 0);
      const gst18Init = Number(activeBill.gst_18_percent ?? 0);
      if (ebPaidInit > ebChargesInit + 0.01 || gstPaidInit > gst18Init + 0.01) {
        const toP = (v) => Math.max(0, Math.round((Number(v) || 0) * 100));
        const ebBilledP = toP(ebChargesInit);
        const gstBilledP = toP(gst18Init);
        const maintBilledP = toP(activeBill.maintenance ?? 0);
        const rentBilledP = toP(activeBill.rs_licensing_fee ?? 0);
        const prevBilledP = toP(activeBill.previous_outstandings ?? 0);

        const rawEbP = toP(ebPaidInit);
        const rawGstP = toP(gstPaidInit);
        const rawAcP = toP(accPaidInit);

        const ebSettledP = Math.min(rawEbP, ebBilledP);
        const gstSettledP = Math.min(rawGstP, gstBilledP);
        let remAc = rawAcP;
        const maintSettledP = Math.min(remAc, maintBilledP);
        remAc -= maintSettledP;
        const rentSettledP = Math.min(remAc, rentBilledP);
        remAc -= rentSettledP;
        const prevSettledP = Math.min(remAc, prevBilledP);
        remAc -= prevSettledP;

        let excessP = (rawEbP - ebSettledP) + (rawGstP - gstSettledP) + remAc;
        const ebAdd = Math.min(excessP, Math.max(0, ebBilledP - ebSettledP));
        excessP -= ebAdd;
        const gstAdd = Math.min(excessP, Math.max(0, gstBilledP - gstSettledP));
        excessP -= gstAdd;
        const maintAdd = Math.min(excessP, Math.max(0, maintBilledP - maintSettledP));
        excessP -= maintAdd;
        const rentAdd = Math.min(excessP, Math.max(0, rentBilledP - rentSettledP));
        excessP -= rentAdd;
        const prevAdd = Math.min(excessP, Math.max(0, prevBilledP - prevSettledP));
        excessP -= prevAdd;

        ebPaidInit = Math.round(ebSettledP + ebAdd) / 100;
        gstPaidInit = Math.round(gstSettledP + gstAdd) / 100;
        accPaidInit = Math.round(maintSettledP + rentSettledP + prevSettledP + maintAdd + rentAdd + prevAdd + excessP) / 100;
      }

      const ebInput = document.getElementById("sdb-f-eb");
      ebInput.value = activeBill.eb_charges ?? 0;
      ebInput.dataset.fullMonth = activeBill.full_month_eb_charges ?? activeBill.eb_charges ?? 0;
      document.getElementById("sdb-f-prev-out").value =
        activeBill.previous_outstandings ?? 0;
      document.getElementById("sdb-f-eb-paid").value = ebPaidInit;
      document.getElementById("sdb-f-eb-paid").dataset.entered = ebPaidInit;
      document.getElementById("sdb-f-acc-paid").value = accPaidInit;
      document.getElementById("sdb-f-gst-paid").value = gstPaidInit;

      updateShopDashboardEditorAndValidate(false);
    }

    renderShopDashboardCharts(activeBill, historyBills);
    renderShopHistoryTable(historyBills);
    state.billingInitialSnapshot = getBillingModalSnapshot();
    setBillingModalEditMode(false);
    openModal("shop-billing-modal");
    getMailReady();
  }

  function forceCloseBillingModal() {
    setBillingModalEditMode(false);
    closeModal("shop-billing-modal");
  }

  function attemptCloseBillingModal() {
    if (state.billingModalEditMode && hasBillingModalChanges()) {
      state.unsavedGuardContext = "billing";
      openModal("unsaved-changes-modal");
      return;
    }
    forceCloseBillingModal();
  }

  // The question before a bill is saved. The saving itself is shown by cftSaving, as on every page.
  let billSaveAnswer = null;

  function hideBillSavePopup() {
    document.getElementById("bill-save-modal").classList.add("hidden");
    if (!document.querySelector(".modal:not(.hidden)")) {
      document.body.classList.remove("modal-open");
    }
  }

  function askToSaveBill() {
    const bill = state.activeShopBill;
    document.getElementById("bill-save-shop").textContent = nameAndMonth(bill.shop_name, bill.billing_month);
    document.getElementById("bill-save-balance-label").textContent =
      document.getElementById("sdb-balance-label").textContent;
    document.getElementById("bill-save-balance").textContent =
      document.getElementById("sdb-f-balance").textContent;
    document.getElementById("bill-save-modal").classList.remove("hidden");
    document.body.classList.add("modal-open");
    document.getElementById("btn-bill-save-ok").focus({ preventScroll: true });
    return new Promise((resolve) => {
      billSaveAnswer = resolve;
    });
  }

  // Keep editing, the backdrop, Esc and the browser's back button all come here.
  function dismissBillSavePopup() {
    const popup = document.getElementById("bill-save-modal");
    if (popup.classList.contains("hidden")) return false;
    hideBillSavePopup();
    billSaveAnswer?.(false);
    billSaveAnswer = null;
    return true;
  }

  async function saveActiveBillingModal(closeAfterSave = false) {
    const bill = state.activeShopBill;
    if (!bill) return false;
    if (!updateShopDashboardEditorAndValidate(true)) return false;

    const totalDays = Number(
      bill.total_days_in_month || getDaysInMonth(bill.billing_month)
    );
    const payload = {
      billed_days: getBilledDaysFromDateInput(
        totalDays,
        Number(bill.billed_days || totalDays)
      ),
      monthly_sales: parseFloat(
        document.getElementById("sdb-f-sales").value || "0"
      ),
      gst_licensing_fee: parseFloat(
        document.getElementById("sdb-f-gst").value || "0"
      ),
      // The server stores the full-month amounts and divides them by days itself.
      maintenance: Number(document.getElementById("sdb-f-maint").dataset.fullMonth || 0),
      eb_charges: Number(document.getElementById("sdb-f-eb").dataset.fullMonth || 0),
      previous_outstandings: parseFloat(
        document.getElementById("sdb-f-prev-out").value || "0"
      ),
      eb_paid_online: parseFloat(
        document.getElementById("sdb-f-eb-paid").value || "0"
      ),
      paid_acc_and_cash: parseFloat(
        document.getElementById("sdb-f-acc-paid").value || "0"
      ),
      paid_gst: parseFloat(
        document.getElementById("sdb-f-gst-paid").value || "0"
      ),
    };
    if (
      document.getElementById("sdb-f-rs").dataset.manualEdit === "1" ||
      state.billingPeriodMode === "daywise" ||
      payload.billed_days !== Number(bill.billed_days || totalDays)
    ) {
      payload.rs_licensing_fee = parseFloat(
        document.getElementById("sdb-f-rs").value || "0"
      );
    }

    showBillSaving(bill);
    try {
      const updated = await apiRequest(
        `${API_BASE}/bills/${encodeURIComponent(bill.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          showLoader: false,
        }
      );
      state.activeShopBill = updated;
      await loadBills({ showLoader: false });
      renderOverview();
      if (closeAfterSave) {
        forceCloseBillingModal();
      } else {
        setBillingModalEditMode(false);
      }
      window.cftSaving.done();
      loadAuditLogs("billing", 1);
      return true;
    } catch (err) {
      window.cftSaving.fail();
      showToast(err.message, "error");
      return false;
    }
  }

  let _ignoringMailPopstate = false;

  // The same row of buttons is used to choose bills for a mail and to choose bills to delete.
  function enterBulkMailMode(isDeleting = false) {
    state.mailMode = true;
    state.isDeletingBills = isDeleting;
    if (!isDeleting) getMailReady();
    ["mail-type", "btn-send-selected-mails"].forEach((id) =>
      document.getElementById(id).classList.toggle("hidden", isDeleting)
    );
    document.getElementById("btn-delete-selected-bills").classList.toggle("hidden", !isDeleting);
    document.getElementById("select-all-label").textContent = isDeleting ? "Select all bills" : "Select all shops";
    document.getElementById("send-mail-result-banner").classList.add("hidden");
    const toolbar = document.getElementById("send-mail-toolbar");
    if (toolbar) toolbar.classList.remove("hidden");
    if (!window.history.state || !window.history.state.bulkMailMode) {
      window.history.pushState({ bulkMailMode: true }, "");
    }
    renderBillingCardsGrid();
  }

  function exitBulkMailMode(fromPopstate = false, forceExit = false) {
    if (!state.mailMode && !fromPopstate) return;
    if (state.mailSending) {
      if (fromPopstate) window.history.pushState({ bulkMailMode: true }, "");
      return;
    }
    if (!forceExit && state.mailMode && state.selectedMailShopIds.size > 0) {
      if (fromPopstate) {
        window.history.pushState({ bulkMailMode: true }, "");
      }
      state.bulkExitGuardContext = "billing";
      const msgEl = document.getElementById("bulk-mail-exit-msg");
      if (msgEl) {
        msgEl.textContent = `Please uncheck the selected shops (${state.selectedMailShopIds.size}) before exiting.`;
      }
      openModal("bulk-mail-exit-modal");
      return;
    }
    state.mailMode = false;
    state.selectedMailShopIds.clear();
    const toolbar = document.getElementById("send-mail-toolbar");
    if (toolbar) toolbar.classList.add("hidden");
    renderBillingCardsGrid();
    if (!fromPopstate && window.history.state && window.history.state.bulkMailMode) {
      _ignoringMailPopstate = true;
      window.history.back();
    }
  }

  // --- Deleting bills ---
  const DELETE_ROWS_SHOWN = 4;
  let billsToDelete = [];

  function askToDeleteBills(bills) {
    if (bills.length === 0) return;
    billsToDelete = bills;
    const isOne = bills.length === 1;
    const title = isOne ? "Delete this bill?" : `Delete ${bills.length} bills?`;
    const collected = round2(bills.reduce((sum, bill) => sum + getBillPaidAmount(bill), 0));
    const shown = bills.length > DELETE_ROWS_SHOWN + 1 ? bills.slice(0, DELETE_ROWS_SHOWN) : bills;
    const rows = shown.map((bill) => {
      const paid = getBillPaidAmount(bill);
      return `<li><span><b>${escapeHtml(bill.shop_name)}</b><small>${escapeHtml((bill.shop_numbers || []).join(", "))}</small></span>
        <span><b>${plainMoney(bill.monthly_total)}</b><small>${paid > 0.004 ? `${plainMoney(paid)} collected` : "Nothing collected"}</small></span></li>`;
    });
    if (shown.length < bills.length) {
      const rest = bills.slice(shown.length);
      rows.push(`<li><span>and ${rest.length} more bills</span><span><b>${plainMoney(rest.reduce((sum, bill) => sum + Number(bill.monthly_total || 0), 0))}</b></span></li>`);
    }
    document.getElementById("bill-delete-title").textContent = title;
    document.getElementById("bill-delete-month").textContent = formatMonthFull(bills[0].billing_month);
    document.getElementById("bill-delete-list").innerHTML = rows.join("");
    document.getElementById("bill-delete-note").innerHTML =
      collected > 0.004
        ? `<b>${plainMoney(collected)} is already collected on ${isOne ? "this bill" : "these bills"}.</b> The money is not deleted. Generate bills makes ${isOne ? "the bill" : "the bills"} again and counts it.`
        : `Generate bills makes ${isOne ? "the bill" : "the bills"} again.`;
    document.getElementById("bill-delete-hint").textContent = `Sales and changes typed into ${isOne ? "the bill" : "the bills"} are not kept. ${UNDO_HINT}`;
    const okBtn = document.getElementById("btn-bill-delete-ok");
    const word = isOne ? "Delete bill" : `Delete ${bills.length} bills`;
    okBtn.querySelector(".open-btn-word > span").textContent = word;
    okBtn.setAttribute("aria-label", word);
    openModal("bill-delete-modal");
  }

  function deleteBills(bills) {
    const ids = bills.map((bill) => bill.id);
    const { branch } = state;
    const isWindowOpen = !document.getElementById("shop-billing-modal").classList.contains("hidden");
    const cards = bills.map((bill) => document.querySelector(`#billing-cards-grid [data-card="${CSS.escape(bill.shop_id)}"]`));
    return deleteWithUndo({
      label: bills.length === 1 ? `Bill of ${bills[0].shop_name}` : `${bills.length} bills`,
      sources: isWindowOpen ? [document.querySelector("#shop-billing-modal .sdb-editor-modal-card")] : cards.filter(Boolean),
      hide: { bills: (shown) => shown.filter((bill) => !ids.includes(bill.id)) },
      render: () => {
        if (isWindowOpen) forceCloseBillingModal();
        exitBulkMailMode(false, true);
        window.cftMotion.moveCards("#billing-cards-grid [data-card]", renderBillingCardsGrid);
        renderOverview();
        renderCollectionsPage();
      },
      reload: () => loadAllData(false),
      findBack: () => document.querySelector(`#billing-cards-grid [data-card="${CSS.escape(bills[0].shop_id)}"]`),
      request: () =>
        apiRequest(`${API_BASE}/bills/bulk-delete`, {
          method: "POST",
          body: JSON.stringify({ bill_ids: ids }),
          branch,
          showLoader: false,
          isPendingDelete: true,
        }),
      onDeleted: async (result) => {
        showToast(result.deleted_count === 1 ? "1 bill deleted" : `${result.deleted_count} bills deleted`);
        loadAuditLogs("billing", 1);
        await refreshInBackground();
      },
    });
  }

  // Invoice / GST dropdown next to the mail buttons
  function initMailTypeMenu() {
    const wrap = document.getElementById("mail-type");
    const toggle = document.getElementById("mail-type-toggle");
    const menu = document.getElementById("mail-type-menu");
    const options = [...menu.querySelectorAll("[data-mail-template]")];

    const setOpen = (isOpen) => {
      menu.classList.toggle("hidden", !isOpen);
      toggle.setAttribute("aria-expanded", isOpen ? "true" : "false");
      if (isOpen) options.find((o) => o.getAttribute("aria-checked") === "true")?.focus();
    };
    const choose = (option) => {
      document.getElementById("mailTemplateSelect").value = option.dataset.mailTemplate;
      options.forEach((o) => o.setAttribute("aria-checked", o === option ? "true" : "false"));
      toggle.querySelector(".mail-type-label").textContent =
        option.querySelector(".mail-type-name").firstChild.textContent;
      toggle.querySelector(".mail-type-icon").innerHTML = option.querySelector(".mail-type-icon").innerHTML;
      setOpen(false);
      toggle.focus();
    };

    toggle.addEventListener("click", () => setOpen(menu.classList.contains("hidden")));
    options.forEach((option) => option.addEventListener("click", () => choose(option)));
    wrap.addEventListener("keydown", (e) => {
      if (menu.classList.contains("hidden")) return;
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
        toggle.focus();
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const step = e.key === "ArrowDown" ? 1 : -1;
        const index = options.indexOf(document.activeElement);
        options[(index + step + options.length) % options.length].focus();
      }
    });
    document.addEventListener("click", (e) => {
      if (!wrap.contains(e.target)) setOpen(false);
    });
  }

  function initBillingControls() {
    initMailTypeMenu();
    const billShopFilter = document.getElementById("bill-shop-filter");
    if (billShopFilter) {
      billShopFilter.addEventListener("change", () => loadBills());
    }

    document
      .getElementById("btn-back-to-billing-grid")
      .addEventListener("click", () => showBillingGridView());

    document
      .getElementById("btn-toggle-send-mail")
      .addEventListener("click", () => {
        if (state.mailMode) {
          exitBulkMailMode();
        } else {
          enterBulkMailMode();
        }
      });

    document
      .getElementById("btn-cancel-send-mail")
      .addEventListener("click", () => {
        exitBulkMailMode(false, state.isDeletingBills);
      });

    document.getElementById("btn-delete-bills").addEventListener("click", () => enterBulkMailMode(true));
    document.getElementById("btn-delete-selected-bills").addEventListener("click", () => {
      askToDeleteBills(state.bills.filter((bill) => state.selectedMailShopIds.has(bill.shop_id)));
    });
    document.getElementById("btn-sdb-delete").addEventListener("click", () => {
      if (state.activeShopBill) askToDeleteBills([state.activeShopBill]);
    });
    document.getElementById("btn-bill-delete-ok").addEventListener("click", () => {
      closeModal("bill-delete-modal");
      deleteBills(billsToDelete);
    });

    document.addEventListener("click", (e) => {
      if (!state.mailMode) return;
      const mailExitEl = document.getElementById("bulk-mail-exit-modal");
      if (mailExitEl && !mailExitEl.classList.contains("hidden")) return;
      if (
        e.target.closest("#bulk-mail-exit-modal, #bill-delete-modal") ||
        // The path is used because page buttons are redrawn before this runs.
        e.composedPath().some(
          (el) => el.matches?.("#bill-month, #bill-list .shop-overview-header, #send-mail-toolbar, .view-menu, #billing-pager, #billing-cards-grid [data-card]")
        )
      ) {
        return;
      }
      exitBulkMailMode();
    });

    const mailExitDiscardBtn = document.getElementById("btn-mail-exit-discard");
    const mailExitKeepBtn = document.getElementById("btn-mail-exit-keep");
    const mailExitBackdrop = document.getElementById("bulk-mail-exit-backdrop");
    if (mailExitDiscardBtn) {
      mailExitDiscardBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const ctx = state.bulkExitGuardContext || "billing";
        closeModal("bulk-mail-exit-modal");
        if (ctx === "shops" && typeof state._exitShopsSelectMode === "function") {
          state._exitShopsSelectMode(false, true);
        } else {
          exitBulkMailMode(false, true);
        }
      });
    }
    if (mailExitKeepBtn) {
      mailExitKeepBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        closeModal("bulk-mail-exit-modal");
      });
    }
    if (mailExitBackdrop) {
      mailExitBackdrop.addEventListener("click", (e) => {
        e.stopPropagation();
        closeModal("bulk-mail-exit-modal");
      });
    }

    const selectAllMailEl = document.getElementById("select-all-mail-shops");
    selectAllMailEl.addEventListener("change", () => {
      if (selectAllMailEl.checked) {
        getFilteredBills().forEach((b) => state.selectedMailShopIds.add(b.shop_id));
      } else {
        getFilteredBills().forEach((b) => state.selectedMailShopIds.delete(b.shop_id));
      }
      renderBillingCardsGrid();
    });

    document
      .getElementById("btn-send-selected-mails")
      .addEventListener("click", async () => {
        const ids = Array.from(state.selectedMailShopIds);
        if (ids.length === 0 || state.mailSending) return;
        const sendBtn = document.getElementById("btn-send-selected-mails");
        const shopById = new Map(state.shops.map((s) => [s.id, s]));
        const noEmail = ids
          .map((id) => shopById.get(id))
          .filter((s) => s && !(s.email_id || "").trim())
          .map((s) => s.shop_name);
        if (noEmail.length === ids.length) {
          showToast("The selected shops have no email address saved. Add it on the Shops page.", "error");
          return;
        }
        state.mailSending = true;
        syncMailSelectionUI();
        setMailButton(sendBtn, "sending", "Sending");
        try {
          const selectedTemplate =
            document.getElementById("mailTemplateSelect")?.value || "gst";
          const res = await sendBillMails(state.billingMonth, ids, selectedTemplate, (sent) => {
            if (ids.length > MAIL_SHOPS_PER_REQUEST) setMailButton(sendBtn, "sending", `Sent ${sent} of ${ids.length}`);
          });
          const failed = res.failed_shops;
          setMailButton(sendBtn, "sent", failed.length ? `Sent ${res.sent_count} of ${ids.length}` : "Mail sent");
          await new Promise((resolve) => setTimeout(resolve, MAIL_SENT_MS));
          state.mailSending = false;
          // The button opens again before the row with the choices goes away.
          syncMailSelectionUI();
          await new Promise((resolve) => setTimeout(resolve, MAIL_OPEN_MS));
          exitBulkMailMode(false, true);

          const banner = document.getElementById("send-mail-result-banner");
          const parts = [
            `<strong>Mails for ${escapeHtml(state.billingMonth)}:</strong> sent to <strong>${res.sent_count}</strong> ${res.sent_count === 1 ? "shop" : "shops"}`,
          ];
          if (res.skipped_shops.length > 0) {
            parts.push(`Skipped (${res.skipped_shops.length}): ${escapeHtml(res.skipped_shops.join("; "))}`);
          }
          if (failed.length > 0) {
            parts.push(`Not sent (${failed.length}): ${escapeHtml(failed.join("; "))}`);
          }
          banner.classList.toggle("has-failed", failed.length > 0);
          banner.innerHTML = parts.join(" &nbsp;|&nbsp; ");
          banner.classList.remove("hidden");

          if (failed.length > 0) {
            showToast(`${failed.length} ${failed.length === 1 ? "mail was" : "mails were"} not sent. The reason is shown on the page.`, "error");
          }
          loadAuditLogs("billing", 1);
        } catch (err) {
          state.mailSending = false;
          syncMailSelectionUI();
          showToast(err.message, "error");
        }
      });

    const genBillsBtn = document.getElementById("btn-generate-bills");
    if (genBillsBtn) {
      genBillsBtn.addEventListener("click", async () => {
        // A bill that was just deleted has to be gone before it can be made again.
        await finishPendingDelete();
        const activeShops = (state.shops || []).filter(
          (s) => (s.agreement_status || "Active") === "Active"
        );
        const existingShopIds = new Set((state.bills || []).map((b) => b.shop_id));
        const missingShops = activeShops.filter((s) => !existingShopIds.has(s.id));
        const isForceRecalc = activeShops.length > 0 && missingShops.length === 0;

        const confirmMsg = isForceRecalc
          ? `All ${activeShops.length} active shop(s) already have bills for "${state.billingMonth}". Regenerate & recalculate existing bills?`
          : `Generate ${missingShops.length || activeShops.length} new bill(s) for "${state.billingMonth}" from the Shops master list?`;

        const ok = await confirmAction(
          confirmMsg,
          isForceRecalc ? "Regenerate Monthly Bills" : "Confirm Generate Bills",
          isForceRecalc ? "Regenerate" : "Confirm"
        );
        if (!ok) return;

        const prevText = genBillsBtn.textContent;
        genBillsBtn.disabled = true;
        genBillsBtn.textContent = "Generating...";
        try {
          const res = await apiRequest(`${API_BASE}/bills/generate`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              billing_month: state.billingMonth,
              shop_id: null,
              force_recalculate: isForceRecalc,
              include_vacated: false,
            }),
          });
          apiCache.clear();
          const createdCount = Number(res.created_count ?? res.bills_generated ?? 0);
          const updatedCount = Number(res.updated_count ?? 0);
          const skippedCount = Number(res.skipped_count ?? 0);
          const vacatedCount = Number(res.vacated_skipped_count ?? 0);
          const warnCount = Array.isArray(res.warnings) ? res.warnings.length : 0;

          await Promise.all([loadBills(), loadAllEbSummary()]);
          renderOverview();
          renderBillingCardsGrid();
          renderCollectionsPage();

          const parts = [];
          if (createdCount > 0) parts.push(`${createdCount} created`);
          if (updatedCount > 0) parts.push(`${updatedCount} recalculated`);
          if (skippedCount > 0) parts.push(`${skippedCount} skipped`);
          if (vacatedCount > 0) parts.push(`${vacatedCount} vacated excluded`);
          if (warnCount > 0) parts.push(`${warnCount} EB warning(s)`);
          showToast(
            parts.length > 0
              ? `Bills synced for ${res.billing_month || state.billingMonth}: ${parts.join(", ")}.`
              : `All bills are up to date for ${res.billing_month || state.billingMonth}.`
          );

          if (res.alerts && res.alerts.length > 0) {
            maybeOpenMaintenanceModal();
          }
          loadAuditLogs("billing", 1);
        } catch (err) {
          showToast(err.message || "Failed to generate bills.", "error");
        } finally {
          genBillsBtn.disabled = false;
          genBillsBtn.textContent = prevText;
        }
      });
    }

    document
      .getElementById("btn-sdb-generate-single")
      .addEventListener("click", async () => {
        if (!state.selectedBillingShopId) return;
        const ok = await confirmAction(
          `Are you sure you want to generate monthly bills for "${state.billingMonth}"?`,
          "Confirm Generate Bills",
          "Confirm"
        );
        if (!ok) return;
        try {
          const res = await apiRequest(`${API_BASE}/bills/generate`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              billing_month: state.billingMonth,
              shop_id: state.selectedBillingShopId,
            }),
          });
          showToast(`Generated bill for ${res.billing_month}.`);
          await loadBills();
          renderOverview();
          await openShopBillingDashboard(state.selectedBillingShopId);
          if (res.alerts && res.alerts.length > 0) {
            maybeOpenMaintenanceModal();
          }
          loadAuditLogs("billing", 1);
        } catch (err) {
          showToast(err.message, "error");
        }
      });

    document
      .getElementById("btn-sdb-undo")
      .addEventListener("click", () => {
        if (state.activeShopBill) {
          performBillUndoRedo(state.activeShopBill.id, "undo");
        }
      });

    document
      .getElementById("btn-sdb-redo")
      .addEventListener("click", () => {
        if (state.activeShopBill) {
          performBillUndoRedo(state.activeShopBill.id, "redo");
        }
      });

    const sdbRsInput = document.getElementById("sdb-f-rs");
    sdbRsInput.addEventListener("input", () => {
      sdbRsInput.dataset.manualEdit = "1";
    });
    document.querySelectorAll("#sdb-editor-grid input").forEach((inp) => {
      inp.addEventListener("input", () => {
        rememberTypedCharge(inp);
        updateShopDashboardEditorAndValidate(false);
      });
    });

    const billingModalEl = document.getElementById("shop-billing-modal");
    const fromDateInput = document.getElementById("sdb-from-date");
    const toDateInput = document.getElementById("sdb-to-date");
    const handlePeriodChange = () => {
      if (fromDateInput && toDateInput && fromDateInput.value && toDateInput.value) {
        if (toDateInput.value < fromDateInput.value) {
          toDateInput.value = fromDateInput.value;
        }
        toDateInput.min = fromDateInput.value;
      }
      const rsInput = document.getElementById("sdb-f-rs");
      if (rsInput) delete rsInput.dataset.manualEdit;
      if (state.activeShopBill) fillDaywiseCharges();
      updateShopDashboardEditorAndValidate(false);
    };
    if (billingModalEl) {
      billingModalEl.addEventListener("click", (e) => {
        const segBtn = e.target.closest(".sdb-mode-seg-btn[data-billing-mode]");
        if (!segBtn) return;
        e.stopPropagation();
        if (!state.activeShopBill || !canEditBills()) {
          return;
        }
        if (!state.billingModalEditMode) {
          setBillingModalEditMode(true);
        }
        const mode = segBtn.dataset.billingMode === "daywise" ? "daywise" : "full";
        if (mode === "daywise" && fromDateInput && toDateInput && (!fromDateInput.value || !toDateInput.value)) {
          const ym = (state.activeShopBill.billing_month || state.billingMonth || "").trim();
          const totalDays = Number(state.activeShopBill.total_days_in_month || getDaysInMonth(ym));
          const padDay = (d) => String(d).padStart(2, "0");
          if (/^\d{4}-\d{2}$/.test(ym)) {
            fromDateInput.value = `${ym}-01`;
            toDateInput.value = `${ym}-${padDay(totalDays)}`;
          }
        }
        setBillingPeriodModeUI(mode);
        handlePeriodChange();
      });
    }
    if (fromDateInput) fromDateInput.addEventListener("change", handlePeriodChange);
    if (toDateInput) toDateInput.addEventListener("change", handlePeriodChange);

    const billedDateInput = document.getElementById("sdb-billed-days-input");
    if (billedDateInput) {
      billedDateInput.addEventListener("change", async () => {
        const bill = state.activeShopBill;
        if (!bill) return;
        const totalDays = Number(
          bill.total_days_in_month || getDaysInMonth(bill.billing_month)
        );
        const billedDays = getBilledDaysFromDateInput(totalDays, totalDays);
        const rsInput = document.getElementById("sdb-f-rs");
        if (rsInput) delete rsInput.dataset.manualEdit;
        updateShopDashboardEditorAndValidate(false);
        if (!canEditBills()) return;

        const ok = await confirmAction(
          `Are you sure you want to save billed days (${billedDays}/${totalDays}) for "${bill.shop_name || "this shop"}"?`,
          "Confirm Save Billed Days",
          "Confirm"
        );
        if (!ok) {
          await openShopBillingDashboard(bill.shop_id);
          return;
        }

        const monthlySales = parseFloat(
          document.getElementById("sdb-f-sales")?.value || "0"
        );
        try {
          const updated = await apiRequest(
            `${API_BASE}/bills/${bill.id}/prorate`,
            {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                billed_days: billedDays,
                monthly_sales: monthlySales,
              }),
            }
          );
          await openShopBillingDashboard(updated.shop_id);
          await loadBills();
          renderOverview();
          showToast(
            `Updated to ${updated.billed_days}/${updated.total_days_in_month} billed days.`,
            "success"
          );
          loadAuditLogs("billing", 1);
        } catch (err) {
          showToast(err.message || "Failed to update billed days.", "error");
        }
      });
    }

    document
      .getElementById("btn-sdb-save-bill")
      .addEventListener("click", async () => {
        if (!state.billingModalEditMode) {
          setBillingModalEditMode(true);
          return;
        }
        if (!updateShopDashboardEditorAndValidate(true)) return;
        if (!hasBillingModalChanges()) {
          setBillingModalEditMode(false);
          showToast("No changes to save");
          return;
        }
        if (!state.activeShopBill) return;
        if (await askToSaveBill()) await saveActiveBillingModal(false);
      });

    document.getElementById("btn-bill-save-ok").addEventListener("click", () => {
      hideBillSavePopup();
      billSaveAnswer?.(true);
      billSaveAnswer = null;
    });
    document.getElementById("btn-bill-save-cancel").addEventListener("click", dismissBillSavePopup);
    document.getElementById("bill-save-backdrop").addEventListener("click", dismissBillSavePopup);

    const unsavedSaveCloseBtn = document.getElementById("btn-unsaved-save-close");
    const unsavedDiscardBtn = document.getElementById("btn-unsaved-discard");
    const unsavedKeepBtn = document.getElementById("btn-unsaved-keep");
    const unsavedBackdrop = document.getElementById("unsaved-changes-backdrop");
    if (unsavedSaveCloseBtn) {
      unsavedSaveCloseBtn.addEventListener("click", async (e) => {
        e.stopPropagation();
        const ctx = state.unsavedGuardContext || "billing";
        closeModal("unsaved-changes-modal");
        if (ctx === "shop") {
          await saveShopForm(true);
        } else if (ctx === "enquiry") {
          await saveEnquiry(false);
        } else if (ctx === "past-owner") {
          await savePastOwner();
        } else if (ctx === "eb-meter") {
          setTimeout(async () => {
            await saveModifiedEbMeters(true);
          }, 60);
        } else if (ctx === "eb-shop-switch") {
          const targetShopId = state.pendingEbShopSwitchId;
          state.pendingEbShopSwitchId = null;
          setTimeout(async () => {
            const saved = await saveModifiedEbMeters(false);
            if (saved && targetShopId) {
              state.selectedEbShopId = targetShopId;
              const selEl = document.getElementById("eb-shop-select");
              if (selEl) selEl.value = targetShopId;
              await loadEbReadings();
            }
          }, 60);
        } else if (ctx === "submeter") {
          setTimeout(() => {
            document.getElementById("submeter-form")?.requestSubmit();
          }, 60);
        } else if (ctx === "collection") {
          setTimeout(() => {
            document.getElementById("col-record-form")?.requestSubmit();
          }, 60);
        } else {
          await saveActiveBillingModal(true);
        }
      });
    }
    if (unsavedDiscardBtn) {
      unsavedDiscardBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const ctx = state.unsavedGuardContext || "billing";
        closeModal("unsaved-changes-modal");
        if (ctx === "shop") {
          closeModal("shop-modal");
        } else if (ctx === "enquiry") {
          closeModal("enquiry-modal");
        } else if (ctx === "past-owner") {
          closeModal("past-owner-modal");
        } else if (ctx === "eb-meter") {
          setEbModalEditMode(false);
          setTimeout(() => closeModal("eb-meter-editor-modal"), 60);
        } else if (ctx === "eb-shop-switch") {
          const targetShopId = state.pendingEbShopSwitchId;
          state.pendingEbShopSwitchId = null;
          setEbModalEditMode(false);
          if (targetShopId) {
            state.selectedEbShopId = targetShopId;
            const selEl = document.getElementById("eb-shop-select");
            if (selEl) selEl.value = targetShopId;
            loadEbReadings();
          }
        } else if (ctx === "submeter") {
          state.submeterInitialSnapshot = null;
          setTimeout(() => closeModal("submeter-modal"), 60);
        } else if (ctx === "collection") {
          state.isCollectionDirty = false;
          setTimeout(() => closeModal("collection-record-modal"), 60);
        } else {
          forceCloseBillingModal();
        }
      });
    }
    if (unsavedKeepBtn) {
      unsavedKeepBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        closeModal("unsaved-changes-modal");
      });
    }
    if (unsavedBackdrop) {
      unsavedBackdrop.addEventListener("click", (e) => {
        e.stopPropagation();
        closeModal("unsaved-changes-modal");
      });
    }

    // Single-shop Send Mail dock button & popup
    const sdbSendMailBtn = document.getElementById("btn-sdb-send-mail");
    const singleMailCancelBtn = document.getElementById("btn-single-mail-cancel");
    const singleMailBackdrop = document.getElementById("single-send-mail-backdrop");
    const singleMailSendBtn = document.getElementById("btn-single-mail-send");
    // Goes up when the window opens, so a mail from before does not change the window of another shop.
    let singleMailRun = 0;
    const singleMailOptionBtns = document.querySelectorAll(".apple-mail-option[data-mail-type]");

    const setSingleMailType = (type) => {
      state.singleMailTemplate = type === "gst" ? "gst" : "invoice";
      singleMailOptionBtns.forEach((btn) => {
        const isActive = btn.dataset.mailType === state.singleMailTemplate;
        btn.classList.toggle("active", isActive);
        btn.setAttribute("aria-checked", isActive ? "true" : "false");
      });
    };

    singleMailOptionBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        setSingleMailType(btn.dataset.mailType || "invoice");
      });
    });

    if (sdbSendMailBtn) {
      sdbSendMailBtn.addEventListener("click", () => {
        const bill = state.activeShopBill;
        if (!bill) return;
        const shop = state.shops.find((s) => s.id === bill.shop_id);
        if (shop && !(shop.email_id || "").trim()) {
          showToast(`${bill.shop_name || "This shop"} has no email address saved. Add it on the Shops page.`, "error");
          return;
        }
        const subEl = document.getElementById("single-send-mail-sub");
        if (subEl) {
          subEl.textContent = `${bill.shop_name || "Shop"} · ${formatMonthPillShort(bill.billing_month || state.billingMonth)}`;
        }
        setSingleMailType("invoice");
        singleMailRun += 1;
        setMailButton(singleMailSendBtn, "", "Send");
        openModal("single-send-mail-modal");
      });
    }

    if (singleMailCancelBtn) {
      singleMailCancelBtn.addEventListener("click", () => closeModal("single-send-mail-modal"));
    }
    if (singleMailBackdrop) {
      singleMailBackdrop.addEventListener("click", () => closeModal("single-send-mail-modal"));
    }
    if (singleMailSendBtn) {
      singleMailSendBtn.addEventListener("click", async () => {
        const bill = state.activeShopBill;
        if (!bill || singleMailSendBtn.dataset.mailStatus) return;
        const template = state.singleMailTemplate === "gst" ? "gst" : "invoice";
        const run = singleMailRun;
        setMailButton(singleMailSendBtn, "sending", "Sending");
        try {
          await sendBillMails(bill.billing_month || state.billingMonth, [bill.shop_id], template);
          setTimeout(() => loadAuditLogs("billing", 1), 1500);
          if (run !== singleMailRun) return;
          setMailButton(singleMailSendBtn, "sent", "Mail sent");
          await new Promise((resolve) => setTimeout(resolve, MAIL_SENT_MS));
          if (run !== singleMailRun) return;
          setMailButton(singleMailSendBtn, "", "Send");
          await new Promise((resolve) => setTimeout(resolve, MAIL_OPEN_MS));
          const isOpen = !document.getElementById("single-send-mail-modal").classList.contains("hidden");
          if (run === singleMailRun && isOpen) closeModal("single-send-mail-modal");
        } catch (err) {
          if (run === singleMailRun) setMailButton(singleMailSendBtn, "", "Send");
          showToast(err.message || `Failed to send the mail to ${bill.shop_name || "this shop"}.`, "error");
        }
      });
    }
  }

  // --- Shops graph and revenue pie (dashboard) ---
  const SHOP_GRAPH_MODES = { monthly: 1, quarterly: 3, yearly: 12 };
  const shopGraph = { mode: "monthly", start: "", month: "", upTo: "", pickedDay: "", loadId: 0, columns: [], error: "", page: 1, perPage: 0 };

  function shiftMonth(ym, delta) {
    const [y, m] = ym.split("-").map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }

  function graphPeriodStart(ym, mode) {
    const size = SHOP_GRAPH_MODES[mode];
    return shiftMonth(ym, -((Number(ym.slice(5)) - 1) % size));
  }

  function graphMonthName(ym, options) {
    const [y, m] = ym.split("-").map(Number);
    return new Date(y, m - 1, 1).toLocaleString("en-IN", options);
  }

  function graphDateLabel(iso) {
    return `${Number(iso.slice(8))} ${graphMonthName(iso.slice(0, 7), { month: "short" }).slice(0, 3)} ${iso.slice(0, 4)}`;
  }

  function graphPeriodEnd() {
    return shiftMonth(shopGraph.start, SHOP_GRAPH_MODES[shopGraph.mode] - 1);
  }

  // Newest month that can be opened: this month, or a later one already open on the dashboard.
  function graphNewestMonth() {
    return [getTodayLocalDateStr().slice(0, 7), state.billingMonth || ""].sort()[1];
  }

  function graphPeriodLabel(start = shopGraph.start) {
    const { mode } = shopGraph;
    if (mode === "yearly") return start.slice(0, 4);
    if (mode === "monthly") return graphMonthName(start, { month: "long", year: "numeric" });
    const short = (ym) => graphMonthName(ym, { month: "short" }).slice(0, 3);
    return `${short(start)} to ${short(shiftMonth(start, 2))} ${start.slice(0, 4)}`;
  }

  // Day the money was received, in local time when the record carries a time zone.
  function paymentDay(p) {
    const raw = String(p.received_at || p.datetime || p.created_at || "");
    if (/T.*(Z|[+-]\d{2}:?\d{2})$/.test(raw)) {
      const d = new Date(raw);
      if (!Number.isNaN(d.getTime())) return d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    }
    return raw ? normalizeIsoDate(raw) : "";
  }

  function graphShopNumber(row) {
    const shop = (state.shops || []).find((s) => s.id === row.shop_id);
    const nums = row.shop_numbers?.length ? row.shop_numbers : shop?.shop_numbers || [];
    return nums.map((n) => String(n).replace(/^shop\s*/i, "").trim()).filter(Boolean).join(", ");
  }

  // One entry per shop. A later bill repeats the dues still open on the bills before it, so only dues
  // that those bills do not explain are added again.
  function buildGraphColumns(rows, payments, upTo) {
    const shops = new Map();
    [...rows]
      .sort((a, b) => a.billing_month.localeCompare(b.billing_month))
      .forEach((row) => {
        const paid = getBillPaidAmount(row);
        const billed = Number(row.monthly_total || 0);
        // Taken from the balance so a single month matches the shop cards exactly.
        const carried = getBillPendingBalance(row) + paid - billed;
        let col = shops.get(row.shop_id);
        if (!col) {
          col = { id: row.shop_id, name: row.shop_name, number: graphShopNumber(row), branch: row.branch, billed: 0, earlier: carried, collected: 0, open: carried };
          shops.set(row.shop_id, col);
        } else if (carried > col.open) {
          col.earlier += carried - Math.max(0, col.open);
          col.open = carried;
        }
        col.billed += billed;
        col.open += billed - paid;
        let received = paid;
        if (payments) {
          const own = payments.filter((p) => p.shop_id === row.shop_id && p.billing_month === row.billing_month);
          const later = own.filter((p) => paymentDay(p) > upTo).reduce((acc, p) => acc + Number(p.total || 0), 0);
          const dated = own.reduce((acc, p) => acc + Number(p.total || 0), 0);
          received = Math.max(0, paid - later);
          col.undated = (col.undated || 0) + Math.max(0, paid - dated);
        }
        col.collected += received;
      });
    return [...shops.values()]
      .map((c) => {
        const billed = round2(c.billed);
        const earlier = round2(c.earlier);
        const collected = round2(c.collected);
        return { ...c, billed, earlier, collected, pending: round2(billed + earlier - collected) };
      })
      .sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }) || branchOrder(a) - branchOrder(b) || a.name.localeCompare(b.name));
  }

  async function renderShopGraph() {
    const card = document.getElementById("shop-graph-card");
    if (!card || getEffectivePermissions().overview === "none" || !state.billingMonth) return;
    // The graph follows the month chosen at the top of the dashboard.
    if (shopGraph.month !== state.billingMonth) {
      shopGraph.month = state.billingMonth;
      shopGraph.start = graphPeriodStart(state.billingMonth, shopGraph.mode);
      shopGraph.upTo = "";
    }
    // Without a chosen date the whole period counts, from its first day to its last.
    const { mode, start, upTo } = shopGraph;
    const end = graphPeriodEnd();

    const kind = upTo ? "day" : mode;
    card.querySelectorAll("[data-graph-report]").forEach((btn) => {
      btn.setAttribute("aria-checked", String(btn.dataset.graphReport === kind));
      const months = SHOP_GRAPH_MODES[btn.dataset.graphReport];
      if (months) btn.querySelector("small").textContent = graphPeriodText(graphPeriodStart(state.billingMonth, btn.dataset.graphReport), months);
    });
    document.getElementById("shop-graph-report").textContent = {
      monthly: "Monthly report",
      quarterly: "Quarterly report",
      yearly: "Yearly report",
      day: "Up to a day",
    }[kind];
    document.getElementById("shop-graph-period").textContent = upTo ? graphDayText(upTo) : graphPeriodText(start, SHOP_GRAPH_MODES[mode]);

    const loadId = (shopGraph.loadId += 1);
    let rows = [];
    let payments = null;
    let error = "";
    try {
      if (mode === "monthly" && start === state.billingMonth) {
        rows = state.bills || [];
      } else {
        const params = new URLSearchParams({ mode: "range", start_month: start, end_month: end });
        const reports = await requestEachBranch(`${API_BASE}/bills/report?${params.toString()}`);
        const current = state.bills || [];
        rows = reports.flatMap((report) => report?.rows || []).filter((r) => current.length === 0 || r.billing_month !== state.billingMonth);
        if (state.billingMonth >= start && state.billingMonth <= end) rows = rows.concat(current);
      }
      if (upTo) {
        rows = rows.filter((r) => r.billing_month <= upTo.slice(0, 7));
        const query = mode === "monthly" ? `?billing_month=${encodeURIComponent(start)}` : "";
        const answers = await requestEachBranch(`${API_BASE}/payments${query}`);
        payments = answers.flatMap((res) => res?.items || []).filter((p) => p.status !== "void");
      }
    } catch (err) {
      error = err.message || "The graph could not be loaded.";
      rows = [];
    }
    if (loadId !== shopGraph.loadId) return;

    shopGraph.columns = buildGraphColumns(rows, payments, upTo);
    shopGraph.error = error;
    shopGraph.page = 1;
    drawShopGraph();
  }

  // Round numbers for the lines of a graph, up to the first one above the tallest bar.
  function graphScale(tallest, count) {
    const rough = tallest / count;
    const unit = 10 ** Math.floor(Math.log10(rough));
    const step = [1, 2, 2.5, 5, 10].map((n) => n * unit).find((n) => n >= rough);
    const top = Math.ceil(tallest / step) * step;
    return { top, lines: Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step) };
  }

  // As many shops as fit beside each other. More than that go on further pages of the same size.
  function graphShopsPerPage() {
    const width = document.getElementById("shop-graph-bars").clientWidth;
    const count = shopGraph.columns.length;
    if (!width || !count) return Math.max(1, count);
    const fits = Math.max(1, Math.floor(width / (showsAllBranches() ? 30 : 24)));
    return Math.ceil(count / Math.ceil(count / fits));
  }

  function graphNumberHtml(col, index) {
    const numbers = (col.number || String(index + 1)).split(", ");
    const text = branchLetter(col) + (numbers.length > 2 ? `${numbers[0]}+${numbers.length - 1}` : numbers.join("/"));
    return `<span class="shop-graph-no${text.length > 3 ? " is-long" : ""}">${escapeHtml(text)}</span>`;
  }

  function graphTipHtml(col) {
    const title = `${escapeHtml(col.name)}${col.number ? `, Shop ${escapeHtml(col.number)}` : ""}${col.branch ? `, ${escapeHtml(col.branch.name)}` : ""}`;
    return tipHtml(title, [
      ["Billed", formatCurrency(col.billed)],
      Math.abs(col.earlier) >= 0.01 && ["From earlier months", formatCurrency(col.earlier)],
      ["Collected", formatCurrency(col.collected)],
      [col.pending < -0.01 ? "Credit" : "Pending", formatCurrency(Math.abs(col.pending))],
    ]);
  }

  function drawShopGraph() {
    const cols = shopGraph.columns;
    const sum = (key) => round2(cols.reduce((acc, c) => acc + Number(c[key] || 0), 0));
    // The boxes on top of the page show the amounts of the open month; here they are for any other choice.
    const isPageMonth = shopGraph.mode === "monthly" && shopGraph.start === state.billingMonth && !shopGraph.upTo;
    const key = (name, look) =>
      `<span><i class="shop-graph-dot is-${look}"></i>${name}${isPageMonth || !cols.length ? "" : ` <b data-count="graph-${look}">${plainMoney(sum(look))}</b>`}</span>`;
    const keyBox = document.getElementById("shop-graph-key");
    keyBox.innerHTML = key("Collected", "collected") + key("Pending", "pending");
    window.cftMotion.countUp(keyBox);

    const plot = document.getElementById("shop-graph-plot");
    const empty = document.getElementById("shop-graph-empty");
    const note = document.getElementById("shop-graph-note");
    if (dashTipPart?.closest("#shop-graph-bars")) hideDashTip();
    const undated = sum("undated");
    note.textContent = [
      showsAllBranches() ? `${getBranches().map(({ name }) => `${name.charAt(0)} is ${name}`).join(", ")}.` : "",
      undated >= 1 ? `${formatCurrency(undated)} came as already paid without a payment date, so it is counted here.` : "",
    ]
      .filter(Boolean)
      .join(" ");
    plot.classList.toggle("hidden", cols.length === 0);
    empty.classList.toggle("hidden", cols.length > 0);
    empty.textContent = shopGraph.error || `No bills for ${graphPeriodLabel()}.`;
    const perPage = graphShopsPerPage();
    shopGraph.perPage = perPage;
    shopGraph.page = Math.min(shopGraph.page, Math.max(1, Math.ceil(cols.length / perPage)));
    renderShopPager("shop-graph-pager", shopGraph.page, cols.length, [], { perPage });
    if (cols.length === 0) return;

    // One scale for all pages, so the shops can be compared.
    const tallest = Math.max(...cols.map((c) => c.collected + Math.max(0, c.pending)), 1);
    const top = tallest * 1.04;
    const lines = graphScale(tallest, 3).lines.filter((n) => n <= top);
    const pct = (n, of) => `${((n / of) * 100).toFixed(3)}%`;

    document.getElementById("shop-graph-axis").innerHTML = lines
      .map((n) => `<span style="bottom:${pct(n, top)}">${formatCompactInr(n)}</span>`)
      .join("");
    const bars = document.getElementById("shop-graph-bars");
    bars.style.setProperty("--graph-count", perPage);
    bars.setAttribute(
      "aria-label",
      `Collected and pending for ${cols.length} shops, ${graphPeriodLabel()}. Use the left and right arrow keys to read each shop.`
    );
    const first = (shopGraph.page - 1) * perPage;
    const html =
      lines.map((n) => `<i class="shop-graph-line" style="bottom:calc(var(--graph-height) * ${(n / top).toFixed(5)})"></i>`).join("") +
      cols
        .slice(first, first + perPage)
        .map((c, i) => {
          const all = c.collected + Math.max(0, c.pending);
          return `
        <div class="shop-graph-col" ${tipAttr(`graph-${i}`, graphTipHtml(c))}>
          <div class="shop-graph-stack">${
            all > 0.01
              ? `<span class="shop-graph-bar" data-bar="${escapeHtml(c.id)}" style="height:${pct(all, top)}">${c.collected > 0.01 ? `<i data-bar="${escapeHtml(c.id)}-paid" style="height:${pct(c.collected, all)}"></i>` : ""}</span>`
              : ""
          }</div>
          ${graphNumberHtml(c, first + i)}
        </div>`;
        })
        .join("");
    window.cftMotion.growBars(bars, () => (bars.innerHTML = html));
  }

  // The period in plain words: "December 2026", "October to December 2026", "2026".
  function graphPeriodText(start, months) {
    if (months === 12) return start.slice(0, 4);
    const last = graphMonthName(shiftMonth(start, months - 1), { month: "long", year: "numeric" });
    return months === 1 ? last : `${graphMonthName(start, { month: "long" })} to ${last}`;
  }

  function graphDayText(iso) {
    const day = Number(iso.slice(8));
    return `${day > 1 ? "1 to " : ""}${day} ${graphMonthName(iso.slice(0, 7), { month: "long", year: "numeric" })}`;
  }

  // Newest day that can be chosen in a month: today, or its last day.
  function graphLastDay(ym) {
    const today = getTodayLocalDateStr();
    if (today.slice(0, 7) === ym) return today;
    const [y, m] = ym.split("-").map(Number);
    return `${ym}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;
  }

  function renderGraphCalendar() {
    const picked = shopGraph.pickedDay;
    const ym = picked.slice(0, 7);
    const [y, m] = ym.split("-").map(Number);
    const newest = graphLastDay(ym);
    document.getElementById("graph-day-month").textContent = graphMonthName(ym, { month: "long", year: "numeric" });
    document.getElementById("btn-graph-day-next").disabled = ym >= graphNewestMonth();
    document.getElementById("graph-day-period").textContent = graphDayText(picked);
    document.getElementById("graph-day-list").innerHTML =
      ["M", "T", "W", "T", "F", "S", "S"].map((d) => `<span aria-hidden="true">${d}</span>`).join("") +
      "<span></span>".repeat((new Date(y, m - 1, 1).getDay() + 6) % 7) +
      Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => {
        const iso = `${ym}-${String(i + 1).padStart(2, "0")}`;
        return `<button type="button" data-graph-day="${iso}" aria-label="${graphDateLabel(iso)}" aria-pressed="${iso === picked}"${iso < picked ? ' class="is-in"' : ""}${iso > newest ? " disabled" : ""}>${i + 1}</button>`;
      }).join("");
  }

  function initShopGraph() {
    const card = document.getElementById("shop-graph-card");
    if (!card) return;
    const btn = document.getElementById("btn-shop-graph-report");
    const menu = document.getElementById("shop-graph-menu");
    const choices = [...menu.querySelectorAll("[data-graph-report]")];
    const setOpen = (open) => {
      menu.classList.toggle("hidden", !open);
      btn.setAttribute("aria-expanded", String(open));
    };
    btn.addEventListener("click", () => {
      const open = menu.classList.contains("hidden");
      setOpen(open);
      if (open) menu.querySelector('[aria-checked="true"]')?.focus();
    });
    document.addEventListener("click", (e) => {
      if (!e.composedPath().includes(btn.parentElement)) setOpen(false);
    });
    menu.parentElement.addEventListener("keydown", (e) => {
      if (menu.classList.contains("hidden")) return;
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (step) {
        e.preventDefault();
        choices[(choices.indexOf(document.activeElement) + step + choices.length) % choices.length].focus();
      } else if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
        btn.focus();
      }
    });
    // Month, quarter and year are always those of the month on top of the page.
    choices.forEach((choice) =>
      choice.addEventListener("click", () => {
        setOpen(false);
        btn.focus();
        const kind = choice.dataset.graphReport;
        if (kind === "day") {
          shopGraph.pickedDay = shopGraph.upTo || graphLastDay(state.billingMonth);
          renderGraphCalendar();
          openModal("graph-day-modal");
          document.querySelector('#graph-day-list [aria-pressed="true"]').focus();
          return;
        }
        shopGraph.mode = kind;
        shopGraph.start = graphPeriodStart(state.billingMonth, kind);
        shopGraph.upTo = "";
        renderShopGraph();
      })
    );

    const turn = (delta) => {
      shopGraph.pickedDay = graphLastDay(shiftMonth(shopGraph.pickedDay.slice(0, 7), delta));
      renderGraphCalendar();
    };
    document.getElementById("btn-graph-day-prev").addEventListener("click", () => turn(-1));
    document.getElementById("btn-graph-day-next").addEventListener("click", () => turn(1));
    document.getElementById("graph-day-list").addEventListener("click", (e) => {
      const day = e.target.closest("[data-graph-day]");
      if (!day || day.disabled) return;
      shopGraph.pickedDay = day.dataset.graphDay;
      renderGraphCalendar();
      document.querySelector('#graph-day-list [aria-pressed="true"]').focus();
    });
    document.getElementById("graph-day-modal").addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeModal("graph-day-modal");
    });
    document.getElementById("btn-graph-day-show").addEventListener("click", () => {
      shopGraph.mode = "monthly";
      shopGraph.start = shopGraph.pickedDay.slice(0, 7);
      shopGraph.upTo = shopGraph.pickedDay;
      closeModal("graph-day-modal");
      renderShopGraph();
    });

    document.getElementById("shop-graph-pager-nav").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-shop-page]");
      if (!btn || btn.disabled) return;
      shopGraph.page = Number(btn.dataset.shopPage);
      drawShopGraph();
    });
    // Another width of the window can hold more or fewer shops.
    new ResizeObserver(() => {
      if (shopGraph.columns.length && graphShopsPerPage() !== shopGraph.perPage) drawShopGraph();
    }).observe(document.getElementById("shop-graph-bars"));
  }

  function initReportControls() {
    const prevBtn = document.getElementById("btn-report-prev-month");
    const nextBtn = document.getElementById("btn-report-next-month");
    const labelBtn = document.getElementById("btn-report-month-label");
    const popover = document.getElementById("report-month-popover");
    const yearLabel = document.getElementById("popover-year-label");
    const prevYearBtn = document.getElementById("btn-popover-prev-year");
    const nextYearBtn = document.getElementById("btn-popover-next-year");
    const monthGrid = document.getElementById("popover-month-grid");
    const currentMonthBtn = document.getElementById("btn-popover-current-month");

    let popoverYear = parseInt((state.billingMonth || "2026-01").slice(0, 4), 10);
    const shortMonths = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

    function closeReportPopover() {
      if (popover) popover.classList.add("hidden");
      if (labelBtn) labelBtn.setAttribute("aria-expanded", "false");
    }

    function renderPopoverMonths() {
      if (!monthGrid || !yearLabel) return;
      yearLabel.textContent = String(popoverYear);
      const activeYm = state.billingMonth || "";
      const currentYm = getCurrentYearMonth();
      monthGrid.innerHTML = shortMonths
        .map((name, idx) => {
          const mm = String(idx + 1).padStart(2, "0");
          const ym = `${popoverYear}-${mm}`;
          const cls = [
            "popover-month-btn",
            ym === activeYm ? "active" : "",
            ym === currentYm ? "is-current" : "",
          ]
            .filter(Boolean)
            .join(" ");
          return `<button type="button" class="${cls}" data-pick-ym="${ym}">${name}</button>`;
        })
        .join("");
      monthGrid.querySelectorAll("[data-pick-ym]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const ym = btn.dataset.pickYm;
          closeReportPopover();
          if (ym && ym !== state.billingMonth) {
            setBillingMonth(ym);
          }
        });
      });
      if (currentMonthBtn) {
        const curLabel = formatMonthPillShort(currentYm);
        const isAlreadyCurrent = activeYm === currentYm;
        currentMonthBtn.textContent = isAlreadyCurrent
          ? `Current Month (${curLabel}) \u2713`
          : `Jump to Current Month (${curLabel})`;
        currentMonthBtn.disabled = isAlreadyCurrent;
      }
    }

    if (currentMonthBtn) {
      currentMonthBtn.addEventListener("click", () => {
        const currentYm = getCurrentYearMonth();
        closeReportPopover();
        if (currentYm && currentYm !== state.billingMonth) {
          setBillingMonth(currentYm);
        }
      });
    }

    if (prevBtn) {
      prevBtn.addEventListener("click", () => {
        setBillingMonth(shiftYearMonth(state.billingMonth, -1));
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener("click", () => {
        setBillingMonth(shiftYearMonth(state.billingMonth, 1));
      });
    }
    if (labelBtn && popover) {
      labelBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const isHidden = popover.classList.contains("hidden");
        if (isHidden) {
          popoverYear = parseInt((state.billingMonth || "2026-01").slice(0, 4), 10);
          renderPopoverMonths();
          popover.classList.remove("hidden");
          labelBtn.setAttribute("aria-expanded", "true");
        } else {
          closeReportPopover();
        }
      });
      popover.addEventListener("click", (e) => e.stopPropagation());
    }
    if (prevYearBtn) {
      prevYearBtn.addEventListener("click", () => {
        popoverYear -= 1;
        renderPopoverMonths();
      });
    }
    if (nextYearBtn) {
      nextYearBtn.addEventListener("click", () => {
        popoverYear += 1;
        renderPopoverMonths();
      });
    }
    document.addEventListener("click", () => closeReportPopover());
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeReportPopover();
    });
  }

  // --- Global Init ---
  function initModals() {
    document.querySelectorAll("[data-close-modal]").forEach((el) => {
      el.addEventListener("click", () => {
        if (el.dataset.closeModal === "shop-billing-modal") {
          attemptCloseBillingModal();
          return;
        }
        if (el.dataset.closeModal === "shop-modal") {
          attemptCloseShopModal();
          return;
        }
        if (el.dataset.closeModal === "enquiry-modal") {
          attemptCloseEnquiryModal();
          return;
        }
        if (el.dataset.closeModal === "past-owner-modal") {
          attemptClosePastOwnerModal();
          return;
        }
        if (el.dataset.closeModal === "submeter-modal") {
          attemptCloseSubmeterModal();
          return;
        }
        if (el.dataset.closeModal === "eb-meter-editor-modal") {
          attemptCloseEbMeterModal();
          return;
        }
        if (el.dataset.closeModal === "collection-record-modal") {
          attemptCloseCollectionRecordModal();
          return;
        }
        closeModal(el.dataset.closeModal);
      });
    });

    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      if (window.cftSaving.dismiss() || dismissBillSavePopup()) return;
      if (!document.getElementById("bill-delete-modal").classList.contains("hidden")) {
        closeModal("bill-delete-modal");
        return;
      }
      const sicEl = document.getElementById("shop-import-conflict-modal");
      if (sicEl && !sicEl.classList.contains("hidden")) {
        closeModal("shop-import-conflict-modal");
        return;
      }
      const exitWebEl = document.getElementById("exit-website-modal");
      if (exitWebEl && !exitWebEl.classList.contains("hidden")) {
        closeModal("exit-website-modal", true);
        return;
      }
      const singleMailEl = document.getElementById("single-send-mail-modal");
      if (singleMailEl && !singleMailEl.classList.contains("hidden")) {
        closeModal("single-send-mail-modal");
        return;
      }
      const unsavedEl = document.getElementById("unsaved-changes-modal");
      if (unsavedEl && !unsavedEl.classList.contains("hidden")) {
        closeModal("unsaved-changes-modal");
        return;
      }
      const submeterEl = document.getElementById("submeter-modal");
      if (submeterEl && !submeterEl.classList.contains("hidden")) {
        attemptCloseSubmeterModal();
        return;
      }
      const ebEditorEl = document.getElementById("eb-meter-editor-modal");
      if (ebEditorEl && !ebEditorEl.classList.contains("hidden")) {
        attemptCloseEbMeterModal();
        return;
      }
      const colDetailEl = document.getElementById("collection-detail-modal");
      if (colDetailEl && !colDetailEl.classList.contains("hidden")) {
        closeModal("collection-detail-modal");
        return;
      }
      const colRecordEl = document.getElementById("collection-record-modal");
      if (colRecordEl && !colRecordEl.classList.contains("hidden")) {
        attemptCloseCollectionRecordModal();
        return;
      }
      const billingEl = document.getElementById("shop-billing-modal");
      if (billingEl && !billingEl.classList.contains("hidden")) {
        attemptCloseBillingModal();
        return;
      }
      const mailExitEl = document.getElementById("bulk-mail-exit-modal");
      if (mailExitEl && !mailExitEl.classList.contains("hidden")) {
        closeModal("bulk-mail-exit-modal");
        return;
      }
      if (state.mailMode) {
        exitBulkMailMode();
        return;
      }
      if (state.isShopSelectionMode && typeof state._exitShopsSelectMode === "function") {
        state._exitShopsSelectMode();
        return;
      }
      const shopModalEl = document.getElementById("shop-modal");
      if (shopModalEl && !shopModalEl.classList.contains("hidden")) {
        attemptCloseShopModal();
        return;
      }
      if (!document.getElementById("enquiry-modal").classList.contains("hidden")) {
        attemptCloseEnquiryModal();
        return;
      }
      if (!document.getElementById("settlement-modal").classList.contains("hidden")) {
        closeModal("settlement-modal");
        return;
      }
      if (!document.getElementById("photo-modal").classList.contains("hidden")) {
        closeModal("photo-modal");
        return;
      }
      if (!document.getElementById("link-modal").classList.contains("hidden")) {
        closeModal("link-modal");
        return;
      }
      if (!document.getElementById("agreement-modal").classList.contains("hidden")) {
        closeModal("agreement-modal");
        return;
      }
      if (!document.getElementById("reject-modal").classList.contains("hidden")) {
        closeModal("reject-modal");
        return;
      }
      if (!document.getElementById("terms-modal").classList.contains("hidden")) {
        closeModal("terms-modal");
        return;
      }
      if (!document.getElementById("person-modal").classList.contains("hidden")) {
        closeModal("person-modal");
        return;
      }
      if (!document.getElementById("coming-modal").classList.contains("hidden")) {
        closeModal("coming-modal");
        return;
      }
      if (!document.getElementById("past-owner-modal").classList.contains("hidden")) {
        attemptClosePastOwnerModal();
        return;
      }
      if (!document.getElementById("user-modal").classList.contains("hidden")) {
        closeModal("user-modal");
        return;
      }
      if (isHistoryWindowOpen()) {
        if (isHistoryListOpen()) {
          toggleHistoryShops(false);
          document.getElementById("btn-history-shops").focus({ preventScroll: true });
        } else {
          closeModal("history-modal");
        }
        return;
      }
      if (isBillViewOpen()) {
        closeModal("bill-view-modal");
        return;
      }
      const finEl = document.getElementById("shop-financial-modal");
      if (finEl && !finEl.classList.contains("hidden")) {
        closeModal("shop-financial-modal");
      }
    });
    document
      .getElementById("btn-open-maintenance-modal")
      .addEventListener("click", () => maybeOpenMaintenanceModal());
    const openImportBtn = document.getElementById("btn-open-import-modal");
    if (openImportBtn) {
      openImportBtn.addEventListener("click", () => openModal("import-data-modal"));
    }
    const appShellEl = document.getElementById("app-main-shell");
    const mobileSidebarBtn = document.getElementById("btn-mobile-sidebar");
    const sidebarToggleBtn = document.getElementById("btn-sidebar-toggle");
    const sidebarOpenLogoBtn = document.getElementById("btn-sidebar-open-logo");
    const sidebarEl = document.getElementById("app-sidebar");
    const sidebarBackdrop = document.getElementById("sidebar-backdrop");
    const SIDEBAR_STORAGE_KEY = "cft_sidebar_collapsed";

    if (appShellEl && localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1") {
      appShellEl.classList.add("sidebar-collapsed");
    }

    const isSidebarOpen = () =>
      window.innerWidth <= 768
        ? sidebarEl.classList.contains("sidebar-open")
        : !appShellEl.classList.contains("sidebar-collapsed");

    // The arrow button opens and closes the menu, so its name says what the next click does.
    const syncSidebarToggle = () => {
      const isOpen = isSidebarOpen();
      const label = isOpen ? "Close menu" : "Open menu";
      sidebarToggleBtn.setAttribute("aria-expanded", String(isOpen));
      sidebarToggleBtn.setAttribute("aria-label", label);
      sidebarToggleBtn.title = label;
    };

    // The page moves to its new place in one step and then slides over, which stays
    // smooth on slow computers because the layout is worked out only once.
    const setSidebarCollapsed = (collapsed) => {
      if (!appShellEl) return;
      const page = appShellEl.querySelector(".tab-panel.active");
      const before = page?.getBoundingClientRect().left;
      appShellEl.classList.toggle("sidebar-collapsed", collapsed);
      localStorage.setItem(SIDEBAR_STORAGE_KEY, collapsed ? "1" : "0");
      const moved = page ? before - page.getBoundingClientRect().left : 0;
      if (moved) {
        appShellEl.querySelector(".exec-main").animate(
          [{ transform: `translateX(${moved}px)` }, { transform: "none" }],
          { duration: 620, delay: collapsed ? 120 : 0, fill: "backwards", easing: "cubic-bezier(0.3, 0, 0.2, 1)" }
        );
      }
      sidebarToggleBtn.focus({ preventScroll: true });
    };

    const openSidebar = () => {
      if (window.innerWidth <= 768) {
        if (sidebarEl) sidebarEl.classList.add("sidebar-open");
        if (appShellEl) appShellEl.classList.add("sidebar-mobile-open");
        if (sidebarBackdrop) sidebarBackdrop.classList.remove("hidden");
      } else {
        setSidebarCollapsed(false);
      }
      syncSidebarToggle();
    };

    const closeSidebar = () => {
      if (window.innerWidth <= 768) {
        if (sidebarEl) sidebarEl.classList.remove("sidebar-open");
        if (appShellEl) appShellEl.classList.remove("sidebar-mobile-open");
        if (sidebarBackdrop) sidebarBackdrop.classList.add("hidden");
      } else {
        setSidebarCollapsed(true);
      }
      syncSidebarToggle();
    };

    if (mobileSidebarBtn) {
      mobileSidebarBtn.addEventListener("click", openSidebar);
    }
    if (sidebarOpenLogoBtn) {
      sidebarOpenLogoBtn.addEventListener("click", openSidebar);
    }
    // While the menu is closed the button rests at the bottom of the screen.
    // A click first slides it up, and then the menu opens beside it.
    const slideUpAndOpenSidebar = async () => {
      if (sidebarToggleBtn.classList.contains("is-rising")) return;
      sidebarToggleBtn.classList.add("is-rising");
      await Promise.allSettled(sidebarToggleBtn.getAnimations().map((animation) => animation.finished));
      sidebarToggleBtn.classList.remove("is-rising");
      openSidebar();
    };
    sidebarToggleBtn.addEventListener("click", () => (isSidebarOpen() ? closeSidebar() : slideUpAndOpenSidebar()));
    // On a phone, choosing a page closes the menu.
    sidebarEl.addEventListener("click", syncSidebarToggle);
    window.addEventListener("resize", syncSidebarToggle);
    syncSidebarToggle();
    if (sidebarBackdrop) {
      sidebarBackdrop.addEventListener("click", closeSidebar);
    }

    // Global Priority Popstate Guard (Priority 1: Modals/Modes, Priority 2: Exit Website?)
    if (!window.history.state || !window.history.state.appRoot) {
      window.history.replaceState({ appRoot: true }, "");
      window.history.pushState({ appRoot: true, guard: true }, "");
    }

    const exitWebStayBtn = document.getElementById("btn-exit-website-stay");
    const exitWebConfirmBtn = document.getElementById("btn-exit-website-confirm");
    const exitWebBackdrop = document.getElementById("exit-website-backdrop");
    if (exitWebStayBtn) {
      exitWebStayBtn.addEventListener("click", () => closeModal("exit-website-modal", true));
    }
    if (exitWebBackdrop) {
      exitWebBackdrop.addEventListener("click", () => closeModal("exit-website-modal", true));
    }
    if (exitWebConfirmBtn) {
      exitWebConfirmBtn.addEventListener("click", () => {
        _allowWebsiteExit = true;
        closeModal("exit-website-modal", true);
        window.history.go(-2);
        setTimeout(() => {
          try { window.close(); } catch (_e) { /* noop */ }
        }, 120);
      });
    }

    window.addEventListener("popstate", () => {
      if (_allowWebsiteExit) return;
      if (_ignoringGlobalPopstate) {
        _ignoringGlobalPopstate = false;
        return;
      }
      if (_ignoringMailPopstate) {
        _ignoringMailPopstate = false;
        return;
      }
      if (dismissBillSavePopup()) {
        if (!document.getElementById("shop-billing-modal").classList.contains("hidden")) {
          window.history.pushState({ modalOpen: true, modalId: "shop-billing-modal" }, "");
        }
        return;
      }
      if (_ignoringShopsPopstate) {
        _ignoringShopsPopstate = false;
        return;
      }
      // The back button must not close the window behind the saving pop-up.
      const behindSaving = document.querySelector(".modal:not(.hidden, .saving-modal)");
      if (window.cftSaving.dismiss() && behindSaving) {
        window.history.pushState({ modalOpen: true, modalId: behindSaving.id }, "");
        return;
      }

      // Priority 1: Close topmost modal / selection mode first
      const topModalOrder = [
        "unsaved-changes-modal",
        "bulk-mail-exit-modal",
        "bill-delete-modal",
        "single-send-mail-modal",
        "exit-website-modal",
      ];
      for (const mid of topModalOrder) {
        const el = document.getElementById(mid);
        if (el && !el.classList.contains("hidden")) {
          closeModal(mid, true);
          return;
        }
      }
      const globalConfirmEl = document.getElementById("global-confirm-modal");
      if (globalConfirmEl && !globalConfirmEl.classList.contains("hidden")) {
        document.getElementById("btn-global-confirm-cancel")?.click();
        return;
      }
      const submeterModalEl = document.getElementById("submeter-modal");
      if (submeterModalEl && !submeterModalEl.classList.contains("hidden")) {
        attemptCloseSubmeterModal(true);
        return;
      }
      const ebMeterModalEl = document.getElementById("eb-meter-editor-modal");
      if (ebMeterModalEl && !ebMeterModalEl.classList.contains("hidden")) {
        attemptCloseEbMeterModal(true);
        return;
      }
      const colRecordModalEl = document.getElementById("collection-record-modal");
      if (colRecordModalEl && !colRecordModalEl.classList.contains("hidden")) {
        attemptCloseCollectionRecordModal(true);
        return;
      }
      const billingModalEl = document.getElementById("shop-billing-modal");
      if (billingModalEl && !billingModalEl.classList.contains("hidden")) {
        if (state.billingModalEditMode && hasBillingModalChanges()) {
          window.history.pushState({ modalOpen: true, modalId: "shop-billing-modal" }, "");
          state.unsavedGuardContext = "billing";
          openModal("unsaved-changes-modal");
        } else {
          setBillingModalEditMode(false);
          closeModal("shop-billing-modal", true);
        }
        return;
      }
      const shopModalEl = document.getElementById("shop-modal");
      if (shopModalEl && !shopModalEl.classList.contains("hidden")) {
        if (isShopWindowEditing() && hasShopFormChanges()) {
          window.history.pushState({ modalOpen: true, modalId: "shop-modal" }, "");
          state.unsavedGuardContext = "shop";
          openModal("unsaved-changes-modal");
        } else {
          closeModal("shop-modal", true);
        }
        return;
      }
      const anyOpenModal = Array.from(document.querySelectorAll(".modal:not(.hidden)")).pop();
      if (anyOpenModal && anyOpenModal.id) {
        closeModal(anyOpenModal.id, true);
        return;
      }
      if (state.mailMode) {
        exitBulkMailMode(true);
        return;
      }
      if (state.isShopSelectionMode && typeof state._exitShopsSelectMode === "function") {
        state._exitShopsSelectMode(true);
        return;
      }

      // Priority 2: On normal page with no modals open -> show Exit Website? guard
      window.history.pushState({ appRoot: true, guard: true }, "");
      openModal("exit-website-modal");
    });
    const billSearchInp = document.getElementById("bill-search-input");
    if (billSearchInp) {
      billSearchInp.addEventListener("input", () => {
        state.billSearchQuery = billSearchInp.value;
        renderBillingCardsGrid();
      });
    }
  }

  function initMonthControls() {
    const monthInput = document.getElementById("global-billing-month");
    monthInput.value = state.billingMonth;
    syncMonthBadges();
    monthInput.addEventListener("change", () => {
      setBillingMonth(monthInput.value || getCurrentYearMonth());
    });
    const prevBtn = document.getElementById("btn-prev-month");
    if (prevBtn) {
      prevBtn.addEventListener("click", () => {
        setBillingMonth(shiftYearMonth(state.billingMonth, -1));
      });
    }
    const nextBtn = document.getElementById("btn-next-month");
    if (nextBtn) {
      nextBtn.addEventListener("click", () => {
        setBillingMonth(shiftYearMonth(state.billingMonth, 1));
      });
    }
  }

  // --- Auth, Session Strip & RBAC ---
  // The lines of Manage roles. ROLE_SWITCHES are the lines below them.
  const RBAC_MODULES = [
    ["overview", "Dashboard", '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>'],
    ["billing", "Monthly Bills and Collections", '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8"/>'],
    ["eb", "EB & Meters", '<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>'],
    ["shops", "Shops and Shop History", '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>'],
    ["enquiries", "Enquiries", '<path d="M21 11.5a8.5 8.5 0 0 1-12.3 7.6L3 21l1.9-5.7A8.5 8.5 0 1 1 21 11.5z"/><path d="M9.8 9.5a2.3 2.3 0 0 1 4.4.8c0 1.5-2.2 1.9-2.2 3.2M12 16h.01"/>'],
    ["upload", "Import Data", '<path d="M12 16V4M7 9l5-5 5 5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>'],
    ["access_control", "Access", '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>'],
  ];
  const RBAC_ROLES = [
    "Owner",
    "Manager",
    "Finance Team",
    "Store Manager",
    "Store Incharge",
  ];

  function getEffectivePermissions() {
    return state.permissions || {};
  }

  function showLoginView(errorMsg = "") {
    document.getElementById("app-main-shell").classList.add("hidden");
    document.getElementById("login-view").classList.remove("hidden");
    const emailEl = document.getElementById("login-email");
    const pwEl = document.getElementById("login-password");
    if (emailEl) emailEl.value = "";
    if (pwEl) pwEl.value = "";
    setTimeout(() => {
      if (emailEl) emailEl.value = "";
      if (pwEl) pwEl.value = "";
    }, 60);

    setLoginState("", errorMsg);
  }

  // mode: "wrong" shakes the password box, "right" turns the boxes green, "" is the normal page.
  function setLoginState(mode, message = "") {
    const view = document.getElementById("login-view");
    view.classList.remove("is-wrong", "is-right");
    if (mode) {
      void view.offsetWidth; // So that the box shakes again on the next wrong password.
      view.classList.add(`is-${mode}`);
    }
    document.getElementById("login-message").textContent = message;
  }

  function formatRoleLabel(role) {
    return role === "Owner" ? "MD" : (role || "-");
  }

  function formatActorDisplayName(name, role) {
    if (role === "Owner" && (!name || name === "MD / Owner" || name === "Owner")) {
      return "MD";
    }
    return name || "-";
  }

  function logoutUser(msg = "") {
    pendingDelete?.bar.close();
    pendingDelete = null;
    state.authToken = "";
    state.currentUser = null;
    state.permissions = {};
    state.allRolesPermissions = {};
    state.auditPages = {};
    state.usersList = [];
    newEnquiries.counts.clear();
    newEnquiries.known.clear();
    newEnquiries.opened.clear();
    renderNewEnquiries();
    document.querySelectorAll(".modal:not(.hidden)").forEach(({ id }) => closeModal(id, true));
    clearBranchData();
    apiCache.clear();
    localStorage.removeItem("pms_auth_token");
    showLoginView(msg);
    updateLiveEnquiries();
  }

  // The plus button is only on Collections, Shops and Enquiries, and offers only what belongs to that page.
  function syncPlusMenu() {
    const openTab = document.querySelector(".nav-tab.active")?.dataset.tab;
    const canAdd = {
      collections: canCollectMoney(),
      shops: getEffectivePermissions().shops === "write",
      enquiries: canWriteEnquiries(),
    };
    document.querySelectorAll("#plus-menu [data-plus-tab]").forEach((action) => {
      action.classList.toggle("hidden", action.dataset.plusTab !== openTab);
    });
    document.getElementById("plus-menu").classList.toggle("hidden", !canAdd[openTab]);
  }

  function applyRolePermissionsToUI() {
    const user = state.currentUser;
    if (!user) return;

    const displayActor = formatActorDisplayName(user.name, user.role);
    const displayRole = formatRoleLabel(user.role);
    const avatarEl = document.getElementById("session-user-avatar");
    if (avatarEl) {
      avatarEl.textContent = (displayActor || "M").charAt(0).toUpperCase();
    }
    document.getElementById("session-user-name").textContent = displayActor;
    const roleBadgeEl = document.getElementById("session-role-badge");
    if (displayActor === displayRole) {
      roleBadgeEl.classList.add("hidden");
      roleBadgeEl.textContent = "";
    } else {
      roleBadgeEl.classList.remove("hidden");
      roleBadgeEl.textContent = displayRole;
    }

    const importBtn = document.getElementById("btn-open-import-modal");
    if (importBtn) {
      importBtn.classList.toggle("hidden", getEffectivePermissions().upload !== "write");
    }

    renderVacateNotices();

    const perms = getEffectivePermissions();
    const tabMap = {
      overview: perms.overview !== "none" || perms.upload !== "none",
      shops: perms.shops !== "none",
      enquiries: perms.enquiries !== "none",
      settlement: canOpenSettlements(),
      "shop-history": perms.shops !== "none",
      eb: perms.eb !== "none",
      collections: perms.billing !== "none",
      billing: perms.billing !== "none",
      access: perms.access_control !== "none",
    };

    document.querySelectorAll(".nav-tab").forEach((btn) => {
      const allowed = Boolean(tabMap[btn.dataset.tab]);
      btn.classList.toggle("hidden", !allowed);
    });

    // If active tab is now hidden, switch to first visible tab
    const activeTab = document.querySelector(".nav-tab.active");
    if (activeTab && activeTab.classList.contains("hidden")) {
      const firstVisible = document.querySelector(".nav-tab:not(.hidden)");
      if (firstVisible) firstVisible.click();
    }

    // Write-control gating
    const hasUploadWriteAccess = (perms.upload || "").toLowerCase() === "write";
    const uploadSection = document.getElementById("excel-upload-section");
    if (uploadSection) {
      uploadSection.classList.toggle("hidden", !hasUploadWriteAccess);
      uploadSection.style.display = hasUploadWriteAccess ? "" : "none";
    }
    const kpiUploadedFiles = document.getElementById("kpi-uploaded-files");
    if (kpiUploadedFiles) {
      kpiUploadedFiles.classList.toggle("hidden", !hasUploadWriteAccess);
      kpiUploadedFiles.style.display = hasUploadWriteAccess ? "" : "none";
    }
    const uploadHistoryCard = document.getElementById("uploaded-files-history-card");
    if (uploadHistoryCard) {
      uploadHistoryCard.classList.toggle("hidden", !hasUploadWriteAccess);
      uploadHistoryCard.style.display = hasUploadWriteAccess ? "" : "none";
    }
    ["btn-upload-excel", "btn-upload-extra-excel"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.classList.toggle("hidden", !hasUploadWriteAccess);
    });

    const canWriteShops = perms.shops === "write";
    [
      "btn-delete-selected-shops",
      "btn-modal-edit-shop",
      "btn-modal-delete-shop",
    ].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.classList.toggle("hidden", !canWriteShops);
    });
    syncShopSelectionUI();
    syncPlusMenu();

    const canWriteBilling = perms.billing === "write";
    [
      "btn-generate-bills",
      "btn-toggle-send-mail",
    ].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.classList.toggle("hidden", !canWriteBilling);
    });
    // A missing maintenance amount is written into the bill, so that needs the same permission.
    ["btn-sdb-save", "btn-sdb-undo", "btn-sdb-redo", "btn-open-maintenance-modal", "btn-delete-bills"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.classList.toggle("hidden", !canEditBills());
    });

    renderAccessPage();
    renderShopsCards();
    renderBillingCardsGrid();
    syncAuditLogVisibility();
  }

  const AUDIT_MODULES = ["overview", "shops", "eb", "billing", "access"];
  const AUDIT_PAGE_SIZE = 5;

  function formatAuditDateTimeIST(isoStr) {
    if (!isoStr) return "-";
    try {
      const dt = new Date(isoStr);
      if (Number.isNaN(dt.getTime())) return String(isoStr);
      return dt.toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      });
    } catch (_err) {
      return String(isoStr);
    }
  }

  function syncAuditLogVisibility() {
  }

  async function loadAuditLogs(_mod, _page = 1) {
    return;
  }

  function renderAuditLogTable(mod, res) {
    const tbody = document.getElementById(`audit-tbody-${mod}`);
    const pagEl = document.getElementById(`audit-pagination-${mod}`);
    const infoEl = document.getElementById(`audit-page-info-${mod}`);
    const btnsEl = document.getElementById(`audit-page-btns-${mod}`);
    if (!tbody) return;

    const items = res?.items || [];
    const total = Number(res?.total || 0);
    const currentPage = Number(res?.page || 1);
    const totalPages = Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE));

    if (items.length === 0) {
      tbody.innerHTML = `<tr><td colspan="4" class="empty-cell">No audit logs recorded yet.</td></tr>`;
      if (pagEl) pagEl.classList.add("hidden");
      return;
    }

    tbody.innerHTML = items
      .map(
        (item) => {
          const actorName = formatActorDisplayName(item.actor_name, item.actor_role);
          const roleLabel = formatRoleLabel(item.actor_role);
          const performedByHtml =
            actorName === roleLabel
              ? `${escapeHtml(actorName)}`
              : `${escapeHtml(actorName)} <span class="muted">(${escapeHtml(roleLabel)})</span>`;
          return `
      <tr>
        <td>${escapeHtml(formatAuditDateTimeIST(item.created_at))}</td>
        <td><span class="audit-action-badge">${escapeHtml(item.action || "-")}</span></td>
        <td>${escapeHtml(item.description || "-")}</td>
        <td>${performedByHtml}</td>
      </tr>`;
        }
      )
      .join("");

    if (!pagEl || !infoEl || !btnsEl) return;
    pagEl.classList.remove("hidden");
    const startIdx = (currentPage - 1) * AUDIT_PAGE_SIZE + 1;
    const endIdx = Math.min(startIdx + items.length - 1, total);
    infoEl.textContent = `Showing ${startIdx}–${endIdx} of ${total} ${total === 1 ? "entry" : "entries"}`;

    btnsEl.innerHTML = `
      <button type="button" class="btn btn-secondary btn-sm" data-audit-nav="prev" ${currentPage <= 1 ? "disabled" : ""}>Previous</button>
      <span class="muted" style="font-weight: 600; padding: 0 4px;">Page ${currentPage} of ${totalPages}</span>
      <button type="button" class="btn btn-secondary btn-sm" data-audit-nav="next" ${currentPage >= totalPages ? "disabled" : ""}>Next</button>
    `;

    btnsEl.querySelectorAll("[data-audit-nav]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const dir = btn.dataset.auditNav;
        const targetPage = dir === "prev" ? currentPage - 1 : currentPage + 1;
        if (targetPage >= 1 && targetPage <= totalPages) {
          loadAuditLogs(mod, targetPage);
        }
      });
    });
  }

  async function loadAccessControlData(isShown = true) {
    const perms = getEffectivePermissions();
    if (perms.access_control === "none") return;
    try {
      const [matrixRes, usersRes] = await Promise.all([
        apiRequest("/api/roles/permissions"),
        apiRequest("/api/users"),
      ]);
      state.allRolesPermissions = matrixRes.all_roles_permissions || {};
      state.usersList = withoutDeleted("usersList", usersRes || []);
      if (isShown) renderAccessPage();
    } catch (err) {
      // Ignore if the role has no access
    }
  }

  // --- Access page: the people who sign in (Manage users) and what each role can do (Manage roles) ---
  // The styles are in access.css.
  const accessIcon = (path) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
  const LOCK_ICON = accessIcon('<rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>');
  const ROLE_LEVELS = [
    ["none", "No access"],
    ["view", "See only"],
    ["write", "Can change"],
  ];
  const USERS_PER_PAGE = 8;
  // `draft` holds the changes that are not saved yet: { role: { module: level } }
  const accessPage = { tab: "users", role: "", draft: {}, isSaving: false, userPage: 1 };

  const getAccessRole = () => state.currentUser?.role || "";

  function canManageAccess() {
    return getEffectivePermissions().access_control === "write";
  }

  // Nobody but the MD touches the MD or another role that also manages the access. The server checks the same.
  function canManageRole(role) {
    if (getAccessRole() === "Owner") return true;
    return role !== "Owner" && (role === getAccessRole() || getSavedLevel(role, "access_control") !== "write");
  }

  // The MD always has everything, and nobody changes their own role.
  function canEditRole(role) {
    return canManageAccess() && role !== "Owner" && role !== getAccessRole() && canManageRole(role);
  }

  const getSavedLevel = (role, moduleKey) => state.allRolesPermissions?.[role]?.[moduleKey] || "none";
  const getRoleLevel = (role, moduleKey) => accessPage.draft[role]?.[moduleKey] ?? getSavedLevel(role, moduleKey);
  const levelLabel = (level) => ROLE_LEVELS.find(([key]) => key === level)[1];

  function renderAccessPage() {
    if (!state.currentUser) return;
    const isUsers = accessPage.tab === "users";
    const unsaved = Object.keys(accessPage.draft);
    document.querySelectorAll("#access-tabs button").forEach((btn) => {
      const isOpen = btn.dataset.accessTab === accessPage.tab;
      btn.setAttribute("aria-selected", String(isOpen));
      btn.tabIndex = isOpen ? 0 : -1;
      btn.classList.toggle("is-unsaved", btn.dataset.accessTab === "roles" && unsaved.length > 0);
    });
    document.getElementById("access-users").classList.toggle("hidden", !isUsers);
    document.getElementById("access-roles").classList.toggle("hidden", isUsers);
    document.getElementById("btn-add-user").classList.toggle("hidden", !canManageAccess());

    const changes = countRoleChanges();
    document.getElementById("role-unsaved").classList.toggle("hidden", !changes);
    document.getElementById("role-unsaved-text").textContent = changes
      ? `Not saved yet. Press Save to apply the ${changes === 1 ? "change" : "changes"}.`
      : "";
    const saveBtn = document.getElementById("btn-save-roles");
    saveBtn.disabled = accessPage.isSaving;
    saveBtn.textContent = accessPage.isSaving ? "Saving" : "Save";
    document.getElementById("btn-undo-roles").disabled = accessPage.isSaving;
    renderUsersList();
    renderRolePermissions();
  }

  const countRoleChanges = () => Object.values(accessPage.draft).reduce((sum, changes) => sum + Object.keys(changes).length, 0);

  // --- Manage users: every person is a small card (Card view) or a line (List view) ---
  // Only the MD sees staff of more than one branch.
  function getUserBranchName(user) {
    if (!canChangeBranch()) return "";
    if (user.role === "Owner") return "Both branches";
    return getBranches().find((branch) => branch.id === user.branch)?.name || "No branch";
  }

  const getUserName = (user) => formatActorDisplayName(user.name, user.role);

  function getFoundUsers() {
    const words = document.getElementById("user-search-input").value.toLowerCase().split(/\s+/).filter(Boolean);
    return state.usersList.filter((user) => {
      const text = [getUserName(user), user.email, formatRoleLabel(user.role), getUserBranchName(user)].join(" ").toLowerCase();
      return words.every((word) => text.includes(word));
    });
  }

  const userInitialHtml = (name, role) => `<b class="ac-initial${role === "Owner" ? " is-md" : ""}" aria-hidden="true">${name ? enquiryInitial(name) : "?"}</b>`;
  // What this user may do with that person: the role, the switch and the two buttons.
  function getUserParts(user) {
    const isOwner = user.role === "Owner";
    const isMe = user.id === state.currentUser.id;
    const isFree = canManageAccess() && canManageRole(user.role);
    const safeName = escapeHtml(getUserName(user));
    const role =
      isOwner || isMe || !isFree
        ? `<span class="ac-role">${escapeHtml(formatRoleLabel(user.role))}</span>`
        : `<select class="ac-role" data-user-role aria-label="Role of ${safeName}">${RBAC_ROLES.filter((r) => r !== "Owner" && canManageRole(r))
            .map((r) => `<option${r === user.role ? " selected" : ""}>${escapeHtml(r)}</option>`)
            .join("")}</select>`;
    const signIn = isOwner
      ? ""
      : `<button type="button" class="ac-switch" role="switch" data-user-switch aria-checked="${Boolean(user.is_active)}"
           aria-label="${safeName} can sign in"${isFree && !isMe ? "" : " disabled"}><i></i></button>`;
    const edit = `<button type="button" data-user-edit aria-label="Edit ${safeName}" title="Edit">${accessIcon('<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z"/>')}</button>`;
    const remove = `<button type="button" data-user-remove aria-label="Remove ${safeName}" title="Remove">${accessIcon('<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5M14 11v5"/>')}</button>`;
    const buttons = `<span class="ac-buttons">${isFree ? edit : ""}${isFree && !isOwner && !isMe ? remove : ""}</span>`;
    return { role, signIn, buttons };
  }

  function userCardHtml(user) {
    const { role, signIn, buttons } = getUserParts(user);
    const name = getUserName(user);
    const signInText = user.role === "Owner" ? "Can always sign in" : user.is_active ? "Can sign in" : "Cannot sign in";
    return `
      <li class="ac-card${user.is_active ? "" : " is-off"}" data-user-id="${escapeHtml(user.id)}">
        ${userInitialHtml(name, user.role)}
        <span class="ac-person"><strong title="${escapeHtml(name)}">${escapeHtml(name)}</strong><small title="${escapeHtml(user.email)}">${escapeHtml(user.email)}</small></span>
        <div class="ac-card-role">${role}${canChangeBranch() ? `<small>${escapeHtml(getUserBranchName(user))}</small>` : ""}</div>
        <footer>${signIn}<span>${signInText}</span>${buttons}</footer>
      </li>`;
  }

  function userLineHtml(user) {
    const { role, signIn, buttons } = getUserParts(user);
    const name = getUserName(user);
    return `
      <li class="ac-line${user.is_active ? "" : " is-off"}" data-user-id="${escapeHtml(user.id)}">
        ${userInitialHtml(name, user.role)}
        <span class="ac-person"><strong>${escapeHtml(name)}</strong><small>${escapeHtml(user.email)}</small></span>
        ${role}
        ${canChangeBranch() ? `<span class="ac-line-branch">${escapeHtml(getUserBranchName(user))}</span>` : ""}
        <span class="ac-line-signin">${signIn}${user.role === "Owner" ? "Always" : user.is_active ? "Yes" : "No"}</span>
        ${buttons}
      </li>`;
  }

  function renderUsersList() {
    const users = getFoundUsers();
    const pageCount = Math.max(1, Math.ceil(users.length / USERS_PER_PAGE));
    accessPage.userPage = Math.min(Math.max(1, accessPage.userPage), pageCount);
    const from = (accessPage.userPage - 1) * USERS_PER_PAGE;
    const shown = users.slice(from, from + USERS_PER_PAGE);
    const isLoaded = Object.keys(state.allRolesPermissions || {}).length > 0;
    document.getElementById("user-empty").textContent = users.length
      ? ""
      : !isLoaded
        ? "Loading the users."
        : state.usersList.length
          ? "No user with this name or role."
          : "No users yet.";
    const isList = getShopView("access") === "list";
    const head = `<li class="ac-line is-head" aria-hidden="true"><span></span><span>Name</span><span>Role</span>${canChangeBranch() ? "<span>Branch</span>" : ""}<span>Can sign in</span><span></span></li>`;
    const box = document.getElementById("access-user-list");
    box.classList.toggle("has-branch", canChangeBranch());
    showShops(box, "access", isList && shown.length ? head + shown.map(userLineHtml).join("") : shown.map(userCardHtml).join(""), shown.length > 0);

    document.getElementById("user-pager").classList.toggle("hidden", !users.length);
    const range = pageCount < 2 ? "" : `${shown.length === 1 ? from + 1 : `${from + 1} to ${from + shown.length}`} of `;
    document.getElementById("user-pager-text").textContent = `${range}${users.length} ${users.length === 1 ? "user" : "users"}`;
    renderPageNumbers("user-pager-nav", accessPage.userPage, pageCount);
  }

  const findUser = (el) => state.usersList.find((user) => user.id === el.closest("[data-user-id]")?.dataset.userId);

  const sendUserChange = (user, change) =>
    apiRequest(`/api/users/${encodeURIComponent(user.id)}`, { method: "PUT", body: JSON.stringify(change), showLoader: false });
  const reloadAccess = (isShown = true) => quietly(() => loadAccessControlData(isShown));

  function showUserSaving(kind, { name, role, branch, email }) {
    window.cftSaving.show(kind, {
      name,
      label: formatRoleLabel(role),
      value: branch || email || "",
      art: { name, role: formatRoleLabel(role) },
    });
  }

  async function changeUserRole(select) {
    const user = findUser(select);
    const role = select.value;
    if (!(await confirmAction(`Change the role of ${user.name} from ${user.role} to ${role}?`, "Change role", "Change"))) {
      renderUsersList();
      return;
    }
    showUserSaving("staffSaved", { name: user.name, role, branch: getUserBranchName(user), email: user.email });
    try {
      await sendUserChange(user, { role });
      window.cftSaving.done();
    } catch (err) {
      window.cftSaving.fail();
      showToast(err.message, "error");
    }
    await reloadAccess();
  }

  async function switchUserSignIn(user) {
    const isActive = !user.is_active;
    const question = `${user.name} is signed out and cannot sign in until you switch it on again.`;
    if (!isActive && !(await confirmAction(question, "Stop signing in?", "Stop"))) return;
    try {
      await sendUserChange(user, { is_active: isActive });
      showToast(`${user.name} ${isActive ? "can sign in again" : "cannot sign in any more"}.`);
    } catch (err) {
      showToast(err.message, "error");
    }
    await reloadAccess();
  }

  async function removeUser(user) {
    if (!(await confirmAction(`${user.name} is removed and cannot sign in any more. ${UNDO_HINT}`, "Remove user?", "Remove"))) return;
    const findRow = () => document.querySelector(`#access-user-list [data-user-id="${CSS.escape(user.id)}"]`);
    await deleteWithUndo({
      label: user.name,
      sources: [findRow()],
      hide: { usersList: (users) => users.filter((u) => u.id !== user.id) },
      render: renderAccessPage,
      reload: loadAccessControlData,
      findBack: findRow,
      request: () =>
        apiRequest(`/api/users/${encodeURIComponent(user.id)}`, { method: "DELETE", showLoader: false, isPendingDelete: true }),
      onDeleted: async () => {
        showToast(`${user.name} was removed.`);
        await reloadAccess();
      },
    });
  }

  // --- The window to add or edit a user: the card at the left fills while you type ---
  let editedUser = null;

  function renderUserPreview() {
    const { elements } = document.getElementById("user-form");
    const name = elements.name.value.trim();
    const role = editedUser?.role === "Owner" ? "Owner" : elements.role.value;
    const branch = canChangeBranch()
      ? role === "Owner"
        ? "Both branches"
        : getBranches().find((b) => b.id === elements.branch?.value)?.name || ""
      : "";
    document.getElementById("user-badge").innerHTML = `
      <div class="ac-preview">
        ${userInitialHtml(name, role)}
        <strong>${escapeHtml(name || "Name")}</strong><small>${escapeHtml(elements.email.value.trim() || "Email")}</small>
        <span class="ac-role">${escapeHtml(role ? formatRoleLabel(role) : "Role")}</span><small>${escapeHtml(branch)}</small>
      </div>`;
  }

  function setPasswordShown(isShown) {
    document.getElementById("user-form").elements.password.type = isShown ? "text" : "password";
    document.getElementById("btn-show-user-password").textContent = isShown ? "Hide" : "Show";
  }

  function openUserWindow(user = null) {
    editedUser = user;
    const form = document.getElementById("user-form");
    form.reset();
    form.querySelectorAll(".is-missing").forEach((field) => field.classList.remove("is-missing"));
    // Only the MD chooses the branch. A manager adds users to their own branch.
    document.getElementById("user-branch-field").classList.toggle("hidden", !canChangeBranch() || user?.role === "Owner");
    const chosenBranch = user?.branch || (canChangeBranch() ? "" : state.branch);
    document.getElementById("user-branch-options").innerHTML = getBranches()
      .map(
        ({ id, name: text }) =>
          `<label><input type="radio" name="branch" value="${escapeHtml(id)}"${id === chosenBranch ? " checked" : ""} /><span>${escapeHtml(text)}</span></label>`
      )
      .join("");
    const { name, email, password, role, shops } = form.elements;
    name.value = user ? getUserName(user) : "";
    email.value = user?.email || "";
    role.value = user?.role || "";
    shops.value = (user?.assigned_shops || []).join(", ");
    password.required = !user;
    password.placeholder = user ? "Leave empty to keep the password" : "At least 8 letters or numbers";
    setPasswordShown(false);
    document.getElementById("user-password-star").classList.toggle("hidden", Boolean(user));
    document.getElementById("user-role-field").classList.toggle("hidden", user?.role === "Owner");
    form.querySelectorAll('#user-role-field input').forEach((input) => {
      const isOwnAccount = user?.id === state.currentUser.id;
      input.closest("label").classList.toggle("hidden", isOwnAccount ? input.value !== user.role : !canManageRole(input.value));
    });
    document.getElementById("user-window-title").textContent = user ? "Edit user" : "Add user";
    document.getElementById("btn-save-user").textContent = user ? "Save" : "Add user";
    document.getElementById("user-message").textContent = "";
    renderUserPreview();
    openModal("user-modal");
    name.focus();
  }

  // The text that says what is wrong, or "" when everything is filled in.
  function checkUserForm(form) {
    const { name, email, password, role } = form.elements;
    const branch = form.querySelector('[name="branch"]:checked');
    const wrong = {
      name: !name.value.trim(),
      email: !email.value.trim() || !email.checkValidity(),
      password: password.value ? password.value.length < 8 : !editedUser,
      role: editedUser?.role !== "Owner" && !role.value,
      branch: editedUser?.role !== "Owner" && canChangeBranch() && !branch,
    };
    Object.entries(wrong).forEach(([field, isWrong]) => {
      form.querySelector(`[data-user-field="${field}"]`).classList.toggle("is-missing", isWrong);
    });
    const first = Object.keys(wrong).find((field) => wrong[field]);
    if (!first) return "";
    form.querySelector(`[name="${first}"]`).focus();
    return {
      name: "Please type the name.",
      email: "Please type a correct email.",
      password: "The password needs at least 8 letters or numbers.",
      role: "Please choose a role.",
      branch: "Please choose a branch.",
    }[first];
  }

  async function saveUser(form) {
    const message = document.getElementById("user-message");
    message.textContent = checkUserForm(form);
    if (message.textContent) return;
    const { name, email, password, role, shops } = form.elements;
    const user = {
      name: name.value.trim(),
      email: email.value.trim(),
      assigned_shops: shops.value.split(",").map((shop) => shop.trim()).filter(Boolean),
    };
    if (password.value) user.password = password.value;
    if (editedUser?.role !== "Owner") {
      user.role = role.value;
      if (canChangeBranch()) user.branch = form.querySelector('[name="branch"]:checked').value;
    }
    const isNew = !editedUser;
    const shownRole = user.role || "Owner";
    const branch = getUserBranchName({ role: shownRole, branch: user.branch });
    showUserSaving(isNew ? "staff" : "staffSaved", { name: user.name, role: shownRole, branch, email: user.email });
    const saveBtn = document.getElementById("btn-save-user");
    saveBtn.disabled = true;
    let saved;
    try {
      saved = await apiRequest(isNew ? "/api/users" : `/api/users/${encodeURIComponent(editedUser.id)}`, {
        method: isNew ? "POST" : "PUT",
        body: JSON.stringify(user),
        showLoader: false,
      });
    } catch (err) {
      window.cftSaving.fail();
      message.textContent = err.message;
      return;
    } finally {
      saveBtn.disabled = false;
    }
    if (saved.id === state.currentUser.id) {
      Object.assign(state.currentUser, { name: saved.name, email: saved.email });
      document.getElementById("session-user-name").textContent = getUserName(saved);
    }
    closeModal("user-modal");
    window.cftSaving.done();
    await reloadAccess(!isNew);
    if (!isNew) return;
    // Opens the page where the new user stands.
    document.getElementById("user-search-input").value = "";
    const place = state.usersList.findIndex((u) => u.id === saved.id);
    accessPage.userPage = Math.floor(Math.max(0, place) / USERS_PER_PAGE) + 1;
    renderAccessPage();
  }

  // --- Manage roles: the roles at the top, below them one list with all pages ---
  const BILL_PAYMENTS = [
    "payment_details",
    "Bill and how it was paid",
    '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9.5 8h5M9.5 12h5"/>',
    "\u201cCan change\u201d also edits bills",
  ];
  // The pages in their order. The line for the payments stands below Monthly Bills.
  const ROLE_PAGES = RBAC_MODULES.flatMap((item) => (item[0] === "billing" ? [item, BILL_PAYMENTS] : [item]));

  // Who sees how a bill was paid needs the Monthly Bills page for it.
  const isPageUsable = (role, moduleKey) => moduleKey !== "payment_details" || getRoleLevel(role, "billing") !== "none";
  const getPageLevel = (role, moduleKey) => (isPageUsable(role, moduleKey) ? getRoleLevel(role, moduleKey) : "none");

  // The MD gives these to any role. Other people who may edit a role see them, but cannot change them.
  const MD_LINES = [
    "access_control", "send_enquiry_link", "approve_enquiries", "settlement", "all_collections", "alerts", "payment_details",
  ];
  const canEditLine = (moduleKey) => getAccessRole() === "Owner" || !MD_LINES.includes(moduleKey);

  // What a role can do or not. `needs` is the page that the role must see for it.
  const ROLE_SWITCHES = [
    { key: "send_enquiry_link", label: "Generate enquiry link", icon: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/>', needs: "enquiries" },
    { key: "approve_enquiries", label: "Approve enquiries", icon: '<circle cx="12" cy="12" r="9"/><path d="M8.5 12.3l2.4 2.4 4.8-5"/>', needs: "enquiries" },
    { key: "settlement", label: "See and pay Settlement", icon: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.2V12l3.2 2"/>' },
    { key: "all_collections", label: "See the money log", hint: "Who collected each payment, and the month total of each person", icon: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.7"/>', needs: "billing" },
    { key: "alerts", label: "Alerts", hint: "The bell for shops that leave, and shops with a high pending amount", icon: '<path d="M18 8.5a6 6 0 0 0-12 0c0 6-2.5 7.5-2.5 7.5h17S18 14.5 18 8.5M10 20a2.2 2.2 0 0 0 4 0"/>' },
  ];
  const NEEDED_PAGES = { enquiries: "Enquiries", billing: "Monthly Bills" };

  // The small text beside a page or a switch: what was before, or why it cannot be changed.
  function accessNoteHtml(role, moduleKey, { canEdit, before, needs, hint = "" }) {
    if (accessPage.draft[role]?.[moduleKey] !== undefined) return `<small>Before: ${before}</small>`;
    if (needs) return `<small>Needs access to ${needs}</small>`;
    if (canEdit && !canEditLine(moduleKey)) return `<small class="is-locked">${LOCK_ICON}The MD decides this</small>`;
    return hint ? `<small>${hint}</small>` : "";
  }

  function renderRolePermissions() {
    if (!RBAC_ROLES.includes(accessPage.role)) accessPage.role = RBAC_ROLES.find(canEditRole) || RBAC_ROLES[0];
    const role = accessPage.role;
    const isOwner = role === "Owner";
    const canEdit = canEditRole(role) && !accessPage.isSaving;
    renderKeyCards(role);
    document.getElementById("access-role-title").textContent = isOwner
      ? "The MD can always do everything"
      : `What can the ${formatRoleLabel(role)} do${canChangeBranch() ? ` in ${getBranches().find((b) => b.id === state.branch)?.name}` : ""}?`;
    document.getElementById("access-role-note").textContent =
      !isOwner && canManageAccess() && !canEditRole(role) ? "The MD changes this role." : "";

    document.getElementById("access-pages").innerHTML = ROLE_PAGES.map(([key, label, icon, hint]) => {
      const level = getPageLevel(role, key);
      const isUsable = isPageUsable(role, key);
      const isFree = canEdit && isUsable && canEditLine(key);
      const levels = ROLE_LEVELS.map(
        ([name, text]) =>
          `<button type="button" role="radio" data-module="${key}" data-level="${name}" aria-checked="${name === level}" tabindex="${name === level ? 0 : -1}" title="${text}"${isFree ? "" : " disabled"}><span>${text}</span></button>`
      ).join("");
      const note = accessNoteHtml(role, key, {
        canEdit,
        before: levelLabel(getSavedLevel(role, key)),
        needs: isUsable ? "" : NEEDED_PAGES.billing,
        hint,
      });
      return `
        <div class="ac-row${accessPage.draft[role]?.[key] !== undefined ? " is-changed" : ""}" data-page="${key}">
          ${accessIcon(icon)}<span>${escapeHtml(label)}${note}</span>
          <div class="ac-levels" role="radiogroup" aria-label="${escapeHtml(label)}">${levels}</div>
        </div>`;
    }).join("");

    document.getElementById("access-switches").innerHTML = ROLE_SWITCHES.map((item) => roleSwitchHtml(role, canEdit, item)).join("");
  }

  function renderKeyCards(role) {
    const box = document.getElementById("access-role-tabs");
    const wasAt = box.scrollLeft;
    box.innerHTML = RBAC_ROLES.map((name) => {
      const people = state.usersList.filter((user) => user.role === name).length;
      // A manager does not get the MD in the list of users.
      const count = name === "Owner" && !people ? "" : `${people} ${people === 1 ? "person" : "people"}`;
      const isChosen = name === role;
      const unsaved = accessPage.draft[name] ? '<i title="Not saved yet"><span class="sr-only">, not saved yet</span></i>' : "";
      return `
        <button type="button" role="tab" class="ac-key" data-role="${escapeHtml(name)}" aria-selected="${isChosen}" tabindex="${isChosen ? 0 : -1}">
          <strong>${escapeHtml(formatRoleLabel(name))}${unsaved}</strong>
          <small>${count}</small>
        </button>`;
    }).join("");
    // On a phone the cards move sideways. The chosen one stays on the screen.
    const card = box.querySelector('[aria-selected="true"]');
    const room = 16;
    const least = card.offsetLeft + card.offsetWidth + room - box.clientWidth;
    box.scrollLeft = Math.min(card.offsetLeft - room, Math.max(least, wasAt));
  }

  function roleSwitchHtml(role, canEdit, { key, label, hint, icon, needs }) {
    const isChanged = accessPage.draft[role]?.[key] !== undefined;
    const canSee = !needs || getRoleLevel(role, needs) !== "none";
    const isOn = canSee && getRoleLevel(role, key) === "write";
    const isLocked = !canEdit || !canSee || !canEditLine(key);
    const note = accessNoteHtml(role, key, {
      canEdit,
      before: getSavedLevel(role, key) === "write" ? "Yes" : "No",
      needs: canSee ? "" : NEEDED_PAGES[needs],
    });
    const button =
      role === "Owner"
        ? `<span class="ac-always" role="img" aria-label="Always">${LOCK_ICON}</span>`
        : `<button type="button" class="ac-switch" role="switch" data-role-switch="${key}" aria-checked="${isOn}" aria-label="${label}"${isLocked ? " disabled" : ""}><i></i></button>`;
    return `
      <div class="ac-row ac-also${isChanged ? " is-changed" : ""}"${hint ? ` title="${hint}"` : ""}>
        ${accessIcon(icon)}<span>${label}${note}</span>${button}
      </div>`;
  }

  function changeRoleLevel(moduleKey, level) {
    const role = accessPage.role;
    if (!canEditRole(role) || accessPage.isSaving) return;
    if (!canEditLine(moduleKey)) return;
    const changes = { ...accessPage.draft[role], [moduleKey]: level };
    // Back to what is saved: nothing to save for this line.
    if (level === getSavedLevel(role, moduleKey)) delete changes[moduleKey];
    if (Object.keys(changes).length) accessPage.draft[role] = changes;
    else delete accessPage.draft[role];
    renderAccessPage();
  }

  async function saveRoles() {
    const changes = accessPage.draft;
    const roles = Object.keys(changes);
    if (!roles.length || accessPage.isSaving) return;
    const name = roles.length === 1 ? formatRoleLabel(roles[0]) : `${roles.length} roles`;
    const [firstKey] = Object.keys(changes[roles[0]]);
    const icon = ROLE_PAGES.find(([key]) => key === firstKey)?.[2] || ROLE_SWITCHES.find(({ key }) => key === firstKey)?.icon || "";
    window.cftSaving.show("roleSaved", { name, label: "Changes", value: String(countRoleChanges()), art: { role: name, icon } });
    accessPage.isSaving = true;
    renderAccessPage();
    try {
      const data = await apiRequest("/api/roles/permissions", {
        method: "PUT",
        body: JSON.stringify({ permissions_by_role: changes }),
        showLoader: false,
      });
      state.allRolesPermissions = data.all_roles_permissions || {};
      state.permissions = state.allRolesPermissions[state.currentUser?.role] || state.permissions;
      accessPage.draft = {};
      window.cftSaving.done();
    } catch (err) {
      window.cftSaving.fail();
      showToast(`The role is not saved. ${err.message}`, "error");
    } finally {
      accessPage.isSaving = false;
    }
    applyRolePermissionsToUI();
  }

  // Arrow keys move between the buttons of one group, as in every tab list and radio group.
  function moveWithArrows(e) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    const group = e.target.closest('[role="tablist"], [role="radiogroup"]');
    if (!step || !group) return;
    e.preventDefault();
    const buttons = [...group.querySelectorAll("button")];
    const next = buttons[(buttons.indexOf(e.target.closest("button")) + step + buttons.length) % buttons.length];
    next.click();
    refocusAccess(next);
  }

  // The page is drawn again after each click, so the focus goes to the new copy of the button.
  function refocusAccess(btn) {
    const key = ["module", "level", "role", "accessTab", "roleSwitch", "shopPage"]
      .filter((name) => btn.dataset[name] !== undefined)
      .map((name) => `[data-${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}="${btn.dataset[name]}"]`)
      .join("");
    if (key) document.querySelector(`:is(#tab-access, #access-tabs) button${key}`)?.focus({ preventScroll: true });
  }

  function initAccessPage() {
    const page = document.getElementById("tab-access");
    const onClick = (e) => {
      const btn = e.target.closest("button");
      if (!btn || btn.disabled) return;
      if (btn.dataset.accessTab) {
        accessPage.tab = btn.dataset.accessTab;
        renderAccessPage();
      } else if (btn.dataset.role) {
        accessPage.role = btn.dataset.role;
        renderAccessPage();
      } else if (btn.dataset.level) {
        changeRoleLevel(btn.dataset.module, btn.dataset.level);
      } else if (btn.dataset.roleSwitch) {
        changeRoleLevel(btn.dataset.roleSwitch, btn.getAttribute("aria-checked") === "true" ? "none" : "write");
      } else if (btn.dataset.userSwitch !== undefined) {
        switchUserSignIn(findUser(btn));
      } else if (btn.dataset.userEdit !== undefined) {
        openUserWindow(findUser(btn));
      } else if (btn.dataset.userRemove !== undefined) {
        removeUser(findUser(btn));
      } else if (btn.dataset.shopPage) {
        accessPage.userPage = Number(btn.dataset.shopPage);
        renderUsersList();
      }
      if (!btn.isConnected) refocusAccess(btn);
    };
    // The two tabs stand in the top bar.
    [page, document.getElementById("access-tabs")].forEach((el) => {
      el.addEventListener("click", onClick);
      el.addEventListener("keydown", moveWithArrows);
    });
    page.addEventListener("change", (e) => {
      if (e.target.matches("[data-user-role]")) changeUserRole(e.target);
    });
    document.getElementById("user-search-input").addEventListener("input", () => {
      accessPage.userPage = 1;
      renderUsersList();
    });
    document.getElementById("btn-add-user").addEventListener("click", () => openUserWindow());
    document.getElementById("btn-save-roles").addEventListener("click", saveRoles);
    document.getElementById("btn-undo-roles").addEventListener("click", () => {
      accessPage.draft = {};
      renderAccessPage();
    });

    const form = document.getElementById("user-form");
    form.addEventListener("input", (e) => {
      e.target.closest("[data-user-field]")?.classList.remove("is-missing");
      document.getElementById("user-message").textContent = "";
      renderUserPreview();
    });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      saveUser(form);
    });
    document.getElementById("btn-show-user-password").addEventListener("click", () => {
      setPasswordShown(form.elements.password.type === "password");
    });
  }

  // --- The saving pop-up, the same on every page (saving.js). Here: what it shows for each page. ---
  const PAY_MODE_LABELS = {
    Cash: "Collected in cash",
    "UPI / GPay": "Collected by UPI",
    Card: "Collected by card",
    Bank: "Collected by bank",
  };

  const nameAndMonth = (name, month) => `${name || "Shop"}, ${formatMonthFull(month || state.billingMonth)}`;

  function showMaintenanceSaving(bill, maintenance) {
    window.cftSaving.show("maintenance", {
      name: nameAndMonth(bill.shop_name, bill.billing_month),
      label: "Maintenance",
      value: wholeMoney(maintenance),
      art: { share: Math.min(0.4, Math.max(0.08, maintenance / (Number(bill.monthly_total || 0) + maintenance))) },
    });
  }

  function showBillSaving(bill) {
    const shown = (id) => document.getElementById(id).textContent.trim();
    const typed = (id) => Number(document.getElementById(id).value || 0);
    const cash = shown("sdb-f-cash").replace(/^\u20b9/, "");
    const rows = [
      ["Rent", formatEbNumber(typed("sdb-f-rs"))],
      ["GST", shown("sdb-f-gst18").replace(/^\u20b9/, "")],
      ["Maintenance", formatEbNumber(typed("sdb-f-maint"))],
      ["EB", formatEbNumber(typed("sdb-f-eb"))],
    ];
    // The paper has room for four lines, so the cash amount stands with the rent.
    if (parseFloat(cash.replace(/,/g, "")) > 0) {
      rows[0] = ["Rent and cash", formatEbNumber(typed("sdb-f-rs") + parseFloat(cash.replace(/,/g, "")))];
    }
    window.cftSaving.show("bill", {
      name: nameAndMonth(bill.shop_name, bill.billing_month),
      label: shown("sdb-balance-label"),
      value: shown("sdb-f-balance"),
      art: { rows, total: shown("sdb-f-monthly-total") },
    });
  }

  // meters: [{ previous_reading, current_reading, unit_rate }]. The digits show the first one.
  function showReadingSaving(meters) {
    const shop = state.shops.find((s) => s.id === state.selectedEbShopId);
    const unitsOf = (m) => Math.max(0, Number(m.current_reading || 0) - Number(m.previous_reading || 0));
    const units = meters.reduce((sum, m) => sum + unitsOf(m), 0);
    const mostUnits = Math.max(1, units, ...state.allEbRecords.map((record) => Number(record.total_units || 0)));
    const from = Number(meters[0].previous_reading || 0);
    window.cftSaving.show("reading", {
      name: nameAndMonth(shop?.shop_name),
      label: meters.some((m) => Number(m.current_reading) > 0) ? `${formatEbNumber(units)} units` : "Not read yet",
      value: formatCurrency(meters.reduce((sum, m) => sum + unitsOf(m) * Number(m.unit_rate || 0), 0)),
      art: { from, to: Math.max(from, Number(meters[0].current_reading || 0)), fill: units / mostUnits },
    });
  }

  function refreshAfterReading() {
    renderEbTable();
    return quietly(async () => {
      await Promise.all([loadAllEbSummary(), loadBills({ showLoader: false })]);
      renderOverview();
      loadAuditLogs("eb", 1);
    });
  }

  function showCollectionSaving(shopId, month, amount, mode) {
    window.cftSaving.show("collection", {
      name: nameAndMonth(state.shops.find((s) => s.id === shopId)?.shop_name, month),
      label: PAY_MODE_LABELS[mode] || "Collected",
      value: wholeMoney(amount),
    });
  }

  function shopSavingRow(shop) {
    return { label: (shop.shop_numbers || []).join(", "), value: shop.agreement_status || "Active" };
  }

  function showShopSaving(shopId, payload) {
    const shop = state.shops.find((s) => s.id === shopId);
    const typed = payload.shop_numbers_raw || "";
    const row = shop ? shopSavingRow(shop) : { label: /^\d+$/.test(typed) ? `Shop ${typed}` : typed, value: "Active" };
    window.cftSaving.show("shop", {
      name: payload.shop_name,
      ...row,
      art: { sign: row.label, isVacated: row.value === "Vacated" },
    });
  }

  function showSettlementSaving(settlement, amount) {
    const [year, month, day] = settlement.leaving_date.split("-").map(Number);
    const leaving = new Date(year, month - 1, day);
    const label = amount < 0 ? "They pay you" : "You pay back";
    window.cftSaving.show("settlement", {
      name: `${settlement.shop_name}, ${leaving.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}`,
      label,
      value: wholeMoney(amount),
      art: {
        month: leaving.toLocaleDateString("en-IN", { month: "short" }),
        day,
        name: settlement.shop_name,
        number: (settlement.shop_numbers || []).join(", "),
        label,
        amount: wholeMoney(amount),
      },
    });
  }

  async function showAuthenticatedApp() {
    document.getElementById("login-view").classList.add("hidden");
    document.getElementById("app-main-shell").classList.remove("hidden");
    clearBranchData();
    initBranch();
    applyRolePermissionsToUI();
    renderOverview();
    try {
      await withGlobalLoader(async () => {
        await Promise.all([checkDbHealth(), loadAllData(false)]);
        await loadAccessControlData();
      });
    } catch (err) {
      showToast(`Could not load initial data: ${err.message}`, "error");
    }
    updateLiveEnquiries();
  }

  function initAuthAndAccessControls() {
    const emailInput = document.getElementById("login-email");
    const pwInput = document.getElementById("login-password");
    [emailInput, pwInput].forEach((inp) => {
      if (inp) {
        inp.addEventListener("focus", () => inp.removeAttribute("readonly"));
      }
    });
    const eyeButton = document.getElementById("btn-toggle-pw");
    eyeButton.addEventListener("click", () => {
      const show = pwInput.type === "password";
      pwInput.type = show ? "text" : "password";
      eyeButton.classList.toggle("is-on", show);
      eyeButton.title = show ? "Hide password" : "Show password";
      eyeButton.setAttribute("aria-label", eyeButton.title);
    });
    [emailInput, pwInput].forEach((inp) => inp.addEventListener("input", () => setLoginState("")));

    document.getElementById("login-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = document.getElementById("login-email").value.trim();
      const password = document.getElementById("login-password").value;
      setLoginState("");
      const btn = document.getElementById("btn-login-submit");
      btn.disabled = true;
      btn.innerHTML = '<span>Signing in</span><span class="login-dots-loader" aria-hidden="true"><span></span><span></span><span></span><span></span></span>';
      try {
        const res = await apiRequest("/api/auth/login", {
          method: "POST",
          showLoader: false, // The button shows it.
          body: JSON.stringify({ email, password }),
        });
        state.authToken = res.token;
        state.currentUser = res.user;
        state.permissions = res.permissions || {};
        state.allRolesPermissions = res.all_roles_permissions || {};
        state.auditPages = {};
        localStorage.setItem("pms_auth_token", res.token);
        setLoginState("right", "Correct. Opening your Dashboard.");
        btn.textContent = "Welcome";
        await new Promise((resolve) => setTimeout(resolve, 900));
        await showAuthenticatedApp();
      } catch (err) {
        if (err.message === "Invalid email or password.") {
          setLoginState("wrong", "Wrong email or password. Please try again.");
          pwInput.select();
        } else {
          const isOffline = err instanceof TypeError;
          setLoginState("", isOffline ? "No connection to the server. Please try again." : err.message);
        }
      } finally {
        btn.disabled = false;
        btn.textContent = "Sign in";
      }
    });

    initAccessPage();

    const prevHistBtn = document.getElementById("btn-history-prev");
    const nextHistBtn = document.getElementById("btn-history-next");
    if (prevHistBtn) {
      prevHistBtn.addEventListener("click", () => {
        if (state.uploadHistoryPage > 1) {
          state.uploadHistoryPage -= 1;
          renderUploadHistory();
        }
      });
    }
    if (nextHistBtn) {
      nextHistBtn.addEventListener("click", () => {
        state.uploadHistoryPage += 1;
        renderUploadHistory();
      });
    }

    const topbar = document.querySelector(".topbar");
    if (topbar) {
      let lastScrollY = window.scrollY || 0;
      window.addEventListener(
        "scroll",
        () => {
          const currentScrollY = window.scrollY || 0;
          if (currentScrollY > lastScrollY && currentScrollY > 60) {
            topbar.classList.add("header-hidden");
          } else if (currentScrollY < lastScrollY || currentScrollY <= 60) {
            topbar.classList.remove("header-hidden");
          }
          lastScrollY = currentScrollY;
        },
        { passive: true }
      );
    }

    document.getElementById("btn-logout").addEventListener("click", async () => {
      await finishPendingDelete();
      logoutUser();
    });
  }

  // =========================================================
  // COLLECTIONS & PAYMENTS MODULE
  // =========================================================
  function getTodayLocalDateStr() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function getCurrentLocalDateTimeStr() {
    const d = new Date();
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return `${getTodayLocalDateStr()}T${hh}:${mm}`;
  }

  function getShopBillForCollection(shopId, ym) {
    return (state.bills || []).find(
      (b) => b.shop_id === shopId && (!ym || b.billing_month === ym)
    ) || (state.bills || []).find((b) => b.shop_id === shopId) || null;
  }

  function getShopPendingBalance(shopId) {
    const bill = getShopBillForCollection(shopId, state.billingMonth);
    return bill ? Math.max(0, getBillPendingBalance(bill)) : 0;
  }

  function populateCollectionShopSelect() {
    const sel = document.getElementById("col-shop-select");
    if (!sel) return;
    const prevVal = sel.value;
    const activeShops = (state.shops || []).filter((s) => !s.vacated_at && s.status !== "Vacated");
    const sorted = [...activeShops].sort((a, b) => {
      const na = parseInt(String((a.shop_numbers || [])[0] || "").replace(/\D/g, ""), 10) || 9999;
      const nb = parseInt(String((b.shop_numbers || [])[0] || "").replace(/\D/g, ""), 10) || 9999;
      return na - nb;
    });
    sel.innerHTML = `<option value="">Choose a shop</option>` + sorted.map((s) => {
      const nums = (s.shop_numbers || []).join(", ") || "-";
      return `<option value="${escapeHtml(s.id)}">${escapeHtml(s.shop_name)} (${escapeHtml(nums)})</option>`;
    }).join("");
    if (prevVal && sorted.some((s) => s.id === prevVal)) {
      sel.value = prevVal;
    }
    updateCollectionShopPendingHint();
  }

  function updateCollectionShopPendingHint() {
    const sel = document.getElementById("col-shop-select");
    const hint = document.getElementById("col-shop-pending-hint");
    if (!sel || !hint) return;
    const shopId = sel.value;
    const shop = (state.shops || []).find((s) => s.id === shopId);
    hint.textContent = shop
      ? `${(shop.shop_numbers || []).join(", ") || "-"}, ${formatMonthFull(state.billingMonth)}`
      : "Choose a shop to see what is pending";
    document.getElementById("col-record-form").classList.toggle("has-shop", Boolean(shop));
    updateCollectionLiveTotal();
  }

  function toPaise(val) {
    return Math.round((Number(val) || 0) * 100);
  }

  function fromPaise(p) {
    return Math.round(p) / 100;
  }

  function getShopDueBuckets(shopId) {
    const bill = getShopBillForCollection(shopId, state.billingMonth);
    if (!bill) {
      return { eb: 0, gst: 0, maint: 0, rent: 0, cash: 0, prev: 0, totalPending: 0 };
    }
    const ebBilled = toPaise(bill.eb_charges);
    const gstBilled = toPaise(bill.gst_18_percent);
    const maintBilled = toPaise(bill.maintenance);
    const rentBilled = toPaise(bill.rs_licensing_fee);
    const cashBilled = toPaise(bill.cash_amount);
    const prevBilled = toPaise(bill.previous_outstandings);

    let ebPaid = toPaise(bill.eb_paid_online);
    let gstPaid = toPaise(bill.paid_gst);
    let maintPaid = 0;
    let rentPaid = 0;
    let cashPaid = 0;
    let prevPaid = 0;

    if (bill.paid_paise && typeof bill.paid_paise === "object") {
      const pp = bill.paid_paise;
      const ppSum =
        Number(pp.eb || 0) +
        Number(pp.gst || 0) +
        Number(pp.maint || 0) +
        Number(pp.rs || 0) +
        Number(pp.cash_split || pp.cash || 0) +
        Number(pp.prev || 0);
      if (ppSum > 0) {
        ebPaid = Number(pp.eb || 0);
        gstPaid = Number(pp.gst || 0);
        maintPaid = Number(pp.maint || 0);
        rentPaid = Number(pp.rs || 0);
        cashPaid = Number(pp.cash_split || pp.cash || 0);
        prevPaid = Number(pp.prev || 0);
      }
    }

    if (maintPaid + rentPaid + cashPaid + prevPaid === 0 && toPaise(bill.paid_acc_and_cash) > 0) {
      let remAc = toPaise(bill.paid_acc_and_cash);
      maintPaid = Math.min(remAc, maintBilled);
      remAc -= maintPaid;
      rentPaid = Math.min(remAc, rentBilled);
      remAc -= rentPaid;
      cashPaid = Math.min(remAc, cashBilled);
      remAc -= cashPaid;
      prevPaid = Math.min(remAc, prevBilled);
    }

    const eb = Math.max(0, ebBilled - ebPaid);
    const gst = Math.max(0, gstBilled - gstPaid);
    const maint = Math.max(0, maintBilled - maintPaid);
    const rent = Math.max(0, rentBilled - rentPaid);
    const cash = Math.max(0, cashBilled - cashPaid);
    const prev = Math.max(0, prevBilled - prevPaid);
    return {
      eb: fromPaise(eb),
      gst: fromPaise(gst),
      maint: fromPaise(maint),
      rent: fromPaise(rent),
      cash: fromPaise(cash),
      prev: fromPaise(prev),
      totalPending: fromPaise(eb + gst + maint + rent + cash + prev),
    };
  }

  function normalizeIsoDate(dateStr) {
    const s = String(dateStr || "").trim();
    const dmy = s.match(/^(\d{2})-(\d{2})-(\d{4})$/);
    if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    return getTodayLocalDateStr();
  }

  // The collections of the open month. The server sends only what this person may see.
  async function loadMoneyLog() {
    const month = state.billingMonth;
    const view = branchView();
    const isStale = () => month !== state.billingMonth || view !== branchView();
    try {
      const log = await apiRequest(`${API_BASE}/payments/log?month=${encodeURIComponent(month)}`, { cache: "no-store" });
      if (isStale()) return;
      state.moneyLog = withoutDeleted("moneyLog", log);
      state.moneyLogError = "";
    } catch (err) {
      if (isStale()) return;
      state.moneyLog = null;
      state.moneyLogError = err.message || "Please try again.";
    }
    renderCollectionsPage();
  }

  function updateCollectionLiveTotal() {
    const ebInput = document.getElementById("col-cat-eb");
    const gstInput = document.getElementById("col-cat-gst");
    const maintInput = document.getElementById("col-cat-maint");
    const rsInput = document.getElementById("col-cat-rs");
    const cashInput = document.getElementById("col-cat-cash");
    const prevInput = document.getElementById("col-cat-prev");

    const shopId = document.getElementById("col-shop-select")?.value;
    const duesCard = document.getElementById("col-dues-card");
    const duesBody = document.getElementById("col-dues-tbody");
    const duesPrevTotalEl = document.getElementById("col-dues-prev-total");
    const duesMonthlyTotalEl = document.getElementById("col-dues-monthly-total");
    const duesOverallEl = document.getElementById("col-dues-overall-pending");
    const duesPayingEl = document.getElementById("col-dues-paying-now");
    const duesRemPrevEl = document.getElementById("col-dues-rem-prev");
    const duesRemMonthlyEl = document.getElementById("col-dues-rem-monthly");
    const duesRemEl = document.getElementById("col-dues-remaining-after");
    const saveBtn = document.getElementById("btn-col-save-submit");
    const errEl = document.getElementById("col-overpay-error");

    ["col-box-eb", "col-box-gst", "col-box-maint", "col-box-rs", "col-box-cash", "col-box-prev"].forEach((id) => {
      document.getElementById(id)?.classList.remove("is-invalid");
    });
    if (errEl) {
      errEl.textContent = "";
      errEl.classList.add("hidden");
    }

    const dues = shopId
      ? getShopDueBuckets(shopId)
      : { eb: 0, gst: 0, maint: 0, rent: 0, cash: 0, prev: 0, totalPending: 0 };

    const headSpecs = [
      { key: "eb", input: ebInput, boxId: "col-box-eb", hintId: "col-due-hint-eb", label: "EB Charges", due: Math.max(0, dues.eb) },
      { key: "gst", input: gstInput, boxId: "col-box-gst", hintId: "col-due-hint-gst", label: "GST (18%)", due: Math.max(0, dues.gst) },
      { key: "maint", input: maintInput, boxId: "col-box-maint", hintId: "col-due-hint-maint", label: "Maintenance", due: Math.max(0, dues.maint) },
      { key: "rs", input: rsInput, boxId: "col-box-rs", hintId: "col-due-hint-rs", label: "Rent / RS", due: Math.max(0, dues.rent) },
      { key: "cash", input: cashInput, boxId: "col-box-cash", hintId: "col-due-hint-cash", label: "Cash Split (RS - GST)", due: Math.max(0, dues.cash) },
      { key: "prev", input: prevInput, boxId: "col-box-prev", hintId: "col-due-hint-prev", label: "Pending / Carryover", due: Math.max(0, dues.prev) },
    ];

    const values = { eb: 0, gst: 0, maint: 0, rs: 0, cash: 0, prev: 0 };
    headSpecs.forEach((h) => {
      const box = document.getElementById(h.boxId);
      const hintEl = document.getElementById(h.hintId);
      const isSettled = Boolean(shopId) && h.due <= 0.009;
      if (box) box.classList.toggle("is-settled", isSettled);
      if (hintEl) {
        const typed = Math.min(h.due, Math.max(0, parseFloat(h.input?.value || "0") || 0));
        hintEl.innerHTML = shopId ? plainMoney(h.due) : "";
        box.classList.toggle("has-amount", !isSettled && typed > 0);
        box.classList.toggle("is-part", !isSettled && typed > 0 && toPaise(typed) < toPaise(h.due));
      }
      if (h.input) {
        if (isSettled) {
          h.input.value = "";
          h.input.disabled = true;
          h.input.setAttribute("aria-disabled", "true");
        } else {
          h.input.disabled = false;
          h.input.removeAttribute("aria-disabled");
          let rawVal = parseFloat(h.input.value || "0");
          if (!Number.isFinite(rawVal) || rawVal < 0) rawVal = 0;
          if (shopId && toPaise(rawVal) > toPaise(h.due)) {
            rawVal = h.due;
            h.input.value = h.due.toFixed(2);
          }
          values[h.key] = Math.round(rawVal * 100) / 100;
        }
      }
    });

    const total = Math.round((values.eb + values.gst + values.maint + values.rs + values.cash + values.prev) * 100) / 100;
    const el = document.getElementById("col-live-total");
    if (el) el.innerHTML = plainMoney(total);
    document.getElementById("col-live-total-pill")?.classList.toggle("has-amount", total > 0);
    const open = headSpecs.filter((h) => h.due > 0.009);
    document.getElementById("col-dues-card").classList.toggle("is-empty", Boolean(shopId) && !open.length);
    const isAll = open.length > 0 && open.every((h) => toPaise(values[h.key]) === toPaise(h.due));
    const allBtn = document.getElementById("btn-col-pay-everything");
    allBtn.classList.toggle("is-on", isAll);
    allBtn.setAttribute("aria-pressed", String(isAll));

    if (duesCard) {
      const pendingDue = Math.max(0, dues.prev);
      const monthlyDue = fromPaise(toPaise(dues.eb) + toPaise(dues.gst) + toPaise(dues.maint) + toPaise(dues.rent) + toPaise(dues.cash));
      const combinedDue = fromPaise(toPaise(pendingDue) + toPaise(monthlyDue));
      const payingMonthly = fromPaise(toPaise(values.eb) + toPaise(values.gst) + toPaise(values.maint) + toPaise(values.rs) + toPaise(values.cash));
      const remPrev = Math.max(0, fromPaise(toPaise(pendingDue) - toPaise(values.prev)));
      const remMonthly = Math.max(0, fromPaise(toPaise(monthlyDue) - toPaise(payingMonthly)));
      const remAfter = fromPaise(toPaise(remPrev) + toPaise(remMonthly));

      if (duesPrevTotalEl) duesPrevTotalEl.innerHTML = plainMoney(pendingDue);
      if (duesMonthlyTotalEl) duesMonthlyTotalEl.innerHTML = plainMoney(monthlyDue);
      if (duesOverallEl) duesOverallEl.innerHTML = plainMoney(combinedDue);
      if (duesPayingEl) duesPayingEl.textContent = formatCurrency(total);
      if (duesRemPrevEl) duesRemPrevEl.textContent = formatCurrency(remPrev);
      if (duesRemMonthlyEl) duesRemMonthlyEl.textContent = formatCurrency(remMonthly);
      if (duesRemEl) {
        duesRemEl.innerHTML = plainMoney(remAfter);
        duesRemEl.classList.toggle("col-dues-credit", remAfter <= 0);
      }
    }

    if (saveBtn) saveBtn.disabled = total <= 0;

    return {
      rs: values.rs,
      cash_split: values.cash,
      eb: values.eb,
      gst: values.gst,
      maint: values.maint,
      prev: values.prev,
      credit: 0,
      total,
      hasManual: true,
      isOverpaid: false,
    };
  }

  function formatCollectionTime(dtStr) {
    if (!dtStr) return "-";
    const parts = dtStr.split("T");
    if (parts.length < 2) return dtStr;
    const [hh, mm] = parts[1].split(":");
    const h = parseInt(hh, 10);
    const ampm = h >= 12 ? "PM" : "AM";
    const h12 = h % 12 || 12;
    return `${h12}:${mm} ${ampm}`;
  }

  function getPaidForText(entry) {
    const parts = [
      ["Rent", entry.rs],
      ["Maintenance", entry.maint],
      ["GST", entry.gst],
      ["EB", entry.eb],
      ["Cash amount", entry.cash],
      ["Previous pending", entry.prev],
      ["Credit", entry.credit],
    ];
    return parts.filter(([, amount]) => Math.abs(Number(amount || 0)) > 0.004).map(([name]) => name).join(", ") || "Payment";
  }

  function getPaidHowText(entry) {
    if (entry.source === "bill") return entry.total < 0 ? "Lowered in the bill" : "Typed in the bill";
    return entry.payment_mode === "Bank" ? "Bank transfer" : entry.payment_mode || "Cash";
  }

  const canCollectMoney = () => getEffectivePermissions().billing === "write";
  // The MD chooses both on the Access page. The server checks them too.
  const canEditBills = () => {
    const { billing = "none", payment_details: level } = getEffectivePermissions();
    return billing !== "none" && level === "write";
  };
  const seesAllCollections = () => getEffectivePermissions().all_collections === "write";

  function openCollectionDetailModal(entry) {
    if (!entry) return;
    const titleEl = document.getElementById("col-detail-title");
    const metaEl = document.getElementById("col-detail-meta");
    const bodyEl = document.getElementById("col-detail-body");

    const shopNums = entry.shop_numbers || (entry.shop_number ? `Shop ${entry.shop_number}` : "-");
    const billLabel = entry.installment_label || entry.bill_label || "";
    const modeLabel = getPaidHowText(entry);
    const amtVal = Number(entry.amount ?? entry.total ?? 0);
    const remaining =
      entry.balance_after_paise !== undefined
        ? Number(entry.balance_after_paise) / 100
        : (entry.remaining_balance !== undefined ? Number(entry.remaining_balance) : getShopPendingBalance(entry.shop_id));
    const receiptNo = entry.receipt_no || "";

    const pp = entry.paid_paise && typeof entry.paid_paise === "object" ? entry.paid_paise : null;
    const eb = pp ? Number(pp.eb || 0) / 100 : Number(entry.eb || 0);
    const gst = pp ? Number(pp.gst || 0) / 100 : Number(entry.gst || 0);
    const maint = pp ? Number(pp.maint || 0) / 100 : Number(entry.maint || 0);
    const rent = pp ? Number(pp.rent || 0) / 100 : Number(entry.rs || 0);
    const cash = pp ? Number(pp.cash || 0) / 100 : Number(entry.cash || 0);
    const prev = pp ? Number(pp.prev || 0) / 100 : Number(entry.prev || 0);
    const credit = entry.extra_paise !== undefined ? Number(entry.extra_paise || 0) / 100 : Number(entry.credit || 0);

    titleEl.textContent = entry.shop_name || "Payment";
    metaEl.textContent = [(entry.shop_numbers || []).join(", ") || "-", billLabel, receiptNo].filter(Boolean).join(", ");
    const day = formatMoneyDay((entry.received_at || "").slice(0, 10), { day: "numeric", month: "long", year: "numeric" });
    const row = (key, name, amount) =>
      `<div class="bw-row${Math.abs(amount) > 0.004 ? "" : " is-none"}"><span class="bw-icon">${chargeIcon(key)}</span><span class="bw-text">${name}</span><b class="bw-amt">${plainMoney(amount)}</b></div>`;
    const fact = (name, text) => `<div><dt>${name}</dt><dd>${escapeHtml(text)}</dd></div>`;
    bodyEl.innerHTML = `
      <div class="bw-status">
        <div class="bw-balance"><span>Amount collected</span><b>${plainMoney(amtVal)}</b></div>
        <div class="bw-sums">
          <div>Paid by<b>${escapeHtml(modeLabel)}</b></div>
          <div>${remaining < -0.01 ? "Credit" : "Still pending"}<b>${plainMoney(Math.abs(remaining))}</b></div>
        </div>
      </div>
      <h4>Paid for</h4>
      ${row("rent", "Rent", rent)}
      ${cash > 0 ? row("cash", "Cash amount", cash) : ""}
      ${row("gst", "GST (18%)", gst)}
      ${row("maint", "Maintenance", maint)}
      ${row("eb", "EB", eb)}
      ${prev > 0 ? row("older", "Previous balance", prev) : ""}
      ${credit > 0 ? row("other", "Credit of the shop", credit) : ""}
      <dl class="cw-facts">
        ${fact("Date and time", `${day}, ${formatCollectionTime(entry.received_at || entry.datetime)}`)}
        ${fact("Collected by", entry.collector || "Not recorded")}
        ${entry.reference ? fact("Reference", entry.reference) : ""}
      </dl>`;
    const deleteBtn = document.getElementById("btn-col-detail-delete");
    deleteBtn.dataset.moneyDelete = entry.id;
    deleteBtn.classList.toggle("hidden", !(canCollectMoney() && entry.source !== "bill"));
    openModal("collection-detail-modal");
  }

  const COLLECT_SHOPS_PER_PAGE = 9;
  const MONEY_ROWS_PER_PAGE = 9;

  // Whole rupees are shown without .00, so the amounts are easy to read.
  // The Collections page shows whole rupees. The windows and the Excel file have the exact amount.
  const wholeRupees = (amount) => {
    const value = Number(amount || 0);
    if (Math.abs(value) > 0.004 && Math.abs(value) < 1) return formatCurrency(value);
    return formatCurrency(Math.round(value)).replace(/\.00$/, "");
  };

  const plainMoney = (amount) => dashMoney(amount).replace('<span class="dash-paise">.00</span>', "");

  function getCollectShops() {
    const query = state.collectSearch.trim().toLowerCase();
    return (state.shops || [])
      .filter((shop) => (shop.agreement_status || "Active") === "Active")
      .map((shop) => {
        const bill = (state.bills || []).find((b) => b.shop_id === shop.id && b.billing_month === state.billingMonth);
        const pending = bill ? getBillPendingBalance(bill) : 0;
        return { shop, bill, pending, isDue: pending > 0.01 };
      })
      .filter(({ shop, bill }) => {
        const matches = bill ? getShopStatusMatches(bill) : {};
        if (state.collectStatuses.length && !state.collectStatuses.some((status) => matches[status])) return false;
        return `${shop.shop_name || ""} ${(shop.shop_numbers || []).join(" ")}`.toLowerCase().includes(query);
      })
      .sort((a, b) => Math.max(0, b.pending) - Math.max(0, a.pending));
  }

  function renderCollectShops() {
    const shops = getCollectShops();
    const pageKey = [state.billingMonth, state.collectSearch, ...state.collectStatuses].join("|");
    if (state.collectPageKey !== pageKey) {
      state.collectPageKey = pageKey;
      state.collectPage = 1;
    }
    state.collectPage = Math.max(1, Math.min(state.collectPage, Math.ceil(shops.length / COLLECT_SHOPS_PER_PAGE)));
    renderRoundPager("collect-pager", state.collectPage, COLLECT_SHOPS_PER_PAGE, shops.length);
    const isNarrowed = state.collectSearch.trim() || state.collectStatuses.length;
    document.getElementById("collect-list-count").textContent = isNarrowed ? `${shops.length} ${shops.length === 1 ? "shop" : "shops"}` : "";

    const canCollect = canCollectMoney();
    const start = (state.collectPage - 1) * COLLECT_SHOPS_PER_PAGE;
    const isList = getShopView("collections") === "list";
    const html =
      shops
        .slice(start, start + COLLECT_SHOPS_PER_PAGE)
        .map(({ shop, bill, pending, isDue }) => {
          const collects = canCollect && isDue;
          const name = shop.shop_name || "Shop";
          const paid = getBillPaidAmount(bill);
          const count = (what) => `data-count="collect-${escapeHtml(shop.id)}-${what}"`;
          const attrs = `data-collect-shop="${escapeHtml(shop.id)}" data-card="${escapeHtml(shop.id)}"${collects ? " data-collects" : ""}
            aria-label="${escapeHtml(collects ? `Collect money from ${name}, ${formatCurrency(pending)} pending` : `Open the bill of ${name}`)}"`;
          const number = escapeHtml((shop.shop_numbers || []).join(", ") || "-");
          const status = bill ? shopStatusHtml(bill) : `<span class="dash-status">No bill</span>`;
          const pendingHtml = `<b class="dash-money" ${count("pending")}>${bill ? wholeRupees(Math.abs(pending)) : "-"}</b>`;
          const go = collects ? `<span class="collect-go">Collect</span>` : "";
          if (isList) {
            return `
          <button type="button" class="shop-line is-collect" ${attrs}>
            <span class="is-name"><strong class="bill-name">${escapeHtml(name)}</strong><small>${number}</small></span>
            <span class="is-state">${status}</span>
            <span class="is-money is-side"><span class="dash-money" ${count("paid")}>${bill ? wholeRupees(paid) : "-"}</span></span>
            <span class="is-money is-main">${pendingHtml}${pending < -0.01 ? "<small>Credit</small>" : ""}</span>
            <span class="is-act">${go}</span>
          </button>`;
          }
          const note = !bill ? "No bill this month" : pending < -0.01 ? "Credit" : isDue ? "" : "Paid";
          return `
          <button type="button" class="bill-card" ${attrs}>
            <span class="is-name"><strong class="bill-name">${escapeHtml(name)}</strong><small>${number}</small></span>
            <span class="collect-card-foot">
              ${isDue || pending < -0.01 ? `<span>${pendingHtml}${isDue ? "<i>pending</i>" : ""}</span>` : `<span class="is-note">${status}</span>`}
              ${go || (note === "Credit" ? `<span class="is-note">Credit</span>` : "")}
            </span>
          </button>`;
        })
        .join("") ||
      `<div class="shop-overview-empty">No matching shops for ${escapeHtml(formatMonthFull(state.billingMonth))}.</div>`;
    const head = listHeadHtml("is-collect", [["Shop"], ["Status"], ["Collected", "is-money"], ["Pending", "is-money"], [""]]);
    showShops(document.getElementById("collect-grid"), "collections", isList && shops.length ? head + html : html, shops.length > 0);
  }

  // Without the permission there is no money log, also not for their own collections.
  function getVisibleCollections() {
    return seesAllCollections() ? state.moneyLog?.items || [] : [];
  }

  function getMoneyDayLabel(day) {
    const date = new Date(`${day}T00:00:00`);
    if (Number.isNaN(date.getTime())) return "Date not recorded";
    if (day === getTodayLocalDateStr()) return "Today";
    return date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  }

  function getMoneyRows() {
    const day = state.moneyRange === "day" ? getMoneyDay() : "";
    const collected = getVisibleCollections().map((entry) => ({
      id: entry.id,
      day: (entry.received_at || "").slice(0, 10),
      time: formatCollectionTime(entry.received_at),
      shop: entry.shop_name,
      shopNo: (entry.shop_numbers || []).join(", "),
      paidFor: getPaidForText(entry),
      paidHow: getPaidHowText(entry),
      mode: entry.source === "bill" ? "" : entry.payment_mode,
      collector: entry.collector || "Not recorded",
      amount: entry.total,
    }));
    const unrecorded = seesAllCollections()
      ? (state.moneyLog?.unrecorded || []).map((row) => ({
          id: "",
          day: "",
          time: "-",
          shop: row.shop_name,
          shopNo: (row.shop_numbers || []).join(", "),
          paidFor: "Already on the bill",
          paidHow: "",
          mode: "",
          collector: "Not recorded",
          amount: row.amount,
        }))
      : [];

    const query = state.moneySearch.trim().toLowerCase();
    return [...collected, ...unrecorded].filter((row) => {
      if (day && row.day !== day) return false;
      if (state.moneyModes.length && !state.moneyModes.includes(row.mode)) return false;
      return `${row.shop} ${row.shopNo} ${row.collector} ${getMoneyDayLabel(row.day)}`.toLowerCase().includes(query);
    });
  }

  function renderMoneyTotals() {
    const sees = seesAllCollections();
    const isLoaded = state.moneyLog?.month === state.billingMonth;
    const totals = sees ? state.moneyLog?.totals : null;
    const bills = state.bills || [];
    const pending = bills.reduce((sum, bill) => sum + getBillPendingBalance(bill), 0);
    const due = bills.filter((bill) => getBillPendingBalance(bill) > 0.01).length;
    document.getElementById("collect-month-label").textContent = formatMonthFull(state.billingMonth);
    document.getElementById("money-month").textContent = sees ? "Total collected" : "You collected";
    const own = sumMoneyDay(state.billingMonth);
    document.getElementById("money-total").textContent = isLoaded ? wholeRupees(totals ? totals.total : own.total) : "-";
    document.getElementById("money-modes").textContent = !isLoaded
      ? state.moneyLogError ? "Could not be loaded" : "Loading..."
      : !sees ? (own.count ? `${wholeRupees(own.cash)} in cash, ${wholeRupees(own.digital)} online` : "No payment yet")
      : bills.length ? `${bills.length - due} of ${bills.length} shops have paid` : "No bills yet";
    document.getElementById("collect-pending").textContent = wholeRupees(pending);
    document.getElementById("collect-pending-shops").textContent = due
      ? `${due} ${due === 1 ? "shop" : "shops"} left`
      : bills.length ? "All shops have paid" : "";
  }

  // Who collected and how it was paid, for the period that the money log shows.
  function renderMoneySums() {
    const day = state.moneyRange === "day" ? getMoneyDay() : "";
    const totals = seesAllCollections() ? state.moneyLog?.totals : null;
    document.getElementById("money-top").classList.toggle("hidden", !totals);
    if (!totals) return;
    let { people } = totals;
    let modes = { ...totals.modes };
    if (day) {
      const byName = new Map();
      const items = (state.moneyLog.items || []).filter((item) => (item.received_at || "").startsWith(day));
      items.forEach((item) => byName.set(item.collector, (byName.get(item.collector) || 0) + Number(item.total || 0)));
      people = [...byName].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount);
      const sums = sumMoneyDay(day);
      modes = { cash: sums.cash, upi: sums.digital, bank: 0, other: sums.total - sums.cash - sums.digital };
    }
    const part = ([name, amount]) => `<li><span>${escapeHtml(name || "Not recorded")}</span><b>${wholeRupees(amount)}</b></li>`;
    document.getElementById("money-people").innerHTML = people.map(({ name, amount }) => part([name, amount])).join("");
    document.getElementById("money-ways").innerHTML = [
      ["Cash", modes.cash],
      ["UPI, card, bank", (modes.upi || 0) + (modes.card || 0) + (modes.bank || 0)],
      ["Other", modes.other],
    ].filter(([name, amount]) => name !== "Other" || Math.abs(amount) > 0.004).map(part).join("");
  }

  // "Cash 3,000" and so on. Money typed straight into a bill has no payment mode, so it is "Other".
  function getMoneyModeTexts(cash, digital, other, showZero = false) {
    return [
      ["Cash", cash, showZero],
      ["UPI, card and bank", digital, showZero],
      ["Other", other, false],
    ]
      .filter(([, amount, always]) => always || Math.abs(amount) > 0.004)
      .map(([name, amount]) => `${name} ${plainMoney(amount)}`);
  }

  // The chosen day, always inside the month of the page. Without a choice: today, or the last day of an older month.
  function getMoneyDay() {
    const month = state.billingMonth;
    if (state.moneyDay.startsWith(month)) return state.moneyDay;
    if (month === getCurrentYearMonth()) return getTodayLocalDateStr();
    return `${month}-${String(getDaysInMonth(month)).padStart(2, "0")}`;
  }

  function formatMoneyDay(day, options) {
    return new Date(`${day}T00:00:00`).toLocaleDateString("en-IN", options);
  }

  // Shows the money of this day. A day of another month also opens that month.
  async function setMoneyDay(day) {
    const today = getTodayLocalDateStr();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > today) return;
    state.moneyDay = day === today ? "" : day;
    state.moneyRange = "day";
    if (day.startsWith(state.billingMonth)) renderCollectionsPage();
    else await setBillingMonth(day.slice(0, 7));
  }

  function stepMoneyDay(step) {
    const [year, month, date] = getMoneyDay().split("-").map(Number);
    const next = new Date(year, month - 1, date + step);
    const pad = (number) => String(number).padStart(2, "0");
    return setMoneyDay(`${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`);
  }

  function renderMoneyDaySwitch() {
    // Another month was opened: its log starts with the whole month again.
    if (state.moneyDay && !state.moneyDay.startsWith(state.billingMonth)) {
      state.moneyDay = "";
      state.moneyRange = "month";
    }
    const day = getMoneyDay();
    const today = getTodayLocalDateStr();
    document.getElementById("money-day-label").textContent = formatMoneyDay(day, { day: "numeric", month: "short" });
    document.getElementById("btn-money-day").setAttribute("aria-label", `Choose the day. Now ${formatMoneyDay(day, { dateStyle: "full" })}`);
    document.getElementById("btn-money-day-today").classList.toggle("hidden", day === today);
    document.querySelector('[data-day-step="1"]').disabled = day >= today;
    const input = document.getElementById("money-day-input");
    input.max = today;
    input.value = day;
    document.querySelector('[data-money-range="day"]').textContent =
      day === today ? "Today" : formatMoneyDay(day, { weekday: "short", day: "numeric", month: "short" });
  }

  // The money received on one day, from the collections that this person may see.
  function sumMoneyDay(day) {
    const sums = { total: 0, cash: 0, digital: 0, count: 0 };
    (state.moneyLog?.items || [])
      .filter((item) => (item.received_at || "").startsWith(day))
      .forEach((item) => {
        const amount = Number(item.total || 0);
        const mode = String(item.payment_mode || "").toLowerCase();
        sums.total += amount;
        sums.count += 1;
        if (mode === "cash") sums.cash += amount;
        else if (/^(upi|card$|bank)/.test(mode)) sums.digital += amount;
      });
    return sums;
  }

  function renderMoneyToday() {
    const day = getMoneyDay();
    const isLoaded = state.moneyLog?.month === state.billingMonth;
    const { total, count } = sumMoneyDay(day);
    const isToday = day === getTodayLocalDateStr();
    const when = isToday ? "today" : `on ${formatMoneyDay(day, { weekday: "long" })}`;
    document.getElementById("money-today-title").textContent = `${seesAllCollections() ? "Collected" : "You collected"} ${when}`;
    document.getElementById("money-today").textContent = isLoaded ? wholeRupees(total) : "-";
    document.getElementById("money-today-note").textContent = !isLoaded ? "" : count ? `${count} ${count === 1 ? "payment" : "payments"}` : "No payment";
  }

  // The money log stands below the shops, for the roles that the MD chose.
  function renderMoneyLogAccess() {
    document.getElementById("money-section").classList.toggle("hidden", !seesAllCollections());
    document.getElementById("btn-money-who").classList.toggle("hidden", getAccessRole() !== "Owner");
  }

  // Straight to the switch on the Access page.
  function openMoneyLogAccess() {
    accessPage.tab = "roles";
    if (!canEditRole(accessPage.role)) accessPage.role = "";
    document.querySelector('.nav-tab[data-tab="access"]').click();
    renderAccessPage();
    const button = document.querySelector('[data-role-switch="all_collections"]');
    // From the top, so that the roles stay on the screen too.
    window.scrollTo(0, 0);
    button?.closest(".ac-also").scrollIntoView({ block: "nearest" });
    button?.focus({ preventScroll: true });
  }

  function renderMoneyRows() {
    const day = state.moneyRange === "day" ? getMoneyDay() : "";
    document.querySelector('[data-money-range="month"]').textContent =
      state.billingMonth === getCurrentYearMonth() ? "This month" : "Whole month";
    document.querySelectorAll("#money-range [data-money-range]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.moneyRange === state.moneyRange));
    });

    renderMoneySums();
    const rows = getMoneyRows();
    const pageKey = [state.billingMonth, day, state.moneySearch, ...state.moneyModes].join("|");
    if (state.moneyPageKey !== pageKey) {
      state.moneyPageKey = pageKey;
      state.moneyPage = 1;
    }
    state.moneyPage = Math.max(1, Math.min(state.moneyPage, Math.ceil(rows.length / MONEY_ROWS_PER_PAGE)));
    renderRoundPager("money-pager", state.moneyPage, MONEY_ROWS_PER_PAGE, rows.length, "collections");

    const list = document.getElementById("money-rows");
    if (rows.length === 0) {
      const text = state.moneyLogError
        ? `The money log could not be loaded. ${state.moneyLogError}`
        : !state.moneyLog
          ? "Loading the money log..."
          : state.moneySearch || state.moneyModes.length
            ? "No collection matches."
            : `No collections ${day ? `on ${formatMoneyDay(day, { day: "numeric", month: "long" })}` : `in ${formatMonthFull(state.billingMonth)}`} yet.`;
      list.innerHTML = `<p class="money-empty">${escapeHtml(text)}</p>`;
      return;
    }

    const start = (state.moneyPage - 1) * MONEY_ROWS_PER_PAGE;
    const dayTotals = new Map();
    rows.forEach((row) => dayTotals.set(row.day, (dayTotals.get(row.day) || 0) + Number(row.amount || 0)));
    let shownDay = null;
    list.innerHTML = rows
      .slice(start, start + MONEY_ROWS_PER_PAGE)
      .map((row) => {
        const head = row.day === shownDay ? "" : `<h3 class="money-day-line"><span>${escapeHtml(row.day ? getMoneyDayLabel(row.day) : "Date not recorded")}</span><b>${wholeRupees(dayTotals.get(row.day))}</b></h3>`;
        shownDay = row.day;
        return `${head}
          <div class="money-row"${row.id ? ` data-money-row="${escapeHtml(row.id)}"` : ""}>
            <span class="is-name"><strong>${escapeHtml(row.shop)}</strong><small>${escapeHtml(row.shopNo)}</small></span>
            <span class="money-by">${escapeHtml(row.collector)}</span>
            <span class="money-how">${escapeHtml(row.paidHow || row.paidFor)}</span>
            <span class="money-time">${escapeHtml(row.day ? row.time : "")}</span>
            <span class="dash-money">${wholeRupees(row.amount)}</span>
            ${row.id ? `<button type="button" class="money-view" data-money-view="${escapeHtml(row.id)}" aria-label="View the payment of ${escapeHtml(row.shop)}">${enquiryIcon('<path d="m9.5 6 6 6-6 6"/>')}</button>` : "<span></span>"}
          </div>`;
      })
      .join("");
  }

  function renderCollectionsPage() {
    populateCollectionShopSelect();
    renderMoneyTotals();
    renderMoneyDaySwitch();
    renderMoneyToday();
    renderMoneyLogAccess();
    renderCollectShops();
    renderMoneyRows();
  }

  function extractGpayMetadata(file) {
    const name = file.name || "";
    const amountMatch = name.match(/(?:rs|inr|amt|amount)[_\-\s]*(\d+(?:\.\d{1,2})?)/i);
    const dateMatch = name.match(/(\d{4}-\d{2}-\d{2})/);

    if (amountMatch) {
      const rsInput = document.getElementById("col-cat-rs");
      if (rsInput && !rsInput.value) {
        rsInput.value = amountMatch[1];
        updateCollectionLiveTotal();
      }
    }
    if (dateMatch) {
      const dtInput = document.getElementById("col-datetime-input");
      if (dtInput) dtInput.value = `${dateMatch[1]}T12:00`;
    }
    // Switch payment method to UPI / GPay
    state.colPayMethod = "UPI / GPay";
    document.querySelectorAll("#col-method-toggle .col-method-seg").forEach((b) => {
      b.classList.toggle("active", b.dataset.colPayMethod === "UPI / GPay");
    });
  }

  // Not a click on the button: the opening animation remembers the last click to find the card it starts from.
  function clearGpayScreenshot() {
    document.getElementById("col-gpay-file").value = "";
    document.getElementById("col-gpay-thumb").src = "";
    document.getElementById("col-gpay-preview").classList.add("hidden");
    document.getElementById("col-gpay-empty").classList.remove("hidden");
  }

  async function openCollectionRecordModal(preselectedShopId = "") {
    if (!Array.isArray(state.bills) || state.bills.length === 0 || (preselectedShopId && !getShopBillForCollection(preselectedShopId, state.billingMonth))) {
      try {
        await loadBills();
      } catch (_e) {
        // Fallback to existing state.bills if offline
      }
    }
    populateCollectionShopSelect();
    const formEl = document.getElementById("col-record-form");
    if (formEl) formEl.reset();
    const shopSel = document.getElementById("col-shop-select");
    if (shopSel && preselectedShopId) {
      shopSel.value = preselectedShopId;
    }
    const dtEl = document.getElementById("col-datetime-input");
    if (dtEl) dtEl.value = getCurrentLocalDateTimeStr();
    state.colPayMethod = "Cash";
    document.querySelectorAll("#col-method-toggle .col-method-seg").forEach((b) => {
      b.classList.toggle("active", b.dataset.colPayMethod === "Cash");
    });
    const shop = (state.shops || []).find((s) => s.id === preselectedShopId);
    formEl.classList.toggle("is-one-shop", Boolean(shop));
    document.getElementById("col-record-modal-title").textContent = shop ? shop.shop_name : "Add collection";
    updateCollectionLiveTotal();
    updateCollectionShopPendingHint();
    clearGpayScreenshot();
    state.isCollectionDirty = false;
    openModal("collection-record-modal");
  }

  function attemptCloseCollectionRecordModal(fromPopstate = false) {
    if (state.isCollectionDirty) {
      if (fromPopstate) {
        window.history.pushState({ modalOpen: true, modalId: "collection-record-modal" }, "");
      }
      state.unsavedGuardContext = "collection";
      openModal("unsaved-changes-modal");
      return;
    }
    closeModal("collection-record-modal", fromPopstate);
  }

  function initCollectionsControls() {
    const dtInput = document.getElementById("col-datetime-input");
    if (dtInput) dtInput.value = getCurrentLocalDateTimeStr();

    // A shop with money pending opens the payment window. A paid shop opens its bill.
    document.getElementById("collect-grid").addEventListener("click", (e) => {
      const card = e.target.closest("[data-collect-shop]");
      if (!card) return;
      if ("collects" in card.dataset) openCollectionRecordModal(card.dataset.collectShop);
      else openShopBillingDashboard(card.dataset.collectShop).catch((err) => showToast(err.message, "error"));
    });
    document.getElementById("btn-plus-collection").addEventListener("click", () => openCollectionRecordModal());
    document.getElementById("collect-search").addEventListener("input", (e) => {
      state.collectSearch = e.target.value;
      renderCollectShops();
    });
    initShopFilter("collect-filter", (statuses) => {
      state.collectStatuses = statuses;
      renderCollectShops();
    });
    initShopPager("collect-pager", "collect-list", (page) => {
      state.collectPage = page;
      renderCollectShops();
    });

    document.getElementById("btn-money-who").addEventListener("click", openMoneyLogAccess);
    document.getElementById("money-search").addEventListener("input", (e) => {
      state.moneySearch = e.target.value;
      renderMoneyRows();
    });
    document.querySelectorAll("[data-day-step]").forEach((btn) =>
      btn.addEventListener("click", () => stepMoneyDay(Number(btn.dataset.dayStep)))
    );
    document.getElementById("btn-money-day-today").addEventListener("click", () => setMoneyDay(getTodayLocalDateStr()));
    const dayInput = document.getElementById("money-day-input");
    document.getElementById("btn-money-day").addEventListener("click", () => {
      if (dayInput.showPicker) dayInput.showPicker();
      else dayInput.focus();
    });
    dayInput.addEventListener("change", () => setMoneyDay(dayInput.value));
    document.getElementById("money-range").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-money-range]");
      if (!btn) return;
      state.moneyRange = btn.dataset.moneyRange;
      renderMoneyRows();
    });
    initShopFilter("money-filter", (modes) => {
      state.moneyModes = modes;
      renderMoneyRows();
    });
    initShopPager("money-pager", "money-section", (page) => {
      state.moneyPage = page;
      renderMoneyRows();
    });
    document.getElementById("btn-money-export").addEventListener("click", exportMoneyLog);

    // Shop select change
    document.getElementById("col-shop-select")?.addEventListener("change", () => {
      state.isCollectionDirty = true;
      updateCollectionShopPendingHint();
    });

    document.getElementById("col-datetime-input")?.addEventListener("change", () => {
      state.isCollectionDirty = true;
    });

    // Amount received & Category inputs live waterfall
    document.getElementById("col-amount-received")?.addEventListener("input", () => {
      state.isCollectionDirty = true;
      updateCollectionLiveTotal();
    });
    ["col-cat-rs", "col-cat-cash", "col-cat-eb", "col-cat-gst", "col-cat-maint", "col-cat-prev"].forEach((id) => {
      document.getElementById(id)?.addEventListener("input", () => {
        state.isCollectionDirty = true;
        updateCollectionLiveTotal();
      });
    });

    document.getElementById("btn-col-pay-everything").addEventListener("click", (e) => {
      const action = e.currentTarget.classList.contains("is-on") ? "[data-col-clear-head]" : "[data-col-pay-due]";
      document.querySelectorAll(`#col-record-form .cw-line:not(.is-settled) ${action}`).forEach((btn) => btn.click());
    });
    document.getElementById("col-record-form")?.addEventListener("click", (e) => {
      const payBtn = e.target.closest("[data-col-pay-due]");
      if (payBtn) {
        const key = payBtn.dataset.colPayDue;
        const shopId = document.getElementById("col-shop-select")?.value;
        if (!shopId) return;
        const dues = getShopDueBuckets(shopId);
        const map = { eb: dues.eb, gst: dues.gst, maint: dues.maint, rs: dues.rent, cash: dues.cash, prev: dues.prev };
        const inp = document.getElementById(`col-cat-${key}`);
        const dueVal = Math.max(0, Number(map[key] || 0));
        if (inp && dueVal > 0.009) {
          inp.value = dueVal.toFixed(2).replace(/\.00$/, "");
          state.isCollectionDirty = true;
          updateCollectionLiveTotal();
        }
        return;
      }
      const clearBtn = e.target.closest("[data-col-clear-head]");
      if (clearBtn) {
        const key = clearBtn.dataset.colClearHead;
        const inp = document.getElementById(`col-cat-${key}`);
        if (inp && !inp.disabled) {
          inp.value = "";
          state.isCollectionDirty = true;
          updateCollectionLiveTotal();
        }
      }
    });

    // Payment method segmented toggle
    document.querySelectorAll("#col-method-toggle .col-method-seg").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.isCollectionDirty = true;
        state.colPayMethod = btn.dataset.colPayMethod || "Cash";
        document.querySelectorAll("#col-method-toggle .col-method-seg").forEach((b) => b.classList.toggle("active", b === btn));
      });
    });

    // GPay screenshot dropzone
    const dropzone = document.getElementById("col-gpay-dropzone");
    const fileInput = document.getElementById("col-gpay-file");
    const emptyBox = document.getElementById("col-gpay-empty");
    const previewBox = document.getElementById("col-gpay-preview");
    const thumbImg = document.getElementById("col-gpay-thumb");
    const fileLabel = document.getElementById("col-gpay-filename");

    const handleGpayFile = (file) => {
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        if (thumbImg) thumbImg.src = ev.target?.result || "";
        if (fileLabel) fileLabel.textContent = file.name;
        emptyBox?.classList.add("hidden");
        previewBox?.classList.remove("hidden");
        extractGpayMetadata(file);
        state.isCollectionDirty = true;
        showToast("Screenshot attached & UPI fields updated.");
      };
      reader.readAsDataURL(file);
    };

    if (dropzone && fileInput) {
      dropzone.addEventListener("click", (e) => {
        if (e.target.closest("#btn-col-gpay-clear")) return;
        fileInput.click();
      });
      dropzone.addEventListener("dragover", (e) => {
        e.preventDefault();
        dropzone.classList.add("is-dragover");
      });
      dropzone.addEventListener("dragleave", () => dropzone.classList.remove("is-dragover"));
      dropzone.addEventListener("drop", (e) => {
        e.preventDefault();
        dropzone.classList.remove("is-dragover");
        if (e.dataTransfer?.files?.[0]) handleGpayFile(e.dataTransfer.files[0]);
      });
      fileInput.addEventListener("change", () => {
        if (fileInput.files?.[0]) handleGpayFile(fileInput.files[0]);
      });
    }

    document.getElementById("btn-col-gpay-clear")?.addEventListener("click", (e) => {
      e.stopPropagation();
      clearGpayScreenshot();
    });

    // Record collection submit
    document.getElementById("col-record-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const shopId = document.getElementById("col-shop-select")?.value;
      if (!shopId) {
        showToast("Please select a shop.", "error");
        return;
      }
      const { rs, cash_split, eb, gst, maint, prev, total, isOverpaid } = updateCollectionLiveTotal();
      if (isOverpaid) {
        showToast("Entered amount exceeds one or more category dues.", "error");
        return;
      }
      if (total <= 0) {
        showToast("Enter at least one head-wise payment amount (₹).", "error");
        return;
      }
      const dtVal = document.getElementById("col-datetime-input")?.value || getCurrentLocalDateTimeStr();
      const ym = state.billingMonth || dtVal.slice(0, 7);

      // Pressing Enter twice must not save the same money twice.
      if (state.isSavingCollection) return;
      state.isSavingCollection = true;

      let returnedBill = null;
      const clientRef =
        window.crypto && typeof window.crypto.randomUUID === "function"
          ? window.crypto.randomUUID()
          : `cft_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
      showCollectionSaving(shopId, ym, total, state.colPayMethod || "Cash");
      try {
        const res = await apiRequest(`${API_BASE}/payments`, {
          method: "POST",
          showLoader: false,
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            shop_id: shopId,
            billing_month: ym,
            amount_received: total,
            datetime: dtVal,
            payment_mode: state.colPayMethod || "Cash",
            reference: "",
            client_ref: clientRef,
            manual_override: true,
            eb,
            gst,
            maint,
            rs: Math.round((rs + (cash_split || 0)) * 100) / 100,
            cash_split: cash_split || 0,
            prev,
          }),
        });
        returnedBill = res?.bill || null;
        window.cftSaving.done();
      } catch (apiErr) {
        window.cftSaving.fail();
        // Never keep a browser-only record: it would show as collected without reducing the balance.
        showToast(`Payment NOT saved: ${apiErr.message || "the server did not accept it."}`, "error");
        return;
      } finally {
        state.isSavingCollection = false;
      }

      if (returnedBill && returnedBill.id) {
        const idx = (state.bills || []).findIndex((b) => b.id === returnedBill.id);
        if (idx >= 0) {
          state.bills[idx] = returnedBill;
        } else {
          state.bills.push(returnedBill);
        }
      }

      state.isCollectionDirty = false;

      // Reset the form and show the new balance at once
      ["col-amount-received", "col-cat-rs", "col-cat-eb", "col-cat-gst", "col-cat-maint", "col-cat-cash", "col-cat-prev"].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.value = "";
      });
      updateCollectionLiveTotal();
      clearGpayScreenshot();
      closeModal("collection-record-modal");
      renderOverview();
      renderCollectionsPage();

      // Background sync with server
      quietly(() => Promise.all([loadBills({ showLoader: false }), loadMoneyLog()])).then(() => {
        renderOverview();
        renderCollectionsPage();
      });
    });

    document.getElementById("money-rows").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-money-view]");
      const entry = btn && getVisibleCollections().find((item) => item.id === btn.dataset.moneyView);
      if (entry) openCollectionDetailModal(entry);
    });

    document.getElementById("collection-detail-modal").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-money-delete]");
      const entry = btn && getVisibleCollections().find((item) => item.id === btn.dataset.moneyDelete);
      if (entry) deleteCollection(entry);
    });
  }

  async function deleteCollection(entry) {
    closeModal("collection-detail-modal");
    const ok = await confirmAction(
      `Delete the ${formatCurrency(entry.total)} collected from ${entry.shop_name} and take it off the bill? ${UNDO_HINT}`,
      "Delete collection",
      "Delete"
    );
    if (!ok) return;
    const row = document.querySelector(`[data-money-row="${CSS.escape(entry.id)}"]`);
    const { branch } = state;
    await deleteWithUndo({
      label: `${formatCurrency(entry.total)} from ${entry.shop_name}`,
      sources: [row],
      hide: { moneyLog: (log) => ({ ...log, items: log.items.filter((item) => item.id !== entry.id) }) },
      render: renderCollectionsPage,
      reload: loadMoneyLog,
      findBack: () => document.querySelector(`[data-money-row="${CSS.escape(entry.id)}"]`),
      request: () =>
        apiRequest(`${API_BASE}/payments/${encodeURIComponent(entry.id)}`, {
          method: "DELETE",
          branch,
          showLoader: false,
          isPendingDelete: true,
        }),
      onDeleted: async () => {
        await quietly(() => Promise.all([loadBills(), loadMoneyLog()]));
        renderOverview();
        renderCollectionsPage();
        showToast("Collection deleted and taken off the bill.");
      },
    });
  }

  // The rows on the screen (all pages), with the same search and filter.
  function exportMoneyLog() {
    const rows = getMoneyRows();
    if (rows.length === 0) {
      showToast("There are no collections to download.", "error");
      return;
    }
    // A leading = + - @ would run as a formula in Excel.
    const cell = (value) => `"${String(value ?? "").replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
    const lines = [
      ["Date", "Time", "Shop", "Shop number", "Paid for", "Paid by", "Collected by", "Amount"].map(cell).join(","),
      ...rows.map((row) =>
        [
          ...[row.day, row.day ? row.time : "", row.shop, row.shopNo, row.paidFor, row.paidHow, row.collector].map(cell),
          Number(row.amount || 0).toFixed(2),
        ].join(",")
      ),
    ];
    const url = URL.createObjectURL(new Blob(["\ufeff", lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `money-log-${state.moneyRange === "day" ? getMoneyDay() : state.billingMonth}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  document.addEventListener("DOMContentLoaded", async () => {
    initAuthAndAccessControls();
    initVacateNotices();
    initDashboardShopList();
    initBillList();
    initDashTip();
    initDashCharges();
    initShopPanel();
    initShopGraph();
    initThemeToggle();
    initMonthControls();
    initTabs();
    initModals();
    initGlobalConfirmModal();
    initExcelUpload();
    initExtraExcelUpload();
    initReportControls();
    initShopForm();
    initEbControls();
    initBillingControls();
    initCollectionsControls();
    initLiveEnquiries();

    if (!state.authToken) {
      showLoginView();
      return;
    }

    try {
      const me = await apiRequest("/api/auth/me");
      state.currentUser = me.user;
      state.permissions = me.permissions || {};
      state.allRolesPermissions = me.all_roles_permissions || {};
      await showAuthenticatedApp();
    } catch (err) {
      logoutUser();
    }
  });
})();
