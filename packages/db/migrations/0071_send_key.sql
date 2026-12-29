CREATE TABLE "send_key" (
	"owner_id" text PRIMARY KEY NOT NULL,
	"hash" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"used_at" timestamp,
	CONSTRAINT "send_key_hash_unique" UNIQUE("hash")
);
--> statement-breakpoint
ALTER TABLE "send_key" ADD CONSTRAINT "send_key_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;