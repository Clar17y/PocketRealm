-- These monsters got new pictures, and their descriptions named other clothes and weapons.
UPDATE "mob_templates" AS "mob"
SET "flavor_appearance" = "new"."text"
FROM (VALUES
  ('Goblin', 'Small, green-skinned, and wiry, with pointed ears, yellow eyes, and a permanent expression of low-level hostility. Dressed in scraps of leather and stolen cloth, carrying a spiked club that was probably a table leg in a previous life.'),
  ('Goblin Warrior', 'Stockier than its kin, armoured in scavenged iron plates bolted onto a leather harness that does not fit and was never meant to. Carries a notched sword and an iron oven door that has been promoted to shield, both clearly looted and maintained with aggressive indifference.'),
  ('Woodland Bandit', 'Built like someone who felled trees for a living until it stopped paying: a ginger beard large enough to keep provisions in, a badger fur cap, and a checked shirt with the sleeves rolled up. Armed with a long felling axe that has seen better days but is maintained well enough to kill with. They look like someone who made a series of poor decisions and decided to commit to the last one.'),
  ('Bandit Scout', 'Lighter gear than the woodland bandit, built for speed: soft boots, a short green tunic that blends into the undergrowth, and a feathered cap that does not. Carries a leather sling for you and a brass horn for everyone else in the camp. Thin, quick, and difficult to pin down.'),
  ('Bandit Enforcer', 'Broad enough to be mistaken for a door, bald, and tattooed with blue waves from the neck down. Wears a black leather apron and swings a spiked iron ball on a chain that is less "weapon" and more "detached piece of infrastructure." Scarred knuckles. Patient eyes. The kind of person whose job description includes the phrase "and whatever else needs doing."'),
  ('Bandit Captain', 'Better armed and better dressed than anyone in a forest camp has a right to be. Wears a long dark blue coat with gold buttons and a wide black hat with a white feather, carries a slim rapier, and moves with the easy confidence of someone who has won more fights than they have lost. A jagged scar runs from jaw to temple, earned and never discussed.'),
  ('Highway Bandit', 'Dressed for a better class of robbery: a long grey riding coat, a three-cornered hat, and a black mask over the eyes that fools nobody. Carries a blunderbuss with a brass muzzle wide enough to make its point without being fired. Leaner and more weathered than their forest counterparts, shaped by wind, heat, and the long stretches of nothing between targets.'),
  ('Bandit Archer', 'Lighter gear than the highway bandit, built for range: a sleeveless ochre tunic, soft-soled boots that make no sound on sandstone, and a longbow taller than the person holding it. Positioned on the ridges above the trade routes, where the elevation turns accuracy into inevitability.'),
  ('Bandit Lieutenant', 'Better equipped than the rank and file: chain mail down to the knees, a yellow and black tabard that has been washed this month, and a halberd long enough to end most arguments before they arrive. A map case hangs from the belt, because the Lieutenant''s job is as much planning as fighting. The expression is calm, watchful, and entirely unimpressed by you.'),
  ('Hag Servant', 'Stooped under the iron cauldron strapped to its back, robed in layers of marsh-stained cloth, with a face obscured by a low hood. The brew in the cauldron glows faintly green and never seems to get less. Whether the hag servant is a person who became this or was always this is a question that Vesper has asked and the witches have not answered.'),
  ('Bog Witch', 'Bent, sharp-nosed, and dressed in the Witch Cloth that Vesper cannot identify: dark fabric that repels water, resists fire, and hums at frequencies that make nearby potions bubble. Her hat has been in the marsh long enough to grow moss, and the toad that lives on it watches you more closely than she does. The broom is not for sweeping.')
) AS "new" ("name", "text")
WHERE "mob"."name" = "new"."name";

UPDATE "mob_templates" AS "mob"
SET "flavor_behavior" = "new"."text"
FROM (VALUES
  ('Bandit Scout', 'Scouts are the eyes of the operation. They move through the Deep Forest alone, tracking targets, mapping patrol routes, and vanishing the instant they are spotted. In combat, they favour hit-and-run tactics: sling a stone, relocate, repeat. Chasing one is usually a mistake, because the chase tends to end at a place the scout chose in advance.'),
  ('Bandit Captain', 'The Captain runs the Deep Forest bandit operation from a fortified camp deep in tier 4 territory. In combat, they open with Rally (round 2), a barked command that visibly stiffens the resolve of any bandit within earshot and raises their attack for three rounds. On round 5, they close personally with Power Strike, a committed lunge designed to end the fight in one thrust.')
) AS "new" ("name", "text")
WHERE "mob"."name" = "new"."name";

UPDATE "mob_templates" AS "mob"
SET "flavor_lore" = "new"."text"
FROM (VALUES
  ('Bandit Enforcer', 'Enforcers are career bandits, the ones who stayed long enough to earn rank and scars in roughly equal measure. They answer directly to the Captain and serve as the backbone of the operation. Kessa Ironweld once remarked that she respected their chain work, if nothing else about them. She did not say it loudly enough for them to hear.'),
  ('Goblin Archer', 'The goblins learned archery from watching Millbrook''s hunters, which means their technique is stolen, improvised, and exactly as effective as it needs to be. Kessa Ironweld once examined a goblin shortbow and declared it "an insult to the concept of tensile strength." It still puts arrows where they are aimed.')
) AS "new" ("name", "text")
WHERE "mob"."name" = "new"."name";
