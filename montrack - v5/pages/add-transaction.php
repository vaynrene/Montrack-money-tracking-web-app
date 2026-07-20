<?php
session_start();
include "../config/db.php";

if (!isset($_SESSION['user_id'])) {
    header("Location: ../auth/login.php");
    exit;
}

$user_id = $_SESSION['user_id'];


$categories = $conn->query("SELECT * FROM categories");


if ($_SERVER["REQUEST_METHOD"] === "POST") {

    $category_id = $_POST['category_id'];
    $type = $_POST['type'];
    $amount = $_POST['amount'];
    $notes = $_POST['notes'];
    $date = $_POST['trans_date'];

    $sql = "INSERT INTO transactions 
            (user_id, category_id, type, amount, notes, trans_date)
            VALUES 
            ($user_id, $category_id, '$type', $amount, '$notes', '$date')";

    $conn->query($sql);


    header("Location: dashboard.php");
    exit;
}
?>

<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Add Transaction - Montrack</title>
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

    <h2>Add Transaction</h2>

    <form method="POST">

        <label for="category_id">Category</label>
        <select id="category_id" name="category_id" required>
            <option value="">Select Category</option>
            <?php while($c = $categories->fetch_assoc()) { ?>
                <option value="<?= $c['category_id']; ?>">
                    <?= $c['category_name']; ?>
                </option>
            <?php } ?>
        </select>

        <label for="type">Type</label>
        <select id="type" name="type" required>
            <option value="income">Income</option>
            <option value="expense">Expense</option>
        </select>

        <label for="amount">Amount</label>
        <input type="number" id="amount" name="amount" placeholder="Amount" required>

        <label for="notes">Notes</label>
        <input type="text" id="notes" name="notes" placeholder="Notes">

        <label for="trans_date">Date</label>
        <input type="date" id="trans_date" name="trans_date" required>

        <button type="submit">Save Transaction</button>

    </form>

</div>

</body>
</html>