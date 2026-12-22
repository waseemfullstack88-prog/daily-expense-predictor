<?php
require_once __DIR__ . "/../config/db.php";
require_once __DIR__ . "/../config/helpers.php";

$userId = require_login();

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    respond(false, "Invalid request method", [], 405);
}

$input    = json_input();
$category = trim($input['category'] ?? 'Other');
$amount   = $input['amount'] ?? null;
$date     = trim($input['date'] ?? date('Y-m-d'));
$note     = trim($input['note'] ?? '');

if ($amount === null || !is_numeric($amount) || (float) $amount <= 0) {
    respond(false, "Please enter a valid amount greater than 0.", [], 422);
}
if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
    respond(false, "Date must be in YYYY-MM-DD format.", [], 422);
}

$stmt = $pdo->prepare(
    "INSERT INTO expenses (user_id, category, amount, expense_date, note)
     VALUES (?, ?, ?, ?, ?)"
);
$stmt->execute([$userId, $category, (float) $amount, $date, $note]);

respond(true, "Expense added.", ["id" => (int) $pdo->lastInsertId()]);
