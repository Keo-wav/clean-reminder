import { TestBed } from '@angular/core/testing';
import { SwPush } from '@angular/service-worker';
import { BehaviorSubject } from 'rxjs';
import { FakeSupabase, localSupabase } from '../../testing/fake-supabase';
import { seedReadyDevice } from '../../testing/fixtures';
import { PushService } from './push.service';
import { SupabaseService } from './supabase.service';

const SUBSCRIPTION = { endpoint: 'https://push.example/abc', keys: { p256dh: 'p', auth: 'a' } };

function setup(options: { enabled?: boolean; supabase?: SupabaseService; permission?: NotificationPermission } = {}) {
  seedReadyDevice();
  const subscription$ = new BehaviorSubject<PushSubscription | null>(null);
  const swPush = {
    isEnabled: options.enabled ?? true,
    subscription: subscription$.asObservable(),
    requestSubscription: jest.fn(async () => ({ toJSON: () => SUBSCRIPTION }) as unknown as PushSubscription),
    unsubscribe: jest.fn(async () => undefined),
  };
  Object.defineProperty(window, 'Notification', {
    configurable: true,
    value: { permission: options.permission ?? 'default' },
  });
  TestBed.configureTestingModule({
    providers: [
      { provide: SwPush, useValue: swPush },
      { provide: SupabaseService, useValue: options.supabase ?? localSupabase() },
    ],
  });
  return { push: TestBed.inject(PushService), swPush, subscription$ };
}

describe('PushService', () => {
  it('« unsupported » sans Service Worker (app non installée / dev)', () => {
    expect(setup({ enabled: false }).push.status()).toBe('unsupported');
  });

  it('« unconfigured » sans Supabase', () => {
    expect(setup().push.status()).toBe('unconfigured');
  });

  it('« denied » si l’utilisateur a bloqué les notifications', () => {
    expect(setup({ supabase: new FakeSupabase().asService(), permission: 'denied' }).push.status()).toBe('denied');
  });

  it('enable abonne le navigateur avec la clé VAPID et enregistre devices.push_subscription', async () => {
    const fake = new FakeSupabase();
    fake.respond = (call) => (call.target === 'devices' && call.op === 'update' ? { data: [{ id: 'device-1' }], error: null } : undefined);
    const { push, swPush } = setup({ supabase: fake.asService() });

    await push.enable();

    expect(swPush.requestSubscription).toHaveBeenCalledWith({ serverPublicKey: expect.any(String) });
    const [update] = fake.callsTo('devices', 'update');
    expect(update!.payload).toEqual({ push_subscription: SUBSCRIPTION });
    expect(update!.filters).toEqual([['eq', 'id', 'device-1']]);
    expect(push.status()).toBe('subscribed');
  });

  it('passe en « error » si l’appareil n’existe pas encore en base', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const fake = new FakeSupabase();
    fake.respond = (call) => (call.target === 'devices' ? { data: [], error: null } : undefined);
    const { push } = setup({ supabase: fake.asService() });

    await push.enable();

    expect(push.status()).toBe('error');
  });

  it('disable désabonne et efface l’abonnement en base', async () => {
    const fake = new FakeSupabase();
    const { push, swPush } = setup({ supabase: fake.asService() });

    await push.disable();

    expect(swPush.unsubscribe).toHaveBeenCalled();
    expect(fake.callsTo('devices', 'update')[0]!.payload).toEqual({ push_subscription: null });
    expect(push.status()).toBe('default');
  });

  it('reflète un abonnement déjà actif', () => {
    const { push, subscription$ } = setup({ supabase: new FakeSupabase().asService() });
    subscription$.next({} as PushSubscription);
    expect(push.status()).toBe('subscribed');
  });
});
