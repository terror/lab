CREATE TABLE "app" (
	"conversation_id" integer NOT NULL,
	"artifact_id" text NOT NULL,
	"owner_id" text NOT NULL,
	"entry_id" integer NOT NULL,
	"title" text NOT NULL,
	"updated_at" timestamp NOT NULL,
	CONSTRAINT "app_conversation_id_artifact_id_pk" PRIMARY KEY("conversation_id","artifact_id")
);
--> statement-breakpoint
ALTER TABLE "app" ADD CONSTRAINT "app_conversation_id_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app" ADD CONSTRAINT "app_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "app_ownerId_updatedAt_idx" ON "app" USING btree ("owner_id","updated_at");