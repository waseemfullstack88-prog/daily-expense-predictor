<?php
require_once __DIR__ . "/../config/db.php";
require_once __DIR__ . "/../config/helpers.php";

$userId = require_login();

if ($_SERVER['REQUEST_METHOD'] === 'DELETE') {
    $input = json_input();
    $id = (int) ($input['id'] ?? 0);
    $stmt = $pdo->prepare("DELETE FROM expenses WHERE id = ? AND user_id = ?");
    $stmt->execute([$id, $userId]);
    respond(true, "Expense deleted.");
}

$days = isset($_GET['days']) ? (int) $_GET['days'] : 90;

$stmt = $pdo->prepare(
    "SELECT id, category, amount, expense_date, note
     FROM expenses
     WHERE user_id = ? AND expense_date >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
     ORDER BY expense_date DESC, id DESC"
);
$stmt->execute([$userId, $days]);
$rows = $stmt->fetchAll();

$total = 0;
foreach ($rows as $r) {
    $total += (float) $r['amount'];
}

respond(true, "OK", ["expenses" => $rows, "total" => round($total, 2), "count" => count($rows)]);
