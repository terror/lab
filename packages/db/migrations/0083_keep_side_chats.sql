UPDATE "conversation" SET "aside" = false
WHERE "aside"
	AND "opened_in_id" IS NOT NULL
	AND "deleted_at" IS NULL
	AND (
		"shared_at" IS NOT NULL
		OR "pinned_at" IS NOT NULL
		OR EXISTS (
			SELECT 1 FROM "scheduled_task"
			WHERE "scheduled_task"."conversation_id" = "conversation"."id"
		)
	);
