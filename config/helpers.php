<?php
if (session_status() === PHP_SESSION_NONE) {
    session_start();
}

header("Content-Type: application/json");
header("Access-Control-Allow-Credentials: true");

function json_input(): array {
    $data = json_decode(file_get_contents("php://input"), true);
    return is_array($data) ? $data : [];
}

function respond(bool $success, string $message, array $extra = [], int $code = 200): void {
    http_response_code($code);
    echo json_encode(array_merge(["success" => $success, "message" => $message], $extra));
    exit;
}

function require_login(): int {
    if (empty($_SESSION['user_id'])) {
        respond(false, "Not authenticated. Please log in.", [], 401);
    }
    return (int) $_SESSION['user_id'];
}
