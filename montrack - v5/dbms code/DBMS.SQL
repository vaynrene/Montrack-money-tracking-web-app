CREATE DATABASE montrack;
USE montrack;

CREATE TABLE users (
    user_id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(50) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL
);

CREATE TABLE categories (
    category_id INT AUTO_INCREMENT PRIMARY KEY,
    category_name VARCHAR(50) NOT NULL
);

INSERT INTO categories (category_name)
VALUES
('Food'),
('School'),
('Transport'),
('Bills'),
('Salary'),
('Allowance'),
('Shopping'),
('Other');

CREATE TABLE transactions (
    transaction_id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    category_id INT NOT NULL,
    type VARCHAR(20) NOT NULL,
    amount DECIMAL(10,2) NOT NULL,
    notes VARCHAR(255),
    trans_date DATE NOT NULL,

    FOREIGN KEY (user_id) REFERENCES users(user_id),
    FOREIGN KEY (category_id) REFERENCES categories(category_id)
);


CREATE TABLE budgets (
    budget_id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    month VARCHAR(7) NOT NULL, -- format: YYYY-MM
    budget_limit DECIMAL(10,2) NOT NULL,
    savings_goal DECIMAL(10,2) NOT NULL,

    UNIQUE (user_id, month),
    FOREIGN KEY (user_id) REFERENCES users(user_id)
);