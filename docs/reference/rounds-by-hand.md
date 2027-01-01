# Rounds by Hand in Encounter Sites

A room of an encounter site can be played round by round. Each round plays the next move of the template, or one that the player picks.
The player can leave the rest to the template at any time. This page says what the TypeScript server, Rattle and Blood have to do alike.
What it means for players is in `../business-rules.md` ("Encounter Site Lifecycle").

| Part | TypeScript |
| --- | --- |
| A room from its beginning to its end | `apps/api/src/services/encounterSiteFight.ts` |
| The fight between two requests | `apps/api/src/services/encounterSiteManualCombat.ts` |
| One round with a decision of the player, also in the [Endless Dungeon](endless-dungeon.md) | `playChosenRound`, `viewNextRound` in `apps/api/src/services/encounterSiteCombatCore.ts` |
| The next move of the template, and a move in its place | `getNextTemplateAction`, `withMoveByHand` in `packages/game-engine/src/combat/` |

## One fight for both ways of playing

`start-room`, `round` and `auto-resolve` play the same fight by the same rules, with [announced attacks](announced-attacks.md).

- `start-room` begins the next room, or goes on with the fight that is open there.
- `auto-resolve` lets the template play the next room, or what is left of a fight that is open there. So nobody can begin a fight again
  because it goes badly.
- Monsters that have fallen stay down, also if the player loses.
- After 100 rounds the monsters have won. If the player falls together with the last monster, the room is cleared.
- The price of the room is fixed at its start. It is taken at its end, won or lost, and so are the potions.

An open fight waits 84 hours in Redis, under `encounter-combat:PLAYER:SITE`. Only the server that has begun it can go on with it. Another
one sees from the key that there is a fight. If the room has ended elsewhere in the meantime, the fight is dropped. Without Redis
`auto-resolve` knows of no open fight and begins the room again.

## By hand

From the first of these on, a fight counts as fought by hand:

- a round with an `action`, even if the template would have made the same move,
- a round with a `targetMobSlot`,
- a round with another template than the one before. Before the first round a change is free. Two templates are the same if their steps
  and reactions are, whatever their ids.

| | The template alone | By hand |
| --- | --- | --- |
| Entry of the room in `roomStrategy` | `{ room, mode: "auto", bonusEligible: true }` | `{ room, mode: "manual", bonusEligible: false }` |
| `mode` in the activity log | `auto` | `manual` |

The chest pays 1.5 times the loot for the share of rooms with `mode: "auto"`. Going through the rounds one by one without a decision is
not by hand.

- The player can pick every move that they have learned, and every kind of potion in their backpack, also without a step for it in the
  template. The move takes the place of a step, and the template goes on after it.
- A move that the player is too tired for becomes Defend, as in a template.
- `targetMobSlot` goes before the target of the template. If that monster has fallen, the move looks for a target as without it.
- The template and the moves are read again for every round. All else stays as it was at the beginning of the room.

## Requests

All under `/api/v1/combat/sites/:id`.

| Request | Body | Answer |
| --- | --- | --- |
| `POST /start-room` | | `currentRoom`, `totalRooms`, `mobs`, `playerState`, `roundNumber`, `roundLogs`, `telegraphs`, `byHand`, `nextAction`, `potions` |
| `POST /round` | `{ action?, targetMobSlot? }` | `roundNumber`, `roundLog`, `mobStates`, `playerState`, `outcome`, `defeated`, `roomCleared`, `siteCleared`, `byHand`, `fleeResult`, `respawnedTo`. While the fight goes on also `nextAction` and `potions`, at its end also what `auto-resolve` says about it |
| `POST /auto-resolve` | | `outcome`, `rounds`, `telegraphs`, `initialMobs`, `byHand`, `chestReward`, `pendingLootSessionId`, `skillXpGrants`, `questProgress`, `fleeResult`, `respawnedTo`, `stateUpdates` |

- `mobs` and `mobStates` leave out the monsters that have fallen. Their `activeEffects`, and those in `playerState`, are the ones that
  count in the next round.
- `nextAction` and `potions` are the same as in [the dungeon](endless-dungeon.md#requests).
- `rounds` has every round of the fight, also those before `auto-resolve`. `telegraphs` of `auto-resolve` is what the monsters announced
  for the first of them.
- `action: "template"` means the same as no `action`. Older websites send it. Servers from before this page refuse every other `action`,
  and their answers have no `nextAction`. By that the website knows that it must not offer moves.

| Status | Code | When |
| --- | --- | --- |
| 400 | `UNKNOWN_ACTION` | the player has not learned this move. The fight stays as it was. |
| 400 | `NO_COMBAT_SESSION` | `round` without an open fight |
| 409 | `ENCOUNTER_SITE_UNAVAILABLE` | the room has ended in another request |
| 503 | `COMBAT_SESSION_UNAVAILABLE` | `start-room` or `round` while Redis is away |
