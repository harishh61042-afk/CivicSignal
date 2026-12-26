import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1764400000000 implements MigrationInterface {
  name = 'InitialSchema1764400000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS postgis`);
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS pgcrypto`);
    await queryRunner.query(`
      CREATE TABLE departments (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name varchar(120) NOT NULL UNIQUE,
        description text NOT NULL DEFAULT '',
        active boolean NOT NULL DEFAULT true,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE users (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        email varchar(320) NOT NULL UNIQUE,
        password_hash text NOT NULL,
        full_name varchar(160) NOT NULL,
        role varchar(20) NOT NULL CHECK (role IN ('citizen','administrator','field_worker')),
        status varchar(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','pending_deletion')),
        phone varchar(32),
        department_id uuid REFERENCES departments(id) ON DELETE SET NULL,
        email_notifications boolean NOT NULL DEFAULT true,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX users_role_active_idx ON users(role, status);
      CREATE TABLE worker_profiles (
        user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        specializations text[] NOT NULL DEFAULT '{}',
        service_area text,
        availability varchar(20) NOT NULL DEFAULT 'available' CHECK (availability IN ('available','busy','unavailable')),
        max_active_tasks integer NOT NULL DEFAULT 8 CHECK (max_active_tasks BETWEEN 1 AND 50)
      );
      CREATE TABLE issue_categories (
        key varchar(60) PRIMARY KEY,
        label varchar(100) NOT NULL UNIQUE,
        department_id uuid REFERENCES departments(id) ON DELETE SET NULL,
        active boolean NOT NULL DEFAULT true
      );
      CREATE TABLE complaints (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        reference varchar(24) NOT NULL UNIQUE,
        reporter_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        title varchar(180) NOT NULL,
        description text NOT NULL,
        additional_details text,
        landmark varchar(240),
        category varchar(60) NOT NULL REFERENCES issue_categories(key),
        suggested_category varchar(60) REFERENCES issue_categories(key),
        category_confirmed boolean NOT NULL DEFAULT false,
        status varchar(32) NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','under_review','verified','assigned','in_progress','pending_verification','resolved','duplicate_linked','rejected','blocked','reopened')),
        location geography(Point, 4326) NOT NULL,
        priority_score smallint NOT NULL DEFAULT 0 CHECK (priority_score BETWEEN 0 AND 100),
        priority_level varchar(12) NOT NULL DEFAULT 'low' CHECK (priority_level IN ('low','medium','high','critical')),
        priority_breakdown jsonb NOT NULL DEFAULT '{}'::jsonb,
        priority_override_reason text,
        severity smallint NOT NULL DEFAULT 2 CHECK (severity BETWEEN 0 AND 5),
        safety_impact smallint NOT NULL DEFAULT 2 CHECK (safety_impact BETWEEN 0 AND 5),
        infrastructure_impact smallint NOT NULL DEFAULT 2 CHECK (infrastructure_impact BETWEEN 0 AND 5),
        ai_status varchar(20) NOT NULL DEFAULT 'queued' CHECK (ai_status IN ('queued','processing','completed','manual_review','failed')),
        ai_attempts smallint NOT NULL DEFAULT 0 CHECK (ai_attempts BETWEEN 0 AND 5),
        ai_model varchar(160),
        ai_similarity numeric(6,4),
        ai_explanation text,
        ai_alternatives jsonb NOT NULL DEFAULT '[]'::jsonb,
        vision_analysis jsonb NOT NULL DEFAULT '{}'::jsonb,
        merged_into_id uuid REFERENCES complaints(id) ON DELETE SET NULL,
        reviewed_by uuid REFERENCES users(id) ON DELETE SET NULL,
        reviewed_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        resolved_at timestamptz
      );
      CREATE INDEX complaints_location_gix ON complaints USING GIST(location);
      CREATE INDEX complaints_status_priority_idx ON complaints(status, priority_score DESC, created_at ASC);
      CREATE INDEX complaints_reporter_created_idx ON complaints(reporter_id, created_at DESC);
      CREATE INDEX complaints_category_created_idx ON complaints(category, created_at DESC);
      CREATE TABLE complaint_images (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        complaint_id uuid NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
        uploader_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        storage_key varchar(80) NOT NULL UNIQUE,
        media_role varchar(16) NOT NULL DEFAULT 'report' CHECK (media_role IN ('report','progress','before','after')),
        content_type varchar(64) NOT NULL CHECK (content_type IN ('image/jpeg','image/png','image/webp')),
        byte_size integer NOT NULL CHECK (byte_size BETWEEN 1 AND 10485760),
        perceptual_hash varchar(16),
        image_analysis jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX complaint_images_complaint_idx ON complaint_images(complaint_id, created_at);
      CREATE TABLE complaint_embeddings (
        complaint_id uuid PRIMARY KEY REFERENCES complaints(id) ON DELETE CASCADE,
        model_name varchar(160) NOT NULL,
        vector jsonb NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE ai_analysis_results (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        complaint_id uuid NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
        analysis_type varchar(24) NOT NULL CHECK (analysis_type IN ('classification','vision','duplicate')),
        model_name varchar(160) NOT NULL,
        result jsonb NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE duplicate_candidates (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        complaint_id uuid NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
        candidate_id uuid NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
        score smallint NOT NULL CHECK (score BETWEEN 0 AND 100),
        factors jsonb NOT NULL,
        decision varchar(16) NOT NULL DEFAULT 'pending' CHECK (decision IN ('pending','linked','rejected','reopened')),
        reviewed_by uuid REFERENCES users(id) ON DELETE SET NULL,
        reviewed_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        CHECK (complaint_id <> candidate_id),
        UNIQUE (complaint_id, candidate_id)
      );
      CREATE TABLE complaint_relationships (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        source_id uuid NOT NULL REFERENCES complaints(id) ON DELETE RESTRICT,
        canonical_id uuid NOT NULL REFERENCES complaints(id) ON DELETE RESTRICT,
        relationship varchar(20) NOT NULL CHECK (relationship IN ('duplicate_of','related_to')),
        created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        reason text NOT NULL,
        active boolean NOT NULL DEFAULT true,
        created_at timestamptz NOT NULL DEFAULT now(),
        CHECK (source_id <> canonical_id)
      );
      CREATE TABLE complaint_followers (
        complaint_id uuid NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (complaint_id, user_id)
      );
      CREATE TABLE priority_history (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        complaint_id uuid NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
        old_score smallint NOT NULL,
        new_score smallint NOT NULL,
        breakdown jsonb NOT NULL,
        changed_by uuid REFERENCES users(id) ON DELETE SET NULL,
        reason text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE assignments (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        complaint_id uuid NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
        worker_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        assigned_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        status varchar(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','cancelled')),
        recommendation jsonb NOT NULL DEFAULT '{}'::jsonb,
        assigned_at timestamptz NOT NULL DEFAULT now(),
        accepted_at timestamptz,
        completed_at timestamptz
      );
      CREATE INDEX assignments_worker_active_idx ON assignments(worker_id, status);
      CREATE INDEX assignments_complaint_idx ON assignments(complaint_id, assigned_at DESC);
      CREATE TABLE complaint_status_history (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        complaint_id uuid NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
        previous_status varchar(32),
        new_status varchar(32) NOT NULL,
        actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
        note text,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX status_history_complaint_idx ON complaint_status_history(complaint_id, created_at);
      CREATE TABLE progress_updates (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        complaint_id uuid NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
        worker_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        status varchar(16) NOT NULL CHECK (status IN ('in_progress','blocked','pending_verification')),
        note text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE resolution_evidence (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        complaint_id uuid NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
        image_id uuid NOT NULL REFERENCES complaint_images(id) ON DELETE CASCADE,
        submitted_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        verified_by uuid REFERENCES users(id) ON DELETE SET NULL,
        verified_at timestamptz,
        note text,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE notifications (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        complaint_id uuid REFERENCES complaints(id) ON DELETE CASCADE,
        kind varchar(48) NOT NULL,
        title varchar(160) NOT NULL,
        message varchar(500) NOT NULL,
        read_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX notifications_unread_idx ON notifications(user_id, created_at DESC) WHERE read_at IS NULL;
      CREATE TABLE notification_preferences (
        user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        in_app boolean NOT NULL DEFAULT true,
        email boolean NOT NULL DEFAULT false,
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE feedback (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        complaint_id uuid NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        rating smallint CHECK (rating BETWEEN 1 AND 5),
        unresolved boolean NOT NULL DEFAULT false,
        comment varchar(1000),
        created_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (complaint_id, user_id)
      );
      CREATE TABLE refresh_sessions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash char(64) NOT NULL UNIQUE,
        expires_at timestamptz NOT NULL,
        revoked_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX refresh_sessions_user_active_idx ON refresh_sessions(user_id, expires_at) WHERE revoked_at IS NULL;
      CREATE TABLE password_reset_tokens (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash char(64) NOT NULL UNIQUE,
        expires_at timestamptz NOT NULL,
        used_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE consent_records (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        consent_type varchar(48) NOT NULL,
        policy_version varchar(32) NOT NULL,
        granted boolean NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE data_deletion_requests (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        status varchar(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','completed')),
        reason text,
        reviewed_by uuid REFERENCES users(id) ON DELETE SET NULL,
        reviewed_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE audit_logs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
        action varchar(80) NOT NULL,
        entity_type varchar(48) NOT NULL,
        entity_id uuid,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        ip_hash char(64),
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX audit_logs_created_idx ON audit_logs(created_at DESC);
    `);
    await queryRunner.query(`
      INSERT INTO departments(name, description) VALUES
        ('Public Works', 'Roads and public infrastructure'),
        ('Water and Sanitation', 'Water, drainage and sewage services'),
        ('Solid Waste', 'Public waste and sanitation services'),
        ('Street Lighting', 'Streetlight operation and maintenance');
      INSERT INTO issue_categories(key, label, department_id) VALUES
        ('road_damage', 'Road damage', (SELECT id FROM departments WHERE name='Public Works')),
        ('water_leakage', 'Water leakage', (SELECT id FROM departments WHERE name='Water and Sanitation')),
        ('garbage_accumulation', 'Garbage accumulation', (SELECT id FROM departments WHERE name='Solid Waste')),
        ('streetlight_malfunction', 'Streetlight malfunction', (SELECT id FROM departments WHERE name='Street Lighting')),
        ('drainage_issue', 'Drainage issue', (SELECT id FROM departments WHERE name='Water and Sanitation')),
        ('sewage_problem', 'Sewage problem', (SELECT id FROM departments WHERE name='Water and Sanitation')),
        ('public_infrastructure_damage', 'Public infrastructure damage', (SELECT id FROM departments WHERE name='Public Works')),
        ('other', 'Other municipal issue', NULL);
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS audit_logs, data_deletion_requests, consent_records, password_reset_tokens, refresh_sessions, feedback, notification_preferences, notifications, resolution_evidence, progress_updates, complaint_status_history, assignments, priority_history, complaint_followers, complaint_relationships, duplicate_candidates, ai_analysis_results, complaint_embeddings, complaint_images, complaints, issue_categories, worker_profiles, users, departments CASCADE`);
  }
}
