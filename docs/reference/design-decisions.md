### Turn Economy
- 1 turn/second regeneration
- 64,800 bank cap (18 hours)
- 86,400 starting turns for new players
- Lazy calculation: compute turns on request, not via cron
- Redis stores `last_regen_at` timestamp per player

### Combat Resolution
- Server-authoritative, instant resolution (max 100 rounds)
- D&D-style: d20 + modifiers vs defense
- Pure functions in `packages/game-engine` for testability
- Returns full combat log for client playback animation
- Mob prefix system for variant difficulty
- Combat templates for saved encounter strategies
- Boss encounters with multi-player signup and round-based resolution

### Exploration
- Per-turn probability model: `1 - (1 - p)^n`
- Player chooses turn investment via slider (10-10,000 turns)
- Room-based encounter sites with tier scaling
- Outcomes: ambush encounters, encounter sites (small/medium/large), resource nodes, treasure chests, zone exits
- All or nothing: load once, work it out in memory, save once (see "Actions in One Go" in `deployment.md`)

### Crafting & Items
- Crit system: base chance + skill level + luck stat
- Item rarity progression: common > uncommon > rare > epic > legendary
- Forge upgrade/reroll with sacrificial items
- Salvage for partial material refund (batch supported)
- Equipment durability with repair costs and max durability decay
- Inventory capacity limits with stash storage
- Item selling with bulk sell support

### HP & Resources
- Base HP + vitality scaling (5 HP per vitality)
- Passive regen: 0.4 HP/second
- Rest: spend turns for HP recovery
- Knockout/recovery state with turn cost to exit
- Stamina and mana as secondary resources

### Zone System
- Directed graph of zone connections
- Wild and town zones (crafting only in towns)
- Travel costs turns; breadcrumb free return
- Zone discovery and zone exploration progress tracking

### Auth
- Custom JWT (access + refresh tokens)
- Access token: 15 min expiry (configurable via `ACCESS_TOKEN_TTL_MINUTES`)
- Refresh token: 30 days sliding expiry (configurable via `REFRESH_TOKEN_TTL_DAYS`), rotated on refresh and stored in DB
- No external auth provider dependency
- The browser keeps both tokens in a cookie that the websites of all backends share (`apps/web/src/lib/session.ts`). Only the website's own scripts write and read it. The servers get the access token in the `Authorization` header.
- The cookie belongs only to the pages that need it (`apps/web/src/lib/sharedCookie.ts`), because `next.config.mjs` passes some requests on to the analytics service. Links from other pages to them have to load the page: `<a>`, not `<Link>`.
- What a player has already seen, such as the first-time popups, is shared in the same way (`apps/web/src/lib/seen.ts`).

### Guild System
- Guild creation, membership, join requests
- Role hierarchy: leader, officer, member
- Guild upgrades, specializations, projects, contracts
- Tax system, activity logging

### PvP Arena
- ELO-based matchmaking and rating
- Scout opponents before challenging
- Match history and notifications

### World Events & Bosses
- Timed world events with zone modifiers
- Boss encounters with multi-player signup
- Round-based boss resolution with contribution tracking

### Casino
- Roulette with Socket.IO real-time rounds
- Token exchange system

### Simultaneous Requests
- Most actions read, decide and then save, so two of the same moment could both decide on the old state: an item sold twice, a reward paid twice
- `asyncHandler` therefore runs the POST, PUT, PATCH and DELETE requests of one account one after another (`utils/actionQueue.ts`). A request waits up to 10 seconds and then gets 503 `ACTION_BUSY`. GET requests run side by side
- This queue only knows its own process. Whatever other players or a second process can change at the same moment needs a row lock from `utils/rowLocks.ts` or a conditional update (`updateMany` with the expected state, then a look at `count`), in the same transaction
- Order of the locks: the expedition or the round of the wheel, players, their guild, its project, the members of the expedition, an encounter site. All servers use this order, otherwise two of them can wait for each other. A transaction that changes more than one row of a player (items, gear, buffs, quests, turns, and so on) holds that player first. Read what you decide on after the lock. The same goes for a single change whose value comes from an earlier reading: it needs a lock before that reading or a condition
- Save in one transaction what belongs together. The next raid round, for example, can be forced as soon as this one is saved
- First take the step that nobody can take twice, then hand out what it earns. An expedition leaves a cleared room before anybody gets tokens or loot for it. Nobody can repeat what comes after such a step, so an error in one part must not stop the others (`tryStep`)
- Change stacks of items with `increment` and `decrement`. The loot of a raid or boss can arrive while its owner does something else
- A second process exists during every deploy, and the servers in other languages work on the same database. They lock the same rows
- An action in memory holds nobody until it saves, usually at its end. Then it locks rows in the same order: the player first, and a guild before its members. If somebody else has changed what it was about, it starts again (see "Actions in One Go" in `deployment.md`)
- Known gap: if one account acts on two processes at the same moment, actions without a lock can still mix. Examples are the forge, resting for stamina or mana, a scroll or potion that helps in two fights, a camp fight that starts in the moment another one ends there (it may begin with the old HP or without the lockout, or get lost), and the HP, stamina and mana that a journey saves at its end
