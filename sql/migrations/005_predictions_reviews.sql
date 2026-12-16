-- ========================================================================
-- 005 — Predictions, expert reviews and rule audit notes
-- Target: MySQL 8.0+
--
-- Additive: model predictions become stored evidence (never a mutation of
-- loan_decisions); expert validation reviews are recorded on the prediction
-- row; eligibility rules gain an editable policy audit note.
--
-- Apply once to an existing database that already ran migrations 001–004.
-- ========================================================================

USE `loan_approval_db`;

CREATE TABLE IF NOT EXISTS `predictions` (
    `prediction_id` INT AUTO_INCREMENT PRIMARY KEY,
    `model_id` INT NOT NULL,
    `application_id` INT NOT NULL,
    `predicted_label` TINYINT NOT NULL COMMENT '1 = approved, 0 = denied',
    `probability` DECIMAL(7, 4) NULL COMMENT 'Model probability of approval',
    `decision` ENUM('APPROVED', 'REJECTED') NOT NULL,
    `reason` VARCHAR(500) NULL,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `created_by` INT NULL,
    `review_decision` ENUM('agree', 'disagree') NULL,
    `domain_meaningfulness` ENUM('meaningful', 'needs-context', 'not-meaningful') NULL,
    `review_note` TEXT NULL,
    `review_status` ENUM('pending', 'validated', 'flagged') NULL,
    `previous_review_status` ENUM('pending', 'validated', 'flagged') NULL,
    `reviewed_by` INT NULL,
    `reviewed_at` TIMESTAMP NULL,

    KEY `idx_predictions_model` (`model_id`),
    KEY `idx_predictions_application` (`application_id`),
    KEY `idx_predictions_created_at` (`created_at`),
    CONSTRAINT `fk_predictions_model`
        FOREIGN KEY (`model_id`) REFERENCES `models` (`model_id`)
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT `fk_predictions_application`
        FOREIGN KEY (`application_id`) REFERENCES `loan_applications` (`application_id`)
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT `fk_predictions_creator`
        FOREIGN KEY (`created_by`) REFERENCES `bank_managers` (`manager_id`)
        ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT `fk_predictions_reviewer`
        FOREIGN KEY (`reviewed_by`) REFERENCES `bank_managers` (`manager_id`)
        ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Editable audit note shown on each rule card and saved with rule changes.
ALTER TABLE `eligibility_rules`
    ADD COLUMN `audit_note` VARCHAR(255) NULL
    COMMENT 'Human-readable justification displayed with the rule';

-- Baseline notes for the eight seeded policy rules (migration 002).
UPDATE `eligibility_rules`
SET `audit_note` = CASE `code`
    WHEN 'MIN_AGE' THEN 'Statutory minimum age requirement.'
    WHEN 'MAX_AGE' THEN 'Applications above this age route to specialist term review.'
    WHEN 'INCOME_VERIFIED' THEN 'Proof of income document required for approval.'
    WHEN 'DTI_MAX' THEN 'Aligned with prudential affordability ceiling.'
    WHEN 'MISSED_PAYMENTS_MAX' THEN 'More than 2 missed payments requires manual underwriting denial.'
    WHEN 'CDI_REQUIRED' THEN 'Permanent contract is recommended for approval.'
    WHEN 'SAVINGS_BUFFER' THEN 'Savings should cover at least one monthly instalment.'
    WHEN 'LTI_MAX' THEN 'Advisory flag when requested principal exceeds 3 years of gross income.'
    ELSE `audit_note`
END
WHERE `is_system` = TRUE AND (`audit_note` IS NULL OR `audit_note` = '');
