<?php
session_start();
require "../config/db.php";


$error = "";
ob_start();

if ($_SERVER["REQUEST_METHOD"] === "POST") {
    $username = trim($_POST['username']);
    $password = trim($_POST['password']);

    $sql = "SELECT * FROM users WHERE username = ?";
    $stmt = $conn->prepare($sql);
    $stmt->bind_param("s", $username);
    $stmt->execute();
    $result = $stmt->get_result();

    if ($result->num_rows === 1) {
        $user = $result->fetch_assoc();
        
        if ($password === $user['password']) {
            $_SESSION['user_id'] = $user['user_id'];
            $_SESSION['username'] = $user['username'];
            
            ob_clean();
            header("Location: ../pages/dashboard.php");
            exit;
        } else {
            $error = "Wrong password";
        }
    } else {
        $error = "User not found";
    }
}
?>

<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <link rel="stylesheet" href="../assets/style.css">
    <title>Montrack Login</title>
</head>
<body>

<div id="intro">
    <div class="coin gold">$</div>
    <div class="coin silver">$</div>
    <div class="flash"></div>

    <div id="logo">
        <h1>Montrack</h1>
        <div class="small-coins">
            <div class="small-silver"></div>
            <div class="small-gold"></div>
        </div>
    </div>

    <div id="login">
        <h2>Welcome!</h2>
        
        <?php if (!empty($error)): ?>
            <p style="color:red; text-align:center;">
                <?= $error ?>
            </p>
        <?php endif; ?>

        <form method="POST" action="">
            <label for="username">Username</label>
            <input type="text" id="username" name="username" placeholder="Username" required>
            <label for="password">Password</label>
            <input type="password" id="password" name="password" placeholder="Password" required>
            <button type="submit">Log In</button>
        </form>

        <p style="text-align:center; margin-top:10px;">
            Don't have an account?
            <a href="register.php" style="color:gold;">Register here</a>
        </p>
    </div>
</div>

<script src="../assets/script.js"></script>
<script src="../assets/particles.js"></script>
</body>
</html>