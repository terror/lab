ALTER TABLE "scheduled_run" DROP CONSTRAINT "scheduled_run_task_id_scheduled_task_id_fk";
--> statement-breakpoint
ALTER TABLE "scheduled_run" ALTER COLUMN "task_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "scheduled_run" ADD CONSTRAINT "scheduled_run_task_id_scheduled_task_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."scheduled_task"("id") ON DELETE set null ON UPDATE no action;