<?php
require_once __DIR__ . "/../config/helpers.php";

if (empty($_SESSION['user_id'])) {
    respond(false, "Not authenticated", [], 401);
}

respond(true, "OK", [
    "user" => ["id" => $_SESSION['user_id'], "name" => $_SESSION['user_name']]
]);
