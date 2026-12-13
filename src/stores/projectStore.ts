import { getProjects, type ApiProjectDto } from '@/api';
import { orderProjects } from '@/config/projectOrder';
import { defineStore } from 'pinia';

export const useProjectStore = defineStore('projectStore', {
  state: () => ({
    projects: [] as ApiProjectDto[],
    order: [] as string[],
    loaded: false,
  }),
  getters: {
    sorted: (state): ApiProjectDto[] => orderProjects(state.projects, state.order),
    byId:
      (state) =>
      (id?: string | null): ApiProjectDto | undefined =>
        id ? state.projects.find((project) => project.id === id) : undefined,
    nameOf:
      (state) =>
      (id?: string | null): string =>
        id ? (state.projects.find((project) => project.id === id)?.project_name ?? '') : '',
  },
  actions: {
    setProjects(projects: ApiProjectDto[]) {
      this.projects = projects;
      this.loaded = true;
    },
    applyOrder(order: readonly string[]) {
      this.order = [...order];
    },
    async load() {
      try {
        const { data } = await getProjects();
        if (data) {
          this.setProjects(data);
        }
      } catch {}
      return this.projects;
    },
  },
});
