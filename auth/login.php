<?php
require_once __DIR__ . "/../config/helpers.php";
require_once __DIR__ . "/../config/db.php";

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    respond(false, "Invalid request method", [], 405);
}

$input    = json_input();
$email    = trim(strtolower($input['email'] ?? ''));
$password = $input['password'] ?? '';

if ($email === '' || $password === '') {
    respond(false, "Email and password are required.", [], 422);
}

$stmt = $pdo->prepare("SELECT id, name, password_hash FROM users WHERE email = ?");
$stmt->execute([$email]);
$user = $stmt->fetch();

if (!$user || !password_verify($password, $user['password_hash'])) {
    respond(false, "Invalid email or password.", [], 401);
}

$_SESSION['user_id']   = (int) $user['id'];
$_SESSION['user_name'] = $user['name'];

respond(true, "Login successful.", [
    "user" => ["id" => $user['id'], "name" => $user['name'], "email" => $email]
]);
