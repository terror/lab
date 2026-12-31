LOCK TABLE "workspace", "app", "artifact_pin", "connector", "conversation", "conversation_deletion", "document", "project", "provider_credential", "scheduled_task", "spend_budget", "usage_event", "workspace_member" IN ACCESS EXCLUSIVE MODE;--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (
		SELECT "id" AS "workspace_id" FROM "workspace" WHERE "id" <> 1
		UNION ALL SELECT "workspace_id" FROM "app" WHERE "workspace_id" <> 1
		UNION ALL SELECT "workspace_id" FROM "artifact_pin" WHERE "workspace_id" <> 1
		UNION ALL SELECT "workspace_id" FROM "connector" WHERE "workspace_id" <> 1
		UNION ALL SELECT "workspace_id" FROM "conversation" WHERE "workspace_id" <> 1
		UNION ALL SELECT "workspace_id" FROM "conversation_deletion" WHERE "workspace_id" <> 1
		UNION ALL SELECT "workspace_id" FROM "document" WHERE "workspace_id" <> 1
		UNION ALL SELECT "workspace_id" FROM "project" WHERE "workspace_id" <> 1
		UNION ALL SELECT "workspace_id" FROM "provider_credential" WHERE "workspace_id" <> 1
		UNION ALL SELECT "workspace_id" FROM "scheduled_task" WHERE "workspace_id" <> 1
		UNION ALL SELECT "workspace_id" FROM "spend_budget" WHERE "workspace_id" <> 1
		UNION ALL SELECT "workspace_id" FROM "usage_event" WHERE "workspace_id" <> 1
		UNION ALL SELECT "workspace_id" FROM "workspace_member" WHERE "workspace_id" <> 1
	) THEN
		RAISE EXCEPTION 'This database has more than one workspace, so nothing was changed';
	END IF;
END $$;--> statement-breakpoint
ALTER TABLE "workspace_member" DROP CONSTRAINT "workspace_member_workspace_id_email_unique";--> statement-breakpoint
ALTER TABLE "workspace_member" DROP CONSTRAINT "workspace_member_workspace_id_user_id_unique";--> statement-breakpoint
ALTER TABLE "app" DROP CONSTRAINT "app_workspace_id_workspace_id_fk";--> statement-breakpoint
ALTER TABLE "app" DROP CONSTRAINT "app_conversation_workspace_fk";--> statement-breakpoint
ALTER TABLE "artifact_pin" DROP CONSTRAINT "artifact_pin_workspace_id_workspace_id_fk";--> statement-breakpoint
ALTER TABLE "artifact_pin" DROP CONSTRAINT "artifact_pin_conversation_workspace_fk";--> statement-breakpoint
ALTER TABLE "artifact_pin" DROP CONSTRAINT "artifact_pin_project_workspace_fk";--> statement-breakpoint
ALTER TABLE "connector" DROP CONSTRAINT "connector_workspace_id_workspace_id_fk";--> statement-breakpoint
ALTER TABLE "conversation" DROP CONSTRAINT "conversation_workspace_id_workspace_id_fk";--> statement-breakpoint
ALTER TABLE "conversation" DROP CONSTRAINT "conversation_project_workspace_fk";--> statement-breakpoint
ALTER TABLE "conversation_deletion" DROP CONSTRAINT "conversation_deletion_workspace_id_workspace_id_fk";--> statement-breakpoint
ALTER TABLE "document" DROP CONSTRAINT "document_workspace_id_workspace_id_fk";--> statement-breakpoint
ALTER TABLE "workspace_member" DROP CONSTRAINT "workspace_member_workspace_id_workspace_id_fk";--> statement-breakpoint
ALTER TABLE "project" DROP CONSTRAINT "project_workspace_id_workspace_id_fk";--> statement-breakpoint
ALTER TABLE "provider_credential" DROP CONSTRAINT "provider_credential_workspace_id_workspace_id_fk";--> statement-breakpoint
ALTER TABLE "scheduled_task" DROP CONSTRAINT "scheduled_task_workspace_id_workspace_id_fk";--> statement-breakpoint
ALTER TABLE "scheduled_task" DROP CONSTRAINT "scheduled_task_conversation_workspace_fk";--> statement-breakpoint
ALTER TABLE "spend_budget" DROP CONSTRAINT "spend_budget_workspace_id_workspace_id_fk";--> statement-breakpoint
ALTER TABLE "usage_event" DROP CONSTRAINT "usage_event_workspace_id_workspace_id_fk";--> statement-breakpoint
ALTER TABLE "conversation" DROP CONSTRAINT "conversation_id_workspace_id_unique";--> statement-breakpoint
ALTER TABLE "project" DROP CONSTRAINT "project_id_workspace_id_unique";--> statement-breakpoint
ALTER TABLE "provider_credential" DROP CONSTRAINT "provider_credential_workspace_id_provider_id_pk";--> statement-breakpoint
ALTER TABLE "spend_budget" DROP CONSTRAINT "spend_budget_owner_id_workspace_id_pk";--> statement-breakpoint
ALTER TABLE "provider_credential" ADD CONSTRAINT "provider_credential_pkey" PRIMARY KEY USING INDEX "provider_credential_provider_id_unique";--> statement-breakpoint
ALTER TABLE "spend_budget" ADD CONSTRAINT "spend_budget_pkey" PRIMARY KEY USING INDEX "spend_budget_owner_id_unique";--> statement-breakpoint
ALTER TABLE "workspace" ALTER COLUMN "id" SET DEFAULT 1;--> statement-breakpoint
ALTER TABLE "app" ADD CONSTRAINT "app_conversation_id_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artifact_pin" ADD CONSTRAINT "artifact_pin_conversation_id_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artifact_pin" ADD CONSTRAINT "artifact_pin_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_task" ADD CONSTRAINT "scheduled_task_conversation_id_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversation"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app" DROP COLUMN "workspace_id";--> statement-breakpoint
ALTER TABLE "artifact_pin" DROP COLUMN "workspace_id";--> statement-breakpoint
ALTER TABLE "connector" DROP COLUMN "workspace_id";--> statement-breakpoint
ALTER TABLE "conversation" DROP COLUMN "workspace_id";--> statement-breakpoint
ALTER TABLE "conversation_deletion" DROP COLUMN "workspace_id";--> statement-breakpoint
ALTER TABLE "document" DROP COLUMN "workspace_id";--> statement-breakpoint
ALTER TABLE "workspace_member" DROP COLUMN "workspace_id";--> statement-breakpoint
ALTER TABLE "workspace_member" DROP COLUMN "role";--> statement-breakpoint
ALTER TABLE "project" DROP COLUMN "workspace_id";--> statement-breakpoint
ALTER TABLE "provider_credential" DROP COLUMN "workspace_id";--> statement-breakpoint
ALTER TABLE "scheduled_task" DROP COLUMN "workspace_id";--> statement-breakpoint
ALTER TABLE "spend_budget" DROP COLUMN "workspace_id";--> statement-breakpoint
ALTER TABLE "usage_event" DROP COLUMN "workspace_id";--> statement-breakpoint
ALTER TABLE "workspace" DROP COLUMN "name";--> statement-breakpoint
ALTER TABLE "workspace" DROP COLUMN "created_at";--> statement-breakpoint
ALTER TABLE "workspace_member" ADD CONSTRAINT "workspace_member_user_id_unique" UNIQUE("user_id");--> statement-breakpoint
ALTER TABLE "workspace" ADD CONSTRAINT "workspace_single" CHECK ("workspace"."id" = 1);