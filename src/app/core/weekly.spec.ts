import { goalProgress, weekEnd, weekStart, weekTotals } from './weekly';

const at = (iso: string) => new Date(iso);
const iso = (d: Date) => d.toISOString();

describe('weekStart (semaine ISO, Europe/Paris)', () => {
  it('un mercredi d’hiver → lundi 00:00 Paris (UTC+1)', () => {
    expect(iso(weekStart(at('2026-12-16T10:00:00Z')))).toBe('2026-12-13T23:00:00.000Z');
  });

  it('un mercredi d’été → lundi 00:00 Paris (UTC+2)', () => {
    expect(iso(weekStart(at('2026-07-15T10:00:00Z')))).toBe('2026-07-12T22:00:00.000Z');
  });

  it('dimanche 23:59 Paris appartient encore à la semaine commencée le lundi précédent', () => {
    expect(iso(weekStart(at('2026-12-20T22:59:00Z')))).toBe('2026-12-13T23:00:00.000Z');
  });

  it('lundi 00:00 Paris pile ouvre une nouvelle semaine (même si c’est encore dimanche en UTC)', () => {
    expect(iso(weekStart(at('2026-12-13T23:00:00Z')))).toBe('2026-12-13T23:00:00.000Z');
    expect(iso(weekStart(at('2026-12-13T23:30:00Z')))).toBe('2026-12-13T23:00:00.000Z');
    expect(iso(weekStart(at('2026-12-13T22:59:59Z')))).toBe('2026-12-06T23:00:00.000Z');
  });

  it('semaine du passage à l’heure d’été (29 mars 2026)', () => {
    const now = at('2026-03-29T12:00:00Z');
    expect(iso(weekStart(now))).toBe('2026-03-22T23:00:00.000Z'); // lundi 23 mars, UTC+1
    expect(iso(weekEnd(now))).toBe('2026-03-29T22:00:00.000Z'); // lundi 30 mars, UTC+2
  });

  it('semaine du passage à l’heure d’hiver (25 octobre 2026)', () => {
    const now = at('2026-10-25T12:00:00Z');
    expect(iso(weekStart(now))).toBe('2026-10-18T22:00:00.000Z'); // lundi 19 octobre, UTC+2
    expect(iso(weekEnd(now))).toBe('2026-10-25T23:00:00.000Z'); // lundi 26 octobre, UTC+1
  });

  it('accepte un autre fuseau', () => {
    expect(iso(weekStart(at('2026-12-16T10:00:00Z'), 'UTC'))).toBe('2026-12-14T00:00:00.000Z');
  });
});

describe('weekTotals', () => {
  it('additionne base et bonus et compte les validations', () => {
    const totals = weekTotals([
      { basePoints: 3, bonusPoints: 1 },
      { basePoints: 2, bonusPoints: 0 },
      { basePoints: 1, bonusPoints: 1 },
    ]);
    expect(totals).toEqual({ base: 6, bonus: 2, total: 8, count: 3 });
  });

  it('semaine vide', () => {
    expect(weekTotals([])).toEqual({ base: 0, bonus: 0, total: 0, count: 0 });
  });
});

describe('goalProgress', () => {
  it('en cours', () => {
    expect(goalProgress(12, 15)).toEqual({ pct: 80, reached: false });
  });

  it('atteint pile', () => {
    expect(goalProgress(15, 15)).toEqual({ pct: 100, reached: true });
  });

  it('dépassé : jauge plafonnée à 100 %', () => {
    expect(goalProgress(22, 15)).toEqual({ pct: 100, reached: true });
  });

  it('objectif invalide traité comme 1', () => {
    expect(goalProgress(0, 0)).toEqual({ pct: 0, reached: false });
  });
});
