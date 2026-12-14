import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { TaskStore } from './core/task-store.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: `<router-outlet />`,
  host: { class: 'block min-h-dvh' },
})
export class App {
  // Instancie le store dès le démarrage (synchro + Realtime).
  protected readonly store = inject(TaskStore);
}
