<?php
require_once __DIR__ . "/../config/db.php";
require_once __DIR__ . "/../config/helpers.php";

$userId = require_login();

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    respond(false, "Invalid request method", [], 405);
}

// ---- Gather the user's financial snapshot (last 90 days) ----
$stmt = $pdo->prepare(
    "SELECT category, amount, expense_date
     FROM expenses
     WHERE user_id = ? AND expense_date >= DATE_SUB(CURDATE(), INTERVAL 90 DAY)
     ORDER BY expense_date ASC"
);
$stmt->execute([$userId]);
$rows = $stmt->fetchAll();

if (count($rows) === 0) {
    respond(false, "Log a few expenses first, then ask for advice.", [], 422);
}

$stmt = $pdo->prepare("SELECT monthly_budget FROM users WHERE id = ?");
$stmt->execute([$userId]);
$budget = (float) $stmt->fetchColumn();

$total = 0.0;
$monthTotal = 0.0;
$byCategory = [];
$activeDays = [];
$monthPrefix = date('Y-m');

foreach ($rows as $r) {
    $amt = (float) $r['amount'];
    $total += $amt;
    $byCategory[$r['category']] = ($byCategory[$r['category']] ?? 0) + $amt;
    if (strpos($r['expense_date'], $monthPrefix) === 0) {
        $monthTotal += $amt;
    }
    $activeDays[$r['expense_date']] = true;
}
arsort($byCategory);
$avgPerActiveDay = $total / max(count($activeDays), 1);

// ---- Run the prediction model and turn its output into advice ----
$prediction = run_prediction_model($rows, $budget, $monthTotal);

$lines = [];
$source = "rules";

if (is_array($prediction) && !empty($prediction['success'])) {
    $source = "model";
    $lines  = model_based_advice($prediction, $monthTotal, $budget);
}

// Budget/category/habit tips always apply on top of the model's view.
$lines = array_merge($lines, rule_based_advice($byCategory, $monthTotal, $budget, $avgPerActiveDay));

respond(true, "OK", ["advice" => implode("\n", $lines), "source" => $source]);

// ------------------------------------------------------

/**
 * Invoke python/predict.py on the user's expense rows (same mechanism as
 * api/predict.php). Returns the decoded result array, or null on failure so
 * the caller can fall back to rule-based tips only.
 */
function run_prediction_model(array $rows, float $budget, float $monthSpent): ?array
{
    if (count($rows) < 3) {
        return null;
    }

    $payload = json_encode([
        "expenses" => array_map(function ($r) {
            return [
                "date"     => $r['expense_date'],
                "amount"   => (float) $r['amount'],
                "category" => $r['category'],
            ];
        }, $rows),
        "budget"      => $budget,
        "month_spent" => $monthSpent,
    ]);

    $tmpFile = tempnam(sys_get_temp_dir(), "exp_");
    file_put_contents($tmpFile, $payload);

    $cmd = escapeshellcmd(PYTHON_BIN) . " " . escapeshellarg(PYTHON_SCRIPT) . " " . escapeshellarg($tmpFile);
    $output = shell_exec($cmd . " 2>&1");
    unlink($tmpFile);

    $result = json_decode($output, true);
    return is_array($result) ? $result : null;
}

/**
 * Convert the prediction engine's output (forecast, trend, suggestions)
 * into advice lines.
 */
function model_based_advice(array $p, float $monthTotal, float $budget): array
{
    $lines = [];

    $nextAmount = (float) ($p['next_day']['amount'] ?? 0);
    $lines[] = "- Tomorrow's predicted spend is Rs " . number_format($nextAmount, 2)
        . " (7-day forecast: Rs " . number_format((float) ($p['next_7_days_total'] ?? 0), 2)
        . ", 30-day: Rs " . number_format((float) ($p['next_30_days_total'] ?? 0), 2) . ").";

    $trend = $p['trend'] ?? 'stable';
    if ($trend === 'rising') {
        $lines[] = "- Your daily spending trend is rising. Cutting back now prevents a bigger overshoot later in the month.";
    } elseif ($trend === 'falling') {
        $lines[] = "- Your daily spending trend is falling — nice work, keep it up.";
    }

    if ($budget > 0 && !empty($p['next_30_days_total'])) {
        $projected = $monthTotal + (float) $p['next_30_days_total'] * (max((int) date('t') - (int) date('j'), 0) / 30);
        if ($projected > $budget) {
            $lines[] = "- At the current pace the model projects roughly Rs " . number_format($projected, 2)
                . " by month end, which is over your Rs " . number_format($budget, 2) . " budget.";
        }
    }

    // Include the model's own suggestion list.
    foreach ($p['suggestions'] ?? [] as $s) {
        if (!empty($s['text'])) {
            $lines[] = "- " . ($s['icon'] ?? '') . " " . $s['text'];
        }
    }

    return $lines;
}

function rule_based_advice(array $byCategory, float $monthTotal, float $budget, float $avgDaily): array
{
    $lines = [];

    if ($budget > 0) {
        if ($monthTotal > $budget) {
            $lines[] = "- You are over your monthly budget by Rs " . number_format($monthTotal - $budget, 2)
                . ". Pause non-essential spending (Shopping, Entertainment) for the rest of the month.";
        } else {
            $remaining = $budget - $monthTotal;
            $daysLeft  = max((int) date('t') - (int) date('j'), 1);
            $lines[] = "- You have Rs " . number_format($remaining, 2) . " left this month. Keeping daily "
                . "spending under Rs " . number_format($remaining / $daysLeft, 2) . " will keep you on track.";
        }
    } else {
        $lines[] = "- Set a monthly budget above so the app can warn you before you overspend.";
    }

    if (!empty($byCategory)) {
        $topCat   = array_key_first($byCategory);
        $topAmt   = $byCategory[$topCat];
        $catTotal = array_sum($byCategory);
        $share    = $catTotal > 0 ? round(($topAmt / $catTotal) * 100) : 0;
        $lines[] = "- {$topCat} is your biggest expense ({$share}% of your spending). Look for one "
            . "recurring {$topCat} cost you could reduce or replace this week.";
    }

    $lines[] = "- Your average spend on days you buy something is Rs " . number_format($avgDaily, 2)
        . ". Try one or two no-spend days per week to bring this down.";

    return $lines;
}
