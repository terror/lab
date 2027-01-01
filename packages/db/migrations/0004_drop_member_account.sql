ALTER TABLE "workspace_member" DROP CONSTRAINT "workspace_member_user_id_unique";--> statement-breakpoint
ALTER TABLE "workspace_member" DROP CONSTRAINT "workspace_member_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "workspace_member" DROP COLUMN "user_id";