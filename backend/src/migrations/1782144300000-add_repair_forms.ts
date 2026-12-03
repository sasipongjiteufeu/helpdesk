import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Repair forms (ใบแจ้งซ่อม) with e-signature:
 * - `user_signatures`: one saved signature per agent (file kept in uploads/signatures).
 * - `RepairFormAgent`: Section 3 (repair result + signature currently applied).
 * - `RepairForm`: Sections 1-2 (requester part), one per ticket via `Ticket.RepairForm_ID`.
 * - `repair_form_versions`: append-only frozen versions with chained SHA-256 fingerprints.
 * - `repair_form_edit_requests`: requester change requests approved/rejected by the agent.
 * `down` drops everything in reverse order.
 */
export class AddRepairForms1782144300000 implements MigrationInterface {
  // Migration name recorded by TypeORM.
  name = 'AddRepairForms1782144300000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`user_signatures\` (
        \`id\` varchar(36) NOT NULL,
        \`User_ID\` varchar(36) NOT NULL,
        \`File_Name\` varchar(255) NOT NULL,
        \`Mime_Type\` varchar(50) NOT NULL,
        \`Sha256\` char(64) NOT NULL,
        \`Updated_at\` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`UQ_user_signatures_user\` (\`User_ID\`),
        CONSTRAINT \`FK_user_signatures_user\`
          FOREIGN KEY (\`User_ID\`) REFERENCES \`users\`(\`id\`)
          ON DELETE CASCADE ON UPDATE NO ACTION
      ) ENGINE=InnoDB
    `);

    await queryRunner.query(`
      CREATE TABLE \`RepairFormAgent\` (
        \`id\` varchar(36) NOT NULL,
        \`Operator_Name\` varchar(120) NOT NULL,
        \`Maintenance_Date\` date NOT NULL,
        \`Is_Completed\` tinyint NOT NULL,
        \`Result_Detail\` text NOT NULL,
        \`Signed_By\` varchar(36) NULL,
        \`Signed_At\` timestamp(3) NULL,
        \`Signature_File\` varchar(255) NULL,
        \`Signature_Mime\` varchar(50) NULL,
        \`Signature_Sha256\` char(64) NULL,
        \`Created_at\` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`Updated_at\` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`FK_RepairFormAgent_signed_by\`
          FOREIGN KEY (\`Signed_By\`) REFERENCES \`users\`(\`id\`)
          ON DELETE SET NULL ON UPDATE NO ACTION
      ) ENGINE=InnoDB
    `);

    await queryRunner.query(`
      CREATE TABLE \`RepairForm\` (
        \`report_id\` varchar(36) NOT NULL,
        \`position\` varchar(120) NULL,
        \`department\` varchar(160) NULL,
        \`Phone_tel\` varchar(11) NULL,
        \`teble_tel\` varchar(11) NULL,
        \`asset_code\` varchar(30) NULL,
        \`Problem_Types\` text NULL,
        \`Software_Detail\` varchar(200) NULL,
        \`Other_Detail\` varchar(200) NULL,
        \`Submitted_At\` timestamp(3) NULL,
        \`Current_Version\` int unsigned NOT NULL DEFAULT 0,
        \`RepairFormAgent_ID\` varchar(36) NULL,
        \`Created_at\` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`Updated_at\` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`report_id\`),
        UNIQUE INDEX \`UQ_RepairForm_agent\` (\`RepairFormAgent_ID\`),
        CONSTRAINT \`FK_RepairForm_agent\`
          FOREIGN KEY (\`RepairFormAgent_ID\`) REFERENCES \`RepairFormAgent\`(\`id\`)
          ON DELETE NO ACTION ON UPDATE NO ACTION
      ) ENGINE=InnoDB
    `);

    await queryRunner.query(`
      CREATE TABLE \`repair_form_versions\` (
        \`id\` varchar(36) NOT NULL,
        \`RepairForm_ID\` varchar(36) NOT NULL,
        \`Version_No\` int unsigned NOT NULL,
        \`Event\` enum('AGENT_SIGNED','USER_SUBMITTED','EDIT_APPROVED') NOT NULL,
        \`Actor_ID\` varchar(36) NULL,
        \`Actor_Ref\` varchar(36) NULL,
        \`Approved_Request_ID\` varchar(36) NULL,
        \`Snapshot\` longtext NOT NULL,
        \`Prev_Hash\` char(64) NULL,
        \`Content_Hash\` char(64) NOT NULL,
        \`Created_at\` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`UQ_repair_form_versions_form_no\` (\`RepairForm_ID\`, \`Version_No\`),
        CONSTRAINT \`FK_repair_form_versions_form\`
          FOREIGN KEY (\`RepairForm_ID\`) REFERENCES \`RepairForm\`(\`report_id\`)
          ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT \`FK_repair_form_versions_actor\`
          FOREIGN KEY (\`Actor_ID\`) REFERENCES \`users\`(\`id\`)
          ON DELETE SET NULL ON UPDATE NO ACTION
      ) ENGINE=InnoDB
    `);

    await queryRunner.query(`
      CREATE TABLE \`repair_form_edit_requests\` (
        \`id\` varchar(36) NOT NULL,
        \`RepairForm_ID\` varchar(36) NOT NULL,
        \`Requested_By\` varchar(36) NULL,
        \`Reason\` text NOT NULL,
        \`Proposed\` longtext NOT NULL,
        \`Status\` enum('PENDING','APPROVED','REJECTED','CANCELLED') NOT NULL DEFAULT 'PENDING',
        \`Decided_By\` varchar(36) NULL,
        \`Decision_Note\` text NULL,
        \`Decided_At\` timestamp(3) NULL,
        \`Result_Version_No\` int unsigned NULL,
        \`Created_at\` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        INDEX \`IDX_repair_form_edit_requests_form_status\` (\`RepairForm_ID\`, \`Status\`),
        CONSTRAINT \`FK_repair_form_edit_requests_form\`
          FOREIGN KEY (\`RepairForm_ID\`) REFERENCES \`RepairForm\`(\`report_id\`)
          ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT \`FK_repair_form_edit_requests_requested_by\`
          FOREIGN KEY (\`Requested_By\`) REFERENCES \`users\`(\`id\`)
          ON DELETE SET NULL ON UPDATE NO ACTION,
        CONSTRAINT \`FK_repair_form_edit_requests_decided_by\`
          FOREIGN KEY (\`Decided_By\`) REFERENCES \`users\`(\`id\`)
          ON DELETE SET NULL ON UPDATE NO ACTION
      ) ENGINE=InnoDB
    `);

    await queryRunner.query(`
      ALTER TABLE \`Ticket\`
        ADD \`RepairForm_ID\` varchar(36) NULL,
        ADD UNIQUE INDEX \`UQ_Ticket_repair_form\` (\`RepairForm_ID\`),
        ADD CONSTRAINT \`FK_Ticket_repair_form\`
          FOREIGN KEY (\`RepairForm_ID\`) REFERENCES \`RepairForm\`(\`report_id\`)
          ON DELETE SET NULL ON UPDATE NO ACTION
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE `Ticket` DROP FOREIGN KEY `FK_Ticket_repair_form`');
    await queryRunner.query('ALTER TABLE `Ticket` DROP INDEX `UQ_Ticket_repair_form`');
    await queryRunner.query('ALTER TABLE `Ticket` DROP COLUMN `RepairForm_ID`');
    await queryRunner.query('DROP TABLE `repair_form_edit_requests`');
    await queryRunner.query('DROP TABLE `repair_form_versions`');
    await queryRunner.query('DROP TABLE `RepairForm`');
    await queryRunner.query('DROP TABLE `RepairFormAgent`');
    await queryRunner.query('DROP TABLE `user_signatures`');
  }
}
