ALTER TABLE "conversation" ADD COLUMN "opened_in_id" integer;--> statement-breakpoint
UPDATE "conversation" SET "opened_in_id" = "parent_id" WHERE "branch" = 'side' OR "aside";
