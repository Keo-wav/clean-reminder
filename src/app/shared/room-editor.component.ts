import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { I18n } from '../core/i18n.service';
import { MAX_ROOM_LENGTH, MAX_ROOMS } from '../core/models';
import { RoomResult, RoomStore } from '../core/room-store.service';
import { TaskStore } from '../core/task-store.service';

const DELETE_CONFIRM_MS = 3000;

/** Liste des pièces du foyer (onglet Foyer) : ajouter, renommer, supprimer. */
@Component({
  selector: 'tp-room-editor',
  imports: [FormsModule],
  template: `
    <ul class="space-y-2">
      @for (room of store.rooms(); track room) {
        @let label = i18n.room(room);
        <li class="rounded-2xl border border-line bg-surface px-4 py-2.5">
          @if (editing() === room) {
            <form class="flex items-center gap-2" (ngSubmit)="saveRename(room)">
              <input name="rename" class="tp-input min-w-0 flex-1 py-2" [maxlength]="maxLength" required
                [attr.aria-label]="t().household.roomNameAria(label)" [(ngModel)]="draft" />
              <button type="submit" class="tp-btn-primary px-4 py-2 text-sm" [disabled]="!draft().trim()">{{ t().common.save }}</button>
              <button type="button" class="tp-icon-btn" (click)="cancelRename()" [attr.aria-label]="t().common.cancel">✕</button>
            </form>
          } @else {
            <div class="flex items-center gap-2">
              <span class="min-w-0 flex-1 truncate text-[15px] text-ink">{{ label }}</span>
              @if (count(room); as n) { <span class="tp-badge">{{ n }}</span> }
              <button class="tp-action-btn" (click)="startRename(room)" [attr.aria-label]="t().household.roomRenameAria(label)">
                <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
                </svg>
              </button>
              <button class="tp-action-btn" [class.tp-action-danger]="pendingDelete() === room" (click)="requestDelete(room)"
                [attr.aria-label]="t().household.roomDeleteAria(label)">
                <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
                </svg>
                @if (pendingDelete() === room) { <span>{{ t().common.confirmDelete }}</span> }
              </button>
            </div>
            @if (pendingDelete() === room && count(room)) {
              <p class="mt-1.5 text-xs text-danger-ink">{{ t().household.roomDeleteWarn(count(room)) }}</p>
            }
          }
        </li>
      }
    </ul>

    <form class="mt-3 flex items-end gap-2" (ngSubmit)="add()">
      <label class="block min-w-0 flex-1">
        <span class="text-xs text-muted">{{ t().household.roomAddLabel }}</span>
        <input name="room" class="tp-input mt-1.5 w-full" [maxlength]="maxLength" [placeholder]="t().household.roomAddPlaceholder"
          [(ngModel)]="newRoom" />
      </label>
      <button type="submit" class="tp-btn-calm px-4" [disabled]="!newRoom().trim() || full()">{{ t().household.roomAdd }}</button>
    </form>
    @if (message()) { <p class="mt-2 text-center text-sm text-muted" role="status">{{ message() }}</p> }
  `,
})
export class RoomEditorComponent {
  protected readonly store = inject(RoomStore);
  protected readonly i18n = inject(I18n);
  private readonly tasks = inject(TaskStore);

  protected readonly t = this.i18n.t;
  protected readonly maxLength = MAX_ROOM_LENGTH;
  protected readonly newRoom = signal('');
  protected readonly editing = signal<string | null>(null);
  protected readonly draft = signal('');
  protected readonly pendingDelete = signal<string | null>(null);
  protected readonly message = signal('');
  protected readonly full = computed(() => this.store.rooms().length >= MAX_ROOMS);
  private readonly counts = computed(() => {
    const counts = new Map<string, number>();
    for (const task of this.tasks.tasks()) if (task.room) counts.set(task.room, (counts.get(task.room) ?? 0) + 1);
    return counts;
  });
  private deleteTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.deleteTimer));
  }

  protected count(room: string): number {
    return this.counts().get(room) ?? 0;
  }

  async add(): Promise<void> {
    const result = await this.store.add(this.newRoom());
    if (result === 'ok') this.newRoom.set('');
    this.report(result);
  }

  startRename(room: string): void {
    this.pendingDelete.set(null);
    this.message.set('');
    this.draft.set(this.i18n.room(room));
    this.editing.set(room);
  }

  cancelRename(): void {
    this.editing.set(null);
  }

  async saveRename(room: string): Promise<void> {
    const result = await this.store.rename(room, this.draft());
    if (result === 'ok') this.editing.set(null);
    this.report(result);
  }

  /** Double tap comme dans Tâches : le 1er arme le bouton 3 s, le 2e supprime. */
  async requestDelete(room: string): Promise<void> {
    clearTimeout(this.deleteTimer);
    if (this.pendingDelete() !== room) {
      this.editing.set(null);
      this.pendingDelete.set(room);
      this.deleteTimer = setTimeout(() => this.pendingDelete.set(null), DELETE_CONFIRM_MS);
      return;
    }
    this.pendingDelete.set(null);
    const label = this.i18n.room(room);
    await this.store.remove(room);
    this.message.set(this.t().household.roomDeleted(label));
  }

  private report(result: RoomResult): void {
    const h = this.t().household;
    this.message.set(result === 'duplicate' ? h.roomDuplicate : result === 'too-many' ? h.roomTooMany(MAX_ROOMS) : '');
  }
}
