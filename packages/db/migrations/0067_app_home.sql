CREATE TABLE "app_home" (
	"conversation_id" integer NOT NULL,
	"artifact_id" text NOT NULL,
	"user_id" text NOT NULL,
	"added_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "app_home_user_id_conversation_id_artifact_id_pk" PRIMARY KEY("user_id","conversation_id","artifact_id")
);
--> statement-breakpoint
ALTER TABLE "app_home" ADD CONSTRAINT "app_home_conversation_id_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_home" ADD CONSTRAINT "app_home_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;