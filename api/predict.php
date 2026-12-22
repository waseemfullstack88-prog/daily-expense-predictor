<?php
require_once __DIR__ . "/../config/db.php";
require_once __DIR__ . "/../config/helpers.php";

$userId = require_login();

// Pull up to a year of history - more history = better trend fit
$stmt = $pdo->prepare(
    "SELECT category, amount, expense_date
     FROM expenses
     WHERE user_id = ? AND expense_date >= DATE_SUB(CURDATE(), INTERVAL 365 DAY)
     ORDER BY expense_date ASC"
);
$stmt->execute([$userId]);
$rows = $stmt->fetchAll();

if (count($rows) < 3) {
    respond(false, "Add at least 3 expenses on different days before a prediction can be made.", [], 422);
}

// Budget context so the suggestion engine can react to overspending
$stmt = $pdo->prepare("SELECT monthly_budget FROM users WHERE id = ?");
$stmt->execute([$userId]);
$budget = (float) $stmt->fetchColumn();

$monthSpent = 0.0;
$monthPrefix = date('Y-m');
foreach ($rows as $r) {
    if (strpos($r['expense_date'], $monthPrefix) === 0) {
        $monthSpent += (float) $r['amount'];
    }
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

// Write payload to a temp file and pass its path to the python script,
// avoiding shell-escaping issues with long JSON strings.
$tmpFile = tempnam(sys_get_temp_dir(), "exp_");
file_put_contents($tmpFile, $payload);

$cmd = escapeshellcmd(PYTHON_BIN) . " " . escapeshellarg(PYTHON_SCRIPT) . " " . escapeshellarg($tmpFile);
$output = shell_exec($cmd . " 2>&1");
unlink($tmpFile);

$result = json_decode($output, true);

if (!is_array($result) || !isset($result['success'])) {
    respond(false, "Prediction engine error.", ["raw" => $output], 500);
}

if ($result['success']) {
    // Cache the headline prediction
    $stmt = $pdo->prepare(
        "INSERT INTO predictions (user_id, predicted_for, predicted_amount, method)
         VALUES (?, ?, ?, ?)"
    );
    $stmt->execute([
        $userId,
        $result['next_day']['date'],
        $result['next_day']['amount'],
        $result['method'],
    ]);
}

respond((bool) $result['success'], $result['message'] ?? 'OK', ["prediction" => $result]);
