-- Players meet the road scenes from now on, because every server on this database knows them.
-- A number that somebody has already changed stays as it is.
UPDATE "game_numbers" AS "number"
SET "value" = "new"."value"
FROM (VALUES
  ('EXPLORATION_CONSTANTS.SCENE_CHANCE_PER_TURN', 0, 0.0002),
  ('EXPLORATION_CONSTANTS.TRAVEL_SCENE_CHANCE_PER_TURN', 0, 0.0005)
) AS "new" ("key", "old_value", "value")
WHERE "number"."key" = "new"."key" AND "number"."value" = "new"."old_value";
