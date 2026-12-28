CREATE TABLE "milestone" (
	"owner_id" text NOT NULL,
	"name" text NOT NULL,
	"reached_at" timestamp NOT NULL,
	CONSTRAINT "milestone_owner_id_name_pk" PRIMARY KEY("owner_id","name")
);
--> statement-breakpoint
ALTER TABLE "milestone" ADD CONSTRAINT "milestone_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;