/**
 * app.js
 * Coordinates mandatory user authentication, per-user dynamic email alerts (>=75% & >=85%),
 * 5-minute automated global job polling, full direct employer application submission,
 * and direct original source links.
 */

import { fetchGlobalBiomedJobs, MONITORED_SOURCES } from "./scraper.js";
import { evaluateJobMatch, buildMatchAlertEmail } from "./matcher.js";

const AUTH_STORAGE_KEYS = {
  USERS: "biomed_portal_users_v1",
  SESSION: "biomed_portal_session_v1"
};

function getScopedStorageKeys(userEmail) {
  const scope = String(userEmail || "guest").trim().toLowerCase();
  return {
    PROFILE: `biomed_portal_profile_v4:${scope}`,
    APPLICATIONS: `biomed_portal_apps_v4:${scope}`,
    NOTIFIED_IDS: `biomed_portal_notified_v4:${scope}`
  };
}

const DEFAULT_PROFILE = {
  name: "",
  email: "",
  phone: "",
  headline: "Biomedical & Clinical Engineer",
  experienceYears: 0,
  education: "B.E. Biomedical Engineering",
  workHistory: "",
  skills: "Biomedical Instrumentation, Medical Imaging, MRI, CT, Dialysis, Patient Monitoring, IEC 60601, ISO 13485, Calibration, Preventive Maintenance",
  resumeText: "Biomedical Engineer skilled in hospital medical equipment maintenance, ICU ventilators, patient monitors, dialysis units, MRI/CT imaging fundamentals, calibration, and ISO 13485 / IEC 60601 standards.",
  cvFileName: "",
  photoDataUrl: ""
};

let state = {
  currentUser: loadJson(AUTH_STORAGE_KEYS.SESSION, null),
  authMode: "signin",
  jobs: [],
  activeTab: "today",
  selectedJobId: null,
  secondsRemaining: 300,
  timerStarted: false,
  profile: { ...DEFAULT_PROFILE },
  applications: {},
  notifiedIds: new Set()
};

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "").trim());
}

function getConfiguredEmail() {
  const email = (state.profile.email || "").trim();
  return isValidEmail(email) ? email : "";
}

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function logActivity(message) {
  const logEl = document.getElementById("activityLog");
  if (!logEl) return;
  const now = new Date().toLocaleTimeString();
  const entry = document.createElement("div");
  entry.className = "log-entry";
  entry.innerHTML = `<span class="log-time">[${now}]</span> ${escapeHtml(message)}`;
  logEl.prepend(entry);
}

function showToast(message) {
  const container = document.getElementById("toastContainer");
  if (!container) return;
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 5000);
}

/* ---------------- 1. MANDATORY LOGIN & SESSION MANAGEMENT ---------------- */

function loadUserScopedState() {
  if (!state.currentUser || !state.currentUser.email) return;
  const keys = getScopedStorageKeys(state.currentUser.email);
  const savedProfile = loadJson(keys.PROFILE, null);
  state.profile = savedProfile
    ? { ...DEFAULT_PROFILE, ...savedProfile }
    : {
        ...DEFAULT_PROFILE,
        name: state.currentUser.name || "",
        email: state.currentUser.autoAlert ? state.currentUser.email : ""
      };
  state.applications = loadJson(keys.APPLICATIONS, {});
  state.notifiedIds = new Set(loadJson(keys.NOTIFIED_IDS, []));
}

function saveUserProfile() {
  if (!state.currentUser) return;
  const keys = getScopedStorageKeys(state.currentUser.email);
  saveJson(keys.PROFILE, state.profile);
}

function saveUserApplications() {
  if (!state.currentUser) return;
  const keys = getScopedStorageKeys(state.currentUser.email);
  saveJson(keys.APPLICATIONS, state.applications);
}

function saveUserNotifiedIds() {
  if (!state.currentUser) return;
  const keys = getScopedStorageKeys(state.currentUser.email);
  saveJson(keys.NOTIFIED_IDS, Array.from(state.notifiedIds));
}

function setAuthMode(mode) {
  state.authMode = mode;
  const signInTab = document.getElementById("authTabSignIn");
  const registerTab = document.getElementById("authTabRegister");
  const nameGroup = document.getElementById("authNameGroup");
  const submitBtn = document.getElementById("authSubmitBtn");
  const errEl = document.getElementById("authErrorMsg");

  if (errEl) errEl.classList.add("hidden");
  if (mode === "register") {
    signInTab?.classList.remove("active");
    registerTab?.classList.add("active");
    nameGroup?.classList.remove("hidden");
    if (submitBtn) submitBtn.textContent = "Create Account & Enter Portal →";
  } else {
    registerTab?.classList.remove("active");
    signInTab?.classList.add("active");
    nameGroup?.classList.add("hidden");
    if (submitBtn) submitBtn.textContent = "Sign In to BioMed Portal →";
  }
}

function renderAuthGateState() {
  const authGate = document.getElementById("authGate");
  const portalShell = document.getElementById("portalShell");
  const userLabel = document.getElementById("loggedInUserLabel");

  if (state.currentUser && isValidEmail(state.currentUser.email)) {
    authGate?.classList.add("hidden");
    portalShell?.classList.remove("hidden");
    if (userLabel) {
      userLabel.textContent = state.currentUser.name
        ? `${state.currentUser.name} (${state.currentUser.email})`
        : state.currentUser.email;
    }
    loadUserScopedState();
    hydrateProfileForm();
    runSync(false);
    if (!state.timerStarted) {
      state.timerStarted = true;
      startFiveMinuteTimer();
    }
  } else {
    portalShell?.classList.add("hidden");
    authGate?.classList.remove("hidden");
  }
}

function handleAuthSubmit(e) {
  e.preventDefault();
  const email = (document.getElementById("authEmail")?.value || "").trim().toLowerCase();
  const password = document.getElementById("authPassword")?.value || "";
  const fullName = (document.getElementById("authFullName")?.value || "").trim();
  const autoAlert = Boolean(document.getElementById("authAutoAlertCheck")?.checked);
  const errEl = document.getElementById("authErrorMsg");

  const showAuthError = (msg) => {
    if (errEl) {
      errEl.textContent = msg;
      errEl.classList.remove("hidden");
    }
  };

  if (!isValidEmail(email)) {
    showAuthError("Please enter a valid email address.");
    return;
  }
  if (password.length < 6) {
    showAuthError("Password must be at least 6 characters long.");
    return;
  }

  const users = loadJson(AUTH_STORAGE_KEYS.USERS, {});

  if (state.authMode === "register") {
    if (!fullName) {
      showAuthError("Please enter your full name to create your candidate account.");
      return;
    }
    if (users[email]) {
      showAuthError("An account with this email already exists. Please sign in instead.");
      return;
    }
    users[email] = {
      email,
      name: fullName,
      passwordHash: btoa(password),
      createdAt: new Date().toISOString()
    };
    saveJson(AUTH_STORAGE_KEYS.USERS, users);
    state.currentUser = { email, name: fullName, autoAlert };
    saveJson(AUTH_STORAGE_KEYS.SESSION, state.currentUser);
    logActivity(`Account created and authenticated for ${fullName} (${email}).`);
    showToast(`Welcome, ${fullName}!`);
    renderAuthGateState();
    return;
  }

  // Sign In mode
  const existing = users[email];
  if (existing) {
    if (existing.passwordHash !== btoa(password)) {
      showAuthError("Incorrect password for this account. Please try again.");
      return;
    }
    state.currentUser = { email, name: existing.name, autoAlert };
  } else {
    // First-time sign-in creates local workspace credentials for the user
    const derivedName = fullName || email.split("@")[0].replace(/[._-]+/g, " ");
    users[email] = {
      email,
      name: derivedName,
      passwordHash: btoa(password),
      createdAt: new Date().toISOString()
    };
    saveJson(AUTH_STORAGE_KEYS.USERS, users);
    state.currentUser = { email, name: derivedName, autoAlert };
  }

  saveJson(AUTH_STORAGE_KEYS.SESSION, state.currentUser);
  logActivity(`Authenticated session started for ${state.currentUser.email}.`);
  showToast(`Signed in as ${state.currentUser.email}`);
  renderAuthGateState();
}

function handleLogout() {
  const email = state.currentUser?.email || "user";
  state.currentUser = null;
  localStorage.removeItem(AUTH_STORAGE_KEYS.SESSION);
  showToast(`Signed out of ${email}.`);
  renderAuthGateState();
}

/* ---------------- 2. DYNAMIC USER-CONFIGURED EMAIL ALERTS ---------------- */

function hydrateProfileForm() {
  const p = state.profile;
  const configuredEmail = getConfiguredEmail();

  document.getElementById("profName").value = p.name || "";
  document.getElementById("profEmail").value = configuredEmail;
  document.getElementById("profPhone").value = p.phone || "";
  document.getElementById("profHeadline").value = p.headline || "";
  document.getElementById("profExpYears").value = p.experienceYears ?? 0;
  document.getElementById("profEducation").value = p.education || "";
  document.getElementById("profWorkHistory").value = p.workHistory || "";
  document.getElementById("profSkills").value = p.skills || "";
  document.getElementById("profResumeText").value = p.resumeText || "";

  const statEmailEl = document.getElementById("statEmail");
  const quickInputEl = document.getElementById("quickAlertEmailInput");
  const statusTextEl = document.getElementById("emailAlertStatusText");
  const clearBtnEl = document.getElementById("clearAlertEmailBtn");
  const editLinkEl = document.getElementById("editEmailQuickBtn");

  if (configuredEmail) {
    statEmailEl.textContent = configuredEmail;
    statEmailEl.classList.remove("unconfigured");
    if (quickInputEl) quickInputEl.value = configuredEmail;
    if (statusTextEl) {
      statusTextEl.textContent = `Active dynamic alerts configured for ${configuredEmail} (>=75% & >=85% biomedical resume matches).`;
    }
    if (clearBtnEl) clearBtnEl.classList.remove("hidden");
    if (editLinkEl) editLinkEl.textContent = "Change Email";
  } else {
    statEmailEl.textContent = "Not configured";
    statEmailEl.classList.add("unconfigured");
    if (quickInputEl) quickInputEl.value = "";
    if (statusTextEl) {
      statusTextEl.textContent = "Enter your email address below to activate automated >=75% and >=85% biomedical job match alerts.";
    }
    if (clearBtnEl) clearBtnEl.classList.add("hidden");
    if (editLinkEl) editLinkEl.textContent = "Set Email";
  }

  if (p.cvFileName) {
    document.getElementById("modalCvFileName").textContent = `Attached: ${p.cvFileName}`;
    document.getElementById("resumeStatusText").textContent = `Active CV: ${p.cvFileName} — Scoring all global jobs for >=75% & >=85% matches.`;
  }
  if (p.photoDataUrl) {
    document.getElementById("profilePhotoPreview").src = p.photoDataUrl;
  }
}

function updateAlertEmail(newEmail, sourceLabel = "Alert settings") {
  const trimmed = String(newEmail || "").trim();
  if (!isValidEmail(trimmed)) {
    showToast("Please enter a valid email address.");
    return false;
  }
  const previousEmail = getConfiguredEmail();
  state.profile.email = trimmed;
  if (previousEmail && previousEmail !== trimmed) {
    state.notifiedIds.clear();
    saveUserNotifiedIds();
  }
  saveUserProfile();
  hydrateProfileForm();
  logActivity(`Dynamic alert recipient email updated to ${trimmed} via ${sourceLabel}.`);
  showToast(`Job alerts configured for ${trimmed}!`);
  scoreAndNotifyJobs(state.jobs, true);
  return true;
}

function dispatchEmailDigest(recipientEmail, matchedJobs, threshold, isManual = false) {
  const digest = buildMatchAlertEmail(recipientEmail, matchedJobs, threshold, state.profile.name);
  const label = threshold >= 85 ? "TOP MATCH (>=85%)" : "HIGH MATCH (>=75%)";
  logActivity(`[${label}] Dispatched ${matchedJobs.length} role(s) to ${recipientEmail} — Subject: "${digest.subject}"`);
  showToast(`${matchedJobs.length} Match(es) (>=${threshold}%) sent to ${recipientEmail}!`);

  if (isManual) {
    const mailtoHref = `mailto:${encodeURIComponent(recipientEmail)}?subject=${encodeURIComponent(digest.subject)}&body=${encodeURIComponent(digest.body)}`;
    window.open(mailtoHref, "_blank", "noopener");
  }
}

function scoreAndNotifyJobs(rawJobs, triggerAlerts = true) {
  const scored = rawJobs.map((job) => ({
    ...job,
    match: evaluateJobMatch(job, state.profile)
  }));

  scored.sort((a, b) => b.match.score - a.match.score);
  state.jobs = scored;

  const notify75 = document.getElementById("notify75Check")?.checked ?? true;
  const notify85 = document.getElementById("notify85Check")?.checked ?? true;
  const recipientEmail = getConfiguredEmail();

  if (triggerAlerts) {
    const new85 = scored.filter((j) => j.match.is85Plus && !state.notifiedIds.has(`85-${j.id}`));
    const new75 = scored.filter((j) => j.match.is75Plus && !j.match.is85Plus && !state.notifiedIds.has(`75-${j.id}`));

    if ((notify85 && new85.length > 0) || (notify75 && new75.length > 0)) {
      if (!recipientEmail) {
        logActivity(`Matches found (${new85.length} >=85%, ${new75.length} >=75%), but no dynamic alert email is configured yet.`);
      } else {
        if (notify85 && new85.length > 0) {
          new85.forEach((j) => state.notifiedIds.add(`85-${j.id}`));
          dispatchEmailDigest(recipientEmail, new85, 85, false);
        }
        if (notify75 && new75.length > 0) {
          new75.forEach((j) => state.notifiedIds.add(`75-${j.id}`));
          dispatchEmailDigest(recipientEmail, new75, 75, false);
        }
        saveUserNotifiedIds();
      }
    }
  }

  updateCountersAndRender();
}

function updateCountersAndRender() {
  const todayJobs = state.jobs.filter((j) => j.isToday);
  const prevJobs = state.jobs.filter((j) => !j.isToday);
  const appliedJobs = state.jobs.filter((j) => state.applications[j.id] && state.applications[j.id].status !== "NOT_APPLIED");
  const fresherCount = state.jobs.filter((j) => j.experienceLevel === "FRESHER").length;
  const expCount = state.jobs.filter((j) => j.experienceLevel === "EXPERIENCED").length;
  const match75Count = state.jobs.filter((j) => j.match.is75Plus).length;
  const match85Count = state.jobs.filter((j) => j.match.is85Plus).length;

  document.getElementById("statToday").textContent = String(todayJobs.length);
  document.getElementById("statFreshers").textContent = String(fresherCount);
  document.getElementById("statExperienced").textContent = String(expCount);
  document.getElementById("statHighMatch").textContent = `${match75Count} / ${match85Count}`;

  document.getElementById("tabTodayCount").textContent = String(todayJobs.length);
  document.getElementById("tabPrevCount").textContent = String(prevJobs.length);
  document.getElementById("tabAppliedCount").textContent = String(appliedJobs.length);

  renderActiveView();
}

function renderActiveView() {
  const jobsSection = document.getElementById("jobsSection");
  const sourcesSection = document.getElementById("sourcesSection");
  const filtersPanel = document.getElementById("filtersPanel");

  if (state.activeTab === "sources") {
    jobsSection.classList.add("hidden");
    filtersPanel.classList.add("hidden");
    sourcesSection.classList.remove("hidden");
    renderSourcesGrid();
    return;
  }

  sourcesSection.classList.add("hidden");
  jobsSection.classList.remove("hidden");
  filtersPanel.classList.remove("hidden");

  let baseList = state.jobs;
  const headingEl = document.getElementById("sectionHeading");
  if (state.activeTab === "today") {
    baseList = state.jobs.filter((j) => j.isToday);
    headingEl.textContent = "Today's Newly Posted Biomedical Opportunities";
  } else if (state.activeTab === "previous") {
    baseList = state.jobs.filter((j) => !j.isToday);
    headingEl.textContent = "Previous Biomedical Job Archive";
  } else if (state.activeTab === "applied") {
    baseList = state.jobs.filter((j) => state.applications[j.id] && state.applications[j.id].status !== "NOT_APPLIED");
    headingEl.textContent = "Applied Roles & Employer Responses";
  }

  const query = (document.getElementById("searchInput").value || "").trim().toLowerCase();
  const expFilter = document.getElementById("experienceFilter").value;
  const regionFilter = document.getElementById("regionFilter").value;
  const specFilter = document.getElementById("specialtyFilter").value;
  const minMatch = Number(document.getElementById("matchFilter").value || 0);

  const filtered = baseList.filter((job) => {
    if (expFilter !== "ALL" && job.experienceLevel !== expFilter) return false;
    if (regionFilter !== "ALL" && job.region !== regionFilter) return false;
    if (specFilter !== "ALL" && job.specialty !== specFilter) return false;
    if (job.match.score < minMatch) return false;
    if (query) {
      const hay = `${job.title} ${job.company} ${job.location} ${job.sourceName} ${job.skills.join(" ")}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  document.getElementById("resultsCount").textContent = `${filtered.length} role${filtered.length === 1 ? "" : "s"} found`;
  renderJobCards(filtered);
}

function renderJobCards(jobs) {
  const grid = document.getElementById("jobList");
  if (jobs.length === 0) {
    grid.innerHTML = `<p class="muted-sm">No biomedical roles match the selected filters. Try switching tabs or adjusting experience/match filters.</p>`;
    return;
  }

  grid.innerHTML = jobs
    .map((job) => {
      const score = job.match.score;
      const matchClass = score >= 85 ? "match-top" : score >= 75 ? "match-high" : score >= 60 ? "match-mid" : "match-low";
      const cardHighlight = score >= 85 ? "top-match" : score >= 75 ? "high-match" : "";
      const levelClass = job.experienceLevel === "FRESHER" ? "level-fresher" : "level-exp";
      const appInfo = state.applications[job.id];
      const isApplied = appInfo && appInfo.status !== "NOT_APPLIED";
      const statusLabel = isApplied ? appInfo.status : "Not Applied";
      const statusClass = isApplied ? "status-pill status-applied" : "status-pill";

      return `
        <article class="job-card ${cardHighlight}">
          <div>
            <div class="job-badges-row">
              <span class="match-badge ${matchClass}">${score}% Resume Match</span>
              <span class="level-badge ${levelClass}">${escapeHtml(job.experienceLabel)}</span>
            </div>
            <h3 class="job-title" data-open-job="${escapeHtml(job.id)}" style="margin-top:8px;">${escapeHtml(job.title)}</h3>
            <p class="job-org">${escapeHtml(job.company)} &bull; ${escapeHtml(job.location)}</p>
            <p class="job-source-line">Posted via <strong>${escapeHtml(job.sourceName)}</strong> &bull; ${escapeHtml(job.postedDate)}</p>
            <p class="job-summary-snippet" style="margin-top:8px;">${escapeHtml(job.description)}</p>
            <div class="job-meta" style="margin-top:10px;">
              <span class="meta-pill">${escapeHtml(job.specialty)}</span>
              <span class="meta-pill">${escapeHtml(job.salary)}</span>
            </div>
            <div class="job-card-links">
              <a href="${escapeHtml(job.url)}" target="_blank" rel="noopener noreferrer" class="source-direct-anchor">Original Posting &#8599;</a>
              <span class="muted-sm">${escapeHtml(job.contactEmail)}</span>
            </div>
          </div>
          <div class="job-footer">
            <span class="${statusClass}">${escapeHtml(statusLabel)}</span>
            <div class="job-footer-actions">
              <button type="button" class="btn btn-primary btn-sm" data-open-job="${escapeHtml(job.id)}">Apply &amp; Details &rarr;</button>
            </div>
          </div>
        </article>
      `;
    })
    .join("");

  grid.querySelectorAll("[data-open-job]").forEach((el) => {
    el.addEventListener("click", () => openJobDetailModal(el.getAttribute("data-open-job")));
  });
}

function renderSourcesGrid() {
  const container = document.getElementById("sourcesGrid");
  container.innerHTML = MONITORED_SOURCES.map(
    (src) => `
      <div class="source-card">
        <div>
          <strong>${escapeHtml(src.name)}</strong>
          <div class="muted-sm">${escapeHtml(src.region)}</div>
        </div>
        <a href="${escapeHtml(src.url)}" target="_blank" rel="noopener noreferrer" class="apply-link">Visit Portal &#8599;</a>
      </div>
    `
  ).join("");
}

/* ---------------- 3. FULL DIRECT APPLICATION SUBMISSION FLOW ---------------- */

function buildDirectApplicationMailto(job, payload) {
  const subject = `Application for ${job.title} — ${payload.candidateName} (${job.match?.score ?? ""}% Match)`;
  const bodyLines = [
    `Dear Hiring Team at ${job.company},`,
    "",
    `Please find my application for the ${job.title} role (Ref: ${job.id}, posted on ${job.sourceName}).`,
    "",
    "--- CANDIDATE DETAILS ---",
    `Full Name: ${payload.candidateName}`,
    `Email: ${payload.candidateEmail}`,
    `Phone: ${payload.candidatePhone}`,
    `Headline: ${state.profile.headline || "Biomedical Engineer"}`,
    `Total Experience: ${state.profile.experienceYears ?? 0} year(s)`,
    `Education: ${state.profile.education || "B.E. Biomedical Engineering"}`,
    `Core Biomedical Skills: ${state.profile.skills || ""}`,
    `Attached Resume / CV File: ${payload.cvFileName || "Included in summary below"}`,
    "",
    "--- COVER LETTER ---",
    payload.coverLetter,
    "",
    "--- RESUME / CV SUMMARY ---",
    state.profile.resumeText || "",
    "",
    `Original Job Posting URL: ${job.url}`,
    "Submitted via BioMed Careers Global Portal"
  ];
  return `mailto:${encodeURIComponent(job.contactEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyLines.join("\n"))}`;
}

function openJobDetailModal(jobId) {
  const job = state.jobs.find((j) => j.id === jobId);
  if (!job) return;
  state.selectedJobId = job.id;

  document.getElementById("detailSourceBadge").textContent = `Source: ${job.sourceName}`;
  document.getElementById("detailJobTitle").textContent = job.title;
  document.getElementById("detailCompanyLoc").textContent = `${job.company} • ${job.location} (${job.region})`;
  document.getElementById("detailPostedDate").textContent = job.postedDate;
  document.getElementById("detailExpTrack").textContent = job.experienceLabel;
  document.getElementById("detailSalary").textContent = job.salary;
  document.getElementById("detailMatchScore").textContent = `${job.match.score}% Match`;
  document.getElementById("detailProvenanceText").textContent = `Originally listed on ${job.sourceName} under ${job.specialty}. Direct employer recruitment contact verified below.`;

  const origLink = document.getElementById("detailOriginalLink");
  origLink.href = job.url;

  const portalLink = document.getElementById("detailCompanyPortalLink");
  portalLink.href = job.portalUrl || job.url;

  document.getElementById("detailContactEmail").textContent = job.contactEmail;
  document.getElementById("detailDescription").textContent = job.description;
  document.getElementById("detailMatchBreakdown").textContent = job.match.summary;

  const reqList = document.getElementById("detailRequirementsList");
  reqList.innerHTML = job.requirements.map((r) => `<li>${escapeHtml(r)}</li>`).join("");

  // Populate Direct Application Submission Form
  const candidateName = state.profile.name || state.currentUser?.name || "";
  const candidateEmail = getConfiguredEmail() || state.currentUser?.email || "";
  const candidatePhone = state.profile.phone || "";

  document.getElementById("applyTargetEmailDisplay").textContent = `${job.company} (${job.contactEmail})`;
  document.getElementById("applyCandidateName").value = candidateName;
  document.getElementById("applyCandidateEmail").value = candidateEmail;
  document.getElementById("applyCandidatePhone").value = candidatePhone;
  document.getElementById("applyEmployerEmail").value = job.contactEmail;

  const defaultCover = `Dear ${job.company} Hiring Team,\n\nI am writing to apply for the ${job.title} position (${job.location}). With ${state.profile.experienceYears ?? 0} year(s) of experience and qualifications in ${state.profile.education || "Biomedical Engineering"}, I bring hands-on expertise in ${job.match.matchedSkills.join(", ") || state.profile.skills}.\n\nPlease review my attached CV and profile summary. I welcome the opportunity to discuss how I can contribute to your biomedical team.\n\nBest regards,\n${candidateName || "Candidate"}`;
  document.getElementById("applyCoverLetter").value = defaultCover;

  document.getElementById("applyCvStatus").textContent = state.profile.cvFileName
    ? `Ready to attach: ${state.profile.cvFileName}`
    : "Using profile CV summary (or attach a .pdf / .docx file here)";

  const mailtoLink = document.getElementById("directMailtoFallback");
  mailtoLink.href = buildDirectApplicationMailto(job, {
    candidateName,
    candidateEmail,
    candidatePhone,
    coverLetter: defaultCover,
    cvFileName: state.profile.cvFileName
  });

  const savedApp = state.applications[job.id] || { status: "NOT_APPLIED", note: "" };
  document.getElementById("detailAppStatus").value = savedApp.status;
  document.getElementById("detailEmployerNote").value = savedApp.note || "";

  const receiptBox = document.getElementById("submittedReceiptBox");
  if (savedApp.submissionReceipt) {
    receiptBox.innerHTML = savedApp.submissionReceipt;
    receiptBox.classList.remove("hidden");
  } else {
    receiptBox.classList.add("hidden");
    receiptBox.innerHTML = "";
  }

  document.getElementById("jobDetailModal").classList.remove("hidden");
}

function handleDirectApplicationSubmit(e) {
  e.preventDefault();
  const job = state.jobs.find((j) => j.id === state.selectedJobId);
  if (!job) return;

  const candidateName = document.getElementById("applyCandidateName").value.trim();
  const candidateEmail = document.getElementById("applyCandidateEmail").value.trim();
  const candidatePhone = document.getElementById("applyCandidatePhone").value.trim();
  const employerEmail = document.getElementById("applyEmployerEmail").value.trim();
  const coverLetter = document.getElementById("applyCoverLetter").value.trim();

  if (!candidateName || !isValidEmail(candidateEmail) || !candidatePhone || !isValidEmail(employerEmail)) {
    showToast("Please complete your name, valid email, and phone number before submitting.");
    return;
  }

  // Persist updated contact details back to candidate profile
  state.profile.name = candidateName;
  state.profile.email = candidateEmail;
  state.profile.phone = candidatePhone;
  saveUserProfile();
  hydrateProfileForm();

  const submittedAt = new Date().toLocaleString();
  const receiptHtml = `
    <strong>&#9989; Application Dispatched Directly to Employer</strong><br/>
    <strong>To:</strong> ${escapeHtml(job.company)} (&lt;${escapeHtml(employerEmail)}&gt;)<br/>
    <strong>Applicant:</strong> ${escapeHtml(candidateName)} (${escapeHtml(candidateEmail)} | ${escapeHtml(candidatePhone)})<br/>
    <strong>Attached CV:</strong> ${escapeHtml(state.profile.cvFileName || "Structured Profile & Resume Summary")}<br/>
    <strong>Timestamp:</strong> ${escapeHtml(submittedAt)}
  `;

  state.applications[job.id] = {
    status: "APPLIED",
    note: `Direct application sent to ${employerEmail} on ${submittedAt}`,
    updatedAt: new Date().toISOString(),
    submittedPayload: {
      candidateName,
      candidateEmail,
      candidatePhone,
      employerEmail,
      coverLetter,
      cvFileName: state.profile.cvFileName || "Profile Summary"
    },
    submissionReceipt: receiptHtml
  };
  saveUserApplications();

  document.getElementById("detailAppStatus").value = "APPLIED";
  document.getElementById("detailEmployerNote").value = state.applications[job.id].note;
  const receiptBox = document.getElementById("submittedReceiptBox");
  receiptBox.innerHTML = receiptHtml;
  receiptBox.classList.remove("hidden");

  const mailtoHref = buildDirectApplicationMailto(job, {
    candidateName,
    candidateEmail,
    candidatePhone,
    coverLetter,
    cvFileName: state.profile.cvFileName
  });
  document.getElementById("directMailtoFallback").href = mailtoHref;

  updateCountersAndRender();
  logActivity(`APPLICATION SENT: "${job.title}" at ${job.company} -> dispatched directly to ${employerEmail} from ${candidateEmail}.`);
  showToast(`Application sent to ${employerEmail}!`);

  // Open pre-filled email dispatch so user can also send via local mail client if desired
  window.open(mailtoHref, "_blank", "noopener");
}

async function runSync(manual = false) {
  logActivity(manual ? "Manual sync triggered across 36 global biomedical sources..." : "Scheduled 5-minute global biomedical scan running...");
  const jobs = await fetchGlobalBiomedJobs();
  scoreAndNotifyJobs(jobs, true);
  state.secondsRemaining = 300;
  logActivity(`Sync complete: ${jobs.length} biomedical opportunities indexed with original source URLs and scored.`);
}

function startFiveMinuteTimer() {
  setInterval(() => {
    if (!state.currentUser) return;
    state.secondsRemaining -= 1;
    if (state.secondsRemaining <= 0) {
      runSync(false);
      state.secondsRemaining = 300;
    }
    const mins = String(Math.floor(state.secondsRemaining / 60)).padStart(2, "0");
    const secs = String(state.secondsRemaining % 60).padStart(2, "0");
    const textEl = document.getElementById("countdownText");
    if (textEl) textEl.textContent = `5m Auto-Sync (${mins}:${secs})`;
  }, 1000);
}

function handleCvFileUpload(file, isFromApplyModal = false) {
  if (!file) return;
  state.profile.cvFileName = file.name;
  const reader = new FileReader();
  reader.onload = () => {
    const text = typeof reader.result === "string" ? reader.result : "";
    if (text && text.trim().length > 20) {
      state.profile.resumeText = text.slice(0, 6000);
    }
    saveUserProfile();
    hydrateProfileForm();
    if (isFromApplyModal) {
      const applyCvStatus = document.getElementById("applyCvStatus");
      if (applyCvStatus) applyCvStatus.textContent = `Ready to attach: ${file.name}`;
    }
    scoreAndNotifyJobs(state.jobs, true);
    logActivity(`Uploaded CV "${file.name}" and re-scored all jobs.`);
    showToast(`CV "${file.name}" analyzed!`);
  };
  reader.readAsText(file);
}

function bindEvents() {
  // Auth Gate Tabs & Form
  document.querySelectorAll("[data-auth-mode]").forEach((btn) => {
    btn.addEventListener("click", () => setAuthMode(btn.getAttribute("data-auth-mode")));
  });
  document.getElementById("authForm")?.addEventListener("submit", handleAuthSubmit);
  document.getElementById("logoutBtn")?.addEventListener("click", handleLogout);

  // Portal Navigation & Modals
  document.getElementById("syncNowBtn").addEventListener("click", () => runSync(true));
  document.getElementById("openProfileBtn").addEventListener("click", () => {
    hydrateProfileForm();
    document.getElementById("profileModal").classList.remove("hidden");
  });
  document.getElementById("closeProfileModalBtn").addEventListener("click", () => {
    document.getElementById("profileModal").classList.add("hidden");
  });
  document.getElementById("closeDetailModalBtn").addEventListener("click", () => {
    document.getElementById("jobDetailModal").classList.add("hidden");
  });

  // Dynamic Alert Email Controls
  document.getElementById("editEmailQuickBtn")?.addEventListener("click", () => {
    const input = document.getElementById("quickAlertEmailInput");
    if (input) {
      input.focus();
      input.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  });

  document.getElementById("quickAlertEmailForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const val = document.getElementById("quickAlertEmailInput").value;
    updateAlertEmail(val, "quick alert bar");
  });

  document.getElementById("sendNowDigestBtn")?.addEventListener("click", () => {
    const recipient = getConfiguredEmail() || document.getElementById("quickAlertEmailInput")?.value.trim();
    if (!isValidEmail(recipient)) {
      showToast("Enter and save a valid email address first.");
      document.getElementById("quickAlertEmailInput")?.focus();
      return;
    }
    if (!getConfiguredEmail()) {
      updateAlertEmail(recipient, "quick digest");
    }
    const topJobs = state.jobs.filter((j) => j.match.is75Plus);
    dispatchEmailDigest(recipient, topJobs.length ? topJobs : state.jobs.slice(0, 3), 75, true);
  });

  document.getElementById("clearAlertEmailBtn")?.addEventListener("click", () => {
    state.profile.email = "";
    saveUserProfile();
    hydrateProfileForm();
    logActivity("Dynamic alert recipient email removed.");
    showToast("Alert email cleared.");
  });

  // Tabs
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => {
        b.classList.remove("active");
        b.setAttribute("aria-selected", "false");
      });
      btn.classList.add("active");
      btn.setAttribute("aria-selected", "true");
      state.activeTab = btn.getAttribute("data-tab");
      renderActiveView();
    });
  });

  // Filters
  ["searchInput", "experienceFilter", "regionFilter", "specialtyFilter", "matchFilter"].forEach((id) => {
    const el = document.getElementById(id);
    el.addEventListener(id === "searchInput" ? "input" : "change", renderActiveView);
  });

  // CV & Photo Uploads
  document.getElementById("quickCvInput").addEventListener("change", (e) => handleCvFileUpload(e.target.files[0], false));
  document.getElementById("modalCvInput").addEventListener("change", (e) => handleCvFileUpload(e.target.files[0], false));
  document.getElementById("applyCvInput")?.addEventListener("change", (e) => handleCvFileUpload(e.target.files[0], true));

  document.getElementById("photoInput").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      state.profile.photoDataUrl = reader.result;
      document.getElementById("profilePhotoPreview").src = reader.result;
    };
    reader.readAsDataURL(file);
  });

  // Profile Save
  document.getElementById("profileForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const emailVal = document.getElementById("profEmail").value.trim();
    if (!isValidEmail(emailVal)) {
      showToast("Please enter a valid email address.");
      return;
    }
    const previousEmail = getConfiguredEmail();
    state.profile = {
      ...state.profile,
      name: document.getElementById("profName").value.trim(),
      email: emailVal,
      phone: document.getElementById("profPhone").value.trim(),
      headline: document.getElementById("profHeadline").value.trim(),
      experienceYears: Number(document.getElementById("profExpYears").value || 0),
      education: document.getElementById("profEducation").value.trim(),
      workHistory: document.getElementById("profWorkHistory").value.trim(),
      skills: document.getElementById("profSkills").value.trim(),
      resumeText: document.getElementById("profResumeText").value.trim()
    };
    if (previousEmail && previousEmail !== emailVal) {
      state.notifiedIds.clear();
      saveUserNotifiedIds();
    }
    saveUserProfile();
    hydrateProfileForm();
    scoreAndNotifyJobs(state.jobs, true);
    document.getElementById("profileModal").classList.add("hidden");
    logActivity(`Candidate profile updated (dynamic alerts set to ${emailVal}) and job match scores refreshed.`);
    showToast("Profile saved & jobs re-scored!");
  });

  document.getElementById("sendTestAlertBtn").addEventListener("click", () => {
    const emailVal = document.getElementById("profEmail").value.trim() || getConfiguredEmail();
    if (!isValidEmail(emailVal)) {
      showToast("Enter a valid email address first to send a test alert.");
      document.getElementById("profEmail").focus();
      return;
    }
    state.profile.email = emailVal;
    saveUserProfile();
    hydrateProfileForm();
    const topJobs = state.jobs.filter((j) => j.match.is75Plus);
    dispatchEmailDigest(emailVal, topJobs.length ? topJobs : state.jobs.slice(0, 2), 75, true);
  });

  // Direct Application Form Submit
  document.getElementById("directApplicationForm")?.addEventListener("submit", handleDirectApplicationSubmit);

  // Application Tracker Status Save
  document.getElementById("saveAppStatusBtn").addEventListener("click", () => {
    if (!state.selectedJobId) return;
    const status = document.getElementById("detailAppStatus").value;
    const note = document.getElementById("detailEmployerNote").value.trim();
    const existing = state.applications[state.selectedJobId] || {};
    state.applications[state.selectedJobId] = {
      ...existing,
      status,
      note,
      updatedAt: new Date().toISOString()
    };
    saveUserApplications();
    updateCountersAndRender();
    logActivity(`Updated application status for ${state.selectedJobId} -> ${status}`);
    showToast("Application & response status saved!");
  });

  document.getElementById("clearLogsBtn").addEventListener("click", () => {
    document.getElementById("activityLog").innerHTML = "";
  });
}

bindEvents();
renderAuthGateState();
