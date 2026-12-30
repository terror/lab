UPDATE "app_home" SET "wide" = jsonb_build_object(
  'height', "height" * 736.0 / 6 - 16,
  'width', "width" * 736.0 / 6 - 16,
  'x', "x" * 736.0 / 6,
  'y', "y" * 736.0 / 6
) WHERE "wide" IS NULL AND num_nulls("height", "width", "x", "y") = 0;
