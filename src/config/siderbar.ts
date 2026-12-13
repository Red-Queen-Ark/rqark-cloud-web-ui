import type { Component } from 'vue';
import CogIcon from '@/components/svg/CogIcon.vue';
import FolderIcon from '@/components/svg/FolderIcon.vue';
import BoltIcon from '@/components/svg/BoltIcon.vue';
import GridIcon from '@/components/svg/GridIcon.vue';
import ListIcon from '@/components/svg/ListIcon.vue';

export interface SiderItem {
  pageId: string;
  i18nKey: string;
  subtitleKey: string;
  icon: Component;

  superuserOnly?: boolean;

  group?: string;

  aliases?: string[];
}

export interface SiderGroup {
  key: string;
  i18nKey: string;
}

export const siderItems: SiderItem[] = [
  {
    pageId: 'workspace',
    i18nKey: 'workspace.title',
    subtitleKey: 'workspace.subtitle',
    icon: FolderIcon,
  },
  {
    pageId: 'tasks',
    i18nKey: 'tasks.title',
    subtitleKey: 'tasks.subtitle',
    icon: BoltIcon,
    aliases: ['taskDetail', 'taskSession'],
  },
  {
    pageId: 'todos',
    i18nKey: 'todos.title',
    subtitleKey: 'todos.subtitle',
    icon: ListIcon,
  },
  {
    pageId: 'manage',
    i18nKey: 'manage.title',
    subtitleKey: 'manage.subtitle',
    icon: GridIcon,
  },
  {
    pageId: 'settings',
    i18nKey: 'settings.title',
    subtitleKey: 'settings.subtitle',
    icon: CogIcon,
  },
];

export function siderItemFor(pageId?: string): SiderItem | undefined {
  return siderItems.find((item) => item.pageId === pageId || (pageId !== undefined && item.aliases?.includes(pageId) === true));
}
