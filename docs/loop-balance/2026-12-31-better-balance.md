# Better Balance

A review of the whole game before it goes online again: combat styles, loot, roads and expeditions. All numbers come from simulations with the game engine: 1,000 arena fights for each pair of heroes, 500 expeditions for each party and theme, and 120 fighters who played from level 1 to 46.

## Problems

| Area | Problem |
|---|---|
| Arena | Mages won up to 83% of their fights. Ordinary heavy and medium armor had no magic defence, and a mage could wear heavy armor without any drawback |
| Loot | Ordinary mobs never dropped gear. From level 30 on, fighters found nothing better than what they wore |
| Roads | Only 22% of the walks from the Haunted Marsh to the Sunken Ruins arrived (see also issue #7 in the tracker) |
| Expeditions | Tier 1 was open from level 10. But even at level 15, five players with a plan won only 0 to 69% of them, depending on the theme |
| Expedition sets | The Sharpshooter set had no armor and no dodge. From level 30 on, a hero with it won only 7 to 24% against the best heroes without a set |

## Changes

### Numbers in `game_numbers`

| Number | Before | Now |
|---|---|---|
| Attribute points that armor asks for, for each required level | 0 | 0.75 |
| Attribute points that weapons ask for, for each required level | 0 | 0.5 |
| Ambush chance on roads, per turn | 4% | 3% |
| Level for tier 1 expeditions | 10 | 15 |

Heavy armor and melee weapons ask for strength, medium armor and bows for dexterity, light armor and staffs for intelligence. So heavy armor of level 30 needs 22 strength. A mage can still wear it, but then has fewer points for magic and health.

### Armor

These are the changes of the chest pieces. The other slots have their usual share of the chest's stats: legs 90%, head 80%, boots 60%, gloves and belt 50%. Rare pieces gained the same share of the change.

| Tier | Heavy | Medium | Light |
|---|---|---|---|
| 2 | +6 magic defence, +5 health | +1 magic defence | +4 magic defence, −1 dodge |
| 3 | +6 magic defence, +3 health | +2 magic defence, +2 health, −1 dodge | +1 magic defence, −2 dodge |
| 4 | +6 magic defence | +3 magic defence | +1 health, −1 dodge |
| 5 | +8 magic defence | +2 armor, +3 magic defence, +3 health | +2 health |

### Weapons

| Bow (ranged power) | Before | Now | Staff (magic power) | Before | Now |
|---|---|---|---|---|---|
| Willow Warbow | 12 | 15 | Spirit Staff | 24 | 20 |
| Harpy Talon Bow | 14 | 17 | Crystal Staff | 26 | 28 |
| Bogwood Longbow | 19 | 27 | Witch's Sceptre | 32 | 30 |
| Wraith Bow | 22 | 30 | Lich Staff | 38 | 32 |
| Ancient Bow | 27 | 35 | | | |

### Expedition sets

Again the chest pieces, and the other pieces have their share.

| Set | Before | Now |
|---|---|---|
| Vanguard | 18 armor, 50 health | 23 armor, 7 magic defence, 8 health |
| Sharpshooter | 12 accuracy, 5% critical chance, 8% critical damage | 18 armor, 5 dodge, 4 magic defence, 3 accuracy, 4% critical chance |
| Arcanist | 16 magic defence, 10 magic power | 7 armor, 3 dodge, 16 magic defence, 5 magic power |

### Mobs and drops

- Every ordinary mob can drop five pieces of gear: heavy, medium and light armor, a weapon and jewelry. Each is of the best tier that the mob's own level allows and has a chance of 0.08% per win. Gear with an advanced or soulbound recipe isn't among them.
- Ordinary mobs from level 20 on have 10% more health and deal 25% more damage, because fighters have better gear now.
- Expedition mobs are weaker in three of the four tier 1 themes. The Spider Nest has 70% of its health and 90% of its damage, the Wolf Pack 85% of its health and the Bandit Camp 75% of its health. The Corrupted Grove stays as it was.

## Results

### Arena

Each cell shows how many of its fights the best hero of a style wins against the best heroes of all three styles, in percent: melee/ranged/magic. All of them wear the armor of their own style. A fair result is 50/50/50. The arrow leads from the old values to the new ones. Talents begin at level 16 of a skill.

| Level | Light Attack, ordinary gear | Talents, ordinary gear | Light Attack, also rare gear | Talents, also rare gear |
|---:|---|---|---|---|
| 10 | 34/35/82 → 49/45/57 | 36/46/69 → 55/50/45 | 25/44/82 → 36/50/65 | 29/46/74 → 43/55/51 |
| 12 | 27/41/83 → 42/45/62 | 31/44/74 → 49/52/49 | 29/40/81 → 38/49/63 | 27/50/73 → 45/55/51 |
| 15 | 28/41/82 → 48/44/58 | 32/46/73 → 52/51/47 | 29/40/81 → 44/50/57 | 30/47/73 → 50/54/46 |
| 18 | 32/43/75 → 61/48/41 | 41/52/58 → 60/52/36 | 24/44/81 → 55/43/54 | 26/49/74 → 57/49/44 |
| 20 | 35/44/73 → 49/50/51 | 41/51/59 → 52/55/44 | 31/38/81 → 45/45/60 | 36/45/70 → 48/51/49 |
| 25 | 43/34/74 → 54/51/46 | 41/47/63 → 54/55/40 | 36/33/81 → 47/45/59 | 37/40/72 → 51/50/48 |
| 30 | 37/39/75 → 43/54/53 | 40/47/64 → 48/56/44 | 33/37/80 → 41/53/56 | 34/44/72 → 46/56/47 |
| 40 | 40/34/77 → 49/51/49 | 42/43/64 → 53/55/43 | 38/31/80 → 48/49/53 | 39/39/71 → 52/53/45 |
| 50 | 45/28/76 → 55/47/49 | 47/39/63 → 56/52/42 | 44/25/81 → 51/46/52 | 45/34/70 → 54/51/45 |
| 60 | 46/27/76 → 56/46/48 | 49/38/63 → 57/51/42 | 46/24/80 → 55/44/52 | 47/34/70 → 57/50/42 |

With the old values, melee fighters below level 40 did better in medium or light armor, with up to 60% of the wins. Now the armor of another style only helps mages from level 50 on: at level 60 they win 57% in heavy armor with Light Attack, and 48 to 52% in light armor. Nobody wins more than 57% that way.

From level 30 on, a hero with a whole expedition set wins 62 to 81% against the best heroes of all three styles without one. If everybody wears a set, each style wins 43 to 57%.

### Expeditions

Wins in percent for three ways to play: fixed roles with a healer / a plan with a healer / a plan without a healer. With a plan everybody hits the most dangerous mob, defends against announced attacks and drinks a potion in time.

| Theme | Five of level 15 | Five of level 20 | Eight of level 15 | Five of level 15 in expedition sets |
|---|---|---|---|---|
| Wolf Pack | 0/40/9 → 17/94/80 | 75/100/100 → 91/100/100 | 74/100/100 → 99/100/100 | 39/100/100 → 90/100/100 |
| Spider Nest | 0/0/0 → 0/93/93 | 0/84/75 → 72/100/100 | 0/94/95 → 90/100/100 | 0/95/89 → 70/100/100 |
| Bandit Camp | 1/12/6 → 47/87/70 | 86/98/96 → 100/100/100 | 99/100/100 → 100/100/100 | 47/100/99 → 99/100/100 |
| Corrupted Grove | 0/39/69 → 0/99/98 | 20/100/100 → 53/100/100 | 52/100/100 → 93/100/100 | 22/100/100 → 42/100/100 |

So five players of level 15 need a plan. Eight players, level 20 or expedition sets win 70 to 100% without one too. Only the Corrupted Grove stays hard for five players without a plan: 53% at level 20, and 42% in expedition sets.

### A fighter from level 1 to 46

120 fighters with 45 minutes of attention a day:

| Levels | Health lost in a fight | Fights lost | Gear a day | Better gear a day | Encounter sites cleared |
|---|---|---|---|---|---|
| 1 to 9 | 20 → 19% | 5.3 → 5.0% | 2.2 → 3.7 | 0.65 → 0.99 | 32 → 33% |
| 10 to 19 | 16 → 20% | 2.8 → 5.3% | 1.8 → 3.0 | 0.20 → 0.34 | 24 → 20% |
| 20 to 29 | 9 → 11% | 0.3 → 0.6% | 1.8 → 3.3 | 0.06 → 0.36 | 35 → 30% |
| 30 to 39 | 8 → 7% | 0.2 → 0.1% | 1.7 → 3.3 | 0.00 → 0.33 | 38 → 34% |
| 40 to 45 | 7 → 5% | 0.1 → 0.0% | 1.6 → 3.0 | 0.00 → 0.22 | 42 → 40% |

They reach level 10, 20, 30 and 40 after 3.0, 11.1, 23.8 and 41.4 days, before it was 3.0, 10.9, 23.6 and 41.2. 38% of the walks to the Sunken Ruins arrive now.

## Decisions

- **Heavy armor gets more magic defence than medium armor.** The design of 2026-02-09 gives heavy armor only a low one. But medium armor also has dodge, which helps against every kind of attack, and heavy armor has none. In a trial with the same magic defence for both, mages won up to 69% again with Light Attack, and melee fighters only 33 to 46%.
- **The highest possible dodge doesn't rise.** A test in `items.test.ts` keeps the best dodge gear beatable. The best pieces of all slots had 38 dodge together, and now they have 37. That is why the best light armor got health and not more dodge. Two expedition sets have dodge now, but no piece has more of it than the best other gear for its slot.
- **Roads keep their ambushes (issue #7).** In March the 4% stayed as intentional friction. 3% is still friction, but more walks arrive.
- **No rare gear from ordinary mobs.** It still comes from bosses, hidden caches and advanced recipes.
- **The bonuses for two and four pieces only count in expeditions**, as the design of 2026-03-07 says. The stats of the pieces count everywhere.
- **The constants in `gameConstants.ts` keep the old numbers.** They only count when `game_numbers` has no usable row, and then all servers of one database have to agree.

## Limits

- Simulated players have simple habits. These are good starting values, not the last word.
- The arena numbers are for heroes of the same level whose gear has no random bonuses.
- At level 10 mages with rare gear still win 65% with Light Attack. At level 18 they win only 36 to 41% in ordinary gear, because swords and bows have an ordinary weapon of tier 5 and staffs have none.
- Between level 10 and 19 fighters lose more fights than before (5.3% instead of 2.8%). Without the points that gear asks for, it would be 3.9%.
- Below level 30 a whole expedition set is much stronger: a hero with one wins 70 to 100% against the best heroes without one. It costs 420 tokens. A won expedition gives 86, and a player can finish one a week. So the first owners are above level 30.
- The fighters of the last table don't gather or craft. Players who do have less skill with weapons at the same level.
- The simulations are not part of this repository.

## Changing It Again

- The numbers in `game_numbers` can change at any time. All servers follow within ten seconds.
- Stats, mobs and drops need a new migration together with the seed. `balance.test.ts` compares both. For gear that somebody already wears, new stats can take ten minutes, because Redis keeps the sum that long.
