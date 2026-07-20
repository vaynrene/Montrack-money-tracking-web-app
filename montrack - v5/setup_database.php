<?php

include "config/db.php";

echo "<h2>Montrack Database Setup</h2>";


echo "<h3>Creating/Updating Tables...</h3>";

$conn->query("CREATE TABLE IF NOT EXISTS users (
    user_id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(50) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
)") or die("Error creating users table: " . $conn->error);
echo "✅ Users table ready<br>";

$table_exists = $conn->query("SHOW TABLES LIKE 'categories'")->num_rows > 0;

if (!$table_exists) {
    $conn->query("CREATE TABLE categories (
        category_id INT AUTO_INCREMENT PRIMARY KEY,
        category_name VARCHAR(100) NOT NULL,
        type ENUM('income', 'expense') NOT NULL,
        color VARCHAR(7) DEFAULT '#FFD700',
        user_id INT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
    )") or die("Error creating categories table: " . $conn->error);
    echo "✅ Categories table created fresh<br>";
} else {
    echo "📝 Updating existing categories table...<br>";
    
    $columns = $conn->query("SHOW COLUMNS FROM categories");
    $existing_columns = [];
    while ($row = $columns->fetch_assoc()) {
        $existing_columns[] = $row['Field'];
    }
    
    if (!in_array('type', $existing_columns)) {
        $conn->query("ALTER TABLE categories ADD COLUMN type ENUM('income', 'expense') NOT NULL DEFAULT 'expense' AFTER category_name");
        echo "✅ Added type column to categories table<br>";
    }
    
    if (!in_array('color', $existing_columns)) {
        $after_column = in_array('type', $existing_columns) ? 'type' : 'category_name';
        $conn->query("ALTER TABLE categories ADD COLUMN color VARCHAR(7) DEFAULT '#FFD700' AFTER $after_column");
        echo "✅ Added color column to categories table<br>";
    }
    
    if (!in_array('user_id', $existing_columns)) {
        $conn->query("ALTER TABLE categories ADD COLUMN user_id INT NOT NULL DEFAULT 1 AFTER color");
        echo "✅ Added user_id column to categories table<br>";
    }
    
    if (!in_array('created_at', $existing_columns)) {
        $conn->query("ALTER TABLE categories ADD COLUMN created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP");
        echo "✅ Added created_at column to categories table<br>";
    }
    
    echo "✅ Categories table updated<br>";
}


$conn->query("CREATE TABLE IF NOT EXISTS transactions (
    transaction_id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    category_id INT NOT NULL,
    type ENUM('income', 'expense') NOT NULL,
    amount DECIMAL(10,2) NOT NULL,
    notes TEXT,
    trans_date DATE NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (category_id) REFERENCES categories(category_id) ON DELETE CASCADE
)") or die("Error creating transactions table: " . $conn->error);
echo "✅ Transactions table ready<br>";


$conn->query("CREATE TABLE IF NOT EXISTS budgets (
    budget_id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    month VARCHAR(7) NOT NULL,
    budget_limit DECIMAL(10,2) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    UNIQUE KEY unique_user_month (user_id, month)
)") or die("Error creating budgets table: " . $conn->error);
echo "✅ Budgets table ready<br>";



echo "<h3>Setting up default categories...</h3>";


$users = $conn->query("SELECT user_id FROM users");

while ($user = $users->fetch_assoc()) {
    $user_id = $user['user_id'];
    
    $existing = $conn->query("SELECT COUNT(*) as count FROM categories WHERE user_id = $user_id")->fetch_assoc()['count'];
    
    if ($existing == 0) {
        $default_expenses = [
            ['Food & Dining', '#FF6B6B'],
            ['Transportation', '#4ECDC4'],
            ['Shopping', '#45B7D1'],
            ['Entertainment', '#96CEB4'],
            ['Bills & Utilities', '#FFEAA7'],
            ['Healthcare', '#DDA0DD'],
            ['Education', '#98D8C8'],
            ['Other', '#A8A8A8']
        ];
        
        foreach ($default_expenses as [$name, $color]) {
            $stmt = $conn->prepare("INSERT INTO categories (category_name, type, color, user_id) VALUES (?, 'expense', ?, ?)");
            $stmt->bind_param("ssi", $name, $color, $user_id);
            $stmt->execute();
        }
        
        $default_incomes = [
            ['Salary', '#2ECC71'],
            ['Freelance', '#27AE60'],
            ['Investments', '#16A085'],
            ['Business', '#2980B9'],
            ['Other Income', '#3498DB']
        ];
        
        foreach ($default_incomes as [$name, $color]) {
            $stmt = $conn->prepare("INSERT INTO categories (category_name, type, color, user_id) VALUES (?, 'income', ?, ?)");
            $stmt->bind_param("ssi", $name, $color, $user_id);
            $stmt->execute();
        }
        
        echo "✅ Default categories created for user ID: $user_id<br>";
    }
}



echo "<h3>Cleaning up existing data...</h3>";


$conn->query("DELETE FROM categories WHERE user_id IS NULL OR user_id = 0");
$conn->query("DELETE FROM transactions WHERE user_id NOT IN (SELECT user_id FROM users)");
$conn->query("DELETE FROM transactions WHERE category_id NOT IN (SELECT category_id FROM categories)");

echo "✅ Data cleanup completed<br>";

echo "<h3>✅ Database setup completed successfully!</h3>";
echo "<p>You can now use your Montrack application with all features working properly.</p>";
echo "<p><a href='pages/dashboard.php'>Go to Dashboard</a></p>";
?>
