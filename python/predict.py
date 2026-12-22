#!/usr/bin/env python3
"""
Daily Expense Predictor - prediction engine.

Reads a JSON file (path given as argv[1]) shaped like:
    {"expenses": [{"date": "2026-06-01", "amount": 12.5, "category": "Food"}, ...]}

Prints a single JSON object to stdout. No other output is allowed on stdout,
since PHP parses it directly.

Method: aggregates spend per calendar day, fills gaps with 0, then fits a
simple ordinary-least-squares line (spend vs. day index) using only the
standard library. Falls back to a moving average when there isn't enough
signal for a trend line to be meaningful.
"""

import sys
import json
from datetime import date, timedelta
from collections import defaultdict


def linreg(xs, ys):
    """Ordinary least squares slope/intercept for y = a + b*x."""
    n = len(xs)
    mean_x = sum(xs) / n
    mean_y = sum(ys) / n
    num = sum((x - mean_x) * (y - mean_y) for x, y in zip(xs, ys))
    den = sum((x - mean_x) ** 2 for x in xs)
    b = num / den if den != 0 else 0.0
    a = mean_y - b * mean_x
    return a, b


# ---------------------------------------------------------------------------
# Suggestion engine
# ---------------------------------------------------------------------------

# Category-specific tips: triggered when a category's total exceeds
# CATEGORY_HIGH_THRESHOLD percent of the overall recorded spending.
CATEGORY_HIGH_THRESHOLD = 0.30  # 30 %

CATEGORY_TIPS = {
    "food":          ("🍳", "Consider cooking at home more often to cut food costs."),
    "transport":     ("🚌", "Use public transportation or carpooling when possible."),
    "shopping":      ("🛍️", "Unsubscribe from retail newsletters to avoid impulse deals."),
    "entertainment": ("🎬", "Reduce entertainment spending — look for free local events."),
    "bills":         ("💡", "Review your subscriptions and cancel unused services."),
    "health":        ("🏥", "Compare pharmacy prices and consider generic medicines."),
    "groceries":     ("🛒", "Plan weekly meals and stick to a shopping list."),
}

# Tolerance band: within ±STABLE_BAND % of average is considered "stable"
STABLE_BAND = 0.10  # 10 %

# Minimum days of history required before we give personalised suggestions
MIN_HISTORY_DAYS = 3


def generate_suggestions(predicted, avg_daily, top_categories, history_days,
                         budget=0.0, month_spent=0.0):
    """Return a list of suggestion dicts: {type, icon, text}.

    type ∈ {"warning", "stable", "positive", "info"}
    """
    suggestions = []

    # --- Insufficient data guard ---
    if history_days < MIN_HISTORY_DAYS or avg_daily == 0:
        return [{"type": "info", "icon": "📊",
                 "text": "Add more daily expenses to receive personalized recommendations."}]

    over_budget = budget > 0 and month_spent > budget

    # --- Budget status takes priority over everything else ---
    if over_budget:
        suggestions.append({
            "type": "warning", "icon": "⛔",
            "text": "You have already exceeded your monthly budget. "
                    "Stop all non-essential spending for the rest of the month."
        })

    ratio = predicted / avg_daily if avg_daily else 1.0

    # --- Spending-level suggestions ---
    if over_budget:
        # Don't praise "stable" spending when the budget is already blown.
        suggestions.append({
            "type": "warning", "icon": "🎯",
            "text": "Set a strict daily limit and log every expense until the new month starts."
        })
    elif ratio > (1 + STABLE_BAND):
        suggestions.append({
            "type": "warning", "icon": "⚠️",
            "text": "Your predicted spending is higher than usual. Consider reducing unnecessary purchases."
        })
        suggestions.append({
            "type": "warning", "icon": "🎯",
            "text": "Try setting a spending limit for tomorrow."
        })
        suggestions.append({
            "type": "warning", "icon": "🛑",
            "text": "Avoid impulse buying — wait 24 hours before unplanned purchases."
        })
    elif ratio < (1 - STABLE_BAND):
        suggestions.append({
            "type": "positive", "icon": "🎉",
            "text": "Great! You are likely to spend less than usual tomorrow."
        })
        suggestions.append({
            "type": "positive", "icon": "💰",
            "text": "Consider saving the remaining amount or moving it to an emergency fund."
        })
    else:
        suggestions.append({
            "type": "stable", "icon": "✅",
            "text": "Your spending is stable. Keep maintaining your budget."
        })

    # --- Category-specific suggestions ---
    if top_categories:
        overall_total = sum(v for _, v in top_categories)
        for cat_name, cat_total in top_categories:
            share = cat_total / overall_total if overall_total else 0
            key = cat_name.lower()
            if share >= CATEGORY_HIGH_THRESHOLD and key in CATEGORY_TIPS:
                icon, tip = CATEGORY_TIPS[key]
                suggestions.append({"type": "info", "icon": icon, "text": tip})

    return suggestions


def main():
    if len(sys.argv) < 2:
        print(json.dumps({"success": False, "message": "No input file provided."}))
        return

    try:
        with open(sys.argv[1], "r") as f:
            data = json.load(f)
    except Exception as e:
        print(json.dumps({"success": False, "message": f"Could not read input: {e}"}))
        return

    records = data.get("expenses", [])
    if len(records) < 3:
        print(json.dumps({"success": False, "message": "Not enough data yet."}))
        return

    # ---- Aggregate amount per calendar day ----
    daily = defaultdict(float)
    category_totals = defaultdict(float)
    for r in records:
        try:
            d = date.fromisoformat(r["date"])
        except Exception:
            continue
        daily[d] += float(r["amount"])
        category_totals[r.get("category", "Other")] += float(r["amount"])

    if not daily:
        print(json.dumps({"success": False, "message": "No valid dated expenses found."}))
        return

    start = min(daily.keys())
    end = max(daily.keys())
    span = (end - start).days + 1

    # Fill every day in range (including zero-spend days) so the trend
    # reflects real spending frequency, not just days something was logged.
    xs, ys = [], []
    d = start
    idx = 0
    while d <= end:
        xs.append(idx)
        ys.append(round(daily.get(d, 0.0), 2))
        idx += 1
        d += timedelta(days=1)

    total_spent = sum(ys)
    avg_daily = total_spent / span

    # ---- Choose method based on how much history we have ----
    method = "linear_trend"
    if span < 7:
        # Too little history for a trend line to mean anything - use average.
        method = "moving_average"
        a, b = avg_daily, 0.0
    else:
        a, b = linreg(xs, ys)
        # Guard against a wild/negative runaway slope from sparse data.
        if a < 0:
            a = avg_daily

    def predict_day(offset_idx):
        val = a + b * offset_idx
        return max(0.0, round(val, 2))

    next_idx = span  # the day right after the last known day
    next_day_amount = predict_day(next_idx)
    next_7_amount = round(sum(predict_day(next_idx + i) for i in range(7)), 2)
    next_30_amount = round(sum(predict_day(next_idx + i) for i in range(30)), 2)

    trend = "rising" if b > 0.5 else ("falling" if b < -0.5 else "stable")

    top_categories = sorted(category_totals.items(), key=lambda kv: kv[1], reverse=True)[:5]

    # ---- Generate saving suggestions ----
    suggestions = generate_suggestions(
        predicted=next_day_amount,
        avg_daily=avg_daily,
        top_categories=top_categories,
        history_days=span,
        budget=float(data.get("budget", 0) or 0),
        month_spent=float(data.get("month_spent", 0) or 0),
    )

    result = {
        "success": True,
        "message": "Prediction generated.",
        "method": method,
        "history_days": span,
        "avg_daily_spend": round(avg_daily, 2),
        "trend": trend,
        "daily_slope": round(b, 4),
        "next_day": {"date": str(end + timedelta(days=1)), "amount": next_day_amount},
        "next_7_days_total": next_7_amount,
        "next_30_days_total": next_30_amount,
        "top_categories": [{"category": c, "total": round(v, 2)} for c, v in top_categories],
        "suggestions": suggestions,
    }

    print(json.dumps(result))


if __name__ == "__main__":
    main()
