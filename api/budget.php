<?php
require_once __DIR__ . "/../config/db.php";
require_once __DIR__ . "/../config/helpers.php";

$userId = require_login();

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $stmt = $pdo->prepare("SELECT monthly_budget FROM users WHERE id = ?");
    $stmt->execute([$userId]);
    respond(true, "OK", ["budget" => (float) $stmt->fetchColumn()]);
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $input  = json_input();
    $budget = $input['budget'] ?? null;

    if ($budget === null || !is_numeric($budget) || (float) $budget <= 0) {
        respond(false, "Please enter a valid budget greater than 0.", [], 422);
    }

    $stmt = $pdo->prepare("UPDATE users SET monthly_budget = ? WHERE id = ?");
    $stmt->execute([(float) $budget, $userId]);

    respond(true, "Budget saved.", ["budget" => (float) $budget]);
}

respond(false, "Invalid request method", [], 405);
