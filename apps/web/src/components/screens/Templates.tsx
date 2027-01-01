'use client';

import { useState, useEffect, useCallback } from 'react';
import { PixelCard } from '@/components/PixelCard';
import { PixelButton } from '@/components/PixelButton';
import { Star, Plus, ChevronLeft } from 'lucide-react';
import {
  createTemplate, updateTemplate, deleteTemplate, activateTemplate, getActiveTemplate,
} from '@/lib/api';
import type { Screen } from '@/app/game/gameController.types';
import { useConfirmAction } from '@/hooks/useConfirmAction';
import { useAsyncAction } from '@/hooks/useAsyncAction';
import { COMBAT_ACTION_CONSTANTS, PREMIUM_CONSTANTS } from '@pocketrealm/shared';
import { BASE_ACTION_DEFINITIONS } from '@pocketrealm/shared/constants/combatActionDefinitions';
import type { CombatTemplateData, CombatTemplateSlotData, ResourceState } from '@pocketrealm/shared';
import { TemplateTutorial } from '@/components/common/TemplateTutorial';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { ErrorBanner } from '@/components/common/ErrorBanner';
import { formatNumber } from '@/lib/format';
import { ScreenContainer } from '../common/ScreenContainer';
import { conditionSummary, suggestCondition } from './templateConditions';
import type { EditorSlot } from './templateConditions';
import { getTemplatePickerSections } from './templatePickerActions';
import { ActionCostLabel, TemplateSlotRow } from './TemplateSlotRow';

const PICKER_SECTION_COLORS = {
  'combat-core': 'var(--rpg-gold)',
  utility: 'var(--rpg-text-secondary)',
} as const;

const { MAX_REACTIONS } = COMBAT_ACTION_CONSTANTS;

// --- List helpers ---

function templatePreview(slots: CombatTemplateSlotData[]): string {
  return slots.map(s => {
    const def = BASE_ACTION_DEFINITIONS[s.actionId];
    const name = def?.name ?? s.actionId;
    if (s.condition && s.thenActionId) {
      const thenName = BASE_ACTION_DEFINITIONS[s.thenActionId]?.name ?? s.thenActionId;
      return `If ${conditionSummary(s.condition)} \u2192 ${thenName}, otherwise ${name}`;
    }
    return name;
  }).join(' \u2192 ');
}

function Count({ count, noun }: { count: number; noun: string }) {
  return <><span className="font-pixel text-[8px]">{count}</span> {noun}{count !== 1 ? 's' : ''}</>;
}

// --- Editor state ---

type Part = 'slots' | 'reactions';

/** Where the action goes that the player picks from the list. Without an index it is a new entry. */
interface PickerTarget {
  part: Part;
  index?: number;
  field: 'actionId' | 'thenActionId';
}

const EMPTY: Record<Part, EditorSlot[]> = { slots: [], reactions: [] };

function toEditorSlot({ actionId, condition, thenActionId, aim }: CombatTemplateSlotData): EditorSlot {
  return { actionId, condition, thenActionId, aim };
}

// --- Props ---

interface TemplatesProps {
  templates: CombatTemplateData[];
  unlockedActions: string[];
  staminaState: ResourceState;
  manaState: ResourceState;
  onLoadTemplates: () => Promise<void>;
  onNavigate: (screen: Screen) => void;
  onTemplateSaved?: () => void;
}

// --- Component ---

export function Templates({
  templates,
  unlockedActions,
  staminaState,
  manaState,
  onLoadTemplates,
  onNavigate,
  onTemplateSaved,
}: TemplatesProps) {
  const [editingTemplate, setEditingTemplate] = useState<CombatTemplateData | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [editorName, setEditorName] = useState('');
  const [parts, setParts] = useState(EMPTY);
  const [hasReactions, setHasReactions] = useState(false);
  const [pickerTarget, setPickerTarget] = useState<PickerTarget | null>(null);
  const listAction = useAsyncAction();
  const save = useAsyncAction();
  const [validationError, setValidationError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<{ part: Part; index: number } | null>(null);
  const confirmDelete = useConfirmAction<string>();

  useEffect(() => {
    void onLoadTemplates();
  }, [onLoadTemplates]);

  // The Rattle and Blood servers may not know reactions and targets yet. Their answer then lacks them.
  useEffect(() => {
    void getActiveTemplate().then(({ data }) => setHasReactions(data?.reactions !== undefined));
  }, []);

  // -- List actions --

  const handleActivate = useCallback((id: string) =>
    listAction.run(() => activateTemplate(id), () => void onLoadTemplates()),
  [onLoadTemplates, listAction.run]);

  const handleDelete = useCallback((id: string) =>
    listAction.run(() => deleteTemplate(id), () => void onLoadTemplates()),
  [onLoadTemplates, listAction.run]);

  const handleNewTemplate = useCallback(() => {
    setIsNew(true);
    setEditingTemplate(null);
    setEditorName('New Template');
    setParts(EMPTY);
    setExpanded(null);
    setValidationError(null);
  }, []);

  const handleEdit = useCallback((t: CombatTemplateData) => {
    setIsNew(false);
    setEditingTemplate(t);
    setEditorName(t.name);
    setParts({ slots: t.slots.map(toEditorSlot), reactions: t.reactions?.map(toEditorSlot) ?? [] });
    setExpanded(null);
    setValidationError(null);
  }, []);

  const handleCancel = useCallback(() => {
    setEditingTemplate(null);
    setIsNew(false);
    setPickerTarget(null);
    setExpanded(null);
    setValidationError(null);
  }, []);

  // -- Editor actions --

  const updatePart = (part: Part, update: (entries: EditorSlot[]) => EditorSlot[]) =>
    setParts(prev => ({ ...prev, [part]: update(prev[part]) }));

  const changeEntry = (part: Part, index: number, changes: Partial<EditorSlot>) =>
    updatePart(part, entries => entries.map((entry, i) => (i === index ? { ...entry, ...changes } : entry)));

  const removeEntry = (part: Part, index: number) => {
    updatePart(part, entries => entries.filter((_, i) => i !== index));
    setExpanded(null);
  };

  const moveEntry = (part: Part, index: number, direction: -1 | 1) => {
    const target = index + direction;
    updatePart(part, entries => {
      const next = [...entries];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
    // The open entry stays open
    setExpanded(prev => {
      if (prev?.part !== part) return prev;
      if (prev.index === index) return { part, index: target };
      return prev.index === target ? { part, index } : prev;
    });
  };

  const pickAction = ({ part, index, field }: PickerTarget, actionId: string) => {
    if (index !== undefined) {
      changeEntry(part, index, { [field]: actionId });
    } else if (part === 'slots') {
      updatePart(part, entries => [...entries, { actionId }]);
    } else {
      updatePart(part, entries => [...entries, { actionId, condition: suggestCondition(actionId) }]);
      setExpanded({ part, index: parts.reactions.length });
    }
    setPickerTarget(null);
  };

  const handleSave = useCallback(() => {
    setValidationError(null);
    if (!editorName.trim()) { setValidationError('Name is required'); return; }
    if (parts.slots.length === 0) { setValidationError('Add at least one action'); return; }
    const incomplete = parts.slots.some(s => s.condition && !s.thenActionId);
    if (incomplete) { setValidationError('All conditions need a "then" action'); return; }
    if ([...parts.slots, ...parts.reactions].some(({ condition }) => condition?.effectName === '')) {
      setValidationError('Select the effect of every buff and debuff condition');
      return;
    }

    const slots = parts.slots.map((slot, sortOrder) => ({ sortOrder, ...slot }));
    const reactions = hasReactions ? parts.reactions : undefined;

    if (!isNew && !editingTemplate) return;
    save.run(
      () => isNew
        ? createTemplate(editorName.trim(), slots, reactions)
        : updateTemplate(editingTemplate!.id, editorName.trim(), slots, reactions),
      () => { void onLoadTemplates(); setEditingTemplate(null); setIsNew(false); onTemplateSaved?.(); },
    );
  }, [editorName, parts, hasReactions, isNew, editingTemplate, onLoadTemplates, onTemplateSaved, save.run]);

  // -- Resource sustainability calc (worst-case per slot) --

  const cycleCost = parts.slots.reduce(
    (acc, s) => {
      const mainDef = BASE_ACTION_DEFINITIONS[s.actionId];
      const thenDef = s.thenActionId ? BASE_ACTION_DEFINITIONS[s.thenActionId] : null;
      const staminaCost = Math.max(mainDef?.cost.stamina ?? 0, thenDef?.cost.stamina ?? 0);
      const manaCost = Math.max(mainDef?.cost.mana ?? 0, thenDef?.cost.mana ?? 0);
      return { stamina: acc.stamina + staminaCost, mana: acc.mana + manaCost };
    },
    { stamina: 0, mana: 0 },
  );

  const staminaPerCycle = staminaState.regenPerRound * parts.slots.length;
  const manaPerCycle = manaState.regenPerRound * parts.slots.length;
  function sustainLabel(costPerCycle: number, regenPerCycle: number, pool: number, poolName: string) {
    if (costPerCycle === 0) return null;
    if (costPerCycle <= regenPerCycle) {
      return <span className="text-[var(--rpg-green-light)]">{poolName}: Sustainable</span>;
    }
    const deficit = costPerCycle - regenPerCycle;
    const rounds = deficit > 0 ? Math.ceil(pool / deficit) : Infinity;
    return <span className="text-[var(--rpg-red)]">{poolName}: ~{rounds} rounds before exhaustion</span>;
  }

  // -- Rendering --

  const isEditing = editingTemplate !== null || isNew;

  // --- Action picker view ---

  if (pickerTarget) {
    const { part, index, field } = pickerTarget;
    const isReaction = part === 'reactions';
    const isNewEntry = index === undefined;
    let pickerTitle = isReaction ? 'Add Reaction' : 'Add Action';
    if (!isNewEntry) {
      const branch = field === 'thenActionId' ? 'Then ' : !isReaction && parts.slots[index].condition ? 'Else ' : '';
      pickerTitle = `Pick ${branch}Action (${isReaction ? 'Reaction' : 'Slot'} #${index + 1})`;
    }

    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2 mb-2">
          <button onClick={() => setPickerTarget(null)} className="text-[var(--rpg-text-secondary)] hover:text-[var(--rpg-text-primary)]" aria-label="Back">
            <ChevronLeft size={20} />
          </button>
          <h2 className="text-lg font-bold text-[var(--rpg-text-primary)]">{pickerTitle}</h2>
        </div>
        {isReaction && isNewEntry && (
          <p className="text-sm text-[var(--rpg-text-secondary)]">Pick what to do. You set the condition next.</p>
        )}
        {getTemplatePickerSections(unlockedActions).map((section) => (
          <div key={section.key}>
            <h3 className="text-sm font-bold mb-2" style={{ color: PICKER_SECTION_COLORS[section.key] }}>
              {section.title}
            </h3>
            <div className="space-y-1">
              {section.actions.map((def) => (
                <PixelCard key={def.id} padding="sm">
                  <div className="flex items-center justify-between">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-[var(--rpg-text-primary)]">{def.name}</span>
                      </div>
                      <p className="text-[11px] text-[var(--rpg-text-secondary)] mt-0.5 truncate">{def.description}</p>
                      <div className="mt-0.5"><ActionCostLabel cost={def.cost} /></div>
                    </div>
                    <PixelButton
                      size="sm"
                      variant="secondary"
                      onClick={() => pickAction(pickerTarget, def.id)}
                      className="ml-2 shrink-0"
                    >
                      {isNewEntry ? 'Add' : 'Pick'}
                    </PixelButton>
                  </div>
                </PixelCard>
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }

  // --- Editor view ---

  if (isEditing) {
    const renderRows = (part: Part) => (
      <div className="space-y-1">
        {parts[part].map((slot, index) => {
          const isExpanded = expanded?.part === part && expanded.index === index;
          return (
            <TemplateSlotRow
              key={index}
              slot={slot}
              index={index}
              count={parts[part].length}
              isReaction={part === 'reactions'}
              canAim={hasReactions}
              isExpanded={isExpanded}
              onToggle={() => setExpanded(isExpanded ? null : { part, index })}
              onMove={(direction) => moveEntry(part, index, direction)}
              onRemove={() => removeEntry(part, index)}
              onChange={(changes) => changeEntry(part, index, changes)}
              onPick={(field) => setPickerTarget({ part, index, field })}
            />
          );
        })}
      </div>
    );

    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2 mb-2">
          <button onClick={handleCancel} className="text-[var(--rpg-text-secondary)] hover:text-[var(--rpg-text-primary)]" aria-label="Back">
            <ChevronLeft size={20} />
          </button>
          <h2 className="text-lg font-bold text-[var(--rpg-text-primary)]">
            {isNew ? 'New Template' : 'Edit Template'}
          </h2>
        </div>

        {(validationError || save.error || listAction.error) && (
          <ErrorBanner message={(validationError || save.error || listAction.error)!} />
        )}

        {/* Name input */}
        <PixelCard padding="sm">
          <label className="text-xs text-[var(--rpg-text-secondary)] mb-1 block">Template Name</label>
          <input
            type="text"
            value={editorName}
            onChange={e => setEditorName(e.target.value)}
            maxLength={40}
            className="w-full bg-[var(--rpg-background)] border border-[var(--rpg-border)] rounded px-2 py-1.5 text-sm text-[var(--rpg-text-primary)] focus:outline-none focus:border-[var(--rpg-gold)] min-h-[44px]"
          />
        </PixelCard>

        {/* Action slots */}
        <PixelCard padding="sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs text-[var(--rpg-text-secondary)]">Slots ({parts.slots.length})</span>
            <PixelButton size="sm" variant="secondary" onClick={() => setPickerTarget({ part: 'slots', field: 'actionId' })}>
              <Plus size={14} className="mr-1 inline" /> Add Action
            </PixelButton>
          </div>
          {parts.slots.length === 0 ? (
            <p className="text-sm text-[var(--rpg-text-secondary)] text-center py-4">
              No actions yet. Add actions to build your combat rotation.
            </p>
          ) : renderRows('slots')}
        </PixelCard>

        {/* Reactions */}
        {hasReactions && (
          <PixelCard padding="sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-[var(--rpg-text-secondary)]">Reactions ({parts.reactions.length}/{MAX_REACTIONS})</span>
              <PixelButton
                size="sm"
                variant="secondary"
                disabled={parts.reactions.length >= MAX_REACTIONS}
                onClick={() => setPickerTarget({ part: 'reactions', field: 'actionId' })}
              >
                <Plus size={14} className="mr-1 inline" /> Add Reaction
              </PixelButton>
            </div>
            <p className="text-xs text-[var(--rpg-text-secondary)] mb-2">
              Checked every round before the slots, from top to bottom. The first one that applies and that you can afford
              replaces the slot of that round.
            </p>
            {renderRows('reactions')}
          </PixelCard>
        )}

        {/* Resource preview */}
        {parts.slots.length > 0 && (
          <PixelCard padding="sm">
            <span className="text-xs text-[var(--rpg-text-secondary)] block mb-2">Resource Preview (worst-case per cycle of <span className="font-pixel text-[8px]">{parts.slots.length}</span> slots{parts.reactions.length > 0 && ', without reactions'})</span>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div>
                <span className="text-[var(--rpg-text-secondary)] text-xs">Stamina cost:</span>
                <span className="ml-1 text-[var(--rpg-text-primary)] font-pixel text-[12px]">{formatNumber(cycleCost.stamina)}</span>
              </div>
              <div>
                <span className="text-[var(--rpg-text-secondary)] text-xs">Mana cost:</span>
                <span className="ml-1 text-[var(--rpg-text-primary)] font-pixel text-[12px]">{formatNumber(cycleCost.mana)}</span>
              </div>
              <div>
                <span className="text-[var(--rpg-text-secondary)] text-xs">Stamina regen:</span>
                <span className="ml-1 text-[var(--rpg-text-primary)] font-pixel text-[12px]">{formatNumber(staminaPerCycle)}/cycle</span>
              </div>
              <div>
                <span className="text-[var(--rpg-text-secondary)] text-xs">Mana regen:</span>
                <span className="ml-1 text-[var(--rpg-text-primary)] font-pixel text-[12px]">{formatNumber(manaPerCycle)}/cycle</span>
              </div>
            </div>
            <div className="mt-2 space-y-1 text-xs">
              {sustainLabel(cycleCost.stamina, staminaPerCycle, staminaState.current, 'Stamina')}
              {cycleCost.stamina > 0 && cycleCost.mana > 0 && <br />}
              {sustainLabel(cycleCost.mana, manaPerCycle, manaState.current, 'Mana')}
            </div>
          </PixelCard>
        )}

        {/* Save/Cancel */}
        <div className="flex gap-2">
          <PixelButton variant="secondary" onClick={handleCancel} className="flex-1">
            Cancel
          </PixelButton>
          <PixelButton variant="primary" onClick={handleSave} disabled={save.loading} className="flex-1">
            {save.loading ? 'Saving...' : 'Save'}
          </PixelButton>
        </div>
      </div>
    );
  }

  // -- List view --
  return (
    <ScreenContainer>
      <TemplateTutorial />
      <div className="flex items-center justify-between mb-2">
        <h2 className="text-lg font-bold font-almendra text-[var(--rpg-text-primary)]">Combat Templates</h2>
        <PixelButton size="sm" variant="primary" onClick={handleNewTemplate}>
          <Plus size={14} className="mr-1 inline" /> New Template
        </PixelButton>
      </div>
      <p className="mb-3 text-xs text-[var(--rpg-text-secondary)]">
        Free adventurers can save {PREMIUM_CONSTANTS.TEMPLATE_LIMIT_FREE} templates. Champion supporters can save {PREMIUM_CONSTANTS.TEMPLATE_LIMIT_CHAMPION}.
      </p>

      {listAction.error && <ErrorBanner message={listAction.error} />}

      {templates.length === 0 ? (
        <PixelCard>
          <p className="text-sm text-[var(--rpg-text-secondary)] text-center py-6">
            No templates yet. Create one to define your combat rotation.
          </p>
        </PixelCard>
      ) : (
        <div className="space-y-2">
          {templates.map(t => (
            <PixelCard key={t.id} padding="sm">
              <div className="flex items-start gap-2">
                <div className="pt-0.5 shrink-0">
                  {t.isActive ? (
                    <Star size={16} className="text-[var(--rpg-gold)] fill-[var(--rpg-gold)]" />
                  ) : (
                    <Star size={16} className="text-[var(--rpg-border)]" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold font-almendra text-[var(--rpg-text-primary)]">{t.name}</span>
                    {t.isActive && (
                      <span className="text-[10px] font-bold text-[var(--rpg-gold)] uppercase">Active</span>
                    )}
                  </div>
                  <span className="text-[11px] text-[var(--rpg-text-secondary)] block truncate mt-0.5">
                    {templatePreview(t.slots)}
                  </span>
                  <span className="text-xs text-[var(--rpg-text-secondary)]">
                    <Count count={t.slots.length} noun="slot" />
                    {!!t.reactions?.length && <>, <Count count={t.reactions.length} noun="reaction" /></>}
                  </span>
                </div>
                <div className="flex gap-1 shrink-0">
                  <PixelButton size="sm" variant="secondary" onClick={() => handleEdit(t)}>
                    Edit
                  </PixelButton>
                  {!t.isActive && (
                    <PixelButton size="sm" variant="gold" onClick={() => handleActivate(t.id)}>
                      Activate
                    </PixelButton>
                  )}
                  <PixelButton size="sm" variant="danger" onClick={() => confirmDelete.request(t.id)}>
                    Delete
                  </PixelButton>
                </div>
              </div>
            </PixelCard>
          ))}
        </div>
      )}
      {confirmDelete.pending && (
        <ConfirmModal
          title="Delete Template?"
          message="This combat template will be permanently deleted."
          confirmLabel="Delete"
          variant="danger"
          onConfirm={() => confirmDelete.execute((id) => void handleDelete(id))}
          onCancel={confirmDelete.cancel}
        />
      )}
    </ScreenContainer>
  );
}
