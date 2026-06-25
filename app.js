const config = window.ODDISH_DASHBOARD_CONFIG || {};

const defaults = {
  localApiUrl: config.localApiUrl || "http://127.0.0.1:8000",
  railwayApiUrl: config.railwayApiUrl || "",
  defaultProfile: config.defaultProfile || "local",
  refreshMs: Number(config.refreshMs || 15000),
};

const storageKey = "oddish-dashboard-settings";
const state = {
  dashboard: null,
  selectedTask: null,
  refreshTimer: null,
};

const elements = {
  profileSelect: document.getElementById("profileSelect"),
  apiUrlInput: document.getElementById("apiUrlInput"),
  tokenInput: document.getElementById("tokenInput"),
  refreshButton: document.getElementById("refreshButton"),
  saveButton: document.getElementById("saveButton"),
  clearButton: document.getElementById("clearButton"),
  profileHint: document.getElementById("profileHint"),
  connectionStatus: document.getElementById("connectionStatus"),
  summaryCards: document.getElementById("summaryCards"),
  experimentsBody: document.getElementById("experimentsBody"),
  tasksBody: document.getElementById("tasksBody"),
  experimentCount: document.getElementById("experimentCount"),
  taskCount: document.getElementById("taskCount"),
  selectedTaskTitle: document.getElementById("selectedTaskTitle"),
  taskDetail: document.getElementById("taskDetail"),
  errorBox: document.getElementById("errorBox"),
};

function loadSettings() {
  const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
  const query = new URLSearchParams(window.location.search);
  const apiFromQuery = query.get("api");
  const profileFromQuery = query.get("profile");

  const profile = profileFromQuery || saved.profile || defaults.defaultProfile;
  elements.profileSelect.value = profile;
  elements.tokenInput.value = saved.token || "";

  if (apiFromQuery) {
    elements.apiUrlInput.value = apiFromQuery;
    elements.profileSelect.value = profileFromQuery || "custom";
    return;
  }

  if (saved.apiUrl) {
    elements.apiUrlInput.value = saved.apiUrl;
    return;
  }

  setUrlForProfile(profile);
}

function saveSettings() {
  localStorage.setItem(
    storageKey,
    JSON.stringify({
      profile: elements.profileSelect.value,
      apiUrl: normalizeBaseUrl(elements.apiUrlInput.value),
      token: elements.tokenInput.value.trim(),
    })
  );
}

function clearSettings() {
  localStorage.removeItem(storageKey);
  loadSettings();
}

function setUrlForProfile(profile) {
  if (profile === "local") {
    elements.apiUrlInput.value = defaults.localApiUrl;
  } else if (profile === "railway") {
    elements.apiUrlInput.value = defaults.railwayApiUrl;
  }
  renderProfileHint();
}

function renderProfileHint() {
  const profile = elements.profileSelect.value;
  if (profile === "railway" && !elements.apiUrlInput.value.trim()) {
    elements.profileHint.textContent =
      "Railway profile is built in, but no API URL is configured. Set ODDISH_RAILWAY_API_URL or paste the Railway API URL.";
    return;
  }
  if (profile === "railway") {
    elements.profileHint.textContent =
      "Using the Railway profile. This should point at an Oddish API service, not the dashboard service unless both are co-hosted.";
    return;
  }
  if (profile === "local") {
    elements.profileHint.textContent =
      "Using local Oddish. If you are SSH forwarding, forward 8000 to 127.0.0.1:8000.";
    return;
  }
  elements.profileHint.textContent = "Using a custom Oddish API URL.";
}

function normalizeBaseUrl(value) {
  return String(value || "").trim().replace(/\/+$/, "");
}

async function apiFetch(path) {
  const baseUrl = normalizeBaseUrl(elements.apiUrlInput.value);
  if (!baseUrl) {
    throw new Error("API URL is required.");
  }

  const headers = {};
  const token = elements.tokenInput.value.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${baseUrl}${path}`, { headers });
  const text = await response.text();
  let payload = text;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = text;
  }

  if (!response.ok) {
    const detail =
      typeof payload === "string" ? payload : JSON.stringify(payload, null, 2);
    throw new Error(`${response.status} ${response.statusText}\n${detail}`);
  }

  return payload;
}

async function refresh() {
  clearError();
  setConnection("Connecting", "warn");

  try {
    const [health, dashboard] = await Promise.all([
      apiFetch("/health"),
      apiFetch(
        "/dashboard?include_tasks=true&include_experiments=true&tasks_limit=500&experiments_limit=200"
      ),
    ]);
    state.dashboard = dashboard;
    renderDashboard(dashboard);
    setConnection(health.status || "connected", health.status === "healthy" ? "good" : "warn");
    saveSettings();
  } catch (error) {
    setConnection("Request failed", "bad");
    showError(error);
  }
}

async function selectTask(taskId) {
  clearError();
  elements.selectedTaskTitle.textContent = taskId;
  elements.taskDetail.innerHTML = `<p class="hint">Loading task detail…</p>`;

  try {
    const task = await apiFetch(`/tasks/${encodeURIComponent(taskId)}`);
    state.selectedTask = task;
    renderTaskDetail(task);
  } catch (error) {
    showError(error);
    elements.taskDetail.innerHTML = `<p class="hint">Failed to load task detail.</p>`;
  }
}

async function selectExperiment(experimentId) {
  clearError();
  try {
    const tasks = await apiFetch(
      `/tasks?experiment_id=${encodeURIComponent(experimentId)}&include_trials=false&limit=500`
    );
    renderTasks(Array.isArray(tasks) ? tasks : []);
  } catch (error) {
    showError(error);
  }
}

function renderDashboard(dashboard) {
  const tasks = Array.isArray(dashboard.tasks) ? dashboard.tasks : [];
  const experiments = Array.isArray(dashboard.experiments) ? dashboard.experiments : [];
  const trials = dashboard.pipeline?.trials || {};

  renderCards([
    ["Tasks", tasks.length],
    ["Experiments", experiments.length],
    ["Running", numberValue(trials.running) + numberValue(trials.retrying)],
    ["Succeeded / Failed", `${numberValue(trials.success)} / ${numberValue(trials.failed)}`],
  ]);
  renderExperiments(experiments);
  renderTasks(tasks);
}

function renderCards(cards) {
  elements.summaryCards.innerHTML = cards
    .map(
      ([label, value]) => `
        <article class="card">
          <div class="label">${escapeHtml(label)}</div>
          <div class="value">${escapeHtml(value)}</div>
        </article>
      `
    )
    .join("");
}

function renderExperiments(experiments) {
  elements.experimentCount.textContent = `${experiments.length} shown`;
  elements.experimentsBody.innerHTML = experiments
    .map(
      (experiment) => `
        <tr data-experiment-id="${escapeAttr(experiment.id)}">
          <td>
            <strong>${escapeHtml(experiment.name || experiment.id)}</strong>
            <div class="muted">${escapeHtml(experiment.id)}</div>
          </td>
          <td>${numberValue(experiment.completed_trials)}/${numberValue(
            experiment.total_trials
          )}</td>
          <td>${numberValue(experiment.active_trials)}</td>
          <td>${numberValue(experiment.reward_success)}/${numberValue(
            experiment.reward_total
          )}</td>
          <td>${formatDate(experiment.last_created_at)}</td>
        </tr>
      `
    )
    .join("");

  elements.experimentsBody.querySelectorAll("tr[data-experiment-id]").forEach((row) => {
    row.addEventListener("click", () => selectExperiment(row.dataset.experimentId));
  });
}

function renderTasks(tasks) {
  elements.taskCount.textContent = `${tasks.length} shown`;
  elements.tasksBody.innerHTML = tasks
    .map(
      (task) => `
        <tr data-task-id="${escapeAttr(task.id)}">
          <td>
            <strong>${escapeHtml(task.name || task.id)}</strong>
            <div class="muted">${escapeHtml(task.id)}</div>
          </td>
          <td>${statusTag(task.status)}</td>
          <td>${escapeHtml(task.progress || `${numberValue(task.completed)}/${numberValue(task.total)}`)}</td>
          <td>${numberValue(task.reward_success)}/${numberValue(task.reward_total)}</td>
          <td>${escapeHtml(task.experiment_name || task.experiment_id || "-")}</td>
        </tr>
      `
    )
    .join("");

  elements.tasksBody.querySelectorAll("tr[data-task-id]").forEach((row) => {
    row.addEventListener("click", () => selectTask(row.dataset.taskId));
  });
}

function renderTaskDetail(task) {
  const trials = Array.isArray(task.trials) ? task.trials : [];
  elements.selectedTaskTitle.textContent = task.id || task.name || "Task";
  elements.taskDetail.innerHTML = `
    <div class="kv">
      ${kv("Name", task.name)}
      ${kv("Status", task.status)}
      ${kv("Progress", task.progress || `${numberValue(task.completed)}/${numberValue(task.total)}`)}
      ${kv("Reward", `${numberValue(task.reward_success)}/${numberValue(task.reward_total)}`)}
      ${kv("Experiment", task.experiment_name || task.experiment_id)}
      ${kv("Version", task.current_version)}
      ${kv("Started", formatDate(task.started_at))}
      ${kv("Finished", formatDate(task.finished_at))}
    </div>
    <div>
      <h2>Trials</h2>
      <div class="trial-grid">
        ${
          trials.length
            ? trials.map(renderTrial).join("")
            : '<p class="hint">No trial detail returned for this task.</p>'
        }
      </div>
    </div>
  `;
}

function renderTrial(trial) {
  return `
    <article class="trial-card">
      <div>${statusTag(trial.status)} <strong>${escapeHtml(trial.id || "trial")}</strong></div>
      <p>Agent: ${escapeHtml(trial.agent || "-")}</p>
      <p>Model: ${escapeHtml(trial.model || "-")}</p>
      <p>Reward: ${escapeHtml(trial.reward ?? "-")}</p>
      <p>Started: ${formatDate(trial.started_at)}</p>
      <p>Finished: ${formatDate(trial.finished_at)}</p>
      ${trial.error_message ? `<p class="bad">${escapeHtml(trial.error_message)}</p>` : ""}
    </article>
  `;
}

function kv(label, value) {
  return `<div><span>${escapeHtml(label)}</span><strong>${escapeHtml(value ?? "-")}</strong></div>`;
}

function statusTag(status) {
  const normalized = String(status || "unknown").toLowerCase();
  let className = "muted";
  if (["success", "completed", "healthy", "passed"].includes(normalized)) {
    className = "good";
  } else if (["failed", "error", "cancelled"].includes(normalized)) {
    className = "bad";
  } else if (["running", "queued", "pending", "retrying"].includes(normalized)) {
    className = "warn";
  }
  return `<span class="tag ${className}">${escapeHtml(status || "unknown")}</span>`;
}

function setConnection(text, className) {
  elements.connectionStatus.className = `status-pill ${className || "muted"}`;
  elements.connectionStatus.textContent = text;
}

function showError(error) {
  elements.errorBox.textContent = error?.stack || error?.message || String(error);
  elements.errorBox.classList.remove("hidden");
}

function clearError() {
  elements.errorBox.textContent = "";
  elements.errorBox.classList.add("hidden");
}

function numberValue(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function formatDate(value) {
  if (!value) {
    return "-";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return String(value);
  }
  return date.toLocaleString();
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeAttr(value) {
  return escapeHtml(value).replaceAll("`", "&#096;");
}

function setupAutoRefresh() {
  if (state.refreshTimer) {
    clearInterval(state.refreshTimer);
  }
  if (defaults.refreshMs > 0) {
    state.refreshTimer = setInterval(refresh, defaults.refreshMs);
  }
}

elements.profileSelect.addEventListener("change", (event) => {
  setUrlForProfile(event.target.value);
});
elements.apiUrlInput.addEventListener("input", () => {
  if (elements.profileSelect.value !== "custom") {
    elements.profileSelect.value = "custom";
  }
  renderProfileHint();
});
elements.refreshButton.addEventListener("click", refresh);
elements.saveButton.addEventListener("click", saveSettings);
elements.clearButton.addEventListener("click", clearSettings);

loadSettings();
renderProfileHint();
setupAutoRefresh();
refresh();
