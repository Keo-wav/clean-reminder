import { TestBed } from '@angular/core/testing';
import { daysAgo } from '../../testing/fixtures';
import { STARTER_CATALOG } from './catalog';
import { en } from './i18n/en';
import { fr } from './i18n/fr';
import { I18n } from './i18n.service';
import { DEFAULT_ROOMS } from './models';

/** Liste récursive des clés d'un dictionnaire (fonctions et tableaux = feuilles). */
function keys(obj: object, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === 'object' && !Array.isArray(v) ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}

function setNavigatorLanguage(lang: string): void {
  jest.spyOn(window.navigator, 'language', 'get').mockReturnValue(lang);
}

describe('dictionnaires FR / EN', () => {
  it('ont exactement les mêmes clés', () => {
    expect(keys(en).sort()).toEqual(keys(fr).sort());
  });

  it('traduisent toutes les pièces stockées en base', () => {
    for (const room of [...DEFAULT_ROOMS, 'Chambre']) {
      expect(fr.rooms[room]).toBeDefined();
      expect(en.rooms[room]).toBeDefined();
    }
  });
});

describe('I18n', () => {
  it('taskTitle traduit les tâches du catalogue, quelle que soit la langue enregistrée', () => {
    localStorage.setItem('tidypulse.lang', 'fr');
    const i18n = TestBed.inject(I18n);
    for (const { title, titleEn } of STARTER_CATALOG) {
      i18n.setLang('fr');
      expect([i18n.taskTitle(title), i18n.taskTitle(titleEn)]).toEqual([title, title]);
      i18n.setLang('en');
      expect([i18n.taskTitle(title), i18n.taskTitle(titleEn)]).toEqual([titleEn, titleEn]);
    }
    expect(i18n.taskTitle('Arroser les plantes')).toBe('Arroser les plantes');
  });

  it('les titres du catalogue sont uniques (ils servent de clé de traduction)', () => {
    const titles = STARTER_CATALOG.flatMap((c) => [c.title, c.titleEn]);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it('suit la langue du téléphone par défaut', () => {
    setNavigatorLanguage('en-US');
    expect(TestBed.inject(I18n).lang()).toBe('en');
  });

  it('retombe sur le français pour toute autre langue', () => {
    setNavigatorLanguage('de-DE');
    expect(TestBed.inject(I18n).lang()).toBe('fr');
  });

  it('privilégie la langue mémorisée', () => {
    setNavigatorLanguage('fr-FR');
    localStorage.setItem('tidypulse.lang', 'en');
    expect(TestBed.inject(I18n).lang()).toBe('en');
  });

  it('setLang met à jour le dictionnaire, <html lang> et le stockage', () => {
    localStorage.setItem('tidypulse.lang', 'fr');
    const i18n = TestBed.inject(I18n);
    expect(i18n.t().nav.todo).toBe('À faire');

    i18n.setLang('en');
    TestBed.tick();

    expect(i18n.t().nav.todo).toBe('To do');
    expect(document.documentElement.lang).toBe('en');
    expect(localStorage.getItem('tidypulse.lang')).toBe('en');
  });

  describe('formatters', () => {
    let i18n: I18n;
    const now = new Date(2026, 11, 15, 10, 0);

    beforeEach(() => {
      localStorage.setItem('tidypulse.lang', 'fr');
      i18n = TestBed.inject(I18n);
    });

    it('lastDone : jamais / aujourd’hui / hier / il y a X jours', () => {
      expect(i18n.lastDone(null, now)).toBe('Jamais fait');
      expect(i18n.lastDone(new Date(2026, 11, 15, 8).toISOString(), now)).toBe("Fait aujourd'hui");
      expect(i18n.lastDone(new Date(2026, 11, 14, 23).toISOString(), now)).toBe('Fait hier');
      expect(i18n.lastDone(daysAgo(12, now), now)).toBe('Fait il y a 12 jours');
      i18n.setLang('en');
      expect(i18n.lastDone(daysAgo(12, now), now)).toBe('Done 12 days ago');
    });

    it('frequency', () => {
      expect([7, 15, 30, 90].map((d) => i18n.frequency(d))).toEqual([
        'Chaque semaine',
        'Toutes les 2 semaines',
        'Chaque mois',
        'Chaque trimestre',
      ]);
      expect([1, 12, 365].map((d) => i18n.frequency(d))).toEqual(['Tous les jours', 'Tous les 12 jours', 'Chaque année']);
      i18n.setLang('en');
      expect(i18n.frequency(30)).toBe('Every month');
      expect([1, 12, 365].map((d) => i18n.frequency(d))).toEqual(['Every day', 'Every 12 days', 'Every year']);
    });

    it('room traduit la clé stockée et garde les pièces inconnues telles quelles', () => {
      i18n.setLang('en');
      expect(i18n.room('Salle de bain')).toBe('Bathroom');
      expect(i18n.room('Garage')).toBe('Garage');
      expect(i18n.room('Chambre parentale')).toBe('Main bedroom');
      expect(i18n.room("Chambre d'enfant")).toBe("Kid's room");
      expect(i18n.room('Toilettes')).toBe('Toilet');
      expect(i18n.room(undefined)).toBe('No room');
    });

    it('days affiche un préréglage ou la liste des jours (lundi en premier)', () => {
      expect(i18n.days([1, 2, 3, 4, 5])).toBe('Semaine');
      expect(i18n.days([0, 6])).toBe('Week-end');
      expect(i18n.days([0, 3, 1])).toBe('Lun, Mer, Dim');
      i18n.setLang('en');
      expect(i18n.days([0, 6])).toBe('Weekend');
    });
  });
});
