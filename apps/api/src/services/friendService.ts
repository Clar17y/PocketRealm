import { prisma, type Prisma } from '@pocketrealm/database';
import {
  FRIEND_CONSTANTS,
  type FriendListEntry,
  type FriendRequest,
  type FriendProfile,
  type FriendEquipmentSlot,
} from '@pocketrealm/shared';
import { AppError } from '../middleware/errorHandler';
import { lockAccounts } from '../utils/rowLocks';
import { blocksBetween } from './blockService';

const EQUIPMENT_SLOTS = [
  'head', 'neck', 'chest', 'gloves', 'belt',
  'legs', 'boots', 'main_hand', 'off_hand', 'ring', 'charm',
];

async function getPlayerSummary(playerId: string): Promise<{
  id: string;
  accountId: string;
  username: string;
  characterLevel: number;
} | null> {
  return prisma.player.findUnique({
    where: { id: playerId },
    select: {
      id: true,
      accountId: true,
      username: true,
      characterLevel: true,
    },
  });
}

async function countAcceptedFriends(tx: Prisma.TransactionClient, accountId: string): Promise<number> {
  return tx.friendship.count({
    where: {
      status: 'accepted',
      OR: [{ senderId: accountId }, { receiverId: accountId }],
    },
  });
}

/** Both sides need a free place. The accounts must be held, so that nobody else takes it meanwhile. */
async function assertFriendCapacity(tx: Prisma.TransactionClient, accountId: string, otherAccountId: string): Promise<void> {
  if (await countAcceptedFriends(tx, accountId) >= FRIEND_CONSTANTS.MAX_FRIENDS) {
    throw new AppError(400, 'You have reached the maximum number of friends', 'MAX_FRIENDS');
  }
  if (await countAcceptedFriends(tx, otherAccountId) >= FRIEND_CONSTANTS.MAX_FRIENDS) {
    throw new AppError(400, 'This player has reached the maximum number of friends', 'TARGET_MAX_FRIENDS');
  }
}

export async function sendFriendRequest(
  senderId: string,
  targetId: string,
): Promise<{ friendshipId: string }> {
  if (senderId === targetId) {
    throw new AppError(400, 'Cannot send friend request to yourself', 'SELF_REQUEST');
  }

  const [sender, target] = await Promise.all([
    getPlayerSummary(senderId),
    getPlayerSummary(targetId),
  ]);
  if (!sender || !target) {
    throw new AppError(404, 'Player not found', 'NOT_FOUND');
  }
  if (sender.accountId === target.accountId) {
    throw new AppError(400, 'Cannot send friend request to yourself', 'SELF_REQUEST');
  }

  return prisma.$transaction(async (tx) => {
    // If both ask each other in the same moment, the second one sees the first request
    await lockAccounts(tx, sender.accountId, target.accountId);

    // Check blocks in both directions
    const blocks = await tx.playerBlock.findMany({
      where: blocksBetween(sender.accountId, target.accountId),
      select: { blockerId: true },
    });
    if (blocks.some((block) => block.blockerId === sender.accountId)) {
      throw new AppError(400, 'Cannot send friend request to a blocked player', 'BLOCKED');
    }
    if (blocks.length > 0) {
      throw new AppError(400, 'Cannot send friend request to this player', 'BLOCKED');
    }

    // Check for existing friendship or pending request (either direction)
    const existing = await tx.friendship.findFirst({
      where: {
        OR: [
          { senderId: sender.accountId, receiverId: target.accountId },
          { senderId: target.accountId, receiverId: sender.accountId },
        ],
      },
      select: { id: true, status: true },
    });
    if (existing) {
      if (existing.status === 'accepted') {
        throw new AppError(400, 'Already friends', 'ALREADY_FRIENDS');
      }
      throw new AppError(400, 'Friend request already pending', 'ALREADY_PENDING');
    }

    // Check pending outgoing cap
    const pendingCount = await tx.friendship.count({
      where: { senderId: sender.accountId, status: 'pending' },
    });
    if (pendingCount >= FRIEND_CONSTANTS.MAX_PENDING_REQUESTS) {
      throw new AppError(400, 'Too many pending friend requests', 'MAX_PENDING');
    }

    await assertFriendCapacity(tx, sender.accountId, target.accountId);

    const friendship = await tx.friendship.create({
      data: { senderId: sender.accountId, receiverId: target.accountId, status: 'pending' },
      select: { id: true },
    });

    return { friendshipId: friendship.id };
  });
}

export async function acceptFriendRequest(
  playerId: string,
  friendshipId: string,
): Promise<void> {
  const player = await getPlayerSummary(playerId);
  if (!player) {
    throw new AppError(404, 'Player not found', 'NOT_FOUND');
  }

  const notFound = new AppError(404, 'Friend request not found', 'NOT_FOUND');
  const friendship = await prisma.friendship.findFirst({
    where: { id: friendshipId, receiverId: player.accountId, status: 'pending' },
    select: { id: true, senderId: true },
  });
  if (!friendship) throw notFound;

  await prisma.$transaction(async (tx) => {
    await lockAccounts(tx, player.accountId, friendship.senderId);

    await assertFriendCapacity(tx, player.accountId, friendship.senderId);

    // The sender can take it back at the same moment
    const { count } = await tx.friendship.updateMany({
      where: { id: friendshipId, status: 'pending' },
      data: { status: 'accepted', acceptedAt: new Date() },
    });
    if (count === 0) throw notFound;
  });
}

/** Removes a friendship, whichever side asks. Returns whether there was one with this status. */
async function removeFriendship(accountId: string, friendshipId: string, status: 'pending' | 'accepted'): Promise<boolean> {
  const { count } = await prisma.$transaction(async (tx) => {
    await lockAccounts(tx, accountId);
    return tx.friendship.deleteMany({
      where: {
        id: friendshipId,
        status,
        OR: [{ senderId: accountId }, { receiverId: accountId }],
      },
    });
  });
  return count > 0;
}

export async function declineFriendRequest(
  playerId: string,
  friendshipId: string,
): Promise<void> {
  const player = await getPlayerSummary(playerId);
  if (!player) {
    throw new AppError(404, 'Player not found', 'NOT_FOUND');
  }

  // Allow either sender (cancel) or receiver (decline) to remove a pending request
  if (!await removeFriendship(player.accountId, friendshipId, 'pending')) {
    throw new AppError(404, 'Friend request not found', 'NOT_FOUND');
  }
}

export async function unfriend(
  playerId: string,
  friendshipId: string,
): Promise<void> {
  const player = await getPlayerSummary(playerId);
  if (!player) {
    throw new AppError(404, 'Player not found', 'NOT_FOUND');
  }

  if (!await removeFriendship(player.accountId, friendshipId, 'accepted')) {
    throw new AppError(404, 'Friendship not found', 'NOT_FOUND');
  }
}

export async function getFriends(
  playerId: string,
  onlinePlayers: Set<string>,
): Promise<FriendListEntry[]> {
  const player = await getPlayerSummary(playerId);
  if (!player) {
    throw new AppError(404, 'Player not found', 'NOT_FOUND');
  }

  const friendships = await prisma.friendship.findMany({
    where: {
      status: 'accepted',
      OR: [{ senderId: player.accountId }, { receiverId: player.accountId }],
    },
    include: {
      sender: { select: { activePlayer: { select: { id: true, username: true, characterLevel: true } } } },
      receiver: { select: { activePlayer: { select: { id: true, username: true, characterLevel: true } } } },
    },
    orderBy: { acceptedAt: 'desc' },
  });

  return friendships.flatMap((friendship) => {
    const friendAccount = friendship.senderId === player.accountId ? friendship.receiver : friendship.sender;
    const friend = friendAccount.activePlayer;
    if (!friend) {
      return [];
    }

    return {
      friendshipId: friendship.id,
      playerId: friend.id,
      username: friend.username,
      characterLevel: friend.characterLevel,
      isOnline: onlinePlayers.has(friend.id),
    };
  });
}

export async function getIncomingRequests(
  playerId: string,
): Promise<FriendRequest[]> {
  const player = await getPlayerSummary(playerId);
  if (!player) {
    throw new AppError(404, 'Player not found', 'NOT_FOUND');
  }

  const requests = await prisma.friendship.findMany({
    where: { receiverId: player.accountId, status: 'pending' },
    include: {
      sender: { select: { activePlayer: { select: { id: true, username: true, characterLevel: true } } } },
    },
    orderBy: { createdAt: 'desc' },
  });

  return requests.flatMap((request) => {
    const sender = request.sender.activePlayer;
    if (!sender) {
      return [];
    }

    return {
      friendshipId: request.id,
      playerId: sender.id,
      username: sender.username,
      characterLevel: sender.characterLevel,
      createdAt: request.createdAt.toISOString(),
    };
  });
}

export async function getOutgoingRequests(
  playerId: string,
): Promise<FriendRequest[]> {
  const player = await getPlayerSummary(playerId);
  if (!player) {
    throw new AppError(404, 'Player not found', 'NOT_FOUND');
  }

  const requests = await prisma.friendship.findMany({
    where: { senderId: player.accountId, status: 'pending' },
    include: {
      receiver: { select: { activePlayer: { select: { id: true, username: true, characterLevel: true } } } },
    },
    orderBy: { createdAt: 'desc' },
  });

  return requests.flatMap((request) => {
    const receiver = request.receiver.activePlayer;
    if (!receiver) {
      return [];
    }

    return {
      friendshipId: request.id,
      playerId: receiver.id,
      username: receiver.username,
      characterLevel: receiver.characterLevel,
      createdAt: request.createdAt.toISOString(),
    };
  });
}

/** The character that a friend plays. The friendship itself is between the two accounts. */
export async function getFriend(
  playerId: string,
  friendshipId: string,
): Promise<{ id: string; username: string; characterLevel: number }> {
  const player = await getPlayerSummary(playerId);
  if (!player) {
    throw new AppError(404, 'Player not found', 'NOT_FOUND');
  }

  const friendship = await prisma.friendship.findFirst({
    where: {
      id: friendshipId,
      status: 'accepted',
      OR: [{ senderId: player.accountId }, { receiverId: player.accountId }],
    },
    include: {
      sender: { select: { activePlayer: { select: { id: true, username: true, characterLevel: true } } } },
      receiver: { select: { activePlayer: { select: { id: true, username: true, characterLevel: true } } } },
    },
  });
  if (!friendship) {
    throw new AppError(404, 'Friendship not found', 'NOT_FOUND');
  }

  const friendAccount = friendship.senderId === player.accountId ? friendship.receiver : friendship.sender;
  const friend = friendAccount.activePlayer;
  if (!friend) {
    throw new AppError(404, 'Friendship not found', 'NOT_FOUND');
  }
  return friend;
}

export async function getFriendProfile(
  playerId: string,
  friendshipId: string,
  onlinePlayers: Set<string>,
): Promise<FriendProfile> {
  const friend = await getFriend(playerId, friendshipId);

  const equipmentRows = await prisma.playerEquipment.findMany({
    where: { playerId: friend.id },
    include: {
      item: { include: { template: { select: { name: true } } } },
    },
  });

  const equipmentMap = new Map(equipmentRows.map((e) => [e.slot, e]));

  const equipment: FriendEquipmentSlot[] = EQUIPMENT_SLOTS.map((slot) => {
    const row = equipmentMap.get(slot);
    return {
      slot,
      itemName: row?.item?.template?.name ?? null,
      rarity: row?.item?.rarity ?? null,
    };
  });

  return {
    playerId: friend.id,
    username: friend.username,
    characterLevel: friend.characterLevel,
    isOnline: onlinePlayers.has(friend.id),
    equipment,
  };
}

export async function findPlayerByUsername(
  username: string,
  searcherId: string,
): Promise<{ id: string; username: string; characterLevel: number } | null> {
  const searcher = await getPlayerSummary(searcherId);
  if (!searcher) {
    throw new AppError(404, 'Player not found', 'NOT_FOUND');
  }

  // Exclude players who have blocked the searcher (so blocking isn't obvious)
  const blockedByIds = await prisma.playerBlock.findMany({
    where: { blockedId: searcher.accountId },
    select: { blockerId: true },
  });
  const excludeAccountIds = [searcher.accountId, ...blockedByIds.map((block) => block.blockerId)];

  return prisma.player.findFirst({
    where: {
      username: { contains: username, mode: 'insensitive' },
      accountId: { notIn: excludeAccountIds },
    },
    select: { id: true, username: true, characterLevel: true },
  });
}
