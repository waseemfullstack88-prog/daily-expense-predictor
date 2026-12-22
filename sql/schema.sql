-- Daily Expense Predictor - Database Schema
-- Run: mysql -u root -p < schema.sql

CREATE DATABASE IF NOT EXISTS expense_predictor
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

USE expense_predictor;

-- ------------------------------------------------------
-- Users
-- ------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    name          VARCHAR(100)  NOT NULL,
    email         VARCHAR(150)  NOT NULL UNIQUE,
    password_hash VARCHAR(255)  NOT NULL,
    monthly_budget DECIMAL(12,2) DEFAULT 0.00,
    created_at    TIMESTAMP     DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- ------------------------------------------------------
-- Expense categories (seed data, user can still type free text)
-- ------------------------------------------------------
CREATE TABLE IF NOT EXISTS categories (
    id    INT AUTO_INCREMENT PRIMARY KEY,
    name  VARCHAR(60) NOT NULL UNIQUE
) ENGINE=InnoDB;

INSERT IGNORE INTO categories (name) VALUES
  ('Food'), ('Transport'), ('Shopping'), ('Bills'),
  ('Entertainment'), ('Health'), ('Groceries'), ('Other');

-- ------------------------------------------------------
-- Expenses
-- ------------------------------------------------------
CREATE TABLE IF NOT EXISTS expenses (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    user_id     INT NOT NULL,
    category    VARCHAR(60) NOT NULL,
    amount      DECIMAL(12,2) NOT NULL,
    expense_date DATE NOT NULL,
    note        VARCHAR(255),
    created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_user_date (user_id, expense_date)
) ENGINE=InnoDB;

-- ------------------------------------------------------
-- Cached predictions (optional history of model runs)
-- ------------------------------------------------------
CREATE TABLE IF NOT EXISTS predictions (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    user_id         INT NOT NULL,
    predicted_for   DATE NOT NULL,
    predicted_amount DECIMAL(12,2) NOT NULL,
    method          VARCHAR(30) NOT NULL,
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
