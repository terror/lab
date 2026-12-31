ALTER TABLE "workspace" DROP CONSTRAINT "workspace_single";--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN "name" text DEFAULT 'Lab' NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN "created_at" timestamp DEFAULT now() NOT NULL;--> statement-breakpoint
INSERT INTO "workspace" ("id") VALUES (1) ON CONFLICT DO NOTHING;--> statement-breakpoint
ALTER TABLE "app" ADD COLUMN "workspace_id" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "artifact_pin" ADD COLUMN "workspace_id" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "connector" ADD COLUMN "workspace_id" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "conversation" ADD COLUMN "workspace_id" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "conversation_deletion" ADD COLUMN "workspace_id" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "workspace_id" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "provider_credential" ADD COLUMN "workspace_id" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "scheduled_task" ADD COLUMN "workspace_id" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "spend_budget" ADD COLUMN "workspace_id" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "usage_event" ADD COLUMN "workspace_id" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace_member" ADD COLUMN "workspace_id" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace_member" ADD COLUMN "user_id" text;--> statement-breakpoint
ALTER TABLE "workspace_member" ADD COLUMN "role" text DEFAULT 'member' NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace_member" ADD COLUMN "allowed_by_server" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "workspace_member" SET "user_id" = "user"."id" FROM "user" WHERE lower("user"."email") = "workspace_member"."email" AND "user"."email_verified";--> statement-breakpoint
CREATE UNIQUE INDEX "provider_credential_provider_id_unique" ON "provider_credential" USING btree ("provider_id");--> statement-breakpoint
CREATE UNIQUE INDEX "spend_budget_owner_id_unique" ON "spend_budget" USING btree ("owner_id");--> statement-breakpoint
ALTER TABLE "provider_credential" DROP CONSTRAINT "provider_credential_pkey";--> statement-breakpoint
ALTER TABLE "spend_budget" DROP CONSTRAINT "spend_budget_pkey";--> statement-breakpoint
ALTER TABLE "app" DROP CONSTRAINT "app_conversation_id_conversation_id_fk";--> statement-breakpoint
ALTER TABLE "artifact_pin" DROP CONSTRAINT "artifact_pin_conversation_id_conversation_id_fk";--> statement-breakpoint
ALTER TABLE "artifact_pin" DROP CONSTRAINT "artifact_pin_project_id_project_id_fk";--> statement-breakpoint
ALTER TABLE "conversation" DROP CONSTRAINT "conversation_project_id_project_id_fk";--> statement-breakpoint
ALTER TABLE "scheduled_task" DROP CONSTRAINT "scheduled_task_conversation_id_conversation_id_fk";--> statement-breakpoint
ALTER TABLE "provider_credential" ADD CONSTRAINT "provider_credential_workspace_id_provider_id_pk" PRIMARY KEY("workspace_id","provider_id");--> statement-breakpoint
ALTER TABLE "spend_budget" ADD CONSTRAINT "spend_budget_owner_id_workspace_id_pk" PRIMARY KEY("owner_id","workspace_id");--> statement-breakpoint
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_id_workspace_id_unique" UNIQUE("id","workspace_id");--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_id_workspace_id_unique" UNIQUE("id","workspace_id");--> statement-breakpoint
ALTER TABLE "workspace_member" ADD CONSTRAINT "workspace_member_workspace_id_email_unique" UNIQUE("workspace_id","email");--> statement-breakpoint
ALTER TABLE "workspace_member" ADD CONSTRAINT "workspace_member_workspace_id_user_id_unique" UNIQUE("workspace_id","user_id");--> statement-breakpoint
ALTER TABLE "app" ADD CONSTRAINT "app_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app" ADD CONSTRAINT "app_conversation_workspace_fk" FOREIGN KEY ("conversation_id","workspace_id") REFERENCES "public"."conversation"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artifact_pin" ADD CONSTRAINT "artifact_pin_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artifact_pin" ADD CONSTRAINT "artifact_pin_conversation_workspace_fk" FOREIGN KEY ("conversation_id","workspace_id") REFERENCES "public"."conversation"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artifact_pin" ADD CONSTRAINT "artifact_pin_project_workspace_fk" FOREIGN KEY ("project_id","workspace_id") REFERENCES "public"."project"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connector" ADD CONSTRAINT "connector_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_project_workspace_fk" FOREIGN KEY ("project_id","workspace_id") REFERENCES "public"."project"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_deletion" ADD CONSTRAINT "conversation_deletion_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "provider_credential" ADD CONSTRAINT "provider_credential_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_task" ADD CONSTRAINT "scheduled_task_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_task" ADD CONSTRAINT "scheduled_task_conversation_workspace_fk" FOREIGN KEY ("conversation_id","workspace_id") REFERENCES "public"."conversation"("id","workspace_id") ON DELETE set null ("conversation_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "spend_budget" ADD CONSTRAINT "spend_budget_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usage_event" ADD CONSTRAINT "usage_event_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_member" ADD CONSTRAINT "workspace_member_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_member" ADD CONSTRAINT "workspace_member_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
