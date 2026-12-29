CREATE TABLE "app_member" (
	"conversation_id" integer NOT NULL,
	"artifact_id" text NOT NULL,
	"user_id" text NOT NULL,
	"joined_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "app_member_conversation_id_artifact_id_user_id_pk" PRIMARY KEY("conversation_id","artifact_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "app_member" ADD CONSTRAINT "app_member_conversation_id_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_member" ADD CONSTRAINT "app_member_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "app_member_userId_idx" ON "app_member" USING btree ("user_id");