-- ========================================================================
-- 002 — Eligible rules stored in MySQL (Task #95 / AB#95)
-- Target: MySQL 8.0+
--
-- Additive: creates two tables and seeds the eight rules that reproduce the
-- policy previously hardcoded in src/config.ts and src/utils/loan.ts.
-- Re-running the seed is safe (INSERT IGNORE on the unique rule code).
-- ========================================================================

USE `loan_approval_db`;

CREATE TABLE IF NOT EXISTS `eligibility_rules` (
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

CREATE TABLE IF NOT EXISTS `rule_audit` (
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
-- Seed: the ECA policy that was hardcoded in the frontend before Task 95.
-- ------------------------------------------------------------------------
INSERT IGNORE INTO `eligibility_rules`
    (`code`, `name`, `description`, `field`, `operator`, `value`, `unit`, `severity`, `is_active`, `is_system`)
VALUES
    ('MIN_AGE', 'Minimum applicant age',
     'Applicants younger than 18 are not eligible.',
     'age', '>=', 18, 'years', 'REQUIRED', TRUE, TRUE),
    ('MAX_AGE', 'Maximum applicant age',
     'Applicants older than 70 are outside the lending policy.',
     'age', '<=', 70, 'years', 'REQUIRED', TRUE, TRUE),
    ('INCOME_VERIFIED', 'Income verification',
     'A proof-of-income document must be attached to the application.',
     'income_verified', '=', 1, NULL, 'REQUIRED', TRUE, TRUE),
    ('DTI_MAX', 'Maximum debt-to-income ratio',
     'Monthly debt plus the new instalment must stay within 40% of income.',
     'debt_ratio', '<=', 0.40, 'ratio', 'REQUIRED', TRUE, TRUE),
    ('MISSED_PAYMENTS_MAX', 'Repayment history',
     'No more than two missed payments in the last 24 months.',
     'missed_payments', '<=', 2, 'count', 'REQUIRED', TRUE, TRUE),
    ('CDI_REQUIRED', 'Stable employment',
     'A permanent contract (CDI) is recommended for approval.',
     'has_cdi', '=', 1, NULL, 'ADVISORY', TRUE, TRUE),
    ('SAVINGS_BUFFER', 'Savings buffer',
     'Savings should cover at least one monthly instalment.',
     'savings_ratio', '>=', 1, 'x', 'ADVISORY', TRUE, TRUE),
    ('LTI_MAX', 'Loan-to-income ratio',
     'The loan should stay below 36 monthly incomes.',
     'loan_to_income', '<=', 36, 'x', 'ADVISORY', TRUE, TRUE);
