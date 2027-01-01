ALTER TABLE "scheduled_task" ADD COLUMN "agent" text;--> statement-breakpoint
WITH RECURSIVE "place" ("task", "chat") AS (
	SELECT "id", "conversation_id" FROM "scheduled_task"
	UNION
	SELECT "task_id", "conversation_id" FROM "scheduled_run"
	UNION
	SELECT "place"."task", "conversation"."parent_id" FROM "place" JOIN "conversation" ON "conversation"."id" = "place"."chat" WHERE "conversation"."parent_entry_id" IS NOT NULL
)
UPDATE "scheduled_task" SET "agent" = (SELECT min("conversation"."agent") FROM "place" JOIN "conversation" ON "conversation"."id" = "place"."chat" WHERE "place"."task" = "scheduled_task"."id");
