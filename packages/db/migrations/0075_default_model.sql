ALTER TABLE "workspace" ADD COLUMN "default_model" jsonb;--> statement-breakpoint
UPDATE "workspace" SET "default_model" = jsonb_strip_nulls(jsonb_build_object('id', "default_model_id", 'provider', "default_model_provider", 'thinkingLevel', "default_thinking_level")) WHERE num_nulls("default_model_id", "default_model_provider") = 0;
