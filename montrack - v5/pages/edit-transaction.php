<?php
session_start();
include "../config/db.php";


if (!isset($_SESSION['user_id'])) {
    header("Location: ../auth/login.php");
    exit;
}

$user_id = $_SESSION['user_id'];
$id = $_GET['id'];


$result = $conn->query("
    SELECT t.*, c.category_name 
    FROM transactions t
    JOIN categories c ON t.category_id = c.category_id
    WHERE t.transaction_id = $id AND t.user_id = $user_id
");

if ($result->num_rows === 0) {
    header("Location: dashboard.php");
    exit;
}

$data = $result->fetch_assoc();

$categories = $conn->query("SELECT * FROM categories");

if ($_SERVER["REQUEST_METHOD"] == "POST") {
    $type = $_POST['type'];
    $category_id = $_POST['category_id'];
    $amount = $_POST['amount'];
    $notes = $_POST['notes'];
    $trans_date = $_POST['trans_date'];
    
    if (!empty($amount) && !empty($trans_date)) {
        $stmt = $conn->prepare("
            UPDATE transactions 
            SET type = ?, category_id = ?, amount = ?, notes = ?, trans_date = ?
            WHERE transaction_id = ? AND user_id = ?
        ");
        $stmt->bind_param("sidsssi", $type, $category_id, $amount, $notes, $trans_date, $id, $user_id);
        $stmt->execute();
        
        header("Location: dashboard.php");
        exit;
    }
}
?>

<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Edit Transaction - Montrack</title>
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
        <a href="About.php">About</a>
        <a href="../auth/logout.php">Logout</a>
    </div>
</div>
<div class="form-container">
    <h2>Edit Transaction</h2>
    
    <form method="POST">
        
        <label for="typeSelect">Transaction Type</label>
        <select name="type" id="typeSelect" required>
            <option value="">Select Type</option>
            <option value="income" <?= $data['type'] == 'income' ? 'selected' : '' ?>>Income</option>
            <option value="expense" <?= $data['type'] == 'expense' ? 'selected' : '' ?>>Expense</option>
        </select>


        <label for="categorySelect">Category</label>
        <select name="category_id" id="categorySelect" required>
            <option value="">Select Category</option>
            <?php while ($cat = $categories->fetch_assoc()): ?>
                <option value="<?= $cat['category_id'] ?>" 
                        data-type="<?= $cat['type'] ?>"
                        <?= $data['category_id'] == $cat['category_id'] ? 'selected' : '' ?>>
                    <?= htmlspecialchars($cat['category_name']) ?>
                </option>
            <?php endwhile; ?>
        </select>


        <label for="amount">Amount</label>
        <input type="number" id="amount" name="amount" 
               value="<?= $data['amount'] ?>" 
               placeholder="Amount" 
               step="0.01" 
               min="0.01" 
               required>


        <label for="trans_date">Date</label>
        <input type="date" id="trans_date" name="trans_date" 
               value="<?= $data['trans_date'] ?>" 
               max="<?= date('Y-m-d') ?>" 
               required>


        <label for="notes">Notes</label>
        <input type="text" id="notes" name="notes" 
               value="<?= htmlspecialchars($data['notes']) ?>" 
               placeholder="Notes (optional)">


        <button type="submit">Update Transaction</button>
        

        <a href="dashboard.php" style="display:block; text-align:center; margin-top:10px; color:gold;">
            Cancel
        </a>
    </form>
</div>

<script>

document.getElementById('typeSelect').addEventListener('change', function() {
    const selectedType = this.value;
    const categorySelect = document.getElementById('categorySelect');
    const options = categorySelect.querySelectorAll('option');
    
    categorySelect.value = '';
    
    options.forEach(option => {
        if (option.value === '') {
            option.style.display = 'block';
        } else {
            const optionType = option.getAttribute('data-type');
            option.style.display = (selectedType === '' || optionType === selectedType) ? 'block' : 'none';
        }
    });
});


document.addEventListener('DOMContentLoaded', function() {
    const typeSelect = document.getElementById('typeSelect');
    if (typeSelect.value) {
        typeSelect.dispatchEvent(new Event('change'));
    }
});
</script>

</body>
</html>