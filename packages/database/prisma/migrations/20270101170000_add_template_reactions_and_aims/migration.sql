-- Reactions of a combat template come before its steps in every round. An aim says whom the attack of a step hits.
-- Both get tables of their own, because the Rattle and Blood servers only start if the tables that they know have not changed.

-- CreateEnum
CREATE TYPE "ReactionConditionType" AS ENUM ('resource_below', 'resource_above', 'has_buff', 'has_debuff', 'no_buff', 'no_debuff', 'any_debuff', 'any_magic_dot', 'physical_announced', 'magic_announced', 'enemies_at_least', 'target_hp_below');

-- CreateEnum
CREATE TYPE "Aim" AS ENUM ('weakest', 'strongest', 'announcing');

-- CreateTable
CREATE TABLE "combat_template_slot_aims" (
    "slot_id" TEXT NOT NULL,
    "aim" "Aim" NOT NULL,

    CONSTRAINT "combat_template_slot_aims_pkey" PRIMARY KEY ("slot_id")
);

-- CreateTable
CREATE TABLE "combat_template_reactions" (
    "id" TEXT NOT NULL,
    "template_id" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "condition_type" "ReactionConditionType" NOT NULL,
    "resource" "ResourceType",
    "threshold" INTEGER,
    "effect_name" TEXT,
    "action_id" TEXT NOT NULL,
    "aim" "Aim",

    CONSTRAINT "combat_template_reactions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "combat_template_reactions_template_id_sort_order_idx" ON "combat_template_reactions"("template_id", "sort_order");

-- AddForeignKey
ALTER TABLE "combat_template_slot_aims" ADD CONSTRAINT "combat_template_slot_aims_slot_id_fkey" FOREIGN KEY ("slot_id") REFERENCES "combat_template_slots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "combat_template_reactions" ADD CONSTRAINT "combat_template_reactions_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "combat_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
