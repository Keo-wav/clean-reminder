import { Routes } from '@angular/router';
import { readyGuard, stepGuard } from './core/guards';

export const routes: Routes = [
  {
    path: 'setup',
    children: [
      {
        path: '',
        pathMatch: 'full',
        canActivate: [stepGuard(null)],
        loadComponent: () => import('./features/setup/welcome.component').then((m) => m.WelcomeComponent),
      },
      {
        path: 'profile',
        canActivate: [stepGuard('profile')],
        loadComponent: () => import('./features/setup/profile-setup.component').then((m) => m.ProfileSetupComponent),
      },
      {
        path: 'catalog',
        canActivate: [stepGuard('catalog')],
        loadComponent: () => import('./features/setup/catalog-setup.component').then((m) => m.CatalogSetupComponent),
      },
    ],
  },
  {
    path: '',
    canActivate: [readyGuard],
    loadComponent: () => import('./features/shell/shell.component').then((m) => m.ShellComponent),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'todo' },
      { path: 'todo', title: 'À faire · CeCe', loadComponent: () => import('./features/todo/todo.component').then((m) => m.TodoComponent) },
      { path: 'tasks', title: 'Tâches · CeCe', loadComponent: () => import('./features/tasks/tasks.component').then((m) => m.TasksComponent) },
      { path: 'rewards', title: 'Objectif · CeCe', loadComponent: () => import('./features/rewards/rewards.component').then((m) => m.RewardsComponent) },
      { path: 'household', title: 'Foyer · CeCe', loadComponent: () => import('./features/household/household.component').then((m) => m.HouseholdComponent) },
    ],
  },
  { path: '**', redirectTo: '' },
];
