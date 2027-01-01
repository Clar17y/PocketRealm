-- What a point of Spirit, Speed and Perception is worth. At 0 players can't put points into them yet.
INSERT INTO "game_numbers" ("key", "value", "lowest", "highest", "whole", "note")
VALUES
  ('CHARACTER_CONSTANTS.STAMINA_AND_MANA_PER_SPIRIT', 0, 0, 20, true,
    'Max stamina and max mana for each point of Spirit. At 0 players can''t put points into Spirit'),
  ('CHARACTER_CONSTANTS.REGEN_PER_SPIRIT', 0, 0, 2, false,
    'Stamina and mana that each point of Spirit gives back in a round of a fight and in a turn of rest'),
  ('CHARACTER_CONSTANTS.DOUBLE_HIT_CHANCE_PER_SPEED', 0, 0, 0.05, false,
    'Chance for each point of Speed that a hit is followed by a second one. At 0 players can''t put points into Speed'),
  ('CHARACTER_CONSTANTS.INITIATIVE_PER_SPEED', 0, 0, 2, false,
    'Bonus to initiative for each point of Speed'),
  ('CHARACTER_CONSTANTS.FIND_BONUS_PER_PERCEPTION', 0, 0, 1, false,
    'How much more often a player finds encounter sites, resource nodes and hidden caches for each point of Perception. At 0 players can''t put points into Perception'),
  ('CHARACTER_CONSTANTS.MAX_FIND_BONUS', 0.6, 0, 1, false,
    'The most that Perception can add to those finds')
ON CONFLICT ("key") DO NOTHING;
