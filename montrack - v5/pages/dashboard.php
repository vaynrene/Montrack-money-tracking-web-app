<?php
session_start();
include "../config/db.php";


if (!isset($_SESSION['user_id'])) {
    header("Location: ../auth/login.php");
    exit;
}

$user_id = $_SESSION['user_id'];


$selectedMonth = isset($_GET['month']) && preg_match('/^\d{4}-\d{2}$/', $_GET['month'])
    ? $_GET['month']
    : date('Y-m');

$safeMonth = $conn->real_escape_string($selectedMonth);



$monthOptions = "";

$monthsQuery = "
    SELECT DISTINCT DATE_FORMAT(trans_date, '%Y-%m') AS month
    FROM transactions
    WHERE user_id = $user_id
    ORDER BY month DESC
";

$monthsResult = $conn->query($monthsQuery);

while ($monthRow = $monthsResult->fetch_assoc()) {

    $month = $monthRow['month'];

    $selected = ($month === $selectedMonth)
        ? "selected"
        : "";

    $monthOptions .= "
        <option value='$month' $selected>
            $month
        </option>
    ";
}


$monthlyIncome = $conn->query("
    SELECT SUM(amount) AS total 
    FROM transactions 
    WHERE user_id = $user_id 
      AND type = 'income'
      AND DATE_FORMAT(trans_date, '%Y-%m') = '$safeMonth'
")->fetch_assoc()['total'] ?? 0;


$monthlyExpense = $conn->query("
    SELECT SUM(amount) AS total 
    FROM transactions 
    WHERE user_id = $user_id 
      AND type = 'expense'
      AND DATE_FORMAT(trans_date, '%Y-%m') = '$safeMonth'
")->fetch_assoc()['total'] ?? 0;


$savings = $monthlyIncome - $monthlyExpense;


$income = $conn->query("
    SELECT SUM(amount) AS total 
    FROM transactions 
    WHERE user_id = $user_id AND type = 'income'
")->fetch_assoc()['total'] ?? 0;

$expense = $conn->query("
    SELECT SUM(amount) AS total 
    FROM transactions 
    WHERE user_id = $user_id AND type = 'expense'
")->fetch_assoc()['total'] ?? 0;

$balance = $income - $expense;


$chartQuery = $conn->query("
    SELECT 
        c.category_name, 
        SUM(t.amount) AS total
    FROM transactions t
    INNER JOIN categories c ON t.category_id = c.category_id
    WHERE t.user_id = $user_id 
      AND t.type = 'expense'
      AND DATE_FORMAT(t.trans_date, '%Y-%m') = '$safeMonth'
    GROUP BY t.category_id
");

$labels = [];
$data   = [];

while ($row = $chartQuery->fetch_assoc()) {
    $labels[] = $row['category_name'];
    $data[]   = $row['total'];
}


$lineQuery = $conn->query("
    SELECT 
        DATE_FORMAT(trans_date, '%b') AS month,
        SUM(amount) AS total
    FROM transactions
    WHERE user_id = $user_id
      AND type = 'expense'
    GROUP BY MONTH(trans_date)
    HAVING total > 0
    ORDER BY MONTH(trans_date)
");

$lineLabels = [];
$lineData   = [];

while ($row = $lineQuery->fetch_assoc()) {
    $lineLabels[] = $row['month'];
    $lineData[]   = $row['total'];
}


$highestQuery = $conn->query("
    SELECT 
        c.category_name,
        SUM(t.amount) AS total
    FROM transactions t
    INNER JOIN categories c ON t.category_id = c.category_id
    WHERE t.user_id = $user_id
      AND t.type = 'expense'
      AND DATE_FORMAT(t.trans_date, '%Y-%m') = '$safeMonth'
    GROUP BY c.category_id
    HAVING total > 0
    ORDER BY total DESC
    LIMIT 1
");

$highestCategory = $highestQuery->fetch_assoc();


$spendingSummary = $conn->query("
    SELECT 
        b.budget_limit,
        IFNULL(SUM(t.amount), 0) AS total_spent
    FROM budgets b
    LEFT JOIN transactions t 
        ON b.user_id = t.user_id 
        AND DATE_FORMAT(t.trans_date, '%Y-%m') = b.month
        AND t.type = 'expense'
    WHERE b.user_id = $user_id
      AND b.month = '$safeMonth'
    GROUP BY b.budget_id
")->fetch_assoc();


$sql = "
    SELECT t.*, c.category_name 
    FROM transactions t
    INNER JOIN categories c ON t.category_id = c.category_id
    WHERE t.user_id = $user_id
      AND DATE_FORMAT(t.trans_date, '%Y-%m') = '$safeMonth'
      AND EXISTS (
          SELECT 1 FROM users u WHERE u.user_id = t.user_id
      )
    ORDER BY t.trans_date DESC
";

$result = $conn->query($sql);
?>

<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Montrack Dashboard</title>
    <link rel="stylesheet" href="../assets/style.css">
    <script src="../assets/script.js"></script>
    <script src="../assets/particles.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/chart.js"></script>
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

<div style="text-align: center; margin: 20px 0;">
    <form method="GET" style="display: inline-block;">
        <label for="month" style="margin-right: 8px; color: var(--text-primary);">Select Month:</label>
        <select id="month" name="month" onchange="this.form.submit()" style="padding: 8px 12px; border-radius: 6px; background: var(--bg-tertiary); color: var(--text-primary); border: 1px solid var(--border);">
            <?= $monthOptions ?>
        </select>
    </form>
</div>

<div class="cards">
    <div class="card income">
        <h3>Income</h3>
        <p>₱ <?= $monthlyIncome ?></p>
    </div>

    <div class="card expense">
        <h3>Expense</h3>
        <p>₱ <?= $monthlyExpense ?></p>
    </div>

    <div class="card balance">
        <h3>Balance</h3>
        <p>₱ <?= $balance ?></p>
    </div>
</div>

<div class="cards">
    <div class="card">
        <h3>Savings</h3>
        <p>₱ <?= $savings ?></p>
    </div>

    <div class="card">
        <h3>Highest Expense</h3>
        <?php if ($highestCategory): ?>
            <p><?= $highestCategory['category_name']; ?></p>
            <p style="font-size: 0.9em; opacity: 0.8;">₱ <?= $highestCategory['total']; ?></p>
        <?php else: ?>
            <p>No expense data.</p>
        <?php endif; ?>
    </div>

    <div class="card">
        <h3>Monthly Summary</h3>
        <?php if ($spendingSummary): ?>
            <p style="font-size: 0.85em;">Budget: ₱ <?= $spendingSummary['budget_limit'] ?></p>
            <p style="font-size: 0.85em;">Spent: ₱ <?= $spendingSummary['total_spent'] ?></p>
        <?php else: ?>
            <p>No budget set.</p>
        <?php endif; ?>
    </div>
</div>

<div style="display: flex; justify-content: center; align-items: flex-start; gap: 40px; margin-top:30px; flex-wrap: wrap;">
    <div style="text-align: center;">
        <h2 style="margin-bottom:20px;">Expense Breakdown (<?= $selectedMonth ?>)</h2>
        <div style="width:300px; height:300px; display: flex; justify-content: center; align-items: center;">
            <canvas id="expenseChart"></canvas>
        </div>
    </div>
    
    <div style="text-align: center;">
        <h2 style="margin-bottom:20px;">Monthly Expense Trend</h2>
        <div style="width:300px; height:300px; display: flex; justify-content: center; align-items: center;">
            <canvas id="lineChart"></canvas>
        </div>
    </div>
</div>

<div class="actions">
    <a class="btn" href="add-transaction.php">+ Add Transaction</a>
    <a class="btn" href="categories.php" style="background: #4CAF50;">+ Add Category</a>
    <input type="text" id="searchBox" placeholder="Search transactions...">
</div>

<table>
    <tr>
        <th>Type</th>
        <th>Category</th>
        <th>Amount</th>
        <th>Notes</th>
        <th>Date</th>
        <th>Action</th>
    </tr>

    <?php while ($row = $result->fetch_assoc()): ?>
        <tr>
            <td><?php echo $row['type']; ?></td>
            <td><?php echo $row['category_name']; ?></td>
            <td><?php echo $row['amount']; ?></td>
            <td><?php echo $row['notes']; ?></td>
            <td><?php echo $row['trans_date']; ?></td>
            <td>
                <a href="edit-transaction.php?id=<?php echo $row['transaction_id']; ?>">
                    Edit
                </a>
                |
                <a href="delete-transaction.php?id=<?php echo $row['transaction_id']; ?>"
                   onclick="return confirm('Delete this transaction?')">
                    Delete
                </a>
            </td>
        </tr>
    <?php endwhile; ?>
</table>


<script>

const chartLabels = <?= json_encode($labels) ?>;
const chartData   = <?= json_encode($data) ?>;


const lineLabels = <?= json_encode($lineLabels) ?>;
const lineData   = <?= json_encode($lineData) ?>;
</script>

<footer style="text-align: center; padding: 20px; color: var(--text-secondary);">
    <p>© 2026 Montrack | Budget Tracking System</p>
</footer>

</body>
</html>