import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { HouseholdService } from './household.service';

/** Redirige vers l'étape d'onboarding attendue. */
function routeFor(step: ReturnType<HouseholdService['onboarding']>): string {
  switch (step) {
    case null:
      return '/setup';
    case 'profile':
      return '/setup/profile';
    case 'catalog':
      return '/setup/catalog';
    case 'done':
      return '/todo';
  }
}

export const readyGuard: CanActivateFn = () => {
  const household = inject(HouseholdService);
  return household.isReady() || inject(Router).parseUrl(routeFor(household.onboarding()));
};

export function stepGuard(expected: ReturnType<HouseholdService['onboarding']>): CanActivateFn {
  return () => {
    const step = inject(HouseholdService).onboarding();
    return step === expected || inject(Router).parseUrl(routeFor(step));
  };
}
