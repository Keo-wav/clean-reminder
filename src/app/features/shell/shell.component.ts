import { Component, computed, inject } from '@angular/core';
import { I18n } from '../../core/i18n.service';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

@Component({
  selector: 'tp-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="mx-auto min-h-dvh max-w-md pb-[calc(5rem+env(safe-area-inset-bottom))]">
      <router-outlet />
    </div>
    <nav class="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl"
      [attr.aria-label]="i18n.t().nav.aria">
      <div class="mx-auto grid max-w-md grid-cols-4">
        @for (tab of tabs(); track tab.path) {
          <a [routerLink]="tab.path" routerLinkActive="tp-tab-active" class="tp-tab" [attr.aria-label]="tab.label">
            <span class="tp-tab-icon"><svg viewBox="0 0 24 24" class="h-6 w-6" fill="none" stroke="currentColor" stroke-width="1.8"
              stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path [attr.d]="tab.icon" />
            </svg></span>
            <span class="tp-tab-label">{{ tab.label }}</span>
          </a>
        }
      </div>
    </nav>
  `,
})
export class ShellComponent {
  protected readonly i18n = inject(I18n);
  protected readonly tabs = computed(() => {
    const nav = this.i18n.t().nav;
    return [
      { path: '/todo', label: nav.todo, icon: 'M3 12h4l3-8 4 16 3-8h4' },
      { path: '/tasks', label: nav.tasks, icon: 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01' },
      {
        path: '/rewards',
        label: nav.rewards,
        icon: 'M20 12v9H4v-9M2 7h20v5H2zM12 21V7M12 7H7.5a2.5 2.5 0 1 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 1 0 0-5C13 2 12 7 12 7z',
      },
      { path: '/household', label: nav.household, icon: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z' },
    ];
  });
}
