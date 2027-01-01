-- What a point of each attribute is worth, and what dodging does. All values are the ones the game had before.
INSERT INTO "game_numbers" ("key", "value", "lowest", "highest", "whole", "note")
VALUES
  ('HP_CONSTANTS.HP_PER_VITALITY', 5, 0, 20, true,
    'Max HP for each point of Vitality'),
  ('HP_CONSTANTS.HP_PER_LEVEL', 0, 0, 20, true,
    'Max HP for each character level'),
  ('HP_CONSTANTS.REST_HEAL_SHARE', 0, 0, 1, false,
    'Share of max HP that a turn of rest heals. Passive regen heals a fifth of it each second. At 0 both follow Vitality as before'),
  ('CHARACTER_CONSTANTS.CRIT_CHANCE_PER_LUCK', 0, 0, 0.05, false,
    'Chance of a critical hit for each point of Luck'),
  ('CHARACTER_CONSTANTS.PROFESSION_LUCK_PER_LUCK', 0, 0, 1, false,
    'How much a point of Luck counts in crafting and gathering. 1 is as much as a point of Luck on gear'),
  ('COMBAT_CONSTANTS.GLANCING_BLOW_DAMAGE', 1, 0, 1, false,
    'Share of its damage that an attack which always hits does to a player who dodges it. At 1 nobody can dodge it'),
  ('WORLD_EVENT_CONSTANTS.BOSS_ATTACKS_CAN_MISS', 0, 0, 1, true,
    '1 if players can dodge the attacks of a world boss, 0 if not'),
  ('WORLD_EVENT_CONSTANTS.BOSS_DAMAGE_MULTIPLIER', 1, 0, 10, false,
    'The damage of world bosses is multiplied by this')
ON CONFLICT ("key") DO NOTHING;
