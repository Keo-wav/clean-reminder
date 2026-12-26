import { computed, effect, Injectable, signal } from '@angular/core';
import { findCatalogTask } from './catalog';
import { Dict, fr } from './i18n/fr';
import { en } from './i18n/en';
import { TaskFrequency, Weekday } from './models';
import { ALL_DAYS, dayPreset } from './slots';

export type Lang = 'fr' | 'en';
export const LANGS: readonly Lang[] = ['fr', 'en'];

const STORAGE_KEY = 'tidypulse.lang';
const DICTS: Record<Lang, Dict> = { fr, en };
const DAY_MS = 86_400_000;

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'fr' || saved === 'en') return saved;
  } catch {
    /* stockage indisponible */
  }
  return navigator.language?.toLowerCase().startsWith('en') ? 'en' : 'fr';
}

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/**
 * i18n minimaliste à base de Signals : `t()` renvoie le dictionnaire de la langue courante,
 * les templates qui le lisent se mettent à jour automatiquement lors du switch FR/EN.
 */
@Injectable({ providedIn: 'root' })
export class I18n {
  private readonly _lang = signal<Lang>(initialLang());
  readonly lang = this._lang.asReadonly();
  readonly t = computed<Dict>(() => DICTS[this._lang()]);

  constructor() {
    effect(() => {
      const lang = this._lang();
      document.documentElement.lang = DICTS[lang].meta.htmlLang;
      try {
        localStorage.setItem(STORAGE_KEY, lang);
      } catch {
        /* ignore */
      }
    });
  }

  setLang(lang: Lang): void {
    this._lang.set(lang);
  }

  lastDone(iso: string | null, now = new Date()): string {
    const t = this.t().time;
    if (!iso) return t.never;
    const days = Math.round((startOfDay(now) - startOfDay(new Date(iso))) / DAY_MS);
    if (days <= 0) return t.today;
    if (days === 1) return t.yesterday;
    return t.daysAgo(days);
  }

  frequency(days: TaskFrequency): string {
    const t = this.t().time;
    switch (days) {
      case 1:
        return t.daily;
      case 7:
        return t.weekly;
      case 15:
        return t.biweekly;
      case 30:
        return t.monthly;
      case 90:
        return t.quarterly;
      case 365:
        return t.yearly;
      default:
        return t.everyN(days);
    }
  }

  room(room: string | undefined | null): string {
    if (!room) return this.t().common.noRoom;
    return this.t().rooms[room] ?? room;
  }

  /** Titre à afficher : traduit pour une tâche du catalogue, tel quel pour une tâche personnalisée. */
  taskTitle(title: string): string {
    const lang = this._lang();
    const item = findCatalogTask(title);
    if (!item) return title;
    return lang === 'en' ? item.titleEn : item.title;
  }

  weekday(day: Weekday): string {
    return this.t().time.weekdays[day] ?? '';
  }

  days(days: readonly Weekday[]): string {
    const preset = dayPreset(days);
    if (preset) return this.t().slots[preset];
    return ALL_DAYS.filter((d) => days.includes(d))
      .map((d) => this.weekday(d))
      .join(', ');
  }
}
