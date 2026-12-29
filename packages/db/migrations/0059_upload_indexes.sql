CREATE INDEX "library_item_uploadId_idx" ON "library_item" USING btree ("upload_id");--> statement-breakpoint
CREATE INDEX "project_file_uploadId_idx" ON "project_file" USING btree ("upload_id");--> statement-breakpoint
CREATE INDEX "scheduled_task_conversationId_idx" ON "scheduled_task" USING btree ("conversation_id");--> statement-breakpoint
CREATE INDEX "upload_ownerId_idx" ON "upload" USING btree ("owner_id");