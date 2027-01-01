-- Nine new pieces of gear. The seed has the same rows.
INSERT INTO "item_templates" (
  "id", "name", "item_type", "weight_class", "slot", "tier", "base_stats", "required_skill", "required_level",
  "max_durability", "sell_price", "flavor_text"
)
SELECT
  gen_random_uuid()::text, "new"."name", "new"."item_type", "new"."weight_class", "new"."slot", "new"."tier",
  "new"."base_stats"::jsonb, "new"."required_skill", "new"."required_level", "new"."max_durability", "new"."sell_price",
  "new"."flavor_text"
FROM (VALUES
  ('Ancient Staff', 'weapon', NULL, 'main_hand', 5, '{"magicPower":32}', 'magic', 30, 150, 50,
    'Cut from the same Sunken Ruins petrified wood as the Ancient Bow, with two naga pearls in the crown that roll to face whatever you are aiming at. The magical throughput falls just short of the Lich Staff, but this one goes dark when you want to sleep. Vesper Tain considers that a fair trade and keeps one by her bed.'),
  ('Fae Orb', 'armor', 'light', 'off_hand', 3, '{"magicPower":4,"magicDefence":4,"health":5}', NULL, 12, 120, 24,
    'A glass sphere wrapped in fae fabric and filled with sprite dust that refuses to settle. It adds magic power, magic defence, and health, mostly by being delighted to be held. Shaking it is discouraged. Everyone shakes it once.'),
  ('Cursed Grimoire', 'armor', 'light', 'off_hand', 4, '{"magicPower":5,"magicDefence":6,"health":5}', NULL, 20, 140, 32,
    'A spellbook bound in cursed fabric, written in wraith essence where the ink should be. The magic power, magic defence, and health bonuses come from reading it. The curse comes from skipping to the last page. Vesper recommends the index.'),
  ('Mithril Bulwark', 'armor', 'heavy', 'off_hand', 5, '{"accuracy":6,"armor":16,"health":10}', NULL, 30, 160, 40,
    'A wall of Crystal Caverns mithril with a handle on the back. No other off-hand adds more armour, and the health and accuracy bonuses come from knowing exactly where every enemy will aim: at the enormous shield. Kessa tested it with her heaviest hammer. The hammer is being repaired.'),
  ('Naga Scale Buckler', 'armor', 'medium', 'off_hand', 5, '{"accuracy":14,"armor":10,"health":8}', NULL, 30, 160, 40,
    'A small round shield of naga leather stretched over petrified wood, light enough that you forget which arm it is on. No other off-hand adds more accuracy, and the armour and health bonuses cover the blows you could not be bothered to dodge. It smells of the Sunken Ruins. So will you.'),
  ('Spectral Grimoire', 'armor', 'light', 'off_hand', 5, '{"magicPower":6,"magicDefence":8,"health":6}', NULL, 30, 160, 40,
    'A book of spectral cloth whose pages turn by themselves, usually to the spell you need and occasionally to the one you deserve. No other off-hand adds more magic power, and its magic defence and health bonuses are generous for something that weighs nothing. Aldric Voss tried to catalogue it. He is now listed in the appendix.'),
  ('Golem Band', 'armor', NULL, 'ring', 4, '{"health":12}', NULL, 20, 120, 0,
    'A ring of crystal shards and cut stone from the golems of the Deep Mines, heavy enough that you notice it when you wave. It gives more health than any other ring and nothing else, because a golem has never needed anything else. Kessa approves of the focus.'),
  ('Windsong Necklace', 'armor', NULL, 'neck', 4, '{"dodge":3,"health":4}', NULL, 20, 120, 0,
    'Harpy feathers and windbloom on a mithril wire, strung so that they sing a moment before something hits you. The dodge and health bonuses come from learning to listen. It only knows one tune, and you will be humming it within the week.'),
  ('Clover Pendant', 'armor', NULL, 'neck', 4, '{"luck":5,"health":8}', NULL, 20, 120, 0,
    'A four-leaf clover cut from jade and hung between two pixie wings. No other necklace brings more luck, and the health bonus suggests that luck also covers falling masonry. Bram Holloway insists the design is traditional. The pixies insist that the wings are theirs.')
) AS "new" (
  "name", "item_type", "weight_class", "slot", "tier", "base_stats", "required_skill", "required_level",
  "max_durability", "sell_price", "flavor_text"
)
WHERE NOT EXISTS (
  SELECT 1 FROM "item_templates" AS "old"
  WHERE "old"."name" = "new"."name" AND "old"."season_id" IS NULL
);

-- Everybody can craft the first six. The recipes of the jewellery come from families of monsters and bind what they make.
INSERT INTO "crafting_recipes" (
  "id", "skill_type", "required_level", "result_template_id", "is_advanced", "soulbound", "mob_family_id", "turn_cost",
  "xp_reward", "materials"
)
SELECT
  gen_random_uuid()::text, "new"."skill_type", "new"."required_level", "result"."id", "new"."family_name" IS NOT NULL,
  "new"."family_name" IS NOT NULL, "family"."id", "new"."turn_cost", "new"."xp_reward", "needed"."materials"
FROM (VALUES
  ('Ancient Staff', 'weaponsmithing', 30, 70, 110, NULL, '{"Petrified Plank":6,"Naga Pearl":2}'),
  ('Fae Orb', 'tailoring', 12, 30, 45, NULL, '{"Fae Fabric":3,"Sprite Dust":3}'),
  ('Cursed Grimoire', 'tailoring', 20, 45, 70, NULL, '{"Cursed Fabric":3,"Wraith Essence":2}'),
  ('Mithril Bulwark', 'armorsmithing', 30, 70, 110, NULL, '{"Mithril Ingot":4,"Petrified Plank":1}'),
  ('Naga Scale Buckler', 'leatherworking', 30, 70, 110, NULL, '{"Naga Leather":3,"Petrified Plank":1}'),
  ('Spectral Grimoire', 'tailoring', 30, 70, 110, NULL, '{"Spectral Fabric":3,"Eldritch Fragment":2}'),
  ('Golem Band', 'jewelcrafting', 20, 55, 85, 'Golems', '{"Crystal Shard":8,"Cut Stone":4,"Dark Iron Ingot":3}'),
  ('Windsong Necklace', 'jewelcrafting', 20, 55, 85, 'Harpies', '{"Harpy Feather":8,"Windbloom":4,"Mithril Ingot":3}'),
  ('Clover Pendant', 'jewelcrafting', 20, 55, 85, 'Fae', '{"Pixie Wing":8,"Cut Jade":3,"Mithril Ingot":3}')
) AS "new" ("item_name", "skill_type", "required_level", "turn_cost", "xp_reward", "family_name", "materials")
JOIN "item_templates" AS "result" ON "result"."name" = "new"."item_name" AND "result"."season_id" IS NULL
LEFT JOIN "mob_families" AS "family" ON "family"."name" = "new"."family_name"
-- A database without the materials isn't seeded yet, and the seed will bring these recipes.
JOIN LATERAL (
  SELECT jsonb_agg(
    jsonb_build_object('templateId', "item"."id", 'quantity', "material"."quantity"::int) ORDER BY "material"."position"
  ) AS "materials"
  FROM json_each_text("new"."materials"::json) WITH ORDINALITY AS "material" ("name", "quantity", "position")
  JOIN "item_templates" AS "item" ON "item"."name" = "material"."name" AND "item"."season_id" IS NULL
) AS "needed" ON "needed"."materials" IS NOT NULL
WHERE NOT EXISTS (
  SELECT 1 FROM "crafting_recipes" AS "old" WHERE "old"."result_template_id" = "result"."id"
);

-- Ordinary mobs from level 12 on can drop an off-hand too, in 0.08% of the fights like each of their other five pieces.
INSERT INTO "drop_tables" ("id", "mob_template_id", "item_template_id", "drop_chance", "min_quantity", "max_quantity")
SELECT gen_random_uuid()::text, "mob"."id", "item"."id", 0.0008, 1, 1
FROM (VALUES
  ('Bandit Lieutenant', 13, 'Fae Orb'),
  ('Burrower', 13, 'Fae Orb'),
  ('Dryad', 13, 'Fae Orb'),
  ('Goblin Foreman', 13, 'Fae Orb'),
  ('Harpy Windcaller', 13, 'Fae Orb'),
  ('Warg', 13, 'Fae Orb'),
  ('Ancient Treant', 14, 'Fae Orb'),
  ('Fae Knight', 14, 'Fae Orb'),
  ('Iron Golem', 14, 'Fae Orb'),
  ('Bandit Warlord', 16, 'Fae Orb'),
  ('Goblin Chieftain', 16, 'Fae Orb'),
  ('Harpy Matriarch', 16, 'Fae Orb'),
  ('Pack Alpha', 16, 'Fae Orb'),
  ('Crystal Golem', 17, 'Fae Orb'),
  ('Fae Queen', 17, 'Fae Orb'),
  ('Treant Patriarch', 17, 'Fae Orb'),
  ('Tunnel Wyrm', 17, 'Fae Orb'),
  ('Bog Toad', 18, 'Fae Orb'),
  ('Cursed Villager', 18, 'Fae Orb'),
  ('Goblin Gem Hunter', 18, 'Fae Orb'),
  ('Hag Servant', 18, 'Fae Orb'),
  ('Skeleton', 18, 'Fae Orb'),
  ('Zombie', 18, 'Fae Orb'),
  ('Crystal Golem', 19, 'Fae Orb'),
  ('Crystal Wisp', 19, 'Fae Orb'),
  ('Gem Construct', 19, 'Fae Orb'),
  ('Goblin Tunneler', 19, 'Fae Orb'),
  ('Marsh Crawler', 19, 'Fae Orb'),
  ('Shard Elemental', 19, 'Fae Orb'),
  ('Wraith', 22, 'Cursed Grimoire'),
  ('Bog Witch', 23, 'Cursed Grimoire'),
  ('Goblin Artificer', 23, 'Cursed Grimoire'),
  ('Storm Crystal', 23, 'Cursed Grimoire'),
  ('Swamp Hydra', 23, 'Cursed Grimoire'),
  ('Diamond Golem', 24, 'Cursed Grimoire'),
  ('Death Knight', 26, 'Cursed Grimoire'),
  ('Ancient Crocodile', 27, 'Cursed Grimoire'),
  ('Coven Mother', 27, 'Cursed Grimoire'),
  ('Crystal Titan', 27, 'Cursed Grimoire'),
  ('Goblin King', 27, 'Cursed Grimoire'),
  ('Drowned Sailor', 28, 'Cursed Grimoire'),
  ('Golem Overlord', 28, 'Cursed Grimoire'),
  ('Marsh Viper', 28, 'Cursed Grimoire'),
  ('Ooze', 28, 'Cursed Grimoire'),
  ('Sea Snake', 28, 'Cursed Grimoire'),
  ('Skeletal Knight', 29, 'Cursed Grimoire'),
  ('Tentacle Horror', 29, 'Cursed Grimoire'),
  ('Flesh Golem', 32, 'Mithril Bulwark'),
  ('Naga Warrior', 32, 'Naga Scale Buckler'),
  ('Spectral Captain', 32, 'Spectral Grimoire'),
  ('Eldritch Abomination', 36, 'Mithril Bulwark'),
  ('Lich', 36, 'Naga Scale Buckler'),
  ('Naga Queen', 36, 'Spectral Grimoire')
) AS "new" ("mob_name", "level", "item_name")
JOIN "mob_templates" AS "mob"
  ON "mob"."name" = "new"."mob_name" AND "mob"."level" = "new"."level" AND NOT "mob"."is_expedition_mob"
JOIN "item_templates" AS "item"
  ON "item"."name" = "new"."item_name" AND "item"."season_id" IS NOT DISTINCT FROM "mob"."season_id"
WHERE NOT EXISTS (
  SELECT 1 FROM "drop_tables" AS "old" WHERE "old"."mob_template_id" = "mob"."id" AND "old"."item_template_id" = "item"."id"
);

-- The Ancient Staff takes turns with the other two weapons of its tier, so four mobs drop another weapon than before.
UPDATE "drop_tables" AS "drop"
SET "item_template_id" = "item"."id"
FROM (VALUES
  ('Flesh Golem', 32, 'Ancient Bow', 'Mithril Blade'),
  ('Naga Warrior', 32, 'Mithril Blade', 'Ancient Bow'),
  ('Spectral Captain', 32, 'Ancient Bow', 'Ancient Staff'),
  ('Naga Queen', 36, 'Mithril Blade', 'Ancient Staff')
) AS "new" ("mob_name", "level", "old_name", "item_name")
JOIN "mob_templates" AS "mob"
  ON "mob"."name" = "new"."mob_name" AND "mob"."level" = "new"."level" AND NOT "mob"."is_expedition_mob"
JOIN "item_templates" AS "old_item"
  ON "old_item"."name" = "new"."old_name" AND "old_item"."season_id" IS NOT DISTINCT FROM "mob"."season_id"
JOIN "item_templates" AS "item"
  ON "item"."name" = "new"."item_name" AND "item"."season_id" IS NOT DISTINCT FROM "mob"."season_id"
WHERE "drop"."mob_template_id" = "mob"."id" AND "drop"."item_template_id" = "old_item"."id";

-- What two and three pieces of the same jewellery set add to the stats of the gear. The sets are in jewellerySets.ts.
INSERT INTO "game_numbers" ("key", "value", "lowest", "highest", "whole", "note")
VALUES
  ('JEWELLERY_SET_CONSTANTS.MIGHT_SMALL_BONUS', 0, 0, 100, true,
    'Attack, Ranged Power and Magic Power for two pieces of the Might set'),
  ('JEWELLERY_SET_CONSTANTS.MIGHT_BIG_BONUS', 0, 0, 100, true,
    'Attack, Ranged Power and Magic Power for three pieces of the Might set, instead of the bonus for two'),
  ('JEWELLERY_SET_CONSTANTS.STONE_SMALL_BONUS', 0, 0, 100, true,
    'Health for two pieces of the Stone set'),
  ('JEWELLERY_SET_CONSTANTS.STONE_BIG_BONUS', 0, 0, 100, true,
    'Health for three pieces of the Stone set, instead of the bonus for two'),
  ('JEWELLERY_SET_CONSTANTS.WIND_SMALL_BONUS', 0, 0, 100, true,
    'Dodge for two pieces of the Wind set'),
  ('JEWELLERY_SET_CONSTANTS.WIND_BIG_BONUS', 0, 0, 100, true,
    'Dodge for three pieces of the Wind set, instead of the bonus for two'),
  ('JEWELLERY_SET_CONSTANTS.FORTUNE_SMALL_BONUS', 0, 0, 100, true,
    'Luck for two pieces of the Fortune set'),
  ('JEWELLERY_SET_CONSTANTS.FORTUNE_BIG_BONUS', 0, 0, 100, true,
    'Luck for three pieces of the Fortune set, instead of the bonus for two')
ON CONFLICT ("key") DO NOTHING;

-- At 0 there are no sets. This turns them on.
UPDATE "game_numbers" AS "number"
SET "value" = "new"."value"
FROM (VALUES
  ('JEWELLERY_SET_CONSTANTS.MIGHT_SMALL_BONUS', 0, 2),
  ('JEWELLERY_SET_CONSTANTS.MIGHT_BIG_BONUS', 0, 6),
  ('JEWELLERY_SET_CONSTANTS.STONE_SMALL_BONUS', 0, 6),
  ('JEWELLERY_SET_CONSTANTS.STONE_BIG_BONUS', 0, 20),
  ('JEWELLERY_SET_CONSTANTS.WIND_SMALL_BONUS', 0, 1),
  ('JEWELLERY_SET_CONSTANTS.WIND_BIG_BONUS', 0, 4),
  ('JEWELLERY_SET_CONSTANTS.FORTUNE_SMALL_BONUS', 0, 2),
  ('JEWELLERY_SET_CONSTANTS.FORTUNE_BIG_BONUS', 0, 8)
) AS "new" ("key", "old_value", "value")
WHERE "number"."key" = "new"."key" AND "number"."value" = "new"."old_value";
