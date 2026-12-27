CREATE TABLE "scheduled_run" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "scheduled_run_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"task_id" integer NOT NULL,
	"owner_id" text NOT NULL,
	"conversation_id" integer,
	"request_id" text NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"quiet" boolean NOT NULL,
	"reported" boolean NOT NULL,
	"note" text,
	"reason" text,
	"entry_id" integer,
	"answer_id" integer,
	"started_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "scheduled_run_request_id_unique" UNIQUE("request_id")
);
--> statement-breakpoint
ALTER TABLE "scheduled_task" ADD COLUMN "quiet" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "scheduled_run" ADD CONSTRAINT "scheduled_run_task_id_scheduled_task_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."scheduled_task"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_run" ADD CONSTRAINT "scheduled_run_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_run" ADD CONSTRAINT "scheduled_run_conversation_id_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "scheduled_run_taskId_idx" ON "scheduled_run" USING btree ("task_id","id");--> statement-breakpoint
CREATE INDEX "scheduled_run_conversationId_idx" ON "scheduled_run" USING btree ("conversation_id");--> statement-breakpoint
CREATE INDEX "scheduled_run_ownerId_idx" ON "scheduled_run" USING btree ("owner_id");