<?php
// ------------------------------------------------------
// Database connection (PDO / MySQL)
// Update these 4 values to match your local environment.
// ------------------------------------------------------
$DB_HOST = "127.0.0.1";
$DB_NAME = "expense_predictor";
$DB_USER = "root";
$DB_PASS = "";

try {
    $pdo = new PDO(
        "mysql:host={$DB_HOST};dbname={$DB_NAME};charset=utf8mb4",
        $DB_USER,
        $DB_PASS,
        [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ]
    );
} catch (PDOException $e) {
    http_response_code(500);
    echo json_encode(["success" => false, "message" => "Database connection failed"]);
    exit;
}

// Absolute path to the python prediction script, used by api/predict.php
define("PYTHON_SCRIPT", __DIR__ . "/../python/predict.py");
// Change to "python" on Windows if "python3" is not on PATH
define("PYTHON_BIN", "python3");
