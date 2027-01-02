# Endless Dungeon

Every week has one dungeon, the same for everybody. Its floors get harder without end. After each floor the player takes one
of three bonuses or leaves with the loot. A defeat costs half of it. A ranking shows who has been deepest this week.

The TypeScript server, Rattle and Blood share the database, so a player can clear one floor on one of them and the next on
another. This page says what all three have to do alike. The numbers are in `DUNGEON_CONSTANTS` and `DUNGEON_BONUSES`
(`packages/shared/src/constants/gameConstants.ts`). Every rule that works something out has examples in
`packages/game-engine/src/dungeon/dungeonExamples.json`, and each server tests itself against that file.

| Part | TypeScript |
| --- | --- |
| Rules | `packages/game-engine/src/dungeon/` |
| Service | `apps/api/src/services/dungeon/` (`floors`, `loot`, `ranking`, `run`, `fight`, `visit`) |
| Routes | `apps/api/src/routes/dungeon.ts` |
| Types of the answers | `packages/shared/src/types/dungeon.types.ts` |
| Website, the same for all three | `apps/web/src/components/dungeon/`, `apps/web/src/components/screens/Dungeon.tsx` |

The website says that the dungeon is closed if a server answers `GET /dungeon` with 404 and `NOT_FOUND`, as one without the dungeon
does. Rattle and Blood have had it since 2 January 2027.

## A run

| State | Where the player is | What they can do |
| --- | --- | --- |
| `ready` | before floor `floor` | `fight` (the template plays), `start` (by hand), `leave` |
| `fighting` | in a fight by hand on floor `floor` | `round`, `fight` (the template plays the rest), `leave` (costs like a defeat) |
| `choosing` | behind floor `floor`, which is cleared | `bonus`, `leave` |

- A player has one run at a time and as many in a week as they like. It keeps the week and the player's level of the moment
  they came in. A run that goes on after Monday stays in the old dungeon and counts for the old week.
- Everybody comes in rested. HP, stamina and mana of a run are its own. Nothing changes those outside, and nobody is knocked
  out. While a run waits, the player can do anything else.
- Coming in and beginning a fight ask for what every activity asks for: not recovering and not over-encumbered. Rounds,
  bonuses and leaving don't.
- The stored values can come from a server with another maximum, so every server limits them to its own maximum.
- A bonus leads to the next floor: `floor` goes up by one, the state is `ready`.

## Tables

All three are new. Nothing was added to an existing table, because Rattle and Blood refuse to start with a changed one.

`dungeon_floors`: what waits on a floor of a week. Key `week`, `floor`.

- `week` is the Monday as `2026-12-28`, as in the weekly rankings.
- `mobs`: `[{"slot": 0, "mobTemplateId": "…", "role": "trash", "prefix": "tough"}]`. `role` is `trash`, `elite` or `mini_boss`,
  `prefix` can be `null`.
- `bonus_offer`: `["keen_edge", "mending", "safe_bag"]`, always one of the kind might, one of guard, one of fortune.

`dungeon_runs`: the run of a player. Key `id`, which the database gives out. `player_id` is unique.

- `bonuses`: ids in the order in which they were taken, repeated if taken twice. `loot`: `[{"itemTemplateId": "…", "quantity": 3}]`,
  one entry per item.
- `fight`: `null`, or a fight by hand between two rounds. TypeScript keeps it in a form of its own, Rattle and Blood share another.
  `server` names the form: `typescript` or `rattle`. A server that doesn't know it shows the run without the fight, refuses `round`
  and `fight` with `DUNGEON_FIGHT_ELSEWHERE`, and lets the player `leave`. The same happens to a fight that an older version of the
  server has saved, if the new one can't play it any more. TypeScript gives such a form a new name.
- `step` goes up by one with every change. A change or the end of a run names the run and the step that it has read
  (`… WHERE id = $1 AND step = $2`). If no row matches, another request was faster: `DUNGEON_CHANGED`, and nothing is saved.
  The player is locked first, as everywhere. Rattle and Blood read the run only after that, so there `player_id` names it as well.

`dungeon_records`: the deepest floor that a player has cleared in a week, and when. Key `week`, `player_id`.

## A floor

The first player who gets to a floor rolls it, on whatever server. It is inserted with `ON CONFLICT DO NOTHING` and read again,
so two who get there together meet the same one. To see the next floor is enough, so it exists before anybody fights on it.

1. One family, each with the same chance, of those that have an ordinary monster. Only monsters of the permanent realm count
   (`mob_templates.season_id IS NULL`), and only the roles `trash`, `elite` and `mini_boss` of `mob_family_members`. `boss` is the
   older name of `mini_boss`, which the live database still uses.
2. Every 10th floor has a mini-boss, every other 5th an elite. Those have 1 or 2 ordinary monsters in front, other floors 2 to 4.
   The leader has the last slot. A family without one sends an ordinary monster, with the role of a leader.
3. Each monster is picked from the family with equal chances, and rolls a prefix like any other.
4. One bonus of each kind, with equal chances.

The same dice roll the same floor on every server: first the family, then the number of ordinary monsters, each monster, the prefix
of each, and the three bonuses. Families and their members are read in the order of their ids.

## The monsters

Each monster of the floor goes through four steps:

1. The prefix, as everywhere.
2. To the level of the player and the strength of the floor (`scaleDungeonMob`), in whole numbers, rounded down:
   `value × curve(mob level of the player) × percent / (curve(own level) × divisor)`. `curve` is `base + perLevel × level`.
   - There is one curve for HP, damage and XP each. Magic defence follows the one for defence, evasion the one for accuracy.
   - The mob level is that of the player, above 30 only half as fast.
   - `percent` is the strength of the floor for HP and damage, 60 for XP, 100 for the rest.
   - `divisor` takes out what a named elite or mini-boss has by itself. It depends on the role in `mob_family_members`, the first
     by name if there are several, with `boss` as `mini_boss`. Ordinary monsters have 100. Accuracy and evasion always have 100.
   - HP, accuracy, damage and XP stay at 1 or more, defence, magic defence and evasion at 0 or more. The highest damage is never
     below the lowest.
3. The role on this floor, as in a room of an encounter site. It changes every value.
4. The moves of that role, as in a room.

Events of a zone don't count here. The player's buffs from the shop don't either. Guild bonuses do, as in a room.

The product can be larger than 32 bits. HP and damage grow with the square of the floor: level 30 meets ordinary monsters with
about 380 HP on floor 30 and 830 on floor 50, and mini-bosses with 2.4 times as much.

## The fight

It is the fight of a room in an encounter site, with the same rounds, splash, potions and [announced attacks](announced-attacks.md),
and after 100 rounds the monsters have won, by hand too. So each monster starts at a random one of its moves, which takes one random
number for each, in the order of the floor and before anything else is rolled. That start and what the monsters announce for the first
round are saved with the fight.

The rounds know nothing about the bonuses. Those change the player's values before the fight begins, after the bonuses of the guild
(`applyDungeonBonuses`). The same effect of several bonuses is added up first (`sumDungeonBonus`). A bonus that is taken again adds half
of what it added the time before: all of it, then 1/2, 1/4, 1/8 and so on. These sums are not rounded. What works at once always works in
full.

| Effect | What it changes |
| --- | --- |
| `damagePercent`, and `leaderDamagePercent` on floors with an elite or a mini-boss | lowest and highest damage, rounded to the nearest whole number with halves up |
| `defencePercent` | defence and magic defence, rounded the same way |
| `maxHpPercent` | maximum HP, rounded the same way. What it adds is filled when the bonus is taken. |
| `critChancePoints`, `critDamagePoints` | percentage points on top |
| `regenPercent` | stamina and mana that come back each round, not rounded |
| `avoidPercent` | `dodge` goes up by this percentage of `curve(mob level)` for accuracy, rounded down |
| `restHpPercent` | percentage points more HP in the rest after each floor |
| `healPercent`, `refillPercent` | at once, when the bonus is taken: HP, or stamina and mana, by this part of the (new) maximum |
| `lootPercent`, `safeLootPoints` | see [Loot](#loot) |

- It costs the price of a fight for each monster. `start` takes it at once, `fight` from the state `ready` with its result.
  `round` and `fight` from the state `fighting` cost nothing.
- `round` plays the next move of the template, or `action`, one of the moves that the player has learned. `targetMobSlot` picks
  the target. A move or a target of the player's own makes the whole floor one that was fought by hand. So does another
  template than in the round before, but not before the first round. Two templates are the same if their steps and reactions
  are, whatever their ids.
  A move by hand takes the place of a step, and the template goes on after it.
- The template, the moves and the potions are read again for every round. All else stays as it was at the beginning.
- Potions leave the backpack with the rounds that used them. Worn gear loses durability at the end, also after a defeat and if the
  player leaves. Only a player who leaves on another server than the one that has the fight keeps it as it was.
- The player can have beaten the last monster with their last breath: then the floor is cleared, and the rest brings them back.

A cleared floor:

- pays the XP of all its monsters, split over the skills as after a room, and counts for quests as after a room. It does not
  count for achievements or the bestiary.
- writes the record of the week, if it is deeper than before.
- rolls its finds into the loot of the run.
- gives a rest: 15% of maximum HP, 50% of maximum stamina and mana, each part rounded to the nearest whole number
  (`restAfterDungeonFloor`). Fractions of stamina and mana are dropped before.
- leads to the state `choosing`.

## Loot

Every monster of a cleared floor drops from its own entries in `drop_tables`, as it does elsewhere. How often (`rollDungeonDrops`):

`DROPS[role] × (1 + (floor - 1) / 5) × (1 + lootPercent / 100)`, times `1.5` if the template has won alone. `DROPS` is 1, for an elite
2 and for a mini-boss 3, by the role on this floor. The fraction is the chance of one more.

Each drop is one entry of the monster, picked by its chance, in the quantity of that entry, at least one.

- The monsters are those of the permanent realm. A player of a season gets the item of the same name from their own realm
  (`item_templates.season_id`). An entry without one doesn't count. The statement is in `apps/api/src/services/dungeon/loot.ts`.
- Here too the order of the dice is fixed: one monster after the other, as they stand on the floor. Each takes one die for the
  fraction, even if there is none, and then two for each drop: for the entry and for its quantity. The entries are read in the order of
  their ids.

Everything comes as a common item when the run ends. What has no room in the backpack waits as pending loot, as after a chest. It is
stored before the end of the run is saved, so that it can't get lost in between.
Leaving pays all of it. A defeat, or leaving in the middle of a fight, pays `100 - 50 + safeLootPoints` percent of each entry,
at most all of it, rounded to the nearest whole number with halves up.

## The ranking

The 20 deepest of a week in the player's own realm, and the player's own place. Of two with the same depth, the one who was there
first is ahead. The record of a run counts for the week of the run.

Computer players don't really go down. Their depth and the moment when they get there follow from their id and the week:
4 floors plus half the product of two dice from 0 to 6, rounded down, and most of them are there early in the week. So of 90 computer
players the best is at floor 19 or 22 by Sunday, and the twentieth at floor 12. The statement is in
`apps/api/src/services/dungeon/ranking.ts`. All servers use it word for word, so that all show the same.

## Requests

All under `/api/v1/dungeon`. Everything but `GET /` needs a season that is still running.

| Request | Body | Answer |
| --- | --- | --- |
| `GET /` | | `DungeonOverview` |
| `POST /enter` | | `{ run }` |
| `POST /start` | | `{ run, turns }` |
| `POST /round` | `{ action?, targetMobSlot? }` | `DungeonFightResult`, `skillXpGrants`, `stateUpdates`, and `questProgress` if there is any |
| `POST /fight` | | the same, and `turns` if it has cost any |
| `POST /bonus` | `{ bonusId }` | `{ run }` |
| `POST /leave` | | `{ payout, stateUpdates }` |

- `rounds` have the form of an encounter site's `auto-resolve`, also by hand: `{ roundNumber, log, mobStates, playerState }` with every
  monster in `mobStates`, the fallen ones too.
- `mobs` and `initialMobs` have the form of `initialMobs` in `auto-resolve`.
- `telegraphs` of a fight, and of a `DungeonFightResult`, is what the monsters announce before the first round of the whole fight, in the
  form of an encounter site's `start-room`. What they announce later is in the `log` of the round before, as everywhere.
- `nextAction` is what the template does next, exactly as the round will play it: a reaction to what has been announced, or the next
  step. If that is a potion that is no use now (none left, potion sickness, nothing to cleanse), both ids name the move that replaces
  it. `intendedActionId` differs from `actionId` if the player defends because they are too tired for the move, or rooted.
- `potions` counts those in the backpack by kind, as in `{ "hp": 2 }`.
- Each entry of `loot` and `found` has the `name` and the `itemType` of its template. One whose template is gone is left out.

| Status | Code | When |
| --- | --- | --- |
| 400 | `BONUS_NOT_OFFERED` | the bonus exists, but not behind this floor |
| 400 | `UNKNOWN_ACTION` | the player has not learned this move |
| 404 | `NO_DUNGEON_RUN` | anything but `enter` without a run |
| 409 | `DUNGEON_RUN_EXISTS` | `enter` with a run |
| 409 | `DUNGEON_CHANGED` | the run is in another state, or another request was faster |
| 409 | `DUNGEON_FIGHT_ELSEWHERE` | the fight by hand belongs to another server |
| 503 | `DUNGEON_EMPTY` | no family has an ordinary monster |

## In the combat history

A fight that has ended writes one entry in `activity_logs` with the type `combat` and its turns. `result`:
`{ source: "dungeon_floor", siteName: "Endless Dungeon", zoneName: "Endless Dungeon", mobFamilyName, room: <floor>, outcome: "cleared"
or "defeated", mode: "auto" or "manual", roundsResolved, rounds, initialMobs, rewards: { xp, loot } }`. `mode` is `manual` if the floor
was fought by hand, `loot` what the floor gave.
