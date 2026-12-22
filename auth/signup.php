<?php
require_once __DIR__ . "/../config/helpers.php";
require_once __DIR__ . "/../config/db.php";

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    respond(false, "Invalid request method", [], 405);
}

$input    = json_input();
$name     = trim($input['name'] ?? '');
$email    = trim(strtolower($input['email'] ?? ''));
$password = $input['password'] ?? '';

if ($name === '' || $email === '' || $password === '') {
    respond(false, "Name, email and password are all required.", [], 422);
}
if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    respond(false, "Please enter a valid email address.", [], 422);
}
if (strlen($password) < 6) {
    respond(false, "Password must be at least 6 characters.", [], 422);
}

$check = $pdo->prepare("SELECT id FROM users WHERE email = ?");
$check->execute([$email]);
if ($check->fetch()) {
    respond(false, "An account with this email already exists.", [], 409);
}

$hash = password_hash($password, PASSWORD_BCRYPT);

$stmt = $pdo->prepare("INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)");
$stmt->execute([$name, $email, $hash]);

$_SESSION['user_id']   = (int) $pdo->lastInsertId();
$_SESSION['user_name'] = $name;

respond(true, "Account created successfully.", [
    "user" => ["id" => $_SESSION['user_id'], "name" => $name, "email" => $email]
]);
