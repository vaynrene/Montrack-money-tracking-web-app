<?php
include "config/db.php";

if ($conn->ping()) {
    echo "Database connected successfully!";
} else {
    echo "Database connection failed!";
}
?>