-- Rattle and Blood don't know Spirit, Speed and Perception yet. When a player spends a point there, they save only the six
-- attributes that they know, and the points in the others would be gone. This keeps every attribute that a server leaves out.
CREATE FUNCTION "keep_other_attributes"() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW."attributes" := OLD."attributes" || NEW."attributes";
  RETURN NEW;
END;
$$;

CREATE TRIGGER "keep_other_attributes" BEFORE UPDATE OF "attributes" ON "players"
  FOR EACH ROW WHEN (jsonb_typeof(OLD."attributes") = 'object' AND jsonb_typeof(NEW."attributes") = 'object')
  EXECUTE FUNCTION "keep_other_attributes"();

-- The rules for attributes that the last two migrations prepared. A number that somebody has already changed stays as it is.
UPDATE "game_numbers" AS "number"
SET "value" = "new"."value"
FROM (VALUES
  ('HP_CONSTANTS.HP_PER_VITALITY', 5, 3),
  ('HP_CONSTANTS.HP_PER_LEVEL', 0, 1),
  ('HP_CONSTANTS.REST_HEAL_SHARE', 0, 0.024),
  ('CHARACTER_CONSTANTS.CRIT_CHANCE_PER_LUCK', 0, 0.015),
  ('CHARACTER_CONSTANTS.PROFESSION_LUCK_PER_LUCK', 0, 1),
  ('COMBAT_CONSTANTS.GLANCING_BLOW_DAMAGE', 1, 0.5),
  ('WORLD_EVENT_CONSTANTS.BOSS_ATTACKS_CAN_MISS', 0, 1),
  ('WORLD_EVENT_CONSTANTS.BOSS_DAMAGE_MULTIPLIER', 1, 1.5),
  ('CHARACTER_CONSTANTS.STAMINA_AND_MANA_PER_SPIRIT', 0, 5),
  ('CHARACTER_CONSTANTS.REGEN_PER_SPIRIT', 0, 0.3),
  ('CHARACTER_CONSTANTS.DOUBLE_HIT_CHANCE_PER_SPEED', 0, 0.0125),
  ('CHARACTER_CONSTANTS.INITIATIVE_PER_SPEED', 0, 0.5),
  ('CHARACTER_CONSTANTS.FIND_BONUS_PER_PERCEPTION', 0, 0.03)
) AS "new" ("key", "old_value", "value")
WHERE "number"."key" = "new"."key" AND "number"."value" = "new"."old_value";

-- A point is worth something else now, so everybody gets the price of an Attribute Reset Scroll to spend their points again.
UPDATE "player_quest_state" AS "state"
SET "quest_tokens" = "state"."quest_tokens" + "scroll"."cost"
FROM "players" AS "player", "shop_items" AS "scroll"
WHERE "player"."id" = "state"."player_id" AND NOT "player"."is_bot" AND "scroll"."key" = 'attribute_reset_scroll';
