# Business Rules & Cross-System Constraints

Living document of implicit rules, state machines, and cross-system dependencies. Update when behavior changes.

## Player State Machine

```
NORMAL ──(HP reaches 0 in combat)──→ KNOCKOUT ──(auto)──→ RECOVERING
                                                              │
RECOVERING ──(spend recovery turns)──→ NORMAL (at recovery HP, in home town)
```

- **RECOVERING blocks**: combat, exploration, gathering, crafting, travel, PvP, boss signup, training
- **Recovery cost**: calculated from maxHp at knockout time
- **Recovery exit HP**: fixed value from `calculateRecoveryExitHp(maxHp)`, not full HP
- **Respawn location**: player moved to home town zone on knockout

### Action Precondition: `assertCanAct()`
All major actions call `assertCanAct()` which checks:
1. Not in recovering state
2. Not over-encumbered (inventory at capacity)

## Zone Constraints

| Action | Town | Wild |
|--------|------|------|
| Crafting/Forge/Salvage | Yes | No |
| PvP Scouting | Yes | No |
| Exploration | No | Yes |
| Combat (encounter sites) | No | Yes |
| Endless Dungeon | Yes | Yes |
| Gathering | Yes (if node present) | Yes (if node present) |
| Rest | Yes | Yes |
| Travel | Yes | Yes |

## Turn Economy

Every turn-spending action is validated: positive integer, sufficient balance, guild tax applied atomically.

**Guild tax**: `effectiveTurns = turnsToSpend / (1 + taxRate)`. Difference goes to guild treasury.

### Actions That Cost Turns
| Action | Cost Source |
|--------|------------|
| Combat | `COMBAT_CONSTANTS.ENCOUNTER_TURN_COST` per mob\* |
| Full clear (pre-charged) | All remaining rooms' mob costs upfront |
| Endless Dungeon | The same per mob\*, for each floor |
| HP Rest | Player-chosen amount (slider) |
| Recovery exit | `recoveryCost` (set at knockout) |
| Exploration | Player-chosen amount (slider, 10–10,000) |
| Gathering/Mining | `GATHERING_CONSTANTS.BASE_TURN_COST` per action\* |
| Crafting | `CRAFTING_CONSTANTS.TURN_COST` |
| PvP Scout | `PVP_CONSTANTS.SCOUT_TURN_COST`\* |
| PvP Challenge | `PVP_CONSTANTS.CHALLENGE_TURN_COST`, for a revenge `PVP_CONSTANTS.REVENGE_TURN_COST`\* |
| Spar | `SPAR_CONSTANTS.TURN_COST`\* |
| Boss Signup | `WORLD_EVENT_CONSTANTS.BOSS_SIGNUP_TURN_COST` per round\* |
| Training | `TRAINING_CONSTANTS.TURN_COST` |
| Stamina/Mana Rest | Variable by amount restored |
| Zone Travel | `ZONE_CONSTANTS.TRAVEL_COST` * terrain multiplier |
| Road scene | Price of the chosen option, often none |
| Expedition Signup | `EXPEDITION_CONSTANTS.SIGNUP_TURN_COST` per player\* |
| Expedition KO Recovery | 500 turns (between rooms) |
| Raid with companions | `EXPEDITION_CONSTANTS.SIGNUP_TURN_COST` per raid\* |

\* Read from the `game_numbers` table for each action, see [Numbers that change without a deploy](reference/game-constants.md#numbers-that-change-without-a-deploy). A room that a player fights by hand keeps the cost per mob from its start.

## Combat Flow & Cascading Effects

### On Combat Victory
1. Split XP across combat skills (melee/ranged/magic) proportional to damage dealt + resource cost spent per skill type → may trigger skill level ups
2. Skill level up → grant character XP → may trigger character level up
3. Character level up → grant attribute points
4. Record bestiary kill (mob + prefix variant)
5. Degrade equipped weapon/armor durability
6. Roll and grant loot (overflow to pending loot if inventory full)
7. Deduct consumed potions from inventory
8. Track achievement progress
9. If in guild: grant guild XP for mob kill
10. If world event active: modifiers already applied to mob stats pre-combat

### On Combat Defeat
1. Degrade equipped armor durability
2. Calculate flee result → may trigger knockout
3. If knockout: enter recovering state, respawn to home town
4. Deduct consumed potions

### On Boss Victory
1. Distribute loot scaled by damage/healing contribution ratio
2. Grant skill XP per contributor
3. Track achievements
4. Boss state → `defeated`

## Durability System

- Each hit landed degrades weapon by `DURABILITY_CONSTANTS.COMBAT_DEGRADATION`
- Each hit received degrades armor by `DURABILITY_CONSTANTS.COMBAT_DEGRADATION`
- Items at `currentDurability <= 0` are **broken**: contribute zero stats to equipment calculations
- Warning notification fires when durability crosses `maxDurability * WARNING_THRESHOLD`
- Repair costs scale with damage; max durability decays slightly on each repair

## Equipment Constraints

- **Armor**: requires `characterLevel >= item.requiredLevel`
- **Weapons**: requires matching skill level >= `item.requiredLevel` for the weapon's `requiredSkill`
- **Attributes**: gear also requires points, `Math.floor(item.requiredLevel * X)`, where X comes from the `game_numbers` table
  - Armor uses `ARMOR_ATTRIBUTE_PER_LEVEL` (0.75): heavy needs strength, medium dexterity, light intelligence. Shields and jewelry need none
  - Weapons use `WEAPON_ATTRIBUTE_PER_LEVEL` (0.5): melee needs strength, ranged dexterity, magic intelligence
  - Only points in `players.attributes` count, not bonuses from gear
  - Checked when a piece is put on. A changed X or an admin who edits attributes leaves worn gear on
  - An Attribute Reset Scroll takes off every piece that requires points, even into a full backpack
- **Stacked items**: cannot be equipped (must be `quantity === 1`)
- **Broken items**: equipped but contribute zero stats
- **Jewellery sets**: two or three worn pieces of a set from `JEWELLERY_SETS` (`packages/shared/src/utils/jewellerySets.ts`) add a bonus to the stats of the gear, wherever these count. The bonus for three replaces the one for two
  - A piece belongs to a set by its name, whatever its rarity. A broken one does not count
  - The bonuses come from the `game_numbers` table (`JEWELLERY_SET_CONSTANTS`). At 0 a set does not exist and the website does not show it
  - They have nothing to do with the [raid sets](#set-bonuses), which use `item_templates.set_id`

## Inventory & Loot

- Backpack has capacity limit (`INVENTORY_CONSTANTS`)
- **Stackable items**: combine into existing stack (no extra slot needed if stack exists)
- **Non-stackable items**: one slot per item
- **Over-encumbrance**: blocks all major actions via `assertCanAct()`
- **Loot overflow**: if inventory full at loot time, items go to pending loot session; player claims later via `/inventory/loot/claim`
- **Stash**: separate storage with own capacity; deposit/withdraw including batch operations
- **Gear drops**: every ordinary mob can drop five pieces for its own level: heavy, medium and light armor, a weapon and jewelry. From level 12 on a shield, orb or grimoire for the off-hand is the sixth. Each has a chance of 0.08% per win. Rare gear, whose recipes are advanced or soulbound, isn't among them

## Skill & XP Rules

- Daily XP cap per skill (`SKILL_CONSTANTS.DAILY_XP_CAP`) — excess XP is silently wasted
- XP efficiency decays with skill level (diminishing returns)
- Guild XP bonus multiplier applies to raw XP if player is in guild
- Skill level ups cascade: skill XP → character XP → attribute points
- Skill points earned from skill levels: `(skillLevel - 1) * POINTS_PER_LEVEL` summed across all skills
- Talent tree nodes have prerequisites (other nodes) and skill level gates

### Systems That Grant XP
| System | Skill Type |
|--------|-----------|
| Combat victory | Split across melee/ranged/magic by damage dealt + resource cost per action type |
| Boss defeat | Per contributor |
| Crafting | Crafting skill for recipe |
| Gathering | Gathering skill (mining/foraging/woodcutting) |

### Per-Action Scaling
- Each combat action has a `scalingStat` (melee/ranged/magic/weapon)
- `weapon` resolves to equipped weapon's `requiredSkill`; explicit stats ignore weapon type
- Accuracy uses the action's stat: strength (melee), dexterity (ranged), intelligence (magic)
- Damage uses matching weapon power: `attack` (melee), `rangedPower` (ranged), `magicPower` (magic)
- `equipmentAccuracy` is universal — applies to all action types
- Guild `combatDamage` modifier applied via `PerActionScaling.guildDamageMultiplier`

### Combat XP Splitting
- Contribution per skill = damage dealt + (resource cost × `COMBAT_CONSTANTS.RESOURCE_XP_WEIGHT`)
- XP split proportionally by contribution; remainder goes to highest contributor
- Heals, buffs, and missed attacks contribute via resource cost (mana/stamina spent)
- DOT tick damage credits the source action's scaling stat (not the damage type)
- XP rounding uses `Math.round` to minimize loss from splitting

### DOT/HOT Effects
- Actions can apply damage-over-time (DOT) or heal-over-time (HOT) effects
- Damage is snapshotted at application: flat amount + % of initial hit damage
- DOT ticks respect target defence/magic defence based on `dotDamageType`
- Same-name effects refresh duration (don't stack)
- Life leech: some offensive actions heal the attacker for a % of damage dealt (capped at max HP)

## Exploration Targeting

- Players can select an unlocked exploration tier for wild-zone exploration.
- Mob family tracking targets the highest member tier in that family that is unlocked and at or below the selected tier.
- If tracking falls back below the selected tier, zone exploration progress is paused for that run and the response includes a user-facing pause reason.
- Tracking still lowers broad combat/site yield and does not remove non-family outcomes such as resources, caches, and exits.

## Encounter Site Lifecycle

```
Exploration discovers site → Site created (rooms + mobs)
    │
    ├── Player fights room by room, with Auto-Resolve or round by round
    ├── Last room cleared → chest rewards granted
    │
    └── Site decays over time if not revisited (mobs despawn)
```

- **Price**: turns for each living mob of a room, charged when its fight ends, won or lost
- **HP, stamina and mana carry between rooms**. Mobs that have fallen stay down, also after a defeat
- **Auto-Resolve**: the template plays the room, or the rest of a fight that has begun
- **Round by round**: each round plays the next move of the template, or a move or a target of the player's own
- **Template bonus**: a room that the template has won alone counts for 1.5 times the loot of the chest. A move or a target of the player's own, or another template in the middle of the fight, gives that up for this room
- **Decay**: if room empties from decay, auto-advances to next room
- **Abandon**: player can abandon site (loses remaining rooms)
- All rules: [Rounds by Hand in Encounter Sites](reference/rounds-by-hand.md)

## Endless Dungeon

```
Entrance ──→ READY ──(won)──→ CHOOSING ──(bonus)──→ READY on the next floor
               │  └──(by hand)──→ FIGHTING ──(won)──→ CHOOSING
               │
               └── leaving pays all of the loot; a defeat, or leaving while FIGHTING, pays half of it
```

- One dungeon a week for everybody on all three servers, from Monday 00:00 UTC. One run at a time, as many as the player likes
- A run has its own HP, stamina and mana. Nobody is knocked out, and nothing outside waits for the run
- Coming in and beginning a fight need what every activity needs: not recovering, not over-encumbered. It works in towns and in the wild
- Every monster of a cleared floor drops from its own drop table, the deeper the more often
- The template alone earns 1.5 times the loot. One move or target of the player's own, or another template in the middle of the fight, makes the floor pay the ordinary loot
- A bonus that is taken again adds half of what it added the time before. What heals or refills at once always works in full
- Loot goes into the backpack when the run ends. What has no room waits as pending loot
- Pays skill XP and counts for quests, but not for achievements or the bestiary
- All rules and numbers: [Endless Dungeon](reference/endless-dungeon.md)

## Boss Encounter Lifecycle

```
WAITING ──(scheduled start)──→ ACTIVE ──(all rounds resolved)──→ DEFEATED
                                  │
                                  └──(time expires)──→ EXPIRED
```

- Signup costs turns per round
- Auto-signup if player has `autoSignUp=true` and sufficient turns (silent fail if not)
- Round resolution runs on server timer (every 60s check)
- Loot distributed proportional to damage/healing contribution
- Threat table determines boss targeting priority

## PvP Rules

- Minimum character level gate: `PVP_CONSTANTS.MIN_CHARACTER_LEVEL`
- ELO bracket matching: opponents within `PVP_CONSTANTS.BRACKET_RANGE`
- Cooldown after attacking same opponent
- Scouting requires town zone + turn cost
- Admin role bypasses cooldowns (testing)

## Guild Rules

- **Join requirements**: `characterLevel >= GUILD_CONSTANTS.JOIN_MIN_LEVEL`, not already in a guild
- **Recruitment modes**: `open`, `request_to_join`, `closed`
- **Member cap**: `calculateMaxMembers(guild.level)` — grows with guild level
- **Leader cannot leave**: must transfer leadership first
- **Tax on all turn spending**: applied atomically, credited to guild treasury
- **Specialization**: warfare/crafting/gathering etc., costs treasury to select/respec
- **Contracts**: weekly rotation, expire at deadline, reward treasury on completion
- **Projects**: treasury cost to start, players contribute turns/materials, completion grants rewards
- **War Room guild-bank funding**: guild treasury turns can fund War Room project turn progress without counting against any individual member's per-project turn cap

## World Events

- Zone-scoped or world-wide (`zoneId = null`)
- Can target specific mob family or resource type
- Effect types: `damage_up/down`, `hp_up/down`, `spawn_rate_up/down`, `drop_rate_up/down`, `yield_up/down`
- Multiple events in same zone **stack multiplicatively**
- Only `status = 'active'` events apply
- A choice in a road scene can add an effect that only this player has (`player_zone_effects`, `personal: true` in answers). It multiplies with the events of the zone

## Road Scenes

- An exploration or a journey can end with a scene that asks for a decision, see [Road Scenes](reference/road-scenes.md)
- One scene waits at a time, until the player has chosen or leaves the zone. It blocks nothing else
- The price counts whatever happens. Choosing needs `assertCanAct()` and no active expedition
- No scene during the tutorial or after a knockout. Health lost in a scene never knocks out

## Item Special Properties

- **Soulbound**: certain boss/cache recipes marked `soulbound: true` — cannot be sold/traded
- **Consumables**: items with `consumableEffect` (heal_flat, heal_percent, restore_stamina, restore_mana, cleanse_magic_dot, buff_attack, buff_defence)
- **Rarity progression**: common → uncommon → rare → epic → legendary
- **Bonus stats**: one for uncommon gear up to four for legendary, from drops, crafting and the forge alike. `BONUS_STAT_CONSTANTS` says what each slot offers
  - Size = required level × `SIZE_PER_LEVEL`, give or take 30%, at least 1. Weapons add 5 to 10% of their own power and backpacks 10 to 30% of their own slots. Crit chance and crit damage are the same at every level
  - No stat comes twice as long as the slot offers another one
  - Power means the kind that the piece has. Gloves without power use the kind of their weight class: heavy attack, medium ranged, light magic
- **Attributes on gear**: Luck is the only one, and a point counts as much as a point of the attribute. Gear, sets and the forge never give Spirit, Speed or Perception
- **Gem crit bonuses**: gems provide crit chance/damage bonuses per `GEM_CRIT_CONSTANTS`

## Crafting Orders

- A player can order 1 to 10 rare, epic or legendary pieces of a recipe. The order crafts and forges until they are done, or until its limit is reached or the materials or turns run out
- Odds and turns are those of crafting and forging by hand. Two pieces of a rarity are forged at once. Scrolls for crafting crits and the forge are not used, and the player's own pieces stay untouched
- XP, guild XP and quests count each craft. A piece that the forge has lifted to the ordered rarity counts as crafted for achievements
- Crafts and orders go into the backpack or the stash. Into the stash also with a backpack that is full or too heavy
- All rules: [Crafting Orders](reference/crafting-orders.md)

## Resource System (Stamina & Mana)

- Passive regen per second based on skill levels
- Combat rounds provide additional per-round regen
- Combat actions consume stamina or mana
- Can rest (spend turns) to restore via `/resources/rest`
- Lazy calculation from `lastRegenAt` timestamp

## Training System

- Can only train against mobs in player's bestiary
- Prefix variants require having encountered that specific prefix
- Cooldown after each training fight (Redis-stored, `TRAINING_CONSTANTS.COOLDOWN_SECONDS`)
- No loot/XP — practice only

## Combat Templates

Ordered action slot lists defining a player's combat rotation for auto-resolved combat (encounters, expeditions, bosses).

- Max `PREMIUM_CONSTANTS.TEMPLATE_LIMIT_FREE` templates per player, `TEMPLATE_LIMIT_CHAMPION` for Champion supporters
- Must have at least one slot; first created template is auto-activated
- Active template cannot be deleted
- Each slot references an action ID (must be in `ALWAYS_AVAILABLE_ACTION_IDS` or unlocked via skill points)
- Default action when no template exists: `light_attack`
- **Cycling**: round counter increments each round; resolver picks slot at `templateRound % slots.length`

### Conditional Slots
- Each slot has a default `actionId` plus an optional `condition` + `thenActionId`
- Condition types: `resource_below`, `resource_above`, `has_buff`, `has_debuff`, `no_buff`, `no_debuff`, `any_debuff`, `any_magic_dot`
- Resource conditions specify `resource` (hp/stamina/mana) and `threshold` (0–100%)
- Buff/debuff conditions specify `effectName`
- When condition is true, `thenActionId` executes instead of the default

### Reactions
- Up to `COMBAT_ACTION_CONSTANTS.MAX_REACTIONS` per template, each with one condition and one action
- Checked every round before the slots, in their order. The first one whose condition is met and that the player can afford replaces the slot of that round. The round still counts, so the template goes on with the next slot
- All conditions of slots, and four about the enemies:
  - `physical_announced`, `magic_announced`: the attacks of this kind that were announced for this round and are going to hit the player cost at least `threshold`% of max HP together
  - `enemies_at_least`: at least `threshold` enemies are alive
  - `target_hp_below`: the enemy that the reaction would hit has less than `threshold`% of its HP
- If a potion turns out to be empty, the round continues as if the reaction hadn't applied

### Targets
- A slot or a reaction can choose whom an attack on one enemy hits (`aim`): `weakest` (least HP, the default), `strongest` (highest maximum damage) or `announcing` (announced an attack for this round, otherwise the weakest)
- A target that the player picks by hand goes before that

## Announced Attacks

- Every monster in camps, ambushes, training and the Endless Dungeon announces its strong attack one round ahead (`isTelegraphed`), together with its damage type and the damage to expect after the player's defence
- Ordinary monsters do two light attacks and a strong one (`ROLE_ACTION_MULTIPLIERS.trash`), on average as much damage as three normal attacks. Elites announce their spike, mini-bosses their special attack and their finisher
- In ambushes and training a monster casts its spells in their fixed rounds. Of every three attacks one is strong: a damage spell if there is one among them, or else the last of the three
- Every monster starts at a random point of its moves. Only the finisher of a mini-boss never opens a fight
- Counter or Ward against an announced attack also costs the monster its next move (`staggered`). In expeditions and world boss fights it does not (`counterStaggers` is not set there)
- Players announce nothing in the Arena, in sparring and in duels

## Hit Resolution (Mode-Aware)

Hit chance uses a sigmoid curve: `1 / (1 + ((avoidScore + bias) / hitScore) ^ exponent)`, clamped between min/max.

| Mode | Min Hit | Max Hit | Bias | Exponent |
|---|---|---|---|---|
| `pvp` | 10% | 95% | 5 | 2.4 |
| `pve_open_world` | 25% | 95% | 10 | 1.5 |
| `pve_expedition` | 20% | 95% | 8 | 1.8 |
| `pve_boss` | 35% | 98% | 12 | 1.35 |

- PvP: most punishing (lowest floor, steepest curve) — evasion matters most
- Boss: most forgiving (35% floor, 98% cap) — few total misses
- Used for both player-vs-mob and mob-vs-player unless action has `alwaysHits: true`
- World bosses always hit while `WORLD_EVENT_CONSTANTS.BOSS_ATTACKS_CAN_MISS` is 0. With `COMBAT_CONSTANTS.GLANCING_BLOW_DAMAGE` below 1, a player can also dodge part of an `alwaysHits` attack of a raid monster or world boss (see "Stat rules" in `reference/game-constants.md`)

## Threat System

Applies to boss encounters, guild expeditions and raids for one player (raid round resolver).

- Each player has a threat value, initialized to 0 at room/encounter start
- Damage adds threat: `damage * BOSS_ENCOUNTER_CONSTANTS.THREAT_PER_DAMAGE`
- Healing adds threat: `healAmount * BOSS_ENCOUNTER_CONSTANTS.THREAT_PER_HEAL`
- Taunt action: adds `TAUNT_THREAT_BONUS` flat threat, sets taunt timer to action's duration
- **Single-target** mob attacks choose highest-threat alive player; taunters evaluated first
- **AoE** mob attacks hit all alive players regardless of threat
- Taunt timers tick down by 1 each round after mob actions
- Threat persists across rounds within a room but **resets to 0** between rooms

## Potion System (Cleanse & Buff)

Six potion types: `hp`, `stamina`, `mana`, `cleanse`, `buff_attack`, `buff_defence`

- Auto-used during combat via template actions (`use_cleanse_potion`, `use_resist_potion`, `use_elixir_of_power`)
- Each costs 5 stamina
- **Potion sickness**: after using any potion, a `potionSickness` debuff applies for N rounds; while active, potion actions fail
- On failure (no potion, sickness, nothing to cleanse): falls back to the slot's `thenActionId`
- **Cleanse**: removes all stat debuffs plus up to N worst magic DoT groups (ranked by total damage); N = potion's `buffValue` (0 = all)
- **Buff attack**: 25% attack boost for 5 rounds
- **Buff defence**: +15 defence and +15 magic defence for 5 rounds
- Potions consumed from inventory after each round

## Guild Expeditions

### State Machine

```
recruiting ──(signup window ends + min players)──→ in_progress ──(all rooms cleared)──→ completed
    │                                                  │
    │                                                  ├──(all players dead)──→ wipe
    │                                                  │                         │
    │                                                  │    (wipeCount < 3)──→ recruiting (re-open)
    │                                                  │    (wipeCount >= 3)──→ failed
    │                                                  │
    │                                                  └──(officer abandons)──→ failed
    └──(not enough players)──→ failed
```

### Lifecycle
- Officers/leaders launch expedition (tier 1–3), deducts treasury cost
- 10-minute signup window; guild members spend `EXPEDITION_CONSTANTS.SIGNUP_TURN_COST` turns to join
- Level requirements: tier 1 = 15, tier 2 = 16, tier 3 = 23 unless the `game_numbers` table says otherwise, checked at signup; min players: 5/5/5
- Officers can force-start early
- Room-by-room dungeon: 5/6/8 rooms by tier; types: `trash`, `elite`, `mini_boss`, `event`, `final_boss`
- Rounds resolve on background timer (2–3 min intervals by room type)
- Each round: players act via combat template, mobs act via scripted template, damage/healing/threat tracked

### Room Transitions
- On room clear: 5-min rest phase; HP/stamina/mana regen (20%/30%/30% of max); KO'd players un-KO; all active effects cleared
- On wipe (all dead): increment wipe count; if < 3, reset to `recruiting` with regenerated rooms (same theme); if >= 3, auto-fail

### Cross-System Lockouts
- Active expedition blocks: combat (encounter sites), exploration, zone travel
- Cannot sign up while in recovery state
- KO'd members can recover between rooms (500 turns, 30% max HP)

### Economy
- Token currency (`expeditionTokens`); awarded per room (flat, type-based, tier-multiplied)
- Completion bonus = 100% of total room token value
- Expedition shop (in a town): 15 soulbound epic items in three sets. Each has the stats of the item template with its name
- Loot per room weighted by contribution (damage + healing); loot multiplier varies by room type (1x–3x)
- Guild XP: 25 per room cleared, 100 bonus on completion

### Set Bonuses
- Two and four worn pieces of a raid set (`item_templates.set_id`) give a bonus in expeditions and in raids for one player, but not in any other fight. A broken piece does not count
- The percentages below are the original ones; the `game_numbers` table can change them (`EXPEDITION_SET_CONSTANTS`)
- Vanguard: 2 pieces +10% max HP, at signup, KO recovery and in every room; 4 pieces: Counter also adds the threat and the taunt timer of Taunt
- Sharpshooter: 2 pieces +10% crit chance; 4 pieces: a hit that a mob survives has a 15% chance to land a second time, with own damage and crit rolls, but without a hit roll, a cost or a second effect
- Arcanist: 2 pieces +15% mana regen per round. A round of the timer keeps whole points of mana, rounded down, so this is usually 1 or 2 more points, and none at a few low levels; 4 pieces: 30% of a Minor Heal or Heal Ally also reaches the wounded member with the lowest HP, except the one it was cast on. It counts as healing and threat of the healer
- Like all equipment stats, the bonuses are locked for a room when its first round begins. The max HP of that moment also counts for the rest after the room, and nobody enters a room with more HP than that. If Redis loses the locked stats during a room, each later round of it uses the gear of that moment

### Cooldowns
- Weekly cooldown per tier (7 days from completion)
- Between-expedition cooldown (18 hours from any completion/failure)
- One active expedition per guild at a time

### Themes
- Pre-defined mob rosters per tier; random theme chosen at launch, persists across wipe retries
- Boss has HP threshold phases at 50% and 25%
- Boss can summon adds (up to 8 total); summoned mobs do NOT act the round they spawn

## Raids for One Player

The tier 1 themes of the guild expeditions, for one player with hired companions. No guild, no timer: a round is fought when the player asks for it. Rooms, mobs, round resolver and set bonuses are those of the guild expeditions.

### Start
- Costs `EXPEDITION_CONSTANTS.SIGNUP_TURN_COST` turns and the gold for the companions, asks for the level of tier 1
- 0 to `EXPEDITION_CONSTANTS.MAX_COMPANIONS` different companions. Each is a row of `companions` with a price, stats and a rotation of its own, which don't depend on the player
- Blocked while in recovery state
- One raid per player at a time. It blocks nothing else
- Everybody starts at full HP, stamina and mana, whatever the player has outside. The raid keeps its own values, so it doesn't change the player's HP, stamina or mana outside either

### Fight
- One round (`mode: round`) or the rest of the room (`mode: room`). Every request names the raid, attempt, room and round that the player saw, and abandoning names the raid. If the player is elsewhere by now, the answer is 409 `CONCURRENT_MODIFICATION`
- The orders of a request count for the whole party and for this request only: one enemy to attack (otherwise the one with the lowest HP), one member to heal (otherwise the one with the lowest HP)
- The player fights with the stats, gear, template and potions of the moment of each request, and the companions with their current rows. There is no equipment lock
- A companion whose row was deleted during the raid stays behind and can't hold a room alone
- The player can be knocked out while the companions go on
- A room is lost when all have fallen, or if it isn't cleared after `AUTO_RESOLVE_MAX_ROUNDS` rounds

### After a Room
- Cleared: `COMPANION_TOKEN_SHARE` of the tokens of a guild expedition, rounded half up for each room. As in a guild, a room that was fought in one request from its first round counts `AUTO_RESOLVE_TOKEN_BONUS_PERCENT` more before that. A whole raid pays 21 tokens, or 26 with every room in one go, so four raids a week pay about as much as one expedition pays a guild member (86 to 96), and a set of equipment (420) takes four to five weeks. The party rests at once (20% HP, 30% stamina, 30% mana) and the fallen get up
- Lost: the same room begins again, with everybody at full strength. The third loss (`MAX_ATTEMPTS`) ends the raid as `failed`. Tokens of cleared rooms stay
- Last room cleared: its tokens include the completion bonus of a guild expedition, reduced by the same share. Status `completed`
- Kills count for the raid bestiary, those of summoned mobs too. No guild XP, no loot

### Cooldown
- Per theme: once a room is cleared, the same raid opens again 7 days after its start. A raid without a cleared room closes nothing
- The cooldowns of a guild don't count here, nor the other way round

## Tutorial System

Linear tutorial tracked by `tutorialStep` on Player (default 0). The numbers are in `packages/shared/src/constants/tutorialConstants.ts`, the texts in `apps/web/src/lib/tutorial.ts`.

Steps: 0 Welcome → 1 Starter weapon → 2 First fight → 3 Equip → 4 Skill points → 5 Save template → 6 Explore → 7 Attribute points → 8 Gather → 9 Travel → 10 Refine → 11 Craft → 12 Done → 13 Completed

- Active when `0 <= step < 13`; step -1 = skipped
- Steps 0 and 1 are one window in which the player picks a weapon. `POST /player/starter-weapon` equips it, creates a ready-made template if the player has none, puts headgear into the bag, places the first fight in the current zone and sets the step to 2. At any other step it only gives the weapon. Plan, headgear and monsters are in `STARTER_LOADOUT`, and every server hands out the same
- The first fight is two Field Mice and a Forest Rat. In 3,000 simulated fights per weapon the ready-made plan won at least 99.7% and kept 58 to 74% of the health, with the original `game_numbers` and with the newer rules for attributes alike. `firstFight.test.ts` in `packages/database` fails if a change to combat, to the starter gear or to these monsters spoils that
- Each step has a banner, and optionally a dialog, a tab pulse and a screen that opens by itself
- Advancement via `PATCH /player/tutorial`, one step at a time or to -1. Equip, Skill points and Attribute points pass by themselves when nothing is left to do
- At step 6 the server guides the exploration (100 turns, one ambush). Otherwise the tutorial is client-driven; no server-side action guards based on step

## Player Preferences

Per-player settings stored as columns on the Player model.

| Setting | Type | Range | Default |
|---|---|---|---|
| `combatLogSpeedMs` | int | 100–1000 (step 100) | 800 |
| `explorationSpeedMs` | int | 100–1000 (step 100) | 800 |
| `autoSkipKnownCombat` | bool | — | false |
| `defaultExploreTurns` | int | 10–10000 (step 10) | 100 |
| `quickRestHealPercent` | int | 25–100 (step 25) | 100 |
| `defaultRefiningMax` | bool | — | false |

- Updated via `PATCH /player/settings` (any subset, at least one field required)
- Validated via Zod at the route layer
- Purely client-side UX hints; no effect on server-side game logic

## Casino

- Token exchange: spend turns to get casino tokens
- Roulette: Socket.IO real-time rounds, bet placement, history tracking
- Round lifecycle managed server-side with scheduled resolution
