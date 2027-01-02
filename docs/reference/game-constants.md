All balance values in `packages/shared/src/constants/gameConstants.ts` (1254 lines, 43 groups):

| Group | Examples |
|---|---|
| `TURN_CONSTANTS` | Regen rate, bank cap, starting turns |
| `COMBAT_CONSTANTS` | Hit chance, crit chance/multiplier, encounter turn cost |
| `COMBAT_ACTION_CONSTANTS` | Action costs, cooldowns |
| `BONUS_STAT_CONSTANTS` | Bonus stats of gear: what each slot offers and how big they are |
| `SKILL_CONSTANTS` | XP base/exponent, max level, daily caps, efficiency decay |
| `SKILL_POINT_CONSTANTS` | Talent point allocation |
| `CHARACTER_CONSTANTS` | XP ratio, damage per stat, evasion-to-speed divisor |
| `EXPLORATION_CONSTANTS` | Ambush/encounter/resource/cache chances, turn bounds |
| `CHEST_CONSTANTS` | Recipe/material roll chances by chest size |
| `EQUIPMENT_CONSTANTS` | Attribute points that gear asks for |
| `DURABILITY_CONSTANTS` | Degradation, repair costs, broken penalties |
| `GATHERING_CONSTANTS` | Turn cost, base yield, yield scaling |
| `GEM_CONSTANTS` / `GEM_CRIT_CONSTANTS` | Gem drops and crit bonuses |
| `CRAFTING_CONSTANTS` | Turn cost, crit chances, salvage rates, limits of [Crafting Orders](crafting-orders.md) |
| `INVENTORY_CONSTANTS` | Capacity limits, stash size |
| `SELL_CONSTANTS` | Item sell pricing |
| `ITEM_RARITY_CONSTANTS` | Rarity tiers, bonus slots, upgrade rates |
| `HP_CONSTANTS` | Base HP, vitality scaling, regen, rest/recovery rates |
| `FLEE_CONSTANTS` | Base flee chance, level diff scaling, min/max |
| `STAMINA_CONSTANTS` / `MANA_CONSTANTS` | Secondary resource pools |
| `POTION_CONSTANTS` | Heal amounts (fixed + percent) by tier |
| `ZONE_CONSTANTS` | Travel cost, terrain multiplier |
| `ZONE_EXPLORATION_CONSTANTS` | Zone exploration progress |
| `HIDDEN_CACHE_CONSTANTS` | Hidden cache discovery |
| `ROOM_CONSTANTS` / `FULL_CLEAR_CONSTANTS` | Room generation, full clear bonuses |
| `TIER_NAME_CONSTANTS` / `TIER_BLEED_CONSTANTS` | Tier naming and bleed mechanics |
| `CHAT_CONSTANTS` | Chat message limits |
| `PVP_CONSTANTS` | ELO, matchmaking, cooldowns |
| `BOSS_ENCOUNTER_CONSTANTS` | Boss HP scaling, round timing |
| `EXPEDITION_SET_CONSTANTS` | Bonuses for two and four pieces of a raid set |
| `JEWELLERY_SET_CONSTANTS` | Bonuses for two and three pieces of a jewellery set |
| `DUNGEON_CONSTANTS` / `DUNGEON_BONUSES` | Strength of the floors, rest, loot and ranking of the [Endless Dungeon](endless-dungeon.md), its twelve bonuses and what they add when they are taken again |
| `WORLD_EVENT_CONSTANTS` | Event durations, modifiers |
| `LEADERBOARD_CONSTANTS` | Refresh intervals, categories |
| `GUILD_CONSTANTS` | Creation cost, member cap, tax rates |
| `GUILD_CONTRACT_CONSTANTS` / `GUILD_PROJECT_CONSTANTS` | Contract and project config |
| `CASINO_CONSTANTS` | Roulette odds, exchange rates |
| `TRAINING_CONSTANTS` | Training ground config |

## Numbers that change without a deploy

Some of these values are read from the `game_numbers` table while the server runs. The value in `gameConstants.ts` is then only the original one, which counts if the row is missing or not allowed.

| Key | After all migrations | Allowed |
|---|---|---|
| `EXPLORATION_CONSTANTS.TRAVEL_AMBUSH_CHANCE_PER_TURN` | 0.03 | 0 to 0.15 |
| `EXPLORATION_CONSTANTS.AMBUSH_CHANCE_PER_TURN` | 0.005 | 0 to 0.02 |
| `EXPLORATION_CONSTANTS.ENCOUNTER_SITE_CHANCE_PER_TURN`, `RESOURCE_NODE_CHANCE`, `HIDDEN_CACHE_CHANCE` | 0.0015, 0.0005, 0.0002 | 0 to 0.01 |
| `EXPLORATION_CONSTANTS.SCENE_CHANCE_PER_TURN`, `TRAVEL_SCENE_CHANCE_PER_TURN` (see [Road Scenes](road-scenes.md#how-often-and-how-to-switch-it-off)) | 0.0002, 0.0005 | 0 to 0.01 |
| `COMBAT_CONSTANTS.ENCOUNTER_TURN_COST`, `GATHERING_CONSTANTS.BASE_TURN_COST` | 50, 30 | whole numbers from 1 to 1,000 |
| `WORLD_EVENT_CONSTANTS.BOSS_SIGNUP_TURN_COST`, `EXPEDITION_CONSTANTS.SIGNUP_TURN_COST`, `SPAR_CONSTANTS.TURN_COST` | 200, 300, 200 | whole numbers from 1 to 10,000 |
| `PVP_CONSTANTS.SCOUT_TURN_COST`, `CHALLENGE_TURN_COST`, `REVENGE_TURN_COST` | 100, 500, 250 | whole numbers from 1 to 10,000 |
| `PVP_CONSTANTS.K_FACTOR` | 32 | whole numbers from 0 to 100 |
| `EXPEDITION_CONSTANTS.LEVEL_REQUIREMENT_BY_TIER.1`, `.2`, `.3` (tier 1 to 3) | 15, 16, 23 | whole numbers from 1 to 95 |
| `EQUIPMENT_CONSTANTS.ARMOR_ATTRIBUTE_PER_LEVEL`, `WEAPON_ATTRIBUTE_PER_LEVEL` | 0.75, 0.5 | 0 to 1. At exactly 1 even the tutorial's weapon needs a point |
| `EXPEDITION_SET_CONSTANTS.VANGUARD_MAX_HP_PERCENT`, `SHARPSHOOTER_CRIT_CHANCE_PERCENT`, `SHARPSHOOTER_DOUBLE_HIT_PERCENT`, `ARCANIST_MANA_REGEN_PERCENT`, `ARCANIST_HEAL_SPLASH_PERCENT` | 10, 10, 15, 15, 30 | whole percentages from 0 to 100 |
| `JEWELLERY_SET_CONSTANTS.MIGHT_SMALL_BONUS`, `MIGHT_BIG_BONUS` (Attack, Ranged Power and Magic Power), the same for `STONE` (health), `WIND` (dodge) and `FORTUNE` (Luck) | 2, 6, then 6, 20, then 1, 4, then 2, 8. Originally all 0, which means no sets | whole numbers from 0 to 100 |
| The fourteen numbers under [Stat rules](#stat-rules) | see there | see there |

Change one with SQL. Every server on the database uses it within ten seconds. The website asks when a page with such a number opens, at most once a minute, so a page that is already open keeps the old one:

```sql
UPDATE game_numbers SET value = 0.02 WHERE key = 'EXPLORATION_CONSTANTS.TRAVEL_AMBUSH_CHANCE_PER_TURN';
```

- **Before raising a cost:** keep a revenge at or below a challenge, because the Arena's button shows and checks the cost of a challenge for both. A room that a player fights by hand is paid at its end. Without enough turns the win is lost, and nothing warns the player at the start.
- **In the API:** call `getGameNumbers()` (`services/gameNumbersService.ts`) once per action, before the action changes anything. Worker threads read the table for themselves, so `GET /game-numbers` can show a new value a few seconds before every journey uses it.
- **In the website:** use `useGameNumbers()`, or `<GameNumber>` on wiki pages.
- **To add one:** add it to `GAME_NUMBER_RULES` in `packages/shared/src/constants/gameNumbers.ts`, add its row in a migration, and replace every use of the constant. Other servers on the same database need the same key and limits before its value changes.

Zones, monsters, items, loot and recipes are rows too. The API keeps copies of them for up to 24 hours, but database triggers raise `STATIC_DATA_REVISION` with every change, and the API then reads the rows again. Never edit that row. All transactions that change such rows wait for each other there, so PostgreSQL can abort one of two that run at the same moment. Repeat it then. Raid monsters take their health, stats and damage from `mob_templates`. Only their names and attack order come from `expeditionDefinitions.ts`.

### Stat rules

The first eight numbers make every attribute worth a point, the other six add Spirit, Speed and Perception. The values belong together, because they were simulated together. With the original values the game has its old rules, and the three new attributes disappear from the website.

Rattle and Blood have followed these numbers since 2 January 2027. Their earlier versions save a player with six attributes only. The database trigger `keep_other_attributes` then keeps the points in the other three, so leave it in place for the day when one of them has to go back to an earlier version.

| Key | Original | After all migrations | Allowed | Rule |
|---|---|---|---|---|
| `HP_CONSTANTS.HP_PER_VITALITY` | 5 | 3 | whole numbers from 0 to 20 | Max HP = 100 + level × `HP_PER_LEVEL` + Vitality × `HP_PER_VITALITY` + health on gear |
| `HP_CONSTANTS.HP_PER_LEVEL` | 0 | 1 | whole numbers from 0 to 20 | See above |
| `HP_CONSTANTS.REST_HEAL_SHARE` | 0 | 0.024 | 0 to 1 | Above 0, a turn of rest heals this share of max HP and a second of passive regen a fifth of it, both regardless of Vitality. A rest heals whole points, rounded down |
| `CHARACTER_CONSTANTS.CRIT_CHANCE_PER_LUCK` | 0 | 0.015 | 0 to 0.05 | Crit chance = 5% + crit chance on gear + (Luck attribute + Luck on gear) × this number, in every kind of fight |
| `CHARACTER_CONSTANTS.PROFESSION_LUCK_PER_LUCK` | 0 | 1 | 0 to 1 | Luck in crafting and gathering = Luck on gear + Luck attribute × this number. The forge and hidden caches count the attribute fully either way |
| `COMBAT_CONSTANTS.GLANCING_BLOW_DAMAGE` | 1 | 0.5 | 0 to 1 | Below 1, an attack of a raid monster that always hits rolls to hit as well. If the player would have dodged it, this share of the final damage is left, rounded down and at least 1, and its effects still apply. At 1 there is no extra roll |
| `WORLD_EVENT_CONSTANTS.BOSS_ATTACKS_CAN_MISS` | 0 | 1 | 0 or 1 | At 1, the attacks of a world boss roll to hit on the `pve_boss` curve. Those that always hit glance off as above |
| `WORLD_EVENT_CONSTANTS.BOSS_DAMAGE_MULTIPLIER` | 1 | 1.5 | 0 to 10 | Both ends of a world boss's damage range × this number, each rounded, worked out at the start of a round |
| `CHARACTER_CONSTANTS.STAMINA_AND_MANA_PER_SPIRIT` | 0 | 5 | whole numbers from 0 to 20 | Max stamina and max mana per point of Spirit. Players can put points into Spirit only while this is above 0 |
| `CHARACTER_CONSTANTS.REGEN_PER_SPIRIT` | 0 | 0.3 | 0 to 2 | Stamina and mana per point of Spirit that come back in each round of a fight and in each turn of rest. The passive regen per second stays as it is |
| `CHARACTER_CONSTANTS.DOUBLE_HIT_CHANCE_PER_SPEED` | 0 | 0.0125 | 0 to 0.05 | Per point of Speed, the chance that a hit is followed by a second one on the same target, in every kind of fight. The second hit rolls its own damage and crit. It can't miss, costs nothing and doesn't repeat the effect of the action. Adds to the double hits of the Sharpshooter raid set. Players can put points into Speed only while this is above 0 |
| `CHARACTER_CONSTANTS.INITIATIVE_PER_SPEED` | 0 | 0.5 | 0 to 2 | Initiative = Evasion / `EVASION_TO_SPEED_DIVISOR` + Speed × this number, rounded down |
| `CHARACTER_CONSTANTS.FIND_BONUS_PER_PERCEPTION` | 0 | 0.03 | 0 to 1 | The chances of encounter sites, resource nodes and hidden caches × (1 + Perception × this number). Ambushes stay as they are. Players can put points into Perception only while this is above 0 |
| `CHARACTER_CONSTANTS.MAX_FIND_BONUS` | 0.6 | 0.6 | 0 to 1 | The most that Perception can add to these chances |
