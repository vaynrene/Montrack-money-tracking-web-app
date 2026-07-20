<?php
session_start();
include "../config/db.php";

if (!isset($_SESSION['user_id'])) {
    header("Location: ../auth/login.php");
    exit;
}

if (isset($_GET['id'])) {

    $id = (int) $_GET['id'];
    $user_id = $_SESSION['user_id'];

    $sql = "DELETE FROM transactions 
            WHERE transaction_id = $id 
            AND user_id = $user_id";

    $conn->query($sql);
}


header("Location: ../pages/dashboard.php");
exit;
?>