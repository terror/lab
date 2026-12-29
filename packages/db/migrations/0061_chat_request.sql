ALTER TABLE "conversation" ADD COLUMN "request_id" text;--> statement-breakpoint
CREATE INDEX "conversation_ownerId_requestId_idx" ON "conversation" USING btree ("owner_id","request_id");