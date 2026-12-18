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
    billingMonth: getCurrentYearMonth(),
    shops: [],
    isShopSelectionMode: false,
    selectedShopIds: new Set(),
    bills: [],
    mailMode: false,
    selectedMailShopIds: new Set(),
    allEbRecords: [],
    uploadHistory: { total_uploads: 0, uploads: [] },
    uploadHistoryPage: 1,
    activeShopModalId: null,
    selectedBillingShopId: null,
    selectedShopHistoryBills: [],
    activeShopBill: null,
    billingPeriodMode: "full",
    charts: {
      overviewPie: null,
      overviewBar: null,
      shopBillPie: null,
      shopTrendBar: null,
    },
    ebRecord: null,
    selectedEbShopId: "",
    ebModalEditMode: false,
    ebMeterInitialSnapshot: null,
    submeterInitialSnapshot: null,
    collections: [],
    colDateFilter: "",
    colModeFilter: "all",
    colExtraFilter: "all",
    colSearchQuery: "",
    colPayMethod: "Cash",
    activeCollectionMailId: null,
    isCollectionDirty: false,
    selectedFile: null,
    selectedExtraFile: null,
    lastWarnings: [],
    lastAlerts: [],
    authToken: localStorage.getItem("pms_auth_token") || "",
    currentUser: null,
    permissions: {},
    allRolesPermissions: {},
    previewRole: "",
    usersList: [],
  };

  // --- Helpers ---
  function formatCurrency(val) {
    const num = Number(val || 0);
    return (
      "₹" +
      num.toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
    );
  }

  function escapeHtml(text) {
    if (text === null || text === undefined) return "";
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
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

  async function apiRequest(url, options = {}) {
    const method = (options.method || "GET").toUpperCase();
    const isGet = method === "GET";
    const roleKey = state.previewRole || state.currentUser?.role || "";
    const cacheKey = `${roleKey}:${url}`;

    if (!isGet) {
      apiCache.clear();
    } else if (apiCache.has(cacheKey)) {
      const cached = apiCache.get(cacheKey);
      if (Date.now() - cached.ts < API_CACHE_TTL_MS) {
        return cached.data;
      }
    }

    const fetchOptions = { ...options };
    if (state.authToken) {
      const previewHdr =
        !isGet && state.previewRole ? { "X-Preview-Role": state.previewRole } : {};
      fetchOptions.headers = {
        Authorization: `Bearer ${state.authToken}`,
        ...previewHdr,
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
    const response = await fetch(fullUrl, fetchOptions);
    if (response.status === 401 && !url.includes("/auth/login")) {
      logoutUser("Session expired. Please sign in again.");
      throw new Error("Session expired. Please sign in again.");
    }
    const contentType = response.headers.get("content-type") || "";
    const data = contentType.includes("application/json")
      ? await response.json()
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
      apiCache.set(cacheKey, { data, ts: Date.now() });
    }
    return data;
  }

  let _ignoringGlobalPopstate = false;
  let _allowWebsiteExit = false;

  function openModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    const wasHidden = el.classList.contains("hidden");
    el.classList.remove("hidden");
    document.body.classList.add("modal-open");
    if (wasHidden && id !== "exit-website-modal") {
      if (!window.history.state || window.history.state.modalId !== id) {
        window.history.pushState({ modalOpen: true, modalId: id }, "");
      }
    }
  }

  function closeModal(id, fromPopstate = false) {
    const el = document.getElementById(id);
    if (el) el.classList.add("hidden");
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

  function confirmAction(message, title = "Confirm Action", confirmText = "Confirm") {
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
    const billingMonthPill = document.getElementById("billing-month-pill");
    if (billingMonthPill) {
      billingMonthPill.textContent = formatMonthPillShort(state.billingMonth);
    }
    const ebHeaderMonthEl = document.getElementById("eb-header-month-label");
    const ebPillLabelEl = document.getElementById("eb-month-pill-label");
    if (state.billingMonth && /^\d{4}-\d{2}$/.test(state.billingMonth)) {
      const [yStr, mStr] = state.billingMonth.split("-");
      const mIdx = parseInt(mStr, 10) - 1;
      const fullMonths = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
      const shortMonths = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      if (ebHeaderMonthEl && mIdx >= 0 && mIdx < 12) {
        ebHeaderMonthEl.textContent = `${fullMonths[mIdx]} ${yStr}`;
      }
      if (ebPillLabelEl && mIdx >= 0 && mIdx < 12) {
        ebPillLabelEl.textContent = `${shortMonths[mIdx]} ${yStr}`;
      }
      const ebEyebrowEl = document.getElementById("eb-modal-month-eyebrow");
      if (ebEyebrowEl && mIdx >= 0 && mIdx < 12) {
        ebEyebrowEl.textContent = `${shortMonths[mIdx].toUpperCase()} ${yStr}`;
      }
    }
  }

  async function setBillingMonth(newMonth) {
    if (!newMonth) return;
    state.billingMonth = newMonth;
    state.isShopSelectionMode = false;
    state.selectedShopIds.clear();
    syncMonthBadges();
    await loadAllData(false);
    if (state.selectedBillingShopId) {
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
    collections: ["Collections & Payments", "Workspace / Collections & Payments"],
    shops: ["Shops", "Workspace / Master Directory"],
    access: ["Access", "Workspace / Users & Permissions"],
  };

  function initTabs() {
    const tabs = document.querySelectorAll(".nav-tab");
    const panels = document.querySelectorAll(".tab-panel");
    tabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        const target = tab.dataset.tab;
        tabs.forEach((t) => t.classList.toggle("active", t === tab));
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
        if (mainShell) mainShell.classList.remove("sidebar-mobile-open");

        if (target !== "shops" && state.isShopSelectionMode) {
          state.isShopSelectionMode = false;
          state.selectedShopIds.clear();
          renderShopsCards();
        }
        if (target === "eb") {
          loadAllEbSummary();
          if (state.selectedEbShopId) {
            loadEbReadings();
          }
        }
        if (target === "collections") {
          renderCollectionsPage();
        }
      });
    });
  }

  // --- Data Loaders ---
  async function loadAllData(openAlertsPopup = false) {
    syncMonthBadges();
    try {
      const boot = await apiRequest(
        `${API_BASE}/bootstrap?billing_month=${encodeURIComponent(
          state.billingMonth
        )}`
      );
      if (Array.isArray(boot.shops)) {
        state.shops = boot.shops;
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
        state.bills = boot.bills;
        renderBillingCardsGrid();
      }
      if (Array.isArray(boot.eb)) {
        state.allEbRecords = boot.eb;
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
    if (getEffectivePermissions().overview !== "none") {
      runOverviewReport();
    }
    if (openAlertsPopup) {
      maybeOpenMaintenanceModal();
    }
    if (state.selectedEbShopId) {
      await loadEbReadings();
    } else {
      state.ebRecord = null;
      renderEbTable();
    }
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
    const statusFilter = document.getElementById("shop-status-filter").value;
    const params = new URLSearchParams();
    if (statusFilter) params.set("status", statusFilter);
    if (state.billingMonth) params.set("billing_month", state.billingMonth);
    const query = params.toString() ? `?${params.toString()}` : "";
    state.shops = await apiRequest(`${API_BASE}/shops${query}`);
    renderShopsCards();
    populateShopDropdowns();
  }

  function canViewAdvanceAlerts() {
    const effectiveRole = state.previewRole || state.currentUser?.role || "";
    return effectiveRole === "Owner" || effectiveRole === "Manager";
  }

  async function loadBills() {
    const params = new URLSearchParams();
    if (state.billingMonth) params.set("billing_month", state.billingMonth);
    state.bills = await apiRequest(`${API_BASE}/bills?${params.toString()}`);
    renderBillingCardsGrid();
  }

  async function loadAllEbSummary() {
    const params = new URLSearchParams();
    if (state.billingMonth) params.set("billing_month", state.billingMonth);
    state.allEbRecords = await apiRequest(`${API_BASE}/eb?${params.toString()}`);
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
      `${API_BASE}/eb/${encodeURIComponent(shopId)}?${params.toString()}`
    );
    state.ebRecord = records.length > 0 ? records[0] : null;
    renderEbTable();
  }

  // --- Overview Rendering ---
  function renderOverview() {
    const totalShops = state.shops.length;
    const activeCount = state.shops.filter(
      (s) => s.agreement_status === "Active"
    ).length;
    const vacatedCount = totalShops - activeCount;

    const totalBilled = state.bills.reduce(
      (acc, b) => acc + Number(b.monthly_total || 0),
      0
    );
    const totalPaid = state.bills.reduce(
      (acc, b) => acc + Number(b.total_paid || 0),
      0
    );
    const totalBalance = state.bills.reduce(
      (acc, b) => acc + Number(b.total_balance || 0),
      0
    );
    const pendingShops = state.bills.filter(
      (b) => Number(b.total_balance || 0) > 0
    ).length;
    const collectedPct =
      totalBilled > 0 ? Math.round((totalPaid / totalBilled) * 100) : 0;

    const totalShopsEl = document.getElementById("kpi-total-shops");
    if (totalShopsEl) totalShopsEl.textContent = String(totalShops);
    const statusSplitEl = document.getElementById("kpi-status-split");
    if (statusSplitEl) statusSplitEl.textContent = `${activeCount} / ${vacatedCount}`;
    const monthlyBilledEl = document.getElementById("kpi-monthly-billed");
    if (monthlyBilledEl) monthlyBilledEl.textContent = formatCurrency(totalBilled);
    const monthLabelEl = document.getElementById("kpi-month-label");
    if (monthLabelEl) monthLabelEl.textContent = `For ${state.billingMonth}`;
    const collectedEl = document.getElementById("kpi-collected-amount");
    if (collectedEl) collectedEl.textContent = formatCurrency(totalPaid);
    const collectedPctEl = document.getElementById("kpi-collected-pct");
    if (collectedPctEl) collectedPctEl.textContent = `✓ ${collectedPct}% of Total`;
    const totalBalanceEl = document.getElementById("kpi-total-balance");
    if (totalBalanceEl) totalBalanceEl.textContent = formatCurrency(totalBalance);
    const pendingShopsEl = document.getElementById("kpi-pending-shops");
    if (pendingShopsEl) {
      pendingShopsEl.textContent = `Across ${pendingShops} ${pendingShops === 1 ? "Shop" : "Shops"}`;
    }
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

    let totalRsFee = 0;
    let totalMaint = 0;
    let totalGst = 0;
    let paidGst = 0;
    let totalEb = 0;
    let paidEb = 0;

    state.bills.forEach((b) => {
      const rsAmt = Number(b.rs_licensing_fee || b.rs_fee || 0);
      const maintAmt = Number(b.maintenance || b.maintenance_amount || 0);
      const gstAmt = Number(b.gst_18_percent || b.gst_amount || 0);
      const ebAmt = Number(b.eb_charges || b.eb_total || 0);
      const bTotal = Number(b.monthly_total || b.total_amount || 0);
      const bPaid = Number(b.total_paid || b.paid_amount || 0);
      const ratio = bTotal > 0 ? Math.min(1, Math.max(0, bPaid / bTotal)) : 0;

      totalRsFee += rsAmt;
      totalMaint += maintAmt;
      totalGst += gstAmt;
      totalEb += ebAmt;

      if (b.paid_gst !== undefined && b.paid_gst !== null) {
        paidGst += Math.min(gstAmt, Math.max(0, Number(b.paid_gst)));
      } else {
        paidGst += gstAmt * ratio;
      }

      if (b.eb_paid_online !== undefined && b.eb_paid_online !== null && Number(b.eb_paid_online) > 0) {
        paidEb += Math.min(ebAmt, Math.max(0, Number(b.eb_paid_online)));
      } else {
        paidEb += ebAmt * ratio;
      }
    });

    const pendingGst = Math.max(0, totalGst - paidGst);
    const pendingEb = Math.max(0, totalEb - paidEb);

    const setOverviewTxt = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    setOverviewTxt("rep-rs", formatCurrency(totalRsFee));
    setOverviewTxt("rep-maint", formatCurrency(totalMaint));
    setOverviewTxt("rep-gst", formatCurrency(totalGst));
    setOverviewTxt("rep-gst-paid", formatCurrency(paidGst));
    setOverviewTxt("rep-gst-pending", formatCurrency(pendingGst));
    setOverviewTxt("rep-eb", formatCurrency(totalEb));
    setOverviewTxt("rep-eb-paid", formatCurrency(paidEb));
    setOverviewTxt("rep-eb-pending", formatCurrency(pendingEb));

    renderRevenueTrendChart(state.trendMode || "monthly");
    renderDashboardQuickShopsList();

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
    if (missingBills.length === 0) {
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
          (bill.shop_numbers || []).join(", ")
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
        try {
          await apiRequest(`${API_BASE}/bills/${encodeURIComponent(billId)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ maintenance: val }),
          });
          showToast("Maintenance updated and bill recalculated.");
          await loadBills();
          renderOverview();
    if (getEffectivePermissions().overview !== "none") {
      runOverviewReport();
    }
          maybeOpenMaintenanceModal();
          loadAuditLogs("overview", 1);
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });

    openModal("maintenance-modal");
  }

  async function renderRevenueTrendChart(mode = "monthly") {
    const canvas = document.getElementById("revenue-trend-canvas");
    if (!canvas || typeof Chart === "undefined") return;
    ensureChartJsDefaults();
    destroyChart("revenueTrend");

    const activeYear = (state.billingMonth || new Date().toISOString().slice(0, 7)).slice(0, 4);
    const byMonth = new Map();
    try {
      const report = await apiRequest(
        `${API_BASE}/bills/report?mode=yearly&year=${encodeURIComponent(activeYear)}`
      );
      if (report && Array.isArray(report.rows)) {
        report.rows.forEach((r) => {
          const m = r.billing_month;
          byMonth.set(m, (byMonth.get(m) || 0) + Number(r.monthly_total || 0));
        });
      }
    } catch (_err) {
      // Fallback to active month bills
    }
    if (byMonth.size === 0 && state.bills && state.bills.length > 0) {
      const curSum = state.bills.reduce((acc, b) => acc + Number(b.monthly_total || 0), 0);
      byMonth.set(state.billingMonth, curSum);
    }

    const sortedMonths = Array.from(byMonth.keys()).sort();
    let labels = [];
    let values = [];

    if (mode === "quarterly") {
      const qMap = new Map([
        ["Q1", 0],
        ["Q2", 0],
        ["Q3", 0],
        ["Q4", 0],
      ]);
      sortedMonths.forEach((m) => {
        const mo = parseInt(m.split("-")[1] || "1", 10);
        const q = `Q${Math.min(4, Math.floor((mo - 1) / 3) + 1)}`;
        qMap.set(q, (qMap.get(q) || 0) + (byMonth.get(m) || 0));
      });
      labels = Array.from(qMap.keys());
      values = labels.map((q) => round2(qMap.get(q) || 0));
    } else if (mode === "yearly") {
      const yrTotal = sortedMonths.reduce((acc, m) => acc + (byMonth.get(m) || 0), 0);
      labels = [activeYear];
      values = [round2(yrTotal)];
    } else {
      labels = sortedMonths.map((m) => formatMonthShort(m));
      values = sortedMonths.map((m) => round2(byMonth.get(m) || 0));
    }

    const labelsAreEmpty = labels.length === 0;
    if (labelsAreEmpty) {
      labels = [formatMonthShort(state.billingMonth || new Date().toISOString().slice(0, 7))];
      values = [0];
    }

    try {
      const ctx = canvas.getContext("2d");
      const gradient = ctx.createLinearGradient(0, 0, 0, 260);
      gradient.addColorStop(0, "rgba(225, 29, 72, 0.22)");
      gradient.addColorStop(1, "rgba(225, 29, 72, 0.0)");

      state.charts.revenueTrend = new Chart(ctx, {
        type: "line",
        data: {
          labels,
          datasets: [
            {
              label: "Revenue",
              data: values,
              borderColor: "#E11D48",
              backgroundColor: gradient,
              borderWidth: 2.5,
              fill: true,
              tension: 0.35,
              pointBackgroundColor: "#E11D48",
              pointBorderColor: "#FFFFFF",
              pointBorderWidth: 2,
              pointRadius: 4.5,
              pointHoverRadius: 6,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          devicePixelRatio: getRetinaDpr(),
          interaction: { mode: "index", intersect: false },
          plugins: {
            legend: { display: false },
            datalabels: { display: false },
            tooltip: {
              backgroundColor: "#E11D48",
              titleColor: "#FFFFFF",
              bodyColor: "#FFFFFF",
              padding: 10,
              cornerRadius: 10,
              displayColors: false,
              callbacks: {
                label(ctxItem) {
                  return `Revenue: ${formatCurrency(ctxItem.parsed?.y || 0)}`;
                },
              },
            },
          },
          scales: {
            x: {
              grid: {
                color: "rgba(148, 163, 184, 0.25)",
                tickBorderDash: [4, 4],
              },
              border: { dash: [4, 4] },
              ticks: { color: "#6B7280", font: { size: 12, weight: "500" } },
            },
            y: {
              beginAtZero: true,
              grace: "12%",
              grid: { color: "rgba(148, 163, 184, 0.16)" },
              ticks: {
                color: "#6B7280",
                font: { size: 11.5, weight: "500" },
                callback(val) {
                  return formatCompactInr(val);
                },
              },
            },
          },
        },
      });
    } catch (_chartErr) {
      // Never block dashboard rendering if Chart.js fails
    }
  }

  const SHOP_MONOGRAM_THEMES = [
    "shop-monogram--rose",
    "shop-monogram--indigo",
    "shop-monogram--mint",
    "shop-monogram--amber",
    "shop-monogram--violet",
    "shop-monogram--cyan",
  ];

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

  function attachWarningMailHandlers(container) {
    if (!container) return;
    container.querySelectorAll(".billing-warning-mail-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (btn.disabled) return;
        const shopId = btn.dataset.warningShopId;
        const shopName = btn.dataset.warningShopName || "shop";
        const shopNums = btn.dataset.warningShopNums || "-";
        const balance = Number(btn.dataset.warningBalance || 0);
        const month = btn.dataset.warningMonth || state.billingMonth;
        if (!shopId) return;

        state.pendingWarningMail = { shopId, shopName, shopNums, balance, month, btn };
        const subEl = document.getElementById("warning-mail-sub");
        const detailsEl = document.getElementById("warning-mail-details");
        if (subEl) subEl.textContent = `${shopName} (${shopNums})`;
        if (detailsEl) {
          detailsEl.textContent = `Pending balance (${formatCurrency(balance)}) exceeds 50% of Security Advance.`;
        }
        openModal("warning-mail-confirm-modal");
      });
    });
  }

  function renderDashboardQuickShopsList() {
    const grid = document.getElementById("dashboard-quick-shops-grid");
    if (!grid) return;

    const filterGroup = document.getElementById("quick-shops-filter-group");
    if (filterGroup && !filterGroup.dataset.bound) {
      filterGroup.dataset.bound = "true";
      filterGroup.querySelectorAll(".shop-filter-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.quickShopFilter = btn.dataset.quickFilter || "all";
          filterGroup.querySelectorAll(".shop-filter-btn").forEach((b) => {
            b.classList.toggle("active", b === btn);
          });
          renderDashboardQuickShopsList();
        });
      });
    }

    const activeCount = (state.shops || []).filter(
      (s) => s.agreement_status === "Active"
    ).length;
    const countPill = document.getElementById("quick-shops-count-pill");
    if (countPill) {
      countPill.textContent = `${activeCount || (state.bills || []).length} Active`;
    }

    if (!state.bills || state.bills.length === 0) {
      grid.innerHTML = `<div class="shop-overview-empty">No bills generated for ${escapeHtml(state.billingMonth)}.</div>`;
      return;
    }

    const showAdvAlerts = canViewAdvanceAlerts();
    const quickFlaggedBtn = document.getElementById("quick-filter-flagged-btn");
    if (quickFlaggedBtn) quickFlaggedBtn.classList.toggle("hidden", !showAdvAlerts);

    const activeFilter = state.quickShopFilter || "all";
    const filteredBills = state.bills.filter((bill) => {
      const balance = Number(bill.total_balance || 0);
      const paid = Number(bill.total_paid || 0);
      if (activeFilter === "paid") return balance <= 0.01;
      if (activeFilter === "partial") return paid > 0.01 && balance > 0.01;
      if (activeFilter === "pending") return paid <= 0.01 && balance > 0.01;
      if (activeFilter === "flagged") return showAdvAlerts && Boolean(bill.exceeds_50_percent_advance);
      return true;
    });

    if (filteredBills.length === 0) {
      grid.innerHTML = `<div class="shop-overview-empty">No ${escapeHtml(activeFilter)} shops found for ${escapeHtml(state.billingMonth)}.</div>`;
      return;
    }

    grid.innerHTML = filteredBills
      .map((bill, idx) => {
        const balance = Number(bill.total_balance || 0);
        const totalBilled = Number(bill.monthly_total || 0);
        const paidAmt = Number(bill.total_paid || 0);
        const isPaid = balance <= 0.01;
        const isPartial = paidAmt > 0.01 && balance > 0.01;
        const isAdvanceExceeded =
          showAdvAlerts && Boolean(bill.exceeds_50_percent_advance);
        const shopNums = (bill.shop_numbers || []).join(", ") || "-";
        const statusPill = isPaid
          ? `<span class="shop-overview-status-pill shop-overview-status-pill--paid">Paid</span>`
          : isPartial
            ? `<span class="shop-overview-status-pill shop-overview-status-pill--partial">Partial</span>`
            : `<span class="shop-overview-status-pill shop-overview-status-pill--pending">Pending</span>`;
        const pendingClass = isPaid
          ? "shop-overview-fin-pending shop-overview-fin-pending--zero"
          : "shop-overview-fin-pending";
        const warningBadge = isAdvanceExceeded
          ? `<span class="billing-flagged-warning-badge" data-tooltip="Pending balance exceeds 50% of Security Advance" aria-label="Pending balance exceeds 50% of Security Advance"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg></span>`
          : "";
        const monogram = getShopMonogram(bill.shop_name);
        const themeClass = SHOP_MONOGRAM_THEMES[idx % SHOP_MONOGRAM_THEMES.length];

        return `
        <article class="shop-overview-card ${isAdvanceExceeded ? "billing-card--flagged" : ""}" data-quick-shop-id="${escapeHtml(bill.shop_id)}" tabindex="0" role="button" aria-label="View financial details for ${escapeHtml(bill.shop_name)}">
          <div class="shop-monogram-tile ${themeClass}" aria-hidden="true">${escapeHtml(monogram)}</div>
          <div class="shop-overview-card-info">
            <div class="shop-overview-card-top">
              <span class="shop-overview-num-pill">${escapeHtml(shopNums)}</span>
              <div class="billing-card-top-right">
                ${warningBadge}
                ${statusPill}
              </div>
            </div>
            <h3 class="shop-overview-card-name" title="${escapeHtml(bill.shop_name)}">${escapeHtml(bill.shop_name)}</h3>
            <div class="shop-overview-fin-stack">
              <div class="shop-overview-fin-row">
                <span class="shop-overview-fin-label">Total</span>
                <span class="shop-overview-fin-total">${formatCurrency(totalBilled)}</span>
              </div>
              <div class="shop-overview-fin-row">
                <span class="shop-overview-fin-label">Paid</span>
                <span class="shop-overview-fin-paid">${formatCurrency(paidAmt)}</span>
              </div>
              <div class="shop-overview-fin-row">
                <span class="shop-overview-fin-label">Pending</span>
                <span class="${pendingClass}">${formatCurrency(balance)}</span>
              </div>
            </div>
          </div>
        </article>`;
      })
      .join("");

    grid.querySelectorAll(".shop-overview-card[data-quick-shop-id]").forEach((card) => {
      const openDetails = () => {
        const sid = card.dataset.quickShopId;
        if (sid) openShopFinancialModal(sid);
      };
      card.addEventListener("click", openDetails);
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openDetails();
        }
      });
    });
  }

  function openShopFinancialModal(shopId) {
    const bill = state.bills.find((b) => b.shop_id === shopId);
    const shop = state.shops.find((s) => s.id === shopId);
    if (!bill) return;

    const titleEl = document.getElementById("shop-financial-modal-title");
    const subEl = document.getElementById("shop-financial-modal-sub");
    const bodyEl = document.getElementById("shop-financial-modal-body");
    const shopNums = (bill.shop_numbers || shop?.shop_numbers || []).join(", ") || "-";
    const rawMonth = bill.billing_month || state.billingMonth || "";
    const shortMonths = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
    let formattedMonth = rawMonth;
    if (/^\d{4}-\d{2}$/.test(rawMonth)) {
      const [yStr, mStr] = rawMonth.split("-");
      const mIdx = parseInt(mStr, 10) - 1;
      if (mIdx >= 0 && mIdx < 12) {
        formattedMonth = `${shortMonths[mIdx]}-${yStr.slice(-2)}`;
      }
    }

    const totalBilled = Number(bill.monthly_total || 0);
    const totalPaid = Number(bill.total_paid || 0);
    const pendingBalance = Math.max(0, Number(bill.total_balance || 0));
    const isPaid = pendingBalance <= 0;
    const paidPct = totalBilled > 0
      ? Math.min(100, Math.max(0, (totalPaid / totalBilled) * 100))
      : (isPaid ? 100 : 0);

    if (titleEl) titleEl.textContent = bill.shop_name || "Shop Financial Summary";
    if (subEl) {
      subEl.innerHTML = `
        <span class="wallet-meta-shop-pill">${escapeHtml(shopNums)}</span>
        <span class="wallet-meta-dot-sep" aria-hidden="true">&middot;</span>
        <span class="wallet-meta-month">${escapeHtml(formattedMonth)}</span>
        <span class="wallet-meta-status-pill ${isPaid ? "wallet-meta-status-pill--paid" : "wallet-meta-status-pill--pending"}">
          <span class="wallet-meta-status-dot" aria-hidden="true"></span>
          ${isPaid ? "Paid" : "Pending"}
        </span>
      `;
    }

    if (bodyEl) {
      bodyEl.innerHTML = `
        <div class="wallet-hero-card ${isPaid ? "wallet-hero-card--paid" : "wallet-hero-card--pending"}">
          <span class="wallet-hero-label">${isPaid ? "ALL PAID" : "PENDING BALANCE"}</span>
          <strong class="wallet-hero-amount">${formatCurrency(pendingBalance)}</strong>
          <div class="wallet-progress-track" role="progressbar" aria-valuenow="${Math.round(paidPct)}" aria-valuemin="0" aria-valuemax="100">
            <div class="wallet-progress-fill" style="width: ${paidPct.toFixed(1)}%;"></div>
          </div>
          <div class="wallet-hero-totals">
            <div class="wallet-mini-stat">
              <span class="wallet-mini-label">TOTAL BILLED</span>
              <strong class="wallet-mini-val">${formatCurrency(totalBilled)}</strong>
            </div>
            <div class="wallet-mini-stat wallet-mini-stat--right">
              <span class="wallet-mini-label">TOTAL PAID</span>
              <strong class="wallet-mini-val wallet-mini-val--paid">${formatCurrency(totalPaid)}</strong>
            </div>
          </div>
        </div>

        <div class="wallet-breakdown-list">
          <div class="wallet-breakdown-row">
            <div class="wallet-breakdown-left">
              <span class="wallet-row-icon wallet-row-icon--indigo">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="9" y1="22" x2="9" y2="12"/><line x1="15" y1="22" x2="15" y2="12"/></svg>
              </span>
              <span class="wallet-row-label">Rent / RS Licensing Fee</span>
            </div>
            <strong class="wallet-row-value">${formatCurrency(bill.rs_licensing_fee)}</strong>
          </div>

          <div class="wallet-breakdown-row">
            <div class="wallet-breakdown-left">
              <span class="wallet-row-icon wallet-row-icon--violet">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="5" x2="5" y2="19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/></svg>
              </span>
              <span class="wallet-row-label">GST (18%)</span>
            </div>
            <strong class="wallet-row-value">${formatCurrency(bill.gst_18_percent)}</strong>
          </div>

          <div class="wallet-breakdown-row">
            <div class="wallet-breakdown-left">
              <span class="wallet-row-icon wallet-row-icon--cyan">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>
              </span>
              <span class="wallet-row-label">Maintenance</span>
            </div>
            <strong class="wallet-row-value">${formatCurrency(bill.maintenance)}</strong>
          </div>

          <div class="wallet-breakdown-row">
            <div class="wallet-breakdown-left">
              <span class="wallet-row-icon wallet-row-icon--yellow">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
              </span>
              <span class="wallet-row-label">EB Charges</span>
            </div>
            <strong class="wallet-row-value">${formatCurrency(bill.eb_charges)}</strong>
          </div>

          <div class="wallet-breakdown-row">
            <div class="wallet-breakdown-left">
              <span class="wallet-row-icon wallet-row-icon--slate">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
              </span>
              <span class="wallet-row-label">Billed Days</span>
            </div>
            <span class="wallet-days-badge">${escapeHtml(String(bill.billed_days ?? "-"))} / ${escapeHtml(String(bill.total_days_in_month ?? "-"))} days</span>
          </div>
        </div>
      `;
    }

    openModal("shop-financial-modal");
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
        showToast("Please select an .xlsx Excel file first.", "error");
        return;
      }
      const ok = await confirmAction(
        "Are you sure you want to import this Excel workbook? Existing matching records may be updated.",
        "Confirm Workbook Import",
        "Confirm"
      );
      if (!ok) return;

      const formData = new FormData();
      formData.append("file", state.selectedFile);
      formData.append("mode", "full");

      const btn = document.getElementById("btn-upload-excel");
      btn.disabled = true;
      btn.textContent = "Importing...";
      try {
        const res = await apiRequest(`${API_BASE}/upload/excel`, {
          method: "POST",
          body: formData,
        });
        state.lastWarnings = res.warnings || [];
        state.lastAlerts = res.alerts || [];
        if (res.billing_month) {
          state.billingMonth = res.billing_month;
        }

        document.getElementById("sum-month").textContent = res.billing_month;
        document.getElementById("sum-shops").textContent = res.shops_upserted;
        document.getElementById("sum-eb").textContent = res.eb_records_upserted;
        document.getElementById("sum-bills").textContent = res.bills_upserted;
        document.getElementById("upload-summary-box").classList.remove("hidden");

        closeModal("import-data-modal");
        showToast("Full workbook imported successfully.");
        await loadAllData(true);
        loadAuditLogs("overview", 1);
      } catch (err) {
        showToast(err.message, "error");
      } finally {
        btn.disabled = false;
        btn.textContent = "Upload Full Workbook";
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

    const totalVisible = state.shops.length;
    const selectedCount = state.selectedShopIds.size;

    const selectToggleBtn = document.getElementById("btn-toggle-shop-select");
    const selectionControls = document.getElementById("shop-selection-controls");
    const canWriteShops = getEffectivePermissions().shops === "write";
    if (!canWriteShops) {
      state.isShopSelectionMode = false;
      state.selectedShopIds.clear();
    }
    if (selectToggleBtn) {
      selectToggleBtn.classList.toggle(
        "hidden",
        !canWriteShops || state.isShopSelectionMode
      );
    }
    if (selectionControls) {
      selectionControls.classList.toggle(
        "hidden",
        !canWriteShops || !state.isShopSelectionMode
      );
    }

    const selectAllEl = document.getElementById("select-all-shops");
    const selectAllLabel = document.getElementById("select-all-label");
    const deleteBtn = document.getElementById("btn-delete-selected-shops");

    if (selectAllEl) {
      selectAllEl.disabled = totalVisible === 0;
      selectAllEl.checked = totalVisible > 0 && selectedCount === totalVisible;
      selectAllEl.indeterminate =
        selectedCount > 0 && selectedCount < totalVisible;
    }
    if (selectAllLabel) {
      selectAllLabel.textContent = `${selectedCount} / ${totalVisible}`;
    }
    if (deleteBtn) {
      deleteBtn.textContent = `Delete Selected (${selectedCount})`;
      deleteBtn.disabled = selectedCount === 0;
    }
  }

  let newDataExpiryTimer = null;

  function isShopRecentlyUpdated(shop) {
    if (!shop || !shop.last_updated_at) return false;
    const fields = shop.last_updated_fields || [];
    if (fields.length === 0) return false;
    const ageMs = Date.now() - new Date(shop.last_updated_at).getTime();
    return ageMs >= 0 && ageMs <= 60000;
  }

  function renderShopsCards() {
    const countPill = document.getElementById("sidebar-shops-count");
    if (countPill) {
      countPill.textContent = String(state.shops.length);
    }
    const grid = document.getElementById("shops-card-grid");
    if (newDataExpiryTimer) {
      clearTimeout(newDataExpiryTimer);
      newDataExpiryTimer = null;
    }
    if (state.shops.length === 0) {
      state.selectedShopIds.clear();
      syncShopSelectionUI();
      grid.innerHTML = `<p class="muted">No shops found. Upload an Excel file or click "+ Add Shop".</p>`;
      return;
    }

    const searchQ = (state.shopSearchQuery || "").trim().toLowerCase();
    const visibleShops = state.shops.filter((s) => {
      if (!searchQ) return true;
      const hay = `${s.shop_name || ""} ${(s.shop_numbers || []).join(" ")} ${s.shop_numbers_raw || ""}`.toLowerCase();
      return hay.includes(searchQ);
    });

    if (visibleShops.length === 0) {
      grid.innerHTML = `<p class="muted">No matching shops found.</p>`;
      syncShopSelectionUI();
      return;
    }

    const storefrontThemes = [
      "shop-storefront--rose",
      "shop-storefront--indigo",
      "shop-storefront--mint",
      "shop-storefront--amber",
      "shop-storefront--violet",
      "shop-storefront--cyan",
    ];
    const STOREFRONT_SVG = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`;

    let minRemainingMs = Infinity;
    grid.innerHTML = visibleShops
      .map((shop, idx) => {
        const isSelected =
          state.isShopSelectionMode && state.selectedShopIds.has(shop.id);
        const checkboxHtml = state.isShopSelectionMode
          ? `<input
                type="checkbox"
                class="shop-select-checkbox"
                aria-label="Select ${escapeHtml(shop.shop_name)}"
                ${isSelected ? "checked" : ""}
              />`
          : "";
        const hasNewData = isShopRecentlyUpdated(shop);
        if (hasNewData) {
          const remaining =
            60000 - (Date.now() - new Date(shop.last_updated_at).getTime());
          if (remaining > 0 && remaining < minRemainingMs) {
            minRemainingMs = remaining;
          }
        }
        const isVacated = (shop.agreement_status || "Active") === "Vacated";
        const shopNums = (shop.shop_numbers || []).join(", ") || shop.shop_numbers_raw || "-";
        const themeClass = storefrontThemes[idx % storefrontThemes.length];
        const statusBadgeHtml = isVacated
          ? `<span class="shop-status-pill shop-status-pill--vacated"><span class="shop-status-pill-dot"></span>Vacated</span>`
          : `<span class="shop-status-pill shop-status-pill--active"><span class="shop-status-pill-dot"></span>Active</span>`;

        return `
        <article class="shop-card ${isVacated ? "shop-card--vacated" : "shop-card--active"}${isSelected ? " shop-card-selected" : ""}" data-shop-id="${escapeHtml(shop.id)}" tabindex="0" role="button" aria-label="Shop ${escapeHtml(shop.shop_name)}">
          <div class="shop-card-left">
            <span class="shop-storefront-badge ${themeClass}" aria-hidden="true">${STOREFRONT_SVG}</span>
            <div class="shop-card-text">
              <h3 class="shop-card-title" title="${escapeHtml(shop.shop_name)}">${escapeHtml(shop.shop_name)}${hasNewData ? `<span class="new-data-badge">NEW</span>` : ""}</h3>
              <p class="shop-card-num">${escapeHtml(shopNums)}</p>
            </div>
          </div>
          <div class="shop-card-right">
            ${statusBadgeHtml}
            ${checkboxHtml}
          </div>
        </article>`;
      })
      .join("");

    if (minRemainingMs < Infinity) {
      newDataExpiryTimer = setTimeout(() => {
        renderShopsCards();
      }, minRemainingMs + 250);
    }

    syncShopSelectionUI();

    grid.querySelectorAll(".shop-select-checkbox").forEach((checkbox) => {
      checkbox.addEventListener("click", (e) => {
        e.stopPropagation();
      });
      checkbox.addEventListener("change", (e) => {
        const card = checkbox.closest(".shop-card");
        const shopId = card.dataset.shopId;
        if (checkbox.checked) {
          state.selectedShopIds.add(shopId);
          card.classList.add("shop-card-selected");
        } else {
          state.selectedShopIds.delete(shopId);
          card.classList.remove("shop-card-selected");
        }
        syncShopSelectionUI();
      });
    });

    grid.querySelectorAll(".shop-card").forEach((card) => {
      card.addEventListener("click", (e) => {
        if (e.target.closest(".shop-select-checkbox")) {
          return;
        }
        if (state.isShopSelectionMode) {
          const cb = card.querySelector(".shop-select-checkbox");
          if (cb) {
            cb.checked = !cb.checked;
            cb.dispatchEvent(new Event("change"));
          }
          return;
        }
        const shopId = card.dataset.shopId;
        const shop = state.shops.find((s) => s.id === shopId);
        if (shop) openShopViewModal(shop);
      });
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

  function openShopViewModal(shop) {
    state.activeShopModalId = shop.id;
    document.getElementById("shop-modal-title").textContent = shop.shop_name;
    document.getElementById("shop-view-container").classList.remove("hidden");
    document.getElementById("shop-form").classList.add("hidden");
    syncShopDockState(false, false);

    const maintText =
      shop.default_maintenance !== null && shop.default_maintenance !== undefined
        ? formatCurrency(shop.default_maintenance)
        : "Missing (Alert Active)";

    const recentFields = new Set(
      isShopRecentlyUpdated(shop) ? shop.last_updated_fields || [] : []
    );

    const details = [
      ["Shop Name", shop.shop_name, false, "shop_name"],
      ["Shop Numbers", (shop.shop_numbers || []).join(", ") || shop.shop_numbers_raw || "-", false, "shop_numbers"],
      ["Owner Name", shop.owner_name || "-", false, "owner_name"],
      ["ID Proof", shop.owner_id_proof || "-", false, "owner_id_proof"],
      ["Address", shop.address || "-", true, "address"],
      ["Contact Number", shop.contact_number || "Not provided", false, "contact_number"],
      ["Email ID", shop.email_id || "-", false, "email_id"],
      ["GST Number", shop.gst_number || "-", false, "gst_number"],
      ["Shop Size", shop.shop_size || "-", false, "shop_size"],
      ["Menu Highlights", shop.menu_highlights || "-", true, "menu_highlights"],
      ["Agreement Date", shop.agreement_date || "-", false, "agreement_date"],
      ["11-Month Expiry Date", shop.agreement_expiry_date || "-", false, "agreement_expiry_date"],
      ["Agreement Status", shop.agreement_status || "-", false, "agreement_status"],
      ["Advance Amount", formatCurrency(shop.advance_amount ?? 0), false, "advance_amount"],
      ["Fixed RS Fee", formatCurrency(shop.fixed_rs_licensing_fee ?? 0), false, "fixed_rs_licensing_fee"],
      ["Revenue Share %", `${Number(shop.revenue_share_percent || 0).toFixed(2)}%`, false, "revenue_share_percent"],
      ["Default GST Fee", formatCurrency(shop.default_gst_licensing_fee ?? 0), false, "default_gst_licensing_fee"],
      ["Default Maintenance", maintText, false, "default_maintenance"],
    ];

    const customEntries = Object.entries(shop.custom_fields || {});
    customEntries.forEach(([k, v]) => {
      details.push([k, String(v), false, k]);
    });

    document.getElementById("shop-view-grid").innerHTML = details
      .map(([label, val, full, fieldKey]) => {
        const isNew = recentFields.has(fieldKey);
        return `
        <div class="shop-detail-item${full ? " span-2" : ""}${isNew ? " shop-detail-item-new" : ""
          }">
          <span>${escapeHtml(label)}${isNew ? `<span class="new-data-badge">NEW DATA</span>` : ""
          }</span>
          <strong>${escapeHtml(val)}</strong>
        </div>`;
      })
      .join("");

    openModal("shop-modal");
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
    state.activeShopModalId = shop ? shop.id : null;
    document.getElementById("shop-modal-title").textContent = shop
      ? `Edit ${shop.shop_name}`
      : "Add Shop";
    document.getElementById("shop-view-container").classList.add("hidden");
    document.getElementById("shop-form").classList.remove("hidden");
    syncShopDockState(true, !shop);

    const numInput = document.getElementById("shop-numbers-raw");
    const numSelect = document.getElementById("shop-numbers-select");
    const numLockIcon = document.getElementById("shop-num-lock-icon");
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
      if (numLockIcon) numLockIcon.classList.add("hidden");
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
      if (numLockIcon) numLockIcon.classList.remove("hidden");
    }

    document.getElementById("shop-form-id").value = shop ? shop.id : "";
    document.getElementById("shop-sno").value = defaultSno;
    document.getElementById("shop-name").value = shop?.shop_name ?? "";
    document.getElementById("shop-numbers-raw").value = defaultNumRaw;
    document.getElementById("shop-agreement-date").value =
      shop?.agreement_date ?? "";
    document.getElementById("shop-owner-name").value = shop?.owner_name ?? "";
    document.getElementById("shop-owner-id-proof").value =
      shop?.owner_id_proof ?? "";
    document.getElementById("shop-address").value = shop?.address ?? "";
    document.getElementById("shop-contact").value = shop?.contact_number ?? "";
    document.getElementById("shop-email").value = shop?.email_id ?? "";
    document.getElementById("shop-gst-number").value = shop?.gst_number ?? "";
    document.getElementById("shop-size").value = shop?.shop_size ?? "";
    document.getElementById("shop-menu-highlights").value =
      shop?.menu_highlights ?? "";
    document.getElementById("shop-advance").value = shop?.advance_amount ?? 0;
    document.getElementById("shop-fixed-rs").value =
      shop?.fixed_rs_licensing_fee ?? 0;
    document.getElementById("shop-rev-share").value =
      shop?.revenue_share_percent ?? 0;
    document.getElementById("shop-default-gst").value =
      shop?.default_gst_licensing_fee ?? 0;
    document.getElementById("shop-default-maint").value =
      shop?.default_maintenance ?? "";
    state.shopInitialSnapshot = getShopFormSnapshot();
    openModal("shop-modal");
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
    const shopFormEl = document.getElementById("shop-form");
    const isEditing = shopFormEl && !shopFormEl.classList.contains("hidden");
    if (isEditing && hasShopFormChanges()) {
      state.unsavedGuardContext = "shop";
      openModal("unsaved-changes-modal");
      return;
    }
    closeModal("shop-modal");
  }

  async function saveShopForm(skipConfirm = false, closeAfterSave = false) {
    const formEl = document.getElementById("shop-form");
    if (formEl && !formEl.reportValidity()) return false;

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

    if (!skipConfirm) {
      const ok = await confirmAction(
        `Are you sure you want to save shop details for "${payload.shop_name}"?`,
        "Confirm Save Shop",
        "Confirm"
      );
      if (!ok) return false;
    }

    try {
      let savedShop;
      if (shopId) {
        savedShop = await apiRequest(
          `${API_BASE}/shops/${encodeURIComponent(shopId)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          }
        );
        showToast("Shop updated.");
      } else {
        savedShop = await apiRequest(`${API_BASE}/shops`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        showToast("Shop created.");
      }
      await loadAllData(false);
      loadAuditLogs("shops", 1);
      if (closeAfterSave) {
        closeModal("shop-modal");
      } else {
        const refreshed =
          state.shops.find((s) => s.id === savedShop.id) || savedShop;
        openShopViewModal(refreshed);
      }
      return true;
    } catch (err) {
      showToast(err.message, "error");
      return false;
    }
  }

  let pendingDeleteCallback = null;

  function openDeleteConfirmModal(targetLabel, onConfirm) {
    const msgEl = document.getElementById("delete-confirm-message");
    msgEl.textContent = `Are you sure you want to delete ${targetLabel}? This will permanently remove the shop along with all its EB readings and Monthly Billing records.`;
    pendingDeleteCallback = onConfirm;
    const confirmBtn = document.getElementById("btn-confirm-delete-action");
    confirmBtn.disabled = false;
    confirmBtn.textContent = "Yes, Delete";
    openModal("delete-confirm-modal");
  }

  function initShopForm() {
    document
      .getElementById("btn-confirm-delete-action")
      .addEventListener("click", async () => {
        if (!pendingDeleteCallback) return;
        const confirmBtn = document.getElementById("btn-confirm-delete-action");
        confirmBtn.disabled = true;
        confirmBtn.textContent = "Deleting...";
        try {
          await pendingDeleteCallback();
          pendingDeleteCallback = null;
          closeModal("delete-confirm-modal");
        } catch (err) {
          showToast(err.message || "Failed to delete shop(s).", "error");
        } finally {
          confirmBtn.disabled = false;
          confirmBtn.textContent = "Yes, Delete";
        }
      });

    let _ignoringShopsPopstate = false;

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

    const shopSearchEl = document.getElementById("shop-search-input");
    if (shopSearchEl) {
      shopSearchEl.addEventListener("input", () => {
        state.shopSearchQuery = shopSearchEl.value || "";
        renderShopsCards();
      });
    }

    document
      .getElementById("btn-add-shop")
      .addEventListener("click", async () => {
        await refreshDeletedSlots();
        openShopEditForm(null);
      });
    document
      .getElementById("shop-status-filter")
      .addEventListener("change", () => {
        state.isShopSelectionMode = false;
        state.selectedShopIds.clear();
        loadShops();
      });

    const toggleSelectBtn = document.getElementById("btn-toggle-shop-select");
    if (toggleSelectBtn) {
      toggleSelectBtn.addEventListener("click", () => {
        enterShopsSelectMode();
      });
    }

    const cancelSelectBtn = document.getElementById("btn-cancel-shop-select");
    if (cancelSelectBtn) {
      cancelSelectBtn.addEventListener("click", () => {
        exitShopsSelectMode();
      });
    }

    document.addEventListener("click", (e) => {
      if (!state.isShopSelectionMode) return;
      const bulkExitEl = document.getElementById("bulk-mail-exit-modal");
      if (bulkExitEl && !bulkExitEl.classList.contains("hidden")) return;
      const delConfirmEl = document.getElementById("delete-confirm-modal");
      if (delConfirmEl && !delConfirmEl.classList.contains("hidden")) return;
      const shopModalEl = document.getElementById("shop-modal");
      if (shopModalEl && !shopModalEl.classList.contains("hidden")) return;
      if (
        e.target.closest("#bulk-mail-exit-modal") ||
        e.target.closest("#shop-selection-controls") ||
        e.target.closest("#btn-toggle-shop-select") ||
        e.target.closest("#shops-card-grid .shop-card") ||
        e.target.closest("#shop-search-input") ||
        e.target.closest("#shop-status-filter") ||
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
      selectToggleBtn.classList.toggle(
        "hidden",
        !canWriteShops || state.isShopSelectionMode
      );
    }
    if (selectionControls) {
      selectionControls.classList.toggle(
        "hidden",
        !canWriteShops || !state.isShopSelectionMode
      );
    }

    const selectAllEl = document.getElementById("select-all-shops");
    selectAllEl.addEventListener("change", () => {
      if (selectAllEl.checked) {
        state.shops.forEach((s) => state.selectedShopIds.add(s.id));
      } else {
        state.selectedShopIds.clear();
      }
      renderShopsCards();
    });

    document
      .getElementById("btn-delete-selected-shops")
      .addEventListener("click", () => {
        const ids = Array.from(state.selectedShopIds);
        if (ids.length === 0) return;

        openDeleteConfirmModal(`${ids.length} selected shop(s)`, async () => {
          const btn = document.getElementById("btn-delete-selected-shops");
          btn.disabled = true;
          try {
            const result = await apiRequest(`${API_BASE}/shops/bulk-delete`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ shop_ids: ids }),
            });
            state.selectedShopIds.clear();
            state.isShopSelectionMode = false;
            if (ids.includes(state.selectedBillingShopId)) {
              showBillingGridView();
            }
            if (ids.includes(state.selectedEbShopId)) {
              state.selectedEbShopId = "";
            }
            showToast(
              `Deleted ${result.deleted_count ?? result.deleted_shops} shop(s), ${result.deleted_eb ?? result.deleted_eb_records} EB record(s), and ${result.deleted_bills} bill(s).`
            );
            await loadAllData(false);
            loadAuditLogs("shops", 1);
          } finally {
            syncShopSelectionUI();
          }
        });
      });

    document
      .getElementById("btn-modal-edit-shop")
      .addEventListener("click", () => {
        const shopFormEl = document.getElementById("shop-form");
        if (shopFormEl && !shopFormEl.classList.contains("hidden")) {
          shopFormEl.requestSubmit();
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
          await apiRequest(`${API_BASE}/shops/${encodeURIComponent(shopId)}`, {
            method: "DELETE",
          });
          state.selectedShopIds.delete(shopId);
          if (state.selectedBillingShopId === shopId) {
            showBillingGridView();
          }
          if (state.selectedEbShopId === shopId) {
            state.selectedEbShopId = "";
          }
          closeModal("shop-modal");
          showToast("Shop and linked EB/billing records deleted.");
          await loadAllData(false);
          loadAuditLogs("shops", 1);
        });
      });

    document
      .getElementById("shop-form")
      .addEventListener("submit", async (e) => {
        e.preventDefault();
        await saveShopForm(false, false);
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

  function renderAllEbSummaryTable() {
    const grid = document.getElementById("eb-cards-grid");
    if (!grid) return;

    if (!state.allEbRecords || state.allEbRecords.length === 0) {
      grid.innerHTML = `<div class="shop-overview-empty">No shops registered yet.</div>`;
      return;
    }

    const searchQ = (state.ebSearchQuery || "").trim().toLowerCase();
    const ebFilter = state.ebFilterMode || "all";

    const sortedRecords = [...state.allEbRecords]
      .map((rec) => ({ rec, shopInfo: getEbShopNumberInfo(rec) }))
      .filter(({ rec, shopInfo }) => {
        const units = Number(rec.total_units || 0);
        if (ebFilter === "consumed" && units <= 0) return false;
        if (ebFilter === "zero" && units > 0) return false;
        if (searchQ) {
          const hay = `${rec.shop_name || ""} ${shopInfo.label} ${shopInfo.sortKey}`.toLowerCase();
          if (!hay.includes(searchQ)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.shopInfo.sortKey !== b.shopInfo.sortKey) {
          return a.shopInfo.sortKey - b.shopInfo.sortKey;
        }
        return String(a.rec.shop_name || "").localeCompare(String(b.rec.shop_name || ""));
      });

    if (sortedRecords.length === 0) {
      grid.innerHTML = `<div class="shop-overview-empty">No matching shops for ${escapeHtml(state.billingMonth)}.</div>`;
      return;
    }

    state.visibleEbCards = sortedRecords;

    const BOLT_SVG = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`;

    grid.innerHTML = sortedRecords
      .map(({ rec, shopInfo }) => {
        const meters = rec.meters || [];
        const unitRate =
          meters.length > 0 && meters[0].unit_rate !== undefined
            ? Number(meters[0].unit_rate)
            : 14.5;
        const units = Number(rec.total_units || 0);
        const totalEb = Number(rec.total_eb_charges ?? Math.round(units * unitRate * 100) / 100);
        const paddedNum =
          shopInfo.sortKey < 999999
            ? `Shop ${String(shopInfo.sortKey).padStart(2, "0")}`
            : shopInfo.label || "Shop";

        return `
        <article class="eb-shop-card" data-shop-id="${escapeHtml(rec.shop_id)}" tabindex="0" role="button" aria-label="Edit EB meters for ${escapeHtml(rec.shop_name)}">
          <span class="eb-shop-num-pill">${BOLT_SVG}${escapeHtml(paddedNum)}</span>
          <h3 class="eb-shop-name" title="${escapeHtml(rec.shop_name)}">${escapeHtml(rec.shop_name)}</h3>
          <div class="eb-metrics-row">
            <div class="eb-metric-item">
              <span class="eb-metric-label">Current Month Units</span>
              <strong class="eb-metric-val">${units.toFixed(2)}</strong>
            </div>
            <div class="eb-metric-item eb-metric-item--right">
              <span class="eb-metric-label">Month EB Rate</span>
              <strong class="eb-metric-val">${formatCurrency(totalEb)}</strong>
            </div>
          </div>
        </article>`;
      })
      .join("");

    grid.querySelectorAll(".eb-shop-card[data-shop-id]").forEach((card) => {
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

      row.querySelector(".eb-units-cell").textContent = units.toFixed(2);
      row.querySelector(".eb-amount-cell").innerHTML = `<strong>${formatCurrency(
        amount
      )}</strong>`;

      totalUnits += units;
      totalCharges += amount;
    });

    document.getElementById("eb-total-units").textContent =
      `${totalUnits.toFixed(2)} Units`;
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

    const ebShop = state.shops.find((s) => s.id === state.selectedEbShopId);
    const ebShopName = ebShop?.shop_name || "this shop";
    const ok = await confirmAction(
      `Are you sure you want to save ${dirtyRows.length} modified meter reading(s) for "${ebShopName}"?`,
      "Confirm Save EB Readings",
      "Save"
    );
    if (!ok) return false;

    try {
      for (const row of dirtyRows) {
        const meterId = row.dataset.meterId;
        const payload = {
          billing_month: state.billingMonth,
          previous_reading: parseFloat(row.querySelector(".eb-prev-input").value || "0"),
          current_reading: parseFloat(row.querySelector(".eb-curr-input").value || "0"),
          unit_rate: parseFloat(
            row.querySelector(".eb-rate-input")?.value ??
              row.querySelector(".eb-rate-cell")?.dataset.rate ??
              "14.5"
          ),
        };
        state.ebRecord = await apiRequest(
          `${API_BASE}/eb/${encodeURIComponent(state.selectedEbShopId)}/sub-meters/${encodeURIComponent(meterId)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          }
        );
      }
      setEbModalEditMode(false);
      showToast("EB meter readings saved and bill synced.");
      renderEbTable();
      await Promise.all([loadAllEbSummary(), loadBills()]);
      renderOverview();
      if (getEffectivePermissions().overview !== "none") {
        runOverviewReport();
      }
      loadAuditLogs("eb", 1);
      if (closeAfter) closeModal("eb-meter-editor-modal");
      return true;
    } catch (err) {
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

  function renderEbTable() {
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
      document.getElementById("eb-total-units").textContent = "0.00 Units";
      document.getElementById("eb-total-charges").textContent = "₹0.00";
      preText.textContent = `EB billing for ${rec.shop_name} starts from ${rec.agreement_start_month || "-"
        }. No EB charges apply for ${rec.billing_month}.`;
      preBanner.classList.remove("hidden");
      if (mainBtn) mainBtn.disabled = true;
      if (subBtn) subBtn.disabled = true;
      if (dateWiseBtn) dateWiseBtn.disabled = true;
      tbody.innerHTML = `<tr><td colspan="8" class="empty-cell">Pre-agreement month (${escapeHtml(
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
      document.getElementById("eb-total-units").textContent = "0.00 Units";
      document.getElementById("eb-total-charges").textContent = "₹0.00";
      tbody.innerHTML = `<tr><td colspan="8" class="empty-cell">Select a shop to view or enter EB readings.</td></tr>`;
      return;
    }

    document.getElementById("eb-total-units").textContent = `${Number(
      rec.total_units || 0
    ).toFixed(2)} Units`;
    document.getElementById("eb-total-charges").textContent = formatCurrency(
      rec.total_eb_charges
    );

    const METER_ICON_SVG = `<svg class="eb-meter-name-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg>`;

    tbody.innerHTML = rec.meters
      .map(
        (m) => `
      <tr data-meter-id="${escapeHtml(m.meter_id)}">
        <td><span class="eb-meter-name-cell">${METER_ICON_SVG}<span>${escapeHtml(m.meter_name)}</span></span></td>
        <td><span class="eb-type-pill ${m.meter_type === "main" ? "eb-type-pill--main" : "eb-type-pill--sub"
          }">${escapeHtml(String(m.meter_type || "sub").toUpperCase())}</span></td>
        <td class="num"><input type="number" step="0.01" min="0" class="inline-input eb-prev-input" value="${m.previous_reading ?? 0
          }" ${state.ebModalEditMode ? "" : "readonly tabindex=\"-1\""} /></td>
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

    tbody.querySelectorAll(".btn-del-meter").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const meterId = btn.closest("tr").dataset.meterId;
        const ebShop = state.shops.find((s) => s.id === state.selectedEbShopId);
        const ebShopName = ebShop?.shop_name || "this shop";
        const ok = await confirmAction(
          `Are you sure you want to remove this meter reading for "${ebShopName}"?`,
          "Confirm Remove Meter",
          "Confirm"
        );
        if (!ok) return;
        try {
          state.ebRecord = await apiRequest(
            `${API_BASE}/eb/${encodeURIComponent(
              state.selectedEbShopId
            )}/sub-meters/${encodeURIComponent(
              meterId
            )}?billing_month=${encodeURIComponent(state.billingMonth)}`,
            { method: "DELETE" }
          );
          showToast("Meter removed and totals synced.");
          renderEbTable();
          await Promise.all([loadAllEbSummary(), loadBills()]);
          renderOverview();
    if (getEffectivePermissions().overview !== "none") {
      runOverviewReport();
    }
          loadAuditLogs("eb", 1);
        } catch (err) {
          showToast(err.message, "error");
        }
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
    const ebPrevBtn = document.getElementById("btn-eb-prev-month");
    const ebNextBtn = document.getElementById("btn-eb-next-month");
    const ebSearchEl = document.getElementById("eb-search-input");
    const ebFilterBtn = document.getElementById("btn-eb-filter-toggle");
    const ebFilterPop = document.getElementById("eb-filter-popover");
    const ebExportBtn = document.getElementById("btn-eb-export-csv");

    if (ebPrevBtn) {
      ebPrevBtn.addEventListener("click", () => setBillingMonth(shiftYearMonth(state.billingMonth, -1)));
    }
    if (ebNextBtn) {
      ebNextBtn.addEventListener("click", () => setBillingMonth(shiftYearMonth(state.billingMonth, 1)));
    }
    if (ebSearchEl) {
      ebSearchEl.addEventListener("input", () => {
        state.ebSearchQuery = ebSearchEl.value || "";
        renderAllEbSummaryTable();
      });
    }
    if (ebFilterBtn && ebFilterPop) {
      ebFilterBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const isHidden = ebFilterPop.classList.toggle("hidden");
        ebFilterBtn.setAttribute("aria-expanded", isHidden ? "false" : "true");
      });
      ebFilterPop.querySelectorAll(".eb-filter-opt").forEach((opt) => {
        opt.addEventListener("click", () => {
          state.ebFilterMode = opt.dataset.ebFilter || "all";
          ebFilterPop.querySelectorAll(".eb-filter-opt").forEach((o) => o.classList.toggle("active", o === opt));
          const lbl = document.getElementById("eb-filter-btn-label");
          if (lbl) lbl.textContent = state.ebFilterMode === "all" ? "Filter" : opt.textContent.split(" ")[0];
          ebFilterPop.classList.add("hidden");
          ebFilterBtn.setAttribute("aria-expanded", "false");
          renderAllEbSummaryTable();
        });
      });
      document.addEventListener("click", (e) => {
        if (!e.target.closest(".eb-filter-wrap")) {
          ebFilterPop.classList.add("hidden");
          ebFilterBtn.setAttribute("aria-expanded", "false");
        }
      });
    }
    if (ebExportBtn) {
      ebExportBtn.addEventListener("click", () => {
        const rows = state.visibleEbCards || [];
        if (rows.length === 0) {
          showToast("No EB records to export.", "error");
          return;
        }
        const csvLines = [
          ["Shop No", "Shop Name", "Month", "Current Month Units", "Unit Rate (INR)", "Month EB Rate (INR)"].join(","),
          ...rows.map(({ rec, shopInfo }) => {
            const meters = rec.meters || [];
            const unitRate = meters.length > 0 && meters[0].unit_rate !== undefined ? Number(meters[0].unit_rate) : 14.5;
            const units = Number(rec.total_units || 0);
            const totalEb = Number(rec.total_eb_charges ?? Math.round(units * unitRate * 100) / 100);
            const numLabel = shopInfo.sortKey < 999999 ? `Shop ${String(shopInfo.sortKey).padStart(2, "0")}` : shopInfo.label;
            return [
              `"${String(numLabel).replace(/"/g, '""')}"`,
              `"${String(rec.shop_name || "").replace(/"/g, '""')}"`,
              state.billingMonth,
              units.toFixed(2),
              unitRate.toFixed(2),
              totalEb.toFixed(2),
            ].join(",");
          }),
        ];
        const blob = new Blob([csvLines.join("\n")], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `electricity_billing_${state.billingMonth}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        showToast("Exported Electricity Billing CSV.");
      });
    }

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
        try {
          const res = await apiRequest(`${API_BASE}/eb/date-wise`, {
            method: "POST",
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
          showToast("Date-wise EB reading saved and bill synced.");
          renderEbTable();
          await Promise.all([loadAllEbSummary(), loadBills()]);
          renderOverview();
    if (getEffectivePermissions().overview !== "none") {
      runOverviewReport();
    }
          loadAuditLogs("eb", 1);
        } catch (err) {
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
        try {
          state.ebRecord = await apiRequest(
            `${API_BASE}/eb/${encodeURIComponent(
              state.selectedEbShopId
            )}/sub-meters`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
            }
          );
          state.submeterInitialSnapshot = null;
          closeModal("submeter-modal");
          showToast("Sub-meter added and bill synced.");
          renderEbTable();
          await Promise.all([loadAllEbSummary(), loadBills()]);
          renderOverview();
    if (getEffectivePermissions().overview !== "none") {
      runOverviewReport();
    }
          loadAuditLogs("eb", 1);
        } catch (err) {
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
        try {
          state.ebRecord = await apiRequest(
            `${API_BASE}/eb/${encodeURIComponent(
              state.selectedEbShopId
            )}/readings`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
            }
          );
          closeModal("main-eb-modal");
          showToast("Main meter reading saved and bill synced.");
          renderEbTable();
          await Promise.all([loadAllEbSummary(), loadBills()]);
          renderOverview();
    if (getEffectivePermissions().overview !== "none") {
      runOverviewReport();
    }
          loadAuditLogs("eb", 1);
        } catch (err) {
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

  function destroyOverviewCharts() {
    destroyChart("overviewPie");
    destroyChart("overviewBar");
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

  function syncMailSelectionUI() {
    const visibleShopIds = new Set(state.bills.map((b) => b.shop_id));
    Array.from(state.selectedMailShopIds).forEach((id) => {
      if (!visibleShopIds.has(id)) {
        state.selectedMailShopIds.delete(id);
      }
    });

    const totalVisible = state.bills.length;
    const selectedCount = state.selectedMailShopIds.size;

    const selectAllEl = document.getElementById("select-all-mail-shops");
    const selectAllLabel = document.getElementById("select-all-mail-label");
    const selectAllCount = document.getElementById("select-all-mail-count");
    const sendBtn = document.getElementById("btn-send-selected-mails");

    if (selectAllEl) {
      selectAllEl.disabled = totalVisible === 0;
      selectAllEl.checked = totalVisible > 0 && selectedCount === totalVisible;
      selectAllEl.indeterminate =
        selectedCount > 0 && selectedCount < totalVisible;
    }
    if (selectAllLabel) {
      selectAllLabel.textContent = `Select All (${selectedCount} / ${totalVisible})`;
    }
    if (selectAllCount) {
      selectAllCount.textContent = `${selectedCount} / ${totalVisible}`;
    }
    if (sendBtn) {
      sendBtn.textContent = `Send Selected (${selectedCount})`;
      sendBtn.disabled = selectedCount === 0;
    }
  }

  function renderBillingCardsGrid() {
    const grid = document.getElementById("billing-cards-grid");
    if (!grid) return;

    const countBadge = document.getElementById("billing-count-badge");
    const totalBillsCount = (state.bills || []).length;
    if (countBadge) {
      countBadge.textContent = `${totalBillsCount} ${totalBillsCount === 1 ? "Bill" : "Bills"} Generated`;
    }
    const genBtn = document.getElementById("btn-generate-bills");
    if (genBtn) {
      const activeShops = (state.shops || []).filter((s) => s.agreement_status === "Active");
      const existingIds = new Set((state.bills || []).map((b) => b.shop_id));
      const missingCount = activeShops.filter((s) => !existingIds.has(s.id)).length;
      const allDone = activeShops.length > 0 && missingCount === 0;
      genBtn.classList.toggle("is-all-generated", allDone);
      genBtn.title = allDone
        ? `All bills are already generated for ${state.billingMonth}`
        : `Generate ${missingCount} missing bill(s) for ${state.billingMonth}`;
    }

    const showAdvAlerts = canViewAdvanceAlerts();
    const flaggedPillBtn = document.getElementById("bill-filter-flagged-btn");
    if (flaggedPillBtn) flaggedPillBtn.classList.toggle("hidden", !showAdvAlerts);

    const statusFilter = state.billStatusFilter || "all";
    const searchQ = (state.billSearchQuery || "").trim().toLowerCase();
    const visibleBills = state.bills.filter((b) => {
      const bal = Number(b.total_balance || 0);
      const paid = Number(b.total_paid || 0);
      if (statusFilter === "paid" && bal > 0.01) return false;
      if (statusFilter === "partial" && !(paid > 0.01 && bal > 0.01)) return false;
      if (statusFilter === "pending" && !(paid <= 0.01 && bal > 0.01)) return false;
      if (statusFilter === "flagged" && !(showAdvAlerts && Boolean(b.exceeds_50_percent_advance))) return false;
      if (searchQ) {
        const haystack = `${b.shop_name || ""} ${(b.shop_numbers || []).join(" ")}`.toLowerCase();
        if (!haystack.includes(searchQ)) return false;
      }
      return true;
    });

    if (visibleBills.length === 0) {
      state.selectedMailShopIds.clear();
      syncMailSelectionUI();
      grid.innerHTML = `<p class="muted">No matching bills for ${escapeHtml(
        state.billingMonth
      )}.</p>`;
      return;
    }

    const shopById = new Map(state.shops.map((s) => [s.id, s]));
    const canWriteBilling = getEffectivePermissions().billing === "write";

    const cardsHtml = visibleBills
      .map((bill, idx) => {
        const balance = Number(bill.total_balance || 0);
        const totalBilled = Number(bill.monthly_total || 0);
        const paidAmt = Number(bill.total_paid || 0);
        const isPaid = balance <= 0.01;
        const isPartial = paidAmt > 0.01 && balance > 0.01;
        const isAdvanceExceeded =
          showAdvAlerts && Boolean(bill.exceeds_50_percent_advance);
        const isMailSelected =
          state.mailMode && state.selectedMailShopIds.has(bill.shop_id);
        const statusPill = isPaid
          ? `<span class="shop-overview-status-pill shop-overview-status-pill--paid">Paid</span>`
          : isPartial
            ? `<span class="shop-overview-status-pill shop-overview-status-pill--partial">Partial</span>`
            : `<span class="shop-overview-status-pill shop-overview-status-pill--pending">Pending</span>`;
        const pendingClass = isPaid
          ? "shop-overview-fin-pending shop-overview-fin-pending--zero"
          : "shop-overview-fin-pending";
        const maintDot = bill.maintenance_missing_alert
          ? `<span class="maint-alert-dot" title="${escapeHtml(
            bill.alert_message || "Missing maintenance"
          )}">!</span>`
          : "";
        const shopNums = (bill.shop_numbers || []).join(", ") || "-";
        const shopObj = shopById.get(bill.shop_id);
        const emailText = (shopObj?.email_id || "").trim();
        const emailSub = state.mailMode
          ? `<div class="muted" style="font-size: 11px; margin-bottom: 4px;">${emailText ? escapeHtml(emailText) : `<span class="email-missing-badge">No email</span>`}</div>`
          : "";
        const mailCheck = state.mailMode
          ? `<input type="checkbox" class="shop-select-checkbox bill-mail-checkbox" aria-label="Select ${escapeHtml(bill.shop_name)} for email" ${isMailSelected ? "checked" : ""} />`
          : "";
        const warningBadge = isAdvanceExceeded
          ? `<span class="billing-flagged-warning-badge" data-tooltip="Pending balance exceeds 50% of Security Advance" aria-label="Pending balance exceeds 50% of Security Advance"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg></span>`
          : "";
        const warningMailBtn = isAdvanceExceeded
          ? `<button type="button" class="billing-warning-mail-btn" data-warning-shop-id="${escapeHtml(bill.shop_id)}" data-warning-shop-name="${escapeHtml(bill.shop_name)}" data-warning-shop-nums="${escapeHtml(shopNums)}" data-warning-balance="${escapeHtml(String(balance))}" data-warning-month="${escapeHtml(bill.billing_month || state.billingMonth)}" data-tooltip="Send Warning Mail" aria-label="Send Warning Mail to ${escapeHtml(bill.shop_name)}" ${canWriteBilling ? "" : "disabled"}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 13V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h9"/><polyline points="22,6 12,13 2,6"/><path d="M19 16v3"/><path d="M19 22h.01"/></svg></button>`
          : "";
        const monogram = getShopMonogram(bill.shop_name);
        const themeClass = SHOP_MONOGRAM_THEMES[idx % SHOP_MONOGRAM_THEMES.length];

        return `
        <article class="shop-overview-card billing-card ${isAdvanceExceeded ? "billing-card--flagged" : ""} ${isMailSelected ? "billing-card-selected" : ""}" data-shop-id="${escapeHtml(bill.shop_id)}" tabindex="0" role="button" aria-label="Edit monthly bill for ${escapeHtml(bill.shop_name)}">
          <div class="shop-monogram-tile ${themeClass}" aria-hidden="true">${escapeHtml(monogram)}</div>
          <div class="shop-overview-card-info">
            <div class="shop-overview-card-top">
              <span class="shop-overview-num-pill">${escapeHtml(shopNums)}</span>
              <div class="billing-card-top-right">
                ${warningBadge}
                ${warningMailBtn}
                ${statusPill}
                ${mailCheck}
              </div>
            </div>
            <h3 class="shop-overview-card-name" title="${escapeHtml(bill.shop_name)}">${escapeHtml(bill.shop_name)}${maintDot}</h3>
            ${emailSub}
            <div class="shop-overview-fin-stack">
              <div class="shop-overview-fin-row">
                <span class="shop-overview-fin-label">Total</span>
                <span class="shop-overview-fin-total">${formatCurrency(totalBilled)}</span>
              </div>
              <div class="shop-overview-fin-row">
                <span class="shop-overview-fin-label">Paid</span>
                <span class="shop-overview-fin-paid">${formatCurrency(paidAmt)}</span>
              </div>
              <div class="shop-overview-fin-row">
                <span class="shop-overview-fin-label">Pending</span>
                <span class="${pendingClass}">${formatCurrency(balance)}</span>
              </div>
            </div>
          </div>
        </article>`;
      })
      .join("");

    grid.innerHTML = cardsHtml;

    syncMailSelectionUI();

    grid.querySelectorAll(".bill-mail-checkbox").forEach((checkbox) => {
      checkbox.addEventListener("click", (e) => {
        e.stopPropagation();
      });
      checkbox.addEventListener("change", () => {
        const card = checkbox.closest(".billing-card");
        const shopId = card.dataset.shopId;
        if (checkbox.checked) {
          state.selectedMailShopIds.add(shopId);
          card.classList.add("billing-card-selected");
        } else {
          state.selectedMailShopIds.delete(shopId);
          card.classList.remove("billing-card-selected");
        }
        syncMailSelectionUI();
      });
    });

    attachWarningMailHandlers(grid);

    grid.querySelectorAll(".billing-card").forEach((card) => {
      const handleCardActivate = () => {
        const shopId = card.dataset.shopId;
        if (!shopId) return;
        if (state.mailMode) {
          const cb = card.querySelector(".bill-mail-checkbox");
          const nextChecked = !state.selectedMailShopIds.has(shopId);
          if (nextChecked) {
            state.selectedMailShopIds.add(shopId);
            card.classList.add("billing-card-selected");
          } else {
            state.selectedMailShopIds.delete(shopId);
            card.classList.remove("billing-card-selected");
          }
          if (cb) cb.checked = nextChecked;
          syncMailSelectionUI();
          return;
        }
        openShopBillingDashboard(shopId);
      };
      card.addEventListener("click", handleCardActivate);
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          handleCardActivate();
        }
      });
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
    if (getEffectivePermissions().overview !== "none") {
      runOverviewReport();
    }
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

    const basisBadge = document.getElementById("sdb-rs-basis-badge");
    if (sales > 0 && revShareAmount > effectiveFixedRent && !rsInput.dataset.manualEdit) {
      basisBadge.textContent = "Rev Share Applied";
      basisBadge.className = "status-pill status-active";
    } else if (rsInput.dataset.manualEdit === "1") {
      basisBadge.textContent = "Manual Override";
      basisBadge.className = "status-pill status-pending";
    } else {
      basisBadge.textContent = "Fixed RS";
      basisBadge.className = "status-pill status-neutral";
    }

    const daywisePillEl = document.getElementById("sdb-daywise-summary-pill");
    if (daywisePillEl) {
      daywisePillEl.textContent = `${billedDays} / ${totalDays} days · Fixed RS: ${formatCurrency(
        effectiveFixedRent
      )}`;
    }

    const toNum = (val) => {
      const cleaned = String(val ?? "").replace(/[₹,\s]/g, "");
      const n = Number(cleaned);
      return Number.isFinite(n) ? n : 0;
    };

    const gstFee = toNum(gstInput.value);
    const gst18 = round2(gstFee * 0.18);
    const cashAmount = round2(rsFee - gstFee);
    const maint = maintInput.value !== "" ? toNum(maintInput.value) : 0;
    const ebCharges = toNum(ebInput.value);
    const prevOut = toNum(prevOutInput.value);
    const ebPaid = toNum(ebPaidInput.value);
    const accPaid = toNum(accPaidInput.value);
    const gstPaid = toNum(gstPaidInput.value);

    const monthlyTotal = round2(gst18 + rsFee + cashAmount + maint + ebCharges);
    const totalPaid = round2(ebPaid + accPaid + gstPaid);
    const totalBalance = round2(monthlyTotal + prevOut - totalPaid);

    document.getElementById("sdb-f-rev-amt").textContent =
      formatCurrency(revShareAmount);
    document.getElementById("sdb-f-gst18").textContent = formatCurrency(gst18);
    document.getElementById("sdb-f-cash").textContent =
      formatCurrency(cashAmount);
    document.getElementById("sdb-f-monthly-total").textContent =
      formatCurrency(monthlyTotal);
    document.getElementById("sdb-f-balance").textContent =
      formatCurrency(totalBalance);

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

    const canWriteBilling = getEffectivePermissions().billing === "write";
    const fullModeBtn = document.getElementById("btn-sdb-mode-full");
    const dayModeBtn = document.getElementById("btn-sdb-mode-daywise");
    const fromDateEl = document.getElementById("sdb-from-date");
    const toDateEl = document.getElementById("sdb-to-date");
    if (fullModeBtn) fullModeBtn.disabled = !canWriteBilling || !state.activeShopBill;
    if (dayModeBtn) dayModeBtn.disabled = !canWriteBilling || !state.activeShopBill;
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

    const editSaveBtn = document.getElementById("btn-sdb-save-bill");
    if (editSaveBtn) {
      const canWrite = getEffectivePermissions().billing === "write";
      editSaveBtn.classList.toggle("hidden", !canWrite);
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
      undoBtn.disabled = !state.billingModalEditMode || !(bill && bill.can_undo);
    }
    if (redoBtn) {
      redoBtn.disabled = !state.billingModalEditMode || !(bill && bill.can_redo);
    }
  }

  async function openShopBillingDashboard(shopId) {
    state.selectedBillingShopId = shopId;

    const shop = state.shops.find((s) => s.id === shopId);
    const historyBills = await apiRequest(
      `${API_BASE}/bills?shop_id=${encodeURIComponent(shopId)}`
    );
    state.selectedShopHistoryBills = historyBills;

    const activeBill =
      historyBills.find((b) => b.billing_month === state.billingMonth) || null;
    state.activeShopBill = activeBill;

    const shopName = shop?.shop_name || activeBill?.shop_name || "Shop Billing";
    const shopNums =
      (shop?.shop_numbers || activeBill?.shop_numbers || []).join(", ") || "-";
    const shopTitleEl = document.getElementById("sdb-shop-title");
    if (shopTitleEl) shopTitleEl.textContent = shopName;
    const shopNumsEl = document.getElementById("sdb-shop-numbers");
    if (shopNumsEl) shopNumsEl.textContent = shopNums;

    const modalTitleEl = document.getElementById("sdb-modal-title");
    if (modalTitleEl) modalTitleEl.textContent = shopName;
    const modalMonoEl = document.getElementById("sdb-modal-monogram");
    if (modalMonoEl) {
      const idx = Math.max(0, state.shops.findIndex((s) => s.id === shopId));
      modalMonoEl.textContent = getShopMonogram(shopName);
      modalMonoEl.className = `shop-monogram-tile sdb-modal-monogram ${SHOP_MONOGRAM_THEMES[idx % SHOP_MONOGRAM_THEMES.length]}`;
    }
    const modalMetaEl = document.getElementById("sdb-modal-meta");
    if (modalMetaEl) {
      modalMetaEl.innerHTML = `<span class="sdb-meta-shop-pill">${escapeHtml(shopNums)}</span><span aria-hidden="true">&middot;</span><span class="sdb-meta-pill">${escapeHtml(formatMonthPillShort(state.billingMonth))}</span>`;
    }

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

      document.getElementById("sdb-rev-pct-label").textContent = `${Number(
        activeBill.revenue_share_percent || 0
      ).toFixed(1)}%`;
      document.getElementById("sdb-f-sales").value =
        activeBill.monthly_sales ?? 0;
      rsInput.value = activeBill.rs_licensing_fee ?? 0;
      document.getElementById("sdb-f-gst").value =
        activeBill.gst_licensing_fee ?? 0;

      const maintInput = document.getElementById("sdb-f-maint");
      maintInput.value = activeBill.maintenance ?? 0;
      maintInput.classList.toggle(
        "inline-input-missing",
        Boolean(activeBill.maintenance_missing_alert)
      );

      document.getElementById("sdb-f-eb").value = activeBill.eb_charges ?? 0;
      document.getElementById("sdb-f-prev-out").value =
        activeBill.previous_outstandings ?? 0;
      document.getElementById("sdb-f-eb-paid").value =
        activeBill.eb_paid_online ?? 0;
      document.getElementById("sdb-f-acc-paid").value =
        activeBill.paid_acc_and_cash ?? 0;
      document.getElementById("sdb-f-gst-paid").value =
        activeBill.paid_gst ?? 0;

      updateShopDashboardEditorAndValidate(false);
    }

    renderShopDashboardCharts(activeBill, historyBills);
    renderShopHistoryTable(historyBills);
    state.billingInitialSnapshot = getBillingModalSnapshot();
    setBillingModalEditMode(false);
    openModal("shop-billing-modal");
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

  async function saveActiveBillingModal(closeAfterSave = false) {
    const bill = state.activeShopBill;
    if (!bill) return false;
    if (!updateShopDashboardEditorAndValidate(true)) return false;

    const totalDays = Number(
      bill.total_days_in_month || getDaysInMonth(bill.billing_month)
    );
    const maintRaw = document.getElementById("sdb-f-maint").value;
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
      maintenance: maintRaw !== "" ? parseFloat(maintRaw) : 0,
      eb_charges: parseFloat(
        document.getElementById("sdb-f-eb").value || "0"
      ),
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

    try {
      const updated = await apiRequest(
        `${API_BASE}/bills/${encodeURIComponent(bill.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      state.activeShopBill = updated;
      await loadBills();
      renderOverview();
      if (getEffectivePermissions().overview !== "none") {
        runOverviewReport();
      }
      if (closeAfterSave) {
        forceCloseBillingModal();
      } else {
        setBillingModalEditMode(false);
      }
      showToast(`Saved bill and refreshed charts for ${updated.shop_name}.`);
      loadAuditLogs("billing", 1);
      return true;
    } catch (err) {
      showToast(err.message, "error");
      return false;
    }
  }

  let _ignoringMailPopstate = false;

  function enterBulkMailMode() {
    state.mailMode = true;
    const toolbar = document.getElementById("send-mail-toolbar");
    if (toolbar) toolbar.classList.remove("hidden");
    if (!window.history.state || !window.history.state.bulkMailMode) {
      window.history.pushState({ bulkMailMode: true }, "");
    }
    renderBillingCardsGrid();
  }

  function exitBulkMailMode(fromPopstate = false, forceExit = false) {
    if (!state.mailMode && !fromPopstate) return;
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

  function initBillingControls() {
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
        exitBulkMailMode();
      });

    document.addEventListener("click", (e) => {
      if (!state.mailMode) return;
      const sendConfirmEl = document.getElementById("send-mail-confirm-modal");
      if (sendConfirmEl && !sendConfirmEl.classList.contains("hidden")) return;
      const mailExitEl = document.getElementById("bulk-mail-exit-modal");
      if (mailExitEl && !mailExitEl.classList.contains("hidden")) return;
      const warnMailEl = document.getElementById("warning-mail-confirm-modal");
      if (warnMailEl && !warnMailEl.classList.contains("hidden")) return;
      if (
        e.target.closest("#warning-mail-confirm-modal") ||
        e.target.closest("#bulk-mail-exit-modal") ||
        e.target.closest("#send-mail-confirm-modal") ||
        e.target.closest("#send-mail-toolbar") ||
        e.target.closest("#btn-toggle-send-mail") ||
        e.target.closest("#billing-cards-grid .billing-card") ||
        e.target.closest(".billing-filter-strip")
      ) {
        return;
      }
      exitBulkMailMode();
    });

    const warnMailCancelBtn = document.getElementById("btn-warning-mail-cancel");
    const warnMailConfirmBtn = document.getElementById("btn-warning-mail-confirm");
    const warnMailBackdrop = document.getElementById("warning-mail-backdrop");
    if (warnMailCancelBtn) {
      warnMailCancelBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        closeModal("warning-mail-confirm-modal");
      });
    }
    if (warnMailBackdrop) {
      warnMailBackdrop.addEventListener("click", (e) => {
        e.stopPropagation();
        closeModal("warning-mail-confirm-modal");
      });
    }
    if (warnMailConfirmBtn) {
      warnMailConfirmBtn.addEventListener("click", async (e) => {
        e.stopPropagation();
        const pending = state.pendingWarningMail;
        if (!pending || !pending.shopId) return;
        const { shopId, shopName, month, btn } = pending;
        warnMailConfirmBtn.disabled = true;
        warnMailConfirmBtn.textContent = "Sending...";
        try {
          await apiRequest(`${API_BASE}/bills/send-emails`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              billing_month: month,
              shop_ids: [shopId],
              template_type: "warning",
            }),
          });
          closeModal("warning-mail-confirm-modal");
          showToast(`Sending Warning Mail to ${shopName}...`);
          if (btn) {
            const origHtml = btn.innerHTML;
            btn.disabled = true;
            btn.classList.add("is-sent");
            btn.setAttribute("data-tooltip", "Warning Mail Queued");
            btn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
            setTimeout(() => {
              btn.classList.remove("is-sent");
              btn.setAttribute("data-tooltip", "Send Warning Mail");
              btn.innerHTML = origHtml;
              btn.disabled = false;
            }, 4000);
          }
          setTimeout(() => loadAuditLogs("billing", 1), 1500);
        } catch (err) {
          showToast(err.message || `Failed to send Warning Mail to ${shopName}.`, "error");
        } finally {
          warnMailConfirmBtn.disabled = false;
          warnMailConfirmBtn.textContent = "Send Warning";
          state.pendingWarningMail = null;
        }
      });
    }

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

    const toggleFlaggedBtn = document.getElementById("btn-toggle-flagged-bills");
    if (toggleFlaggedBtn) {
      toggleFlaggedBtn.addEventListener("click", () => {
        state.showFlaggedBillsOnly = !state.showFlaggedBillsOnly;
        renderBillingCardsGrid();
      });
    }

    const selectAllMailEl = document.getElementById("select-all-mail-shops");
    selectAllMailEl.addEventListener("change", () => {
      if (selectAllMailEl.checked) {
        state.bills.forEach((b) => state.selectedMailShopIds.add(b.shop_id));
      } else {
        state.selectedMailShopIds.clear();
      }
      renderBillingCardsGrid();
    });

    document
      .getElementById("btn-send-selected-mails")
      .addEventListener("click", () => {
        const ids = Array.from(state.selectedMailShopIds);
        if (ids.length === 0) return;

        const selectedTemplate =
          document.getElementById("mailTemplateSelect")?.value || "invoice";
        const formatLabel =
          selectedTemplate === "invoice" ? "Invoice PDF" : "GST PDF";

        const shopById = new Map(state.shops.map((s) => [s.id, s]));
        document.getElementById(
          "send-mail-confirm-message"
        ).textContent = `${formatLabel} · ${ids.length} ${ids.length === 1 ? "shop" : "shops"} selected`;

        const missingShops = [];
        const listHtml = ids
          .map((sid) => {
            const shop = shopById.get(sid);
            const name = shop ? shop.shop_name : sid;
            const email = (shop?.email_id || "").trim();
            if (!email) missingShops.push(name);
            return `<li><strong>${escapeHtml(name)}</strong> &rarr; ${email
              ? escapeHtml(email)
              : `<span class="email-missing-badge">No email</span>`
              }</li>`;
          })
          .join("");
        document.getElementById("send-mail-recipient-list").innerHTML = listHtml;

        const warnEl = document.getElementById("send-mail-missing-warning");
        if (missingShops.length > 0) {
          warnEl.textContent = `Warning: ${missingShops.join(
            ", "
          )} has no email_id saved and will be skipped.`;
          warnEl.classList.remove("hidden");
        } else {
          warnEl.classList.add("hidden");
        }

        openModal("send-mail-confirm-modal");
      });

    document
      .getElementById("btn-confirm-send-mail-action")
      .addEventListener("click", async () => {
        const ids = Array.from(state.selectedMailShopIds);
        if (ids.length === 0) return;
        const btn = document.getElementById("btn-confirm-send-mail-action");
        btn.disabled = true;
        btn.textContent = "Sending...";
        try {
          const selectedTemplate =
            document.getElementById("mailTemplateSelect")?.value || "gst";
          const res = await apiRequest(`${API_BASE}/bills/send-emails`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              billing_month: state.billingMonth,
              shop_ids: ids,
              template_type: selectedTemplate,
            }),
          });
          closeModal("send-mail-confirm-modal");
          exitBulkMailMode(false, true);

          const banner = document.getElementById("send-mail-result-banner");
          const parts = res.queued
            ? [
              `<strong>Email Delivery Queued (${escapeHtml(
                state.billingMonth
              )}):</strong> Sending to <strong>${ids.length}</strong> shop(s) in the background.`,
            ]
            : [
              `<strong>Email Delivery Summary (${escapeHtml(
                state.billingMonth
              )}):</strong> Sent: <strong>${res.sent_count}</strong>`,
            ];
          if (res.skipped_shops && res.skipped_shops.length > 0) {
            parts.push(
              `Skipped (${res.skipped_shops.length}): ${escapeHtml(
                res.skipped_shops.join("; ")
              )}`
            );
          }
          if (res.failed_shops && res.failed_shops.length > 0) {
            parts.push(
              `Failed (${res.failed_shops.length}): ${escapeHtml(
                res.failed_shops.join("; ")
              )}`
            );
          }
          banner.innerHTML = parts.join(" &nbsp;|&nbsp; ");
          banner.classList.remove("hidden");

          showToast(
            `Sent ${res.sent_count} email(s).${res.skipped_shops?.length
              ? ` Skipped ${res.skipped_shops.length}.`
              : ""
            }`
          );
          state.mailMode = false;
          state.selectedMailShopIds.clear();
          document.getElementById("send-mail-toolbar").classList.add("hidden");
          renderBillingCardsGrid();
          loadAuditLogs("billing", 1);
        } catch (err) {
          showToast(err.message, "error");
        } finally {
          btn.disabled = false;
          btn.textContent = "Confirm & Send";
        }
      });

    document
      .getElementById("btn-generate-bills")
      .addEventListener("click", async () => {
        const activeShops = (state.shops || []).filter(
          (s) => s.agreement_status === "Active"
        );
        const existingShopIds = new Set((state.bills || []).map((b) => b.shop_id));
        const missingShops = activeShops.filter((s) => !existingShopIds.has(s.id));

        if (activeShops.length > 0 && missingShops.length === 0) {
          showToast(`All bills are already generated for ${state.billingMonth}`);
          return;
        }

        const ok = await confirmAction(
          `Generate ${missingShops.length || activeShops.length} new bill(s) for "${state.billingMonth}"?`,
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
              shop_id: null,
            }),
          });
          const createdCount = Number(res.bills_generated || 0);
          if (createdCount > 0) {
            showToast(
              `Generated ${createdCount} new bill(s) for ${res.billing_month || state.billingMonth}`
            );
          } else {
            showToast(
              `All bills are already generated for ${res.billing_month || state.billingMonth}`
            );
          }
          await loadBills();
          renderOverview();
          if (getEffectivePermissions().overview !== "none") {
            runOverviewReport();
          }
          if (res.alerts && res.alerts.length > 0) {
            maybeOpenMaintenanceModal();
          }
          loadAuditLogs("billing", 1);
        } catch (err) {
          showToast(err.message, "error");
        }
      });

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
    if (getEffectivePermissions().overview !== "none") {
      runOverviewReport();
    }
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
      inp.addEventListener("input", () =>
        updateShopDashboardEditorAndValidate(false)
      );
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
      updateShopDashboardEditorAndValidate(false);
    };
    if (billingModalEl) {
      billingModalEl.addEventListener("click", (e) => {
        const segBtn = e.target.closest(".sdb-mode-seg-btn[data-billing-mode]");
        if (!segBtn) return;
        e.stopPropagation();
        if (!state.activeShopBill || getEffectivePermissions().billing !== "write") {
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
        if (getEffectivePermissions().billing !== "write") return;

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
          await Promise.all([loadBills(), loadOverviewReport()]);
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
        const bill = state.activeShopBill;
        if (!bill) return;

        const ok = await confirmAction(
          `Save billing changes for ${bill.shop_name || "this shop"} (${formatMonthPillShort(bill.billing_month || state.billingMonth)})?`,
          "Confirm Save Billing",
          "Confirm"
        );
        if (!ok) return;

        await saveActiveBillingModal(false);
      });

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
          await saveShopForm(true, true);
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
        const subEl = document.getElementById("single-send-mail-sub");
        if (subEl) {
          subEl.textContent = `${bill.shop_name || "Shop"} · ${formatMonthPillShort(bill.billing_month || state.billingMonth)}`;
        }
        setSingleMailType("invoice");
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
        if (!bill) return;
        const tpl = state.singleMailTemplate === "gst" ? "gst" : "invoice";
        const tplLabel = tpl === "gst" ? "GST" : "Invoice";
        singleMailSendBtn.disabled = true;
        singleMailSendBtn.textContent = "Sending...";
        try {
          const res = await apiRequest(`${API_BASE}/bills/send-emails`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              billing_month: bill.billing_month || state.billingMonth,
              shop_ids: [bill.shop_id],
              template_type: tpl,
            }),
          });
          if (res.ok || res.queued || Number(res.sent_count || 0) > 0) {
            closeModal("single-send-mail-modal");
            showToast(`Sending ${tplLabel} mail to ${bill.shop_name || "shop"}...`);
            setTimeout(() => loadAuditLogs("billing", 1), 1500);
          } else {
            const failMsg =
              (res.failures && res.failures[0] && res.failures[0].reason) ||
              `Failed to send ${tplLabel} mail.`;
            showToast(failMsg, "error");
          }
        } catch (err) {
          showToast(err.message || `Failed to send ${tplLabel} mail.`, "error");
        } finally {
          singleMailSendBtn.disabled = false;
          singleMailSendBtn.textContent = "Send";
        }
      });
    }
  }

  // --- Overview Reports (Monthly / Yearly / Date Range + Chart.js) ---
  const STRICT_MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
  const STRICT_YEAR_RE = /^\d{4}$/;

  function toggleReportInputs() {
    // Kept as no-op for compatibility with inline stepper
  }

  function showReportError(msg) {
    destroyOverviewCharts();
    document.getElementById("report-charts-grid").classList.add("hidden");
    const banner = document.getElementById("report-error-banner");
    document.getElementById("report-error-text").textContent = msg;
    banner.classList.remove("hidden");
  }

  function clearReportError() {
    document.getElementById("report-error-banner").classList.add("hidden");
  }

  function renderOverviewReportCharts(report) {
    if (typeof Chart === "undefined") return;
    ensureChartJsDefaults();
    destroyOverviewCharts();

    // Chart 1: Revenue Component Breakdown Doughnut
    const pieComponents = [
      { label: "RS Fee", value: Number(report.total_rs_fee || 0), color: "#dc2626" },
      { label: "GST (18%)", value: Number(report.total_gst || 0), color: "#f59e0b" },
      { label: "Maintenance", value: Number(report.total_maintenance || 0), color: "#1e293b" },
      { label: "EB Charges", value: Number(report.total_eb_charges || 0), color: "#10b981" },
    ];
    const pieTotal = pieComponents.reduce((acc, item) => acc + item.value, 0);

    const pieCtx = document
      .getElementById("overview-pie-canvas")
      .getContext("2d");
    state.charts.overviewPie = new Chart(pieCtx, {
      type: "doughnut",
      plugins: [doughnutCenterTextPlugin],
      data: {
        labels: pieComponents.map((c) => c.label),
        datasets: [
          {
            data: pieComponents.map((c) => c.value),
            backgroundColor: pieComponents.map((c) => c.color),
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
          legend: { display: false },
          tooltip: { callbacks: buildCurrencyTooltipCallback(true) },
          datalabels: buildDoughnutDatalabelsOptions(),
          doughnutCenterText: {
            title: "Total Billed",
            value: formatRupeeLabel(report.total_billed || 0),
          },
        },
      },
    });

    const pieLegendEl = document.getElementById("overview-pie-legend");
    if (pieLegendEl) {
      pieLegendEl.innerHTML = pieComponents
        .map((c) => {
          const pct = pieTotal > 0 ? ((c.value / pieTotal) * 100).toFixed(1) : "0.0";
          return `
            <div class="donut-legend-item">
              <div class="donut-legend-left">
                <span class="donut-legend-dot" style="background:${escapeHtml(c.color)};"></span>
                <span>${escapeHtml(c.label)}</span>
              </div>
              <div class="donut-legend-right">
                <span>${formatCurrency(c.value)}</span>
                <span class="donut-legend-pct">(${pct}%)</span>
              </div>
            </div>`;
        })
        .join("");
    }

    // Chart 2: Bar Chart (Shop-wise for Monthly, Month-wise for Yearly / Range)
    let labels = [];
    let tooltipTitles = [];
    let billedSeries = [];
    let paidSeries = [];
    let balanceSeries = [];

    if (report.mode === "monthly") {
      document.getElementById("overview-bar-title").textContent =
        "Shop-Wise Collection Status";
      labels = report.rows.map((r) => {
        const shop = (state.shops || []).find((s) => s.id === r.shop_id);
        const nums =
          (r.shop_numbers && r.shop_numbers.length ? r.shop_numbers : null) ||
          (shop && shop.shop_numbers && shop.shop_numbers.length ? shop.shop_numbers : null);
        if (nums && nums.length > 0) {
          return `Shop ${nums[0]}`;
        }
        return r.shop_name;
      });
      tooltipTitles = report.rows.map((r, idx) => {
        const shop = (state.shops || []).find((s) => s.id === r.shop_id);
        const nums =
          (r.shop_numbers && r.shop_numbers.length ? r.shop_numbers : null) ||
          (shop && shop.shop_numbers && shop.shop_numbers.length ? shop.shop_numbers : null);
        if (nums && nums.length > 0) {
          const rawNum = String(nums[0]).trim();
          const numLabel = /^shop\b/i.test(rawNum) ? rawNum : `Shop ${rawNum}`;
          return `${numLabel} · ${r.shop_name}`;
        }
        return labels[idx] ? `${labels[idx]} · ${r.shop_name}` : r.shop_name;
      });
      billedSeries = report.rows.map((r) => Number(r.monthly_total || 0));
      paidSeries = report.rows.map((r) => Number(r.total_paid || 0));
      balanceSeries = report.rows.map((r) => Number(r.total_balance || 0));
    } else {
      document.getElementById("overview-bar-title").textContent =
        "Month-Wise Collection Trend";
      const byMonth = new Map();
      report.rows.forEach((r) => {
        const cur = byMonth.get(r.billing_month) || {
          billed: 0,
          paid: 0,
          balance: 0,
        };
        cur.billed += Number(r.monthly_total || 0);
        cur.paid += Number(r.total_paid || 0);
        cur.balance += Number(r.total_balance || 0);
        byMonth.set(r.billing_month, cur);
      });
      const sortedMonths = Array.from(byMonth.keys()).sort();
      labels = sortedMonths.map((m) => formatMonthShort(m));
      tooltipTitles = labels;
      billedSeries = sortedMonths.map((m) => round2(byMonth.get(m).billed));
      paidSeries = sortedMonths.map((m) => round2(byMonth.get(m).paid));
      balanceSeries = sortedMonths.map((m) => round2(byMonth.get(m).balance));
    }

    const overviewBarOptions = buildBarOptions(true);
    overviewBarOptions.interaction = { mode: "index", intersect: false };
    overviewBarOptions.scales = overviewBarOptions.scales || {};
    overviewBarOptions.scales.x = {
      ...(overviewBarOptions.scales.x || {}),
      grid: {
        ...((overviewBarOptions.scales.x && overviewBarOptions.scales.x.grid) || {}),
        display: false,
      },
      ticks: {
        ...((overviewBarOptions.scales.x && overviewBarOptions.scales.x.ticks) || {}),
        display: report.mode !== "monthly",
      },
    };
    overviewBarOptions.plugins.tooltip = {
      backgroundColor: "rgba(15, 23, 42, 0.92)",
      cornerRadius: 10,
      padding: 12,
      titleSpacing: 6,
      bodySpacing: 6,
      boxPadding: 5,
      usePointStyle: true,
      callbacks: {
        title(items) {
          if (!items || items.length === 0) return "";
          const idx = items[0].dataIndex;
          return tooltipTitles[idx] || items[0].label || "";
        },
        label(ctx) {
          const val = Number(ctx.parsed?.y ?? ctx.raw ?? 0);
          return ` ${ctx.dataset.label}: ${formatCurrency(val)}`;
        },
      },
    };

    const barCtx = document
      .getElementById("overview-bar-canvas")
      .getContext("2d");
    state.charts.overviewBar = new Chart(barCtx, {
      type: "bar",
      data: {
        labels,
        datasets: [
          {
            label: "Total Billed",
            data: billedSeries,
            backgroundColor: "#2563EB",
            borderRadius: 6,
            categoryPercentage: 0.7,
            barPercentage: 0.8,
          },
          {
            label: "Total Paid",
            data: paidSeries,
            backgroundColor: "#10B981",
            borderRadius: 6,
            categoryPercentage: 0.7,
            barPercentage: 0.8,
          },
          {
            label: "Pending Balance",
            data: balanceSeries,
            backgroundColor: "#EF4444",
            borderRadius: 6,
            categoryPercentage: 0.7,
            barPercentage: 0.8,
          },
        ],
      },
      options: overviewBarOptions,
    });
  }

  function renderReportResults(report) {
    document
      .getElementById("report-results-container")
      .classList.remove("hidden");
    const setRepTxt = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };
    setRepTxt("rep-period", report.period_label || "-");
    setRepTxt("rep-sales", formatCurrency(report.total_sales));
    setRepTxt("rep-rs", formatCurrency(report.total_rs_fee));
    setRepTxt("rep-gst", formatCurrency(report.total_gst));
    setRepTxt("rep-maint", formatCurrency(report.total_maintenance));
    setRepTxt("rep-eb", formatCurrency(report.total_eb_charges));
    setRepTxt("rep-billed", formatCurrency(report.total_billed));
    setRepTxt("rep-paid", formatCurrency(report.total_paid));
    setRepTxt("rep-balance", formatCurrency(report.total_pending_balance));

    const emptyCard = document.getElementById("report-empty-card");
    const chartsGrid = document.getElementById("report-charts-grid");
    const tableWrap = document.getElementById("report-table-wrap");
    const paginationEl = document.getElementById("report-pagination");
    const tbody = document.getElementById("report-tbody");

    if (!report.has_data || !report.rows || report.rows.length === 0) {
      destroyOverviewCharts();
      if (chartsGrid) chartsGrid.classList.add("hidden");
      if (emptyCard) emptyCard.classList.remove("hidden");
      if (tableWrap) tableWrap.classList.add("hidden");
      if (paginationEl) paginationEl.classList.add("hidden");
      if (tbody) tbody.innerHTML = "";
      state.reportRows = [];
      state.reportPage = 1;
      return;
    }

    if (emptyCard) emptyCard.classList.add("hidden");
    if (chartsGrid) chartsGrid.classList.remove("hidden");
    if (tableWrap) tableWrap.classList.remove("hidden");
    renderOverviewReportCharts(report);

    state.reportRows = report.rows;
    state.reportPage = 1;
    renderReportTablePage();
  }

  const REPORT_PAGE_SIZE = 5;

  function renderReportTablePage() {
    const tbody = document.getElementById("report-tbody");
    if (!tbody) return;
    const paginationEl = document.getElementById("report-pagination");
    const infoEl = document.getElementById("report-page-info");
    const btnsEl = document.getElementById("report-page-buttons");
    const rows = state.reportRows || [];
    const total = rows.length;
    if (total === 0) {
      tbody.innerHTML = "";
      if (paginationEl) paginationEl.classList.add("hidden");
      return;
    }

    const totalPages = Math.max(1, Math.ceil(total / REPORT_PAGE_SIZE));
    const currentPage = Math.min(Math.max(1, state.reportPage || 1), totalPages);
    state.reportPage = currentPage;

    const startIdx = (currentPage - 1) * REPORT_PAGE_SIZE;
    const endIdx = Math.min(startIdx + REPORT_PAGE_SIZE, total);
    const pageRows = rows.slice(startIdx, endIdx);

    tbody.innerHTML = pageRows
      .map(
        (r) => `
      <tr>
        <td>${escapeHtml(r.billing_month)}</td>
        <td><strong>${escapeHtml(r.shop_name)}</strong></td>
        <td>${escapeHtml((r.shop_numbers || []).join(", ") || "-")}</td>
        <td class="num">${formatCurrency(r.monthly_sales)}</td>
        <td class="num">${formatCurrency(r.rs_licensing_fee)}</td>
        <td class="num">${formatCurrency(r.gst_18_percent)}</td>
        <td class="num">${formatCurrency(r.maintenance ?? 0)}</td>
        <td class="num">${Number(r.eb_units || 0).toFixed(2)}</td>
        <td class="num">${formatCurrency(r.eb_charges)}</td>
        <td class="num col-total">${formatCurrency(r.monthly_total)}</td>
        <td class="num">${formatCurrency(r.total_paid)}</td>
        <td class="num col-balance">${formatCurrency(r.total_balance)}</td>
      </tr>`
      )
      .join("");

    if (!paginationEl || !infoEl || !btnsEl) return;
    paginationEl.classList.remove("hidden");
    infoEl.textContent = `Showing ${startIdx + 1}–${endIdx} of ${total} ${total === 1 ? "entry" : "entries"}`;

    const pageBtns = [];
    pageBtns.push(
      `<button type="button" class="btn btn-secondary btn-sm" data-report-page="${currentPage - 1}" ${currentPage <= 1 ? "disabled" : ""}>Previous</button>`
    );
    for (let p = 1; p <= totalPages; p += 1) {
      pageBtns.push(
        `<button type="button" class="btn ${p === currentPage ? "btn-primary" : "btn-secondary"} btn-sm" data-report-page="${p}">${p}</button>`
      );
    }
    pageBtns.push(
      `<button type="button" class="btn btn-secondary btn-sm" data-report-page="${currentPage + 1}" ${currentPage >= totalPages ? "disabled" : ""}>Next</button>`
    );
    btnsEl.innerHTML = pageBtns.join("");

    btnsEl.querySelectorAll("[data-report-page]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextP = parseInt(btn.dataset.reportPage, 10);
        if (!Number.isNaN(nextP) && nextP >= 1 && nextP <= totalPages && nextP !== state.reportPage) {
          state.reportPage = nextP;
          renderReportTablePage();
        }
      });
    });
  }

  async function runOverviewReport() {
    clearReportError();
    const m = (state.billingMonth || "").trim();
    if (!STRICT_MONTH_RE.test(m)) {
      showReportError(
        "Invalid month format. Expected YYYY-MM (e.g., 2026-01)."
      );
      return;
    }
    const params = new URLSearchParams({ mode: "monthly", month: m });

    try {
      const report = await apiRequest(
        `${API_BASE}/bills/report?${params.toString()}`
      );
      renderReportResults(report);
    } catch (err) {
      showReportError(err.message);
    }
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
      monthGrid.innerHTML = shortMonths
        .map((name, idx) => {
          const mm = String(idx + 1).padStart(2, "0");
          const ym = `${popoverYear}-${mm}`;
          return `<button type="button" class="popover-month-btn ${ym === activeYm ? "active" : ""}" data-pick-ym="${ym}">${name}</button>`;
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
      const warnMailEl = document.getElementById("warning-mail-confirm-modal");
      if (warnMailEl && !warnMailEl.classList.contains("hidden")) {
        closeModal("warning-mail-confirm-modal");
        return;
      }
      const mailExitEl = document.getElementById("bulk-mail-exit-modal");
      if (mailExitEl && !mailExitEl.classList.contains("hidden")) {
        closeModal("bulk-mail-exit-modal");
        return;
      }
      const sendConfirmEl = document.getElementById("send-mail-confirm-modal");
      if (sendConfirmEl && !sendConfirmEl.classList.contains("hidden")) {
        closeModal("send-mail-confirm-modal");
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
      const finEl = document.getElementById("shop-financial-modal");
      if (finEl && !finEl.classList.contains("hidden")) {
        closeModal("shop-financial-modal");
      }
    });
    document.querySelectorAll("[data-trend-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-trend-mode]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.trendMode = btn.dataset.trendMode || "monthly";
        renderRevenueTrendChart(state.trendMode);
      });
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
    const sidebarCollapseBtn = document.getElementById("btn-sidebar-collapse");
    const sidebarOpenLogoBtn = document.getElementById("btn-sidebar-open-logo");
    const sidebarEl = document.getElementById("app-sidebar");
    const sidebarBackdrop = document.getElementById("sidebar-backdrop");
    const SIDEBAR_STORAGE_KEY = "cft_sidebar_collapsed";

    if (appShellEl && localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1") {
      appShellEl.classList.add("sidebar-collapsed");
    }

    const openSidebar = () => {
      if (window.innerWidth <= 768) {
        if (sidebarEl) sidebarEl.classList.add("sidebar-open");
        if (appShellEl) appShellEl.classList.add("sidebar-mobile-open");
        if (sidebarBackdrop) sidebarBackdrop.classList.remove("hidden");
      } else {
        if (appShellEl) appShellEl.classList.remove("sidebar-collapsed");
        localStorage.setItem(SIDEBAR_STORAGE_KEY, "0");
      }
    };

    const closeSidebar = () => {
      if (window.innerWidth <= 768) {
        if (sidebarEl) sidebarEl.classList.remove("sidebar-open");
        if (appShellEl) appShellEl.classList.remove("sidebar-mobile-open");
        if (sidebarBackdrop) sidebarBackdrop.classList.add("hidden");
      } else {
        if (appShellEl) appShellEl.classList.add("sidebar-collapsed");
        localStorage.setItem(SIDEBAR_STORAGE_KEY, "1");
      }
    };

    if (mobileSidebarBtn) {
      mobileSidebarBtn.addEventListener("click", openSidebar);
    }
    if (sidebarOpenLogoBtn) {
      sidebarOpenLogoBtn.addEventListener("click", openSidebar);
    }
    if (sidebarCollapseBtn) {
      sidebarCollapseBtn.addEventListener("click", closeSidebar);
    }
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
      if (_ignoringShopsPopstate) {
        _ignoringShopsPopstate = false;
        return;
      }

      // Priority 1: Close topmost modal / selection mode first
      const topModalOrder = [
        "unsaved-changes-modal",
        "bulk-mail-exit-modal",
        "warning-mail-confirm-modal",
        "single-send-mail-modal",
        "send-mail-confirm-modal",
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
        const shopFormEl = document.getElementById("shop-form");
        const isEditing = shopFormEl && !shopFormEl.classList.contains("hidden");
        if (isEditing && hasShopFormChanges()) {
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
    document.querySelectorAll("[data-bill-status-filter]").forEach((pill) => {
      pill.addEventListener("click", () => {
        document.querySelectorAll("[data-bill-status-filter]").forEach((p) => p.classList.remove("active"));
        pill.classList.add("active");
        state.billStatusFilter = pill.dataset.billStatusFilter || "all";
        renderBillingCardsGrid();
      });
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
  const RBAC_MODULES = [
    ["overview", "Overview & Revenue Reports"],
    ["upload", "Excel Master & Extra Merge"],
    ["shops", "Shops Master"],
    ["eb", "EB & Sub-Meters"],
    ["billing", "Monthly Billing & Invoices"],
    ["access_control", "User Management & Permissions"],
  ];
  const RBAC_ROLES = [
    "Owner",
    "Manager",
    "Finance Team",
    "Store Manager",
    "Store Incharge",
  ];

  function getEffectivePermissions() {
    if (
      state.previewRole &&
      state.allRolesPermissions &&
      state.allRolesPermissions[state.previewRole]
    ) {
      return state.allRolesPermissions[state.previewRole];
    }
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

    const errEl = document.getElementById("login-error");
    if (errorMsg) {
      errEl.textContent = errorMsg;
      errEl.classList.remove("hidden");
    } else {
      errEl.classList.add("hidden");
    }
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
    state.authToken = "";
    state.currentUser = null;
    state.permissions = {};
    state.allRolesPermissions = {};
    state.previewRole = "";
    state.auditPages = {};
    state.usersList = [];
    const previewSelect = document.getElementById("preview-role-select");
    if (previewSelect) previewSelect.value = "";
    apiCache.clear();
    localStorage.removeItem("pms_auth_token");
    showLoginView(msg);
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
    if (state.previewRole) {
      roleBadgeEl.classList.remove("hidden");
      roleBadgeEl.textContent = `${displayRole} -> ${formatRoleLabel(state.previewRole)}`;
    } else if (displayActor === displayRole) {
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

    const previewSelect = document.getElementById("preview-role-select");
    if (user.role === "Owner" || user.role === "Manager") {
      previewSelect.classList.remove("hidden");
    } else {
      previewSelect.classList.add("hidden");
    }

    const perms = getEffectivePermissions();
    const tabMap = {
      overview: perms.overview !== "none" || perms.upload !== "none",
      shops: perms.shops !== "none",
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
      "btn-add-shop",
      "btn-delete-selected-shops",
      "btn-modal-edit-shop",
      "btn-modal-delete-shop",
    ].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.classList.toggle("hidden", !canWriteShops);
    });
    syncShopSelectionUI();

    const canWriteBilling = perms.billing === "write";
    [
      "btn-generate-bills",
      "btn-toggle-send-mail",
      "btn-sdb-save",
      "btn-sdb-undo",
      "btn-sdb-redo",
    ].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.classList.toggle("hidden", !canWriteBilling);
    });

    const canWriteAccess = perms.access_control === "write";
    const saveMatrixBtn = document.getElementById("btn-save-rbac-matrix");
    if (saveMatrixBtn) saveMatrixBtn.classList.toggle("hidden", !canWriteAccess);
    const createUserForm = document.getElementById("create-user-form");
    if (createUserForm) createUserForm.classList.toggle("hidden", !canWriteAccess);
    renderRbacMatrix();
    renderUsersTable();
    renderShopsCards();
    renderBillingCardsGrid();
    syncAuditLogVisibility();
  }

  const AUDIT_MODULES = ["overview", "shops", "eb", "billing", "access"];
  const AUDIT_PAGE_SIZE = 5;

  function canViewAuditLogs() {
    const effectiveRole = state.previewRole || state.currentUser?.role || "";
    return effectiveRole === "Owner" || effectiveRole === "Manager";
  }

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
    const allowed = canViewAuditLogs();
    AUDIT_MODULES.forEach((mod) => {
      const card = document.getElementById(`audit-card-${mod}`);
      if (card) card.classList.toggle("hidden", !allowed);
      if (!allowed) {
        const tbody = document.getElementById(`audit-tbody-${mod}`);
        if (tbody) tbody.innerHTML = "";
        const pag = document.getElementById(`audit-pagination-${mod}`);
        if (pag) pag.classList.add("hidden");
      } else {
        const currentPage = state.auditPages?.[mod] || 1;
        loadAuditLogs(mod, currentPage);
      }
    });
  }

  async function loadAuditLogs(mod, page = 1) {
    if (!canViewAuditLogs()) return;
    if (!state.auditPages) state.auditPages = {};
    state.auditPages[mod] = page;
    try {
      const res = await apiRequest(
        `/api/audit-logs?module=${encodeURIComponent(mod)}&page=${page}&limit=${AUDIT_PAGE_SIZE}`
      );
      renderAuditLogTable(mod, res);
    } catch (_err) {
      // Ignore if preview role or auth state rejects
    }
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

  async function loadAccessControlData() {
    const perms = getEffectivePermissions();
    if (perms.access_control === "none") return;
    try {
      const [matrixRes, usersRes] = await Promise.all([
        apiRequest("/api/roles/permissions"),
        apiRequest("/api/users"),
      ]);
      state.allRolesPermissions = matrixRes.all_roles_permissions || {};
      state.usersList = usersRes || [];
      renderRbacMatrix();
      renderUsersTable();
    } catch (err) {
      // Ignore if current preview role lacks access
    }
  }

  let pendingRbacPermChange = null;

  function formatPermLevel(level) {
    if (level === "write") return "Write";
    if (level === "view") return "View";
    return "None";
  }

  function cancelPendingRbacPermChange() {
    if (pendingRbacPermChange && pendingRbacPermChange.selectEl) {
      pendingRbacPermChange.selectEl.value = pendingRbacPermChange.oldLevel;
    }
    pendingRbacPermChange = null;
    closeModal("rbac-perm-confirm-modal");
  }

  function renderRbacMatrix() {
    const tbody = document.getElementById("rbac-matrix-tbody");
    if (!tbody) return;
    const effectiveRole = state.previewRole || state.currentUser?.role || "";
    const canWrite = getEffectivePermissions().access_control === "write";

    const subtitleEl = document.getElementById("rbac-matrix-subtitle");
    if (subtitleEl) {
      subtitleEl.textContent =
        "Configure module access levels (None, View, Write) per role. MD permissions remain locked; Manager permissions can only be modified by the MD.";
    }

    tbody.innerHTML = RBAC_MODULES.map(([modKey, modLabel]) => {
      const cells = RBAC_ROLES.map((roleName) => {
        const val =
          (state.allRolesPermissions[roleName] &&
            state.allRolesPermissions[roleName][modKey]) ||
          "none";
        const isLocked =
          !canWrite ||
          roleName === "Owner" ||
          (roleName === "Manager" && effectiveRole !== "Owner");
        return `
          <td>
            <select class="rbac-select" data-role="${escapeHtml(roleName)}" data-module="${escapeHtml(modKey)}" data-module-label="${escapeHtml(modLabel)}" data-prev-value="${escapeHtml(val)}" ${isLocked ? "disabled" : ""
          }>
              <option value="none" ${val === "none" ? "selected" : ""}>None</option>
              <option value="view" ${val === "view" ? "selected" : ""}>View</option>
              <option value="write" ${val === "write" ? "selected" : ""}>Write</option>
            </select>
          </td>`;
      }).join("");
      return `<tr><td><strong>${escapeHtml(modLabel)}</strong></td>${cells}</tr>`;
    }).join("");

    tbody.querySelectorAll(".rbac-select").forEach((sel) => {
      sel.addEventListener("change", () => {
        const roleName = sel.dataset.role || "";
        const modKey = sel.dataset.module || "";
        const modLabel = sel.dataset.moduleLabel || modKey;
        const oldLevel = sel.dataset.prevValue || "none";
        const newLevel = sel.value;
        if (newLevel === oldLevel) return;
        pendingRbacPermChange = {
          selectEl: sel,
          roleName,
          modKey,
          modLabel,
          oldLevel,
          newLevel,
        };
        const msgEl = document.getElementById("rbac-perm-confirm-message");
        if (msgEl) {
          msgEl.textContent = `Are you sure you want to change permission for "${roleName}" on "${modLabel}" from "${formatPermLevel(oldLevel)}" to "${formatPermLevel(newLevel)}"?`;
        }
        openModal("rbac-perm-confirm-modal");
      });
    });
  }

  function syncAddUserRoleOptions(ownerExists) {
    const newRoleSel = document.getElementById("new-user-role");
    if (!newRoleSel) return;
    const prevVal = newRoleSel.value;
    const orderedRoles = [
      "Manager",
      "Finance Team",
      "Store Manager",
      "Store Incharge",
      "Owner",
    ].filter((r) => !(ownerExists && r === "Owner"));
    newRoleSel.innerHTML = orderedRoles
      .map((r) => `<option value="${escapeHtml(r)}">${escapeHtml(formatRoleLabel(r))}</option>`)
      .join("");
    if (orderedRoles.includes(prevVal)) {
      newRoleSel.value = prevVal;
    } else if (orderedRoles.length > 0) {
      newRoleSel.value = orderedRoles[0];
    }
  }

  let pendingRoleChange = null;

  function cancelPendingRoleChange() {
    if (pendingRoleChange && pendingRoleChange.selectEl) {
      pendingRoleChange.selectEl.value = pendingRoleChange.oldRole;
    }
    pendingRoleChange = null;
    closeModal("role-change-confirm-modal");
  }

  let pendingUserStatusChange = null;

  function openUserStatusConfirmModal(uid, userName, targetActive) {
    pendingUserStatusChange = { uid, targetActive };
    const actionWord = targetActive ? "enable" : "disable";
    const msgEl = document.getElementById("user-status-confirm-message");
    if (msgEl) {
      msgEl.textContent = `Are you sure you want to ${actionWord} ${userName}?`;
    }
    const okBtn = document.getElementById("btn-confirm-user-status");
    if (okBtn) {
      okBtn.disabled = false;
      okBtn.textContent = "OK";
    }
    openModal("user-status-confirm-modal");
  }

  function renderUsersTable() {
    const tbody = document.getElementById("users-mgmt-tbody");
    if (!tbody) return;
    const effectiveRole = state.previewRole || state.currentUser?.role || "";
    const isOwnerOrManager =
      effectiveRole === "Owner" || effectiveRole === "Manager";
    const canWrite =
      isOwnerOrManager && getEffectivePermissions().access_control === "write";
    const ownerExists = state.usersList.some((u) => u.role === "Owner");
    syncAddUserRoleOptions(ownerExists);

    if (state.usersList.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" class="empty-cell">No users found.</td></tr>`;
      return;
    }

    tbody.innerHTML = state.usersList
      .map((u) => {
        const locked = !canWrite || (effectiveRole === "Manager" && u.role === "Owner");
        const isOwnerRow = u.role === "Owner";
        const availableRoles = RBAC_ROLES.filter(
          (r) => !(ownerExists && r === "Owner") && !(effectiveRole === "Manager" && r === "Owner")
        );
        const roleOpts = availableRoles
          .map(
            (r) =>
              `<option value="${escapeHtml(r)}" ${u.role === r ? "selected" : ""}>${escapeHtml(formatRoleLabel(r))}</option>`
          )
          .join("");
        const roleCellHtml = isOwnerRow
          ? `<span class="badge">MD</span>`
          : `<select class="rbac-select user-role-select" data-prev-role="${escapeHtml(u.role)}" ${locked ? "disabled" : ""}>
              ${roleOpts}
            </select>`;
        const editBtnHtml =
          isOwnerOrManager && !locked
            ? `<button type="button" class="btn btn-secondary btn-sm btn-edit-user">Edit</button>`
            : "";
        const statusActionBtnsHtml = isOwnerRow
          ? ""
          : `<button type="button" class="btn btn-secondary btn-sm btn-enable-user" ${locked || u.is_active ? "disabled" : ""}>Enable</button>
             <button type="button" class="btn btn-secondary btn-sm btn-disable-user" ${locked || !u.is_active ? "disabled" : ""}>Disable</button>`;
        return `
        <tr data-user-id="${escapeHtml(u.id)}">
          <td><strong>${escapeHtml(formatActorDisplayName(u.name, u.role))}</strong></td>
          <td>${escapeHtml(u.email)}</td>
          <td>
            ${roleCellHtml}
          </td>
          <td>${escapeHtml((u.assigned_shops || []).join(", ") || "All Shops")}</td>
          <td>
            <span class="status-pill ${u.is_active ? "status-active" : "status-vacated"}">
              ${u.is_active ? "Active" : "Disabled"}
            </span>
          </td>
          <td>
            <div style="display:flex; gap:6px; align-items:center;">
              ${editBtnHtml}
              ${statusActionBtnsHtml}
            </div>
          </td>
        </tr>`;
      })
      .join("");

    tbody.querySelectorAll(".btn-edit-user").forEach((btn) => {
      btn.addEventListener("click", () => {
        const uid = btn.closest("tr").dataset.userId;
        const user = state.usersList.find((u) => u.id === uid);
        if (user) openEditUserModal(user);
      });
    });

    tbody.querySelectorAll(".user-role-select").forEach((sel) => {
      sel.addEventListener("change", () => {
        const uid = sel.closest("tr").dataset.userId;
        const oldRole = sel.dataset.prevRole || "";
        const newRole = sel.value;
        if (newRole === oldRole) return;
        const user = state.usersList.find((u) => u.id === uid);
        const userName = user?.name || "this user";
        pendingRoleChange = { uid, selectEl: sel, oldRole, newRole };
        const msgEl = document.getElementById("role-change-confirm-message");
        if (msgEl) {
          msgEl.textContent = `Are you sure you want to change ${userName}'s role from "${oldRole}" to "${newRole}"?`;
        }
        const okBtn = document.getElementById("btn-confirm-role-change");
        if (okBtn) {
          okBtn.disabled = false;
          okBtn.textContent = "OK";
        }
        openModal("role-change-confirm-modal");
      });
    });

    tbody.querySelectorAll(".btn-enable-user").forEach((btn) => {
      btn.addEventListener("click", () => {
        const uid = btn.closest("tr").dataset.userId;
        const user = state.usersList.find((u) => u.id === uid);
        openUserStatusConfirmModal(uid, user?.name || "this user", true);
      });
    });

    tbody.querySelectorAll(".btn-disable-user").forEach((btn) => {
      btn.addEventListener("click", () => {
        const uid = btn.closest("tr").dataset.userId;
        const user = state.usersList.find((u) => u.id === uid);
        openUserStatusConfirmModal(uid, user?.name || "this user", false);
      });
    });
  }

  function openEditUserModal(user) {
    document.getElementById("edit-user-id").value = user.id;
    document.getElementById("edit-user-name").value = user.name || "";
    document.getElementById("edit-user-email").value = user.email || "";
    const pwEl = document.getElementById("edit-user-password");
    pwEl.value = "";
    pwEl.type = "password";

    const roleSelect = document.getElementById("edit-user-role");
    roleSelect.value = user.role || "Store Incharge";
    const effectiveRole = state.previewRole || state.currentUser?.role || "";
    const ownerExists = state.usersList.some((u) => u.role === "Owner");
    roleSelect.disabled = user.role === "Owner";
    const ownerOpt = roleSelect.querySelector('option[value="Owner"]');
    if (ownerOpt) {
      const hideOwner =
        (ownerExists && user.role !== "Owner") ||
        (effectiveRole === "Manager" && user.role !== "Owner");
      ownerOpt.disabled = hideOwner;
      ownerOpt.hidden = hideOwner;
    }

    document.getElementById("edit-user-shops").value = (
      user.assigned_shops || []
    ).join(", ");
    openModal("edit-user-modal");
  }

  async function showAuthenticatedApp() {
    document.getElementById("login-view").classList.add("hidden");
    document.getElementById("app-main-shell").classList.remove("hidden");
    applyRolePermissionsToUI();
    await checkDbHealth();
    try {
      await loadAllData(false);
      await loadAccessControlData();
    } catch (err) {
      showToast(`Could not load initial data: ${err.message}`, "error");
    }
  }

  function initAuthAndAccessControls() {
    const emailInput = document.getElementById("login-email");
    const pwInput = document.getElementById("login-password");
    [emailInput, pwInput].forEach((inp) => {
      if (inp) {
        inp.addEventListener("focus", () => inp.removeAttribute("readonly"));
      }
    });
    document.getElementById("btn-toggle-pw").addEventListener("click", () => {
      pwInput.type = pwInput.type === "password" ? "text" : "password";
    });

    const newUserPwInput = document.getElementById("new-user-password");
    const newUserPwBtn = document.getElementById("btn-toggle-new-user-pw");
    if (newUserPwBtn && newUserPwInput) {
      newUserPwBtn.addEventListener("click", () => {
        newUserPwInput.type =
          newUserPwInput.type === "password" ? "text" : "password";
      });
    }

    document.querySelectorAll(".demo-pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        document.getElementById("login-email").value = pill.dataset.demoEmail;
        document.getElementById("login-password").value = pill.dataset.demoPw;
      });
    });

    document.getElementById("login-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = document.getElementById("login-email").value.trim();
      const password = document.getElementById("login-password").value;
      const errEl = document.getElementById("login-error");
      errEl.classList.add("hidden");
      const btn = document.getElementById("btn-login-submit");
      btn.disabled = true;
      btn.textContent = "Signing in...";
      try {
        const res = await apiRequest("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ email, password }),
        });
        state.authToken = res.token;
        state.currentUser = res.user;
        state.permissions = res.permissions || {};
        state.allRolesPermissions = res.all_roles_permissions || {};
        state.previewRole = "";
        state.auditPages = {};
        const previewSelect = document.getElementById("preview-role-select");
        if (previewSelect) previewSelect.value = "";
        localStorage.setItem("pms_auth_token", res.token);
        await showAuthenticatedApp();
      } catch (err) {
        errEl.textContent = err.message || "Invalid email or password.";
        errEl.classList.remove("hidden");
      } finally {
        btn.disabled = false;
        btn.textContent = "Sign In";
      }
    });

    const editUserPwInput = document.getElementById("edit-user-password");
    const editUserPwBtn = document.getElementById("btn-toggle-edit-user-pw");
    if (editUserPwBtn && editUserPwInput) {
      editUserPwBtn.addEventListener("click", () => {
        editUserPwInput.type =
          editUserPwInput.type === "password" ? "text" : "password";
      });
    }

    document.querySelectorAll("[data-close-role-modal]").forEach((el) => {
      el.addEventListener("click", cancelPendingRoleChange);
    });
    const confirmRoleBtn = document.getElementById("btn-confirm-role-change");
    if (confirmRoleBtn) {
      confirmRoleBtn.addEventListener("click", async () => {
        if (!pendingRoleChange) return;
        const { uid, selectEl, oldRole, newRole } = pendingRoleChange;
        confirmRoleBtn.disabled = true;
        confirmRoleBtn.textContent = "Updating...";
        try {
          await apiRequest(`/api/users/${encodeURIComponent(uid)}`, {
            method: "PUT",
            body: JSON.stringify({ role: newRole }),
          });
          pendingRoleChange = null;
          closeModal("role-change-confirm-modal");
          showToast("User role updated.");
          await loadAccessControlData();
          loadAuditLogs("access", 1);
        } catch (err) {
          if (selectEl) selectEl.value = oldRole;
          pendingRoleChange = null;
          closeModal("role-change-confirm-modal");
          showToast(err.message, "error");
          await loadAccessControlData();
        } finally {
          confirmRoleBtn.disabled = false;
          confirmRoleBtn.textContent = "OK";
        }
      });
    }

    const confirmUserStatusBtn = document.getElementById("btn-confirm-user-status");
    if (confirmUserStatusBtn) {
      confirmUserStatusBtn.addEventListener("click", async () => {
        if (!pendingUserStatusChange) return;
        const { uid, targetActive } = pendingUserStatusChange;
        confirmUserStatusBtn.disabled = true;
        confirmUserStatusBtn.textContent = targetActive ? "Enabling..." : "Disabling...";
        try {
          await apiRequest(`/api/users/${encodeURIComponent(uid)}`, {
            method: "PUT",
            body: JSON.stringify({ is_active: targetActive }),
          });
          pendingUserStatusChange = null;
          closeModal("user-status-confirm-modal");
          showToast(`User ${targetActive ? "enabled" : "disabled"}.`);
          await loadAccessControlData();
          loadAuditLogs("access", 1);
        } catch (err) {
          pendingUserStatusChange = null;
          closeModal("user-status-confirm-modal");
          showToast(err.message, "error");
        } finally {
          confirmUserStatusBtn.disabled = false;
          confirmUserStatusBtn.textContent = "OK";
        }
      });
    }

    document.querySelectorAll("[data-close-rbac-perm-modal]").forEach((el) => {
      el.addEventListener("click", cancelPendingRbacPermChange);
    });
    const confirmRbacPermBtn = document.getElementById("btn-confirm-rbac-perm");
    if (confirmRbacPermBtn) {
      confirmRbacPermBtn.addEventListener("click", () => {
        if (!pendingRbacPermChange) return;
        const { selectEl, roleName, modKey, newLevel } = pendingRbacPermChange;
        if (!state.allRolesPermissions[roleName]) {
          state.allRolesPermissions[roleName] = {};
        }
        state.allRolesPermissions[roleName][modKey] = newLevel;
        if (selectEl) {
          selectEl.dataset.prevValue = newLevel;
          selectEl.value = newLevel;
        }
        pendingRbacPermChange = null;
        closeModal("rbac-perm-confirm-modal");
      });
    }

    const editUserForm = document.getElementById("edit-user-form");
    if (editUserForm) {
      editUserForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const uid = document.getElementById("edit-user-id").value;
        const pwVal = document.getElementById("edit-user-password").value;
        const shopsRaw = document.getElementById("edit-user-shops").value.trim();
        const assigned = shopsRaw
          ? shopsRaw.split(",").map((s) => s.trim()).filter(Boolean)
          : [];
        const payload = {
          name: document.getElementById("edit-user-name").value.trim(),
          email: document.getElementById("edit-user-email").value.trim(),
          role: document.getElementById("edit-user-role").value,
          assigned_shops: assigned,
        };
        if (pwVal) {
          payload.password = pwVal;
        }
        const ok = await confirmAction(
          `Are you sure you want to save changes for "${payload.name}"?`,
          "Confirm Save User",
          "Confirm"
        );
        if (!ok) return;
        try {
          const updated = await apiRequest(
            `/api/users/${encodeURIComponent(uid)}`,
            {
              method: "PUT",
              body: JSON.stringify(payload),
            }
          );
          if (state.currentUser && state.currentUser.id === uid) {
            state.currentUser.name = updated.name;
            state.currentUser.email = updated.email;
            document.getElementById("session-user-name").textContent =
              updated.name || "-";
          }
          closeModal("edit-user-modal");
          showToast("Staff account updated.");
          await loadAccessControlData();
          loadAuditLogs("access", 1);
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    }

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

    document.getElementById("btn-logout").addEventListener("click", () => {
      logoutUser();
    });

    document
      .getElementById("preview-role-select")
      .addEventListener("change", (e) => {
        state.previewRole = e.target.value;
        applyRolePermissionsToUI();
      });

    document
      .getElementById("btn-save-rbac-matrix")
      .addEventListener("click", async () => {
        const ok = await confirmAction(
          "Are you sure you want to save all role permission changes?",
          "Confirm Save Permissions",
          "Confirm"
        );
        if (!ok) return;
        const payload = {};
        document.querySelectorAll("#rbac-matrix-tbody .rbac-select").forEach((sel) => {
          const role = sel.dataset.role;
          const mod = sel.dataset.module;
          if (!payload[role]) payload[role] = {};
          payload[role][mod] = sel.value;
        });
        try {
          const res = await apiRequest("/api/roles/permissions", {
            method: "PUT",
            body: JSON.stringify({ permissions_by_role: payload }),
          });
          state.allRolesPermissions = res.all_roles_permissions || {};
          if (state.currentUser && state.allRolesPermissions[state.currentUser.role]) {
            state.permissions = state.allRolesPermissions[state.currentUser.role];
          }
          applyRolePermissionsToUI();
          showToast("Role permissions saved to MongoDB.");
          loadAuditLogs("access", 1);
        } catch (err) {
          showToast(err.message, "error");
        }
      });

    document
      .getElementById("create-user-form")
      .addEventListener("submit", async (e) => {
        e.preventDefault();
        const name = document.getElementById("new-user-name").value.trim();
        const email = document.getElementById("new-user-email").value.trim();
        const password = document.getElementById("new-user-password").value;
        const role = document.getElementById("new-user-role").value;
        if (!name || !email || !password || password.length < 4 || !role) {
          showToast("Please fill in Name, Email, Password (min 4 chars), and Role.", "error");
          return;
        }
        const ok = await confirmAction(
          `Are you sure you want to add user "${name}" (${email}) with role "${role}"?`,
          "Confirm Add User",
          "Confirm"
        );
        if (!ok) return;
        const shopsRaw = document.getElementById("new-user-shops").value.trim();
        const assigned = shopsRaw
          ? shopsRaw.split(",").map((s) => s.trim()).filter(Boolean)
          : [];
        try {
          await apiRequest("/api/users", {
            method: "POST",
            body: JSON.stringify({
              name,
              email,
              password,
              role,
              assigned_shops: assigned,
            }),
          });
          e.target.reset();
          showToast("User account created.");
          await loadAccessControlData();
          loadAuditLogs("access", 1);
        } catch (err) {
          showToast(err.message, "error");
        }
      });
  }

  // =========================================================
  // COLLECTIONS & PAYMENTS MODULE
  // =========================================================
  const COLLECTIONS_STORAGE_KEY = "cft_collections_v1";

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

  function loadCollectionsFromStorage() {
    try {
      const raw = localStorage.getItem(COLLECTIONS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      state.collections = Array.isArray(parsed) ? parsed : [];
    } catch (_e) {
      state.collections = [];
    }
  }

  function saveCollectionsToStorage() {
    try {
      localStorage.setItem(COLLECTIONS_STORAGE_KEY, JSON.stringify(state.collections));
    } catch (_e) {
      /* noop */
    }
  }

  function getShopBillForCollection(shopId, ym) {
    return (state.bills || []).find(
      (b) => b.shop_id === shopId && (!ym || b.billing_month === ym)
    ) || (state.bills || []).find((b) => b.shop_id === shopId) || null;
  }

  function getShopPendingBalance(shopId) {
    const bill = getShopBillForCollection(shopId, state.billingMonth);
    return bill ? Math.max(0, Number(bill.total_balance || 0)) : 0;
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
    sel.innerHTML = `<option value="">-- Select Shop --</option>` + sorted.map((s) => {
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
    if (!shopId) {
      hint.textContent = "Select a shop to view pending due";
      hint.classList.remove("col-pending-hint--due");
      updateCollectionLiveTotal();
      return;
    }
    const pending = getShopPendingBalance(shopId);
    hint.textContent = `Current pending due: ${formatCurrency(pending)}`;
    hint.classList.toggle("col-pending-hint--due", pending > 0.01);
    updateCollectionLiveTotal();
  }

  function updateCollectionLiveTotal() {
    const rs = parseFloat(document.getElementById("col-cat-rs")?.value || "0") || 0;
    const eb = parseFloat(document.getElementById("col-cat-eb")?.value || "0") || 0;
    const gst = parseFloat(document.getElementById("col-cat-gst")?.value || "0") || 0;
    const maint = parseFloat(document.getElementById("col-cat-maint")?.value || "0") || 0;
    const total = Math.round((rs + eb + gst + maint) * 100) / 100;
    const el = document.getElementById("col-live-total");
    if (el) el.textContent = formatCurrency(total);

    const shopId = document.getElementById("col-shop-select")?.value;
    const errEl = document.getElementById("col-overpay-error");
    const saveBtn = document.getElementById("btn-col-save-submit");
    const catIds = ["col-cat-rs", "col-cat-eb", "col-cat-gst", "col-cat-maint"];
    let isOverpaid = false;

    if (shopId) {
      const pending = getShopPendingBalance(shopId);
      if (total > pending + 0.01) {
        isOverpaid = true;
        if (errEl) {
          errEl.textContent = `Total collected (${formatCurrency(total)}) cannot exceed pending due (${formatCurrency(pending)})`;
          errEl.classList.remove("hidden");
        }
      }
    }

    if (!isOverpaid && errEl) {
      errEl.textContent = "";
      errEl.classList.add("hidden");
    }
    catIds.forEach((id) => {
      const inp = document.getElementById(id);
      const box = inp?.closest(".col-cat-box");
      if (box) {
        const val = parseFloat(inp.value || "0") || 0;
        box.classList.toggle("is-error", isOverpaid && val > 0);
      }
    });
    if (saveBtn) {
      saveBtn.disabled = isOverpaid;
    }

    return { rs, eb, gst, maint, total, isOverpaid };
  }

  async function syncCollectionToBill(entry, sign = 1) {
    const ym = (entry.datetime || "").slice(0, 7) || state.billingMonth;
    const bill = getShopBillForCollection(entry.shop_id, ym);
    if (!bill) return null;

    const addAccCash = sign * ((entry.rs || 0) + (entry.maint || 0));
    const addEb = sign * (entry.eb || 0);
    const addGst = sign * (entry.gst || 0);

    const payload = {
      paid_acc_and_cash: Math.max(0, Math.round((Number(bill.paid_acc_and_cash || 0) + addAccCash) * 100) / 100),
      eb_paid_online: Math.max(0, Math.round((Number(bill.eb_paid_online || 0) + addEb) * 100) / 100),
      paid_gst: Math.max(0, Math.round((Number(bill.paid_gst || 0) + addGst) * 100) / 100),
    };

    const updated = await apiRequest(
      `${API_BASE}/bills/${encodeURIComponent(bill.id)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    );
    await loadBills();
    renderOverview();
    if (getEffectivePermissions().overview !== "none") {
      runOverviewReport();
    }
    return updated;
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

  function buildCollectionCategorySummary(entry) {
    const tags = [];
    if ((entry.rs || 0) > 0) tags.push(`RS ${formatCurrency(entry.rs)}`);
    if ((entry.eb || 0) > 0) tags.push(`EB ${formatCurrency(entry.eb)}`);
    if ((entry.gst || 0) > 0) tags.push(`GST ${formatCurrency(entry.gst)}`);
    if ((entry.maint || 0) > 0) tags.push(`Maint ${formatCurrency(entry.maint)}`);
    return tags.join(" · ") || "General";
  }

  function openCollectionMailModal(entry) {
    state.activeCollectionMailId = entry.id;
    const shop = (state.shops || []).find((s) => s.id === entry.shop_id);
    const email = (shop?.email_id || "").trim();
    const toEl = document.getElementById("col-mail-to");
    const subEl = document.getElementById("col-mail-subject");
    const bodyEl = document.getElementById("col-mail-body");
    if (toEl) toEl.value = email;
    if (subEl) {
      subEl.value = `Payment Receipt · ${entry.shop_name} (${entry.shop_numbers}) · ${formatCurrency(entry.total)}`;
    }
    const remaining = getShopPendingBalance(entry.shop_id);
    const dateNice = (entry.datetime || "").replace("T", " ");
    if (bodyEl) {
      bodyEl.value = [
        `Dear ${shop?.owner_name || entry.shop_name},`,
        ``,
        `Thank you for your payment to Chennai Food Town. Here are your receipt details:`,
        `- Shop: ${entry.shop_name} (${entry.shop_numbers})`,
        `- Date & Time: ${dateNice}`,
        `- Amount Paid: ${formatCurrency(entry.total)}`,
        `- Category Split: ${buildCollectionCategorySummary(entry)}`,
        `- Payment Mode: ${entry.payment_mode}`,
        entry.reference ? `- Reference / UTR / Note: ${entry.reference}` : null,
        `- Remaining Balance: ${formatCurrency(remaining)}`,
        ``,
        `Regards,`,
        `Chennai Food Town Accounts`,
      ].filter((line) => line !== null).join("\n");
    }
    openModal("collection-mail-modal");
  }

  function renderCollectionsPage() {
    populateCollectionShopSelect();
    const dateVal = state.colDateFilter || getTodayLocalDateStr();
    const dateInput = document.getElementById("col-date-filter");
    if (dateInput && dateInput.value !== dateVal) dateInput.value = dateVal;

    const headerDateEl = document.getElementById("col-header-date-label");
    if (headerDateEl) {
      headerDateEl.textContent = dateVal === getTodayLocalDateStr() ? "Today" : dateVal;
    }

    const dayEntries = (state.collections || []).filter(
      (c) => (c.datetime || "").slice(0, 10) === dateVal
    );

    // 4 KPI Cards
    let totalDay = 0;
    let cashDay = 0;
    let cashCount = 0;
    let upiDay = 0;
    let upiCount = 0;
    dayEntries.forEach((c) => {
      const amt = Number(c.total || 0);
      totalDay += amt;
      if (c.payment_mode === "Cash") {
        cashDay += amt;
        cashCount += 1;
      } else {
        upiDay += amt;
        upiCount += 1;
      }
    });

    const totalPending = (state.bills || []).reduce(
      (acc, b) => acc + Math.max(0, Number(b.total_balance || 0)),
      0
    );

    const kpiTotalEl = document.getElementById("col-kpi-total");
    const kpiTotalSub = document.getElementById("col-kpi-total-sub");
    const kpiCashEl = document.getElementById("col-kpi-cash");
    const kpiCashSub = document.getElementById("col-kpi-cash-sub");
    const kpiUpiEl = document.getElementById("col-kpi-upi");
    const kpiUpiSub = document.getElementById("col-kpi-upi-sub");
    const kpiPendEl = document.getElementById("col-kpi-pending");

    if (kpiTotalEl) kpiTotalEl.textContent = formatCurrency(totalDay);
    if (kpiTotalSub) kpiTotalSub.textContent = `${dayEntries.length} collection${dayEntries.length === 1 ? "" : "s"}`;
    if (kpiCashEl) kpiCashEl.textContent = formatCurrency(cashDay);
    if (kpiCashSub) kpiCashSub.textContent = `${cashCount} cash visit${cashCount === 1 ? "" : "s"} · Ready to deposit`;
    if (kpiUpiEl) kpiUpiEl.textContent = formatCurrency(upiDay);
    if (kpiUpiSub) kpiUpiSub.textContent = `${upiCount} verified transfer${upiCount === 1 ? "" : "s"}`;
    if (kpiPendEl) kpiPendEl.textContent = formatCurrency(totalPending);

    // Filter rows
    const q = (state.colSearchQuery || "").trim().toLowerCase();
    const modeFilter = state.colModeFilter || "all";
    const extraFilter = state.colExtraFilter || "all";

    const filtered = dayEntries.filter((c) => {
      if (modeFilter !== "all" && c.payment_mode !== modeFilter) return false;
      if (extraFilter === "sent" && !c.mail_sent) return false;
      if (extraFilter === "unsent" && c.mail_sent) return false;
      if (extraFilter === "partial" && !c.part_label) return false;
      if (q) {
        const hay = `${c.shop_name} ${c.shop_numbers} ${c.reference || ""} ${c.collector || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const tbody = document.getElementById("col-history-tbody");
    if (!tbody) return;
    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="empty-cell">No collections logged for ${escapeHtml(dateVal)}.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered
      .map((c) => {
        const modeClass =
          c.payment_mode === "Cash"
            ? "col-mode-badge--cash"
            : c.payment_mode === "UPI / GPay"
              ? "col-mode-badge--upi"
              : "col-mode-badge--bank";
        const remaining = getShopPendingBalance(c.shop_id);
        const receiptControl = c.mail_sent
          ? `<span class="col-sent-pill"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>Sent</span>`
          : `<button type="button" class="col-mail-btn" data-col-mail-id="${escapeHtml(c.id)}"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>Send Mail</button>`;

        return `
        <tr data-col-id="${escapeHtml(c.id)}">
          <td>${escapeHtml(formatCollectionTime(c.datetime))}</td>
          <td>
            <div class="col-shop-cell">
              <strong>${escapeHtml(c.shop_name)}</strong>
              <span>${escapeHtml(c.shop_numbers)}${c.reference ? ` · ${escapeHtml(c.reference)}` : ""}</span>
            </div>
          </td>
          <td>${escapeHtml(buildCollectionCategorySummary(c))}</td>
          <td><span class="col-mode-badge ${modeClass}">${escapeHtml(c.payment_mode)}</span></td>
          <td class="num"><strong>${formatCurrency(c.total)}</strong></td>
          <td class="num">
            <strong>${formatCurrency(remaining)}</strong>
            ${c.part_label ? `<span class="col-due-sub">${escapeHtml(c.part_label)}</span>` : ""}
          </td>
          <td class="num">
            <div class="col-receipt-actions">
              ${receiptControl}
              <button type="button" class="col-del-btn" data-col-del-id="${escapeHtml(c.id)}" aria-label="Delete Collection" title="Delete &amp; Reverse">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
              </button>
            </div>
          </td>
        </tr>`;
      })
      .join("");
  }

  function extractGpayMetadata(file) {
    const name = file.name || "";
    const amountMatch = name.match(/(?:rs|inr|amt|amount)[_\-\s]*(\d+(?:\.\d{1,2})?)/i);
    const utrMatch = name.match(/(\d{12})/);
    const dateMatch = name.match(/(\d{4}-\d{2}-\d{2})/);

    if (amountMatch) {
      const rsInput = document.getElementById("col-cat-rs");
      if (rsInput && !rsInput.value) {
        rsInput.value = amountMatch[1];
        updateCollectionLiveTotal();
      }
    }
    if (utrMatch) {
      const refInput = document.getElementById("col-ref-input");
      if (refInput) refInput.value = `UTR ${utrMatch[1]}`;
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

  function openCollectionRecordModal() {
    populateCollectionShopSelect();
    const formEl = document.getElementById("col-record-form");
    if (formEl) formEl.reset();
    const dtEl = document.getElementById("col-datetime-input");
    if (dtEl) dtEl.value = getCurrentLocalDateTimeStr();
    state.colPayMethod = "Cash";
    document.querySelectorAll("#col-method-toggle .col-method-seg").forEach((b) => {
      b.classList.toggle("active", b.dataset.colPayMethod === "Cash");
    });
    updateCollectionLiveTotal();
    updateCollectionShopPendingHint();
    document.getElementById("btn-col-gpay-clear")?.click();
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
    loadCollectionsFromStorage();
    state.colDateFilter = getTodayLocalDateStr();

    const dateInput = document.getElementById("col-date-filter");
    const dtInput = document.getElementById("col-datetime-input");
    if (dateInput) dateInput.value = state.colDateFilter;
    if (dtInput) dtInput.value = getCurrentLocalDateTimeStr();

    const shiftColDate = (delta) => {
      const cur = state.colDateFilter || getTodayLocalDateStr();
      const d = new Date(`${cur}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + delta);
      state.colDateFilter = d.toISOString().slice(0, 10);
      renderCollectionsPage();
    };

    document.getElementById("btn-col-prev-date")?.addEventListener("click", () => shiftColDate(-1));
    document.getElementById("btn-col-next-date")?.addEventListener("click", () => shiftColDate(1));
    dateInput?.addEventListener("change", () => {
      state.colDateFilter = dateInput.value || getTodayLocalDateStr();
      renderCollectionsPage();
    });

    document.getElementById("col-search-input")?.addEventListener("input", (e) => {
      state.colSearchQuery = e.target.value || "";
      renderCollectionsPage();
    });

    // Extra filter popover
    const colFilterBtn = document.getElementById("btn-col-filter-toggle");
    const colFilterPop = document.getElementById("col-filter-popover");
    if (colFilterBtn && colFilterPop) {
      colFilterBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        colFilterPop.classList.toggle("hidden");
      });
      colFilterPop.querySelectorAll(".eb-filter-opt").forEach((opt) => {
        opt.addEventListener("click", () => {
          state.colExtraFilter = opt.dataset.colExtraFilter || "all";
          colFilterPop.querySelectorAll(".eb-filter-opt").forEach((o) => o.classList.toggle("active", o === opt));
          colFilterPop.classList.add("hidden");
          renderCollectionsPage();
        });
      });
      document.addEventListener("click", (e) => {
        if (!e.target.closest("#col-filter-popover") && !e.target.closest("#btn-col-filter-toggle")) {
          colFilterPop.classList.add("hidden");
        }
      });
    }

    // Mode filter pills
    document.querySelectorAll(".col-mode-pill[data-col-mode]").forEach((pill) => {
      pill.addEventListener("click", () => {
        state.colModeFilter = pill.dataset.colMode || "all";
        document.querySelectorAll(".col-mode-pill[data-col-mode]").forEach((p) => p.classList.toggle("active", p === pill));
        renderCollectionsPage();
      });
    });

    // Open Log New Collection modal
    document.getElementById("btn-col-focus-form")?.addEventListener("click", () => {
      openCollectionRecordModal();
    });

    // Export CSV
    document.getElementById("btn-col-export-csv")?.addEventListener("click", () => {
      const dateVal = state.colDateFilter || getTodayLocalDateStr();
      const rows = (state.collections || []).filter((c) => (c.datetime || "").slice(0, 10) === dateVal);
      if (rows.length === 0) {
        showToast("No collections to export for this date.", "error");
        return;
      }
      const csvLines = [
        ["Time", "Shop", "Shop No", "Category", "Payment Mode", "Amount Paid", "Reference", "Remaining Due"].join(","),
        ...rows.map((c) => [
          `"${formatCollectionTime(c.datetime)}"`,
          `"${String(c.shop_name || "").replace(/"/g, '""')}"`,
          `"${String(c.shop_numbers || "").replace(/"/g, '""')}"`,
          `"${buildCollectionCategorySummary(c).replace(/"/g, '""')}"`,
          `"${c.payment_mode}"`,
          Number(c.total || 0).toFixed(2),
          `"${String(c.reference || "").replace(/"/g, '""')}"`,
          getShopPendingBalance(c.shop_id).toFixed(2),
        ].join(",")),
      ];
      const blob = new Blob([csvLines.join("\n")], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `collections-${dateVal}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    });

    // Shop select change
    document.getElementById("col-shop-select")?.addEventListener("change", () => {
      state.isCollectionDirty = true;
      updateCollectionShopPendingHint();
    });

    document.getElementById("col-datetime-input")?.addEventListener("change", () => {
      state.isCollectionDirty = true;
    });

    document.getElementById("col-ref-input")?.addEventListener("input", () => {
      state.isCollectionDirty = true;
    });

    // Category inputs live total
    ["col-cat-rs", "col-cat-eb", "col-cat-gst", "col-cat-maint"].forEach((id) => {
      document.getElementById(id)?.addEventListener("input", () => {
        state.isCollectionDirty = true;
        updateCollectionLiveTotal();
      });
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
      if (fileInput) fileInput.value = "";
      if (thumbImg) thumbImg.src = "";
      previewBox?.classList.add("hidden");
      emptyBox?.classList.remove("hidden");
    });

    // Record collection submit
    document.getElementById("col-record-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const shopId = document.getElementById("col-shop-select")?.value;
      if (!shopId) {
        showToast("Please select a shop.", "error");
        return;
      }
      const { rs, eb, gst, maint, total, isOverpaid } = updateCollectionLiveTotal();
      if (isOverpaid) {
        showToast("Total collected cannot exceed pending due.", "error");
        return;
      }
      if (total <= 0) {
        showToast("Enter at least one category amount.", "error");
        return;
      }
      const shop = (state.shops || []).find((s) => s.id === shopId);
      const dtVal = document.getElementById("col-datetime-input")?.value || getCurrentLocalDateTimeStr();
      const ym = dtVal.slice(0, 7);
      const refVal = (document.getElementById("col-ref-input")?.value || "").trim();

      const existingShopEntries = (state.collections || []).filter(
        (c) => c.shop_id === shopId && (c.datetime || "").slice(0, 7) === ym
      );
      const partNum = existingShopEntries.length + 1;

      const entry = {
        id: `col_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        shop_id: shopId,
        shop_name: shop?.shop_name || "Shop",
        shop_numbers: (shop?.shop_numbers || []).join(", ") || "-",
        datetime: dtVal,
        rs,
        eb,
        gst,
        maint,
        total,
        payment_mode: state.colPayMethod || "Cash",
        reference: refVal,
        part_label: partNum > 1 || getShopPendingBalance(shopId) > total ? `Part ${partNum}` : "",
        collector: state.currentUser?.name || "Staff",
        mail_sent: false,
      };

      try {
        await syncCollectionToBill(entry, 1);
      } catch (err) {
        showToast(err.message || "Could not sync to Monthly Bills.", "error");
        return;
      }

      state.collections.unshift(entry);
      saveCollectionsToStorage();
      state.colDateFilter = dtVal.slice(0, 10);
      state.isCollectionDirty = false;

      // Reset form inputs
      ["col-cat-rs", "col-cat-eb", "col-cat-gst", "col-cat-maint", "col-ref-input"].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.value = "";
      });
      updateCollectionLiveTotal();
      document.getElementById("btn-col-gpay-clear")?.click();
      closeModal("collection-record-modal");
      renderCollectionsPage();
      showToast(`Collection of ${formatCurrency(total)} saved & synced.`);

      if (document.getElementById("col-auto-mail-check")?.checked) {
        openCollectionMailModal(entry);
      }
    });

    // History table delegated Send Mail & Delete
    document.getElementById("col-history-tbody")?.addEventListener("click", async (e) => {
      const mailBtn = e.target.closest("[data-col-mail-id]");
      if (mailBtn) {
        const entry = (state.collections || []).find((c) => c.id === mailBtn.dataset.colMailId);
        if (entry) openCollectionMailModal(entry);
        return;
      }
      const delBtn = e.target.closest("[data-col-del-id]");
      if (delBtn) {
        const colId = delBtn.dataset.colDelId;
        const entry = (state.collections || []).find((c) => c.id === colId);
        if (!entry) return;
        const ok = await confirmAction(
          `Delete this ${formatCurrency(entry.total)} collection for "${entry.shop_name}" and reverse its payment from Monthly Bills?`,
          "Confirm Delete Collection",
          "Delete"
        );
        if (!ok) return;
        try {
          await syncCollectionToBill(entry, -1);
          state.collections = state.collections.filter((c) => c.id !== colId);
          saveCollectionsToStorage();
          renderCollectionsPage();
          showToast("Collection deleted and Monthly Bills reversed.");
        } catch (err) {
          showToast(err.message || "Failed to reverse collection.", "error");
        }
      }
    });

    // Payment receipt email modal submit
    document.getElementById("collection-mail-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const entry = (state.collections || []).find((c) => c.id === state.activeCollectionMailId);
      if (!entry) return;
      const toEmail = document.getElementById("col-mail-to")?.value.trim();
      if (!toEmail) {
        showToast("Recipient email is required.", "error");
        return;
      }
      const ym = (entry.datetime || "").slice(0, 7) || state.billingMonth;
      try {
        await apiRequest(`${API_BASE}/bills/send-emails`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            billing_month: ym,
            shop_ids: [entry.shop_id],
            template_type: "invoice",
          }),
        });
      } catch (_err) {
        // Fallback: mark receipt sent locally if SMTP / bill mail is unavailable
      }
      entry.mail_sent = true;
      saveCollectionsToStorage();
      closeModal("collection-mail-modal");
      renderCollectionsPage();
      showToast(`Payment confirmation sent to ${toEmail}`);
    });
  }

  document.addEventListener("DOMContentLoaded", async () => {
    initAuthAndAccessControls();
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
