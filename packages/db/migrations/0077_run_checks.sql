ALTER TABLE "scheduled_run" ADD CONSTRAINT "scheduled_run_reason" CHECK ("scheduled_run"."status" not in ('failed', 'skipped') or "scheduled_run"."reason" is not null) NOT VALID;--> statement-breakpoint
ALTER TABLE "scheduled_run" ADD CONSTRAINT "scheduled_run_note" CHECK ("scheduled_run"."status" <> 'quiet' or "scheduled_run"."note" is not null) NOT VALID;
