(function () {
  "use strict";

  const STORAGE_KEY = "isp_oec_csd701c_quiz_v1";

  const DEFAULT_STATE = {
    answers: {},         // Exam mode single choice: { [qId]: "a"|"b"|"c"|"d" }
    attempts: {},        // Practice mode attempt sequence: { [qId]: string[] }
    marked: [],          // number[]
    currentId: 1,
    filterModule: "ALL",
    filterStatus: "all", // all | unanswered | marked | multi | incorrect | correct
    mode: "practice",    // practice | exam
    examSubmitted: false,
    theme: "light",
  };

  let questions = [];
  let state = loadState();

  // DOM refs
  const el = {
    selectModule: document.getElementById("select-module"),
    selectMode: document.getElementById("select-mode"),
    statusPills: document.querySelectorAll(".pill-btn"),
    examSubmitWrap: document.getElementById("exam-submit-wrap"),
    btnSubmitExam: document.getElementById("btn-submit-exam"),
    btnResumeExam: document.getElementById("btn-resume-exam"),

    statAnswered: document.getElementById("stat-answered"),
    statCorrect: document.getElementById("stat-correct"),
    statMulti: document.getElementById("stat-multi"),
    statWrong: document.getElementById("stat-wrong"),
    statAccuracy: document.getElementById("stat-accuracy"),
    statMarked: document.getElementById("stat-marked"),
    progressFill: document.getElementById("progress-bar-fill"),
    mobilePaletteCount: document.getElementById("mobile-palette-count"),

    emptyState: document.getElementById("empty-filter-state"),
    btnClearFilters: document.getElementById("btn-clear-filters"),
    questionCard: document.getElementById("question-card"),
    qNumberBadge: document.getElementById("q-number-badge"),
    qModuleBadge: document.getElementById("q-module-badge"),
    qStatusBadge: document.getElementById("q-status-badge"),
    btnMark: document.getElementById("btn-mark"),
    markLabel: document.getElementById("mark-label"),
    qText: document.getElementById("q-text"),
    qSourceNote: document.getElementById("q-source-note"),
    optionsList: document.getElementById("options-list"),
    feedbackBanner: document.getElementById("feedback-banner"),
    btnPrev: document.getElementById("btn-prev"),
    btnNext: document.getElementById("btn-next"),
    btnClearOne: document.getElementById("btn-clear-one"),

    paletteDrawer: document.getElementById("palette-drawer"),
    paletteSubtitle: document.getElementById("palette-subtitle"),
    paletteGrid: document.getElementById("palette-grid"),
    drawerBackdrop: document.getElementById("drawer-backdrop"),
    btnTogglePalette: document.getElementById("btn-toggle-palette"),
    btnClosePalette: document.getElementById("btn-close-palette"),

    btnTheme: document.getElementById("btn-theme"),
    themeIcon: document.getElementById("theme-icon"),
    btnStats: document.getElementById("btn-stats"),
    modalAnalytics: document.getElementById("modal-analytics"),
    analyticsBody: document.getElementById("analytics-body"),
    btnCloseAnalytics: document.getElementById("btn-close-analytics"),

    btnReset: document.getElementById("btn-reset"),
    modalReset: document.getElementById("modal-reset"),
    btnCloseReset: document.getElementById("btn-close-reset"),
    btnResetAnswers: document.getElementById("btn-reset-answers"),
    btnResetAll: document.getElementById("btn-reset-all"),
    btnCancelReset: document.getElementById("btn-cancel-reset"),
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_STATE };
      const parsed = JSON.parse(raw);
      const answers = parsed.answers && typeof parsed.answers === "object" ? parsed.answers : {};
      const attempts = parsed.attempts && typeof parsed.attempts === "object" ? parsed.attempts : {};
      // Migrate any legacy answers without attempts into attempts
      for (const [k, v] of Object.entries(answers)) {
        if (!Array.isArray(attempts[k]) && typeof v === "string") {
          attempts[k] = [v];
        }
      }
      return {
        ...DEFAULT_STATE,
        ...parsed,
        answers,
        attempts,
        marked: Array.isArray(parsed.marked) ? parsed.marked : [],
      };
    } catch {
      return { ...DEFAULT_STATE };
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.warn("Could not persist state to localStorage:", err);
    }
  }

  async function loadQuestions() {
    if (window.location.protocol !== "file:") {
      try {
        const res = await fetch("./questions.json", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          if (data && Array.isArray(data.questions)) {
            return data.questions;
          }
        }
      } catch (e) {
        // Fallback below
      }
    }
    if (window.ISP_QUIZ_DATA && Array.isArray(window.ISP_QUIZ_DATA.questions)) {
      return window.ISP_QUIZ_DATA.questions;
    }
    throw new Error("Unable to load questions.json or fallback dataset.");
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    el.themeIcon.innerHTML = theme === "dark" ? "&#9728;" : "&#9790;";
  }

  /**
   * Returns status for a question in the active mode:
   * - "ungraded" (incompleteInSource)
   * - "unanswered"
   * - "correct" (green: solved on 1st try in practice, or correct in submitted exam)
   * - "multi" (blue: solved after >=1 wrong attempts in practice)
   * - "wrong" (red: wrong attempt(s) without correct yet in practice, or wrong in submitted exam)
   * - "pending" (answered in unsubmitted exam)
   */
  function getQuestionState(q) {
    if (q.incompleteInSource || !q.correct) return "ungraded";

    if (state.mode === "exam") {
      const chosen = state.answers[q.id];
      if (!chosen) return "unanswered";
      if (!state.examSubmitted) return "pending";
      return chosen === q.correct ? "correct" : "wrong";
    }

    // Practice mode: retry until correct
    const att = state.attempts[q.id] || [];
    if (att.length === 0) return "unanswered";
    const solved = att.includes(q.correct);
    if (solved) {
      return att.length === 1 ? "correct" : "multi";
    }
    return "wrong";
  }

  function getFilteredQuestions() {
    const markedSet = new Set(state.marked);
    return questions.filter((q) => {
      if (state.filterModule !== "ALL" && q.module !== state.filterModule) {
        return false;
      }
      const qs = getQuestionState(q);
      switch (state.filterStatus) {
        case "unanswered":
          return qs === "unanswered";
        case "marked":
          return markedSet.has(q.id);
        case "multi":
          return qs === "multi";
        case "incorrect":
          return qs === "wrong";
        case "correct":
          return qs === "correct";
        default:
          return true;
      }
    });
  }

  function populateModules() {
    const counts = new Map();
    for (const q of questions) {
      counts.set(q.module, (counts.get(q.module) || 0) + 1);
    }
    el.selectModule.innerHTML = `<option value="ALL">All Modules (${questions.length})</option>`;
    for (const [mod, count] of counts.entries()) {
      const opt = document.createElement("option");
      opt.value = mod;
      opt.textContent = `${mod} (${count})`;
      el.selectModule.appendChild(opt);
    }
    el.selectModule.value = state.filterModule;
  }

  function updateStats() {
    const gradable = questions.filter((q) => !q.incompleteInSource && q.correct);
    let completed = 0;
    let firstTry = 0;
    let multiTry = 0;
    let wrongCount = 0;
    let attemptedAny = 0;

    for (const q of gradable) {
      const qs = getQuestionState(q);
      if (qs === "correct") {
        completed += 1;
        firstTry += 1;
        attemptedAny += 1;
      } else if (qs === "multi") {
        completed += 1;
        multiTry += 1;
        attemptedAny += 1;
      } else if (qs === "wrong") {
        wrongCount += 1;
        attemptedAny += 1;
        if (state.mode === "exam") completed += 1;
      } else if (qs === "pending") {
        completed += 1;
      }
    }

    const totalAll = questions.length;
    const hideScore = state.mode === "exam" && !state.examSubmitted;

    el.statAnswered.textContent = `${completed} / ${totalAll}`;
    el.statCorrect.textContent = hideScore ? "—" : String(firstTry);
    el.statMulti.textContent = state.mode === "exam" ? "—" : String(multiTry);
    el.statWrong.textContent = hideScore ? "—" : String(wrongCount);
    el.statAccuracy.textContent =
      hideScore || attemptedAny === 0 ? "—" : `${Math.round((firstTry / attemptedAny) * 100)}%`;
    el.statMarked.textContent = String(state.marked.length);

    const pct = totalAll > 0 ? Math.round((completed / totalAll) * 100) : 0;
    el.progressFill.style.width = `${pct}%`;
    el.mobilePaletteCount.textContent = `${completed}/${totalAll}`;
  }

  function renderPalette(filtered) {
    const markedSet = new Set(state.marked);

    el.paletteSubtitle.textContent = `Showing ${filtered.length} of ${questions.length}`;
    el.paletteGrid.innerHTML = "";

    const frag = document.createDocumentFragment();
    for (const q of filtered) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "q-tile";
      btn.textContent = String(q.id);
      btn.title = `Q${q.id} (${q.roman}) - ${q.module}`;

      const qs = getQuestionState(q);
      if (qs === "correct") btn.classList.add("correct");
      else if (qs === "multi") btn.classList.add("multi-correct");
      else if (qs === "wrong") btn.classList.add("wrong");
      else if (qs === "pending") btn.classList.add("answered");

      if (q.id === state.currentId) btn.classList.add("current");
      if (markedSet.has(q.id)) btn.classList.add("marked");

      btn.addEventListener("click", () => {
        state.currentId = q.id;
        saveState();
        renderAll();
        closeDrawer();
      });

      frag.appendChild(btn);
    }
    el.paletteGrid.appendChild(frag);
  }

  function renderQuestion(filtered) {
    if (filtered.length === 0) {
      el.questionCard.classList.add("hidden");
      el.emptyState.classList.remove("hidden");
      return;
    }

    el.emptyState.classList.add("hidden");
    el.questionCard.classList.remove("hidden");

    let currentIdx = filtered.findIndex((q) => q.id === state.currentId);
    if (currentIdx === -1) {
      currentIdx = 0;
      state.currentId = filtered[0].id;
      saveState();
    }

    const q = filtered[currentIdx];
    const qs = getQuestionState(q);
    const isMarked = state.marked.includes(q.id);
    const practiceAtt = state.attempts[q.id] || [];
    const examChosen = state.answers[q.id] || null;

    el.qNumberBadge.textContent = `Q${q.id} (${q.roman}) \u2022 ${currentIdx + 1}/${filtered.length}`;
    el.qModuleBadge.textContent = q.module;

    // Status badge
    el.qStatusBadge.className = "badge";
    if (qs === "ungraded") {
      el.qStatusBadge.textContent = "Source QB Incomplete";
      el.qStatusBadge.classList.add("badge-warning");
    } else if (qs === "correct") {
      el.qStatusBadge.textContent = state.mode === "practice" ? "Correct (1st Try)" : "Correct";
      el.qStatusBadge.classList.add("badge-success");
    } else if (qs === "multi") {
      el.qStatusBadge.textContent = `Correct (${practiceAtt.length} Attempts)`;
      el.qStatusBadge.classList.add("badge-info");
    } else if (qs === "wrong") {
      el.qStatusBadge.textContent =
        state.mode === "practice"
          ? `Try Again (${practiceAtt.length} Wrong)`
          : "Incorrect";
      el.qStatusBadge.classList.add("badge-danger");
    } else if (qs === "pending") {
      el.qStatusBadge.textContent = "Answered";
      el.qStatusBadge.classList.add("badge-primary");
    } else {
      el.qStatusBadge.classList.add("hidden");
    }

    // Mark button
    el.btnMark.classList.toggle("marked", isMarked);
    el.btnMark.setAttribute("aria-pressed", String(isMarked));
    el.btnMark.querySelector(".star-icon").innerHTML = isMarked ? "&#9733;" : "&#9734;";
    el.markLabel.textContent = isMarked ? "Marked" : "Mark";

    el.qText.textContent = q.question;

    if (q.note) {
      el.qSourceNote.textContent = q.note;
      el.qSourceNote.classList.remove("hidden");
    } else {
      el.qSourceNote.classList.add("hidden");
    }

    // Options rendering
    el.optionsList.innerHTML = "";
    const keys = Object.keys(q.options);
    const practiceSolved = qs === "correct" || qs === "multi";
    const examLocked = state.mode === "exam" && state.examSubmitted;

    for (const key of keys) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "option-btn";

      if (state.mode === "exam") {
        btn.disabled = examLocked;
        const isChosen = examChosen === key;
        const isCorrectOpt = q.correct === key;
        if (examLocked && examChosen && !q.incompleteInSource) {
          if (isCorrectOpt) btn.classList.add("correct");
          else if (isChosen) btn.classList.add("wrong");
        } else if (isChosen) {
          btn.classList.add("selected");
        }
      } else {
        // Practice mode: do NOT reveal correct answer on wrong attempts
        const wasTried = practiceAtt.includes(key);
        const isCorrectOpt = q.correct === key;
        if (wasTried) {
          if (isCorrectOpt) {
            btn.classList.add(practiceAtt.length === 1 ? "correct" : "multi-correct");
          } else {
            btn.classList.add("wrong");
          }
        }
        // Disable if question already solved, or this wrong option was already tried, or ungraded
        btn.disabled = practiceSolved || wasTried || q.incompleteInSource;
      }

      const keySpan = document.createElement("span");
      keySpan.className = "option-key";
      keySpan.textContent = key;

      const labelSpan = document.createElement("span");
      labelSpan.className = "option-label";
      labelSpan.textContent = q.options[key];

      btn.appendChild(keySpan);
      btn.appendChild(labelSpan);

      btn.addEventListener("click", () => selectOption(q.id, key));
      el.optionsList.appendChild(btn);
    }

    // Feedback banner
    if (state.mode === "exam") {
      if (examLocked && examChosen && !q.incompleteInSource) {
        const ok = examChosen === q.correct;
        el.feedbackBanner.className = `feedback-banner ${ok ? "correct" : "wrong"}`;
        el.feedbackBanner.textContent = ok
          ? `Correct! Option (${q.correct.toUpperCase()}) is the right answer.`
          : `Incorrect. Correct answer is (${q.correct.toUpperCase()}) ${q.options[q.correct]}.`;
      } else {
        el.feedbackBanner.className = "feedback-banner hidden";
        el.feedbackBanner.textContent = "";
      }
    } else {
      if (qs === "correct") {
        el.feedbackBanner.className = "feedback-banner correct";
        el.feedbackBanner.textContent = `Correct on first try! Option (${q.correct.toUpperCase()}) is the right answer.`;
      } else if (qs === "multi") {
        el.feedbackBanner.className = "feedback-banner multi-correct";
        el.feedbackBanner.textContent = `Correct in ${practiceAtt.length} attempts! Option (${q.correct.toUpperCase()}) is right — marked in blue for review.`;
      } else if (qs === "wrong") {
        el.feedbackBanner.className = "feedback-banner wrong";
        el.feedbackBanner.textContent = `Incorrect (${practiceAtt.length} wrong attempt${practiceAtt.length > 1 ? "s" : ""}). Keep trying until you find the correct answer!`;
      } else {
        el.feedbackBanner.className = "feedback-banner hidden";
        el.feedbackBanner.textContent = "";
      }
    }

    el.btnPrev.disabled = currentIdx <= 0;
    el.btnNext.disabled = currentIdx >= filtered.length - 1;
    const hasProgress = state.mode === "exam" ? Boolean(examChosen) : practiceAtt.length > 0;
    el.btnClearOne.disabled = !hasProgress || examLocked;
  }

  function renderControls() {
    el.selectMode.value = state.mode;
    el.statusPills.forEach((pill) => {
      pill.classList.toggle("active", pill.dataset.filter === state.filterStatus);
    });

    if (state.mode === "exam") {
      el.examSubmitWrap.classList.remove("hidden");
      el.btnSubmitExam.classList.toggle("hidden", state.examSubmitted);
      el.btnResumeExam.classList.toggle("hidden", !state.examSubmitted);
    } else {
      el.examSubmitWrap.classList.add("hidden");
    }
  }

  function renderAll() {
    renderControls();
    updateStats();
    const filtered = getFilteredQuestions();
    renderQuestion(filtered);
    renderPalette(filtered);
  }

  function selectOption(qId, key) {
    const q = questions.find((item) => item.id === qId);
    if (!q || q.incompleteInSource) return;

    if (state.mode === "exam") {
      if (state.examSubmitted) return;
      state.answers[qId] = key;
    } else {
      const att = state.attempts[qId] || [];
      // Stop recording once correct answer has been found, or if key already tried
      if (att.includes(q.correct) || att.includes(key)) return;
      state.attempts[qId] = [...att, key];
    }
    saveState();
    renderAll();
  }

  function toggleMark(qId) {
    const idx = state.marked.indexOf(qId);
    if (idx === -1) state.marked.push(qId);
    else state.marked.splice(idx, 1);
    saveState();
    renderAll();
  }

  function moveQuestion(delta) {
    const filtered = getFilteredQuestions();
    const idx = filtered.findIndex((q) => q.id === state.currentId);
    const nextIdx = idx + delta;
    if (nextIdx >= 0 && nextIdx < filtered.length) {
      state.currentId = filtered[nextIdx].id;
      saveState();
      renderAll();
    }
  }

  function openDrawer() {
    el.paletteDrawer.classList.add("open");
    el.drawerBackdrop.classList.remove("hidden");
  }

  function closeDrawer() {
    el.paletteDrawer.classList.remove("open");
    el.drawerBackdrop.classList.add("hidden");
  }

  function renderAnalytics() {
    const modStats = new Map();
    for (const q of questions) {
      if (!modStats.has(q.module)) {
        modStats.set(q.module, { total: 0, completed: 0, firstTry: 0, multiTry: 0, marked: 0 });
      }
      const s = modStats.get(q.module);
      s.total += 1;
      const qs = getQuestionState(q);
      if (qs === "correct") {
        s.completed += 1;
        s.firstTry += 1;
      } else if (qs === "multi") {
        s.completed += 1;
        s.multiTry += 1;
      } else if (qs === "wrong" && state.mode === "exam") {
        s.completed += 1;
      } else if (qs === "pending") {
        s.completed += 1;
      }
      if (state.marked.includes(q.id)) s.marked += 1;
    }

    const hideScore = state.mode === "exam" && !state.examSubmitted;
    let rows = "";
    for (const [mod, s] of modStats.entries()) {
      const acc = !hideScore && s.completed > 0 ? `${Math.round((s.firstTry / s.completed) * 100)}%` : "—";
      rows += `
        <tr>
          <td><strong>${escapeHtml(mod)}</strong></td>
          <td>${s.completed} / ${s.total}</td>
          <td>${hideScore ? "—" : s.firstTry}</td>
          <td>${state.mode === "exam" ? "—" : s.multiTry}</td>
          <td>${acc}</td>
          <td>${s.marked}</td>
          <td><button class="btn btn-ghost jump-mod-btn" data-mod="${escapeHtml(mod)}" type="button">Practice</button></td>
        </tr>
      `;
    }

    el.analyticsBody.innerHTML = `
      <table class="analytics-table">
        <thead>
          <tr>
            <th>Module</th>
            <th>Completed</th>
            <th>1st Try</th>
            <th>Multi-Try</th>
            <th>1st-Try Acc.</th>
            <th>Marked</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    `;

    el.analyticsBody.querySelectorAll(".jump-mod-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.filterModule = btn.dataset.mod;
        state.filterStatus = "all";
        el.selectModule.value = state.filterModule;
        const filtered = getFilteredQuestions();
        if (filtered.length > 0) state.currentId = filtered[0].id;
        saveState();
        el.modalAnalytics.classList.add("hidden");
        renderAll();
      });
    });
  }

  function escapeHtml(str) {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function bindEvents() {
    el.selectModule.addEventListener("change", () => {
      state.filterModule = el.selectModule.value;
      const filtered = getFilteredQuestions();
      if (filtered.length > 0 && !filtered.some((q) => q.id === state.currentId)) {
        state.currentId = filtered[0].id;
      }
      saveState();
      renderAll();
    });

    el.selectMode.addEventListener("change", () => {
      state.mode = el.selectMode.value;
      if (state.mode === "practice") state.examSubmitted = false;
      saveState();
      renderAll();
    });

    el.statusPills.forEach((pill) => {
      pill.addEventListener("click", () => {
        state.filterStatus = pill.dataset.filter;
        const filtered = getFilteredQuestions();
        if (filtered.length > 0 && !filtered.some((q) => q.id === state.currentId)) {
          state.currentId = filtered[0].id;
        }
        saveState();
        renderAll();
      });
    });

    el.btnClearFilters.addEventListener("click", () => {
      state.filterModule = "ALL";
      state.filterStatus = "all";
      el.selectModule.value = "ALL";
      state.currentId = questions[0]?.id || 1;
      saveState();
      renderAll();
    });

    el.btnMark.addEventListener("click", () => toggleMark(state.currentId));
    el.btnPrev.addEventListener("click", () => moveQuestion(-1));
    el.btnNext.addEventListener("click", () => moveQuestion(1));

    el.btnClearOne.addEventListener("click", () => {
      if (state.mode === "exam") {
        if (state.examSubmitted) return;
        delete state.answers[state.currentId];
      } else {
        delete state.attempts[state.currentId];
      }
      saveState();
      renderAll();
    });

    el.btnSubmitExam.addEventListener("click", () => {
      state.examSubmitted = true;
      saveState();
      renderAll();
    });

    el.btnResumeExam.addEventListener("click", () => {
      state.examSubmitted = false;
      saveState();
      renderAll();
    });

    el.btnTogglePalette.addEventListener("click", openDrawer);
    el.btnClosePalette.addEventListener("click", closeDrawer);
    el.drawerBackdrop.addEventListener("click", closeDrawer);

    el.btnTheme.addEventListener("click", () => {
      state.theme = state.theme === "dark" ? "light" : "dark";
      applyTheme(state.theme);
      saveState();
    });

    el.btnStats.addEventListener("click", () => {
      renderAnalytics();
      el.modalAnalytics.classList.remove("hidden");
    });
    el.btnCloseAnalytics.addEventListener("click", () => el.modalAnalytics.classList.add("hidden"));

    el.btnReset.addEventListener("click", () => el.modalReset.classList.remove("hidden"));
    el.btnCloseReset.addEventListener("click", () => el.modalReset.classList.add("hidden"));
    el.btnCancelReset.addEventListener("click", () => el.modalReset.classList.add("hidden"));

    el.btnResetAnswers.addEventListener("click", () => {
      state.answers = {};
      state.attempts = {};
      state.examSubmitted = false;
      saveState();
      el.modalReset.classList.add("hidden");
      renderAll();
    });

    el.btnResetAll.addEventListener("click", () => {
      state.answers = {};
      state.attempts = {};
      state.marked = [];
      state.examSubmitted = false;
      state.filterModule = "ALL";
      state.filterStatus = "all";
      state.currentId = questions[0]?.id || 1;
      el.selectModule.value = "ALL";
      saveState();
      el.modalReset.classList.add("hidden");
      renderAll();
    });

    // Keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      if (e.target.tagName === "SELECT" || e.target.tagName === "INPUT") return;
      if (!el.modalAnalytics.classList.contains("hidden") || !el.modalReset.classList.contains("hidden")) {
        if (e.key === "Escape") {
          el.modalAnalytics.classList.add("hidden");
          el.modalReset.classList.add("hidden");
        }
        return;
      }

      if (e.key === "ArrowLeft") moveQuestion(-1);
      else if (e.key === "ArrowRight") moveQuestion(1);
      else if (e.key.toLowerCase() === "m") toggleMark(state.currentId);
      else {
        const map = { "1": "a", "2": "b", "3": "c", "4": "d", a: "a", b: "b", c: "c", d: "d" };
        const chosenKey = map[e.key.toLowerCase()];
        if (chosenKey) {
          const q = questions.find((item) => item.id === state.currentId);
          if (q && q.options[chosenKey]) selectOption(q.id, chosenKey);
        }
      }
    });
  }

  async function init() {
    applyTheme(state.theme);
    try {
      questions = await loadQuestions();
      populateModules();
      bindEvents();
      renderAll();
    } catch (err) {
      el.qText.textContent = "Failed to load quiz questions: " + err.message;
    }
  }

  init();
})();
