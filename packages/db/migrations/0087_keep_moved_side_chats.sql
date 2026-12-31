UPDATE "conversation" SET "aside" = false
FROM "conversation" "original"
WHERE "conversation"."aside"
	AND "conversation"."deleted_at" IS NULL
	AND "conversation"."project_id" IS NOT NULL
	AND "original"."id" = "conversation"."opened_in_id"
	AND "original"."project_id" IS DISTINCT FROM "conversation"."project_id";
