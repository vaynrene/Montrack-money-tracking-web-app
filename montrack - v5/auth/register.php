<?php
session_start();
include "../config/db.php";

$error = "";
$success = "";

if ($_SERVER["REQUEST_METHOD"] == "POST") {

    $username = trim($_POST['username']);
    $password = $_POST['password'];

    $check = $conn->query("SELECT * FROM users WHERE username='$username'");

    if ($check->num_rows > 0) {
        $error = "Username already exists!";
    } else {

        
        $sql = "INSERT INTO users (username, password)
                VALUES ('$username', '$password')";

        if ($conn->query($sql)) {
            $success = "Account created successfully! You can now login.";
        } else {
            $error = "Error creating account.";
        }
    }
}
?>

<!DOCTYPE html>
<html>
<head>
    <title>Register</title>
    <link rel="stylesheet" href="../assets/style.css">
</head>

<body>

<div class="form-container">

    <h2>Create Account</h2>

    <?php if ($error): ?>
        <p style="color:red; text-align:center;"><?= $error ?></p>
    <?php endif; ?>

    <?php if ($success): ?>
        <p style="color:lightgreen; text-align:center;"><?= $success ?></p>
    <?php endif; ?>

    <form method="POST">

        <label for="username">Username</label>
        <input type="text" id="username" name="username" placeholder="Username" required>

        <label for="password">Password</label>
        <input type="password" id="password" name="password" placeholder="Password" required>

        <button type="submit">Register</button>

    </form>

    <p style="text-align:center; margin-top:10px;">
        Already have an account?
        <a href="login.php">Login</a>
    </p>

</div>

<script src="../assets/script.js"></script>
</script>
</body>
</html>