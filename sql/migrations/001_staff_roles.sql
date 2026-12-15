-- ========================================================================
-- 001 — Staff roles for the expert workspaces (Task #94 / AB#94)
-- Target: MySQL 8.0+
--
-- Run this ONCE against an existing database before deploying the backend
-- that reads these columns. It is additive: no table or row is dropped.
-- Existing manager rows keep working and become ADMIN.
--
--   mysql -h <host> -u <user> -p <database> < sql/migrations/001_staff_roles.sql
-- ========================================================================

USE `loan_approval_db`;

ALTER TABLE `bank_managers`
    ADD COLUMN `role` ENUM('ADMIN', 'DOMAIN_EXPERT', 'AI_EXPERT', 'DOMAIN_AI_EXPERT')
        NOT NULL DEFAULT 'ADMIN' COMMENT 'Workspace the account can enter'
        AFTER `password_hash`,
    ADD COLUMN `is_active` BOOLEAN NOT NULL DEFAULT TRUE
        COMMENT 'FALSE disables the login without deleting the audit trail'
        AFTER `role`;

CREATE INDEX `idx_bank_managers_role` ON `bank_managers` (`role`);

-- Existing managers keep full access to the review console.
UPDATE `bank_managers`
SET `role` = 'ADMIN', `is_active` = TRUE
WHERE `role` IS NULL;
