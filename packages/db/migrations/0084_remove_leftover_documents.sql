DELETE FROM "document"
WHERE NOT EXISTS (
	SELECT 1 FROM "library_item"
	WHERE "library_item"."entry_id" = "document"."entry_id"
		AND "library_item"."position" = "document"."position"
);
