import { MigrationInterface, QueryRunner } from 'typeorm';

export class SlaSchema1764500000000 implements MigrationInterface {
  name = 'SlaSchema1764500000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE sla_policies (
        priority_level varchar(12) PRIMARY KEY CHECK (priority_level IN ('critical','high','medium','low')),
        target_hours numeric(7,2) NOT NULL CHECK (target_hours BETWEEN 0.25 AND 8760),
        warning_before_hours numeric(7,2) NOT NULL CHECK (warning_before_hours >= 0 AND warning_before_hours < target_hours),
        updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      INSERT INTO sla_policies(priority_level,target_hours,warning_before_hours) VALUES
        ('critical',6,1),('high',24,6),('medium',72,18),('low',168,42);

      CREATE TABLE complaint_deadlines (
        complaint_id uuid PRIMARY KEY REFERENCES complaints(id) ON DELETE CASCADE,
        started_at timestamptz NOT NULL,
        deadline_at timestamptz NOT NULL,
        closed_at timestamptz,
        extension_hours numeric(8,2) NOT NULL DEFAULT 0 CHECK (extension_hours >= 0),
        extension_count integer NOT NULL DEFAULT 0 CHECK (extension_count >= 0),
        extended_by uuid REFERENCES users(id) ON DELETE SET NULL,
        last_extension_reason text,
        updated_at timestamptz NOT NULL DEFAULT now(),
        CHECK (deadline_at > started_at OR extension_hours > 0)
      );
      CREATE INDEX complaint_deadlines_open_due_idx ON complaint_deadlines(deadline_at) WHERE closed_at IS NULL;

      CREATE TABLE complaint_sla_events (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        complaint_id uuid NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
        event_type varchar(32) NOT NULL CHECK (event_type IN ('created','priority_changed','policy_changed','extended','approaching','overdue','overdue_24h','overdue_72h','closed','reopened')),
        deadline_snapshot timestamptz,
        previous_deadline timestamptz,
        new_deadline timestamptz,
        actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
        reason text,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX complaint_sla_events_history_idx ON complaint_sla_events(complaint_id,created_at DESC);
      CREATE UNIQUE INDEX complaint_sla_escalation_once_idx
        ON complaint_sla_events(complaint_id,deadline_snapshot,event_type)
        WHERE event_type IN ('approaching','overdue','overdue_24h','overdue_72h');

      INSERT INTO complaint_deadlines(complaint_id,started_at,deadline_at,closed_at)
      SELECT c.id,c.created_at,c.created_at + make_interval(secs => (p.target_hours*3600)::double precision),
        CASE WHEN c.status IN ('resolved','rejected','duplicate_linked') THEN COALESCE(c.resolved_at,c.updated_at) ELSE NULL END
      FROM complaints c JOIN sla_policies p ON p.priority_level=c.priority_level
      ON CONFLICT (complaint_id) DO NOTHING;

      CREATE FUNCTION civicsignal_create_complaint_deadline() RETURNS trigger AS $sla$
      DECLARE target numeric; due_at timestamptz;
      BEGIN
        SELECT target_hours INTO target FROM sla_policies WHERE priority_level=NEW.priority_level;
        IF target IS NULL THEN RETURN NEW; END IF;
        due_at := NEW.created_at + make_interval(secs => (target*3600)::double precision);
        INSERT INTO complaint_deadlines(complaint_id,started_at,deadline_at)
          VALUES(NEW.id,NEW.created_at,due_at) ON CONFLICT (complaint_id) DO NOTHING;
        INSERT INTO complaint_sla_events(complaint_id,event_type,deadline_snapshot,new_deadline,reason)
          VALUES(NEW.id,'created',due_at,due_at,'Automatic deadline from the configured demonstration policy.');
        RETURN NEW;
      END;
      $sla$ LANGUAGE plpgsql;
      CREATE TRIGGER complaints_sla_create AFTER INSERT ON complaints
        FOR EACH ROW EXECUTE FUNCTION civicsignal_create_complaint_deadline();

      CREATE FUNCTION civicsignal_update_complaint_deadline() RETURNS trigger AS $sla$
      DECLARE target numeric; extra numeric; previous_due timestamptz; next_due timestamptz; ended_at timestamptz;
      BEGIN
        IF NEW.priority_level IS DISTINCT FROM OLD.priority_level THEN
          SELECT target_hours INTO target FROM sla_policies WHERE priority_level=NEW.priority_level;
          SELECT deadline_at,extension_hours INTO previous_due,extra FROM complaint_deadlines
            WHERE complaint_id=NEW.id AND closed_at IS NULL FOR UPDATE;
          IF FOUND AND target IS NOT NULL THEN
            next_due := (SELECT started_at FROM complaint_deadlines WHERE complaint_id=NEW.id)
              + make_interval(secs => ((target+extra)*3600)::double precision);
            UPDATE complaint_deadlines SET deadline_at=next_due,updated_at=now() WHERE complaint_id=NEW.id;
            INSERT INTO complaint_sla_events(complaint_id,event_type,deadline_snapshot,previous_deadline,new_deadline,reason,metadata)
              VALUES(NEW.id,'priority_changed',next_due,previous_due,next_due,'Priority changed; the configured target was recalculated from the original submission time.',jsonb_build_object('oldPriority',OLD.priority_level,'newPriority',NEW.priority_level));
          END IF;
        END IF;

        IF NEW.status IS DISTINCT FROM OLD.status THEN
          IF NEW.status IN ('resolved','rejected','duplicate_linked') THEN
            UPDATE complaint_deadlines SET closed_at=COALESCE(closed_at,now()),updated_at=now()
              WHERE complaint_id=NEW.id AND closed_at IS NULL RETURNING closed_at INTO ended_at;
            IF FOUND THEN
              INSERT INTO complaint_sla_events(complaint_id,event_type,deadline_snapshot,reason)
                SELECT NEW.id,'closed',deadline_at,'Complaint entered a terminal workflow state.' FROM complaint_deadlines WHERE complaint_id=NEW.id;
            END IF;
          ELSIF NEW.status='reopened' AND OLD.status IN ('resolved','rejected','duplicate_linked') THEN
            SELECT target_hours INTO target FROM sla_policies WHERE priority_level=NEW.priority_level;
            SELECT extension_hours INTO extra FROM complaint_deadlines WHERE complaint_id=NEW.id FOR UPDATE;
            IF target IS NOT NULL THEN
              next_due := now()+make_interval(secs => ((target+COALESCE(extra,0))*3600)::double precision);
              UPDATE complaint_deadlines SET started_at=now(),deadline_at=next_due,closed_at=NULL,updated_at=now() WHERE complaint_id=NEW.id;
              INSERT INTO complaint_sla_events(complaint_id,event_type,deadline_snapshot,new_deadline,reason)
                VALUES(NEW.id,'reopened',next_due,next_due,'A new response window began when the complaint was reopened.');
            END IF;
          END IF;
        END IF;
        RETURN NEW;
      END;
      $sla$ LANGUAGE plpgsql;
      CREATE TRIGGER complaints_sla_update AFTER UPDATE OF priority_level,status ON complaints
        FOR EACH ROW EXECUTE FUNCTION civicsignal_update_complaint_deadline();
    `);
  }

  async down(): Promise<void> {
    throw new Error('This migration is forward-only to preserve persisted deadlines and escalation history. Restore a verified pre-upgrade database backup or apply a reviewed forward repair migration.');
  }
}
