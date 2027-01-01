"""The drawing orders for the ordinary monsters with all ten affixes.

    python scripts/monster-art/texts.py OUT     writes OUT/<monster>-<sheet>.txt and OUT/runs.json

Every monster gets three sheets of four figures (see SHEETS). Codex draws one sheet per run from the text and two
reference pictures. runs.json names both pictures for each sheet: a style picture (MAN, WOLF or SPORE, see STYLES), a figure of an
earlier picture ("raw2/venomous_spider:1" is its quarter top right), the picture of the game so far (OOZE), or the
ordinary figure of sheet a ("rat_king-a:0").
"""
import json
import sys
from pathlib import Path

SHEETS = {
    'a': ['normal', 'attack', 'weak', 'frail'],
    'b': ['tough', 'gigantic', 'swift', 'ferocious'],
    'c': ['venomous', 'shaman', 'ancient', 'spectral'],
}
PLACES = ['Top left', 'Top right', 'Bottom left', 'Bottom right']

GHOST = 'the whole figure only in pale ice blue and white with a dark blue outline, glowing white eyes'
# Ancient queens and witches get a beard without this
OLD_WOMAN = 'very old and mighty: the wrinkled face of an old woman with a smooth chin, very long loose white hair down to the hips, golden rings and bracelets, moss and small red mushrooms growing on the shoulders'

# What an affix looks like, for each kind of body. The signs are the same everywhere: bandages, iron plates, blue for fast,
# red for wild, violet and bright green for poison, a horned skull and cyan for magic, gold, moss and white hair for age.
KINDS = {
    'humanoid': {
        'attack': 'in the middle of its attack to the left, mouth open, body stretched forward',
        'weak': 'clearly smaller, starved and thin, hunched, in faded colours, with tired eyes and only a poor, broken weapon',
        'frail': 'wounded: bandages around the head and one leg, one arm in a sling, leaning on a wooden crutch',
        'tough': 'stocky and broad, with heavy riveted iron plates on shoulders, arms and knees, scars, and a sturdier weapon with iron bands',
        'gigantic': 'a giant of its kind: a huge, massive body with thick arms and legs, a small head, and an oversized weapon held in both hands',
        'swift': 'lean, running to the left in one long stride, a long light blue scarf streaming behind it, a light blade in each hand',
        'ferocious': 'roaring with bared teeth, glowing red eyes, red war paint in stripes on face and body, weapon raised high',
        'venomous': 'poisoned and poisonous: violet blotches on the skin, bright green boils, bright green venom dripping from mouth and weapon',
        'shaman': 'with a horned animal skull and feathers as a headdress, a necklace of teeth, glowing cyan spirals and dots painted on the body, and a gnarled staff with a cyan flame',
        'ancient': 'very old and mighty: long white hair or beard, golden rings and bracelets, moss and small red mushrooms growing on shoulders and clothes',
        'spectral': f'a ghost: {GHOST}, the legs dissolve into a few thick curling wisps',
    },
    'beast': {
        'attack': 'leaping to the left with open jaws and claws out',
        'weak': 'clearly smaller, starved, with visible ribs, hanging ears and tail, faded colours and sad eyes',
        'frail': 'wounded: bandages around the body and around one front leg, which it holds up, and a torn ear',
        'tough': 'with riveted iron plates strapped over back, shoulders and chest, a thick neck and scars',
        'gigantic': 'a giant of its kind: a mountain of a body on huge legs, with a small head',
        'swift': 'lean and long, in full sprint to the left, all legs stretched, with a bright blue streak along the whole back',
        'ferocious': 'roaring with long fangs, glowing red eyes, hair or skin on end, red war paint in stripes across the body',
        'venomous': 'poisonous: violet blotches on the body, bright green boils on the back, bright green drool dripping from the mouth',
        'shaman': 'with a horned animal skull and feathers on its head, a necklace of teeth, glowing cyan spirals and dots on the body, and two small cyan flames floating beside it',
        'ancient': 'very old and mighty: long white mane and beard, golden rings around the legs, moss and small red mushrooms growing on the back',
        'spectral': f'a ghost: {GHOST}, back and tail end in a few thick curling wisps',
    },
    'bat': {
        'attack': 'diving to the left with open mouth and claws stretched forward',
        'weak': 'clearly smaller and thin, with torn, drooping wings, hanging ears and faded colours',
        'frail': 'wounded: one wing splinted and bandaged, a bandage around the head, hanging crookedly in the air',
        'tough': 'with riveted iron plates on chest and head and studded leather along the arms of the wings',
        'gigantic': 'a giant of its kind: a huge round body, mighty wings that fill the whole quarter, a small head',
        'swift': 'slim, shooting to the left with the wings folded back like a swallow, a bright blue streak along wings and back',
        'ferocious': 'screeching with long fangs, glowing red eyes, red war paint in stripes on wings and chest',
        'venomous': 'poisonous: violet blotches on the wings, bright green boils on the body, bright green venom dripping from the fangs',
        'shaman': 'with a small horned skull and feathers on its head, glowing cyan spirals and dots on both wings, and a cyan flame between its claws',
        'ancient': 'very old and mighty: long white beard and fur collar, golden rings on ears and wing claws, moss and small red mushrooms on the shoulders',
        'spectral': f'a ghost: {GHOST}, the edges of the wings dissolve into thick curling wisps',
    },
    'bug': {
        'attack': 'rearing up and striking to the left with front legs and jaws',
        'weak': 'clearly smaller, thin and shrivelled, legs pulled in, in dull faded colours',
        'frail': 'wounded: two legs splinted with sticks and bandages, a bandage around the body, a cracked shell',
        'tough': 'with thick riveted iron plates on head and back and iron bands around the legs',
        'gigantic': 'a giant of its kind: an enormous swollen body on thick legs, with a tiny head',
        'swift': 'flat and long-legged, dashing to the left, with bright blue stripes along back and legs',
        'ferocious': 'jaws wide open, glowing red eyes, front legs raised, red war paint in stripes on back and legs',
        'venomous': 'poisonous: violet blotches, bright green boils on the back, bright green venom dripping from the jaws',
        'shaman': 'with a horned animal skull and feathers on its head, glowing cyan spirals and dots on the back, and two small cyan flames floating beside it',
        'ancient': 'very old and mighty: long white bristles like a beard, golden rings around the legs, moss and small red mushrooms growing on the back',
        'spectral': f'a ghost: {GHOST}, the tips of the legs dissolve into thick curling wisps',
    },
    'serpent': {
        'attack': 'striking to the left with open mouth and long fangs',
        'weak': 'clearly smaller and thin, limp, with peeling skin in faded colours and a hanging head',
        'frail': 'wounded: bandages around the body in two places and around the head, a bent tail',
        'tough': 'with riveted iron rings and plates along the whole back and an iron plate on the head',
        'gigantic': 'a giant of its kind: coils as thick as a tree trunk fill the whole quarter, with a small head',
        'swift': 'slim, shooting to the left in long curves, with a bright blue stripe along the whole back',
        'ferocious': 'mouth wide open, glowing red eyes, body raised high, red war paint in stripes across the body',
        'venomous': 'poisonous: violet blotches on the scales, bright green boils, bright green venom dripping from the fangs',
        'shaman': 'with a horned animal skull and feathers on its head, a necklace of teeth, glowing cyan spirals and dots along the body, and two small cyan flames floating beside it',
        'ancient': 'very old and mighty: long white whiskers like a beard, golden rings around the body, moss and small red mushrooms growing on the back',
        'spectral': f'a ghost: {GHOST}, the tail dissolves into thick curling wisps',
    },
    'golem': {
        'attack': 'swinging a mighty fist to the left',
        'weak': 'clearly smaller and crumbling, with thin arms, missing pieces, hanging head and dull faded colours',
        'frail': 'damaged: deep cracks everywhere, one arm broken and tied on with bandages and wooden splints, leaning to one side',
        'tough': 'twice as thick, with riveted iron bands around arms, chest and legs and plates like shields on the forearms',
        'gigantic': 'a giant of its kind: enormous shoulders, arms and fists that fill the whole quarter, with a tiny head',
        'swift': 'slim with long legs, running to the left in one long stride, with glowing bright blue lines along arms and legs',
        'ferocious': 'roaring, glowing red eyes, red glow in all cracks, red war paint on chest and arms, both fists raised',
        'venomous': 'poisonous: violet crusts on the body, bright green slime running out of the cracks and dripping from the fists',
        'shaman': 'with a horned animal skull and feathers on its head, a necklace of teeth, glowing cyan spirals and dots on the body, and a cyan flame above its open hand',
        'ancient': 'very old and mighty: weathered, a long white beard of lichen, golden bands around arms and neck, grass, moss and small red mushrooms on the shoulders',
        'spectral': f'a ghost: {GHOST}, the legs dissolve into a few thick curling wisps',
    },
    'plant': {
        'attack': 'lashing out to the left with its branch arms',
        'weak': 'clearly smaller and withered, with few dry leaves, drooping branches and faded colours',
        'frail': 'damaged: broken branches tied up with bandages and wooden splints, leaning on a stick',
        'tough': 'with riveted iron plates nailed onto trunk and arms, a thicker trunk, and an old axe stuck in its back',
        'gigantic': 'a giant of its kind: a trunk as wide as a tower, huge root feet and arms that fill the whole quarter, with a small face',
        'swift': 'slender like a sapling, running to the left on long root legs, with bright blue leaves streaming behind it',
        'ferocious': 'mouth wide open with teeth of splinters, glowing red eyes, red sap in stripes like war paint, both claws raised',
        'venomous': 'poisonous: violet fungus on the bark, bright green boils, bright green slime dripping from the branches',
        'shaman': 'with a horned animal skull and feathers on its crown, a necklace of teeth, glowing cyan spirals and dots on the trunk, and two small cyan flames floating beside it',
        'ancient': 'very old and mighty: gnarled, a long white beard of moss, golden rings around the branches, many small red mushrooms',
        'spectral': f'a ghost: {GHOST}, the roots dissolve into thick curling wisps',
    },
    'spirit': {
        'attack': 'shooting forward to the left with flaring light',
        'weak': 'clearly smaller, dim and faded, about to go out, with a sad look',
        'frail': 'torn and cracked, pieces break off, held together with strips of white bandage',
        'tough': 'inside a cage of riveted iron bands and plates that protect it like armour',
        'gigantic': 'a giant of its kind: a huge mighty body that fills the whole quarter, with a small face',
        'swift': 'stretched long like a comet that flies to the left, with a bright blue tail of solid shapes',
        'ferocious': 'blazing and furious, mouth wide open, glowing red eyes, red flames and red stripes on the body',
        'venomous': 'poisonous: the body violet with bright green boils, bright green drops falling from it',
        'shaman': 'with a horned animal skull and feathers on its head and glowing cyan spirals and dots circling around it',
        'ancient': 'very old and mighty: a long white beard, golden rings around the body, moss and small red mushrooms growing on it',
        'spectral': f'a ghost: {GHOST}, hollow dark eyes instead of glowing ones, and thick curling wisps below',
    },
}

# Bodies without arms, legs or ears, which the texts above mention
KINDS['harpy'] = KINDS['humanoid'] | {
    'attack': 'diving to the left with spread wings and talons stretched forward',
    'weak': 'clearly smaller and thin, with ruffled feathers, bald spots and drooping wings, in faded colours',
    'frail': 'wounded: one wing splinted and bandaged, a bandage around the head, standing on one leg',
    'tough': 'stocky and broad, with riveted iron plates on head, chest and the front edges of the wings, scars, and iron bands around the legs',
    'gigantic': 'a giant of its kind: a huge heavy feathered body with mighty wings that fill the whole quarter, enormous talons and a small head',
    'swift': 'slim, shooting to the left with the wings folded back like a falcon, a bright blue streak along the wings',
    'ferocious': 'screeching with bared teeth, glowing red eyes, red war paint in stripes on face and body, wings and talons raised',
    'venomous': 'poisoned and poisonous: violet blotches on face and feathers, bright green boils, bright green venom dripping from mouth and talons',
    'shaman': 'with a horned animal skull and feathers as a headdress, a necklace of teeth, glowing cyan spirals and dots painted on the body, and a cyan flame held in one raised talon',
    'ancient': OLD_WOMAN,
}
KINDS['legless'] = KINDS['humanoid'] | {
    'frail': 'wounded: bandages around head and chest, one arm in a sling, leaning on a wooden crutch',
    'tough': 'stocky and broad, with heavy riveted iron plates on shoulders, arms and chest, scars, and a sturdier weapon with iron bands',
    'gigantic': 'a giant of its kind: a huge, massive body with thick arms, a small head, and an oversized weapon held in both hands',
    'swift': 'lean, rushing to the left, stretched far forward, a long light blue scarf streaming behind it, a light blade in each hand',
    'spectral': f'a ghost: {GHOST}, its lower end dissolves into a few thick curling wisps',
}
KINDS['swamp beast'] = KINDS['beast'] | {
    'weak': 'clearly smaller, starved, with visible ribs, a hanging head, faded colours and sad eyes',
    'frail': 'wounded: bandages around the body and around one front leg, which it holds up',
}
KINDS['tentacles'] = KINDS['bug'] | {
    'swift': 'stretched long, shooting to the left like a squid, tentacles trailing together, with a bright blue streak',
    'ferocious': 'mouth wide open, glowing red eyes, all tentacles raised, red war paint in stripes on the tentacles',
    'venomous': 'poisonous: dark blotches, bright green boils on the body, bright green venom dripping from mouth and tentacles',
    'ancient': 'very old and mighty: long white bristles like a beard, golden rings around the tentacles, moss and small red mushrooms growing on the body',
    'spectral': f'a ghost: {GHOST}, the tips of the tentacles dissolve into thick curling wisps',
}

# name, kind, what the normal figure looks like, texts of its own for single affixes
MONSTERS = [
    # Wolves
    ('Forest Wolf', 'beast', 'a fully grown forest wolf with thick dark brown fur, lighter chest and muzzle, a bushy tail and amber eyes, head low, snarling', {}),
    ('Dire Wolf', 'beast', 'an enormous dire wolf with a grizzled black and silver coat with a huge pale ruff, old red scars on muzzle and shoulder, orange eyes', {}),
    ('Alpha Wolf', 'beast', 'the leader of all wolves: a very large wolf with a pure black coat that has cold blue-grey highlights, burning golden eyes, a mane like a crown and silver scars on muzzle and flank', {}),
    ('Coyote', 'beast', 'a small coyote with a narrow muzzle, overlarge ears, a dusty sand-coloured coat with a grey back and thin long legs, slinking low, with a sly look', {}),
    ('Plains Wolf', 'beast', 'a lean plains wolf with very long legs, a tawny golden coat with a cream belly, a deep narrow chest and amber eyes', {}),
    ('Warg', 'beast', 'a hulking warg, larger than any wolf: coarse blackish brown bristles, high shoulders and a back that slopes down like a hyena, a massive lower jaw with tusks, small burning orange eyes', {}),
    ('Pack Alpha', 'beast', 'the biggest of the wargs: a grizzled iron-grey coat, a long pale mane blown by the wind, white old scars, one torn ear, a massive jaw and yellow eyes, standing proud', {}),
    # Boars
    ('Wild Boar', 'beast', 'a stocky brown wild boar with a bristled back, dried mud on its legs, small tusks and small furious eyes', {}),
    ('Tusked Boar', 'beast', 'a large grey-brown boar with a dark mane along the back, a pair of long curved yellow tusks and many old scars', {}),
    ('Great Boar', 'beast', 'a massive old boar with a hide like dark tree bark, crusts of mud and some moss, ivory tusks as long as swords and a broken arrow in its shoulder', {}),
    # Vermin
    ('Forest Rat', 'beast', 'a brown forest rat as big as a cat, with matted fur, a naked pink tail, wet black eyes and bared yellow teeth', {}),
    ('Field Mouse', 'beast', 'a small pale grey field mouse with large round pink ears and a long tail, standing cheekily on its hind legs with tiny fangs', {
        'gigantic': 'a giant of its kind: a mouse as big as a bear, round and heavy, with huge round ears and big front teeth'}),
    ('Giant Rat', 'beast', 'a rat as big as a dog, with scarred grey-brown fur, an arched back, a torn ear and very long yellow front teeth', {}),
    ('Rat King', 'beast', 'a writhing heap of five dark grey rats whose naked tails are knotted together, several heads with red eyes look out, the rat on top wears a crooked tin crown', {
        'attack': 'all rats of the heap leap to the left at once with open mouths', 'swift': 'the whole knot of rats runs to the left, stretched long, with a bright blue streak along their backs'}),
    ('Cave Rat', 'beast', 'a cave rat with cream-white fur, oversized thin pink ears, milky blind eyes, long whiskers and a naked tail', {}),
    ('Rat Matriarch', 'beast', 'a huge old mother rat with pale patchy fur, clouded eyes, a heavy belly and scars, three small pale rats sit on her back and at her feet', {}),
    ('Cavern Beetle', 'bug', 'a big glossy black beetle whose shell shines in oily blue, green and violet, with large saw-toothed jaws and six strong legs', {}),
    ('Giant Cave Spider', 'bug', 'a cave spider as big as a hound, with a pale cream body, long thin legs, a row of eight shining orange eyes and white silk hanging from its rear', {}),
    # Spiders
    ('Forest Spider', 'bug', 'a forest spider with hairy legs, mottled in bark brown and moss green, with a leaf pattern on its round rear and small shining eyes', {}),
    ('Web Spinner', 'bug', 'a pale ivory spider with a round fat rear and long thin legs that holds a round ball of white silk thread between its front legs', {}),
    ('Venomous Spider', 'bug', 'a spider with a blackish violet body, bright violet bands on the long legs, pale fangs and one bright green drop of venom', {
        'venomous': 'overflowing with poison: the rear swollen by big bright green glowing bubbles, bright green slime dripping from fangs and legs'}),
    ('Brood Mother', 'bug', 'a spider as big as a dog with coarse black and brown bristles, a swollen rear in which glowing amber eggs show, and several tiny spiders riding on her back', {}),
    # Bats
    ('Cave Bat', 'bat', 'a small brown-grey cave bat with spread leathery wings, big ears, tiny eyes and a pink open mouth with needle teeth', {}),
    ('Dire Bat', 'bat', 'a huge dire bat with black fur that has slate blue highlights, enormous ears, long hooked claws and ragged wings', {}),
    ('Vampire Bat', 'bat', 'a sleek vampire bat with dark brown fur, glowing red eyes, long white fangs and wine-red wings with visible veins', {}),
    ('Bat Swarm Lord', 'bat', 'a large grey-brown bat with violet wings, pink ears and red eyes, and a few tiny violet bats flying around it', {}),
    # Goblins
    ('Goblin Archer', 'humanoid', 'a thin green goblin with long ears in a ragged brown hood, with a crooked shortbow tied together with twine and a quiver, aiming an arrow to the left', {
        'attack': 'shooting: the bow fully bent, the arrow just leaving to the left', 'gigantic': 'a giant of its kind: a huge fat goblin with a small head and a bow as large as itself with a spear as an arrow',
        'swift': 'lean, running to the left in one long stride, a long light blue scarf streaming behind it, a small bow in one hand and an arrow in the other'}),
    ('Goblin Warrior', 'humanoid', 'a stocky green goblin in scavenged iron plates on a leather harness, with a notched sword and a dented round iron shield', {}),
    ('Goblin Shaman', 'humanoid', 'a green goblin in a patchwork robe of stolen cloth and moss, hung with small bones, with glowing green eyes, a gnarled staff with a small skull, and green fire in its free hand', {
        'shaman': 'a master of magic: a large horned skull with many feathers on its head, glowing cyan spirals and dots on the body, a huge staff with a cyan flame and two cyan flames floating beside it'}),
    ('Goblin Miner', 'humanoid', 'a muscular green goblin covered in grey dust, in a dented iron miner helmet that is too large and carries a burning candle, with a pickaxe in both hands', {}),
    ('Goblin Sapper', 'humanoid', 'a wiry green goblin with a mad grin and singed eyebrows, a belt of round black bombs across its chest, holding a bomb with a burning fuse', {
        'gigantic': 'a giant of its kind: a huge fat goblin with a small head that lifts a bomb as big as a barrel over its shoulder'}),
    ('Goblin Foreman', 'humanoid', 'a fat and strong green goblin in a leather coat with an iron badge and a miner helmet, swinging a long brown whip', {}),
    ('Goblin Chieftain', 'humanoid', 'a large muscular green goblin in dark iron armour with a fur collar, a crown of bent iron nails and a huge two-handed axe', {}),
    ('Goblin Gem Hunter', 'humanoid', 'a pale green goblin with dark round goggles, a short curved blade in one hand and a bulging sack on its back from which coloured gems look out', {}),
    ('Goblin Tunneler', 'humanoid', 'a short stout green goblin with thick boots and a leather cap, a big drill machine with brass pipes strapped to one arm, a little steam coming out', {}),
    ('Goblin Artificer', 'humanoid', 'a green goblin inventor in a long leather coat, several round magnifying lenses on a brass headband, a tool belt, holding a brass gun that gives off sparks', {}),
    ('Goblin King', 'humanoid', 'the king of the goblins, tall and heavy, with a hammered golden crown with rough gems, plate armour with golden edges, a red cape with white fur and a large golden mace with a gem, standing, without a throne', {}),
    # Bandits
    ('Bandit Scout', 'humanoid', 'a thin human bandit in a dark green hooded cloak and soft boots, a short bow on the back, a dagger in the hand, crouching and ready to jump', {}),
    ('Woodland Bandit', 'humanoid', 'a human bandit in patched green and brown leather, a brown cloth over mouth and nose, with a worn short sword', {}),
    ('Bandit Enforcer', 'humanoid', 'a very broad bald human bandit with a dark beard, boar leather armour with iron studs and a huge rough slab of iron as a sword', {}),
    ('Bandit Captain', 'humanoid', 'a confident human bandit leader with a short beard, a scarred iron breastplate over dark leather, a red sash, a helmet with a red plume and a longsword', {}),
    ('Highway Bandit', 'humanoid', 'a lean human bandit in a dusty tan leather coat and a wide brown hat, a red scarf over the nose, with a curved short blade', {}),
    ('Bandit Archer', 'humanoid', 'a human archer in a sand-coloured hooded tunic with leather bracers, with a short recurve bow and a quiver of black-feathered arrows, aiming to the left', {
        'attack': 'shooting: the bow fully bent, the arrow just leaving to the left',
        'gigantic': 'a giant: a huge, massive human with a small head and a bow as large as itself with a spear as an arrow',
        'swift': 'lean, running to the left in one long stride, a long light blue scarf streaming behind, a small bow in one hand and an arrow in the other'}),
    ('Bandit Lieutenant', 'humanoid', 'a human officer of the bandits with short dark hair, reinforced dark leather armour with one steel shoulder plate, a longsword, a round shield painted red and a map case at the belt', {}),
    ('Bandit Warlord', 'humanoid', 'the warlord of the bandits in full plate armour repaired with plates of different colours, a closed helmet with two horns, a torn dark red cape and a two-handed war hammer', {}),
    # Harpies
    ('Harpy', 'harpy', 'a harpy: wild brown hair, golden eyes, large brown feathered wings instead of arms, the whole body covered in brown feathers with a leather harness full of trinkets, strong yellow bird legs with talons, screeching', {}),
    ('Harpy Scout', 'harpy', 'a small lean harpy with narrow pointed wings instead of arms, the whole body covered in mottled grey-brown feathers, a short feather crest instead of hair, the face of a young woman with sharp eyes and thin bird legs with talons', {}),
    ('Harpy Windcaller', 'harpy', 'a large harpy with pale blue and grey wings instead of arms, a wavy pattern on the feathers, the whole body covered in long feathers like a gown, blue face paint, and small white whirlwinds around her talons', {
        'attack': 'beating both wings to the left and sending a white whirlwind forward'}),
    ('Harpy Matriarch', 'harpy', 'the queen of the harpies, very large, with deep grey wings with silver streaks instead of arms, half open like a cloak, the whole body covered in feathers, a golden collar, a crown of tall feathers, the stern face of a woman with cold yellow eyes and huge talons', {}),
    # Crawlers
    ('Cave Lurker', 'bug', 'a flat creature with many legs like a giant centipede and cricket, its grey-brown shell looks like the stone of the cave, with very long feelers and pale eyes, creeping low', {}),
    ('Rock Crawler', 'bug', 'an armoured creature as big as a dog, like a mixture of woodlouse and crab, with overlapping dark slate-grey plates like stone, strong jaws and hooked claws', {}),
    ('Burrower', 'bug', 'a thick, powerful digging insect with a heavy rounded head shield, huge shovel-like front claws, wide jaws and a brown shell with crusts of glittering minerals', {}),
    ('Tunnel Wyrm', 'serpent', 'a giant armoured worm that rises from its coils, with ochre and brown ring plates, a blunt head like a battering ram with a few crystals, and a round mouth with rings of teeth', {
        'weak': 'clearly smaller and thin, limp, with cracked plates in faded colours and a hanging head', 'attack': 'ramming to the left with the round mouth wide open'}),
    # Elementals
    ('Crystal Wisp', 'spirit', 'a floating ball of cold blue-white light with a small pointed crystal as its core, two bright slanted eyes, and a few short solid light threads below', {}),
    ('Shard Elemental', 'golem', 'a floating being of separate violet and light blue crystal shards that form a body with two heavy arms around a bright white core', {
        'frail': 'damaged: many shards broken and missing, the rest tied together with strips of white bandage, hanging low',
        'tough': 'twice as thick, with riveted iron bands around arms and chest and plates like shields on the forearms',
        'swift': 'slim, shooting to the left, with glowing bright blue lines along the arms',
        'spectral': f'a ghost: {GHOST}, the lowest shards dissolve into a few thick curling wisps'}),
    ('Storm Crystal', 'golem', 'a jagged formation of dark blue and violet crystal spikes that walks on two legs, with an angular body and yellow-white lightning between the spikes', {}),
    ('Crystal Titan', 'golem', 'a towering titan of interlocking crystal plates in turquoise, blue and violet, shoulders like the towers of a cathedral, and a bright white core in its chest', {}),
    # Fae
    ('Pixie Swarm', 'spirit', 'a swarm of seven tiny pixies with wings that fly close together in a ball, each with a colour of its own (red, orange, yellow, green, blue, violet, white), with cheeky faces and little sparks', {
        'weak': 'only three tired tiny pixies with drooping wings in faded colours', 'frail': 'the seven tiny pixies with bandages around heads and wings, holding each other up',
        'tough': 'the seven tiny pixies in little iron helmets with iron shields, in a tight group', 'gigantic': 'a giant swarm of about fifteen pixies that fills the whole quarter',
        'swift': 'the seven tiny pixies fly to the left in a row like an arrow, each with a bright blue scarf', 'ferocious': 'the seven tiny pixies with angry faces, glowing red eyes and red war paint, with tiny raised spears',
        'venomous': 'the seven tiny pixies in violet with bright green boils, throwing bright green drops', 'shaman': 'the seven tiny pixies around a horned skull with feathers, with cyan flames in their hands',
        'ancient': 'the seven tiny pixies with long white beards and golden rings, riding on red mushrooms', 'spectral': 'the seven tiny pixies as ghosts, only in pale ice blue and white with a dark blue outline, ending in thick curling wisps'}),
    ('Thorn Fairy', 'humanoid', 'a fairy as big as a cat with dark skin like a rose stem, black thorns on arms and back, a short dress of dark green leaves, wings like stained glass in teal and pink, red eyes and a long thorn as a spear', {'ancient': OLD_WOMAN}),
    ('Fae Knight', 'humanoid', 'a slim, proud fae knight with silver hair, armour of living brown bark with blue crystals, a long shining sword and large angular turquoise wings', {}),
    ('Fae Queen', 'humanoid', 'the queen of the fae, tall and slender, in a long gown of leaves and light, with a crown of crystal branches, huge wings with a pattern in pale gold, rose and turquoise, and a glowing wand', {'ancient': OLD_WOMAN}),
    # Golems
    ('Clay Golem', 'golem', 'a squat round golem of reddish brown clay, unfinished, with finger marks all over, two holes pressed in as eyes and a few glowing specks', {}),
    ('Stone Golem', 'golem', 'a broad golem of fitted grey stone blocks with granite fists, a little moss in the joints and dim yellow eyes', {}),
    ('Iron Golem', 'golem', 'a massive dark iron golem with rivets and seams, streaks of rust, and the orange glow of a furnace behind the slits of its eyes', {
        'tough': 'twice as thick, with extra layers of polished steel plates, big rivets and plates like shields on the forearms'}),
    ('Crystal Golem', 'golem', 'a tall golem of blue-grey stone from whose shoulders, back and fists large cyan and violet crystals grow, with glowing cyan eyes', {}),
    ('Gem Construct', 'golem', 'a golem made of large rough gemstones, every part of the body another colour: ruby, emerald, sapphire, amber and amethyst, with golden light in the joints', {}),
    ('Diamond Golem', 'golem', 'a golem of cut diamond with smooth shining facets in white and very pale blue, sharp dark lines between the facets and bright sparkles', {}),
    ('Golem Overlord', 'golem', 'the largest of all golems: a walking fortress of black ore and violet crystal, with spires like a crown on head and back, and a white-hot core in its cracked chest', {}),
    # Treants
    ('Twig Blight', 'plant', 'a knee-high tangle of dead branches, dry leaves and pale roots that stands on thin root legs like a crouching animal, without a face', {
        'gigantic': 'a giant of its kind: a tangle as broad as a tower that fills the whole quarter, on huge root legs',
        'ferocious': 'reared up like a spider with all sharp twigs pointing to the left, glowing red cracks in the wood, red sap in stripes like war paint'}),
    ('Bark Golem', 'plant', 'a stocky figure of thick ridged oak bark in warm brown, with heavy fists and two knots of glowing amber resin as eyes', {}),
    ('Dark Treant', 'plant', 'a walking dead tree with bark black as charcoal and grey edges, bare branches like claws, and a long split in its trunk that glows orange-red inside', {}),
    ('Elder Treant', 'plant', 'a huge walking oak with a gnarled brown trunk, a stern carved face, a beard of green moss, a full green crown of leaves and heavy root feet', {}),
    ('Moss Golem', 'plant', 'a big, round, soft-looking hulk completely covered in thick green moss, with small ferns and white flowers on its shoulders and dim yellow eyes', {}),
    ('Ancient Treant', 'plant', 'a tall walking elderwood tree with silver-grey bark on which fine golden lines glow, a wide crown of pale green leaves and long arms', {}),
    ('Treant Patriarch', 'plant', 'the oldest of all trees: a vast trunk with silver-white bark, a crown of leaves in autumn red and gold, branches like antlers, a long beard of roots and a wise, angry face', {}),
    # Spirits
    ('Forest Sprite', 'spirit', 'a small leaf spirit as big as a cat: its body is a plump closed bud of overlapping bright green leaves, in the middle of it a simple smiling face of pale golden light, a tuft of leaves on top, thin twig arms and two small pale green dragonfly wings, floating', {}),
    ('Wisp', 'spirit', 'a small will-o-the-wisp: a bright blue-white flame ball with two dark eyes and a few sparks around it', {}),
    ('Dryad', 'humanoid', 'a dryad: a tall slender figure of living wood with a face of pale bark, amber eyes, long hair of green leaves, a long dress of leaves and woven vines, and a vine whip in her hand', {'ancient': OLD_WOMAN}),
    ('Ancient Spirit', 'spirit', 'a towering spirit of golden light in the shape of a human, with antlers of light, bright empty eyes and a long robe that ends in broad golden ribbons', {}),
    # Swamp beasts
    ('Bog Toad', 'swamp beast', 'a toad as big as a dog with warty, mottled grey-green skin, bulging amber eyes, mud on its back and a wide open mouth with a long pink tongue', {}),
    ('Marsh Crawler', 'swamp beast', 'a low, broad swamp lizard with overlapping dark mud-brown and green plates, a flat blunt head with the eyes on top, short strong legs and a thick tail', {}),
    ('Swamp Hydra', 'swamp beast', 'a hydra with three snake heads on thick necks, dark green and black scales, a pale yellow belly, and a heavy body on four short legs, every head looks in another direction', {}),
    ('Ancient Crocodile', 'swamp beast', 'a gigantic old crocodile with a dark green-brown hide crusted with mud, algae and stones, jaws wide open with broken teeth and small yellow eyes', {}),
    # Undead
    ('Zombie', 'humanoid', 'a waterlogged zombie with swollen grey-green skin, torn brown rags, water plants hanging from its shoulders, dull white eyes and both arms stretched out', {}),
    ('Wraith', 'legless', 'a floating wraith: a ragged black and dark grey hooded robe without legs, two cold white eyes in the dark hood, and long thin pale hands', {}),
    ('Death Knight', 'humanoid', 'a death knight in full plate armour, blackened and corroded, with a closed visor behind which a cold green light glows, a torn dark cape and a greatsword with a glowing green edge', {}),
    ('Drowned Sailor', 'humanoid', 'a drowned sailor with blue-grey swollen skin in a torn navy blue jacket with a rope belt, seaweed and barnacles on him, and a rusty cutlass', {}),
    ('Skeletal Knight', 'humanoid', 'a clean white skeleton in complete dark steel armour with an open helmet and a faded red plume, a tall shield with a simple crest and a straight sword, standing like a soldier', {}),
    ('Spectral Captain', 'legless', 'the ghost of a sea captain in glowing teal: a long uniform coat with a high collar, a three-cornered hat, a drawn sabre, legs that fade into mist', {
        'spectral': f'almost faded away: {GHOST}, only hat, coat, sabre and eyes are still clear, everything below is thick curling wisps'}),
    ('Lich', 'humanoid', 'a lich: a skeleton mage in an ancient violet robe with golden edges, a tall golden crown, green flames in the eye sockets, a staff with a green crystal and a floating open book', {}),
    # Witches
    ('Cursed Villager', 'humanoid', 'a cursed villager with grey skin and milky white eyes in torn simple village clothes, standing stiff and crooked with a pitchfork in the hands', {}),
    ('Hag Servant', 'humanoid', 'a stooped servant of the hags in layers of stained brown cloth, the face hidden under a low hood, both hands glowing green, a small lantern at the belt', {}),
    ('Bog Witch', 'humanoid', 'a tall thin witch in blackish green robes with a pointed hood, glowing green spirals painted on her face, and a crooked staff from which herbs and small bottles hang', {'ancient': OLD_WOMAN}),
    ('Coven Mother', 'humanoid', 'the mother of the witches: tall and angular with grey-green skin, glowing white eyes, a crown of antlers, a long black and violet robe, and violet magic fire in both hands', {'ancient': OLD_WOMAN}),
    # Serpents
    ('Marsh Viper', 'serpent', 'a short thick viper with a triangular head and mottled brown and green scales, coiled, head raised, showing its fangs', {}),
    ('Sea Snake', 'serpent', 'a sleek sea snake with bands of dark grey and blue-green, a narrow head, a tail like a flat fin, raised in the shape of an S', {}),
    ('Naga Warrior', 'legless', 'a naga warrior: a human upper body in bronze scale armour with cold yellow snake eyes, a strong shining green snake tail instead of legs, with a trident and a small round shield', {
        'ancient': OLD_WOMAN,
        'swift': 'lean, shooting to the left on its stretched snake tail, a long light blue scarf streaming behind it, a light blade in each hand',
        'spectral': f'a ghost: {GHOST}, the snake tail dissolves into thick curling wisps'}),
    ('Naga Queen', 'legless', 'the queen of the naga: sapphire blue scales with golden edges all over the body like armour, a golden crown and a wide golden collar, a very long coiled snake tail instead of legs, and a golden sceptre with a white pearl', {
        'ancient': OLD_WOMAN,
        'swift': 'lean, shooting to the left on her stretched snake tail, a long light blue scarf streaming behind her, a light golden blade in each hand',
        'spectral': f'a ghost: {GHOST}, the snake tail dissolves into thick curling wisps'}),
    # Abominations
    ('Ooze', 'spirit', 'a translucent green slime as big as a barrel, shaped like a mound, with a skull and a few bones floating inside', {
        'attack': 'the slime throws itself to the left like a wave', 'weak': 'clearly smaller: a flat pale puddle with one small bone in it', 'frail': 'dried up: grey-green crust with cracks and holes, held together with a few bandages, the skull looks out',
        'tough': 'the slime has swallowed stones, an iron helmet and a round shield, which cover it like armour', 'gigantic': 'a giant slime that fills the whole quarter, with three skulls, a sword and a whole rib cage inside',
        'swift': 'the slime shoots to the left like an arrow, flat and long, with a bright blue streak on top', 'ferocious': 'the slime has formed a wide open mouth with big teeth of bone, red streaks run through it, the skull has red glowing eyes',
        'venomous': 'violet slime with many bright green bubbles', 'shaman': 'the slime wears a horned skull with feathers on top, glowing cyan spirals and dots swim inside, two small cyan flames float beside it',
        'ancient': 'dark green old slime with moss, small red mushrooms, a golden crown and golden coins inside', 'spectral': f'a ghost slime: {GHOST}, the skull inside is white, thick curling wisps on the right side'}),
    ('Tentacle Horror', 'tentacles', 'a knot of dark blue tentacles with pale tips and light blue undersides around one large glowing orange eye', {
        'attack': 'all tentacles strike to the left at once', 'weak': 'clearly smaller, with few thin limp tentacles, half closed eye, in faded colours', 'frail': 'wounded: several tentacles cut short and bandaged, a bandage across the eye',
        'tough': 'with riveted iron rings around all tentacles and an iron plate around the eye', 'gigantic': 'a giant of its kind: tentacles as thick as tree trunks fill the whole quarter, with a small eye',
        'ferocious': 'all tentacles raised, a wide mouth full of teeth below the red glowing eye, red war paint in stripes on the tentacles'}),
    ('Flesh Golem', 'golem', 'a hunched giant sewn together from parts that do not match, with coarse black stitches, patches of pale, pinkish and grey-green skin, iron bolts in the neck, and one arm much larger than the other, in torn trousers; no blood', {}),
    ('Eldritch Abomination', 'tentacles', 'a round violet body with many yellow eyes of different sizes, a huge mouth with pale teeth, and curled violet tentacles with pale undersides', {
        'attack': 'lunging to the left with the mouth wide open', 'weak': 'clearly smaller and shrivelled, with half closed eyes, limp thin tentacles and faded colours', 'frail': 'wounded: bandages across some of the eyes and around several tentacles',
        'tough': 'with riveted iron plates over the top of the body and iron rings around the tentacles', 'gigantic': 'a giant of its kind: a bloated body that fills the whole quarter, with dozens of small eyes and short thick tentacles'}),
]

# Drawn on 2027-01-01 as samples, in the same way
DONE = ['Goblin', 'Young Wolf', 'Skeleton']
# Creatures that already have a new picture: the first reference shows them
DRAWN = {
    'Dire Wolf': 'raw/dire-wolf-1:2', 'Venomous Spider': 'raw2/venomous_spider:1', 'Bat Swarm Lord': 'raw2/bat_swarm_lord:1',
    'Shard Elemental': 'raw2/shard_elemental:1', 'Tentacle Horror': 'raw2/tentacle_horror:1',
    'Eldritch Abomination': 'raw2/eldritch_abomination:1', 'Ooze': 'OOZE',
}
# Families with a face of their own: the first reference shows a relative
RELATIVES = {'goblin': ('goblin-4a:0', 'an ordinary goblin, a relative with the same skin, ears and nose'),
             'wolf': ('young_wolf-4a:0', 'a young wolf, a relative')}
WOLVES = ['Forest Wolf', 'Alpha Wolf', 'Coyote', 'Plains Wolf', 'Warg', 'Pack Alpha']
# Style pictures, the better match first: MAN is raw2/bandit_grunt:0, WOLF is raw/dire-wolf-1:2, SPORE is raw2/fungal_spore:1
STYLES = {'humanoid': ('MAN', 'WOLF'), 'harpy': ('MAN', 'WOLF'), 'legless': ('MAN', 'WOLF'),
          'golem': ('MAN', 'SPORE'), 'plant': ('SPORE', 'MAN'), 'spirit': ('SPORE', 'MAN')}

# Larger side of the ordinary figure in art pixels: common monsters are smaller than elites and leaders
ELITES = ['Venomous Spider', 'Giant Rat', 'Tusked Boar', 'Giant Cave Spider', 'Bandit Enforcer', 'Vampire Bat', 'Goblin Warrior', 'Dire Wolf',
          'Bandit Lieutenant', 'Burrower', 'Goblin Foreman', 'Harpy Windcaller', 'Dryad', 'Warg', 'Fae Knight', 'Iron Golem', 'Ancient Treant',
          'Wraith', 'Storm Crystal', 'Goblin Artificer', 'Swamp Hydra', 'Bog Witch', 'Diamond Golem', 'Flesh Golem', 'Naga Warrior',
          'Spectral Captain', 'Dark Treant', 'Crystal Golem']
LEADERS = ['Brood Mother', 'Rat King', 'Great Boar', 'Rat Matriarch', 'Bandit Captain', 'Bat Swarm Lord', 'Goblin Shaman', 'Alpha Wolf',
           'Elder Treant', 'Bandit Warlord', 'Goblin Chieftain', 'Harpy Matriarch', 'Ancient Spirit', 'Pack Alpha', 'Tunnel Wyrm', 'Fae Queen',
           'Treant Patriarch', 'Death Knight', 'Crystal Titan', 'Goblin King', 'Ancient Crocodile', 'Coven Mother', 'Golem Overlord',
           'Eldritch Abomination', 'Naga Queen', 'Lich']
SMALL = {'Field Mouse': 34, 'Wisp': 38, 'Crystal Wisp': 40, 'Twig Blight': 40, 'Cave Bat': 42}


def key_of(name: str) -> str:
    return name.lower().replace("'", '').replace(' ', '_')


def size_of(name: str) -> int:
    return SMALL.get(name) or (56 if name in LEADERS else 51 if name in ELITES else 46)


def references(name: str, kind: str, sheet: str) -> tuple[str, str, str]:
    """Both reference pictures, and what the text says about the first one."""
    first, second = STYLES.get(kind, ('WOLF', 'MAN'))
    if sheet != 'a':
        return f'{key_of(name)}-a:0', first, 'The first attached picture shows this creature.'
    if name in DRAWN:
        return DRAWN[name], first, 'The first attached picture shows this creature.'
    relative = RELATIVES.get('goblin' if name.startswith('Goblin') else 'wolf' if name in WOLVES else '')
    if relative:
        return relative[0], first, f'The first attached picture shows {relative[1]}.'
    return first, second, ''


def text_of(name: str, kind: str, look: str, own: dict[str, str], sheet: str) -> str:
    _, _, about = references(name, kind, sheet)
    figures = []
    for place, affix in zip(PLACES, SHEETS[sheet]):
        what = own.get(affix) or KINDS[kind].get(affix, '')
        if affix == 'normal':
            figures.append(f'{place}: the ordinary {name}, ready to fight, about {size_of(name)} art pixels tall or wide, whichever is larger.')
        elif affix == 'attack':
            figures.append(f'{place}: the ordinary {name} again, {what}.')
        else:
            size = ', as large as its quarter allows: about 60 art pixels tall or wide' if affix == 'gigantic' else ''
            figures.append(f'{place}: {affix.upper()}: {what}{size}.')
    style = 'second attached picture' if about else 'two attached pictures'
    return ' '.join(filter(None, [
        '$imagegen Generate exactly one square image and stop.',
        'Four figures of one and the same creature for a 16-bit fantasy role-playing game, in ONE square picture, in a grid of 2 by 2, one figure in the middle of each quarter.',
        f'The creature: {look}.',
        about,
        'In every quarter it is clearly the same kind of creature with the same face and the same basic colours, but each variant can be recognised at a glance by its outline and its colours.',
        *figures,
        'Every figure shows the whole body in a lively pose, turned slightly to the left side of the picture, where its opponent stands.',
        f'Draw it exactly in the pixel art style of the {style}: the same large square pixels, a black outline one pixel wide, muted colours, light from the top left, strong contrast and clear shapes, so that it stays readable when it is small.',
        'No figure except a gigantic one is more than 56 art pixels wide or high, and none touches another figure or the edge of its quarter.',
        'Everything is opaque, in solid colours, without speed lines and without blood.',
        'The background is flat magenta (#FF00FF) everywhere, also between arms and legs, without ground, shadow, glow, frame, grid lines, letters or text.',
    ]))


def main(out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    runs = []
    for sheet in SHEETS:
        for name, kind, look, own in MONSTERS:
            file = f'{key_of(name)}-{sheet}'
            (out / f'{file}.txt').write_text(text_of(name, kind, look, own, sheet) + '\n', encoding='utf-8')
            runs.append({'sheet': file, 'references': list(references(name, kind, sheet)[:2])})
    (out / 'runs.json').write_text(json.dumps(runs, indent=1), encoding='utf-8')
    print(len(runs), 'sheets for', len(MONSTERS), 'monsters')


if __name__ == '__main__':
    main(Path(sys.argv[1]))
