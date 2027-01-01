# Announced Attacks

Every monster in camps, ambushes, training and the Endless Dungeon shows its strong attack one round ahead. Counter or Ward against it
also costs the monster its next move. A combat template can react to what is announced, and each of its steps can choose whom to hit.
A floor of the dungeon is a room here: what this page says about rooms is true for both.

The TypeScript server, Rattle and Blood share the database, so a template saved on one of them plays on all three. This page says
what they have to do alike. What the rules mean for players is in `../business-rules.md` ("Combat Templates", "Announced Attacks").

Every rule has examples in `apps/api/src/services/announcedAttacksExamples.json`, and each server tests itself against that file.

| Part | TypeScript |
| --- | --- |
| Moves of a monster in a room | `apps/api/src/services/encounterSiteMobRoleService.ts` |
| Moves of a monster in a single fight (ambush, training) | `packages/game-engine/src/combat/mobTemplateConverter.ts` |
| Announcements and Staggered | `raidMobPhase.ts` (rooms), `templateCombatEngine.ts` (single fights), both in `packages/game-engine/src/combat/` |
| Reactions, conditions, targets | `actionResolver.ts`, `conditionEvaluator.ts`, `enemyView.ts` in the same folder |
| Saving templates | `apps/api/src/services/combatTemplateService.ts`, `apps/api/src/routes/templates.ts` |
| Numbers | `ROLE_ACTION_MULTIPLIERS`, `COMBAT_ACTION_CONSTANTS.MAX_REACTIONS` in `packages/shared/src/constants/gameConstants.ts` |

## The moves of a monster in a room

It repeats these moves. **Bold** ones are announced. The names of the setups, specials and spikes depend on the family, as before.

| Role | Moves |
| --- | --- |
| `trash`, physical | `trash_attack`, `trash_attack`, **`trash_heavy_blow`** |
| `trash`, magic | `trash_magic_attack`, `trash_magic_attack`, **`trash_magic_burst`** |
| `elite` | setup, normal attack, **spike**, normal attack |
| `mini_boss` | normal attack, **special**, setup, normal attack, **finisher** |

- The light attacks are `boss_physical_attack` and `boss_magic_attack` with 0.7 times the damage, and keep their names (Attack,
  Magic Attack). Heavy Blow and Magic Burst are the same with 1.6 times the damage. All four can be dodged like those. Three moves
  together do as much damage as three normal attacks.
- At the beginning of a fight each monster gets a random start: `floor(random × number of moves)`, for a mini-boss
  `floor(random × 4)`, so that its finisher never comes first. That is one random number for each monster, in the order of the
  room, before anything else is rolled. Then the moves go round from there. The start belongs to the fight and is saved with it.

## The moves of a monster in a single fight

1. Its spells keep their rounds (`spellPattern` and the spell of its prefix). The pattern is as long as the latest round of a spell,
   at least 1. Every other round has an attack.
2. The pattern is written down three times. Every three attacks in a row count as a group. Damage spells are attacks, other spells
   are not.
3. In each group one attack is strong and announced: the first damage spell in it, or else the last attack. The other two are light.
4. The start is `floor(random × 3)`: the first, second or third move of this list. The number is rolled before the initiative.

| Move | Light | Strong, announced |
| --- | --- | --- |
| Attack | `trash_attack` | `trash_heavy_blow` |
| Damage spell, here Fireball | `mob_spell_fireball`, 0.7 | `mob_spell_fireball_strong`, 1.6 |
| Other spell | `mob_spell_bone_shield`, never announced | |

The attack is always physical, also if the monster's damage is magic. Only its spells are magic. That is as before.

## What is announced

- Rooms and raids: at the end of each round what comes in the next one, and before the first round what comes in that one. Single
  fights: as the first entry of the round itself, before anybody gets stamina back.
- Nothing, if the monster is dead, pinned or staggered at that moment. The announced move then doesn't come either.
- `damageType` is the kind of the attack. Moves that do no damage have none.
- `expectedDamage` is what the attack does on average if it hits:
  1. the monster's lowest and highest damage with its active effects, as in the attack itself,
  2. `floor((lowest + highest) / 2 × multiplier of the move)`,
  3. less the player's defence or magic defence with the active effects of that moment, at least 1.
  Dodging, critical hits, Defend and effects that only some moves ask for (Marked for Death, Nature's Curse) don't count.
- In a raid an attack on one player has `expectedDamage` only for the player with the monsters' attention. The round log of a raid
  with several players leaves it out, because everybody reads the same log. Templates use it all the same.

## Staggered

Counter or Ward that blocks an announced attack also gives the monster the effect `{ name: "Staggered", stat: "staggered",
modifier: 0 }` for 2 rounds. The first of them ends with this round, so the log shows 1.

- While it has the effect, it loses its move. Its cycle goes on, so the lost move is not made up for. It can still be hit as usual.
- In a room the lost move is logged with `actionId: "staggered"`, `actionLabel: "Staggered"`, no targets and
  `wasTelegraphed: false`. In a single fight it is a move with the id `staggered` and the action `defend` that protects from nothing,
  with the message `<name> is staggered and loses a move!`.
- This happens in rooms and in single fights against monsters, not in raids and not against world bosses.

## Reactions

Before each move the template goes through its reactions, in their order. The first one whose condition holds and that the player
can pay for replaces the step of this round. The round still counts: the next round plays the next step.

- A reaction that is too expensive, or whose move the player has no longer learned, is skipped. It leaves no entry about exhaustion.
- A pinned player defends, whatever the template says. In rooms a rooted one does, too.

| Condition | Holds if |
| --- | --- |
| all that a step can have | as in a step |
| `physical_announced`, `magic_announced` | attacks of this kind are announced for this round and would hit this player, and their `expectedDamage` together is at least `threshold`% of maximum HP |
| `enemies_at_least` | `threshold` or more enemies are alive |
| `target_hp_below` | the enemy that this reaction would hit has less than `threshold`% of its maximum HP |

The percentages are compared without rounding. Against another player there is one enemy, and nothing is announced.

## Whom a move hits

| `aim` of the step or reaction | Enemy |
| --- | --- |
| `weakest`, or none | the one with the least HP |
| `strongest` | the one with the highest maximum damage, without effects |
| `announcing` | the weakest of those that have announced an attack for this round. Without one, the weakest of all |

- A target chosen by hand goes before the aim, as long as it is alive.
- Of two that are equal the first in the order of the room counts.
- Both moves of a step with a condition have the same aim. Moves on all enemies don't ask for it.

## A potion that can't be drunk

There is none of its kind, the player has potion sickness, or a cleansing potion has nothing to cleanse. Then the player does
something else instead, if they can pay for it:

- in a step with a condition, its other move,
- in a reaction, what the template would do without this reaction. If that is a potion again, the other move of that step.

Without such a move the round is lost in a room, and in a single fight the player defends, as before.

All of this is now decided before the round begins. Until then rooms and raids played the replacement after the other moves: it cost
its stamina twice and brought the recovery of the round twice, Counter, Ward and Defend didn't protect, buffs and taunts did nothing.

## Tables

Both are new, with types of their own. Nothing was added to `combat_template_slots` or to `ConditionType`, because Rattle and Blood
refuse to start with a changed table or type.

- `combat_template_slot_aims`: `slot_id` (key), `aim`. A step without a row aims at the weakest.
- `combat_template_reactions`: `id`, `template_id`, `sort_order` (from 0), `condition_type`, `resource`, `threshold`, `effect_name`,
  `action_id`, `aim` (can be empty).
- Types: `ReactionConditionType` (the labels of `ConditionType` and the four above), `Aim` (`weakest`, `strongest`, `announcing`).
- Both disappear with their step or template.

## Requests

`/api/v1/templates`. Errors are the same as for steps: `UNKNOWN_ACTION`, `ACTION_UNAVAILABLE`, `EMPTY_TEMPLATE`.

- `POST /` and `PATCH /:id` take `reactions: [{ actionId, condition, aim? }]`, at most 5, and `aim?` in each entry of `slots`. The
  order of the list is the order in which they are checked. `PATCH` leaves alone what isn't sent: new `slots` keep the reactions,
  but bring their own aims.
- `threshold` is a whole number from 0 to 100, needed for the four new conditions.
- Answers have `slots` and `reactions`. An entry of `reactions` also has `id`, `sortOrder` and `isReaction: true`. `aim` is left
  out if there is none. `GET /active` answers `{ slots, reactions }`, with `reactions: []` for a player who has no template.
- The website hides reactions and targets if `reactions` is missing in `GET /active`.

`/api/v1/combat/sites`:

- `start-room` answers `telegraphs`, what is announced for the next round, also when it goes on with a fight. `auto-resolve` does the
  same for the first round. The log of each round had the field before.
- Entries of `telegraphs` have `damageType` and `expectedDamage` in addition.

Logs of single fights:

- An entry with `action: "announce"`, `actionName`, `announcement: { damageType, expectedDamage }` and the message
  `<name> is preparing <actionName>!` begins a round with an announced attack.
- Every entry of a move has its `actionName`, also for monsters.

## What stays as it was

- The strength of the monsters, the loot, raids, expeditions and world bosses. Reactions and aims work in all of these, too.
- In the arena, in sparring and in duels nobody announces anything.
- Effects of monsters in the round logs show the rounds that were left at that moment. Before, all rounds of a fight played by the
  template showed the last value, often 0.

## The examples

`announcedAttacksExamples.test.ts` beside the file plays them with the real code. Its random numbers are those of Rattle:
`x = (x × 1664525 + 1013904223) mod 2^32`, then `x / 2^32`. They begin with `seed`. The rules for attributes are the original ones
(`ORIGINAL_GAME_NUMBERS`), and every fight has the values under `fighter`. Empty lists are left out.

| List | What an entry says |
| --- | --- |
| `movesInRooms` | the moves of a monster, which of them are announced (from 0), and with which move it starts for a random number |
| `movesInSingleFights` | the moves of `lonelyMob` with these spells and this random number |
| `expectedDamage` | the damage to expect |
| `raidWarnings` | what a raid monster announces: `[monster, move, kind, expected damage]` |
| `choices` | what a template does. `enemies`: `[HP, maximum HP, highest damage]`. `announced`: `[enemy, kind, expected damage]` |
| `rooms` | whole fights in a room. `attacks`: `[move, monster, damage]`. `moves`: `[monster, move, damage or "blocked" or "dodged"]`. `player`: HP, stamina and mana after the round |
| `singleFights` | whole single fights. `hp`: the player's and the monster's after the round |

`draws` is the number of random numbers that the whole fight has used.
