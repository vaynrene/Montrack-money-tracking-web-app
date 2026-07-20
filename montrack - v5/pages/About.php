<?php
session_start();
require "../config/db.php";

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

<div class="how-to-box">

    <h2>Montrack Features</h2>

    <ul>
        <li>Track Income</li>
        <li>Track Expenses</li>
        <li>Track Balance</li>
        <li>Track Savings</li>
        <li>Financial Analytics:
            <ul>
                <li>Highest Expense Category</li>
                <li>Expense Pie Chart</li>
                <li>Monthly Trend Comparison</li>
                <li>Monthly Summary:</li>
                <ul>
                    <li>Budget</li>
                    <li>Spent</li>
                </ul>
            </ul>
        </li>
    </ul>


    <h3>How To Use</h3>

    <ol>
        <li>Register Account</li>
        <li>Login</li>
        <li>Add Transactions</li>
        <li>Track Your Money</li>
    </ol>

</div>

<script src="../assets/script.js"></script>
<script src="../assets/particles.js"></script>
</body>
</html>