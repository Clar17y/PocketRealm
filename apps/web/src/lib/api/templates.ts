import { fetchApi } from './core';
import type { CombatTemplateSlotData, CombatTemplateData } from '@pocketrealm/shared';

type TemplateSlotInput = Omit<CombatTemplateSlotData, 'id'>;
type TemplateReactionInput = Pick<CombatTemplateSlotData, 'actionId' | 'condition' | 'aim'>;

export async function getTemplates() {
  return fetchApi<{ templates: CombatTemplateData[] }>('/api/v1/templates');
}

export async function getActiveTemplate() {
  return fetchApi<Pick<CombatTemplateData, 'slots' | 'reactions'>>('/api/v1/templates/active');
}

export async function createTemplate(name: string, slots: TemplateSlotInput[], reactions?: TemplateReactionInput[]) {
  return fetchApi<CombatTemplateData>('/api/v1/templates', {
    method: 'POST',
    body: JSON.stringify({ name, slots, reactions }),
  });
}

export async function updateTemplate(
  id: string, name?: string, slots?: TemplateSlotInput[], reactions?: TemplateReactionInput[],
) {
  return fetchApi<CombatTemplateData>(`/api/v1/templates/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ name, slots, reactions }),
  });
}

export async function deleteTemplate(id: string) {
  return fetchApi<{ success: boolean }>(`/api/v1/templates/${id}`, { method: 'DELETE' });
}

export async function activateTemplate(id: string) {
  return fetchApi<{ success: boolean }>(`/api/v1/templates/${id}/activate`, { method: 'POST' });
}
