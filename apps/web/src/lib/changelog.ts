export interface ChangelogEntry {
  version: string;
  date: string;
  title: string;
  summary: string;
}

export const changelog: ChangelogEntry[] = [
  {
    version: '0.98',
    date: '2027-01-02',
    title: 'Made to Order',
    summary:
      'You no longer have to craft and forge every piece by hand to get a good one. Tap Order next to Craft, say how many rare, epic or legendary pieces you want, and crafting and forging go on until they are done. Before you order, you see what it takes on average, what you have, and how likely you are to get it with the number of crafts that you allow. The odds and the turns are the same as by hand, and the pieces that you already have stay untouched. Everything you craft or order can also go straight into your stash, even if your backpack is full.',
  },
  {
    version: '0.97',
    date: '2027-01-02',
    title: 'The Road Comes to Life',
    summary:
      'The scenes on the road now play out before your eyes. Your hero walks up in the gear that you wear, and the others are there too: the ferryman in his boat, the goblin at his barrier, the courier on her horse. You can choose at once or watch first. After that you see what comes of your choice before you read it: coins fly, a bridge holds or breaks, a coffin opens, and a camp that you find comes into view with everybody who lives there. Tap the picture if you would rather read on.',
  },
  {
    version: '0.96',
    date: '2027-01-02',
    title: 'Raids in Motion',
    summary:
      'Raids for one player now come to life like camps. Your whole party stands on the stage, and everybody runs up, shoots, casts, heals and gets hit in turn, with the animations of their moves. The six companions have figures of their own, and you already see them where you hire them: Torvin behind a shield, Tamsin with a bow, Ragna with a great axe. When you fight a room in one go, you watch it round by round, or skip to the end. To choose whom everybody attacks and who gets the heals, tap the figure. And in every fight, health now falls with each single blow, and a hero who is defeated lies on the ground.',
  },
  {
    version: '0.95',
    date: '2027-01-02',
    title: 'Roads With Decisions',
    summary:
      'Explorations and journeys can now end with a short scene that asks what you want to do: an injured bandit at the roadside, a goblin who collects a toll, a kettle that nobody is watching. Every option shows its price, what can come of it and how likely that is. How the story goes, you only find out afterwards. Some choices change a zone for a day, for you alone, and some people remember what you did. A scene waits until you have decided or leave the zone, and none of them can knock you out. There are 41 to find.',
  },
  {
    version: '0.94',
    date: '2027-01-02',
    title: 'Arrows, Bolts and Blades',
    summary:
      'Every attack is animated now, and looks like the weapon in your hand. With a bow you shoot arrows, with a staff you throw magic bolts, and with a sword, a dagger or a mace you run up and strike. All other moves have animations of their own: Meteor Strike brings down a meteor, Blizzard a storm of ice, and Frost Nova freezes the ground. The monsters answer in their own way: wolves bite, golems smash, shamans throw fire, and archers shoot back. The picture of your move appears above your head and next to its name, and Light, Normal and Heavy Attack have pictures of their own for bows and staffs. Damage, health and effects change when the blow lands. You see all this in camps, ambushes, training, the arena and the Endless Dungeon.',
  },
  {
    version: '0.93',
    date: '2027-01-02',
    title: 'Spoils of the Dungeon',
    summary:
      'In the Endless Dungeon you now find what its monsters carry: fangs from wolves, silk from spiders, and more from an Elite or a Mini-Boss. The deeper the floor, the more often each of them drops something. Different bonuses now bring you deeper than always the same one: a bonus that you take again adds only half of what it added the time before, and Battle Rhythm brings back 20% more stamina and mana each round instead of 40%. What heals or refills you at once still works in full every time. From the next dungeon on, the Mini-Boss of a family leads every 10th floor, with its own name and picture. The computer players in the ranking no longer get as deep as before.',
  },
  {
    version: '0.92',
    date: '2027-01-02',
    title: 'Open the Chest',
    summary:
      'When the last monster of a camp has fallen, the chest it was guarding drops onto the stage: a wooden one in camps with one or two rooms, a golden one in larger camps. Open it, and everything in it turns up one piece after the other, with its picture and with a recipe if you are lucky. The loot no longer shows before the fight is over. If your backpack has no room for all of it, you choose what to keep after you have seen the chest. Long names of attacks and characters no longer run off the screen of a phone.',
  },
  {
    version: '0.91',
    date: '2027-01-02',
    title: 'Every Monster Redrawn',
    summary:
      'All 134 monsters have new pictures, livelier, clearer and each with a shape of its own. And now you see at a glance what you are up against: a Gigantic Woodland Bandit carries a whole pine tree, a Tough Skeleton fights from inside a treasure chest, a Swift Cursed Villager comes riding on a pig, and everything Spectral is a ghost. Each of the ten prefixes changes the look of every monster in camps, ambushes, training and the Endless Dungeon. The bestiary collects the variants that you have met. In the raids, all monsters are larger, and the four bosses have twice the detail. The 15 pieces of the Vanguard, Sharpshooter and Arcanist sets have pictures of their own instead of borrowed ones, and your hero wears them in fights. Every combat move has its own picture too, from the nova of Frost Nova to the blades in Whirlwind.',
  },
  {
    version: '0.90',
    date: '2027-01-01',
    title: 'Your Move',
    summary:
      'Camps can now be fought move by move. Choose Round by Round and you see what the monsters have announced and the next move of your template. Play it, or tap any other move that you have learned, a potion or the monster you want to hit. You can leave the rest to your template at any time. A room that your template wins alone still counts for 50% more loot in the chest, also if you only watch it round by round. A decision of your own makes that room pay its ordinary loot. Your moves stay in two rows at the bottom of the screen, those for emergencies and your latest ones first, and a panel shows all of them.',
  },
  {
    version: '0.89',
    date: '2027-01-01',
    title: 'Jewellery Sets',
    summary:
      'Eighteen rings, necklaces, and charms now form four sets: Might for power, Stone for health, Wind for dodging, and Fortune for Luck. Two pieces of a set give a small bonus, three a bigger one, in every kind of fight. Three of the pieces are new: the Golem Band, the Windsong Necklace, and the Clover Pendant. Look for their recipes in the chests of golems, harpies, and fae. There is more to hold in the other hand, too: the Fae Orb and two grimoires add magic power, the Naga Scale Buckler helps you hit, and no shield is stronger than the Mithril Bulwark. Tailors, leatherworkers, and armorsmiths can make them, and monsters from level 12 on can drop them. The Ancient Staff is a new weapon for Magic level 30. The wiki has a page about the sets.',
  },
  {
    version: '0.88',
    date: '2027-01-01',
    title: 'The Endless Dungeon',
    summary:
      'A dungeon without a last floor has opened in the Combat menu. Its monsters match your level and get stronger with every floor. After each floor you take one of three bonuses and go deeper, or leave with your loot. A defeat costs half of it. Let your template fight for 50% more loot, or play round by round: you see what the monsters have announced and the next move of your template, and can replace it with one of your own. Everybody meets the same monsters for a week, and a ranking shows who got deepest. A new dungeon opens every Monday.',
  },
  {
    version: '0.87',
    date: '2027-01-01',
    title: 'Gear Worth Choosing',
    summary:
      '92 pieces of equipment have new values, so that shields, gloves, belts, jewellery, expedition sets and the rewards for defeating whole monster families are all worth wearing for somebody. Jewellery with power now helps melee, ranged and magic alike. Luck on equipment gives critical hits, just like the attribute, so most pieces carry less of it. Bonus stats from drops, crafting and the forge are fairer: every slot has its own list, their size follows the level of the piece, and none comes twice before you have all the others. The forge shows what a piece can get. Bonuses on equipment that you already own stay as they are.',
  },
  {
    version: '0.86',
    date: '2027-01-01',
    title: 'Raids for One Player',
    summary:
      'The four raids no longer need a guild. From level 15 on, the new Raids tab lets you hire up to four companions for gold and fight the rooms with them, one round at a time or a whole room at once. You choose whom the party attacks and who gets the heals, and you fight with your own combat template. A lost room can be tried again, until the third loss ends the raid. Each of the four opens once a week. All four together pay about as many tokens as one guild expedition, for the same three equipment sets. The raid bestiary now counts your kills and shows the current strength of every monster.',
  },
  {
    version: '0.85',
    date: '2027-01-01',
    title: 'Announced Attacks',
    summary:
      'Every monster in camps, ambushes and training now announces its strong attack one round ahead. A sign above it shows the attack, its kind and about how much damage it will do to you. Counter stops physical attacks, Ward stops magic ones, and a monster that is stopped loses its next move. Combat templates can do that for you: up to five reactions per template watch for announced attacks, the number of enemies and weak targets, and every attack on a single enemy can choose whom it hits. On average monsters do as much damage as before, but nobody can count out any more when the strong attack comes. The wiki has a new page about combat templates. Repaired in camps and expeditions: when a template has run out of a potion, the move that replaces it costs its stamina or mana only once, and Counter, Ward and Defend protect you.',
  },
  {
    version: '0.84',
    date: '2027-01-01',
    title: 'The Fight Stage',
    summary:
      'Fights now happen on a large stage in front of the place where you meet your enemies. Your character stands there in the armour you wear, with your own weapon and shield, and opponents in the Arena and in sparring show what they wear. Every hit, miss, block and heal appears right at the figure it belongs to, in camps, ambushes, the Arena, sparring and training. Sparring with friends works again, and the Training Grounds always list their opponents.',
  },
  {
    version: '0.83',
    date: '2027-01-01',
    title: 'Straight into the Fight',
    summary:
      'New characters now start with a fight. Kessa hands over a weapon and a ready-made combat plan, and a nest of vermin is waiting right outside. Equipment, talents and templates are explained afterwards, when there is something to use them for, and steps with nothing left to do pass by themselves. The Explore screen shows how hard a zone is in stars, as the map does, instead of a minimum level that was never right.',
  },
  {
    version: '0.82',
    date: '2027-01-01',
    title: 'Every Attribute Counts',
    summary:
      'Three new attributes join the old six: Spirit for more stamina and mana, Speed for second hits and the first move, and Perception for more finds while exploring. Luck now gives critical hits and counts in crafting and gathering. In guild expeditions, Evasion can halve the attacks that always hit. World bosses can miss, but hit 50% harder. A point of Vitality gives 3 health instead of 5, every level gives 1, and resting heals a share of your health no matter how much Vitality you have. Every character has received 40 quest tokens, the price of an Attribute Reset Scroll, for anyone who wants to spend their points again.',
  },
  {
    version: '0.81',
    date: '2027-01-01',
    title: 'Cleaner Pictures',
    summary:
      'Monsters, items and materials no longer have white marks around them or see-through spots in their light parts. The Goblin Chieftain, four monsters of the guild expeditions and two mana potions had no picture at all, and now they have one.',
  },
  {
    version: '0.80',
    date: '2026-12-31',
    title: 'A Fairer Balance',
    summary:
      'Armour and weapons now ask for attributes: strength for plate and melee, dexterity for leather and bows, intelligence for cloth and staffs. Whatever you already wear stays on, and an Attribute Reset Scroll gives your points back. New armour, bow and staff values make the Arena much fairer for melee and ranged fighters. Ordinary monsters can drop gear of their own level, those from level 20 on hit harder, and roads have fewer ambushes. Guild expeditions start at level 15, three of their four themes are easier, and two or four pieces of an expedition set now give the bonuses that the shop promises, in expeditions only.',
  },
  {
    version: '0.79',
    date: '2026-06-30',
    title: 'Encounter Chest Reward Balance',
    summary:
      'Encounter site chests now better match the crafting materials tied to the enemies inside them. Bandit camps prioritise Bandit Cloth over piles of Stolen Coin, zone-specific chests now surface progression drops like Warg Hide, Fae Silk, Spectral Silk, Croc Hide, Goblin Gold, Cut Gem, and Dark Crystal in the places that need them, and unused lore drops no longer crowd out practical crafting rewards.',
  },
  {
    version: '0.78',
    date: '2026-06-29',
    title: 'Sharper Family Tracking',
    summary:
      'Exploration family tracking now respects your selected tier instead of jumping straight to the highest unlocked tier. If a tracked family does not have enemies at that tier, the run uses the highest matching family tier below it and pauses zone exploration progress with a clear warning, so targeted material hunts stay useful without giving lower-tier fights full progression credit.',
  },
  {
    version: '0.77',
    date: '2026-06-24',
    title: 'Vex Trophy Exchanges',
    summary:
      'Vex has set up camp at the World Events board. Trade world boss trophies for new boss-themed gear, permanent one-time item tempering, max durability boosts, and boss stones that enhance boss-crafted equipment. The Vex screen includes category filters, target item selection, and new dialogue so world boss rewards have a clearer upgrade path.',
  },
  {
    version: '0.76',
    date: '2026-06-22',
    title: 'Encounter Site Combat Log Clarity',
    summary:
      'Encounter site combat logs are easier to audit and share. Copy Log now works for encounter site rooms in live fights and combat history, enemy attacks expose their raw damage rolls, and copied encounter logs include defensive turns, chest rewards, recipes, XP, and loot details so shared transcripts match what happened in the room.',
  },
  {
    version: '0.75',
    date: '2026-06-22',
    title: 'Encounter Site Elites & Mini-Bosses',
    summary:
      'Encounter sites now feature promoted Elites and Mini-Bosses that keep their base creature identity while gaining tougher stats, clearer role labels in combat logs, and more dangerous encounter-site abilities. Three-room and larger sites guarantee late-room Elite pressure, with Mini-Bosses appearing as final-room threats. Completing sites with promoted mobs now improves the final chest with extra material rewards, while ordinary exploration can also roll Elite variants for added variety.',
  },
  {
    version: '0.74',
    date: '2026-06-22',
    title: 'Smarter Resting',
    summary:
      'Quick rest now works when HP is full but stamina or mana is still low, and it spends enough turns to refill those resources as far as your turn bank allows.',
  },
  {
    version: '0.73',
    date: '2026-06-21',
    title: 'Encounter Site Recipe Rewards',
    summary:
      'Encounter site end chests now have a separate chance to drop a copy of that family\'s advanced weapon or armour while keeping the recipe itself rarer. Recipe unlock chances have been reduced slightly, but item-copy drops can appear more often, so you can farm sites for pieces like the Goblin King\'s Crown while still working longer to learn how to craft your own.',
  },
  {
    version: '0.72',
    date: '2026-06-21',
    title: 'Docked Action Bars',
    summary:
      'Crafting, Gathering, and the Forge now keep their main action within easy reach. Once you pick a recipe, gathering node, or forge item, its primary controls dock to a bar pinned just above the bottom navigation, so you no longer have to scroll back down past long lists to craft, gather, or upgrade. The list and detail content scroll behind the bar, and the chat button shifts up to stay clear of it.',
  },
  {
    version: '0.71',
    date: '2026-06-21',
    title: 'Stronger Stamina Potions',
    summary:
      'Stamina potions are now much more useful in combat. Tier 1, Tier 2, and Tier 3 stamina potions restore 75, 100, and 150 stamina, and they can be used even when you are below the 5 stamina action cost. The action cost is still paid correctly in duels, raids, and boss fights, so a potion can bridge you back into heavier stamina skills without becoming free.',
  },
  {
    version: '0.70',
    date: '2026-06-20',
    title: 'Skill Tree Action Details',
    summary:
      'Skill tree action unlocks now show the practical combat details you need before spending points. Talent action nodes list their stamina or mana cost and, when relevant, damage scaling such as stronger single-target attacks or lower-damage area attacks. This makes it easier to compare choices like AoE coverage against focused single-target damage directly from the skill tree.',
  },
  {
    version: '0.69',
    date: '2026-06-20',
    title: 'Discord Item & Mob Lookups',
    summary:
      'The Pocketrealm Discord now has public /item and /mob lookup commands for quick game-reference cards. Use /item with an item name to see its type, slot, stats, requirements, drops, and crafting source information. Use /mob with a monster name to see where it appears, what it drops, and its flavour text without revealing combat stats. Both commands support fuzzy matching and seasonal labels, so close searches and seasonal content are easier to understand.',
  },
  {
    version: '0.68',
    date: '2026-06-19',
    title: 'Discord Message Polish',
    summary:
      'The Pocketrealm Discord bot messages have had a visual refresh. Profile, turns, skills, rank, support, notification, and welcome messages now use Discord\'s cleaner card layout for consistent, easier-to-read formatting that matches the duel cards. Server admins can also map each message type to a custom server emoji for a more branded look. This is a presentation update, so the information and commands are unchanged.',
  },
  {
    version: '0.67',
    date: '2026-06-17',
    title: 'More Discord Alerts',
    summary:
      'You can now opt into Discord DMs for far more than turn alerts. Run /notify in the Pocketrealm Discord to toggle DMs for PvP attacks, PvP scouts, bosses appearing, bosses being defeated, expeditions recruiting, and expeditions finishing, each one off until you switch it on. Every alert links straight to the right screen in-game. Link your account with /link first if you have not already.',
  },
  {
    version: '0.66',
    date: '2026-06-17',
    title: 'Discord Duel Replay Clarity',
    summary:
      'Discord friendly duel replays are easier to follow and audit. Replay pages now update in the same message with previous and next controls, show compact HP, mana, and stamina bars for both fighters, include hit chance and roll breakdowns, and hide redundant regeneration-only entries. Crippling Shot now pins players in PvP by forcing the target to defend, then grants two rounds of pin immunity after the effect wears off so it cannot be chained forever.',
  },
  {
    version: '0.65',
    date: '2026-06-15',
    title: 'Discord Turn Alerts',
    summary:
      'You can now opt in to a Discord DM when your turn bank fills up, so banked regen stops going to waste while you are away. Link your account with /link, then run /notify in the Pocketrealm Discord to toggle alerts on or off. Enabling one sends a confirmation DM, and you get nothing until you turn it on. More notification types can be added later; for now it covers turns reaching their cap.',
  },
  {
    version: '0.64',
    date: '2026-06-03',
    title: 'Support Links & Bug Reports',
    summary:
      'Pocketrealm now has clearer help paths in-game and on the homepage, including Wiki and Discord links when a Discord invite is configured. Players can submit bug reports from inside the game with screen, browser, realm, and season context attached automatically. Staff now have an Admin Support screen for reviewing reports, applying Codex triage decisions, tracking saved staff notes, and turning real game-wide issues into GitHub follow-up without sending every player directly to the issue tracker.',
  },
  {
    version: '0.63',
    date: '2026-06-03',
    title: 'Combat Balance Tuning',
    summary:
      'Enfeeble has been retuned from a flat attack penalty to a 35% outgoing damage reduction for 3 rounds. This keeps the spell meaningful as a template choice without collapsing low-damage attacks to minimum damage.',
  },
  {
    version: '0.62',
    date: '2026-06-01',
    title: 'Encounter Site Quest Progress',
    summary:
      'Slaying monsters in encounter sites now counts toward weekly monster-slaying quests. Auto-resolved and manual room clears both update quest progress immediately, and repeated room-finalization requests no longer double-count kills or rewards.',
  },
  {
    version: '0.61',
    date: '2026-05-28',
    title: 'Faster Exploration and Travel',
    summary:
      'Exploration and travel actions now run through a shared activity worker pool, improving responsiveness when multiple players act at the same time. Travel ambush logging and exploration result persistence were also streamlined to reduce action delays.',
  },
  {
    version: '0.60',
    date: '2026-05-23',
    title: 'Resource Prospecting',
    summary:
      'Exploration now supports resource prospecting, letting you focus searches toward mining, woodcutting, or foraging nodes instead of encounter sites while keeping ambush risk in the mix. Targeting starts modestly and improves as your gathering skill catches up to the node tier, making resource routes more reliable without removing broad exploration.',
  },
  {
    version: '0.59',
    date: '2026-05-14',
    title: 'Navigation, Onboarding, and Town Recovery',
    summary:
      'Explore now opens to the Map, Home navigation is tighter, onboarding prompts queue more calmly, chat stays clear of mobile action controls, and desktop layouts make better use of wider screens. If you are knocked out and wake up in town, crafting and forge screens now update immediately instead of showing the old zone facility state until refresh.',
  },
  {
    version: '0.58',
    date: '2026-05-12',
    title: 'Guild Chat',
    summary:
      'Guild members now get a dedicated Guild tab in the chat panel, with its own history, unread count, and pinned message support. The tab appears automatically when you join or create a guild, disappears when you leave, and stays scoped to your current guild so old guild messages do not leak into the wrong chat.',
  },
  {
    version: '0.57',
    date: '2026-05-09',
    title: 'Encounter Site Loot Rebalance',
    summary:
      'Encounter site chests now better match the family you clear. Full clears guarantee a family-signature material such as Spider Silk, Boar Hide, Wolf Pelt, Stolen Coin, or Ancient Bark, while generic ore, logs, and herbs have been removed from non-thematic site rewards. Treants can still yield logs, and mining-themed families such as Golems and Goblins can still yield ore. This makes spider nests, boar territories, bandit camps, and similar sites feel more reliable for targeted material farming.',
  },
  {
    version: '0.56',
    date: '2026-04-27',
    title: 'Realm Rankings & World Activity',
    summary:
      'Realm Rankings are now public on the homepage and at /rankings, with all-time and weekly leaderboards, seasonal Hall of Fame archives, and Crown Collectors for weekly crown totals. Weekly crowns track top performers across player leaderboard categories. World chat now separates notable game activity from normal conversation: rare loot, craft crits, zone discoveries, achievements, and boss defeats can appear in a compact activity shelf, and nearby NPCs can react to relevant accomplishments.',
  },
  {
    version: '0.55',
    date: '2026-04-24',
    title: 'Security, Stash & Exploration Polish',
    summary:
      'Stashing an item from its card now removes or updates that card immediately instead of waiting for a refresh. The combat template picker is cleaner, hides undiscovered talent actions, and groups core combat choices separately from utility actions. Discovering a new zone exit now pauses exploration playback with a dedicated discovery modal. Security has been tightened across sessions, chat, guilds, bosses, casino, and exploration: chat access now follows your current zone/guild, password changes and logouts disconnect active sockets, registration has stronger abuse protection, and unrelated players see less private boss/casino/exploration detail. The wiki now includes Turns & Regeneration and updated Champion and exploration rules.',
  },
  {
    version: '0.54',
    date: '2026-04-24',
    title: 'Seasonal Realms Foundation',
    summary:
      'Pocketrealm now has the foundation for limited-time seasonal realms. Preseason characters continue separately, but when a season is opened you will be able to create a fresh seasonal character, switch between realms in Settings, and compete on season-specific leaderboards. Seasons now have their own starter content, Hall of Fame archives, end-of-season rewards, and merge support for carrying eligible progress back to Preseason. Seasons may not be open immediately, but the groundwork for fresh-start races and separate seasonal progression is now in place.',
  },
  {
    version: '0.53',
    date: '2026-04-20',
    title: 'Support Pocketrealm & Champion Perks',
    summary:
      'Support Pocketrealm is now live as a one-time purchase that grants 30 days of Champion time and stacks if you buy it again. Champion perks now properly apply across turn regeneration, backpack space, combat templates, crafting, gathering, hidden caches, and boss rewards. The settings screen now shows support purchase history, a clearer active Champion status, and a proper success confirmation after checkout. Champion titles also support reusable special styles, with the Support Pocketrealm Champion title now showing its rainbow effect anywhere player titles appear, including achievements, chat, arena, and leaderboards.',
  },
  {
    version: '0.52',
    date: '2026-04-17',
    title: 'Account Settings & Security',
    summary:
      'Settings is now split into separate Account and Game tabs, so account management no longer sits mixed in with gameplay preferences. You can now change your email address and password from inside the game, check whether your email is verified, and resend the verification email without leaving the settings screen. The email update flow also avoids a confusing error if you submit your current address unchanged.',
  },
  {
    version: '0.51',
    date: '2026-04-14',
    title: 'Exploration Family Tracking',
    summary:
      'Exploration now supports mob family tracking. Once you have discovered a family in a zone, you can toggle tracking on the exploration screen and focus your runs toward that family for better material farming, such as hunting spiders for silk. Tracking still respects zone tier unlocks, keeps non-family outcomes like resources and exits in the pool, and lowers total combat and site yield so normal exploration remains better for broad progression. Zone data now refreshes more reliably after exploration, and tracking gracefully falls back to normal behavior if a saved selection no longer applies to your current tier.',
  },
  {
    version: '0.50',
    date: '2026-04-14',
    title: 'Guild Economy & Quest QoL',
    summary:
      'Guild progression has been rebalanced to make group play smoother and more rewarding. Guild projects now rely on member contributions instead of draining the treasury, contracts pay out much larger rewards and now grant renown, expedition cooldowns are tracked per player instead of blocking the whole guild, and active-member boosts now scale more smoothly. Guilds also earn XP from boss participation, treasury capacity has been increased, and expedition requirements and costs have been retuned. On the quality-of-life side, quest completion notifications now appear immediately when you finish them, and overflow loot handling is more reliable when claiming rewards or moving on to travel.',
  },
  {
    version: '0.49',
    date: '2026-03-23',
    title: 'Early Leveling Rebalance',
    summary:
      'The XP curve for levels 1–9 has been flattened so new players progress faster through the opening zones. Level 2 now requires 80 XP (down from 400) and level 5 needs 1,250 XP (down from 2,500); level 10 and above are unchanged. Forest Edge mobs have received a small accuracy and damage buff to keep early fights engaging during quicker leveling.',
  },
  {
    version: '0.48',
    date: '2026-03-20',
    title: 'Encounter Site XP & Polish',
    summary:
      'Encounter sites now grant combat skill XP for every mob you defeat, matching the zone combat XP pipeline. XP is awarded when a room is cleared (not on defeat) and split by your weapon\'s attack skill. The combat history tab shows XP earned and full chest contents (rarity, materials, recipes) instead of a generic message. Chest rewards now properly merge with existing inventory stacks. The template quick-switch dropdown is available during manual combat rounds and between rooms. Fixed an issue where the Continue button was unclickable after skipping auto-resolve playback.',
  },
  {
    version: '0.47',
    date: '2026-03-20',
    title: 'Encounter Site Rework',
    summary:
      'Encounter sites have been completely rebuilt as multi-room dungeons. Each site is divided into rooms that you clear one at a time, choosing between auto-resolve (template-locked, earns a chest loot bonus) or manual round-by-round combat. HP, stamina, and mana carry between rooms but regenerate naturally while you\'re between fights. Splash Cascade makes missed attacks bounce to other enemies in the room, each re-rolling hit chance against a new target. Mobs decay over time. If all remaining rooms decay, the site auto-clears and you receive your chest reward. Chest rarity scales with room count: more rooms means better loot. Combat logs now show detailed hit breakdowns including accuracy rolls, dodge checks, and splash chains. Combat history tracks encounter room fights with source filtering. An activity lockout prevents starting other actions while you\'re mid-site.',
  },
  {
    version: '0.46',
    date: '2026-03-19',
    title: 'NPC Expansion & Zone-Aware Dialogue',
    summary:
      'Thornwall and Millbrook now have their own distinct NPCs. Crafting benches show the correct town\'s smith, artisan, or jeweller depending on where you are. Eight new characters join the world: Nella Sable (Millbrook artisan), Orin Facet (Millbrook jeweller), Dorren Ashforge (Thornwall blacksmith), Sera Voss (Thornwall artisan), Maren Glint (Thornwall jeweller), Callum Dross (Thornwall herbalist), and Sergeant Hale (Thornwall guard). Aldric Voss now runs the Quest Board, Bram Holloway comments on your sales in the Inventory, Gavrik greets you when joining a guild, and Captain Darrow watches over the Zone Map. A mysterious figure may occasionally appear during exploration. Nearly 200 items now have flavour text, covering all armor sets, resources, and consumables.',
  },
  {
    version: '0.45',
    date: '2026-03-19',
    title: 'Lore & Flavour Text',
    summary:
      "NPCs now have much more to say. Every shopkeeper, crafter, and guide in Millbrook has expanded dialogue with lines that rotate without repeating. Visit a zone often enough and NPCs will comment on where you've been. Three new settings toggles (NPC Dialogue, Item Flavour Text, Bestiary Lore) let you disable any flavour text you find distracting. Zone descriptions, NPC speech bubbles, and bestiary lore sections are now collapsible to keep the UI clean on smaller screens.",
  },
  {
    version: '0.44',
    date: '2026-03-18',
    title: 'Push Notifications',
    summary:
      "Stay in the loop even when you're away. The game now sends push notifications for PvP attacks, boss round results, world boss spawns, and guild expedition launches. Tapping a notification deep-links you straight to the relevant screen. Per-type notification preferences in Settings let you mute categories you don't care about, and notifications are automatically suppressed when the app is already in focus.",
  },
  {
    version: '0.43',
    date: '2026-03-16',
    title: 'UI Fixes & Quality of Life',
    summary:
      "Exploration's max turns button now correctly reflects the 2,500-turn cap instead of showing a hardcoded 5,000. The casino displays your bet count and max bet amount, disabling the button when you hit the limit. A new \"Forge Destruction Confirmation\" setting lets you choose which rarity threshold triggers a confirmation dialog. Item stats like magic power, ranged power, luck, crit chance, and crit damage now show properly in both Inventory and Equipment views.",
  },
  {
    version: '0.42',
    date: '2026-03-16',
    title: 'Performance Optimization',
    summary:
      'Combat, exploration, and gathering should all feel noticeably faster. Behind the scenes, the server now does roughly half as much work per fight by caching equipment stats, batching lookups, and running post-combat rewards in parallel. Encounter sites, ambushes, and PvP all benefit. Crafting and other actions now show a clear error message when something goes wrong instead of a generic "Internal Server Error". Fixed an issue where rapid actions could incorrectly trigger a "too many requests" error.',
  },
  {
    version: '0.41',
    date: '2026-03-15',
    title: 'Durability Overhaul',
    summary:
      'Equipment durability has been reworked to make gear maintenance a meaningful part of progression. Degradation is now 3x faster (items break in ~317 fights instead of ~950), and elite/prefixed mobs wear your gear down 50% faster than normal enemies. Repair costs now scale by item tier (T1: 50 turns up to T5: 150 turns) with a 1.5x surcharge for broken items. Each repair slightly reduces an item\'s max durability based on rarity: common gear loses up to 5 max durability per repair while legendary items lose only 1. When max durability hits zero, the item is permanently destroyed and unequipped. A warning appears when durability drops below 10%, and the repair modal shows destruction risk. Choose your battles wisely and keep your best gear in good shape.',
  },
  {
    version: '0.40',
    date: '2026-03-14',
    title: 'Security Hardening & Balance Pass',
    summary:
      'A major round of under-the-hood improvements. Dozens of race conditions, transaction gaps, and edge cases have been fixed across combat, crafting, travel, guilds, expeditions, and the casino to make the game more fair and resilient. On the balance side: the XP curve has been retuned, PvP no longer costs you gold or knocks you out, flee chances and combat values have been adjusted, resource regeneration now scales more smoothly, mana potions have a proper T1–T5 progression, and world boss and event tuning has been revisited. A batch of 14 smaller balance tweaks rounds things out.',
  },
  {
    version: '0.39',
    date: '2026-03-13',
    title: 'Talent Tree Rebalance & AoE Actions',
    summary:
      'The General talent tree has been reworked into the Survival tree, focused on combat durability instead of crafting bonuses. Every combat tree now unlocks an AoE action at Tier 2 (Cleave, Scatter Shot, Frost Nova) with stronger AoE upgrades at Tier 3 (Whirlwind, Volley, Blizzard). New mechanics: Crippling Shot pins enemies so they skip their next attack, Scatter Shot and Volley suppress enemy accuracy, and Rally grants a group-wide defence buff in raids. AoE damage multipliers have been reduced across the board to balance multi-target power. Chain Lightning has been removed and replaced by Blizzard. Survival tree highlights include Brace and Thick Skin for damage reduction, Second Wind for low-HP regeneration, Rally as a group support action, and the Bulwark capstone for combined HP and defence bonuses. The wiki combat actions page now shows full effect details (stat, modifier, duration) in the table.',
  },
  {
    version: '0.38',
    date: '2026-03-12',
    title: 'Game Wiki',
    summary:
      'A comprehensive public wiki is now available at /wiki with 31 pages covering every game mechanic in full detail. All formulas, constants, and calculations are pulled directly from the source code, so the wiki is always accurate and up to date. Sections cover Combat (damage, hit chance, crits, actions, buffs, defensive mechanics, mob prefixes), Bosses and Expeditions (encounters, threat, contribution, raids), PvP (combat differences, ELO rating), Progression (XP curves, efficiency caps, skill points), Resources (HP, stamina, mana, flee mechanics), Items (rarity, drop tables, forge, durability, inventory), Crafting (crit system, gathering, salvage), and Exploration (probability model, room generation, mob tiers, zone progression). The wiki uses the same RPG art style and pixel art as the game itself.',
  },
  {
    version: '0.37',
    date: '2026-03-12',
    title: 'Expedition Auto-Resolve & Attempt History',
    summary:
      'Officers and leaders can now auto-resolve an expedition room instantly before the first round fires. Your templates are locked for the duration, but you earn a 25% token bonus on a successful clear. An auto-advance toggle lets you fire rounds every 10 seconds without clicking. Expedition history now shows per-attempt logs: after a wipe, you can review the full round-by-round combat log for each attempt while the expedition is still active, not just after it ends. The taunt action now correctly drops its threat bonus when the 2-round duration expires instead of holding aggro permanently.',
  },
  {
    version: '0.36',
    date: '2026-03-12',
    title: 'Potions, Threat & Expedition UX',
    summary:
      'Three new potion types work in both solo combat and expeditions: Cleansing Potion removes stat debuffs and magic DOTs, Resist Potion buffs defence and magic defence, and Elixir of Power boosts attack damage. All potions trigger potion sickness. Conditional templates now fall back to the else-branch when a potion can\'t fire (sickness, empty stock, or nothing to cleanse) instead of wasting your turn. A new threat meter on boss encounters and expeditions shows who has aggro. Expedition round logs now show only the latest round between the enemy status and your party, with previous rounds collapsed below. No more scrolling past 30 rounds of history to see your team.',
  },
  {
    version: '0.35',
    date: '2026-03-11',
    title: 'Expedition Combat Polish',
    summary:
      'Monsters in expeditions now use the same mode-aware hit system as the rest of the game, so evasion tanks are viable in dungeon runs. Mob spells like root and fear force affected players to defend, and boss abilities like Rally and Summon Adds make late rooms more dynamic. DOT effects now tick properly between raid rounds, and effect pills throughout the UI are easier to read at a glance. Dungeon rooms show randomised theme names instead of generic tier labels.',
  },
  {
    version: '0.34',
    date: '2026-03-11',
    title: 'Guild Expeditions',
    summary:
      'Guilds can now launch multi-room dungeon expeditions. Sign up with your guildmates, then fight through themed rooms of increasing difficulty. Four Tier 1 themes are available at launch: Webwood Hollow, Fungal Depths, Verdant Ruins, and Ember Caverns, each with their own mob roster and flavour. Rooms scale in size and danger, ending with a boss encounter. Loot is distributed at the end based on contribution.',
  },
  {
    version: '0.33',
    date: '2026-03-10',
    title: 'Combat Balance Remediation',
    summary:
      'Hit chance now scales by combat mode, so open-world fights, PvP, and bosses can each be tuned separately. Early monsters should feel fairer to hit, dodge-heavy builds are less likely to create miserable nat-20-only fights in normal PvE, and anti-evasion counterplay is clearer when you need it. Starter combat has been smoothed out, the tutorial equip step now completes correctly after you equip your starter weapon, and the Wayfinder Buckler art has been added.',
  },
  {
    version: '0.32',
    date: '2026-03-09',
    title: 'First-Visit Tutorials & UI Polish',
    summary:
      'Seven new screens now greet you with a quick tutorial on your first visit: Guilds, Equipment, Bestiary, Achievements, Zone Map, World Events, and Quests. All tutorial and modal popups now render correctly in the centre of the screen instead of getting pushed off by scrollable content. The changelog no longer appears over the new-player tutorial on first login.',
  },
  {
    version: '0.31',
    date: '2026-03-08',
    title: 'Playback Overhaul & Multi-Hop Travel',
    summary:
      'Combat, exploration, and travel playback now share a unified replay surface that stays pinned at the top of the screen. No more scrolling to find your fight. The Arena, Training Grounds, Friends sparring, and encounter sites all use the same sticky playback region. Map travel supports multi-hop routes: click any discovered zone and the game auto-paths through intermediate zones, showing hop-by-hop travel playback with ambush encounters along the way. The map action area is now a top primary-action region with Explore and Travel always reachable, swapping into playback during travel.',
  },
  {
    version: '0.30',
    date: '2026-03-08',
    title: 'Quest Shop & Combat Buffs',
    summary:
      'Spend your hard-earned Quest Tokens at the new Quest Shop! Buy combat scrolls (Combat Power, Iron Skin, and Durability Shield) that boost your stats for a set number of fights. Reset your attributes, talents, or XP rate for a price. Teleport to any discovered zone, set a new home town, or reroll a guild contract you don\'t like. Unlock prestige titles tied to achievements. Use a Bestiary Tome to reveal mob prefix details you haven\'t discovered yet. Active buffs show as badges on combat, crafting, gathering, and forge screens so you always know what\'s boosting you. Forge Protection scrolls save your item on a failed upgrade. Forge Luck scrolls increase your success chance.',
  },
  {
    version: '0.29',
    date: '2026-03-07',
    title: 'Friends & Social',
    summary:
      'Add friends, send mail, and spar. Search for players by name (partial, case-insensitive) and send friend requests. View their profile (level, equipment, and online status). Challenge friends to a friendly spar for 200 turns: full combat with playback, no ELO or consequences. Losers get a cheeky system mail. Send text mail to friends for 25 gold (the game\'s first gold sink). Inbox, sent, compose with reply support. Block players to remove them from your friends list and hide yourself from their search results. The Guild tab is now a Social hub with Guild, Friends, and Mail sub-screens. An envelope icon in the header shows your unread mail count at a glance.',
  },
  {
    version: '0.28',
    date: '2026-03-06',
    title: 'Daily & Weekly Quests',
    summary:
      'A new quest system gives you a reason to log in every day. Three daily quests and one weekly quest are randomly assigned from 16 templates across combat, exploration, crafting, gathering, PvP, and casino. Targets scale with your level. Complete quests to earn Quest Tokens - a new currency for an upcoming exclusive shop. Finish all three dailies for a bonus payout. Don\'t like a quest? Use your free daily reroll to swap it. Progress toasts pop up in real-time as you fight, craft, gather, and explore. Quest availability respects game progression: PvP quests only appear once you\'ve unlocked the arena, prefix hunts require bestiary experience. All combat victories now count toward guild contracts and quests, including exploration and travel ambushes.',
  },
  {
    version: '0.27',
    date: '2026-03-06',
    title: 'Visual Overhaul',
    summary:
      'The entire UI has been refreshed with a fantasy RPG aesthetic. Almendra calligraphic font for headings and entity names, Silkscreen pixel font for game numbers, and Crimson Text for body text. Warmer torchlit colour palette replaces the old cool greys. Cards now have layered shadows, parchment texture, and optional gold framing with corner ornaments. A subtle noise grain and vignette add atmosphere. Stat bars shimmer and glow. HP bars shift from green to amber to red as health drops. Screen transitions fade and slide in, list items stagger on reveal, and combat victories pulse gold. Uncommon and rarer loot drops now trigger an animated reveal popup. The header sports an ornamental gold border and the bottom nav glows under the active tab. All animations respect prefers-reduced-motion.',
  },
  {
    version: '0.26',
    date: '2026-03-05',
    title: 'Per-Action Scaling & XP Splitting',
    summary:
      'Combat actions now scale independently. Power Strike always uses your melee skill and Fire Bolt always uses magic, regardless of which weapon you hold. Equip a staff and use melee talents? They\'ll hit based on your melee level and strength, not your magic. Combat XP is now split proportionally across the skills you actually use: a fight mixing Power Strike and Fire Bolt awards both melee and magic XP based on how much damage each dealt. 8 new cross-type talent actions let you blend combat styles. Flame Sword deals magic damage with melee scaling, Venomous Strike poisons with a melee hit, and Life Drain heals you while casting. DOT and HOT effects tick between rounds with snapshotted damage. Equipment accuracy is universal and boosts all action types equally.',
  },
  {
    version: '0.25',
    date: '2026-03-05',
    title: 'Conditional Templates & Combat Playback Polish',
    summary:
      'Combat templates now support if/then conditions. Set slots to trigger different actions based on HP, stamina, mana, or active buffs/debuffs. Resource bars during combat playback are now perfectly synced: stamina and mana update exactly when each action fires, not a round late. A visible regen phase between rounds shows bars ticking up so resource costs make sense. Bars start at your actual stamina/mana instead of flashing from full. Potion slots try the other template branch before falling back to Defend when potions run out. The combat log miss dropdown (showing roll, accuracy, dodge threshold) is back. It was broken by a stale field name.',
  },
  {
    version: '0.24',
    date: '2026-03-04',
    title: 'Smarter Durability',
    summary:
      'Equipment durability now degrades per hit instead of per fight. Weapons lose 0.01 durability for each attack you land, and armour loses 0.01 for each hit you take, even blocked ones. A quick skirmish with a field mouse barely scratches your gear, while a drawn-out boss fight leaves a mark.',
  },
  {
    version: '0.23',
    date: '2026-03-02',
    title: 'Combat Rework: Templates, Resources & Skill Trees',
    summary:
      'Combat is no longer auto-attack. Build combat templates: ordered action rotations that your character follows each fight. Stamina and mana fuel your actions; run out and you fall back to Defend. A new Skill Tree lets you spend points earned from levelling to unlock 24 powerful abilities across Melee, Ranged, Magic, and General trees. Resource bars show HP, stamina, and mana on the Explore and Combat screens with values embedded inside the bars. Combat playback now shows action names, resource costs, and interaction results like Countered! and Warded!',
  },
  {
    version: '0.22',
    date: '2026-03-02',
    title: 'Boss Encounters & PvP Rework',
    summary:
      'Boss encounters now use individual HP per participant instead of a shared raid pool. A new threat system determines who the boss targets. Deal more damage, draw more aggro. Boss loot is distributed by contribution score. PvP uses your combat template so fights play out action-by-action. Scout notifications tell you when someone is sizing you up. The bestiary progressively reveals boss attack rotations as you fight them.',
  },
  {
    version: '0.21',
    date: '2026-03-02',
    title: 'Casino & Training Grounds',
    summary:
      'A brand new Casino has opened in every town! Exchange turns for gold and play roulette against other players. Bet on numbers, colours, corners, and more. Watch chips pile up on the board in real-time, chat with fellow gamblers, and celebrate wins with a gold coin shower. The dealer announces results and calls out big winners. A Hot/Cold stats panel shows which numbers are running hot or cold over the last 200 spins. Casino leaderboards track total profit and wagered volume. 10 new casino achievements reward your gambling career. The Training Grounds let you practice against any monster from your bestiary with mob prefix variants, no turn cost, no risk. Both screens include first-visit how-to guides.',
  },
  {
    version: '0.20',
    date: '2026-03-01',
    title: 'Inventory & Backpack System',
    summary:
      'Your inventory is no longer bottomless. A new backpack equipment slot determines your carrying capacity. Craft or find better backpacks to carry more. Items have sell prices and can be sold to vendors in town for gold. A new Stash in every town lets you store items you want to keep safe. Crafting pulls materials from both your backpack and stash, so you can safely store bulk materials without worrying about recipe availability. When loot drops exceed your capacity, a Loot Picker lets you choose which items to claim. Traveling or exploring with a full backpack warns you about pending loot. A "Confirm Before" setting in Settings lets you choose which item rarity triggers a confirmation dialog on drop, salvage, or sell. No more accidentally destroying your epics.',
  },
  {
    version: '0.19',
    date: '2026-02-28',
    title: 'Combat Log Improvements',
    summary:
      'Encounter site loot now aggregates properly instead of showing duplicates. Combat playback appears above the site list so you never have to scroll to find it. The Combat History tab groups encounter site fights into a single entry with 1/N navigation between individual fights. After a multi-fight encounter, the last combat panel lets you browse all fight logs with Prev/Next buttons (defaulting to the last fight). The panel is now collapsible and clears when you leave the screen. Encounter site timestamps show human-readable durations like "3d ago" instead of raw minutes.',
  },
  {
    version: '0.18',
    date: '2026-02-27',
    title: 'Forge & Salvage Overhaul',
    summary:
      'Forge upgrade and salvage costs now scale with your crafting skill. Costs drop 20% per level above the recipe requirement, and at 5+ levels above it\'s free. A new Salvage Mode lets you multi-select items and salvage them all in one batch. The Forge sacrifice picker is now collapsed by default for a smoother mobile experience. The Salvage button shows the actual turn cost, and a tutorial popup explains the forge on your first visit.',
  },
  {
    version: '0.17',
    date: '2026-02-27',
    title: 'Atmospheric Backgrounds & WebP Migration',
    summary:
      'Every gameplay screen now has a subtle atmospheric background. Zone art appears behind Exploration, Combat, Gathering, Rest, and the Dashboard. Screen-specific pixel art backgrounds have been added for the Arena, Forge, Guild, Inventory, and all 9 crafting skills. Backgrounds crossfade smoothly when you change zones or switch screens. All game assets have been migrated from PNG to WebP for faster load times.',
  },
  {
    version: '0.16',
    date: '2026-02-26',
    title: 'XP Rate & Efficiency Balance',
    summary:
      'The old "efficiency" system has been renamed to "XP Rate" and is now visible on every screen where you earn XP: Skills, Gathering, Crafting, Exploration, and Combat. Higher-level gathering nodes now award more XP per action. All skills (including combat) use a gradual decay curve instead of the old all-or-nothing cutoff. A one-time tutorial explains the mechanic the first time your rate drops. Error messages now auto-scroll into view so you never miss them.',
  },
  {
    version: '0.15',
    date: '2026-02-25',
    title: 'World Events Overhaul',
    summary:
      'World events are now much more visible. Event badges appear on gathering nodes, encounter sites, and combat logs so you always know what modifiers are active. Spawn rate events affect exploration ambush and encounter site rates. Per-zone event caps keep things balanced.',
  },
  {
    version: '0.14',
    date: '2026-02-25',
    title: 'Zone Exploration Upgrades',
    summary:
      'Choose which mob tier to hunt when exploring. Zone exit chance scales with your exploration progress and auto-unlocks at 100%. Undiscovered zone connections appear as mysterious \'???\' hints. Hidden caches now drop materials and soulbound items. Thematic tier names in the bestiary and exploration UI.',
  },
  {
    version: '0.13',
    date: '2026-02-25',
    title: 'Performance & Quality of Life',
    summary:
      'Combat logs now load lazily. Exploration and encounter site responses are much lighter, with logs fetched on demand during playback. HTTP compression reduces API payload sizes. Auto-skip works on travel and exploration ambushes. Double-click protection on the explore button. Death tracking for boss and PvP knockouts.',
  },
  {
    version: '0.12',
    date: '2026-02-24',
    title: 'Game Assets & Visual Polish',
    summary:
      'Added a full pixel art asset pack with icons, monsters, and zone backgrounds. Login and register pages redesigned with zone art. Pixelated 128px assets now used across all UI.',
  },
  {
    version: '0.11',
    date: '2026-02-23',
    title: 'Guilds, Jewellery & Landing Page',
    summary:
      'Guilds are here! Create or join a guild, take on weekly bounty contracts, and collaborate on guild projects. Plus a new Jewelcrafting skill. Find gems while gathering and craft rings, necklaces, and charms. The landing page got a full redesign with zone showcases and a monster parade.',
  },
  {
    version: '0.10',
    date: '2026-02-22',
    title: 'HP Visibility & Equipment UX',
    summary:
      'HP bars now appear directly on the Combat and Exploration screens so you always know where you stand. Low-HP warnings protect you from risky actions. Equipment got repair buttons, a Repair All option, and durability bars on every item card.',
  },
  {
    version: '0.9',
    date: '2026-02-21',
    title: 'Tutorial, Admin & Preferences',
    summary:
      'New players get an 8-step interactive tutorial walking them through their first explore, fight, and craft. User preferences let you adjust combat speed, auto-skip known encounters, set default explore turns, and more.',
  },
  {
    version: '0.8',
    date: '2026-02-20',
    title: 'Achievements & Early Game Rooms',
    summary:
      'Nearly 100 achievements to earn across combat, gathering, crafting, and exploration. Encounter sites now have room-based progression. Fight through multiple rooms for a full-clear bonus chest. Mob icons appear everywhere.',
  },
  {
    version: '0.7',
    date: '2026-02-19',
    title: 'Leaderboards & Zone Progression',
    summary:
      'Compete on leaderboards across multiple categories. Zones now track your exploration progress. Unlock tougher mobs as you explore deeper into each area.',
  },
  {
    version: '0.6',
    date: '2026-02-17',
    title: 'PvP Arena & World Bosses',
    summary:
      'Challenge other players in the PvP arena with Elo-based matchmaking. World bosses spawn during events. Rally together to take them down for trophies, loot, and unique recipes.',
  },
  {
    version: '0.5',
    date: '2026-02-15',
    title: 'World Events & Auto-Potions',
    summary:
      'Dynamic world events buff and debuff gathering, combat, and crafting across zones. Boss encounters appear during events. Auto-potion keeps you alive by using potions automatically in combat.',
  },
  {
    version: '0.4',
    date: '2026-02-13',
    title: 'Chat, Spells & Rare Crafting',
    summary:
      'Real-time zone chat with badges and pinned messages. Mobs now cast spells with damage, heals, buffs, and debuffs. Crafting can now crit into rare and epic quality. Town zones restrict crafting by level.',
  },
  {
    version: '0.3',
    date: '2026-02-12',
    title: 'Zone Travel & Combat Playback',
    summary:
      'Explore a connected world map and travel between zones, but watch out for ambushes. Combat and exploration play out with animated HP bars and progress tracking. Magic defence and durability systems added.',
  },
  {
    version: '0.2',
    date: '2026-02-09',
    title: 'Items, Crits & Attributes',
    summary:
      'Item rarity system with a Forge for upgrading and re-rolling gear. Crit chance and crit damage stats. Full attribute system with vitality, strength, dexterity, intelligence, luck, and evasion.',
  },
  {
    version: '0.1',
    date: '2026-02-05',
    title: 'HP System & Core Polish',
    summary:
      'Persistent HP with rest, knockout, and recovery. Flee mechanics let you escape tough fights. Enhanced combat log with damage calculations. New skills: foraging, woodcutting, and alchemy.',
  },
];

export const CHANGELOG_STORAGE_KEY = 'lastSeenChangelog';

export function getLatestVersion(): string {
  return changelog[0]?.version ?? '';
}
