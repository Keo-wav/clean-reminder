import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../app/app.routes';
import { SupabaseService } from '../app/core/supabase.service';
import { TaskStore } from '../app/core/task-store.service';
import { settle } from './dom';
import { provideTestBackend } from './fake-supabase';

const SCREENS = {
  '/setup': 'tp-welcome',
  '/setup/profile': 'tp-profile-setup',
  '/setup/catalog': 'tp-catalog-setup',
  '/todo': 'tp-todo',
  '/tasks': 'tp-tasks',
  '/household': 'tp-household',
} as const;

/** Démarre l'application complète (vraies routes, gardes, services) sur une URL. */
export async function bootApp(url: string, supabase?: SupabaseService) {
  TestBed.configureTestingModule({
    providers: [provideTestBackend(supabase), provideRouter(routes, withComponentInputBinding())],
  });
  TestBed.inject(TaskStore); // comme le composant racine App
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  await settle(harness.fixture);

  const el = harness.fixture.nativeElement as HTMLElement;
  const router = TestBed.inject(Router);
  const stable = () => settle(harness.fixture);

  /** Attend qu'une condition soit vraie (navigation + chargement paresseux des écrans). */
  async function until(predicate: () => boolean, label = 'condition'): Promise<void> {
    for (let i = 0; i < 30; i++) {
      if (predicate()) return;
      await stable();
      await new Promise((r) => setTimeout(r, 0));
    }
    throw new Error(`Timeout en attendant : ${label} (url = ${router.url})`);
  }

  /** Attend l'URL ET le rendu du composant correspondant (les écrans sont chargés paresseusement). */
  const atUrl = (path: keyof typeof SCREENS) =>
    until(() => router.url.split('?')[0] === path && !!el.querySelector(`${SCREENS[path]} h1`)?.textContent?.trim(), `écran ${path}`);

  return { harness, el, router, stable, until, atUrl };
}
