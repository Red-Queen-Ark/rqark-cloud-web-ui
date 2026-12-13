import CheckIcon from '@/components/svg/CheckIcon.vue';
import CircleIcon from '@/components/svg/CircleIcon.vue';
import CloseIcon from '@/components/svg/CloseIcon.vue';
import SpinnerIcon from '@/components/svg/SpinnerIcon.vue';
import type { Component } from 'vue';

export interface PlanStatusStyle {
  icon: Component | null;

  iconClass: string;

  labelKey: string;
}

export const PLAN_STATUSES = ['pending', 'in_progress', 'completed', 'cancelled'] as const;

export type PlanStatus = (typeof PLAN_STATUSES)[number];

const PLAN_STATUS_STYLES: Record<PlanStatus, PlanStatusStyle> = {
  pending: { icon: CircleIcon, iconClass: 'text-base-content/30', labelKey: 'sessions.planStatus.pending' },
  in_progress: { icon: SpinnerIcon, iconClass: 'text-info', labelKey: 'sessions.planStatus.inProgress' },
  completed: { icon: CheckIcon, iconClass: 'text-success', labelKey: 'sessions.planStatus.completed' },
  cancelled: { icon: CloseIcon, iconClass: 'text-error', labelKey: 'sessions.planStatus.cancelled' },
};

export function planStatusStyle(status?: string): PlanStatusStyle {
  if (status && (PLAN_STATUSES as readonly string[]).includes(status)) {
    return PLAN_STATUS_STYLES[status as PlanStatus];
  }

  return { icon: null, iconClass: 'text-base-content/40', labelKey: '' };
}

export interface PlanItem {
  id: string;
  content: string;
  status: string;
}

export function planItemsFrom(items?: { id?: string; content?: string; status?: string }[]): PlanItem[] {
  return (items ?? []).flatMap((item, index) => (typeof item.content === 'string' && item.content !== '' ? [{ id: item.id ?? String(index), content: item.content, status: item.status ?? '' }] : []));
}
