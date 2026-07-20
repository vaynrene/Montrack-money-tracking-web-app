<?php
session_start();
include "../config/db.php";


if (!isset($_SESSION['user_id'])) {
    header("Location: ../auth/login.php");
    exit;
}

$user_id = $_SESSION['user_id'];
$username = $_SESSION['username'];

$message = "";
$error = "";

if (isset($_POST['update_username'])) {
    $new_username = trim($_POST['new_username']);
    $current_password = $_POST['current_password'];
    
    $user_check = $conn->query("SELECT password FROM users WHERE user_id = $user_id")->fetch_assoc();
    
    if ($current_password === $user_check['password'] && !empty($new_username)) {
        $check = $conn->query("SELECT user_id FROM users WHERE username = '$new_username' AND user_id != $user_id");
        
        if ($check->num_rows === 0) {
            $stmt = $conn->prepare("UPDATE users SET username = ? WHERE user_id = ?");
            $stmt->bind_param("si", $new_username, $user_id);
            $stmt->execute();
            
            $_SESSION['username'] = $new_username;
            $username = $new_username;
            $message = "Username updated successfully!";
        } else {
            $error = "Username already taken!";
        }
    } else {
        $error = "Invalid password or empty username!";
    }
}

if (isset($_POST['change_password'])) {
    $current_password = $_POST['current_password'];
    $new_password = $_POST['new_password'];
    $confirm_password = $_POST['confirm_password'];
    
    $user_check = $conn->query("SELECT password FROM users WHERE user_id = $user_id")->fetch_assoc();
    
    if ($current_password === $user_check['password'] && !empty($new_password)) {
        if ($new_password === $confirm_password) {
            $stmt = $conn->prepare("UPDATE users SET password = ? WHERE user_id = ?");
            $stmt->bind_param("si", $new_password, $user_id);
            $stmt->execute();
            
            $message = "Password updated successfully!";
        } else {
            $error = "New passwords do not match!";
        }
    } else {
        $error = "Invalid current password!";
    }
}

if (isset($_POST['delete_account'])) {
    $password = $_POST['delete_password'];
    $confirmation = $_POST['delete_confirmation'];
    
    $user_check = $conn->query("SELECT password FROM users WHERE user_id = $user_id")->fetch_assoc();
    
    if ($password === $user_check['password'] && $confirmation === 'DELETE') {
        $conn->begin_transaction();
        
        try {
            $conn->query("DELETE FROM transactions WHERE user_id = $user_id");
            
            $conn->query("DELETE FROM categories WHERE user_id = $user_id");
            
            $conn->query("DELETE FROM budgets WHERE user_id = $user_id");
            
            $conn->query("DELETE FROM users WHERE user_id = $user_id");
            
            $conn->commit();
            
            session_destroy();
            header("Location: ../auth/login.php?deleted=true");
            exit;
            
        } catch (Exception $e) {
            $conn->rollback();
            $error = "Error deleting account. Please try again.";
        }
    } else {
        $error = "Invalid password or confirmation!";
    }
}
?>

<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Account Settings - Montrack</title>
    <link rel="stylesheet" href="../assets/style.css">
    <script src="../assets/script.js"></script>
</head>
<body>

<div class="navbar">
    <h2>Montrack 💰</h2>
    <div class="nav-links">
        <span style="color:gold; margin-right:10px;">
            Hello, <?php echo $_SESSION['username']; ?>
        </span>
        <a href="dashboard.php">Dashboard</a>
        <a href="account.php">Account</a>
        <a href="Budget.php">Budget</a>
        <a href="About.php">About</a>
        <a href="../auth/logout.php">Logout</a>
    </div>
</div>
</div>
<div class="form-container">
    <h2>Account Settings</h2>
    
    <p style="text-align:center; margin-bottom:15px;">
        Logged in as: <b><?= htmlspecialchars($username) ?></b>
    </p>

    <?php if ($message): ?>
        <p style="color:lightgreen; text-align:center; margin-bottom:15px;">
            <?= $message ?>
        </p>
    <?php endif; ?>

    <?php if ($error): ?>
        <p style="color:red; text-align:center; margin-bottom:15px;">
            <?= $error ?>
        </p>
    <?php endif; ?>


    <h3>Update Username</h3>
    <form method="POST">
        <input type="text" name="new_username" placeholder="New Username" required>
        <input type="password" name="current_password" placeholder="Current Password" required>
        <button type="submit" name="update_username">Update Username</button>
    </form>

    <hr style="margin: 30px 0; border: 1px solid #333;">


    <h3>Change Password</h3>
    <form method="POST">
        <input type="password" name="current_password" placeholder="Current Password" required>
        <input type="password" name="new_password" placeholder="New Password" required>
        <input type="password" name="confirm_password" placeholder="Confirm New Password" required>
        <button type="submit" name="change_password">Update Password</button>
    </form>

    <hr style="margin: 30px 0; border: 1px solid #333;">


    <h3 style="color:red;">Danger Zone</h3>
    <p style="color:#999; font-size:14px; text-align:center; margin-bottom:15px;">
        ⚠️ This action cannot be undone. All your data will be permanently deleted.
    </p>
    
    <form method="POST" onsubmit="return confirm('Are you absolutely sure? This will delete ALL your data permanently.');">
        <input type="password" name="delete_password" placeholder="Enter current password" required>
        <input type="text" name="delete_confirmation" placeholder="Type 'DELETE' to confirm" required>
        <button type="submit" name="delete_account" style="background:red; color:white; margin-top:10px;">
            Delete My Account
        </button>
    </form>
</div>

</body>
</html>