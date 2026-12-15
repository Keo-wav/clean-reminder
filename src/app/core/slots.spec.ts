import { makeSlot } from '../../testing/fixtures';
import {
  activeSlot,
  dayPreset,
  formatHHmm,
  formatRange,
  HHMM_PATTERN,
  isValidSlot,
  nextSlot,
  normalizeHHmm,
  normalizeSlots,
  toMinutes,
} from './slots';

// Lundi 14 décembre 2026 (heure locale du runner)
const monday = (h: number, m = 0) => new Date(2026, 11, 14, h, m);

describe('normalizeHHmm', () => {
  it.each([
    ['9:5', '09:05'],
    ['09:05', '09:05'],
    ['18:15:00', '18:15'],
    [' 7:30 ', '07:30'],
    ['00:00', '00:00'],
    ['23:59', '23:59'],
  ])('%p → %p', (input, expected) => expect(normalizeHHmm(input)).toBe(expected));

  it.each(['24:00', '12:60', '7:30 PM', '12h30', 'abc', ''])('rejette %p', (input) => {
    expect(normalizeHHmm(input)).toBeNull();
  });
});

describe('formatage 24 h', () => {
  it('formatHHmm ne produit jamais d’AM/PM', () => {
    expect(formatHHmm(new Date(2026, 0, 1, 0, 5))).toBe('00:05');
    expect(formatHHmm(new Date(2026, 0, 1, 19, 0))).toBe('19:00');
    expect(formatHHmm(new Date(2026, 0, 1, 23, 59))).toMatch(HHMM_PATTERN);
  });

  it('formatRange affiche "HH:mm - HH:mm"', () => {
    expect(formatRange({ start: '12:30', end: '13:30' })).toBe('12:30 - 13:30');
  });

  it('toMinutes convertit HH:mm en minutes', () => {
    expect(toMinutes('18:15')).toBe(18 * 60 + 15);
  });
});

describe('validation et normalisation des créneaux', () => {
  it('isValidSlot exige au moins un jour, un format strict et fin > début', () => {
    expect(isValidSlot(makeSlot())).toBe(true);
    expect(isValidSlot(makeSlot({ days: [] }))).toBe(false);
    expect(isValidSlot(makeSlot({ start: '13:30', end: '12:30' }))).toBe(false);
    expect(isValidSlot(makeSlot({ start: '12:30', end: '12:30' }))).toBe(false);
    expect(isValidSlot(makeSlot({ start: '9:5' }))).toBe(false);
  });

  it('normalizeSlots produit le format attendu par send-scheduled-pushes', () => {
    const [slot] = normalizeSlots([makeSlot({ days: [5, 1, 1], start: '9:5', end: '13:30:00' })]);
    expect(slot).toEqual({ id: 'slot-1', days: [1, 5], start: '09:05', end: '13:30' });
    expect(slot!.start).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/);
  });

  it('dayPreset reconnaît semaine / week-end / tous les jours, dans n’importe quel ordre', () => {
    expect(dayPreset([5, 4, 3, 2, 1])).toBe('week');
    expect(dayPreset([6, 0])).toBe('weekend');
    expect(dayPreset([0, 1, 2, 3, 4, 5, 6])).toBe('everyday');
    expect(dayPreset([1, 3])).toBeNull();
  });
});

describe('activeSlot', () => {
  const slots = [makeSlot({ id: 'midi' }), makeSlot({ id: 'soir', start: '18:15', end: '19:00' })];

  it('trouve le créneau en cours (début inclus, fin exclue)', () => {
    expect(activeSlot(slots, monday(12, 30))?.id).toBe('midi');
    expect(activeSlot(slots, monday(18, 59))?.id).toBe('soir');
    expect(activeSlot(slots, monday(13, 30))).toBeUndefined();
  });

  it('ignore les créneaux d’un autre jour', () => {
    const sunday = new Date(2026, 11, 13, 12, 45);
    expect(activeSlot(slots, sunday)).toBeUndefined();
  });
});

describe('nextSlot', () => {
  const slots = [makeSlot({ id: 'midi' }), makeSlot({ id: 'soir', start: '18:15', end: '19:00' })];

  it('renvoie le prochain créneau du jour', () => {
    const next = nextSlot(slots, monday(14, 0));
    expect(next?.slot.id).toBe('soir');
    expect(formatHHmm(next!.at)).toBe('18:15');
    expect(next!.at.getDate()).toBe(14);
  });

  it('passe au jour suivant après le dernier créneau', () => {
    const next = nextSlot(slots, monday(20, 0));
    expect(next?.slot.id).toBe('midi');
    expect(next!.at.getDate()).toBe(15);
  });

  it('enjambe le week-end pour un créneau "semaine"', () => {
    const friday = new Date(2026, 11, 18, 20, 0);
    const next = nextSlot(slots, friday);
    expect(next!.at.getDay()).toBe(1);
    expect(next!.at.getDate()).toBe(21);
  });

  it('renvoie null sans créneau', () => {
    expect(nextSlot([], monday(9))).toBeNull();
  });
});
