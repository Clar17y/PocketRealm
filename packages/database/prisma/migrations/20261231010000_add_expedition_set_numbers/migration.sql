-- Bonuses for wearing two or four pieces of a raid set. They count in guild expeditions only.
INSERT INTO "game_numbers" ("key", "value", "lowest", "highest", "whole", "note")
VALUES
  ('EXPEDITION_SET_CONSTANTS.VANGUARD_MAX_HP_PERCENT', 10, 0, 100, true,
    'Two pieces of Vanguard: percent more maximum health'),
  ('EXPEDITION_SET_CONSTANTS.SHARPSHOOTER_CRIT_CHANCE_PERCENT', 10, 0, 100, true,
    'Two pieces of Sharpshooter: percentage points more chance of a critical hit'),
  ('EXPEDITION_SET_CONSTANTS.SHARPSHOOTER_DOUBLE_HIT_PERCENT', 15, 0, 100, true,
    'Four pieces of Sharpshooter: chance that a hit lands twice'),
  ('EXPEDITION_SET_CONSTANTS.ARCANIST_MANA_REGEN_PERCENT', 15, 0, 100, true,
    'Two pieces of Arcanist: percent more mana back each round'),
  ('EXPEDITION_SET_CONSTANTS.ARCANIST_HEAL_SPLASH_PERCENT', 30, 0, 100, true,
    'Four pieces of Arcanist: percent of a heal that a second member gets')
ON CONFLICT ("key") DO NOTHING;
