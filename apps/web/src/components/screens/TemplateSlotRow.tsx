'use client';

import type { ReactNode } from 'react';
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { BASE_ACTION_DEFINITIONS } from '@pocketrealm/shared/constants/combatActionDefinitions';
import { BUFF_EFFECTS, DEBUFF_EFFECTS } from '@pocketrealm/shared/constants/combatEffectNames';
import { getAllTalentNodes } from '@pocketrealm/shared/constants/talentTreeDefinitions';
import type { Aim } from '@pocketrealm/shared';
import { PixelButton } from '@/components/PixelButton';
import { formatNumber } from '@/lib/format';
import { handleKeyActivate } from '@/lib/utils';
import {
  AIM_LABELS, conditionKey, conditionSummary, needsTarget, REACTION_CONDITIONS, STEP_CONDITIONS, toCondition,
} from './templateConditions';
import type { Condition, EditorSlot } from './templateConditions';

// Talent actions belong to the tree they unlock in, all others are basic
const ACTION_GROUPS: Record<string, string> = {};
for (const node of getAllTalentNodes()) {
  if (node.unlocksAction) {
    ACTION_GROUPS[node.unlocksAction] = node.tree.charAt(0).toUpperCase() + node.tree.slice(1);
  }
}

const GROUP_COLORS: Record<string, string> = {
  Basic: 'var(--rpg-text-secondary)',
  Melee: 'var(--rpg-red)',
  Ranged: 'var(--rpg-green-light)',
  Magic: 'var(--rpg-blue-light)',
  General: 'var(--rpg-gold)',
};

const FIELD = 'min-h-[44px] bg-[var(--rpg-background)] border border-[var(--rpg-border)] rounded px-2 text-sm text-[var(--rpg-text-primary)] focus:outline-none focus:border-[var(--rpg-gold)]';

function GroupBadge({ actionId }: { actionId: string }) {
  const group = ACTION_GROUPS[actionId] ?? 'Basic';
  const color = GROUP_COLORS[group] ?? 'var(--rpg-text-secondary)';
  return (
    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border" style={{ color, borderColor: color }}>
      {group}
    </span>
  );
}

export function ActionCostLabel({ cost }: { cost: { stamina: number; mana: number } }) {
  return (
    <div className="flex gap-2 text-[10px] text-[var(--rpg-text-secondary)]">
      {cost.stamina > 0 && <span>Stam: <span className="font-pixel text-[12px]">{formatNumber(cost.stamina)}</span></span>}
      {cost.mana > 0 && <span>Mana: <span className="font-pixel text-[12px]">{formatNumber(cost.mana)}</span></span>}
      {cost.stamina === 0 && cost.mana === 0 && <span>Free</span>}
    </div>
  );
}

function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="text-[10px] text-[var(--rpg-text-secondary)] uppercase font-bold mb-1 block">{label}</span>
      {children}
    </label>
  );
}

function ConditionValue({ condition, onChange }: { condition: Condition; onChange: (condition: Condition) => void }) {
  const { threshold, effects } = REACTION_CONDITIONS[conditionKey(condition)];
  if (threshold) {
    const { min, max, unit } = threshold;
    return (
      <div className="flex items-center gap-2">
        <input
          type="number"
          min={min}
          max={max}
          value={condition.threshold ?? min}
          onChange={(e) => onChange({
            ...condition, threshold: Math.max(min, Math.min(max, parseInt(e.target.value, 10) || 0)),
          })}
          className={`${FIELD} w-20 text-center`}
        />
        <span className="text-sm text-[var(--rpg-text-secondary)]">{unit}</span>
      </div>
    );
  }
  if (effects) {
    return (
      <select
        value={condition.effectName ?? ''}
        onChange={(e) => onChange({ ...condition, effectName: e.target.value })}
        className={`${FIELD} w-full`}
      >
        <option value="">Select effect...</option>
        <optgroup label={effects === 'buffs' ? 'Buffs' : 'Debuffs & Status'}>
          {(effects === 'buffs' ? BUFF_EFFECTS : DEBUFF_EFFECTS).map(({ name, description }) => (
            <option key={name} value={name}>{name} ({description})</option>
          ))}
        </optgroup>
      </select>
    );
  }
  return (
    <span className="text-sm text-[var(--rpg-text-secondary)] italic min-h-[44px] flex items-center">No value needed</span>
  );
}

function ActionField({ label, actionId, onPick }: { label: ReactNode; actionId?: string; onPick: () => void }) {
  return (
    <div>
      <span className="text-[10px] text-[var(--rpg-text-secondary)] uppercase font-bold mb-1 block">{label} action</span>
      <div className="flex items-center gap-2">
        <span className="flex-1 text-sm text-[var(--rpg-text-primary)]">
          {actionId
            ? BASE_ACTION_DEFINITIONS[actionId]?.name
            : <em className="text-[var(--rpg-text-secondary)]">Not set</em>}
        </span>
        <PixelButton size="sm" variant="secondary" onClick={onPick}>
          Change
        </PixelButton>
      </div>
    </div>
  );
}

function IconButton({ icon: Icon, label, onClick, disabled, className = '' }: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      disabled={disabled}
      aria-label={label}
      className={`min-w-[36px] min-h-[36px] p-2 flex items-center justify-center disabled:opacity-30 ${
        className || 'text-[var(--rpg-text-secondary)] hover:text-[var(--rpg-text-primary)]'
      }`}
    >
      <Icon size={14} />
    </button>
  );
}

interface TemplateSlotRowProps {
  slot: EditorSlot;
  index: number;
  count: number;
  isReaction?: boolean;
  /** Older servers always hit the enemy with the least HP. */
  canAim: boolean;
  isExpanded: boolean;
  onToggle: () => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
  onChange: (changes: Partial<EditorSlot>) => void;
  /** Opens the list of actions for one of the two. */
  onPick: (field: 'actionId' | 'thenActionId') => void;
}

/** One step or one reaction of a template in the editor. A tap opens its settings. */
export function TemplateSlotRow({
  slot, index, count, isReaction = false, canAim, isExpanded, onToggle, onMove, onRemove, onChange, onPick,
}: TemplateSlotRowProps) {
  const { actionId, condition, thenActionId, aim } = slot;
  const action = BASE_ACTION_DEFINITIONS[actionId];
  if (!action) return null;
  const thenName = thenActionId ? BASE_ACTION_DEFINITIONS[thenActionId]?.name : '?';

  return (
    <div className="rounded bg-[var(--rpg-background)] border border-[var(--rpg-border)]">
      {/* Collapsed row - always visible, tappable to expand */}
      <div
        className="flex items-center gap-2 p-2 cursor-pointer active:bg-[var(--rpg-surface)]"
        role="button"
        tabIndex={0}
        aria-expanded={isExpanded}
        onClick={onToggle}
        onKeyDown={handleKeyActivate(onToggle)}
      >
        <span className="text-[8px] font-pixel text-[var(--rpg-text-secondary)] w-5 shrink-0 text-center">
          {index + 1}
        </span>
        <div className="flex-1 min-w-0">
          {condition ? (
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-bold uppercase px-1 py-0.5 rounded border border-[var(--rpg-gold)] text-[var(--rpg-gold)]">
                IF
              </span>
              <span className={`text-sm text-[var(--rpg-text-primary)] ${isReaction ? '' : 'truncate'}`}>
                {conditionSummary(condition)} &#x2192; {isReaction ? action.name : `${thenName}, else ${action.name}`}
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-[var(--rpg-text-primary)]">{action.name}</span>
              <GroupBadge actionId={actionId} />
            </div>
          )}
          {aim && needsTarget(slot) && (
            <span className="text-[11px] text-[var(--rpg-text-secondary)]">Target: {AIM_LABELS[aim]}</span>
          )}
        </div>
        <div className="flex gap-1 shrink-0">
          <IconButton icon={ArrowUp} label="Move up" onClick={() => onMove(-1)} disabled={index === 0} />
          <IconButton icon={ArrowDown} label="Move down" onClick={() => onMove(1)} disabled={index === count - 1} />
          <IconButton
            icon={X}
            label={isReaction ? 'Remove reaction' : 'Remove slot'}
            onClick={onRemove}
            className="text-[var(--rpg-red)] hover:text-[#cc4444]"
          />
        </div>
      </div>

      {isExpanded && (
        <div className="border-t border-[var(--rpg-border)] p-3 space-y-3">
          {condition ? (
            <>
              <Field label="Condition">
                <select
                  value={conditionKey(condition)}
                  onChange={(e) => onChange({ condition: toCondition(e.target.value, condition) })}
                  className={`${FIELD} w-full`}
                >
                  {Object.entries(isReaction ? REACTION_CONDITIONS : STEP_CONDITIONS).map(([key, { label }]) => (
                    <option key={key} value={key}>{label}</option>
                  ))}
                </select>
              </Field>
              <Field label="Value">
                <ConditionValue condition={condition} onChange={(changed) => onChange({ condition: changed })} />
              </Field>
              {isReaction ? (
                <ActionField label="Then" actionId={actionId} onPick={() => onPick('actionId')} />
              ) : (
                <>
                  <ActionField
                    label={<span className="text-[var(--rpg-green-light)]">Then</span>}
                    actionId={thenActionId}
                    onPick={() => onPick('thenActionId')}
                  />
                  <ActionField label="Else" actionId={actionId} onPick={() => onPick('actionId')} />
                </>
              )}
            </>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-[var(--rpg-text-primary)]">{action.name}</span>
                <GroupBadge actionId={actionId} />
              </div>
              <ActionCostLabel cost={action.cost} />
              <PixelButton size="sm" variant="secondary" className="w-full" onClick={() => onPick('actionId')}>
                Change Action
              </PixelButton>
            </>
          )}

          {canAim && needsTarget(slot) && (
            <Field label="Target">
              <select
                value={aim ?? 'weakest'}
                onChange={(e) => onChange({ aim: e.target.value as Aim })}
                className={`${FIELD} w-full`}
              >
                {Object.entries(AIM_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </select>
            </Field>
          )}

          {!isReaction && (condition ? (
            <PixelButton
              size="sm"
              variant="danger"
              className="w-full"
              onClick={() => onChange({ condition: undefined, thenActionId: undefined })}
            >
              Remove Condition
            </PixelButton>
          ) : (
            <PixelButton
              size="sm"
              variant="secondary"
              className="w-full"
              onClick={() => onChange({ condition: toCondition('hp_below') })}
            >
              <Plus size={14} className="mr-1 inline" /> Add Condition
            </PixelButton>
          ))}
        </div>
      )}
    </div>
  );
}
