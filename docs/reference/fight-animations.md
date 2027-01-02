# Fight Animations

What every attack looks like on the fight stage: arrows, magic bolts, traces of blades, bites, spells. All of it is drawn by code in `apps/web/src/components/combat`, in pixels as large as those of the hero. There are no picture files for it, because an arrow has to fly from where the archer stands to whatever monster the player has picked. The servers know nothing about it: the website reads who did what from the combat log.

| File | What it does |
|---|---|
| `fightStageUtils.ts` | Turns one line of a log, or one round in a room, into moves (`beatOf...`) |
| `beatTiming.ts` | Decides when each move begins and lands (`timeBeat`), and with that how health and effects change and who flashes |
| `animations/looks.ts` | Picks the look of a move: by weapon for players, by words in the names for monsters and effects |
| `animations/moveLooks.ts`, `monsterLooks.ts`, `effectLooks.ts` | The looks |
| `animations/parts.ts`, `sprites.constants.ts` | The building blocks: `shot`, `swing`, `jaws`, `cloud`, `rings`... and small pictures such as the arrow |
| `figureMotion.ts` | What the bodies do: run up, step back, raise the staff, stagger, step aside |
| `stageShow.ts`, `StageEffects.tsx` | Where everybody stands, and the canvas over the stage |
| `FightStage.tsx` | The stage of camps, the dungeon and single fights. That of the raids is `components/raids/RaidStage.tsx` |

## A look

```ts
ice_lance: {
  stance: 'cast',
  landsMs: 300,
  parts: [
    [0, 140, glow(ice, 6)],
    [120, 300, shot(orb(ice, 4))],
    [300, 560, burst(ice, 14)],
  ],
},
```

- `stance` is what the body does: `charge` runs up to the target, `aim` holds the bow out, `cast` raises the staff, `stay` keeps still.
- `landsMs` is the moment of the blow. The number rises, the health bar falls and the effects change only then.
- Each part has its time in milliseconds. The first one is the rearmost. After the last one nothing may be left.

## A new move, monster or weapon

- **Move of a player:** add it to `moveLooks.ts` under its id. `looks.test.ts` fails as long as it looks like an ordinary attack. If it can help somebody else, it also needs a look in `LOOKS_FOR_ALLIES`. And it needs a picture, see `drawing-with-codex.md`.
- **Monster:** its ordinary attacks follow from a word in its name (`PHYSICAL`, `MAGICAL`), its spells from a word in the name of the spell (`SPELLS`, or `BOONS` if it helps itself). Without a fitting word it claws or throws an arcane bolt.
- **Weapon:** `weaponKind` in `moveLooks.ts` knows it by its name. The test compares that with the skill that the item needs.

## Rules

- A blow lands within 450 ms, only Meteor Strike takes longer. A round has 1200 ms (`ROUND_MS`), and up to five monsters answer in it. In a raid it has 2300 (`RAID_ROUND_MS`), because up to five players begin one after the other before that. All answers land when the players are back in place and before the round ends, so after a slow attack they begin earlier and follow each other faster. A line of a single fight has 800.
- At most three flashes a second, because more can trigger seizures. So in a round only those flash who are hit first on their side, and nothing flashes when a player has chosen a high speed.
- Nothing moves for players whose device asks for less motion. They see the picture of the move, the numbers and the bars.
- An animation that the browser refuses takes the whole fight off the screen. `figureMotion.test.ts` checks that none is.

## Raids for one player

The code is in `apps/web/src/components/raids`.

- **Rounds:** the server only says how the raid goes on. After a fight that decided a room, that is already the next room, or the same one with everybody at full strength. So `replayFight` in `raidReplay.ts` works out from the log how everybody was after each round, and `useRaidPlayback` plays those moments one after the other. Three things are not in the log: how much a monster heals itself (`healPercent` of its action), how much health a helper has that a boss calls (the definition of the theme), and effects, which are only shown after a single round.
- **Places:** `raidPlaces.ts` has them in art pixels. Everybody keeps their place, and a helper that is called takes the first one that is free.
- **Companions:** `companionGear.constants.ts` has what each of them wears. A new one borrows the clothes of somebody with the same role until it has an entry there. A weapon that is no item goes into `COMPANION_WEAPONS` in `scripts/hero-gear/build.ts`.

Guild expeditions and world bosses have no stage: the servers don't tell what the other players wear.
