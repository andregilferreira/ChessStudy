import type { ContentTypeId } from '../../content/schema';

export interface PlanTask {
  id: string;
  type: ContentTypeId;
  title: string;
  detail?: string;
  minutes: number;
  /** Theme / opening / concept ids this task focuses on. */
  focusIds: string[];
  route: string;
}

export interface DayPlan {
  /** YYYY-MM-DD */
  date: string;
  tasks: PlanTask[];
}

export interface Allocation {
  type: ContentTypeId;
  minutes: number;
  focusIds: string[];
}

export interface WeeklyPlan {
  /** YYYY-MM-DD of the Monday. */
  weekStart: string;
  levelId: string;
  allocations: Allocation[];
  days: DayPlan[];
  generatedAt: number;
  /** Content types enabled when the plan was made; a change (a new feature) triggers regeneration. */
  enabledTypes?: string[];
  /** What the plan was based on, for explaining it to the user. */
  basis: {
    weakThemes: string[];
    dueReviews: number;
    completionLastWeek: number | null;
    notes: string[];
  };
}
