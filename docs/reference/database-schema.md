Prisma schema at `packages/database/prisma/schema.prisma` (1811 lines, 98 models, 122 migration directories).

To refresh these counts:

```powershell
(Get-Content packages/database/prisma/schema.prisma | Measure-Object -Line).Lines
(Select-String -Path packages/database/prisma/schema.prisma -Pattern '^model ' | Measure-Object).Count
(Get-ChildItem packages/database/prisma/migrations -Directory | Measure-Object).Count
```

**Model groups:**
- **Auth:** Account, Player, RefreshToken, EmailVerificationToken, PasswordResetToken
- **Premium:** PremiumPurchase
- **Seasons:** Season, SeasonArchive, HallOfFameEntry, SeasonRewardTier
- **Game numbers:** GameNumber (see [numbers that change without a deploy](game-constants.md#numbers-that-change-without-a-deploy))
- **Turns:** TurnBank (lazy regen)
- **Progression:** PlayerSkill, SkillPointAllocation, PlayerStats
- **Buffs:** PlayerBuff
- **Items:** ItemTemplate, Item (with rarity, bonus stats, durability)
- **Equipment:** PlayerEquipment (11 slots)
- **Zones:** Zone, ZoneConnection, PlayerZoneDiscovery, PlayerZoneExploration
- **Combat:** MobTemplate, MobFamily, MobFamilyMember, ZoneMobFamily, DropTable
- **Combat Templates:** CombatTemplate, CombatTemplateSlot, CombatTemplateSlotAim, CombatTemplateReaction. The last two have tables and enums of their own, because the Rattle and Blood servers refuse to start when a table or enum that they know has changed
- **Bestiary:** PlayerBestiary, PlayerBestiaryPrefix, PlayerExpeditionBestiary
- **Gathering:** ResourceNode, PlayerResourceNode
- **Crafting:** CraftingRecipe, PlayerRecipe, ChestDropTable
- **Exploration:** EncounterSite, ActivityLog
- **Chat:** ChatMessage, ChatActivity, PlayerNpcActivityReaction
- **PvP:** PvpRating, PvpMatch, PvpCooldown, PvpScoutLog
- **Boss:** BossEncounter, BossParticipant, PersistedMob, PlayerBossRotation
- **World Events:** WorldEvent
- **Road scenes:** RoadScene, PlayerRoadScene, PlayerZoneEffect (see [Road Scenes](road-scenes.md))
- **Achievements:** PlayerAchievement
- **Crowns & Leaderboards:** PlayerCrown
- **Guilds:** Guild, GuildMember, GuildUpgrade, GuildProject, GuildProjectContribution, GuildContract, GuildLog, GuildJoinRequest
- **Guild Expeditions:** GuildExpedition, GuildExpeditionMember, ExpeditionCooldown
- **Endless Dungeon:** DungeonFloor, DungeonRun, DungeonRecord (see [Tables](endless-dungeon.md#tables))
- **Raids for one player:** Companion, CompanionRaid
- **Friends & Mail:** Friendship, PlayerBlock, FriendMail
- **Notifications:** PushSubscription
- **Diagnostics:** ApiLatencySnapshot
- **Casino:** RouletteRound, RouletteBet
- **Quests:** PlayerQuest, PlayerQuestState
- **Shop:** ShopItem, PlayerShopPurchase

**Equipment Slots (11):** head, neck, chest, gloves, belt, legs, boots, main_hand, off_hand, ring, charm
