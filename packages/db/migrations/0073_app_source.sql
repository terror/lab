CREATE TABLE "app_source" (
	"conversation_id" integer NOT NULL,
	"artifact_id" text NOT NULL,
	"name" text NOT NULL,
	"owner_id" text NOT NULL,
	"url" text NOT NULL,
	"minutes" integer NOT NULL,
	"value" text,
	"error" text,
	"read_at" timestamp,
	"tried_at" timestamp,
	CONSTRAINT "app_source_conversation_id_artifact_id_name_pk" PRIMARY KEY("conversation_id","artifact_id","name")
);
--> statement-breakpoint
ALTER TABLE "app_source" ADD CONSTRAINT "app_source_conversation_id_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_source" ADD CONSTRAINT "app_source_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "app_source_ownerId_idx" ON "app_source" USING btree ("owner_id");