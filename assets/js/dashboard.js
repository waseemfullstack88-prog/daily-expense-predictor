const $ = (id) => document.getElementById(id);

async function api(url, options = {}) {
  const res = await fetch(url, {
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await res.json().catch(() => ({ success: false, message: "Bad response" }));
  return { status: res.status, ...data };
}

function money(n) {
  return "₨" + Number(n).toFixed(2);
}

// ---------- Auth guard ----------
let _currentUserId = null; // set in guardSession(); used to scope localStorage budget

async function guardSession() {
  const me = await api("auth/me.php");
  if (!me.success) {
    window.location.href = "login.html";
    return;
  }
  $("userName").textContent = me.user.name;
  // Store a user-scoped key so budgets don't bleed between accounts
  _currentUserId = me.user.id || me.user.name || "default";
}

$("logoutBtn").addEventListener("click", async () => {
  await api("auth/logout.php", { method: "POST" });
  window.location.href = "login.html";
});

// ---------- Expense form ----------
$("date").valueAsDate = new Date();

$("expenseForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = $("addBtn");
  btn.disabled = true;
  btn.textContent = "Adding…";

  const payload = {
    amount: $("amount").value,
    category: $("category").value,
    date: $("date").value,
    note: $("note").value,
  };

  const res = await api("api/add_expense.php", { method: "POST", body: JSON.stringify(payload) });

  btn.disabled = false;
  btn.textContent = "Add expense";

  if (res.success) {
    $("expenseForm").reset();
    $("date").valueAsDate = new Date();
    await loadExpenses();
    await runPrediction(); // keep the forecast in sync with the new expense
  } else {
    alert(res.message || "Could not add expense.");
  }
});

// ---------- Expense register ----------
async function loadExpenses() {
  const res = await api("api/get_expenses.php?days=90");
  const container = $("register");
  const totalEl = $("totalAmount");

  if (!res.success) {
    container.innerHTML = `<p class="empty-note">${res.message || "Could not load expenses."}</p>`;
    return;
  }

  totalEl.textContent = money(res.total);

  if (res.expenses.length === 0) {
    container.innerHTML = `<p class="empty-note">No expenses logged yet.</p>`;
    renderCategoryBars([]);
    return;
  }

  container.innerHTML = res.expenses.map((exp) => `
    <div class="register-row" data-id="${exp.id}">
      <span class="date">${exp.expense_date}</span>
      <span class="cat">${escapeHtml(exp.category)}</span>
      <span class="amt">${money(exp.amount)}</span>
      <button class="del" title="Delete" data-id="${exp.id}">&times;</button>
      ${exp.note ? `<span class="note">${escapeHtml(exp.note)}</span>` : ""}
    </div>
  `).join("");

  container.querySelectorAll(".del").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.id;
      if (!confirm("Delete this expense?")) return;
      await api("api/get_expenses.php", { method: "DELETE", body: JSON.stringify({ id }) });
      await loadExpenses();
      await runPrediction(); // forecast changes when an expense is removed
    });
  });

  // build category totals from what's currently loaded (last 90 days)
  const totals = {};
  res.expenses.forEach((e) => {
    totals[e.category] = (totals[e.category] || 0) + Number(e.amount);
  });
  renderCategoryBars(Object.entries(totals).sort((a, b) => b[1] - a[1]).slice(0, 6));

  // Re-evaluate budget against the freshly loaded expenses
  checkBudget(res.expenses);
}

function renderCategoryBars(entries) {
  const el = $("categoryBars");
  if (entries.length === 0) {
    el.innerHTML = `<p class="empty-note">Nothing to show yet.</p>`;
    return;
  }
  const max = Math.max(...entries.map((e) => e[1]));
  el.innerHTML = entries.map(([cat, total]) => `
    <div class="cat-bar-row">
      <div class="cat-bar-label"><span>${escapeHtml(cat)}</span><span>${money(total)}</span></div>
      <div class="cat-bar-track"><div class="cat-bar-fill" style="width:${(total / max) * 100}%"></div></div>
    </div>
  `).join("");
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

// ---------- Prediction ----------
$("predictBtn").addEventListener("click", runPrediction);

async function runPrediction() {
  const area = $("predictionArea");
  const btn = $("predictBtn");
  btn.disabled = true;
  area.innerHTML = `<p class="empty-note"><span class="spinner"></span> Crunching the numbers…</p>`;

  // Hide suggestions while loading
  hideSuggestions();

  const res = await api("api/predict.php");
  btn.disabled = false;

  if (!res.success) {
    area.innerHTML = `<p class="empty-note">${res.message || "Could not generate a prediction."}</p>`;
    return;
  }

  const p = res.prediction;
  const trendClass = p.trend === "rising" ? "trend-rising" : p.trend === "falling" ? "trend-falling" : "trend-stable";

  area.innerHTML = `
    <div class="stamp">
      <span class="stamp-label">Predicted · ${p.next_day.date}</span>
      <span class="stamp-amount">${money(p.next_day.amount)}</span>
      <span class="stamp-sub">${p.method.replace("_", " ")}</span>
    </div>
    <div class="metric-row"><span class="label">Next 7 days</span><span class="value">${money(p.next_7_days_total)}</span></div>
    <div class="metric-row"><span class="label">Next 30 days</span><span class="value">${money(p.next_30_days_total)}</span></div>
    <div class="metric-row"><span class="label">Avg. daily spend</span><span class="value">${money(p.avg_daily_spend)}</span></div>
    <div class="metric-row"><span class="label">Trend</span><span class="value"><span class="trend-badge ${trendClass}">${p.trend}</span></span></div>
  `;

  // Render saving suggestions automatically after every prediction
  renderSuggestions(p.suggestions || []);
}

// ---------- Saving Suggestions ----------

/**
 * Hide and clear the suggestions panel.
 */
function hideSuggestions() {
  const panel = $("suggestionsPanel");
  panel.classList.remove("visible");
  $("suggestionsList").innerHTML = "";
}

/**
 * Render an array of suggestion objects into the suggestions panel.
 * Each object: { type: "warning"|"stable"|"positive"|"info", icon: "emoji", text: "..." }
 */
function renderSuggestions(suggestions) {
  const panel = $("suggestionsPanel");
  const list  = $("suggestionsList");

  if (!suggestions || suggestions.length === 0) {
    // No suggestions returned – show the fallback note
    list.innerHTML = `
      <div class="suggestion-item suggestion-info">
        <span class="suggestion-icon">📊</span>
        <span class="suggestion-text">Add more daily expenses to receive personalized recommendations.</span>
      </div>`;
    panel.classList.add("visible");
    return;
  }

  // Build card HTML for each suggestion
  list.innerHTML = suggestions.map((s) => `
    <div class="suggestion-item suggestion-${escapeHtml(s.type)}">
      <span class="suggestion-icon">${escapeHtml(s.icon)}</span>
      <span class="suggestion-text">${escapeHtml(s.text)}</span>
    </div>
  `).join("");

  panel.classList.add("visible");
}

// ==========================================================
// 💰 Monthly Budget Module
// ==========================================================

/** Current budget, loaded from the server (users.monthly_budget). */
let _currentBudget = 0;

/** localStorage key from the old implementation — kept for one-time migration. */
function budgetKey() {
  return `ledger_budget_${_currentUserId}`;
}

/** Load the budget from the database; migrate any old localStorage value. */
async function loadBudget() {
  const res = await api("api/budget.php");
  _currentBudget = res.success ? parseFloat(res.budget) || 0 : 0;

  // Budgets used to be stored only in this browser's localStorage.
  // If the server has no budget yet but this browser does, push it up once.
  const legacy = parseFloat(localStorage.getItem(budgetKey()));
  if (_currentBudget <= 0 && legacy > 0) {
    const save = await api("api/budget.php", {
      method: "POST",
      body: JSON.stringify({ budget: legacy }),
    });
    if (save.success) {
      _currentBudget = legacy;
      localStorage.removeItem(budgetKey());
    }
  }
}

/**
 * Compute total spending for the current calendar month
 * from the expenses array returned by get_expenses.php.
 */
function currentMonthTotal(expenses) {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm   = String(now.getMonth() + 1).padStart(2, "0"); // "01"–"12"
  const prefix = `${yyyy}-${mm}`;                            // "2026-07"

  return expenses
    .filter((e) => e.expense_date && e.expense_date.startsWith(prefix))
    .reduce((sum, e) => sum + Number(e.amount), 0);
}

/**
 * Evaluate budget vs current-month spend and update every UI element:
 * – progress bar colour (green / orange / red)
 * – status message below the bar
 * – full-width red alert banner
 */
function checkBudget(expenses) {
  const budget = _currentBudget;
  if (!budget || budget <= 0) {
    // No budget set – hide everything
    $("budgetStatus").style.display = "none";
    hideBudgetAlert();
    return;
  }

  const spent   = currentMonthTotal(expenses);
  const pct     = Math.min((spent / budget) * 100, 100); // cap bar at 100 %
  const isOver  = spent > budget;
  const isWarn  = !isOver && pct >= 80;                  // ≥ 80 % → warning

  // ---- Update input placeholder to remind user of current setting ----
  $("budgetInput").placeholder = `Current: ${money(budget)}`;

  // ---- Show the status section ----
  $("budgetStatus").style.display = "block";
  $("budgetSpentLabel").textContent = `Spent: ${money(spent)}`;
  $("budgetLimitLabel").textContent = `Limit: ${money(budget)}`;

  // ---- Progress bar ----
  const fill = $("budgetBarFill");
  fill.style.width = pct + "%";
  fill.classList.remove("warn", "over");
  if (isOver)     fill.classList.add("over");
  else if (isWarn) fill.classList.add("warn");

  // ---- Status message ----
  const msg = $("budgetStatusMsg");
  msg.classList.remove("safe", "warn", "over");
  if (isOver) {
    msg.textContent = `⛔ Over budget by ${money(spent - budget)} this month!`;
    msg.classList.add("over");
  } else if (isWarn) {
    const remaining = budget - spent;
    msg.textContent = `⚠️ ${pct.toFixed(0)}% used — only ${money(remaining)} left.`;
    msg.classList.add("warn");
  } else {
    const remaining = budget - spent;
    msg.textContent = `✅ On track — ${money(remaining)} remaining this month.`;
    msg.classList.add("safe");
  }

  // ---- Full-width red alert banner ----
  if (isOver) {
    $("budgetAlertMsg").textContent =
      `🚨 Budget exceeded! You've spent ${money(spent)} of your ${money(budget)} monthly limit.`;
    showBudgetAlert();
  } else {
    hideBudgetAlert();
  }
}

/** Slide the red banner into view. */
function showBudgetAlert() {
  const el = $("budgetAlert");
  el.classList.add("visible");
  // Re-trigger the slide animation each time
  el.style.animation = "none";
  el.offsetHeight;  // reflow
  el.style.animation = "";
}

/** Hide the red banner. */
function hideBudgetAlert() {
  $("budgetAlert").classList.remove("visible");
}

// ---- Budget form – save new budget (persisted in the database) ----
$("budgetForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const raw = parseFloat($("budgetInput").value);
  if (!raw || raw <= 0) return;

  const btn = $("budgetSaveBtn");
  btn.disabled = true;
  const res = await api("api/budget.php", {
    method: "POST",
    body: JSON.stringify({ budget: raw }),
  });
  btn.disabled = false;

  if (!res.success) {
    alert(res.message || "Could not save budget.");
    return;
  }

  _currentBudget = raw;
  $("budgetInput").value = "";
  $("budgetInput").placeholder = `Current: ${money(raw)}`;

  // Reload expenses so checkBudget runs with fresh data
  await loadExpenses();
});

// ---- Dismiss alert button ----
$("budgetAlertClose").addEventListener("click", hideBudgetAlert);

// ==========================================================
// 🤖 Smart Advice (powered by the Python prediction model)
// ==========================================================

$("aiAdviceBtn").addEventListener("click", async () => {
  const btn = $("aiAdviceBtn");
  const area = $("aiAdviceArea");
  btn.disabled = true;
  btn.textContent = "Thinking…";
  area.innerHTML = `<p class="empty-note"><span class="spinner"></span> Analyzing your spending…</p>`;

  const res = await api("api/ai_advice.php", {
    method: "POST",
    body: JSON.stringify({}),
  });

  btn.disabled = false;
  btn.textContent = "Get AI advice";

  if (!res.success) {
    area.innerHTML = `<p class="empty-note">${escapeHtml(res.message || "Could not get advice right now.")}</p>`;
    return;
  }

  area.innerHTML = renderAdviceHtml(res.advice, res.source);
});

/**
 * Convert plain-text advice ("-" bullets and paragraphs) to safe HTML.
 * source: "model" (prediction engine ran) or "rules" (fallback tips only).
 */
function renderAdviceHtml(text, source) {
  const lines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let html = "";
  let inList = false;

  for (const line of lines) {
    const m = line.match(/^[-•*]\s+(.*)/);
    if (m) {
      if (!inList) { html += "<ul>"; inList = true; }
      html += `<li>${escapeHtml(m[1])}</li>`;
    } else {
      if (inList) { html += "</ul>"; inList = false; }
      html += `<p>${escapeHtml(line)}</p>`;
    }
  }
  if (inList) html += "</ul>";

  const badge = source === "rules"
    ? `<div class="ai-source-badge">General tips — log at least 3 expenses so the prediction model can personalize advice.</div>`
    : "";

  return `<div class="ai-advice-result">${html}${badge}</div>`;
}

// ---------- Init ----------
(async function init() {
  await guardSession();          // sets _currentUserId
  await loadBudget();            // sets _currentBudget from the database
  await loadExpenses();          // calls checkBudget() internally
  runPrediction();

  // Pre-fill placeholder if a budget is already saved
  if (_currentBudget > 0) $("budgetInput").placeholder = `Current: ${money(_currentBudget)}`;
})();
