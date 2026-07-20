<?php
session_start();
include "../config/db.php";

error_reporting(E_ALL);
ini_set('display_errors', 1);

if (!isset($_SESSION['user_id'])) {
    header("Location: ../auth/login.php");
    exit;
}

$user_id = $_SESSION['user_id'];

if ($_SERVER["REQUEST_METHOD"] === "POST" && isset($_POST['add_category'])) {

    $name = trim($_POST['category_name']);
    $type = $_POST['category_type'];
    $color = $_POST['category_color'];

    if (!empty($name)) {

        $sql = "INSERT INTO categories (category_name, type, color, user_id)
                VALUES (?, ?, ?, ?)";

        $stmt = $conn->prepare($sql);
        $stmt->bind_param("sssi", $name, $type, $color, $user_id);
        $stmt->execute();

        header("Location: categories.php");
        exit;
    }
}

if (isset($_GET['delete'])) {

    $category_id = (int) $_GET['delete'];


    $check_sql = "SELECT COUNT(*) AS count
                  FROM transactions
                  WHERE category_id = ?";

    $stmt = $conn->prepare($check_sql);
    $stmt->bind_param("i", $category_id);
    $stmt->execute();

    $result = $stmt->get_result();
    $check = $result->fetch_assoc();


    if ($check['count'] == 0) {

        $delete_sql = "DELETE FROM categories
                       WHERE category_id = ?
                       AND user_id = ?";

        $stmt = $conn->prepare($delete_sql);
        $stmt->bind_param("ii", $category_id, $user_id);
        $stmt->execute();
    }

    header("Location: categories.php");
    exit;
}

$edit_category = null;

if (isset($_GET['edit'])) {

    $category_id = (int) $_GET['edit'];

    $sql = "SELECT *
            FROM categories
            WHERE category_id = ?
            AND user_id = ?";

    $stmt = $conn->prepare($sql);
    $stmt->bind_param("ii", $category_id, $user_id);
    $stmt->execute();

    $result = $stmt->get_result();
    $edit_category = $result->fetch_assoc();
}

if ($_SERVER["REQUEST_METHOD"] === "POST" && isset($_POST['update_category'])) {

    $category_id = (int) $_POST['category_id'];
    $name = trim($_POST['category_name']);
    $type = $_POST['category_type'];
    $color = $_POST['category_color'];

    if (!empty($name)) {

        $sql = "UPDATE categories
                SET category_name = ?, type = ?, color = ?
                WHERE category_id = ?
                AND user_id = ?";

        $stmt = $conn->prepare($sql);
        $stmt->bind_param("sssii", $name, $type, $color, $category_id, $user_id);
        $stmt->execute();

        header("Location: categories.php");
        exit;
    }
}

$sql = "SELECT *
        FROM categories
        WHERE user_id = ?
        ORDER BY type, category_name";

$stmt = $conn->prepare($sql);
$stmt->bind_param("i", $user_id);
$stmt->execute();

$categories = $stmt->get_result();
?>

<!DOCTYPE html>
<html lang="en">
<head>

    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">

    <title>Categories - Montrack</title>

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

<div class="form-container">

    <h2 style="color: gold; text-shadow: -1px -1px 0 #333, 1px -1px 0 #333, -1px  1px 0 #333, 1px  1px 0 #333;">
        <?php echo $edit_category ? 'Edit Category' : 'Add New Category'; ?>
    </h2>

    <form method="POST">

        <?php if ($edit_category): ?>

            

            <input
                type="hidden"
                name="category_id"
                value="<?php echo $edit_category['category_id']; ?>"
            >

            <label for="category_name_edit">Category Name</label>
            <input
                type="text"
                id="category_name_edit"
                name="category_name"
                placeholder="Category Name"
                value="<?php echo htmlspecialchars($edit_category['category_name']); ?>"
                required
            >

            <label for="category_type_edit">Category Type</label>
            <select id="category_type_edit" name="category_type" required>

                <option
                    value="income"
                    <?php echo $edit_category['type'] === 'income' ? 'selected' : ''; ?>
                >
                    Income
                </option>

                <option
                    value="expense"
                    <?php echo $edit_category['type'] === 'expense' ? 'selected' : ''; ?>
                >
                    Expense
                </option>

            </select>

            <label for="category_color_edit">Category Color</label>
            <input
                type="color"
                id="category_color_edit"
                name="category_color"
                value="<?php echo htmlspecialchars($edit_category['color']); ?>"
                required
            >

            <button type="submit" name="update_category">
                Update Category
            </button>

            <a
                href="categories.php"
                style="
                    display: block;
                    text-align: center;
                    margin-top: 10px;
                    color: gold;
                "
            >
                Cancel
            </a>

        <?php else: ?>

            

            <label for="category_name_add">Category Name</label>
            <input
                type="text"
                id="category_name_add"
                name="category_name"
                placeholder="Category Name"
                required
            >

            <label for="category_type_add">Category Type</label>
            <select id="category_type_add" name="category_type" required>

                <option value="">Select Type</option>

                <option value="income">
                    Income
                </option>

                <option value="expense">
                    Expense
                </option>

            </select>

            <label for="category_color_add">Category Color</label>
            <input
                type="color"
                id="category_color_add"
                name="category_color"
                value="#FFD700"
                required
            >

            <button type="submit" name="add_category">
                Add Category
            </button>

        <?php endif; ?>

    </form>

</div>


<div style="
    max-width: 800px;
    margin: 40px auto;
    padding: 0 20px;
">

    <h2 style="
        text-align: center;
        margin-bottom: 30px;
    ">
        Your Categories
    </h2>

    <?php if ($categories->num_rows > 0): ?>

        <div class="categories-grid">

            <?php while ($category = $categories->fetch_assoc()): ?>

                <div
                    class="category-card"
                    style="
                        border-left: 5px solid <?php echo htmlspecialchars($category['color']); ?>;
                    "
                >

                    <div style="
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                    ">

                        <div>

                            <h3 style="
                                color: <?php echo htmlspecialchars($category['color']); ?>;
                                margin: 0 0 5px 0;
                            ">

                                <?php echo htmlspecialchars($category['category_name']); ?>

                                <span
                                    class="category-type"
                                    style="
                                        color: #999;
                                        font-size: 14px;
                                        font-weight: normal;
                                    "
                                >
                                    <?php echo ucfirst($category['type']); ?>
                                </span>

                            </h3>

                        </div>

                        <div class="category-actions">

                            <a
                                href="categories.php?edit=<?php echo $category['category_id']; ?>"
                                class="btn-edit"
                            >
                                Edit
                            </a>

                            |

                            <a
                                href="categories.php?delete=<?php echo $category['category_id']; ?>"
                                class="btn-delete"
                                onclick="return confirm('Delete this category? This cannot be undone if there are transactions using it.')"
                            >
                                Delete
                            </a>

                        </div>

                    </div>

                </div>

            <?php endwhile; ?>

        </div>

    <?php else: ?>

        <p style="
            text-align: center;
            color: #999;
        ">
            No categories found. Add your first category above!
        </p>

    <?php endif; ?>

</div>

</body>
</html>