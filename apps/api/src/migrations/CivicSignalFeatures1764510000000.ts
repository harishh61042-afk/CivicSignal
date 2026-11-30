import { MigrationInterface, QueryRunner } from 'typeorm';

/** Additive fields and tables used by offline retry, communication, language and evidence review. */
export class CivicSignalFeatures1764510000000 implements MigrationInterface {
  name = 'CivicSignalFeatures1764510000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE users ADD COLUMN preferred_language varchar(2) NOT NULL DEFAULT 'en'
        CHECK (preferred_language IN ('en','te','hi'));
      ALTER TABLE complaints ADD COLUMN idempotency_key char(64);
      CREATE UNIQUE INDEX complaints_reporter_idempotency_idx
        ON complaints(reporter_id,idempotency_key) WHERE idempotency_key IS NOT NULL;
      ALTER TABLE complaint_images ADD COLUMN sha256 char(64);
      ALTER TABLE complaint_images ADD COLUMN sha256_checked_at timestamptz;
      ALTER TABLE complaint_images DROP CONSTRAINT complaint_images_media_role_check;
      ALTER TABLE complaint_images ADD CONSTRAINT complaint_images_media_role_check CHECK (media_role IN ('report','progress','before','after','message'));
      CREATE INDEX complaint_images_sha256_idx ON complaint_images(sha256) WHERE sha256 IS NOT NULL;
      ALTER TABLE resolution_evidence ADD COLUMN review_decision varchar(16)
        CHECK (review_decision IN ('accepted','rejected'));
      ALTER TABLE resolution_evidence ADD COLUMN review_note varchar(1000);

      CREATE TABLE complaint_messages (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        complaint_id uuid NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
        sender_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        body varchar(4000) NOT NULL DEFAULT '',
        created_at timestamptz NOT NULL DEFAULT now(),
        CHECK (length(body) <= 4000)
      );
      CREATE INDEX complaint_messages_thread_idx ON complaint_messages(complaint_id,created_at DESC);
      CREATE TABLE complaint_message_attachments (
        message_id uuid NOT NULL REFERENCES complaint_messages(id) ON DELETE CASCADE,
        image_id uuid NOT NULL REFERENCES complaint_images(id) ON DELETE RESTRICT,
        PRIMARY KEY (message_id,image_id),
        UNIQUE (image_id)
      );
      CREATE TABLE complaint_message_reads (
        message_id uuid NOT NULL REFERENCES complaint_messages(id) ON DELETE CASCADE,
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        read_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (message_id,user_id)
      );
      CREATE INDEX complaint_message_reads_unread_idx ON complaint_message_reads(user_id,message_id);
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE IF EXISTS complaint_message_reads,complaint_message_attachments,complaint_messages CASCADE;
      ALTER TABLE resolution_evidence DROP COLUMN IF EXISTS review_note,DROP COLUMN IF EXISTS review_decision;
      DROP INDEX IF EXISTS complaint_images_sha256_idx;
      ALTER TABLE complaint_images DROP COLUMN IF EXISTS sha256_checked_at,DROP COLUMN IF EXISTS sha256;
      ALTER TABLE complaint_images DROP CONSTRAINT IF EXISTS complaint_images_media_role_check;
      ALTER TABLE complaint_images ADD CONSTRAINT complaint_images_media_role_check CHECK (media_role IN ('report','progress','before','after'));
      DROP INDEX IF EXISTS complaints_reporter_idempotency_idx;
      ALTER TABLE complaints DROP COLUMN IF EXISTS idempotency_key;
      ALTER TABLE users DROP COLUMN IF EXISTS preferred_language;
    `);
  }
}
