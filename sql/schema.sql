-- ========================================================================
-- Database Schema for Loan Approval Web App
-- Generated from UML Class Diagram (UML_Model_Loan_Approval.drawio)
-- Target Database: MySQL 8.0+
-- ========================================================================

CREATE DATABASE IF NOT EXISTS `loan_approval_db`
CHARACTER SET utf8mb4
COLLATE utf8mb4_unicode_ci;

USE `loan_approval_db`;

-- Temporarily disable foreign key checks during schema creation/refresh
SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS `models`;
DROP TABLE IF EXISTS `datasets`;
DROP TABLE IF EXISTS `rule_audit`;
DROP TABLE IF EXISTS `eligibility_rules`;
DROP TABLE IF EXISTS `loan_decisions`;
DROP TABLE IF EXISTS `loan_applications`;
DROP TABLE IF EXISTS `applicants`;
DROP TABLE IF EXISTS `bank_managers`;

SET FOREIGN_KEY_CHECKS = 1;

-- ------------------------------------------------------------------------
-- Table: bank_managers
-- Represents: BankManager UML entity
-- Attributes: managerId (int), name (string)
-- ------------------------------------------------------------------------
CREATE TABLE `bank_managers` (
    `manager_id` INT AUTO_INCREMENT PRIMARY KEY,
    `name` VARCHAR(150) NOT NULL,
    `email` VARCHAR(254) NULL UNIQUE,
    `password_hash` VARCHAR(255) NULL,
    `role` ENUM('ADMIN', 'DOMAIN_EXPERT', 'AI_EXPERT', 'DOMAIN_AI_EXPERT')
        NOT NULL DEFAULT 'ADMIN' COMMENT 'Workspace the account can enter',
    `is_active` BOOLEAN NOT NULL DEFAULT TRUE
        COMMENT 'FALSE disables the login without deleting the audit trail',
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------------------
-- Table: applicants
-- Represents: Applicant UML entity
-- Attributes:
--   applicantId (int), fullName (string), idCardNumber (string),
--   dateOfBirth (date), job (string), hasCDI (bool), isMarried (bool),
--   numberOfChildren (int)
-- ------------------------------------------------------------------------
CREATE TABLE `applicants` (
    `applicant_id` INT AUTO_INCREMENT PRIMARY KEY,
    `full_name` VARCHAR(150) NOT NULL,
    `id_card_number` VARCHAR(50) NOT NULL UNIQUE,
    `date_of_birth` DATE NOT NULL COMMENT 'Stored instead of an age so it never drifts',
    `job` VARCHAR(100) NULL,
    `has_cdi` BOOLEAN NOT NULL DEFAULT FALSE,
    `is_married` BOOLEAN NOT NULL DEFAULT FALSE,
    `number_of_children` INT NOT NULL DEFAULT 0,
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    
    CONSTRAINT `chk_applicant_dob` CHECK (`date_of_birth` >= '1900-01-01'),
    CONSTRAINT `chk_applicant_children` CHECK (`number_of_children` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------------------
-- Table: loan_applications
-- Represents: LoanApplication UML entity
-- Attributes:
--   applicationId (int), monthlyIncome (float), totalDebt (float),
--   savings (float), incomeVerified (bool), loanAmount (float),
--   loanDuration (int), loanPurpose (string), missedPayments (int),
--   createdAt (datetime)
-- Relationships:
--   - Applicant "1" --> "0..*" LoanApplication : submits (Foreign Key: applicant_id)
--   - BankManager ..> LoanApplication : reviews (Foreign Key: reviewed_by_manager_id)
-- ------------------------------------------------------------------------
CREATE TABLE `loan_applications` (
    `application_id` INT AUTO_INCREMENT PRIMARY KEY,
    `applicant_id` INT NOT NULL,
    `monthly_income` DECIMAL(12, 2) NOT NULL,
    `total_debt` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    `savings` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    `income_verified` BOOLEAN NOT NULL DEFAULT FALSE,
    `income_document_name` VARCHAR(255) NULL,
    `income_document_type` VARCHAR(100) NULL,
    `income_document_size` INT NULL,
    `income_document_uploaded_at` DATETIME NULL,
    `income_document_data_url` LONGTEXT NULL,
    `loan_amount` DECIMAL(12, 2) NOT NULL,
    `loan_duration` INT NOT NULL COMMENT 'Duration in months',
    `loan_purpose` VARCHAR(255) NULL,
    `missed_payments` INT NOT NULL DEFAULT 0,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `reviewed_by_manager_id` INT NULL COMMENT 'BankManager who reviews the application',

    CONSTRAINT `fk_loan_app_applicant`
        FOREIGN KEY (`applicant_id`)
        REFERENCES `applicants` (`applicant_id`)
        ON DELETE CASCADE
        ON UPDATE CASCADE,

    CONSTRAINT `fk_loan_app_manager`
        FOREIGN KEY (`reviewed_by_manager_id`)
        REFERENCES `bank_managers` (`manager_id`)
        ON DELETE SET NULL
        ON UPDATE CASCADE,

    CONSTRAINT `chk_monthly_income` CHECK (`monthly_income` >= 0),
    CONSTRAINT `chk_total_debt` CHECK (`total_debt` >= 0),
    CONSTRAINT `chk_savings` CHECK (`savings` >= 0),
    CONSTRAINT `chk_loan_amount` CHECK (`loan_amount` > 0),
    CONSTRAINT `chk_loan_duration` CHECK (`loan_duration` > 0),
    CONSTRAINT `chk_missed_payments` CHECK (`missed_payments` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------------------
-- Table: loan_decisions
-- Represents: LoanDecision UML entity
-- Attributes:
--   decisionId (int), status (string), reason (string), decisionDate (datetime)
-- Relationships:
--   - LoanApplication "1" --> "0..1" LoanDecision : receives (Foreign Key: application_id, UNIQUE)
--   - BankManager ..> LoanDecision : views / generates (Foreign Key: decided_by_manager_id)
-- ------------------------------------------------------------------------
CREATE TABLE `loan_decisions` (
    `decision_id` INT AUTO_INCREMENT PRIMARY KEY,
    `application_id` INT NOT NULL UNIQUE COMMENT '1:0..1 relationship with LoanApplication',
    `status` ENUM('PENDING', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'PENDING',
    `reason` TEXT NULL,
    `decision_date` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `decided_by_manager_id` INT NULL COMMENT 'BankManager who reviewed/approved the decision',

    CONSTRAINT `fk_loan_decision_app`
        FOREIGN KEY (`application_id`)
        REFERENCES `loan_applications` (`application_id`)
        ON DELETE CASCADE
        ON UPDATE CASCADE,

    CONSTRAINT `fk_loan_decision_manager`
        FOREIGN KEY (`decided_by_manager_id`)
        REFERENCES `bank_managers` (`manager_id`)
        ON DELETE SET NULL
        ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------------------
-- Table: eligibility_rules
-- Represents: the ECA policy owned by the Domain Expert (Task 95+)
-- ------------------------------------------------------------------------
CREATE TABLE `eligibility_rules` (
    `rule_id` INT AUTO_INCREMENT PRIMARY KEY,
    `code` VARCHAR(64) NOT NULL UNIQUE COMMENT 'Stable identifier used by the engine and the UI',
    `name` VARCHAR(150) NOT NULL,
    `description` TEXT NULL,
    `field` VARCHAR(64) NOT NULL COMMENT 'Metric the rule is evaluated against',
    `operator` ENUM('<=', '>=', '<', '>', '=', '!=') NOT NULL,
    `value` DECIMAL(14, 4) NOT NULL COMMENT 'Threshold, in the unit of the field',
    `unit` VARCHAR(32) NULL,
    `severity` ENUM('REQUIRED', 'ADVISORY') NOT NULL DEFAULT 'REQUIRED',
    `is_active` BOOLEAN NOT NULL DEFAULT TRUE,
    `is_system` BOOLEAN NOT NULL DEFAULT FALSE COMMENT 'Seeded rule: value editable, rule protected',
    `created_by` INT NULL,
    `updated_by` INT NULL,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    KEY `idx_rules_active` (`is_active`),
    CONSTRAINT `fk_rules_created_by`
        FOREIGN KEY (`created_by`) REFERENCES `bank_managers` (`manager_id`)
        ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT `fk_rules_updated_by`
        FOREIGN KEY (`updated_by`) REFERENCES `bank_managers` (`manager_id`)
        ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------------------
-- Table: rule_audit
-- Represents: every change made to a rule, with the previous value
-- ------------------------------------------------------------------------
CREATE TABLE `rule_audit` (
    `audit_id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `rule_id` INT NOT NULL,
    `action` ENUM('CREATE', 'UPDATE', 'STATUS') NOT NULL,
    `field_changed` VARCHAR(64) NULL,
    `old_value` VARCHAR(255) NULL,
    `new_value` VARCHAR(255) NULL,
    `actor_id` INT NULL,
    `actor_name` VARCHAR(150) NULL COMMENT 'Snapshot so the trail survives account deletion',
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    KEY `idx_rule_audit_rule` (`rule_id`, `created_at`),
    CONSTRAINT `fk_rule_audit_rule`
        FOREIGN KEY (`rule_id`) REFERENCES `eligibility_rules` (`rule_id`)
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT `fk_rule_audit_actor`
        FOREIGN KEY (`actor_id`) REFERENCES `bank_managers` (`manager_id`)
        ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------------------
-- Table: datasets
-- Represents: a CSV uploaded by an AI Expert for training or inspection.
-- The file itself lives under backend/uploads/datasets/ (gitignored) while this
-- row keeps the metadata and the cached inspection/EDA JSON.
-- ------------------------------------------------------------------------
CREATE TABLE `datasets` (
    `dataset_id` INT AUTO_INCREMENT PRIMARY KEY,
    `name` VARCHAR(150) NOT NULL,
    `original_filename` VARCHAR(255) NOT NULL,
    `stored_filename` VARCHAR(80) NOT NULL COMMENT 'UUID name on disk, never the original',
    `size_bytes` BIGINT NOT NULL,
    `row_count` INT NULL,
    `column_count` INT NULL,
    `delimiter` VARCHAR(4) NOT NULL DEFAULT ',',
    `encoding` VARCHAR(32) NOT NULL DEFAULT 'utf-8',
    `target_column` VARCHAR(64) NOT NULL,
    `status` ENUM('UPLOADED', 'INSPECTED', 'FAILED') NOT NULL DEFAULT 'UPLOADED',
    `error_message` VARCHAR(500) NULL,
    `inspection` JSON NULL COMMENT 'Cached result of the inspection endpoint (Task 101)',
    `eda` JSON NULL COMMENT 'Cached result of the EDA endpoint (Task 102)',
    `uploaded_by` INT NULL,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    KEY `idx_datasets_created` (`created_at`),
    CONSTRAINT `fk_datasets_uploader`
        FOREIGN KEY (`uploaded_by`) REFERENCES `bank_managers` (`manager_id`)
        ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------------------
-- Table: models
-- Represents: one trained model (supervised baseline or 1D-CNN).
-- The serialized artifact lives under backend/models_store/ (gitignored); this
-- row keeps the metrics, configuration and explainability factors.
-- ------------------------------------------------------------------------
CREATE TABLE `models` (
    `model_id` INT AUTO_INCREMENT PRIMARY KEY,
    `name` VARCHAR(150) NOT NULL,
    `algorithm` ENUM('LOGISTIC_REGRESSION', 'RANDOM_FOREST', 'CNN_1D') NOT NULL,
    `dataset_id` INT NULL,
    `dataset_name` VARCHAR(150) NULL COMMENT 'Snapshot so the label survives a dataset deletion',
    `target_column` VARCHAR(64) NOT NULL,
    `status` ENUM('TRAINING', 'TRAINED', 'APPROVED', 'FAILED') NOT NULL DEFAULT 'TRAINING',
    `metrics` JSON NULL,
    `config` JSON NULL,
    `explainability` JSON NULL,
    `epoch_history` JSON NULL,
    `artifact_path` VARCHAR(255) NULL COMMENT 'File name inside MODEL_STORE_DIR',
    `error_message` VARCHAR(500) NULL,
    `trained_at` TIMESTAMP NULL,
    `created_by` INT NULL,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    KEY `idx_models_algorithm` (`algorithm`),
    KEY `idx_models_status` (`status`),
    CONSTRAINT `fk_models_dataset`
        FOREIGN KEY (`dataset_id`) REFERENCES `datasets` (`dataset_id`)
        ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT `fk_models_creator`
        FOREIGN KEY (`created_by`) REFERENCES `bank_managers` (`manager_id`)
        ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------------------
-- Indexes for Query Performance & Foreign Key Lookups
-- ------------------------------------------------------------------------
CREATE INDEX `idx_loan_apps_applicant` ON `loan_applications` (`applicant_id`);
CREATE INDEX `idx_loan_apps_created_at` ON `loan_applications` (`created_at`);
CREATE INDEX `idx_loan_decisions_status` ON `loan_decisions` (`status`);
CREATE INDEX `idx_bank_managers_role` ON `bank_managers` (`role`);
