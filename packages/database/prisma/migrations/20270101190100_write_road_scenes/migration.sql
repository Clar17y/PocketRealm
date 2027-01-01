-- The first road scenes. Zones, families and resources go by their names, because every season has its own zones with other
-- ids. How to write one: docs/reference/road-scenes.md
INSERT INTO "road_scenes" ("key", "title", "text", "place", "zones", "after_scene", "after_option", "options")
SELECT "key", "title", "text", "place", coalesce("zones", '[]'), "after_scene", "after_option", "options"
FROM jsonb_to_recordset($scenes$
[
  {
    "key": "shortcut",
    "title": "The Shortcut",
    "text": "A signpost stands where the road forks. One arm says \"Road\". The other one says \"Shortcut\", in paint that is still wet.",
    "place": "travel",
    "options": [
      {
        "key": "take",
        "label": "Take the shortcut",
        "cost": { "turns": 80 },
        "outcomes": [
          { "chance": 60, "turns": 330, "text": "It really is a shortcut. You arrive early and slightly suspicious." },
          { "chance": 40, "health": -0.4, "text": "It is a shortcut for whoever put up the sign. You climb out of the pit with most of your skin." }
        ]
      },
      {
        "key": "road",
        "label": "Keep to the road",
        "outcomes": [
          { "chance": 100, "text": "You keep to the road. Behind you, somebody sighs and puts the leaves back over the pit." }
        ]
      }
    ]
  },
  {
    "key": "lost_purse",
    "title": "The Lost Purse",
    "text": "A leather purse lies in the mud. It is heavy, and a name is stitched into the lining: B. Holloway.",
    "options": [
      {
        "key": "keep",
        "label": "Keep it",
        "outcomes": [
          { "chance": 100, "gold": 160, "text": "Good gold, and a shopping list. Bram needs more rope, it seems." }
        ]
      },
      {
        "key": "return",
        "label": "Send it back to Bram",
        "cost": { "turns": 60 },
        "later": true,
        "outcomes": [
          { "chance": 100, "text": "You help a farmer with his cart, and in return he takes the purse to Millbrook. He promises. Twice." }
        ]
      },
      {
        "key": "leave",
        "label": "Leave it",
        "outcomes": [
          { "chance": 100, "text": "Somebody else's luck, then." }
        ]
      }
    ]
  },
  {
    "key": "purse_reward",
    "title": "Bram Pays His Debts",
    "text": "A boy from Millbrook catches up with you, out of breath. \"Mister Holloway says thanks for the purse. He says it was all there. He sounded surprised.\"",
    "after_scene": "lost_purse",
    "after_option": "return",
    "options": [
      {
        "key": "gold",
        "label": "Take the reward",
        "outcomes": [
          { "chance": 100, "gold": 320, "text": "It is a generous reward, and it has been counted twice. Bram is like that." }
        ]
      },
      {
        "key": "advice",
        "label": "Ask what the hunters say",
        "outcomes": [
          {
            "chance": 100,
            "effect": { "title": "Hunters' Talk", "type": "damage_down", "value": 0.2, "hours": 24 },
            "text": "The boy repeats what the hunters tell each other at the store: what lives around here, and which side it bites from."
          }
        ]
      }
    ]
  },
  {
    "key": "injured_bandit",
    "title": "The Injured Bandit",
    "text": "An injured bandit lies at the roadside, one hand on his leg and the other one on an empty scabbard. \"Well,\" he says. \"This is awkward.\"",
    "zones": ["Deep Forest", "Whispering Plains"],
    "options": [
      {
        "key": "help",
        "label": "Bind his wound",
        "cost": { "turns": 80 },
        "later": true,
        "outcomes": [
          {
            "chance": 100,
            "effect": { "title": "A Bandit's Word", "type": "spawn_rate_down", "value": 0.5, "family": "Bandits", "hours": 24 },
            "text": "He limps off without a word of thanks. But from then on the bandits on the road look at you, nod, and find something else to do."
          }
        ]
      },
      {
        "key": "rob",
        "label": "Take his purse",
        "later": true,
        "outcomes": [
          {
            "chance": 100,
            "gold": 200,
            "effect": { "title": "Word Gets Around", "type": "hp_up", "value": 0.25, "family": "Bandits", "hours": 24 },
            "text": "A good catch, and you have a feeling that some of it was yours last month. By nightfall every bandit around here knows your face."
          }
        ]
      },
      {
        "key": "leave",
        "label": "Walk on",
        "outcomes": [
          { "chance": 100, "text": "He wishes you a safe journey. It does not sound like a threat. It does not sound like the opposite, either." }
        ]
      }
    ]
  },
  {
    "key": "bandits_remember",
    "title": "A Rope Across the Road",
    "text": "A rope is stretched across the path at knee height. Behind it stand four bandits, and behind them a fifth one with a stiff leg. He points at you.",
    "zones": ["Deep Forest", "Whispering Plains"],
    "after_scene": "injured_bandit",
    "after_option": "rob",
    "options": [
      {
        "key": "pay",
        "label": "Pay him back",
        "cost": { "gold": 150 },
        "outcomes": [
          { "chance": 100, "text": "He counts it, slowly, in front of everyone. Then he takes down the rope. Business is business." }
        ]
      },
      {
        "key": "run",
        "label": "Run",
        "cost": { "turns": 150 },
        "outcomes": [
          { "chance": 100, "text": "You run until the shouting stops. It takes a while. They are motivated." }
        ]
      },
      {
        "key": "fight",
        "label": "Fight your way out",
        "outcomes": [
          { "chance": 40, "gold": 150, "text": "You leave them with more bandages than before. One of them loses his purse. It looks familiar." },
          {
            "chance": 60,
            "health": -0.6,
            "effect": { "title": "Easy Prey", "type": "damage_up", "value": 0.35, "family": "Bandits", "hours": 24 },
            "text": "Five are a lot. You get away, but not in one piece, and behind you they are already telling each other how easy it was."
          }
        ]
      }
    ]
  },
  {
    "key": "bandit_repays",
    "title": "A Bandit Keeps His Word",
    "text": "The bandit whose leg you bandaged leans against a tree, whittling. \"I don't like owing people,\" he says and holds out a sack. \"Take this, or let me tell you something. Not both. I'm not a charity.\"",
    "zones": ["Deep Forest", "Whispering Plains"],
    "after_scene": "injured_bandit",
    "after_option": "help",
    "options": [
      {
        "key": "sack",
        "label": "Take the sack",
        "outcomes": [
          { "chance": 100, "cache": true, "text": "It holds something valuable, wrapped in somebody's good tablecloth. You decide not to ask." }
        ]
      },
      {
        "key": "listen",
        "label": "Hear him out",
        "outcomes": [
          {
            "chance": 100,
            "camp": "Bandits",
            "effect": { "title": "Inside Knowledge", "type": "hp_down", "value": 0.25, "family": "Bandits", "hours": 24 },
            "text": "He tells you where the others sleep, who of them drinks, and who owes him money. You suspect that you are part of his plan."
          }
        ]
      }
    ]
  },
  {
    "key": "wolf_in_the_trap",
    "title": "The Wolf in the Trap",
    "text": "A grey wolf has one leg in an iron trap. It has stopped pulling. It watches you come closer and does not growl, which is worse.",
    "place": "explore",
    "zones": ["Deep Forest", "Whispering Plains"],
    "options": [
      {
        "key": "free",
        "label": "Open the trap",
        "outcomes": [
          {
            "chance": 70,
            "effect": { "title": "The Pack Remembers", "type": "damage_down", "value": 0.35, "family": "Wolves", "hours": 24 },
            "text": "It looks at you for a long moment, then it is gone. All day, howls follow you at a polite distance."
          },
          { "chance": 30, "health": -0.4, "text": "It bites first and understands later. You can hardly blame it." }
        ]
      },
      {
        "key": "pelt",
        "label": "End it and take the pelt",
        "outcomes": [
          {
            "chance": 100,
            "gold": 150,
            "effect": { "title": "Blood on Your Boots", "type": "damage_up", "value": 0.25, "family": "Wolves", "hours": 24 },
            "text": "A fine pelt and a fair price. The rest of the pack can smell it on you until tomorrow."
          }
        ]
      },
      {
        "key": "leave",
        "label": "Leave it to the trapper",
        "outcomes": [
          { "chance": 100, "text": "Somebody set this trap, and somebody will come back for it. You tell yourself that for about a mile." }
        ]
      }
    ]
  },
  {
    "key": "goblin_toll",
    "title": "The Goblin Toll",
    "text": "Two goblins have laid a plank across two barrels. A sign says TOL. \"Gold,\" says the taller one. The other one nods very seriously and holds the pen.",
    "zones": ["Cave Entrance", "Deep Mines", "Crystal Caverns"],
    "options": [
      {
        "key": "pay",
        "label": "Pay the toll",
        "cost": { "gold": 60 },
        "outcomes": [
          {
            "chance": 100,
            "effect": { "title": "Paid in Full", "type": "spawn_rate_down", "value": 0.4, "family": "Goblins", "hours": 24 },
            "text": "They stamp your hand with half a potato. For the rest of the day, goblins see the stamp and salute."
          }
        ]
      },
      {
        "key": "permit",
        "label": "Ask to see the permit",
        "cost": { "turns": 40 },
        "outcomes": [
          { "chance": 50, "gold": 160, "text": "They search, they whisper, they panic, and then they pay you to forget the matter." },
          { "chance": 50, "health": -0.3, "text": "They do have a permit. It is nailed to a club." }
        ]
      },
      {
        "key": "step",
        "label": "Step over the plank",
        "outcomes": [
          { "chance": 100, "text": "You step over it. They look at each other. Nobody had thought of that." }
        ]
      }
    ]
  },
  {
    "key": "art_criticism",
    "title": "Art Criticism",
    "text": "A goblin is painting on the cave wall, with its tongue between its teeth. It is a large picture of a fight. The one who is being eaten looks a lot like you.",
    "place": "explore",
    "zones": ["Cave Entrance"],
    "options": [
      {
        "key": "buy",
        "label": "Buy the picture",
        "cost": { "gold": 70 },
        "outcomes": [
          {
            "chance": 100,
            "effect": { "title": "Patron of the Arts", "type": "damage_down", "value": 0.35, "family": "Goblins", "hours": 24 },
            "text": "You can't take the wall with you, but that is not the point. By evening every goblin in the cave wants to be painted, not to fight."
          }
        ]
      },
      {
        "key": "correct",
        "label": "Correct the ending",
        "cost": { "turns": 50 },
        "outcomes": [
          { "chance": 55, "camp": "Goblins", "text": "You paint yourself a sword. The goblin adds a cave, a fire and a dozen others, very exactly. It is practically a map." },
          { "chance": 45, "health": -0.3, "text": "Artists take criticism badly. This one takes it with a brush handle." }
        ]
      },
      {
        "key": "admire",
        "label": "Say that you like the colours",
        "outcomes": [
          { "chance": 100, "text": "The goblin blushes. You did not know that they can do that. It is rather green." }
        ]
      }
    ]
  },
  {
    "key": "cart_without_driver",
    "title": "A Cart Without a Driver",
    "text": "A cart blocks the road with one wheel in the ditch. There is no driver. The horse looks at you as if you were late.",
    "place": "travel",
    "options": [
      {
        "key": "search",
        "label": "Search the cart",
        "cost": { "turns": 40 },
        "outcomes": [
          { "chance": 60, "cache": true, "text": "Under the turnips is a box, and in the box is what the turnips are for." },
          { "chance": 40, "health": -0.4, "text": "The driver is asleep under the tarpaulin. He sleeps with a cudgel." }
        ]
      },
      {
        "key": "mend",
        "label": "Mend the wheel",
        "needs": { "skill": "woodcutting", "level": 8 },
        "cost": { "turns": 60 },
        "outcomes": [
          { "chance": 100, "gold": 300, "text": "The owner comes running, sees the wheel, and pays you on the spot. He had gone to fetch a worse carpenter." }
        ]
      },
      {
        "key": "ride",
        "label": "Borrow the horse",
        "outcomes": [
          { "chance": 100, "turns": 120, "text": "The horse knows the way and is glad to be elsewhere. At the next milestone it turns around by itself." }
        ]
      }
    ]
  },
  {
    "key": "shrine_with_a_bowl",
    "title": "The Shrine and the Bowl",
    "text": "A small shrine stands between the stones, older than the path that leads past it. In front of it is a bowl with coins in it, and rainwater.",
    "zones": ["Ancient Grove", "Whispering Plains", "Haunted Marsh"],
    "options": [
      {
        "key": "give",
        "label": "Add some of your gold",
        "cost": { "gold": 100 },
        "outcomes": [
          {
            "chance": 100,
            "effect": { "title": "Under Protection", "type": "damage_down", "value": 0.2, "hours": 24 },
            "text": "Nothing happens. But the next claw that is meant for you comes a little late, and so does the one after that."
          }
        ]
      },
      {
        "key": "take",
        "label": "Take the coins",
        "outcomes": [
          {
            "chance": 100,
            "gold": 230,
            "effect": { "title": "Somebody Saw That", "type": "damage_up", "value": 0.2, "hours": 24 },
            "text": "Your pockets are full. Behind you the bowl rings, once, although nobody has touched it."
          }
        ]
      },
      {
        "key": "drink",
        "label": "Drink the rainwater",
        "outcomes": [
          { "chance": 60, "health": 1, "text": "It tastes of leaves and of the first day of spring. You feel as if you had slept for a week." },
          { "chance": 40, "health": -0.3, "text": "It tastes of leaves and of something that has died in it." }
        ]
      }
    ]
  },
  {
    "key": "heavy_basket",
    "title": "The Heavy Basket",
    "text": "An old woman is picking Forest Sage, quickly and with both hands. Her basket is larger than she is. \"You,\" she says, without turning round. \"You have a back.\"",
    "place": "explore",
    "zones": ["Forest Edge"],
    "options": [
      {
        "key": "carry",
        "label": "Carry the basket",
        "cost": { "turns": 60 },
        "outcomes": [
          {
            "chance": 100,
            "effect": { "title": "Where the Sage Grows", "type": "yield_up", "value": 0.25, "resource": "Forest Sage", "hours": 24 },
            "text": "She talks the whole way. Between two stories about her knees, she tells you where the good sage grows."
          }
        ]
      },
      {
        "key": "remedy",
        "label": "Show her where it hurts",
        "outcomes": [
          { "chance": 100, "health": 0.5, "text": "She chews something green, looks you over, and hands it to you. You swallow it before you can think about it." }
        ]
      },
      {
        "key": "pretend",
        "label": "Pretend not to hear",
        "outcomes": [
          { "chance": 100, "text": "You study a tree until she is gone. It is a very nice tree." }
        ]
      }
    ]
  },
  {
    "key": "rat_with_a_crown",
    "title": "The Rat With a Crown",
    "text": "A boy with a wooden sword stops you. \"I saw a rat with a crown,\" he says. \"A big one. The others carried it.\" He looks you up and down. \"You can have it. I have to be home for supper.\"",
    "place": "explore",
    "zones": ["Forest Edge", "Cave Entrance"],
    "options": [
      {
        "key": "follow",
        "label": "Let him show you",
        "outcomes": [
          { "chance": 100, "camp": "Vermin", "text": "There is no crown. There are a great many rats, though, and they do look organised." }
        ]
      },
      {
        "key": "home",
        "label": "Take him home",
        "cost": { "turns": 50 },
        "outcomes": [
          { "chance": 100, "gold": 170, "text": "His mother presses some gold into your hand and the boy to her chest. He does not look grateful." }
        ]
      },
      {
        "key": "laugh",
        "label": "Laugh and walk on",
        "outcomes": [
          { "chance": 100, "text": "\"The last one laughed, too,\" the boy calls after you." }
        ]
      }
    ]
  },
  {
    "key": "cocoon",
    "title": "The Cocoon",
    "text": "A cocoon hangs between two oaks, as long as a man. It twitches. Somebody inside is saying something, or something inside is.",
    "place": "explore",
    "zones": ["Forest Edge"],
    "options": [
      {
        "key": "cut",
        "label": "Cut it open",
        "outcomes": [
          { "chance": 60, "gold": 220, "text": "A travelling merchant falls out, white as silk. He pays you, hugs you, and runs." },
          {
            "chance": 40,
            "health": -0.4,
            "effect": { "title": "A Large Family", "type": "damage_up", "value": 0.3, "family": "Spiders", "hours": 24 },
            "text": "It is not a merchant. It is not finished yet, either, and its mother has been watching you."
          }
        ]
      },
      {
        "key": "burn",
        "label": "Burn the web",
        "outcomes": [
          {
            "chance": 100,
            "effect": { "title": "Smoke in the Webs", "type": "spawn_rate_down", "value": 0.5, "family": "Spiders", "hours": 24 },
            "text": "It goes up like paper. Whatever was inside stops talking. The spiders keep away from the smell until tomorrow."
          }
        ]
      },
      {
        "key": "leave",
        "label": "Back away",
        "outcomes": [
          { "chance": 100, "text": "You walk backwards until the oaks are out of sight. Then you walk backwards a little more." }
        ]
      }
    ]
  },
  {
    "key": "right_of_way",
    "title": "Right of Way",
    "text": "A boar stands across the path, with seven piglets in a row behind her. The piglets are asleep. She is not.",
    "zones": ["Forest Edge"],
    "options": [
      {
        "key": "wait",
        "label": "Wait",
        "cost": { "turns": 60 },
        "outcomes": [
          {
            "chance": 100,
            "effect": { "title": "Good Manners", "type": "damage_down", "value": 0.4, "family": "Boars", "hours": 24 },
            "text": "In the end she grunts, and the whole row moves on. Good manners get around quickly among boars."
          }
        ]
      },
      {
        "key": "clap",
        "label": "Clap your hands",
        "outcomes": [
          { "chance": 50, "turns": 200, "text": "All eight of them flee through the undergrowth and leave you a wide, straight path." },
          {
            "chance": 50,
            "health": -0.4,
            "effect": { "title": "A Mother's Grudge", "type": "damage_up", "value": 0.3, "family": "Boars", "hours": 24 },
            "text": "Seven piglets wake up. One mother takes it personally."
          }
        ]
      },
      {
        "key": "around",
        "label": "Walk around them",
        "outcomes": [
          { "chance": 100, "text": "Nettles, mostly. But quiet ones." }
        ]
      }
    ]
  },
  {
    "key": "seedling",
    "title": "The Seedling",
    "text": "A seedling as high as your hand stands in the middle of a wagon track. It has two leaves and, if you look closely, a face. Woodcutters are coming down the hill.",
    "place": "explore",
    "zones": ["Deep Forest", "Ancient Grove"],
    "options": [
      {
        "key": "replant",
        "label": "Dig it out and replant it",
        "cost": { "turns": 70 },
        "outcomes": [
          {
            "chance": 100,
            "effect": { "title": "Friend of the Trees", "type": "damage_down", "value": 0.4, "family": "Treants", "hours": 24 },
            "text": "You find it a quiet place with some light. Around you the forest creaks. For the first time it sounds friendly."
          }
        ]
      },
      {
        "key": "sell",
        "label": "Show it to the woodcutters",
        "outcomes": [
          {
            "chance": 100,
            "gold": 200,
            "effect": { "title": "The Forest Heard", "type": "damage_up", "value": 0.3, "family": "Treants", "hours": 24 },
            "text": "They pay well for something that grows into talking wood. All day, branches snap behind you."
          }
        ]
      },
      {
        "key": "step",
        "label": "Step over it",
        "outcomes": [
          { "chance": 100, "text": "You step over it. The wheels come closer. You do not look back." }
        ]
      }
    ]
  },
  {
    "key": "bright_glade",
    "title": "The Bright Glade",
    "text": "Moonpetals cover a clearing, hundreds of them, open and shining. There are no insects and no birds. There is a flat patch in the grass, about the size of a sleeping wolf. There are several, in fact.",
    "place": "explore",
    "zones": ["Deep Forest"],
    "options": [
      {
        "key": "pick",
        "label": "Pick all you can carry",
        "outcomes": [
          { "chance": 50, "gold": 250, "text": "You leave with both arms full and without company. An alchemist will pay well for these." },
          {
            "chance": 50,
            "health": -0.4,
            "effect": { "title": "They Know Your Scent", "type": "damage_up", "value": 0.3, "family": "Wolves", "hours": 24 },
            "text": "You have both arms full when the first of them comes home."
          }
        ]
      },
      {
        "key": "learn",
        "label": "Take one and remember the place",
        "cost": { "turns": 60 },
        "outcomes": [
          {
            "chance": 100,
            "effect": { "title": "Shade, Water, Silence", "type": "yield_up", "value": 0.25, "resource": "Moonpetal", "hours": 24 },
            "text": "You take one flower and a good look around. Now you know what to look for: shade, water, and silence."
          }
        ]
      },
      {
        "key": "leave",
        "label": "Leave the way you came",
        "outcomes": [
          { "chance": 100, "text": "Slowly. On your toes." }
        ]
      }
    ]
  },
  {
    "key": "echo",
    "title": "The Echo",
    "text": "You clear your throat, and the cave clears its throat. You say hello. The cave says: \"Yes?\"",
    "place": "explore",
    "zones": ["Cave Entrance"],
    "options": [
      {
        "key": "treasure",
        "label": "Ask for the treasure",
        "outcomes": [
          { "chance": 50, "cache": true, "text": "\"Third on the left, behind the loose stone,\" says the cave. It sounds bored." },
          {
            "chance": 50,
            "effect": { "title": "Wide Awake", "type": "spawn_rate_up", "value": 0.6, "family": "Bats", "hours": 24 },
            "text": "\"TREASURE?\" shouts the cave, much too loud. Above you, a thousand bats open their eyes."
          }
        ]
      },
      {
        "key": "way",
        "label": "Ask for the shortest way",
        "outcomes": [
          { "chance": 100, "turns": 120, "text": "\"Left, left, and mind the step.\" It saves you a good while. You say thank you. The cave says: \"Hm.\"" }
        ]
      },
      {
        "key": "quiet",
        "label": "Say nothing more",
        "outcomes": [
          { "chance": 100, "text": "You leave on tiptoe. Behind you somebody says: \"Rude.\"" }
        ]
      }
    ]
  },
  {
    "key": "ledger",
    "title": "The Ledger",
    "text": "A ledger of the Holloway Mining Co. lies under a fallen beam. The last page is a list of names. All of them are crossed out, except for one: Holloway.",
    "place": "explore",
    "zones": ["Deep Mines"],
    "options": [
      {
        "key": "bram",
        "label": "Send it to Bram",
        "cost": { "turns": 80 },
        "outcomes": [
          { "chance": 100, "gold": 300, "text": "The answer comes with a heavy purse and one sentence: \"My family would prefer not to talk about it.\"" }
        ]
      },
      {
        "key": "plans",
        "label": "Study the shaft plans",
        "outcomes": [
          {
            "chance": 100,
            "effect": { "title": "Old Shaft Plans", "type": "yield_up", "value": 0.25, "resource": "Iron Ore", "hours": 24 },
            "text": "The men are gone, but their drawings are good. You mark the places where they stopped digging in the middle of a vein."
          }
        ]
      },
      {
        "key": "back",
        "label": "Put it back",
        "outcomes": [
          { "chance": 100, "text": "Some books want to stay shut. You put the beam back, too." }
        ]
      }
    ]
  },
  {
    "key": "knocking",
    "title": "Knocking in the Rock",
    "text": "Behind a rockfall somebody is knocking. Three times, a pause, three times. It could be a miner. It has been going on for a while, judging by the groove in the stone.",
    "place": "explore",
    "zones": ["Deep Mines"],
    "options": [
      {
        "key": "dig",
        "label": "Dig",
        "cost": { "turns": 120 },
        "outcomes": [
          { "chance": 50, "gold": 350, "text": "It is a miner, grey with dust and with both pockets full. He shares. He insists." },
          { "chance": 50, "health": -0.4, "camp": "Crawlers", "text": "It has more legs than a miner. And it is not alone." }
        ]
      },
      {
        "key": "brace",
        "label": "Brace the roof, then dig",
        "needs": { "skill": "mining", "level": 12 },
        "cost": { "turns": 130 },
        "outcomes": [
          { "chance": 100, "gold": 350, "text": "You take your time. What lives in the walls stays behind the beams, and the miner comes out. He shares what he has found." }
        ]
      },
      {
        "key": "leave",
        "label": "Walk on",
        "outcomes": [
          { "chance": 100, "text": "After a hundred steps the knocking stops. That does not help." }
        ]
      }
    ]
  },
  {
    "key": "out_of_order",
    "title": "Out of Order",
    "text": "A golem sits on the floor with its legs stretched out. Somebody has hung a sign around its neck: OUT OF ORDER. It lifts one finger when it sees you.",
    "place": "explore",
    "zones": ["Deep Mines", "Crystal Caverns"],
    "options": [
      {
        "key": "mend",
        "label": "Tighten the loose plate",
        "needs": { "skill": "armorsmithing", "level": 8 },
        "outcomes": [
          {
            "chance": 100,
            "turns": 100,
            "effect": { "title": "One of Them", "type": "damage_down", "value": 0.4, "family": "Golems", "hours": 24 },
            "text": "It stands up, tests its arm, and carries you to the next junction. Then it hangs the sign around your neck. The others let you pass from now on. Mostly."
          }
        ]
      },
      {
        "key": "strip",
        "label": "Take it apart",
        "outcomes": [
          { "chance": 55, "cache": true, "text": "Inside are gears, dust, and what made it move." },
          {
            "chance": 45,
            "health": -0.4,
            "effect": { "title": "Not Off", "type": "damage_up", "value": 0.3, "family": "Golems", "hours": 24 },
            "text": "It is out of order. It is not off. And it has colleagues."
          }
        ]
      },
      {
        "key": "nod",
        "label": "Respect the sign",
        "outcomes": [
          { "chance": 100, "text": "You nod to each other, one tired worker to another." }
        ]
      }
    ]
  },
  {
    "key": "fair_offer",
    "title": "A Fair Offer",
    "text": "A fae sits on a root with her legs crossed and has clearly prepared for this. \"You get gold,\" she says. \"Now. And later I ask you for something small.\" She smiles with too many teeth.",
    "zones": ["Ancient Grove"],
    "options": [
      {
        "key": "accept",
        "label": "Take the gold",
        "later": true,
        "outcomes": [
          { "chance": 100, "gold": 400, "text": "The gold is real. You bite on it to be sure. So does she, for some reason." }
        ]
      },
      {
        "key": "haggle",
        "label": "Haggle",
        "outcomes": [
          { "chance": 40, "gold": 250, "text": "\"Nobody haggles any more,\" she says, moved, and gives you a handful of gold for nothing at all." },
          {
            "chance": 60,
            "effect": { "title": "Offended Fae", "type": "damage_up", "value": 0.3, "family": "Fae", "hours": 24 },
            "text": "\"How common,\" she says, and is gone. All day, things pinch you from behind."
          }
        ]
      },
      {
        "key": "decline",
        "label": "Decline politely",
        "outcomes": [
          { "chance": 100, "text": "\"Maybe next time,\" she says and writes something down. You did not tell her your name, but it is on the paper." }
        ]
      }
    ]
  },
  {
    "key": "something_small",
    "title": "Something Small",
    "text": "The fae sits on the same root. \"Later,\" she says, \"is now.\" She holds out an open hand. \"I would like an afternoon of your life. Or gold. You people always have gold.\"",
    "zones": ["Ancient Grove"],
    "after_scene": "fair_offer",
    "after_option": "accept",
    "options": [
      {
        "key": "gold",
        "label": "Give her gold",
        "cost": { "gold": 500 },
        "outcomes": [
          { "chance": 100, "text": "She weighs it in her hand and nods. \"More than I gave you. You see? We have both learned something.\"" }
        ]
      },
      {
        "key": "afternoon",
        "label": "Give her the afternoon",
        "cost": { "turns": 500 },
        "outcomes": [
          { "chance": 100, "text": "It does not hurt. It is noon, and then it is evening, and your knees are a little older." }
        ]
      },
      {
        "key": "joke",
        "label": "Offer her somebody else's afternoon",
        "outcomes": [
          {
            "chance": 30,
            "effect": { "title": "Fae Humour", "type": "damage_down", "value": 0.4, "family": "Fae", "hours": 24 },
            "text": "She laughs so hard that she falls off the root. \"Go,\" she says, \"before I start to like you.\""
          },
          {
            "chance": 70,
            "health": -0.6,
            "effect": { "title": "In Her Debt", "type": "damage_up", "value": 0.3, "hours": 24 },
            "text": "She does not laugh. Neither does anything else that lives here, from then on."
          }
        ]
      }
    ]
  },
  {
    "key": "lantern",
    "title": "The Lantern",
    "text": "A lantern hangs in the air, a few steps ahead. When you walk, it moves. When you stop, it waits, and you could swear that it taps its foot.",
    "zones": ["Ancient Grove", "Haunted Marsh"],
    "options": [
      {
        "key": "follow",
        "label": "Follow it",
        "cost": { "turns": 70 },
        "outcomes": [
          { "chance": 55, "cache": true, "text": "It stops above a flat stone and goes out. Under the stone somebody has hidden what they could not take with them." },
          { "chance": 45, "health": -0.3, "text": "It leads you into water up to your chest, waits until you have finished swearing, and goes out." }
        ]
      },
      {
        "key": "greet",
        "label": "Greet it and go your own way",
        "outcomes": [
          {
            "chance": 100,
            "effect": { "title": "Polite Company", "type": "spawn_rate_down", "value": 0.25, "hours": 24 },
            "text": "It bobs, once. It stays behind you all day, and most things that look in your direction change their mind."
          }
        ]
      }
    ]
  },
  {
    "key": "nest",
    "title": "The Nest on the Rock",
    "text": "A harpy nest sits on a needle of rock, high above the grass. It glitters. Harpies collect everything that shines, and they count it every evening. Below, in the grass, lies an egg.",
    "place": "explore",
    "zones": ["Whispering Plains"],
    "options": [
      {
        "key": "climb",
        "label": "Climb up for the treasure",
        "outcomes": [
          { "chance": 50, "gold": 320, "text": "Buckles, rings, and a whole lot of loose coins. You leave the spoons." },
          {
            "chance": 50,
            "health": -0.4,
            "effect": { "title": "Counted and Missed", "type": "damage_up", "value": 0.35, "family": "Harpies", "hours": 24 },
            "text": "Evening comes early out here."
          }
        ]
      },
      {
        "key": "egg",
        "label": "Carry the egg back up",
        "cost": { "turns": 80 },
        "outcomes": [
          {
            "chance": 100,
            "effect": { "title": "Friend of the Nest", "type": "damage_down", "value": 0.4, "family": "Harpies", "hours": 24 },
            "text": "You carry it up in your shirt and leave everything else as it is. From then on the screaming above you sounds less personal."
          }
        ]
      },
      {
        "key": "around",
        "label": "Walk around the rock",
        "outcomes": [
          { "chance": 100, "text": "From a distance it looks like a crown." }
        ]
      }
    ]
  },
  {
    "key": "rider",
    "title": "The Rider",
    "text": "A courier reins in beside you, with a spare horse and no patience. \"Ride with me, for a fee. Or race me to the stone tower. Same price, and I always win, but you can have my purse if I don't.\"",
    "place": "travel",
    "zones": ["Whispering Plains"],
    "options": [
      {
        "key": "ride",
        "label": "Pay for the ride",
        "cost": { "gold": 120 },
        "outcomes": [
          { "chance": 100, "turns": 260, "text": "The plains fly past. You learn three songs and two things about her husband." }
        ]
      },
      {
        "key": "race",
        "label": "Race her",
        "cost": { "gold": 120 },
        "outcomes": [
          { "chance": 45, "gold": 400, "text": "You win by the length of a nose. Not yours, the horse's." },
          { "chance": 55, "text": "She always wins." }
        ]
      },
      {
        "key": "walk",
        "label": "Keep walking",
        "outcomes": [
          { "chance": 100, "text": "Her dust hangs in the air long after she is gone." }
        ]
      }
    ]
  },
  {
    "key": "ferryman",
    "title": "The Ferryman",
    "text": "A flat boat lies at the bank. The man in it wears a hood, and there is not much under the hood. \"It used to be two coins,\" he says. \"Everything gets more expensive.\"",
    "place": "travel",
    "zones": ["Haunted Marsh"],
    "options": [
      {
        "key": "pay",
        "label": "Pay and get in",
        "cost": { "gold": 180 },
        "outcomes": [
          { "chance": 100, "turns": 380, "text": "He rows without a splash. On the other side you notice that your boots are dry and that you have not been breathing." }
        ]
      },
      {
        "key": "wade",
        "label": "Wade through the marsh",
        "cost": { "turns": 60 },
        "outcomes": [
          { "chance": 55, "turns": 280, "text": "It is deeper than it looks, but shorter, too. You come out green and early." },
          { "chance": 45, "health": -0.4, "text": "Something down there has been waiting for somebody who saves on the fare." }
        ]
      },
      {
        "key": "take",
        "label": "Take the boat from him",
        "outcomes": [
          {
            "chance": 100,
            "gold": 260,
            "effect": { "title": "Barred From the Boat", "type": "hp_up", "value": 0.3, "family": "Undead", "hours": 24 },
            "text": "He steps out and lets you have it, with today's takings. From the water you see him talk to the others on the bank. He is pointing at you."
          }
        ]
      }
    ]
  },
  {
    "key": "kettle",
    "title": "The Unwatched Kettle",
    "text": "A kettle boils over a green fire. Nobody is there. A spoon stirs by itself. It stops when you come closer, and then it stirs faster, as if nothing had happened.",
    "place": "explore",
    "zones": ["Haunted Marsh"],
    "options": [
      {
        "key": "season",
        "label": "Add what is missing",
        "needs": { "skill": "alchemy", "level": 10 },
        "outcomes": [
          {
            "chance": 100,
            "health": 0.5,
            "effect": { "title": "A Witch's Respect", "type": "damage_down", "value": 0.4, "family": "Witches", "hours": 24 },
            "text": "A pinch of Gravemoss, stirred to the left. The fire turns blue. From the reeds comes slow, serious applause, and somebody hands you a bowl."
          }
        ]
      },
      {
        "key": "steal",
        "label": "Steal the kettle",
        "later": true,
        "outcomes": [
          { "chance": 100, "gold": 320, "text": "It is heavy and hot, and a trader from Thornwall buys it without asking anything. That should have made you think." }
        ]
      },
      {
        "key": "taste",
        "label": "Taste it",
        "outcomes": [
          { "chance": 50, "health": 1, "text": "It tastes of stars and onions. Every ache you had is gone, and one that you had forgotten." },
          { "chance": 50, "health": -0.4, "text": "It is not soup." }
        ]
      }
    ]
  },
  {
    "key": "kettle_owners",
    "title": "Three Women and No Kettle",
    "text": "Three women stand in the path, and it is no accident. \"We were in the middle of something,\" says the first. \"With onions,\" says the second. The third one only looks at your pockets.",
    "zones": ["Haunted Marsh"],
    "after_scene": "kettle",
    "after_option": "steal",
    "options": [
      {
        "key": "pay",
        "label": "Pay for a new one",
        "cost": { "gold": 280 },
        "outcomes": [
          { "chance": 100, "health": 1, "text": "The third one takes the gold. The second one hands you a bowl of soup. It is very good, and you finish it, because they are watching." }
        ]
      },
      {
        "key": "work",
        "label": "Offer to work it off",
        "cost": { "turns": 250 },
        "outcomes": [
          { "chance": 100, "text": "You stir until evening, always to the left. They are not bad company." }
        ]
      },
      {
        "key": "deny",
        "label": "Say that it wasn't you",
        "outcomes": [
          { "chance": 35, "text": "\"Hm,\" says the first, and they go. You start to breathe again at the next milestone." },
          {
            "chance": 65,
            "health": -0.5,
            "effect": { "title": "Cursed by Three", "type": "damage_up", "value": 0.3, "hours": 24 },
            "text": "\"It was,\" says the third one. It is all she says, and it does not even rhyme, but it is a curse."
          }
        ]
      }
    ]
  },
  {
    "key": "overtime",
    "title": "Overtime",
    "text": "A gravedigger leans on his spade beside an open grave. The coffin next to it knocks. \"Every time,\" he says. \"Give me a hand, or give me a hammer.\"",
    "place": "explore",
    "zones": ["Haunted Marsh"],
    "options": [
      {
        "key": "hold",
        "label": "Hold the lid",
        "cost": { "turns": 90 },
        "outcomes": [
          { "chance": 100, "gold": 300, "text": "You sit on it while he hammers. It takes forty nails and some singing. He shares his wages with you." }
        ]
      },
      {
        "key": "open",
        "label": "Open the coffin",
        "outcomes": [
          { "chance": 50, "cache": true, "text": "\"Finally,\" says the dead man, presses a box into your arms, and lies down again. \"That one was not mine.\"" },
          { "chance": 50, "health": -0.4, "camp": "Undead", "text": "There is more than one in there. There are more than you would think fit in there." }
        ]
      },
      {
        "key": "leave",
        "label": "Wish him a quiet evening",
        "outcomes": [
          { "chance": 100, "text": "\"Ha,\" he says." }
        ]
      }
    ]
  },
  {
    "key": "humming_crystal",
    "title": "The Humming Crystal",
    "text": "A crystal as high as a house hums, deep and even. You can feel it in your teeth. When you hum back, it changes the tune and waits.",
    "place": "explore",
    "zones": ["Crystal Caverns"],
    "options": [
      {
        "key": "sing",
        "label": "Find the right note",
        "cost": { "turns": 90 },
        "outcomes": [
          {
            "chance": 100,
            "effect": { "title": "In Tune", "type": "yield_up", "value": 0.25, "resource": "Mithril Ore", "hours": 24 },
            "text": "It takes a while until you agree on a key. Then the walls answer, and you can hear where the mithril is."
          }
        ]
      },
      {
        "key": "strike",
        "label": "Strike it with the pickaxe",
        "cost": { "turns": 50 },
        "outcomes": [
          { "chance": 55, "cache": true, "text": "It breaks with a sound like a choir in a bad mood. Something falls out between the splinters." },
          { "chance": 45, "health": -0.5, "text": "It strikes back. Nobody has told you that they can do that." }
        ]
      },
      {
        "key": "listen",
        "label": "Sit down and listen",
        "outcomes": [
          { "chance": 100, "health": 0.5, "text": "You close your eyes for a moment. When you open them you feel better, and there is moss on your shoulder." }
        ]
      }
    ]
  },
  {
    "key": "freezing_flame",
    "title": "The Freezing Flame",
    "text": "A fire elemental, no bigger than a cat, sits in a niche and shivers. It has turned blue at the edges. It sneezes, and a spark lands on your sleeve.",
    "place": "explore",
    "zones": ["Crystal Caverns"],
    "options": [
      {
        "key": "feed",
        "label": "Gather some firewood for it",
        "cost": { "turns": 80 },
        "outcomes": [
          {
            "chance": 100,
            "effect": { "title": "Warm Friends", "type": "damage_down", "value": 0.4, "family": "Elementals", "hours": 24 },
            "text": "It eats all of it and your walking stick, and turns orange again. After that, the larger ones nod to you. You did not know that they had necks."
          }
        ]
      },
      {
        "key": "bottle",
        "label": "Catch it in a bottle",
        "outcomes": [
          {
            "chance": 100,
            "gold": 320,
            "effect": { "title": "Kidnapper", "type": "damage_up", "value": 0.35, "family": "Elementals", "hours": 24 },
            "text": "A lamp maker in Thornwall pays well for it. Its family does not see this as a career."
          }
        ]
      },
      {
        "key": "leave",
        "label": "Wish it all the best",
        "outcomes": [
          { "chance": 100, "text": "It waves. Your sleeve is still smoking an hour later." }
        ]
      }
    ]
  },
  {
    "key": "not_for_you",
    "title": "Not for You",
    "text": "At the end of a flooded corridor is a door, dry and freshly painted. It says: NOT FOR YOU. Below that, in smaller letters: YES, YOU.",
    "place": "explore",
    "zones": ["Sunken Ruins"],
    "options": [
      {
        "key": "open",
        "label": "Open it anyway",
        "cost": { "turns": 60 },
        "outcomes": [
          { "chance": 55, "cache": true, "text": "Behind it is a small, tidy room with a box and a note: \"All right, then.\"" },
          { "chance": 45, "health": -0.5, "text": "Behind it is the sea." }
        ]
      },
      {
        "key": "knock",
        "label": "Knock",
        "later": true,
        "outcomes": [
          { "chance": 100, "text": "After a while a voice says: \"Not today.\" It does not sound unfriendly." }
        ]
      },
      {
        "key": "leave",
        "label": "Turn around",
        "outcomes": [
          { "chance": 100, "text": "Halfway down the corridor you hear the door open, just a crack, and close again." }
        ]
      }
    ]
  },
  {
    "key": "today",
    "title": "Today",
    "text": "The same door, but somebody has painted over the sign. It says: OH, IT IS YOU. The door is open. Inside, a table is laid for two, and one of the chairs is much too large.",
    "zones": ["Sunken Ruins"],
    "after_scene": "not_for_you",
    "after_option": "knock",
    "options": [
      {
        "key": "dine",
        "label": "Sit down and eat",
        "outcomes": [
          {
            "chance": 100,
            "health": 1,
            "effect": { "title": "Guest of the House", "type": "damage_down", "value": 0.3, "hours": 24 },
            "text": "You never see your host, but your cup is never empty. When you leave, the things in the water make way for you."
          }
        ]
      },
      {
        "key": "silver",
        "label": "Take the silver and go",
        "outcomes": [
          {
            "chance": 100,
            "gold": 300,
            "cache": true,
            "effect": { "title": "Bad Guest", "type": "damage_up", "value": 0.3, "hours": 24 },
            "text": "You are quick. Behind you a chair falls over. It was not empty."
          }
        ]
      }
    ]
  },
  {
    "key": "tribute",
    "title": "Tribute",
    "text": "Five stone serpents stand in a half circle with their mouths open. In each mouth lies gold. The floor in front of them is worn smooth by knees, or by something that has none.",
    "zones": ["Sunken Ruins"],
    "options": [
      {
        "key": "give",
        "label": "Add some of your own",
        "cost": { "gold": 150 },
        "outcomes": [
          {
            "chance": 100,
            "effect": { "title": "Tribute Paid", "type": "damage_down", "value": 0.4, "family": "Serpents", "hours": 24 },
            "text": "One of them closes its mouth. It is an odd feeling when stone approves of you."
          }
        ]
      },
      {
        "key": "take",
        "label": "Empty the mouths",
        "outcomes": [
          {
            "chance": 100,
            "gold": 400,
            "effect": { "title": "Thief of Tribute", "type": "hp_up", "value": 0.35, "family": "Serpents", "hours": 24 },
            "text": "You need both hands to carry it. At the door you count the statues again. Four."
          }
        ]
      },
      {
        "key": "bow",
        "label": "Bow and move on",
        "outcomes": [
          { "chance": 100, "text": "It can't hurt. Down here most things can, so this is a nice change." }
        ]
      }
    ]
  },
  {
    "key": "reflection",
    "title": "The Reflection",
    "text": "In a still pool you see your own reflection. It waves first. Then it points at something behind it, deep down, where something shines.",
    "place": "explore",
    "zones": ["Sunken Ruins"],
    "options": [
      {
        "key": "reach",
        "label": "Reach into the water",
        "outcomes": [
          { "chance": 50, "gold": 420, "text": "It helps you lift it. For a moment you hold hands. Its hand is warmer than yours." },
          {
            "chance": 50,
            "health": -0.5,
            "effect": { "title": "It Has Seen You", "type": "damage_up", "value": 0.35, "family": "Abominations", "hours": 24 },
            "text": "It pulls. You are stronger, but not by much, and now you both know it."
          }
        ]
      },
      {
        "key": "wave",
        "label": "Wave back",
        "outcomes": [
          {
            "chance": 100,
            "effect": { "title": "Two of You", "type": "hp_down", "value": 0.25, "family": "Abominations", "hours": 24 },
            "text": "It nods and walks away, in the other direction. All day, the abominations you meet look as if somebody had been there before you."
          }
        ]
      },
      {
        "key": "leave",
        "label": "Leave, without turning your back",
        "outcomes": [
          { "chance": 100, "text": "It watches you go. It looks a little hurt." }
        ]
      }
    ]
  },
  {
    "key": "three_cups",
    "title": "Three Cups",
    "text": "A man sits at the roadside behind a crate with three cups on it. \"Find the pea,\" he says. \"One in, three out. I have a family to feed.\" The pea is under the left cup. You saw it. You are almost sure.",
    "place": "travel",
    "options": [
      {
        "key": "bet",
        "label": "Bet on the left cup",
        "cost": { "gold": 100 },
        "outcomes": [
          { "chance": 35, "gold": 300, "text": "It really is the left one. He looks at his own hands as if they had betrayed him." },
          { "chance": 65, "text": "It is not the left one. It is under no cup at all, as you understand about an hour later." }
        ]
      },
      {
        "key": "expose",
        "label": "Lift all three cups",
        "cost": { "turns": 30 },
        "outcomes": [
          { "chance": 50, "gold": 180, "text": "No pea. The people around you want their money back, and he pays you to stop talking." },
          { "chance": 50, "health": -0.4, "text": "No pea. But two friends, and they are standing right behind you." }
        ]
      },
      {
        "key": "walk",
        "label": "Keep your gold",
        "outcomes": [
          { "chance": 100, "text": "\"It was the right one!\" he calls after you. You will never know." }
        ]
      }
    ]
  },
  {
    "key": "berries",
    "title": "Edible, Technically",
    "text": "Rowan Delk kneels beside a bush and holds out a handful of berries to you, dark and shiny. \"Edible,\" he says. \"Technically.\"",
    "place": "explore",
    "options": [
      {
        "key": "ask",
        "label": "Ask about this place instead",
        "cost": { "turns": 100 },
        "outcomes": [
          {
            "chance": 100,
            "effect": { "title": "Rowan's Notes", "type": "yield_up", "value": 0.15, "hours": 24 },
            "text": "He talks for an hour, mostly about moss. For Rowan that is a speech. You remember enough of it to find more than you would have found alone."
          }
        ]
      },
      {
        "key": "eat",
        "label": "Eat them",
        "outcomes": [
          { "chance": 65, "health": 0.6, "text": "They are wonderful. \"Interesting,\" says Rowan and makes a note." },
          { "chance": 35, "health": -0.3, "text": "\"Ah,\" says Rowan and makes a note." }
        ]
      },
      {
        "key": "decline",
        "label": "Say that you are not hungry",
        "outcomes": [
          { "chance": 100, "text": "\"Nobody ever is,\" says Rowan and eats one himself. You wait a moment, out of interest. Nothing happens." }
        ]
      }
    ]
  },
  {
    "key": "broken_bridge",
    "title": "The Broken Bridge",
    "text": "The middle of the bridge is missing. On the other side stands a sheep. It must have got there somehow.",
    "place": "travel",
    "options": [
      {
        "key": "jump",
        "label": "Take a run-up and jump",
        "cost": { "turns": 50 },
        "outcomes": [
          { "chance": 60, "turns": 270, "text": "You land on your feet, next to the sheep. It looks impressed, for a sheep." },
          { "chance": 40, "health": -0.5, "text": "You now know how deep it is." }
        ]
      },
      {
        "key": "mend",
        "label": "Mend it",
        "needs": { "skill": "woodcutting", "level": 10 },
        "cost": { "turns": 100 },
        "outcomes": [
          { "chance": 100, "gold": 330, "text": "The first three carts pay you what the long way round would have cost them. The sheep crosses for free." }
        ]
      },
      {
        "key": "ford",
        "label": "Look for a ford",
        "outcomes": [
          { "chance": 100, "text": "You find one around noon. The sheep is already there." }
        ]
      }
    ]
  },
  {
    "key": "campfire",
    "title": "Still Warm",
    "text": "A campfire, burned down but still warm. A pot, a blanket, and one boot. Nobody answers when you call.",
    "place": "explore",
    "options": [
      {
        "key": "rest",
        "label": "Sit down for a while",
        "cost": { "turns": 60 },
        "outcomes": [
          {
            "chance": 100,
            "health": 1,
            "effect": { "title": "Well Rested", "type": "damage_down", "value": 0.15, "hours": 12 },
            "text": "The soup in the pot is good. You leave a coin for it and, after some thought, the boot."
          }
        ]
      },
      {
        "key": "search",
        "label": "Search the blanket",
        "outcomes": [
          { "chance": 55, "gold": 140, "text": "There are coins sewn into the seam. Whoever it was, they were careful, except with boots." },
          { "chance": 45, "health": -0.4, "text": "The owner comes back. He has found his other boot, and he uses it." }
        ]
      },
      {
        "key": "on",
        "label": "Move on",
        "outcomes": [
          { "chance": 100, "text": "For the rest of the day you look out for somebody with one boot." }
        ]
      }
    ]
  },
  {
    "key": "singing_lessons",
    "title": "Singing Lessons",
    "text": "\"You have seen my notice in Millbrook,\" says the man. You have. Everybody has. He takes your arm. \"One lesson, for a small fee. You have the ribs for it.\"",
    "place": "travel",
    "options": [
      {
        "key": "learn",
        "label": "Take a lesson",
        "cost": { "gold": 80 },
        "outcomes": [
          {
            "chance": 100,
            "effect": { "title": "Singing Out Loud", "type": "spawn_rate_down", "value": 0.35, "hours": 24 },
            "text": "You practise all day. Hardly anything comes near you. He says that this is normal at the beginning."
          }
        ]
      },
      {
        "key": "duet",
        "label": "Sing with him for the travellers",
        "cost": { "turns": 40 },
        "outcomes": [
          { "chance": 50, "gold": 200, "text": "They pay well. Mostly so that you stop." },
          {
            "chance": 50,
            "effect": { "title": "A Mating Call", "type": "spawn_rate_up", "value": 0.3, "hours": 24 },
            "text": "Something in the distance answers. Then something else does. They sound hopeful."
          }
        ]
      },
      {
        "key": "flee",
        "label": "Remember an appointment",
        "outcomes": [
          { "chance": 100, "text": "\"Everyone has appointments!\" he calls after you, perfectly in tune." }
        ]
      }
    ]
  }
]
$scenes$::jsonb) AS "scene" (
  "key" text, "title" text, "text" text, "place" text, "zones" jsonb,
  "after_scene" text, "after_option" text, "options" jsonb
)
ON CONFLICT ("key") DO NOTHING;
