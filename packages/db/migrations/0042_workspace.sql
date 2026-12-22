CREATE TABLE "workspace" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"default_model_provider" text,
	"default_model_id" text,
	"default_thinking_level" text,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "workspace_single" CHECK ("workspace"."id" = 1)
);
