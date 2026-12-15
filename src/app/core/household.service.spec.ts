import { TestBed } from '@angular/core/testing';
import { FakeSupabase, localSupabase, provideTestBackend } from '../../testing/fake-supabase';
import { makeSlot } from '../../testing/fixtures';
import { generateHouseholdCode, HouseholdService, normalizeCode } from './household.service';
import { SupabaseService } from './supabase.service';

function setup(supabase: SupabaseService = localSupabase()): HouseholdService {
  TestBed.configureTestingModule({ providers: provideTestBackend(supabase) });
  return TestBed.inject(HouseholdService);
}

describe('codes foyer', () => {
  it('generateHouseholdCode produit un code MOT-123', () => {
    for (let i = 0; i < 50; i++) expect(generateHouseholdCode()).toMatch(/^[A-Z]+-\d{3}$/);
  });

  it('normalizeCode nettoie la saisie', () => {
    expect(normalizeCode('  appart_482 ')).toBe('APPART-482');
    expect(normalizeCode('nid - 12 3')).toBe('NID-123');
  });
});

describe('HouseholdService (mode local)', () => {
  it('démarre sans foyer', () => {
    const household = setup();
    expect(household.code()).toBeNull();
    expect(household.onboarding()).toBeNull();
    expect(household.isReady()).toBe(false);
  });

  it('garde un deviceId stable entre deux instances', () => {
    const id = setup().deviceId;
    TestBed.resetTestingModule();
    expect(setup().deviceId).toBe(id);
  });

  it('createHousehold → créateur, étape profil, code persisté', async () => {
    const household = setup();
    const code = await household.createHousehold();

    expect(code).toMatch(/^[A-Z]+-\d{3}$/);
    expect(household.code()).toBe(code);
    expect(household.profile()?.role).toBe('creator');
    expect(household.onboarding()).toBe('profile');
    expect(localStorage.getItem('tidypulse.householdCode')).toBe(code);
  });

  it('saveProfile normalise les créneaux et enchaîne profil → catalogue → prêt (créateur)', async () => {
    const household = setup();
    await household.createHousehold();

    await household.saveProfile('  Alex ', [makeSlot({ start: '9:5', end: '10:00:00' })]);
    expect(household.profile()?.displayName).toBe('Alex');
    expect(household.profile()?.slots[0]).toMatchObject({ start: '09:05', end: '10:00' });
    expect(household.onboarding()).toBe('catalog');

    household.completeOnboarding();
    expect(household.isReady()).toBe(true);
  });

  it('un membre qui rejoint saute le catalogue', async () => {
    const household = setup();
    expect(await household.joinHousehold('appart-482')).toBe(true);
    expect(household.profile()?.role).toBe('member');

    await household.saveProfile('Sam', [makeSlot()]);
    expect(household.onboarding()).toBe('done');
  });

  it('refuse un code mal formé', async () => {
    const household = setup();
    expect(await household.joinHousehold('pas un code')).toBe(false);
    expect(household.code()).toBeNull();
  });

  it('leave efface le foyer local', async () => {
    const household = setup();
    await household.createHousehold();
    localStorage.setItem('tidypulse.tasks', '[]');

    await household.leave();

    expect(household.code()).toBeNull();
    expect(household.profile()).toBeNull();
    expect(localStorage.getItem('tidypulse.householdCode')).toBeNull();
    expect(localStorage.getItem('tidypulse.tasks')).toBeNull();
  });
});

describe('HouseholdService (Supabase)', () => {
  let fake: FakeSupabase;
  beforeEach(() => (fake = new FakeSupabase()));

  it('regénère le code tant que create_household répond false', async () => {
    let attempts = 0;
    fake.respond = (call) => (call.target === 'rpc:create_household' ? { data: ++attempts >= 3, error: null } : undefined);
    const household = setup(fake.asService());

    const code = await household.createHousehold();

    const rpcCalls = fake.callsTo('rpc:create_household');
    expect(rpcCalls).toHaveLength(3);
    expect(rpcCalls[2]!.payload).toEqual({ p_code: code });
  });

  it('remonte l’erreur serveur à la création', async () => {
    fake.respond = () => ({ data: null, error: new Error('boom') });
    await expect(setup(fake.asService()).createHousehold()).rejects.toThrow('boom');
  });

  it('joinHousehold renvoie false pour un code inconnu côté serveur', async () => {
    fake.respond = (call) => (call.target === 'rpc:join_household' ? { data: false, error: null } : undefined);
    const household = setup(fake.asService());

    expect(await household.joinHousehold('NID-999')).toBe(false);
    expect(fake.callsTo('rpc:join_household')[0]!.payload).toEqual({ p_code: 'NID-999' });
    expect(household.code()).toBeNull();
  });

  it('saveProfile enregistre l’appareil avec device_name / quiet_slots au format HH:mm', async () => {
    fake.respond = (call) => (call.target === 'rpc:join_household' ? { data: true, error: null } : undefined);
    const household = setup(fake.asService());
    await household.joinHousehold('NID-123');

    await household.saveProfile('Sam', [makeSlot({ start: '7:0', end: '8:30' })]);

    const [upsert] = fake.callsTo('devices', 'upsert');
    expect(upsert!.payload).toEqual({
      id: household.deviceId,
      household_code: 'NID-123',
      device_name: 'Sam',
      quiet_slots: [{ id: 'slot-1', days: [1, 2, 3, 4, 5], start: '07:00', end: '08:30' }],
      timezone: expect.any(String),
    });
  });

  it('loadMembers liste les appareils du foyer', async () => {
    fake.respond = (call) => {
      if (call.target === 'rpc:join_household') return { data: true, error: null };
      if (call.target === 'devices' && call.op === 'select')
        return { data: [{ id: 'a', device_name: 'Alex' }, { id: 'b', device_name: 'Sam' }], error: null };
      return undefined;
    };
    const household = setup(fake.asService());
    await household.joinHousehold('NID-123');

    await household.loadMembers();

    expect(household.members().map((m) => m.displayName)).toEqual(['Alex', 'Sam']);
    expect(fake.callsTo('devices', 'select')[0]!.filters).toContainEqual(['eq', 'household_code', 'NID-123']);
  });
});
