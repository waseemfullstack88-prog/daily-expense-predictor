<?php
require_once __DIR__ . "/../config/helpers.php";

$_SESSION = [];
session_destroy();

respond(true, "Logged out successfully.");
