(function () {
  "use strict";

  // ---------- Color banding ----------
  function bandColor(score) {
    if (score >= 85) return "#22c55e";
    if (score >= 70) return "#00C2A8";
    if (score >= 55) return "#f59e0b";
    if (score >= 40) return "#f97316";
    return "#ef4444";
  }

  // ---------- Element refs ----------
  const $ = (sel) => document.querySelector(sel);

  const jobInput = $("#job-description");
  const resumeText = $("#resume-text");
  const fileInput = $("#resume-file");
  const fileStatus = $("#file-status");
  const scoreBtn = $("#score-btn");
  const inputError = $("#input-error");

  const emptyState = $("#results-empty");
  const errorState = $("#results-error");
  const errorMsg = $("#results-error-msg");
  const errorRetry = $("#error-retry");
  const resultsEl = $("#results");

  const modeBtns = document.querySelectorAll(".tab");
  const panes = document.querySelectorAll(".mode-pane");

  let currentMode = "paste"; // "paste" | "upload"

  // ---------- Mode toggle ----------
  modeBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      currentMode = btn.dataset.mode;
      modeBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-selected", active ? "true" : "false");
      });
      panes.forEach((p) => {
        p.classList.toggle("is-hidden", p.dataset.pane !== currentMode);
      });
      hideInputError();
    });
  });

  // ---------- File input feedback ----------
  fileInput.addEventListener("change", () => {
    const file = fileInput.files[0];
    if (file) {
      fileStatus.textContent = "Selected: " + file.name;
      fileStatus.classList.remove("is-hidden");
    } else {
      fileStatus.classList.add("is-hidden");
    }
    hideInputError();
  });

  // ---------- Input error helpers ----------
  function showInputError(msg) {
    inputError.textContent = msg;
    inputError.classList.remove("is-hidden");
  }
  function hideInputError() {
    inputError.classList.add("is-hidden");
  }

  // ---------- Loading state ----------
  function setLoading(loading) {
    scoreBtn.disabled = loading;
    scoreBtn.classList.toggle("is-loading", loading);
    scoreBtn.querySelector(".btn-label").textContent = loading
      ? "Scoring…"
      : "Score My Resume";
  }

  // ---------- Results panel state switching ----------
  function showOnly(el) {
    [emptyState, errorState, resultsEl].forEach((node) => {
      node.classList.toggle("is-hidden", node !== el);
    });
  }

  function showError(message) {
    errorMsg.textContent = message;
    showOnly(errorState);
  }

  // ---------- API: parse PDF ----------
  async function parsePdf(file) {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/parse-pdf", { method: "POST", body: fd });
    if (!res.ok) {
      const err = new Error("parse-failed");
      err.status = res.status;
      throw err;
    }
    const data = await res.json();
    return data.text || "";
  }

  // ---------- API: score ----------
  async function requestScore(jobDescription, resume) {
    const res = await fetch("/score", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ job_description: jobDescription, resume_text: resume }),
    });
    if (!res.ok) {
      const err = new Error("score-failed");
      err.status = res.status;
      throw err;
    }
    return res.json();
  }

  // ---------- Render results ----------
  const DIMENSION_ORDER = [
    ["role_fit", "Role Fit"],
    ["impact_framing", "Impact Framing"],
    ["skills_alignment", "Skills Alignment"],
    ["narrative_coherence", "Narrative Coherence"],
    ["canadian_market_fit", "Canadian Market Fit"],
  ];

  function renderList(ulId, items) {
    const ul = document.getElementById(ulId);
    ul.innerHTML = "";
    (items || []).forEach((item) => {
      const li = document.createElement("li");
      li.textContent = item;
      ul.appendChild(li);
    });
  }

  function countUp(el, target) {
    const start = performance.now();
    const dur = 900;
    function step(now) {
      const t = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - t, 3);
      el.textContent = Math.round(target * eased);
      if (t < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  function renderResults(data) {
    // Overall
    const overall = Math.max(0, Math.min(100, Number(data.overall_score) || 0));
    const color = bandColor(overall);
    const overallEl = $("#overall-score");
    overallEl.style.color = color;
    countUp(overallEl, overall);

    const marker = $("#meter-marker");
    marker.style.left = "0%"; // reset
    requestAnimationFrame(() => {
      marker.style.left = overall + "%";
    });

    const chip = $("#score-label");
    chip.textContent = data.score_label || "";
    chip.style.color = color;
    chip.style.borderColor = color;
    $("#summary").textContent = data.summary || "";

    // Dimensions
    const wrap = $("#dimensions");
    wrap.innerHTML = "";
    const dims = data.dimensions || {};
    DIMENSION_ORDER.forEach(([key, label]) => {
      const d = dims[key];
      if (!d) return;
      const score = Number(d.score) || 0;
      const color = bandColor(score);

      const row = document.createElement("div");
      row.className = "dim";
      row.innerHTML =
        '<div class="dim-top">' +
        '<span class="dim-name"></span>' +
        '<span class="dim-score"></span>' +
        "</div>" +
        '<div class="dim-track"><div class="dim-fill"></div></div>' +
        '<p class="dim-commentary"></p>';

      row.querySelector(".dim-name").textContent = label;
      row.querySelector(".dim-score").textContent = score;
      row.querySelector(".dim-score").style.color = color;
      const fill = row.querySelector(".dim-fill");
      fill.style.background = color;
      const commentary = row.querySelector(".dim-commentary");
      commentary.textContent = d.commentary || d.label || "";
      wrap.appendChild(row);

      // animate fill on next frame
      requestAnimationFrame(() => {
        fill.style.transition = "width 0.6s ease";
        fill.style.width = Math.max(0, Math.min(100, score)) + "%";
      });
    });

    renderList("top-gaps", data.top_gaps);
    renderList("quick-wins", data.quick_wins);
    renderList("canadian-flags", data.canadian_flags);
    renderList("strengths", data.standout_strengths);

    showOnly(resultsEl);
  }

  // ---------- Main flow ----------
  async function runScore() {
    hideInputError();
    const jobDescription = jobInput.value.trim();

    if (!jobDescription) {
      showInputError("Please paste the job description first.");
      jobInput.focus();
      return;
    }

    setLoading(true);

    try {
      let resume = "";

      if (currentMode === "upload") {
        const file = fileInput.files[0];
        if (!file) {
          showInputError("Please choose a PDF file to upload.");
          setLoading(false);
          return;
        }
        resume = await parsePdf(file);
      } else {
        resume = resumeText.value.trim();
        if (!resume) {
          showInputError("Please paste your resume text.");
          setLoading(false);
          resumeText.focus();
          return;
        }
      }

      const data = await requestScore(jobDescription, resume);
      renderResults(data);
    } catch (err) {
      if (err && err.status === 429) {
        showError("You've hit the limit — try again in an hour.");
      } else {
        showError("Something went wrong while scoring. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  scoreBtn.addEventListener("click", runScore);
  errorRetry.addEventListener("click", () => {
    showOnly(emptyState);
    hideInputError();
  });
})();
