(function () {
  "use strict";

  const STORAGE_KEY = "isp_oec_csd701c_study_v1";

  const DEFAULT_STATE = {
    lang: "en",       // "en" | "hinglish"
    currentTopic: 1,  // 1..18
    revised: [],      // number[]
    theme: "light",
  };

  let studyData = null;
  let state = loadState();
  let searchQuery = "";

  const el = {
    btnLangEn: document.getElementById("btn-lang-en"),
    btnLangHi: document.getElementById("btn-lang-hi"),
    btnTheme: document.getElementById("btn-theme"),
    themeIcon: document.getElementById("theme-icon"),
    btnResetStudy: document.getElementById("btn-reset-study"),
    btnToggleSidebar: document.getElementById("btn-toggle-sidebar"),
    btnCloseSidebar: document.getElementById("btn-close-sidebar"),
    mobileTopicCount: document.getElementById("mobile-topic-count"),
    topicSidebar: document.getElementById("topic-sidebar"),
    drawerBackdrop: document.getElementById("drawer-backdrop"),

    statTopics: document.getElementById("stat-topics"),
    statQuestions: document.getElementById("stat-questions"),
    studyProgressFill: document.getElementById("study-progress-fill"),
    searchInput: document.getElementById("search-input"),
    btnClearSearch: document.getElementById("btn-clear-search"),
    btnResetSearch: document.getElementById("btn-reset-search"),
    emptySearch: document.getElementById("empty-search"),
    roadmapList: document.getElementById("roadmap-list"),

    topicCard: document.getElementById("topic-card"),
    stageBadge: document.getElementById("stage-badge"),
    topicNumBadge: document.getElementById("topic-num-badge"),
    langBadge: document.getElementById("lang-badge"),
    btnMarkDone: document.getElementById("btn-mark-done"),
    doneIcon: document.getElementById("done-icon"),
    doneLabel: document.getElementById("done-label"),
    topicTitle: document.getElementById("topic-title"),
    qsPromptLabel: document.getElementById("qs-prompt-label"),
    coveredQsPills: document.getElementById("covered-qs-pills"),
    topicSections: document.getElementById("topic-sections"),
    btnPrevTopic: document.getElementById("btn-prev-topic"),
    btnNextTopic: document.getElementById("btn-next-topic"),

    modalQb: document.getElementById("modal-qb"),
    qbModalBadge: document.getElementById("qb-modal-badge"),
    qbModalTitle: document.getElementById("qb-modal-title"),
    qbModalQuestion: document.getElementById("qb-modal-question"),
    btnToggleQbAns: document.getElementById("btn-toggle-qb-ans"),
    qbModalAnswerWrap: document.getElementById("qb-modal-answer-wrap"),
    qbModalAnswer: document.getElementById("qb-modal-answer"),
    btnCloseQb: document.getElementById("btn-close-qb"),
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_STATE };
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_STATE,
        ...parsed,
        revised: Array.isArray(parsed.revised) ? parsed.revised : [],
      };
    } catch {
      return { ...DEFAULT_STATE };
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.warn("Could not save study state:", err);
    }
  }

  async function loadStudyData() {
    if (window.location.protocol !== "file:") {
      try {
        const res = await fetch("./study_data.json", { cache: "no-store" });
        if (res.ok) return await res.json();
      } catch (e) {
        // fallback below
      }
    }
    if (window.ISP_STUDY_DATA) return window.ISP_STUDY_DATA;
    throw new Error("Could not load study_data.json or fallback dataset.");
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    el.themeIcon.innerHTML = theme === "dark" ? "&#9728;" : "&#9790;";
  }

  function escapeHtml(str) {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatInline(text) {
    const codeSpans = [];
    const withPlaceholders = text.replace(/`([^`]+)`/g, (_, code) => {
      const idx = codeSpans.length;
      codeSpans.push(escapeHtml(code));
      return `@@CODE${idx}@@`;
    });

    let safe = escapeHtml(withPlaceholders);
    safe = safe.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    safe = safe.replace(/\*([^*]+)\*/g, "<em>$1</em>");
    codeSpans.forEach((code, idx) => {
      safe = safe.replace(`@@CODE${idx}@@`, `<code>${code}</code>`);
    });
    return safe;
  }

  function markdownToHtml(md) {
    const lines = md.split("\n");
    const html = [];
    let listStack = null; // "ul" | "ol" | null

    function closeList() {
      if (listStack) {
        html.push(`</${listStack}>`);
        listStack = null;
      }
    }

    for (const rawLine of lines) {
      const s = rawLine.trim();
      if (!s) {
        closeList();
        continue;
      }

      const mUl = rawLine.match(/^\s*[\*\-]\s+(.*)$/);
      const mOl = rawLine.match(/^\s*\d+\.\s+(.*)$/);

      if (mUl) {
        if (listStack !== "ul") {
          closeList();
          listStack = "ul";
          html.push("<ul>");
        }
        html.push(`<li>${formatInline(mUl[1])}</li>`);
      } else if (mOl) {
        if (listStack !== "ol") {
          closeList();
          listStack = "ol";
          html.push("<ol>");
        }
        html.push(`<li>${formatInline(mOl[1])}</li>`);
      } else {
        closeList();
        html.push(`<p>${formatInline(s)}</p>`);
      }
    }
    closeList();
    return html.join("\n");
  }

  function getStages() {
    return studyData.languages[state.lang] || studyData.languages.en;
  }

  function topicMatchesQuery(topic, query) {
    if (!query) return true;
    const q = query.trim().toLowerCase();
    if (!q) return true;

    // Check question number match like "74" or "q74"
    const qMatch = q.match(/^q?(\d+)$/);
    if (qMatch) {
      const targetNum = Number(qMatch[1]);
      if (topic.questions.includes(targetNum)) return true;
    }

    if (topic.title.toLowerCase().includes(q)) return true;
    for (const sec of topic.sections) {
      if (sec.heading.toLowerCase().includes(q) || sec.content.toLowerCase().includes(q)) {
        return true;
      }
    }
    // Also match inside official QB text
    for (const qid of topic.questions) {
      const qa = studyData.qaBank[String(qid)];
      if (qa && qa.question.toLowerCase().includes(q)) return true;
    }
    return false;
  }

  function getFlatFilteredTopics() {
    const stages = getStages();
    const list = [];
    for (const st of stages) {
      for (const tp of st.topics) {
        if (topicMatchesQuery(tp, searchQuery)) {
          list.push({ stage: st, topic: tp });
        }
      }
    }
    return list;
  }

  function updateProgress() {
    const stages = getStages();
    const revisedSet = new Set(state.revised);
    let revTopics = 0;
    let revQs = 0;

    for (const st of stages) {
      for (const tp of st.topics) {
        if (revisedSet.has(tp.id)) {
          revTopics += 1;
          revQs += tp.questions.length;
        }
      }
    }

    el.statTopics.textContent = `${revTopics} / ${studyData.totalTopics}`;
    el.statQuestions.textContent = `${revQs} / ${studyData.totalQuestions}`;
    const pct = Math.round((revTopics / studyData.totalTopics) * 100);
    el.studyProgressFill.style.width = `${pct}%`;
    el.mobileTopicCount.textContent = `${revTopics}/${studyData.totalTopics}`;
  }

  function renderSidebar(filteredItems) {
    const allowedIds = new Set(filteredItems.map((x) => x.topic.id));
    const revisedSet = new Set(state.revised);
    const stages = getStages();

    el.roadmapList.innerHTML = "";
    for (const st of stages) {
      const visibleTopics = st.topics.filter((t) => allowedIds.has(t.id));
      if (visibleTopics.length === 0) continue;

      const groupDiv = document.createElement("div");
      const titleDiv = document.createElement("div");
      titleDiv.className = "stage-group-title";
      titleDiv.textContent = `${st.stageId}: ${st.stageTitle}`;
      groupDiv.appendChild(titleDiv);

      for (const tp of visibleTopics) {
        const isRev = revisedSet.has(tp.id);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "topic-nav-btn";
        if (tp.id === state.currentTopic) btn.classList.add("active");
        if (isRev) btn.classList.add("revised");

        const leftSpan = document.createElement("span");
        leftSpan.innerHTML = `<span class="topic-nav-check">${isRev ? "&#10003; " : ""}</span>${tp.id}. ${escapeHtml(tp.title)}`;

        const rightSpan = document.createElement("span");
        rightSpan.className = "topic-nav-meta";
        rightSpan.textContent = `${tp.questions.length} Qs`;

        btn.appendChild(leftSpan);
        btn.appendChild(rightSpan);

        btn.addEventListener("click", () => {
          state.currentTopic = tp.id;
          saveState();
          renderAll();
          closeSidebar();
          window.scrollTo({ top: 0, behavior: "smooth" });
        });

        groupDiv.appendChild(btn);
      }
      el.roadmapList.appendChild(groupDiv);
    }
  }

  function renderTopic(filteredItems) {
    if (filteredItems.length === 0) {
      el.topicCard.classList.add("hidden");
      el.emptySearch.classList.remove("hidden");
      return;
    }

    el.emptySearch.classList.add("hidden");
    el.topicCard.classList.remove("hidden");

    let idx = filteredItems.findIndex((x) => x.topic.id === state.currentTopic);
    if (idx === -1) {
      idx = 0;
      state.currentTopic = filteredItems[0].topic.id;
      saveState();
    }

    const { stage, topic } = filteredItems[idx];
    const isRev = state.revised.includes(topic.id);

    el.stageBadge.textContent = `${stage.stageId} \u2022 ${stage.stageTitle}`;
    el.topicNumBadge.textContent = `Topic ${topic.id} of ${studyData.totalTopics}`;
    el.langBadge.textContent = state.lang === "hinglish" ? "Hinglish" : "English";

    el.btnMarkDone.classList.toggle("done", isRev);
    el.btnMarkDone.setAttribute("aria-pressed", String(isRev));
    el.doneIcon.innerHTML = isRev ? "&#9745;" : "&#9744;";
    el.doneLabel.textContent =
      state.lang === "hinglish"
        ? isRev ? "Revised Ho Gaya" : "Mark Revised"
        : isRev ? "Revised" : "Mark Revised";

    el.topicTitle.textContent = `${topic.id}. ${topic.title}`;

    el.qsPromptLabel.textContent =
      state.lang === "hinglish"
        ? `Yeh topic in ${topic.questions.length} Question Bank questions ko cover karta hai (click karke Question + Official Answer dekhein):`
        : `Prepares you for ${topic.questions.length} Question Bank items (click any Q to view Question & Official Answer):`;

    // Query question highlight
    const qMatch = searchQuery.trim().toLowerCase().match(/^q?(\d+)$/);
    const searchedQ = qMatch ? Number(qMatch[1]) : null;

    el.coveredQsPills.innerHTML = "";
    for (const qnum of topic.questions) {
      const pill = document.createElement("button");
      pill.type = "button";
      pill.className = "q-pill-btn";
      if (searchedQ === qnum) pill.classList.add("match");
      const qa = studyData.qaBank[String(qnum)];
      pill.textContent = `Q${qnum}`;
      pill.title = qa ? qa.question : `Question ${qnum}`;
      pill.addEventListener("click", () => openQbModal(qnum));
      el.coveredQsPills.appendChild(pill);
    }

    // Sections
    el.topicSections.innerHTML = "";
    for (const sec of topic.sections) {
      const box = document.createElement("section");
      box.className = "sec-block";
      const hLower = sec.heading.toLowerCase();
      if (hLower.includes("example")) box.classList.add("is-example");
      else if (hLower.includes("exam point")) box.classList.add("is-exam");

      const h3 = document.createElement("h3");
      h3.className = "sec-heading";
      h3.textContent = sec.heading;

      const body = document.createElement("div");
      body.className = "sec-body";
      body.innerHTML = markdownToHtml(sec.content);

      box.appendChild(h3);
      box.appendChild(body);
      el.topicSections.appendChild(box);
    }

    el.btnPrevTopic.disabled = idx <= 0;
    el.btnNextTopic.disabled = idx >= filteredItems.length - 1;
  }

  function renderLangButtons() {
    el.btnLangEn.classList.toggle("active", state.lang === "en");
    el.btnLangHi.classList.toggle("active", state.lang === "hinglish");
  }

  function renderAll() {
    renderLangButtons();
    updateProgress();
    const filtered = getFlatFilteredTopics();
    renderSidebar(filtered);
    renderTopic(filtered);
  }

  function openQbModal(qnum) {
    const qa = studyData.qaBank[String(qnum)];
    if (!qa) return;
    el.qbModalBadge.textContent = qa.type;
    el.qbModalTitle.textContent = `Question ${qa.id}`;
    el.qbModalQuestion.textContent = qa.question;
    el.qbModalAnswer.textContent = qa.answer || "See ISP_QB.pdf for details.";
    el.qbModalAnswerWrap.classList.add("hidden");
    el.btnToggleQbAns.textContent =
      state.lang === "hinglish" ? "Official QB Answer Dikhao" : "Show Official QB Answer";
    el.modalQb.classList.remove("hidden");
  }

  function openSidebar() {
    el.topicSidebar.classList.add("open");
    el.drawerBackdrop.classList.remove("hidden");
  }

  function closeSidebar() {
    el.topicSidebar.classList.remove("open");
    el.drawerBackdrop.classList.add("hidden");
  }

  function moveTopic(delta) {
    const filtered = getFlatFilteredTopics();
    const idx = filtered.findIndex((x) => x.topic.id === state.currentTopic);
    const nextIdx = idx + delta;
    if (nextIdx >= 0 && nextIdx < filtered.length) {
      state.currentTopic = filtered[nextIdx].topic.id;
      saveState();
      renderAll();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  function bindEvents() {
    el.btnLangEn.addEventListener("click", () => {
      if (state.lang === "en") return;
      state.lang = "en";
      saveState();
      renderAll();
    });

    el.btnLangHi.addEventListener("click", () => {
      if (state.lang === "hinglish") return;
      state.lang = "hinglish";
      saveState();
      renderAll();
    });

    el.btnTheme.addEventListener("click", () => {
      state.theme = state.theme === "dark" ? "light" : "dark";
      applyTheme(state.theme);
      saveState();
    });

    el.btnMarkDone.addEventListener("click", () => {
      const idx = state.revised.indexOf(state.currentTopic);
      if (idx === -1) state.revised.push(state.currentTopic);
      else state.revised.splice(idx, 1);
      saveState();
      renderAll();
    });

    el.searchInput.addEventListener("input", () => {
      searchQuery = el.searchInput.value;
      el.btnClearSearch.classList.toggle("hidden", !searchQuery.trim());
      renderAll();
    });

    const clearSearch = () => {
      searchQuery = "";
      el.searchInput.value = "";
      el.btnClearSearch.classList.add("hidden");
      renderAll();
    };
    el.btnClearSearch.addEventListener("click", clearSearch);
    el.btnResetSearch.addEventListener("click", clearSearch);

    el.btnPrevTopic.addEventListener("click", () => moveTopic(-1));
    el.btnNextTopic.addEventListener("click", () => moveTopic(1));

    el.btnToggleSidebar.addEventListener("click", openSidebar);
    el.btnCloseSidebar.addEventListener("click", closeSidebar);
    el.drawerBackdrop.addEventListener("click", closeSidebar);

    el.btnCloseQb.addEventListener("click", () => el.modalQb.classList.add("hidden"));
    el.modalQb.addEventListener("click", (e) => {
      if (e.target === el.modalQb) el.modalQb.classList.add("hidden");
    });

    el.btnToggleQbAns.addEventListener("click", () => {
      const isHidden = el.qbModalAnswerWrap.classList.toggle("hidden");
      el.btnToggleQbAns.textContent = isHidden
        ? state.lang === "hinglish" ? "Official QB Answer Dikhao" : "Show Official QB Answer"
        : state.lang === "hinglish" ? "Answer Chupao" : "Hide Official QB Answer";
    });

    el.btnResetStudy.addEventListener("click", () => {
      state.revised = [];
      state.currentTopic = 1;
      saveState();
      clearSearch();
    });

    document.addEventListener("keydown", (e) => {
      if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;
      if (!el.modalQb.classList.contains("hidden")) {
        if (e.key === "Escape") el.modalQb.classList.add("hidden");
        return;
      }
      if (e.key === "ArrowLeft") moveTopic(-1);
      else if (e.key === "ArrowRight") moveTopic(1);
      else if (e.key.toLowerCase() === "l") {
        state.lang = state.lang === "en" ? "hinglish" : "en";
        saveState();
        renderAll();
      }
    });
  }

  async function init() {
    applyTheme(state.theme);
    try {
      studyData = await loadStudyData();
      bindEvents();
      renderAll();
    } catch (err) {
      el.topicTitle.textContent = "Failed to load Study Kit: " + err.message;
    }
  }

  init();
})();
