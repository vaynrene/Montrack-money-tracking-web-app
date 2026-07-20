<?php
session_start();
include "../config/db.php";

if (!isset($_SESSION['user_id'])) {
    header("Location: ../auth/login.php");
    exit;
}

$user_id = $_SESSION['user_id'];
$month = date("Y-m");

$message = "";


if ($_SERVER["REQUEST_METHOD"] == "POST") {

    $limit = $_POST['budget_limit'];
    $goal = $_POST['savings_goal'];

    $sql = "INSERT INTO budgets (user_id, month, budget_limit, savings_goal)
            VALUES ($user_id, '$month', $limit, $goal)
            ON DUPLICATE KEY UPDATE
            budget_limit=$limit, savings_goal=$goal";

    $conn->query($sql);

    $message = "Budget saved!";
}

$result = $conn->query("
    SELECT * FROM budgets 
    WHERE user_id=$user_id AND month='$month'
");

$data = $result->fetch_assoc();
?>

<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Budget Settings</title>
<script src="../assets/script.js"></script>
<script src="../assets/particles.js"></script>
<link rel="stylesheet" href="../assets/style.css">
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

<h2>Monthly Budget</h2>

<?php if ($message): ?>
<p style="color:lightgreen; text-align:center;">
    <?= $message ?>
</p>
<?php endif; ?>

<form method="POST">

<input type="number" name="budget_limit"
       placeholder="Monthly Budget Limit"
       value="<?= $data['budget_limit'] ?? '' ?>" required>

<input type="number" name="savings_goal"
       placeholder="Savings Goal"
       value="<?= $data['savings_goal'] ?? '' ?>" required>

<button type="submit">Save</button>

</form>

</div>

</body>
</html>