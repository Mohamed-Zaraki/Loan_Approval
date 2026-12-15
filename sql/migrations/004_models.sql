-- ========================================================================
-- 004 — Model registry (Task #103 / AB#103)
-- Target: MySQL 8.0+
--
-- Additive: every trained model is one row. The serialized artifact lives
-- under backend/models_store/ (gitignored); the row keeps the metrics, the
-- configuration and the explainability factors used by later tasks.
-- ========================================================================

USE `loan_approval_db`;

CREATE TABLE IF NOT EXISTS `models` (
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
