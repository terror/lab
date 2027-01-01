CREATE TABLE "account_deletion" (
	"id" text PRIMARY KEY NOT NULL,
	"deleted_at" timestamp DEFAULT now() NOT NULL
);
