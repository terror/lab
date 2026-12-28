CREATE TABLE "agent_key" (
	"owner_id" text PRIMARY KEY NOT NULL,
	"hash" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"used_at" timestamp,
	CONSTRAINT "agent_key_hash_unique" UNIQUE("hash")
);
--> statement-breakpoint
ALTER TABLE "agent_key" ADD CONSTRAINT "agent_key_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;