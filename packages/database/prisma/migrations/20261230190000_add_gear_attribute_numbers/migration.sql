-- Gear can ask for attribute points: required level × this number, rounded down.
-- With 0 it asks for none, so nothing changes until somebody raises them.
INSERT INTO "game_numbers" ("key", "value", "lowest", "highest", "whole", "note")
VALUES
  ('EQUIPMENT_CONSTANTS.ARMOR_ATTRIBUTE_PER_LEVEL', 0, 0, 1, false,
    'Points per required level that armor asks for: strength for heavy, dexterity for medium, intelligence for light'),
  ('EQUIPMENT_CONSTANTS.WEAPON_ATTRIBUTE_PER_LEVEL', 0, 0, 1, false,
    'The same for weapons: strength for melee, dexterity for ranged, intelligence for magic')
ON CONFLICT ("key") DO NOTHING;

UPDATE "shop_items" SET "description" = 'Reset all attribute points for reallocation. Takes off gear that requires them'
WHERE "key" = 'attribute_reset_scroll' AND "description" = 'Reset all attribute points for reallocation';
