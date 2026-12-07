import { createBrowserRouter } from 'react-router-dom';
import { Layout } from './Layout';
import { RouteError } from './RouteError';

/** Every feature is its own lazily loaded chunk. */
export const router = createBrowserRouter([
  {
    element: <Layout />,
    errorElement: <RouteError />,
    children: [
      { path: '/', lazy: async () => ({ Component: (await import('../features/dashboard/DashboardPage')).default }) },
      { path: '/onboarding', lazy: async () => ({ Component: (await import('../features/onboarding/Onboarding')).default }) },
      { path: '/settings', lazy: async () => ({ Component: (await import('../features/onboarding/Onboarding')).default }) },
      { path: '/plan', lazy: async () => ({ Component: (await import('../features/plan/PlanPage')).default }) },
      { path: '/strategy', lazy: async () => ({ Component: (await import('../features/plan/StrategyPage')).default }) },
      { path: '/tactics', lazy: async () => ({ Component: (await import('../features/tactics/TacticsPage')).default }) },
      { path: '/openings', lazy: async () => ({ Component: (await import('../features/openings/OpeningsPage')).default }) },
      { path: '/openings/:id', lazy: async () => ({ Component: (await import('../features/openings/RepertoirePage')).default }) },
      { path: '/openings/:id/drill', lazy: async () => ({ Component: (await import('../features/openings/DrillPage')).default }) },
      { path: '/endgames', lazy: async () => ({ Component: (await import('../features/endgames/EndgamesPage')).default }) },
      { path: '/endgames/:id', lazy: async () => ({ Component: (await import('../features/endgames/EndgameDrill')).default }) },
      { path: '/games', lazy: async () => ({ Component: (await import('../features/games/GamesPage')).default }) },
      { path: '/games/review', lazy: async () => ({ Component: (await import('../features/games/MistakeReview')).default }) },
      { path: '/games/:id', lazy: async () => ({ Component: (await import('../features/games/GameReviewPage')).default }) },
      { path: '*', lazy: async () => ({ Component: (await import('./NotFound')).default }) },
    ],
  },
], { basename: import.meta.env.BASE_URL.replace(/\/$/, '') || '/' });
