-- ========================================================================
-- 003 — Uploaded datasets (Task #100 / AB#100)
-- Target: MySQL 8.0+
--
-- Additive: creates the table that tracks a CSV uploaded by an AI Expert.
-- The file itself lives under backend/uploads/datasets/ (gitignored) while the
-- row keeps the metadata, the parsing results and, later, the cached inspection
-- and EDA JSON so repeated views do not re-read the file.
-- ========================================================================

USE `loan_approval_db`;

CREATE TABLE IF NOT EXISTS `datasets` (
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
