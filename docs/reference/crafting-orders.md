# Crafting Orders

"Make me an epic bow": the player orders pieces of a rarity, and the server crafts and forges until they are done. An order has the odds
and the price of doing it by hand, it only saves the taps. This page says what the TypeScript server, Rattle and Blood have to do alike.
The numbers are `ORDER_*` and `STASH_MAX_PIECES` in `CRAFTING_CONSTANTS`.

| Part | TypeScript |
| --- | --- |
| Rules, and what an order costs on average | `packages/game-engine/src/crafting/craftOrder.ts` |
| Service | `apps/api/src/services/crafting/orderRouteService.ts` |
| What an order shares with a craft | `apps/api/src/services/crafting/craftSteps.ts` |
| Types of the answers | `CraftOrder…` in `packages/shared/src/types/item.types.ts` |
| Website, the same for all three | `apps/web/src/components/crafting/CraftOrderWindow.tsx`, `apps/web/src/lib/craftOrders.ts` |

An order begins and ends in one request, so it needs no table.

## Servers without orders

A server that takes orders sends `craftOrders: { maxCrafts, maxPieces, guildLuck }` with the recipes (`GET /crafting/recipes` and
`GET /game/bootstrap`). `guildLuck` is the crafting bonus of the guild in points of Luck, which the website needs for the chances.
Without `craftOrders` the website shows neither orders nor the choice between backpack and stash. So a server that sends it must also
know `destination` in `POST /crafting/craft`.

## How an order goes

1. One piece is crafted, with the rarity and the bonus stats of any other craft.
2. If it has the wanted rarity or a better one, it is done. Otherwise it waits for a second one of its rarity.
3. As soon as there are two, they are forged, with the chance and the turns of a forging by hand, also with the discount for the level.
   If it works, the newer one of the two keeps its bonus stats, gets one more and goes back to step 2. If it fails, both are gone.
4. With nothing left to forge, the next piece is crafted.

Before each craft the order looks for its end, in this order:

| `end` | When |
| --- | --- |
| `done` | All `pieces` are done |
| `limit` | `maxCrafts` are made |
| `materials` | The materials don't reach for one more craft |
| `turns` | The turns don't reach for one more craft, or for a forging. That ends the order at once, and both pieces are kept |

The finished pieces and what is left over go to `destination`. Left over is at most one piece of each lower rarity, and one more if the
turns ran out. The pieces that the player had before are never used.

The guild tax is taken once, on the sum. So the turns reach for the highest sum that the player can still pay with the tax.

## What the server checks

The same as before a craft, and:

| Code | When |
| --- | --- |
| `NOT_ORDERABLE` | The recipe makes something stackable, or something without bonus stats |
| `INSUFFICIENT_ITEMS`, `INSUFFICIENT_TURNS` | Not enough for a single craft |
| `BACKPACK_FULL` | Fewer free slots than `pieces` and one for each lower rarity, if it goes into the backpack |

Into the stash a player can also craft and order with a backpack that is too heavy or full.

## What counts

- **XP** comes craft by craft, each with the efficiency that the ones before it have left. An XP scroll counts one use for the whole order.
  Forging gives no XP.
- **Scrolls** for crafting crits and for the forge are neither used nor used up.
- **Guild XP and `craft_items`** count each craft.
- **`craft_rare` and the achievements** for rare, epic and legendary crafts count what crafting alone brought, and the pieces that the
  forge has lifted to the ordered rarity. So an ordered epic is a crafted epic, whichever way it came about.
- **`totalForgeUpgrades`** counts each forging, whether it worked or not, as by hand.
- The activity log gets one entry `crafting` with the order in it, and the chat hears of the best piece.

## Requests

| Request | Body | Answer |
| --- | --- | --- |
| `POST /crafting/order` | `{ recipeId, rarity, pieces?, maxCrafts, destination? }` | That of a craft, and `order: { rarity, pieces, finished, end, crafted, forged, worked }`. `craftedItemDetails` begins with the finished pieces |
| `POST /crafting/craft` | `{ recipeId, quantity?, destination? }` | As before |

- `rarity` is `rare`, `epic` or `legendary`. `pieces` is 1 without an entry. `destination` is `inventory` (the default) or `stash`.
- `crafted`, `forged` and `worked` count by rarity. In the last two it is the rarity of the two pieces that went into the forge.
- `stateUpdates` leaves out what went into the stash, because the website keeps only the backpack.
- One craft puts at most `STASH_MAX_PIECES` pieces of gear into the stash (`TOO_MANY_PIECES`). Stacks have no such limit.

## The chances on the website

The website works out the cost and the chances by itself, with `estimateCraftOrder` and `getCraftOrderChance`. The first gives the crafts
and turns for one piece on average, exactly. The second takes the pieces as coming at random at that rate. In simulated orders the real
chance was between two points below and four points above it.
