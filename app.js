/**
 * Class Expectations Check-In — Application Logic
 * Zero-dependency, XSS-safe, responsive classroom web app.
 * Works standalone with localStorage OR live across Chromebooks with server.py.
 */
(function () {
  "use strict";

  const CONFIG = window.RUBRIC_CONFIG;
  const STORAGE_KEY = "hosford_class_expectations_submissions_v1";
  const LOCKS_KEY = "hosford_class_expectations_locks_v1";
  const SETTINGS_KEY = "hosford_class_expectations_settings_v1";
  const DEFAULT_TEACHER_PIN = "2026";

  const LEVEL_POINTS = {};
  const LEVEL_META = {};
  CONFIG.levels.forEach((lvl) => {
    LEVEL_POINTS[lvl.code] = lvl.points;
    LEVEL_META[lvl.code] = lvl;
  });

  // Lookup map + flat list for all observable indicators across all 3 standards
  const INDICATOR_LOOKUP = {};
  const ALL_INDICATORS = [];
  CONFIG.standards.forEach((std) => {
    CONFIG.levels.forEach((lvl) => {
      (std.levels[lvl.code] || []).forEach((ind) => {
        const entry = {
          id: ind.id,
          text: ind.text,
          standardId: std.id,
          standardShort: std.shortTitle,
          standardNum: std.number,
          levelCode: lvl.code,
          points: lvl.points,
          tone: lvl.tone,
          isPositive: lvl.points >= 3,
        };
        INDICATOR_LOOKUP[ind.id] = entry;
        ALL_INDICATORS.push(entry);
      });
    });
  });

  // ---------------------------------------------------------------------------
  // Utilities
  // ---------------------------------------------------------------------------

  function getTodayDateString() {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  }

  function formatDisplayDate(dateStr) {
    if (!dateStr) return "";
    const parts = dateStr.split("-").map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return dateStr;
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    return d.toLocaleDateString(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  }

  function formatTime(isoStr) {
    try {
      const d = new Date(isoStr);
      return d.toLocaleTimeString(undefined, {
        hour: "numeric",
        minute: "2-digit",
      });
    } catch {
      return "";
    }
  }

  function toneForStandardAvg(avg) {
    if (avg >= 3.5) return "hp";
    if (avg >= 2.5) return "pr";
    if (avg >= 1.5) return "cp";
    return "dp";
  }

  function generateId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }
    return "sub_" + Date.now() + "_" + Math.random().toString(36).slice(2, 9);
  }

  function escapeCsvCell(val) {
    const str = String(val == null ? "" : val);
    if (/[",\n\r]/.test(str)) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function el(tag, className, textContent) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (textContent !== undefined) node.textContent = textContent;
    return node;
  }

  function showToast(message, variant = "default") {
    const region = document.getElementById("toast-region");
    if (!region) return;
    const toast = el("div", "toast" + (variant !== "default" ? ` toast-${variant}` : ""), message);
    region.appendChild(toast);
    window.setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transition = "opacity 0.25s ease";
      window.setTimeout(() => toast.remove(), 260);
    }, 3200);
  }

  // ---------------------------------------------------------------------------
  // State & Storage Adapter (LocalStorage + Optional Classroom Server Sync)
  // ---------------------------------------------------------------------------

  const todayStr = getTodayDateString();
  const urlParams = new URLSearchParams(window.location.search);
  const studentOnlyMode = urlParams.get("view") === "student" && urlParams.get("lock") === "1";

  const state = {
    view: urlParams.get("view") === "teacher" ? "teacher" : "student",
    serverMode: false,
    submissions: [],
    locks: {},

    // Student draft state
    selectedPeriod: null,
    nickname: "",
    eqAnswer: "",
    ratings: {
      starting: null,
      during: null,
      end: null,
    },
    checkedIndicators: {
      starting: { HP: new Set(), PR: new Set(), CP: new Set(), DP: new Set() },
      during: { HP: new Set(), PR: new Set(), CP: new Set(), DP: new Set() },
      end: { HP: new Set(), PR: new Set(), CP: new Set(), DP: new Set() },
    },

    // Class Totals Dashboard state
    teacherPeriodFilter: "all", // "all" or 1..7
    teacherDateFilter: todayStr, // defaults to Today ("YYYY-MM-DD") or "all"
    rewardPointsGoal: 100,
    rewardLabel: "Class Reward Goal",
    teacherPin: DEFAULT_TEACHER_PIN,
    teacherUnlocked: false,
    hideNames: false,
    preProjectorHideNames: null,
    projectorMode: false,
    searchQuery: "",
  };

  let broadcastChannel = null;
  if ("BroadcastChannel" in window) {
    try {
      broadcastChannel = new BroadcastChannel("hosford_expectations_sync");
      broadcastChannel.onmessage = () => {
        loadLocalSubmissions();
        loadLocks();
        renderAll();
      };
    } catch {
      broadcastChannel = null;
    }
  }

  function loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (typeof parsed.rewardPointsGoal === "number" && parsed.rewardPointsGoal >= 12) {
        state.rewardPointsGoal = parsed.rewardPointsGoal;
      }
      if (typeof parsed.rewardLabel === "string" && parsed.rewardLabel.trim()) {
        state.rewardLabel = parsed.rewardLabel.trim();
      }
      if (typeof parsed.hideNames === "boolean") {
        state.hideNames = parsed.hideNames;
      }
      if (typeof parsed.teacherPin === "string" && parsed.teacherPin.trim().length >= 4) {
        state.teacherPin = parsed.teacherPin.trim();
      }
    } catch {
      // Ignore corrupt settings
    }
  }

  function saveSettings() {
    try {
      localStorage.setItem(
        SETTINGS_KEY,
        JSON.stringify({
          rewardPointsGoal: state.rewardPointsGoal,
          rewardLabel: state.rewardLabel,
          hideNames: state.hideNames,
          teacherPin: state.teacherPin,
        })
      );
    } catch {
      // Ignore quota errors
    }
  }

  function loadLocalSubmissions() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      state.submissions = Array.isArray(parsed) ? parsed : [];
    } catch {
      state.submissions = [];
    }
  }

  function saveLocalSubmissions() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.submissions));
      if (broadcastChannel) broadcastChannel.postMessage({ type: "updated" });
    } catch {
      showToast("Unable to save to browser storage.", "warn");
    }
  }

  function loadLocks() {
    try {
      const raw = localStorage.getItem(LOCKS_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      state.locks = parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      state.locks = {};
    }
  }

  function saveLocks() {
    try {
      localStorage.setItem(LOCKS_KEY, JSON.stringify(state.locks));
    } catch {
      // Ignore storage error
    }
  }

  function getPeriodLock(period) {
    if (!period) return null;
    const dayLocks = state.locks[todayStr];
    return dayLocks ? dayLocks[String(period)] || null : null;
  }

  function setPeriodLock(period, submission) {
    if (!state.locks[todayStr]) state.locks[todayStr] = {};
    state.locks[todayStr][String(period)] = {
      id: submission.id,
      period: submission.period,
      nickname: submission.nickname,
      eqResponse: submission.eqResponse,
      ratings: submission.ratings,
      scores: submission.scores,
      totalScore: submission.totalScore,
      indicators: submission.indicators,
      timestamp: submission.timestamp,
    };
    saveLocks();
  }

  function unlockPeriod(period) {
    if (state.locks[todayStr] && state.locks[todayStr][String(period)]) {
      delete state.locks[todayStr][String(period)];
      saveLocks();
    }
  }

  function unlockAllPeriodsToday() {
    if (state.locks[todayStr]) {
      delete state.locks[todayStr];
      saveLocks();
    }
  }

  // Optional live server detection (server.py)
  async function detectClassroomServer() {
    if (window.location.protocol === "file:") {
      updateSyncBadge(false);
      return false;
    }
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 1400);
      const resp = await fetch("/api/health", { signal: controller.signal, cache: "no-store" });
      window.clearTimeout(timer);
      if (resp.ok) {
        const data = await resp.json();
        if (data && data.status === "ok") {
          state.serverMode = true;
          updateSyncBadge(true);
          await syncFromServer();
          return true;
        }
      }
    } catch {
      // Standalone static mode
    }
    state.serverMode = false;
    updateSyncBadge(false);
    return false;
  }

  function updateSyncBadge(isLive) {
    const pill = document.getElementById("sync-status-pill");
    const text = document.getElementById("sync-status-text");
    if (!pill || !text) return;
    pill.classList.toggle("is-live", isLive);
    text.textContent = isLive ? "Live Classroom Server" : "Local Browser Mode";
    pill.title = isLive
      ? "Connected to local classroom server — all Chromebooks sync live"
      : "Saving in this browser's localStorage (run python3 server.py for multi-Chromebook live sync)";
  }

  async function syncFromServer() {
    if (!state.serverMode) return;
    try {
      const resp = await fetch("/api/submissions", { cache: "no-store" });
      if (!resp.ok) return;
      const data = await resp.json();
      if (Array.isArray(data.submissions)) {
        state.submissions = data.submissions;
        if (state.view === "teacher") {
          renderTeacherDashboard();
        }
      }
    } catch {
      // Keep current cached submissions on transient error
    }
  }

  async function persistSubmission(submission) {
    if (state.serverMode) {
      const resp = await fetch("/api/submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(submission),
      });
      if (!resp.ok) {
        throw new Error("Server failed to save submission");
      }
      await syncFromServer();
    } else {
      state.submissions.unshift(submission);
      saveLocalSubmissions();
    }
  }

  async function persistBulkSampleData(samples) {
    if (state.serverMode) {
      const resp = await fetch("/api/submissions/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ submissions: samples }),
      });
      if (resp.ok) {
        await syncFromServer();
        return;
      }
    }
    const existingIds = new Set(state.submissions.map((s) => s.id));
    const fresh = samples.filter((s) => !existingIds.has(s.id));
    state.submissions = [...fresh, ...state.submissions];
    saveLocalSubmissions();
  }

  async function removeSubmissionById(id) {
    if (state.serverMode) {
      await fetch(`/api/submissions/${encodeURIComponent(id)}`, { method: "DELETE" });
      await syncFromServer();
    } else {
      state.submissions = state.submissions.filter((s) => s.id !== id);
      saveLocalSubmissions();
    }
  }

  async function clearSubmissionsScope(scope) {
    if (state.serverMode) {
      await fetch("/api/submissions/clear", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(scope),
      });
      await syncFromServer();
    } else {
      if (scope.mode === "all") {
        state.submissions = [];
      } else if (scope.mode === "sample") {
        state.submissions = state.submissions.filter((s) => !s.isSample);
      } else if (scope.mode === "period") {
        state.submissions = state.submissions.filter((s) => {
          const samePeriod = Number(s.period) === Number(scope.period);
          const sameDate = scope.date === "all" || s.date === scope.date;
          return !(samePeriod && sameDate);
        });
      }
      saveLocalSubmissions();
    }
  }

  // ---------------------------------------------------------------------------
  // Teacher PIN Guard (Default PIN: 2026)
  // ---------------------------------------------------------------------------

  const pinDialog = document.getElementById("pin-dialog");
  const pinForm = document.getElementById("pin-form");
  const pinInput = document.getElementById("pin-input");
  const pinError = document.getElementById("pin-error");
  let pendingPinCallback = null;

  function updateTeacherPinUI() {
    const manageBar = document.getElementById("teacher-manage-bar");
    const badge = document.getElementById("teacher-pin-badge");
    const badgeText = document.getElementById("teacher-pin-badge-text");
    const toggleBtn = document.getElementById("btn-teacher-pin-toggle");
    const toggleLabel = document.getElementById("teacher-pin-btn-label");

    if (manageBar) manageBar.hidden = !state.teacherUnlocked;
    if (badge) badge.classList.toggle("is-unlocked", state.teacherUnlocked);
    if (badgeText) {
      badgeText.textContent = state.teacherUnlocked
        ? "Teacher Controls Unlocked"
        : "Display Mode (PIN to Manage)";
    }
    if (toggleBtn) {
      toggleBtn.className = state.teacherUnlocked ? "btn btn-secondary btn-sm" : "btn btn-primary btn-sm";
    }
    if (toggleLabel) {
      toggleLabel.textContent = state.teacherUnlocked ? "Lock Teacher Controls" : "Teacher Manage (PIN)";
    }
  }

  function requireTeacherPin(purposeText, onSuccess) {
    if (state.teacherUnlocked) {
      onSuccess();
      return;
    }
    document.getElementById("pin-dialog-desc").textContent =
      purposeText || "Enter the teacher PIN to manage periods, reward goals, or reset data.";
    pinInput.value = "";
    pinError.hidden = true;
    pendingPinCallback = onSuccess;

    if (typeof pinDialog.showModal === "function") {
      pinDialog.showModal();
    } else {
      pinDialog.setAttribute("open", "");
    }
    window.setTimeout(() => pinInput.focus(), 40);
  }

  function closePinDialog() {
    pendingPinCallback = null;
    if (typeof pinDialog.close === "function") {
      pinDialog.close();
    } else {
      pinDialog.removeAttribute("open");
    }
  }

  document.getElementById("pin-cancel").addEventListener("click", closePinDialog);
  pinDialog.addEventListener("click", (e) => {
    if (e.target === pinDialog) closePinDialog();
  });

  pinForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const entered = pinInput.value.trim();
    if (entered === state.teacherPin) {
      state.teacherUnlocked = true;
      updateTeacherPinUI();
      const cb = pendingPinCallback;
      closePinDialog();
      showToast("Teacher controls unlocked.", "success");
      if (typeof cb === "function") cb();
    } else {
      pinError.hidden = false;
      pinInput.select();
    }
  });

  // ---------------------------------------------------------------------------
  // Modal Dialog Controller (Native <dialog> with light-dismiss)
  // ---------------------------------------------------------------------------

  const confirmDialog = document.getElementById("confirm-dialog");
  let activeDialogCallback = null;

  function openConfirmDialog({ title, description, confirmLabel = "Confirm", danger = true, extraBuilder = null, onConfirm }) {
    document.getElementById("dialog-title").textContent = title;
    document.getElementById("dialog-desc").textContent = description;

    const extraContainer = document.getElementById("dialog-extra");
    extraContainer.textContent = "";
    if (typeof extraBuilder === "function") {
      extraBuilder(extraContainer);
    }

    const confirmBtn = document.getElementById("dialog-confirm");
    confirmBtn.textContent = confirmLabel;
    confirmBtn.className = danger ? "btn btn-danger" : "btn btn-primary";
    activeDialogCallback = onConfirm;

    if (typeof confirmDialog.showModal === "function") {
      confirmDialog.showModal();
    } else {
      confirmDialog.setAttribute("open", "");
    }
  }

  function closeConfirmDialog() {
    activeDialogCallback = null;
    if (typeof confirmDialog.close === "function") {
      confirmDialog.close();
    } else {
      confirmDialog.removeAttribute("open");
    }
  }

  document.getElementById("dialog-cancel").addEventListener("click", closeConfirmDialog);
  document.getElementById("dialog-confirm").addEventListener("click", async () => {
    const cb = activeDialogCallback;
    closeConfirmDialog();
    if (typeof cb === "function") {
      await cb();
    }
  });
  confirmDialog.addEventListener("click", (e) => {
    if (e.target === confirmDialog) {
      closeConfirmDialog();
    }
  });

  // ---------------------------------------------------------------------------
  // View Switching
  // ---------------------------------------------------------------------------

  function setView(viewName) {
    if (studentOnlyMode && viewName === "teacher") {
      return;
    }
    state.view = viewName === "teacher" ? "teacher" : "student";
    const isStudent = state.view === "student";

    document.getElementById("student-view").hidden = !isStudent;
    document.getElementById("teacher-view").hidden = isStudent;

    const tabStudent = document.getElementById("tab-student");
    const tabTeacher = document.getElementById("tab-teacher");
    tabStudent.classList.toggle("is-active", isStudent);
    tabStudent.setAttribute("aria-pressed", String(isStudent));
    tabTeacher.classList.toggle("is-active", !isStudent);
    tabTeacher.setAttribute("aria-pressed", String(!isStudent));

    if (!isStudent) {
      if (state.serverMode) syncFromServer();
      renderTeacherDashboard();
    } else {
      renderStudentTopbarState();
    }
  }

  // ---------------------------------------------------------------------------
  // STUDENT CHECK-IN VIEW RENDERING & INTERACTIONS
  // ---------------------------------------------------------------------------

  function renderPeriodPills() {
    const container = document.getElementById("student-period-pills");
    container.textContent = "";

    CONFIG.periods.forEach((p) => {
      const isSelected = state.selectedPeriod === p;
      const isLocked = Boolean(getPeriodLock(p));
      const btn = el("button", "period-pill");
      btn.type = "button";
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", String(isSelected));
      btn.dataset.period = String(p);
      btn.textContent = `P${p}`;
      btn.title = isLocked ? `Period ${p} (already submitted today)` : `Period ${p}`;

      if (isSelected) btn.classList.add("is-selected");
      if (isLocked) btn.classList.add("is-locked-period");

      btn.addEventListener("click", () => {
        state.selectedPeriod = p;
        clearValidationBanner();
        renderPeriodPills();
        renderStudentTopbarState();
      });

      container.appendChild(btn);
    });
  }

  function renderStudentTopbarState() {
    const lock = getPeriodLock(state.selectedPeriod);
    const lockedBanner = document.getElementById("locked-banner");
    const form = document.getElementById("checkin-form");

    if (lock) {
      lockedBanner.hidden = false;
      form.hidden = true;

      document.getElementById("locked-title").textContent = `Period ${lock.period} Check-In Submitted!`;
      const who = lock.nickname ? `${lock.nickname} · ` : "";
      document.getElementById("locked-subtitle").textContent =
        `${who}Submitted at ${formatTime(lock.timestamp)} today. This Chromebook is locked for Period ${lock.period} to prevent duplicate votes.`;
      document.getElementById("locked-score-chip").textContent = `${lock.totalScore} / ${CONFIG.maxScore}`;

      const summary = document.getElementById("locked-summary");
      summary.textContent = "";

      const chipsRow = el("div", "locked-summary-row");
      CONFIG.standards.forEach((std) => {
        const code = lock.ratings[std.id];
        const pts = lock.scores[std.id];
        const tone = LEVEL_META[code] ? LEVEL_META[code].tone : "";
        const checkedCount = lock.indicators && lock.indicators[std.id] ? lock.indicators[std.id].length : 0;
        const chip = el(
          "span",
          `mini-chip tone-${tone}`,
          `${std.shortTitle}: ${code} (${pts} pts${checkedCount ? ` · ${checkedCount} checked` : ""})`
        );
        chipsRow.appendChild(chip);
      });
      summary.appendChild(chipsRow);

      if (lock.eqResponse) {
        const quote = el("p", "locked-eq-quote", `“${lock.eqResponse}”`);
        summary.appendChild(quote);
      }
    } else {
      lockedBanner.hidden = true;
      form.hidden = false;
    }
  }

  function buildStandardsCards() {
    const container = document.getElementById("standards-container");
    container.textContent = "";

    CONFIG.standards.forEach((std) => {
      const card = el("section", "standard-card");
      card.id = `standard-card-${std.id}`;
      card.setAttribute("aria-labelledby", `std-heading-${std.id}`);

      const header = el("div", "standard-card-header");
      const titleWrap = el("div", "standard-title-wrap");
      const heading = el("h3", "standard-title", std.title);
      heading.id = `std-heading-${std.id}`;
      const desc = el("p", "standard-desc", std.description);
      titleWrap.append(heading, desc);

      const statusBadge = el("div", "standard-status-badge", "Select a rating");
      statusBadge.id = `std-badge-${std.id}`;
      statusBadge.setAttribute("aria-live", "polite");

      header.append(titleWrap, statusBadge);
      card.appendChild(header);

      const grid = el("div", "levels-grid");
      grid.id = `levels-grid-${std.id}`;

      CONFIG.levels.forEach((lvl) => {
        const col = el("div", `level-column tone-${lvl.tone}`);
        col.id = `col-${std.id}-${lvl.code}`;
        col.dataset.standard = std.id;
        col.dataset.level = lvl.code;

        const selectBtn = el("button", "level-select-btn");
        selectBtn.type = "button";
        selectBtn.setAttribute("aria-pressed", "false");
        selectBtn.id = `btn-level-${std.id}-${lvl.code}`;

        const headingGroup = el("div", "level-heading-group");
        const codeRow = el("div", "level-code-row");
        codeRow.append(
          el("span", "level-code-pill", lvl.code),
          el("span", "level-pts-text", `${lvl.points} ${lvl.points === 1 ? "Point" : "Points"}`)
        );
        headingGroup.append(codeRow, el("span", "level-fullname", lvl.fullName));

        const radioDot = el("span", "level-radio-dot");
        radioDot.setAttribute("aria-hidden", "true");
        radioDot.innerHTML =
          '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';

        selectBtn.append(headingGroup, radioDot);
        selectBtn.addEventListener("click", () => selectStandardLevel(std.id, lvl.code));
        col.appendChild(selectBtn);

        const ul = el("ul", "indicators-list");
        (std.levels[lvl.code] || []).forEach((ind) => {
          const li = el("li", "indicator-item");
          const label = el("label", "indicator-label");
          const checkbox = document.createElement("input");
          checkbox.type = "checkbox";
          checkbox.className = "indicator-checkbox";
          checkbox.value = ind.id;
          checkbox.id = `chk-${ind.id}`;
          checkbox.dataset.standard = std.id;
          checkbox.dataset.level = lvl.code;

          checkbox.addEventListener("change", () => {
            if (checkbox.checked && state.ratings[std.id] !== lvl.code) {
              selectStandardLevel(std.id, lvl.code);
            }
            const set = state.checkedIndicators[std.id][lvl.code];
            if (checkbox.checked) {
              set.add(ind.id);
            } else {
              set.delete(ind.id);
            }
            updateStandardVisuals(std.id);
          });

          label.append(checkbox, el("span", "", ind.text));
          li.appendChild(label);
          ul.appendChild(li);
        });

        col.appendChild(ul);
        grid.appendChild(col);
      });

      card.appendChild(grid);

      const errMsg = el(
        "div",
        "standard-error-msg",
        `Please select an overall rating level (HP, PR, CP, or DP) for ${std.shortTitle}.`
      );
      errMsg.id = `std-error-${std.id}`;
      errMsg.hidden = true;
      card.appendChild(errMsg);

      container.appendChild(card);
    });
  }

  function selectStandardLevel(stdId, levelCode) {
    state.ratings[stdId] = levelCode;
    const card = document.getElementById(`standard-card-${stdId}`);
    if (card) card.classList.remove("has-error");
    const err = document.getElementById(`std-error-${stdId}`);
    if (err) err.hidden = true;
    clearValidationBanner();

    updateStandardVisuals(stdId);
    updateLiveScoreDock();
  }

  function updateStandardVisuals(stdId) {
    const selectedLevel = state.ratings[stdId];
    const grid = document.getElementById(`levels-grid-${stdId}`);
    const badge = document.getElementById(`std-badge-${stdId}`);
    if (!grid || !badge) return;

    grid.classList.toggle("has-selection", Boolean(selectedLevel));

    CONFIG.levels.forEach((lvl) => {
      const col = document.getElementById(`col-${stdId}-${lvl.code}`);
      const btn = document.getElementById(`btn-level-${stdId}-${lvl.code}`);
      const isSelected = selectedLevel === lvl.code;
      if (col) col.classList.toggle("is-selected", isSelected);
      if (btn) btn.setAttribute("aria-pressed", String(isSelected));
    });

    if (selectedLevel) {
      const meta = LEVEL_META[selectedLevel];
      const count = state.checkedIndicators[stdId][selectedLevel].size;
      badge.className = `standard-status-badge tone-${meta.tone}`;
      badge.textContent = `${meta.shortLabel}${count > 0 ? ` · ${count} checked` : ""}`;
    } else {
      badge.className = "standard-status-badge";
      badge.textContent = "Select a rating";
    }
  }

  function updateLiveScoreDock() {
    let total = 0;
    let ratedCount = 0;
    const breakdownEl = document.getElementById("live-score-breakdown");
    breakdownEl.textContent = "";

    CONFIG.standards.forEach((std) => {
      const code = state.ratings[std.id];
      if (code) {
        const pts = LEVEL_POINTS[code];
        total += pts;
        ratedCount += 1;
        const tone = LEVEL_META[code].tone;
        breakdownEl.appendChild(el("span", `mini-chip tone-${tone}`, `${std.shortTitle}: ${code} (${pts})`));
      } else {
        breakdownEl.appendChild(el("span", "mini-chip", `${std.shortTitle}: —`));
      }
    });

    document.getElementById("live-total-number").textContent = String(total);
    const pct = Math.round((total / CONFIG.maxScore) * 100);
    document.getElementById("live-score-meter").style.width = `${pct}%`;

    const tierLabel = document.getElementById("live-tier-label");
    if (ratedCount === 0) {
      tierLabel.textContent = "Rate all 3 standards to calculate your class total";
    } else if (ratedCount < 3) {
      const left = 3 - ratedCount;
      tierLabel.textContent = `${left} more ${left === 1 ? "standard" : "standards"} to rate`;
    } else if (total >= 11) {
      tierLabel.textContent = "Outstanding teamwork! On track for class rewards!";
    } else if (total >= 9) {
      tierLabel.textContent = "Solid effort! Keep building toward class rewards.";
    } else if (total >= 6) {
      tierLabel.textContent = "Room to grow — share one idea in the EQ box above.";
    } else {
      tierLabel.textContent = "Tough class today — let's reset and work together tomorrow.";
    }
  }

  function clearValidationBanner() {
    const banner = document.getElementById("form-validation-banner");
    if (banner) {
      banner.hidden = true;
      banner.textContent = "";
    }
  }

  function resetStudentDraftForm() {
    state.eqAnswer = "";
    state.ratings = { starting: null, during: null, end: null };
    CONFIG.standards.forEach((std) => {
      CONFIG.levels.forEach((lvl) => {
        state.checkedIndicators[std.id][lvl.code].clear();
      });
    });

    document.getElementById("eq-answer").value = "";
    document.getElementById("eq-char-count").textContent = "0 / 300";
    document.getElementById("eq-error").hidden = true;
    clearValidationBanner();

    document.querySelectorAll(".indicator-checkbox").forEach((chk) => {
      chk.checked = false;
    });
    CONFIG.standards.forEach((std) => {
      updateStandardVisuals(std.id);
      const card = document.getElementById(`standard-card-${std.id}`);
      if (card) card.classList.remove("has-error");
      const err = document.getElementById(`std-error-${std.id}`);
      if (err) err.hidden = true;
    });

    updateLiveScoreDock();
  }

  async function handleStudentSubmit(event) {
    event.preventDefault();
    clearValidationBanner();

    const missing = [];
    let firstMissingEl = null;

    if (!state.selectedPeriod) {
      missing.push("select your Class Period (1–7)");
      firstMissingEl = document.querySelector(".student-topbar-card");
    }

    if (state.selectedPeriod && getPeriodLock(state.selectedPeriod)) {
      renderStudentTopbarState();
      return;
    }

    const eqInput = document.getElementById("eq-answer");
    const eqValue = eqInput.value.trim();
    const eqError = document.getElementById("eq-error");
    if (!eqValue) {
      eqError.hidden = false;
      missing.push("answer the Essential Question");
      if (!firstMissingEl) firstMissingEl = eqInput;
    } else {
      eqError.hidden = true;
    }

    CONFIG.standards.forEach((std) => {
      const card = document.getElementById(`standard-card-${std.id}`);
      const err = document.getElementById(`std-error-${std.id}`);
      if (!state.ratings[std.id]) {
        missing.push(`rate ${std.shortTitle}`);
        if (card) card.classList.add("has-error");
        if (err) err.hidden = false;
        if (!firstMissingEl) firstMissingEl = card;
      } else {
        if (card) card.classList.remove("has-error");
        if (err) err.hidden = true;
      }
    });

    if (missing.length > 0) {
      const banner = document.getElementById("form-validation-banner");
      banner.textContent = `Almost there! Please ${missing.join(", ")} before submitting.`;
      banner.hidden = false;
      if (firstMissingEl) {
        firstMissingEl.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      return;
    }

    const submitBtn = document.getElementById("btn-submit-rating");
    submitBtn.disabled = true;

    const scores = {};
    const selectedIndicators = {};
    let totalScore = 0;

    CONFIG.standards.forEach((std) => {
      const code = state.ratings[std.id];
      const pts = LEVEL_POINTS[code];
      scores[std.id] = pts;
      totalScore += pts;
      selectedIndicators[std.id] = Array.from(state.checkedIndicators[std.id][code]);
    });

    const submission = {
      id: generateId(),
      date: todayStr,
      timestamp: new Date().toISOString(),
      period: state.selectedPeriod,
      nickname: document.getElementById("student-nickname").value.trim(),
      eqResponse: eqValue,
      ratings: { ...state.ratings },
      scores,
      totalScore,
      indicators: selectedIndicators,
      isSample: false,
    };

    try {
      await persistSubmission(submission);
      setPeriodLock(submission.period, submission);
      resetStudentDraftForm();
      renderPeriodPills();
      renderStudentTopbarState();
      showToast(`Period ${submission.period} check-in submitted (${submission.totalScore}/12)!`, "success");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      showToast("Could not reach server. Saved locally instead.", "warn");
      state.submissions.unshift(submission);
      saveLocalSubmissions();
      setPeriodLock(submission.period, submission);
      resetStudentDraftForm();
      renderPeriodPills();
      renderStudentTopbarState();
    } finally {
      submitBtn.disabled = false;
    }
  }

  // ---------------------------------------------------------------------------
  // LIVE CLASS TOTALS DASHBOARD VIEW
  // ---------------------------------------------------------------------------

  function getDateFilteredSubmissions() {
    if (state.teacherDateFilter === "all") {
      return state.submissions;
    }
    return state.submissions.filter((s) => s.date === state.teacherDateFilter);
  }

  function getFilteredSubmissions() {
    const byDate = getDateFilteredSubmissions();
    if (state.teacherPeriodFilter === "all") {
      return byDate;
    }
    return byDate.filter((s) => Number(s.period) === Number(state.teacherPeriodFilter));
  }

  function getCumulativeSubmissionsForScope() {
    if (state.teacherPeriodFilter === "all") {
      return state.submissions;
    }
    return state.submissions.filter((s) => Number(s.period) === Number(state.teacherPeriodFilter));
  }

  function syncDateFilterControls() {
    const btnToday = document.getElementById("btn-date-today");
    const btnAll = document.getElementById("btn-date-all");
    const picker = document.getElementById("teacher-date-picker");

    const isToday = state.teacherDateFilter === todayStr;
    const isAll = state.teacherDateFilter === "all";

    btnToday.classList.toggle("is-active", isToday);
    btnAll.classList.toggle("is-active", isAll);
    picker.value = isAll ? "" : state.teacherDateFilter;
  }

  function renderTeacherPeriodTabs(dateSubmissions) {
    const container = document.getElementById("teacher-period-tabs");
    container.textContent = "";

    const countsByPeriod = {};
    CONFIG.periods.forEach((p) => (countsByPeriod[p] = 0));
    dateSubmissions.forEach((s) => {
      const p = Number(s.period);
      if (countsByPeriod[p] !== undefined) countsByPeriod[p] += 1;
    });

    const addTab = (value, label, count) => {
      const isActive = String(state.teacherPeriodFilter) === String(value);
      const btn = el("button", "filter-tab" + (isActive ? " is-active" : ""));
      btn.type = "button";
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", String(isActive));
      btn.append(document.createTextNode(label + " "), el("span", "tab-count", String(count)));
      btn.addEventListener("click", () => {
        state.teacherPeriodFilter = value;
        renderTeacherDashboard();
      });
      container.appendChild(btn);
    };

    addTab("all", "All Periods", dateSubmissions.length);
    CONFIG.periods.forEach((p) => addTab(p, `Period ${p}`, countsByPeriod[p]));
  }

  function renderTeacherDashboard() {
    updateTeacherPinUI();
    syncDateFilterControls();

    const dateSubmissions = getDateFilteredSubmissions();
    renderTeacherPeriodTabs(dateSubmissions);

    const filtered = getFilteredSubmissions();
    const emptyState = document.getElementById("teacher-empty-state");
    const contentWrap = document.getElementById("teacher-dashboard-content");

    const periodText =
      state.teacherPeriodFilter === "all" ? "All Periods" : `Period ${state.teacherPeriodFilter}`;
    const dateText =
      state.teacherDateFilter === "all"
        ? "All Dates"
        : state.teacherDateFilter === todayStr
        ? "Today"
        : formatDisplayDate(state.teacherDateFilter);

    if (filtered.length === 0) {
      emptyState.hidden = false;
      contentWrap.hidden = true;
      document.getElementById("empty-state-title").textContent = `No Check-Ins Yet for ${periodText} (${dateText})`;
      return;
    }

    emptyState.hidden = true;
    contentWrap.hidden = false;

    // 1. Combined Class Total (/12.0), Total Students Checked In, & All 3 Standard Averages (/4.0)
    const count = filtered.length;
    const filteredPointsSum = filtered.reduce((sum, s) => sum + Number(s.totalScore || 0), 0);
    const avgScore = filteredPointsSum / count;

    document.getElementById("kpi-avg-score").textContent = `${avgScore.toFixed(1)} / 12.0`;
    document.getElementById("kpi-avg-meter").style.width = `${Math.min(100, (avgScore / CONFIG.maxScore) * 100)}%`;
    document.getElementById("kpi-combined-meta").textContent = `${periodText} · ${dateText}`;

    document.getElementById("kpi-total-count").textContent = String(count);
    document.getElementById("kpi-period-scope").textContent =
      `${count === 1 ? "student" : "students"} checked in · ${periodText} (${dateText})`;

    CONFIG.standards.forEach((std) => {
      const stdSum = filtered.reduce((sum, s) => sum + Number((s.scores && s.scores[std.id]) || 0), 0);
      const stdAvg = stdSum / count;
      const tone = toneForStandardAvg(stdAvg);
      const pct = Math.min(100, (stdAvg / 4) * 100);

      document.getElementById(`kpi-std-${std.id}`).textContent = `${stdAvg.toFixed(1)} / 4.0`;
      const bar = document.getElementById(`kpi-bar-${std.id}`);
      bar.style.width = `${pct}%`;
      bar.className = `mini-std-fill tone-${tone}`;
      const meta = document.getElementById(`kpi-meta-${std.id}`);
      const levelLabel = stdAvg >= 3.5 ? "HP range" : stdAvg >= 2.5 ? "PR range" : stdAvg >= 1.5 ? "CP range" : "DP range";
      meta.textContent = `${levelLabel} · ${Math.round(pct)}% of max`;
    });

    // 2. Cumulative Class Reward Progress Bar
    renderCumulativeRewardProgress(periodText, dateText, filteredPointsSum);

    // 3. Most-Checked & Least-Checked Rubric Indicators Spotlight
    renderIndicatorsSpotlight(filtered);

    // 4. Scrollable EQ Answers Feed
    renderEqFeed(filtered);

    // 5. Period-by-Period Comparison Strip
    renderPeriodComparison(dateSubmissions);

    // 6. Detailed 3-Standard Breakdown Cards
    renderStandardsAnalytics(filtered);

    // 7. Individual Submissions Table
    renderSubmissionsTable(filtered);
  }

  function renderCumulativeRewardProgress(periodText, dateText, filteredPointsSum) {
    const cumulativeSubs = getCumulativeSubmissionsForScope();
    const cumulativePoints = cumulativeSubs.reduce((sum, s) => sum + Number(s.totalScore || 0), 0);
    const goal = Math.max(12, Number(state.rewardPointsGoal) || 100);
    const pctRaw = (cumulativePoints / goal) * 100;
    const pctDisplay = Math.round(pctRaw);
    const pctBar = Math.min(100, pctRaw);
    const goalMet = cumulativePoints >= goal;

    const card = document.getElementById("reward-progress-card");
    card.classList.toggle("is-goal-met", goalMet);

    document.getElementById("reward-eyebrow").textContent =
      `${periodText} · Cumulative Class Reward Progress`;
    document.getElementById("reward-progress-heading").textContent =
      state.rewardLabel || "Class Reward Goal";

    document.getElementById("reward-points-current").textContent = String(cumulativePoints);
    document.getElementById("reward-points-goal-text").textContent = `/ ${goal} pts`;
    document.getElementById("reward-pct-badge").textContent = `${pctDisplay}%`;

    const bar = document.getElementById("reward-progressbar");
    bar.setAttribute("aria-valuemax", String(goal));
    bar.setAttribute("aria-valuenow", String(cumulativePoints));
    document.getElementById("reward-bar-fill").style.width = `${pctBar}%`;

    const statusEl = document.getElementById("reward-status-text");
    if (goalMet) {
      statusEl.textContent = `Class Reward Goal Reached! (${cumulativePoints - goal} pts above target)`;
    } else {
      const remaining = goal - cumulativePoints;
      statusEl.textContent = `${remaining} more ${remaining === 1 ? "point" : "points"} needed to reach the ${goal}-point class reward goal!`;
    }

    const metaRight = document.getElementById("reward-meta-right");
    metaRight.textContent =
      state.teacherDateFilter === "all"
        ? `${cumulativeSubs.length} total check-ins across all dates`
        : `${dateText} added +${filteredPointsSum} pts · ${cumulativeSubs.length} cumulative check-ins`;
  }

  function renderIndicatorsSpotlight(filtered) {
    const total = filtered.length;
    const counts = {};
    ALL_INDICATORS.forEach((ind) => {
      counts[ind.id] = 0;
    });

    filtered.forEach((sub) => {
      if (!sub.indicators) return;
      Object.values(sub.indicators).forEach((arr) => {
        if (!Array.isArray(arr)) return;
        arr.forEach((indId) => {
          if (counts[indId] !== undefined) counts[indId] += 1;
        });
      });
    });

    const scored = ALL_INDICATORS.map((info) => ({
      info,
      count: counts[info.id] || 0,
    }));

    // Most-Checked: highest counts > 0 first
    const mostList = document.getElementById("most-checked-list");
    mostList.textContent = "";
    const topMost = scored
      .filter((item) => item.count > 0)
      .sort((a, b) => b.count - a.count || b.info.points - a.info.points)
      .slice(0, 6);

    if (topMost.length === 0) {
      mostList.appendChild(el("li", "card-subtitle", "No specific rubric checkboxes have been checked yet."));
    } else {
      topMost.forEach(({ info, count }) => {
        mostList.appendChild(buildSpotlightRow(info, count, total, true));
      });
    }

    // Least-Checked: lowest counts (highlighting missed positive HP/PR behaviors first on ties!)
    const leastList = document.getElementById("least-checked-list");
    leastList.textContent = "";
    const topLeast = [...scored]
      .sort((a, b) => {
        if (a.count !== b.count) return a.count - b.count;
        // Prioritize positive (HP/PR) behaviors that earned 0 checks so the class sees opportunities!
        if (a.info.isPositive !== b.info.isPositive) return a.info.isPositive ? -1 : 1;
        return b.info.points - a.info.points;
      })
      .slice(0, 6);

    topLeast.forEach(({ info, count }) => {
      leastList.appendChild(buildSpotlightRow(info, count, total, false));
    });
  }

  function buildSpotlightRow(info, count, total, showImpactTag) {
    const pct = total > 0 ? Math.round((count / total) * 100) : 0;
    const li = el("li", "indicator-freq-item");

    const row = el("div", "indicator-freq-row");
    const left = el("span", "indicator-freq-text");
    left.append(
      el("span", `indicator-freq-badge tone-${info.tone}`, info.levelCode),
      el("span", "std-mini-tag", `${info.standardShort}:`),
      document.createTextNode(info.text)
    );
    if (showImpactTag) {
      left.appendChild(
        el(
          "span",
          `impact-tag ${info.isPositive ? "impact-earned" : "impact-cost"}`,
          info.isPositive ? "Earned pts" : "Cost pts"
        )
      );
    }

    const right = el("span", "indicator-freq-count", `${count}/${total} (${pct}%)`);
    row.append(left, right);

    const bar = el("div", "indicator-freq-bar");
    const fill = el("div", `indicator-freq-fill tone-${info.tone}`);
    fill.style.width = `${pct}%`;
    bar.appendChild(fill);

    li.append(row, bar);
    return li;
  }

  function renderPeriodComparison(dateSubmissions) {
    const grid = document.getElementById("period-comparison-grid");
    grid.textContent = "";

    CONFIG.periods.forEach((p) => {
      const pSubs = dateSubmissions.filter((s) => Number(s.period) === p);
      const count = pSubs.length;
      const avg = count > 0 ? pSubs.reduce((sum, s) => sum + Number(s.totalScore || 0), 0) / count : 0;
      const heightPct = count > 0 ? Math.max(8, Math.round((avg / CONFIG.maxScore) * 100)) : 0;

      const isActive = Number(state.teacherPeriodFilter) === p;
      const btn = el("button", "period-bar-btn" + (isActive ? " is-active" : ""));
      btn.type = "button";
      btn.title =
        count > 0
          ? `Period ${p}: ${avg.toFixed(1)}/12 avg (${count} check-ins)`
          : `Period ${p}: No check-ins yet`;

      btn.addEventListener("click", () => {
        state.teacherPeriodFilter = isActive ? "all" : p;
        renderTeacherDashboard();
      });

      const scoreText = el("span", "period-bar-score", count > 0 ? avg.toFixed(1) : "—");
      const track = el("div", "period-bar-track");

      const fill = el("div", "period-bar-fill");
      fill.style.height = `${heightPct}%`;
      if (count > 0 && avg >= 9.5) {
        fill.classList.add("meets-goal");
      } else if (count > 0 && avg < 7) {
        fill.classList.add("is-low");
      }
      track.appendChild(fill);

      btn.append(
        scoreText,
        track,
        el("span", "period-bar-label", `P${p}`),
        el("span", "period-bar-votes", `${count}`)
      );
      grid.appendChild(btn);
    });
  }

  function renderStandardsAnalytics(filtered) {
    const grid = document.getElementById("standards-analytics-grid");
    grid.textContent = "";
    const total = filtered.length;

    CONFIG.standards.forEach((std) => {
      const card = el("article", "card std-analytics-card");

      const levelCounts = { HP: 0, PR: 0, CP: 0, DP: 0 };
      const indCounts = {};
      let sumPts = 0;

      filtered.forEach((sub) => {
        const code = sub.ratings && sub.ratings[std.id];
        if (code && levelCounts[code] !== undefined) {
          levelCounts[code] += 1;
          sumPts += LEVEL_POINTS[code];
        }
        const checked = (sub.indicators && sub.indicators[std.id]) || [];
        checked.forEach((indId) => {
          indCounts[indId] = (indCounts[indId] || 0) + 1;
        });
      });

      const avg = total > 0 ? sumPts / total : 0;

      const head = el("div", "std-analytics-head");
      head.appendChild(el("h4", "std-analytics-title", `${std.number}. ${std.shortTitle}`));
      const avgEl = el("div", "std-analytics-avg");
      avgEl.append(document.createTextNode(avg.toFixed(1)), el("span", "", " / 4.0"));
      head.appendChild(avgEl);
      card.appendChild(head);

      const distBar = el("div", "dist-bar");
      distBar.setAttribute("role", "img");
      distBar.setAttribute(
        "aria-label",
        `Rating distribution: HP ${levelCounts.HP}, PR ${levelCounts.PR}, CP ${levelCounts.CP}, DP ${levelCounts.DP}`
      );
      CONFIG.levels.forEach((lvl) => {
        const pct = total > 0 ? (levelCounts[lvl.code] / total) * 100 : 0;
        if (pct > 0) {
          const seg = el("div", `dist-seg tone-${lvl.tone}`);
          seg.style.width = `${pct}%`;
          seg.title = `${lvl.code}: ${levelCounts[lvl.code]} (${Math.round(pct)}%)`;
          distBar.appendChild(seg);
        }
      });
      card.appendChild(distBar);

      const legend = el("div", "dist-legend");
      CONFIG.levels.forEach((lvl) => {
        legend.appendChild(el("div", `dist-pill tone-${lvl.tone}`, `${lvl.code}: ${levelCounts[lvl.code]}`));
      });
      card.appendChild(legend);

      card.appendChild(el("h5", "top-indicators-heading", "Top Checked Indicators in This Standard"));

      const ranked = Object.entries(indCounts)
        .map(([id, cnt]) => ({ info: INDICATOR_LOOKUP[id], count: cnt }))
        .filter((x) => Boolean(x.info))
        .sort((a, b) => b.count - a.count)
        .slice(0, 4);

      if (ranked.length === 0) {
        card.appendChild(el("p", "card-subtitle", "No specific indicator checkboxes selected yet."));
      } else {
        const ul = el("ul", "indicator-freq-list");
        ranked.forEach(({ info, count: cnt }) => {
          const pct = Math.round((cnt / total) * 100);
          const li = el("li", "indicator-freq-item");

          const row = el("div", "indicator-freq-row");
          const left = el("span", "indicator-freq-text");
          left.append(
            el("span", `indicator-freq-badge tone-${info.tone}`, info.levelCode),
            document.createTextNode(info.text)
          );
          const right = el("span", "indicator-freq-count", `${cnt} (${pct}%)`);
          row.append(left, right);

          const bar = el("div", "indicator-freq-bar");
          const fill = el("div", `indicator-freq-fill tone-${info.tone}`);
          fill.style.width = `${pct}%`;
          bar.appendChild(fill);

          li.append(row, bar);
          ul.appendChild(li);
        });
        card.appendChild(ul);
      }

      grid.appendChild(card);
    });
  }

  function renderEqFeed(filtered) {
    const feed = document.getElementById("eq-wall-grid");
    feed.textContent = "";

    const withEq = filtered
      .filter((s) => s.eqResponse && s.eqResponse.trim().length > 0)
      .sort((a, b) => String(b.timestamp || "").localeCompare(String(a.timestamp || "")));

    document.getElementById("eq-wall-subtitle").textContent =
      `${withEq.length} student ${withEq.length === 1 ? "answer" : "answers"} · Scrollable live feed (${state.hideNames ? "names hidden" : "newest first"})`;

    withEq.forEach((sub) => {
      const card = el("article", "eq-note-card");
      card.appendChild(el("p", "eq-note-text", `“${sub.eqResponse}”`));

      const meta = el("div", "eq-note-meta");
      const authorLabel = state.hideNames
        ? `Period ${sub.period} Student · ${formatTime(sub.timestamp)}`
        : `${sub.nickname || "Anonymous"} · Period ${sub.period} · ${formatTime(sub.timestamp)}`;
      meta.append(
        el("span", "", authorLabel),
        el("span", "eq-note-score-pill", `${sub.totalScore} / 12`)
      );
      card.appendChild(meta);
      feed.appendChild(card);
    });
  }

  function renderSubmissionsTable(filtered) {
    const tbody = document.getElementById("submissions-table-body");
    tbody.textContent = "";

    const q = state.searchQuery.trim().toLowerCase();
    const rows = q
      ? filtered.filter((s) => {
          const hay = `${s.nickname || ""} ${s.eqResponse || ""} period ${s.period}`.toLowerCase();
          return hay.includes(q);
        })
      : filtered;

    if (rows.length === 0) {
      const tr = document.createElement("tr");
      const td = el("td", "", "No matching check-ins found.");
      td.colSpan = 9;
      td.style.textAlign = "center";
      td.style.padding = "20px";
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    rows.forEach((sub) => {
      const tr = document.createElement("tr");

      tr.appendChild(el("td", "", formatTime(sub.timestamp)));
      tr.appendChild(el("td", "", `P${sub.period}`));

      const displayName = state.hideNames ? "Hidden" : sub.nickname || "Anonymous";
      tr.appendChild(el("td", "", displayName));

      CONFIG.standards.forEach((std) => {
        const td = document.createElement("td");
        const code = (sub.ratings && sub.ratings[std.id]) || "—";
        const pts = (sub.scores && sub.scores[std.id]) || 0;
        const tone = LEVEL_META[code] ? LEVEL_META[code].tone : "";
        const checkedCount = (sub.indicators && sub.indicators[std.id] && sub.indicators[std.id].length) || 0;
        const tag = el("span", `level-tag tone-${tone}`, `${code} (${pts})`);
        tag.title = `${checkedCount} observable indicator${checkedCount === 1 ? "" : "s"} checked`;
        td.appendChild(tag);
        tr.appendChild(td);
      });

      tr.appendChild(el("td", "total-cell", `${sub.totalScore} / 12`));
      tr.appendChild(el("td", "eq-cell", sub.eqResponse || "—"));

      const actionTd = el("td", "col-actions");
      const delBtn = el("button", "icon-btn", "Remove");
      delBtn.type = "button";
      delBtn.addEventListener("click", () => {
        requireTeacherPin("Enter teacher PIN to remove a student check-in.", () => {
          openConfirmDialog({
            title: "Remove Check-In?",
            description: `Delete this Period ${sub.period} check-in (${sub.totalScore}/12)? This cannot be undone.`,
            confirmLabel: "Remove",
            danger: true,
            onConfirm: async () => {
              await removeSubmissionById(sub.id);
              renderTeacherDashboard();
              showToast("Check-in removed.");
            },
          });
        });
      });
      actionTd.appendChild(delBtn);
      tr.appendChild(actionTd);

      tbody.appendChild(tr);
    });
  }

  function exportFilteredCsv() {
    const rows = getFilteredSubmissions();
    if (rows.length === 0) {
      showToast("No responses to export for the current filter.", "warn");
      return;
    }

    const headers = [
      "Date",
      "Time",
      "Period",
      "Student",
      "Starting Level",
      "Starting Points",
      "Starting Indicators",
      "During Level",
      "During Points",
      "During Indicators",
      "End Level",
      "End Points",
      "End Indicators",
      "Total Score (/12)",
      "EQ Response",
    ];

    const indicatorTexts = (ids) =>
      (ids || [])
        .map((id) => (INDICATOR_LOOKUP[id] ? INDICATOR_LOOKUP[id].text : id))
        .join("; ");

    const lines = [headers.map(escapeCsvCell).join(",")];
    rows.forEach((sub) => {
      const row = [
        sub.date,
        formatTime(sub.timestamp),
        `Period ${sub.period}`,
        state.hideNames ? "Anonymous" : sub.nickname || "Anonymous",
        sub.ratings.starting,
        sub.scores.starting,
        indicatorTexts(sub.indicators && sub.indicators.starting),
        sub.ratings.during,
        sub.scores.during,
        indicatorTexts(sub.indicators && sub.indicators.during),
        sub.ratings.end,
        sub.scores.end,
        indicatorTexts(sub.indicators && sub.indicators.end),
        sub.totalScore,
        sub.eqResponse,
      ];
      lines.push(row.map(escapeCsvCell).join(","));
    });

    const blob = new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const periodSlug = state.teacherPeriodFilter === "all" ? "all-periods" : `period-${state.teacherPeriodFilter}`;
    link.href = url;
    link.download = `class-expectations-${state.teacherDateFilter}-${periodSlug}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast("CSV exported!", "success");
  }

  function openResetModal() {
    const periodLabel =
      state.teacherPeriodFilter === "all" ? null : `Period ${state.teacherPeriodFilter}`;
    const hasSamples = state.submissions.some((s) => s.isSample);

    let selectedResetAction = hasSamples ? "sample" : periodLabel ? "period" : "locks";

    openConfirmDialog({
      title: "Reset / Manage Classroom Periods",
      description: "Choose what you would like to reset:",
      confirmLabel: "Apply Reset",
      danger: true,
      extraBuilder: (container) => {
        const options = [];
        if (hasSamples) {
          options.push({
            value: "sample",
            label: "Remove sample demo data only (keep real student check-ins)",
          });
        }
        if (periodLabel) {
          options.push({
            value: "period",
            label: `Clear ${periodLabel} responses for current date filter`,
          });
        }
        options.push({
          value: "locks",
          label: "Unlock this Chromebook so it can submit again today",
        });
        options.push({
          value: "all",
          label: "Clear ALL stored check-ins (all periods & dates)",
        });

        options.forEach((opt, i) => {
          const lbl = el("label", "dialog-radio-option");
          const radio = document.createElement("input");
          radio.type = "radio";
          radio.name = "reset-scope";
          radio.value = opt.value;
          radio.checked = i === 0;
          if (i === 0) selectedResetAction = opt.value;
          radio.addEventListener("change", () => {
            selectedResetAction = opt.value;
          });
          lbl.append(radio, document.createTextNode(opt.label));
          container.appendChild(lbl);
        });
      },
      onConfirm: async () => {
        if (selectedResetAction === "locks") {
          unlockAllPeriodsToday();
          renderPeriodPills();
          renderStudentTopbarState();
          showToast("Chromebook submission locks cleared for today.", "success");
          return;
        }
        if (selectedResetAction === "sample") {
          await clearSubmissionsScope({ mode: "sample" });
          showToast("Sample data removed.");
        } else if (selectedResetAction === "period") {
          await clearSubmissionsScope({
            mode: "period",
            period: state.teacherPeriodFilter,
            date: state.teacherDateFilter,
          });
          showToast(`Cleared ${periodLabel} responses.`);
        } else if (selectedResetAction === "all") {
          await clearSubmissionsScope({ mode: "all" });
          unlockAllPeriodsToday();
          showToast("All stored data and device locks cleared.");
        }
        renderAll();
      },
    });
  }

  function renderAll() {
    renderPeriodPills();
    renderStudentTopbarState();
    updateLiveScoreDock();
    if (state.view === "teacher") {
      renderTeacherDashboard();
    }
  }

  // ---------------------------------------------------------------------------
  // Event Wiring & Bootstrap
  // ---------------------------------------------------------------------------

  function init() {
    document.getElementById("header-date-label").textContent =
      `${formatDisplayDate(todayStr)} · Zero-Login Classroom Portal`;

    loadSettings();
    loadLocalSubmissions();
    loadLocks();

    if (studentOnlyMode) {
      document.getElementById("view-switcher").hidden = true;
    }

    // Initialize Reward Goal & Label controls (inside PIN-protected Teacher Manage bar)
    const rewardGoalInput = document.getElementById("reward-points-goal-input");
    rewardGoalInput.value = String(state.rewardPointsGoal);
    rewardGoalInput.addEventListener("change", () => {
      const val = Math.max(12, Math.min(5000, Number(rewardGoalInput.value) || 100));
      state.rewardPointsGoal = val;
      rewardGoalInput.value = String(val);
      saveSettings();
      renderTeacherDashboard();
    });

    const rewardNameInput = document.getElementById("reward-name-input");
    rewardNameInput.value = state.rewardLabel;
    rewardNameInput.addEventListener("input", () => {
      state.rewardLabel = rewardNameInput.value.trim() || "Class Reward Goal";
      saveSettings();
      renderTeacherDashboard();
    });

    const hideNamesChk = document.getElementById("toggle-hide-names");
    hideNamesChk.checked = state.hideNames;
    hideNamesChk.addEventListener("change", () => {
      state.hideNames = hideNamesChk.checked;
      saveSettings();
      renderTeacherDashboard();
    });

    // View tabs
    document.getElementById("tab-student").addEventListener("click", () => setView("student"));
    document.getElementById("tab-teacher").addEventListener("click", () => setView("teacher"));

    // Teacher PIN unlock / lock toggle
    document.getElementById("btn-teacher-pin-toggle").addEventListener("click", () => {
      if (state.teacherUnlocked) {
        state.teacherUnlocked = false;
        updateTeacherPinUI();
        showToast("Teacher controls locked for classroom display.");
      } else {
        requireTeacherPin("Enter teacher PIN (default: 2026) to manage periods, reward goals, or reset data.", () => {
          renderTeacherDashboard();
        });
      }
    });

    // Date filters (Today / All Dates / Calendar Picker)
    document.getElementById("btn-date-today").addEventListener("click", () => {
      state.teacherDateFilter = todayStr;
      renderTeacherDashboard();
    });

    document.getElementById("btn-date-all").addEventListener("click", () => {
      state.teacherDateFilter = "all";
      renderTeacherDashboard();
    });

    document.getElementById("teacher-date-picker").addEventListener("change", (e) => {
      state.teacherDateFilter = e.target.value || todayStr;
      renderTeacherDashboard();
    });

    // EQ character counter
    const eqInput = document.getElementById("eq-answer");
    eqInput.addEventListener("input", () => {
      const len = eqInput.value.length;
      document.getElementById("eq-char-count").textContent = `${len} / 300`;
      if (eqInput.value.trim().length > 0) {
        document.getElementById("eq-error").hidden = true;
      }
    });

    // Student form submit
    document.getElementById("checkin-form").addEventListener("submit", handleStudentSubmit);

    // Unlock shared Chromebook button (protected by Teacher PIN)
    document.getElementById("btn-request-unlock").addEventListener("click", () => {
      const p = state.selectedPeriod;
      if (!p) return;
      requireTeacherPin(`Enter teacher PIN to unlock Period ${p} on this shared Chromebook.`, () => {
        openConfirmDialog({
          title: `Unlock Period ${p} on This Device?`,
          description: `Another student will be able to submit for Period ${p} on this Chromebook. Previously submitted responses stay saved on the Class Totals Dashboard.`,
          confirmLabel: `Unlock Period ${p}`,
          danger: false,
          onConfirm: () => {
            unlockPeriod(p);
            renderPeriodPills();
            renderStudentTopbarState();
            showToast(`Period ${p} unlocked on this device.`, "success");
          },
        });
      });
    });

    // Table search
    document.getElementById("table-search-input").addEventListener("input", (e) => {
      state.searchQuery = e.target.value;
      renderSubmissionsTable(getFilteredSubmissions());
    });

    // Projector Mode toggle
    document.getElementById("btn-projector-mode").addEventListener("click", () => {
      state.projectorMode = !state.projectorMode;
      document.body.classList.toggle("is-projector-mode", state.projectorMode);
      const btn = document.getElementById("btn-projector-mode");
      btn.setAttribute("aria-pressed", String(state.projectorMode));
      document.getElementById("projector-btn-label").textContent =
        state.projectorMode ? "Exit Projector Mode" : "Projector Mode";
      if (state.projectorMode) {
        state.preProjectorHideNames = state.hideNames;
        state.hideNames = true;
        hideNamesChk.checked = true;
        renderTeacherDashboard();
        showToast("Projector Mode on — student names hidden for display.");
      } else {
        if (state.preProjectorHideNames !== null) {
          state.hideNames = state.preProjectorHideNames;
          hideNamesChk.checked = state.hideNames;
          state.preProjectorHideNames = null;
        }
        renderTeacherDashboard();
        showToast("Exited Projector Mode.");
      }
    });

    // Copy student-only link
    document.getElementById("btn-copy-student-link").addEventListener("click", async () => {
      const base = window.location.href.split("?")[0].split("#")[0];
      const studentUrl = `${base}?view=student&lock=1`;
      try {
        await navigator.clipboard.writeText(studentUrl);
        showToast("Student-only link copied to clipboard!", "success");
      } catch {
        showToast(`Student link: ${studentUrl}`);
      }
    });

    document.getElementById("btn-export-csv").addEventListener("click", exportFilteredCsv);

    const handleLoadSample = () => {
      requireTeacherPin("Enter teacher PIN (default: 2026) to load classroom sample data.", async () => {
        const samples = window.generateSampleSubmissions(todayStr);
        await persistBulkSampleData(samples);
        state.teacherDateFilter = todayStr;
        state.teacherPeriodFilter = "all";
        renderTeacherDashboard();
        showToast("Loaded sample classroom data for Periods 1–7!", "success");
      });
    };
    document.getElementById("btn-load-sample").addEventListener("click", handleLoadSample);
    document.getElementById("btn-empty-load-sample").addEventListener("click", handleLoadSample);
    document.getElementById("btn-empty-go-student").addEventListener("click", () => setView("student"));

    document.getElementById("btn-open-reset").addEventListener("click", () => {
      requireTeacherPin("Enter teacher PIN (default: 2026) to reset or manage periods.", openResetModal);
    });

    // Cross-tab localStorage sync fallback
    window.addEventListener("storage", (e) => {
      if (e.key === STORAGE_KEY || e.key === LOCKS_KEY) {
        loadLocalSubmissions();
        loadLocks();
        renderAll();
      }
    });

    // Build initial UI
    buildStandardsCards();
    renderPeriodPills();
    updateLiveScoreDock();
    updateTeacherPinUI();
    setView(state.view);

    // Detect optional classroom Python server & enable 5s live dashboard polling
    detectClassroomServer().then((isLive) => {
      if (isLive) {
        window.setInterval(() => {
          if (state.view === "teacher" && !document.hidden) {
            syncFromServer();
          }
        }, 5000);
      }
    });
  }

  init();
})();
