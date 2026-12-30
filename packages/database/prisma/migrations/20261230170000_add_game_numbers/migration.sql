-- Numbers that every server on this database reads while it runs, so changing one
-- needs no deploy. Keys, limits and original values are the same as in
-- GAME_NUMBER_RULES (packages/shared/src/constants/gameNumbers.ts).
CREATE TABLE "game_numbers" (
  "key" VARCHAR(100) NOT NULL,
  "value" DOUBLE PRECISION NOT NULL,
  "lowest" DOUBLE PRECISION NOT NULL,
  "highest" DOUBLE PRECISION NOT NULL,
  "whole" BOOLEAN NOT NULL,
  "note" VARCHAR(300) NOT NULL,

  CONSTRAINT "game_numbers_pkey" PRIMARY KEY ("key"),
  CONSTRAINT "game_numbers_value_allowed" CHECK (
    "value" >= "lowest" AND "value" <= "highest" AND (NOT "whole" OR "value" = trunc("value"))
  )
);

INSERT INTO "game_numbers" ("key", "value", "lowest", "highest", "whole", "note")
VALUES
  ('EXPLORATION_CONSTANTS.TRAVEL_AMBUSH_CHANCE_PER_TURN', 0.04, 0, 0.15, false,
    'Chance of an ambush on each turn of a road'),
  ('EXPEDITION_CONSTANTS.LEVEL_REQUIREMENT_BY_TIER.1', 10, 1, 95, true,
    'Level for signing up to a tier 1 expedition'),
  ('EXPEDITION_CONSTANTS.LEVEL_REQUIREMENT_BY_TIER.2', 16, 1, 95, true,
    'Level for signing up to a tier 2 expedition'),
  ('EXPEDITION_CONSTANTS.LEVEL_REQUIREMENT_BY_TIER.3', 23, 1, 95, true,
    'Level for signing up to a tier 3 expedition'),
  ('STATIC_DATA_REVISION', 0, 0, 9007199254740991, true,
    'Not for editing. Grows with every change of zones, monsters, items, loot or recipes');

-- Servers keep copies of the tables below for hours. A new revision tells them to read again.
-- It is the time in milliseconds, so a database restored to an older state does not repeat
-- a revision that servers remember with other rows.
-- The fixed search_path keeps the function working in sessions without one, such as a restore.
CREATE FUNCTION "raise_static_data_revision"() RETURNS trigger
LANGUAGE plpgsql
SET search_path FROM CURRENT
AS $$
BEGIN
  UPDATE "game_numbers"
  SET "value" = greatest("value" + 1, floor(extract(epoch FROM clock_timestamp()) * 1000))
  WHERE "key" = 'STATIC_DATA_REVISION';
  RETURN NULL;
END;
$$;

CREATE TRIGGER "raise_static_data_revision" AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "zones"
  FOR EACH STATEMENT EXECUTE FUNCTION "raise_static_data_revision"();
CREATE TRIGGER "raise_static_data_revision" AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "zone_connections"
  FOR EACH STATEMENT EXECUTE FUNCTION "raise_static_data_revision"();
CREATE TRIGGER "raise_static_data_revision" AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "mob_templates"
  FOR EACH STATEMENT EXECUTE FUNCTION "raise_static_data_revision"();
CREATE TRIGGER "raise_static_data_revision" AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "item_templates"
  FOR EACH STATEMENT EXECUTE FUNCTION "raise_static_data_revision"();
CREATE TRIGGER "raise_static_data_revision" AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "drop_tables"
  FOR EACH STATEMENT EXECUTE FUNCTION "raise_static_data_revision"();
CREATE TRIGGER "raise_static_data_revision" AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "chest_drop_tables"
  FOR EACH STATEMENT EXECUTE FUNCTION "raise_static_data_revision"();
CREATE TRIGGER "raise_static_data_revision" AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "crafting_recipes"
  FOR EACH STATEMENT EXECUTE FUNCTION "raise_static_data_revision"();
CREATE TRIGGER "raise_static_data_revision" AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "resource_nodes"
  FOR EACH STATEMENT EXECUTE FUNCTION "raise_static_data_revision"();
CREATE TRIGGER "raise_static_data_revision" AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "mob_families"
  FOR EACH STATEMENT EXECUTE FUNCTION "raise_static_data_revision"();
CREATE TRIGGER "raise_static_data_revision" AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "mob_family_members"
  FOR EACH STATEMENT EXECUTE FUNCTION "raise_static_data_revision"();
CREATE TRIGGER "raise_static_data_revision" AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "zone_mob_families"
  FOR EACH STATEMENT EXECUTE FUNCTION "raise_static_data_revision"();
