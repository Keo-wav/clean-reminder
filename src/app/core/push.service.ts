import { inject, Injectable, signal } from '@angular/core';
import { SwPush } from '@angular/service-worker';
import { environment } from '../../environments/environment';
import { HouseholdService } from './household.service';
import { SupabaseService } from './supabase.service';

export type PushStatus = 'unsupported' | 'unconfigured' | 'default' | 'denied' | 'subscribed' | 'busy' | 'error';

@Injectable({ providedIn: 'root' })
export class PushService {
  private readonly swPush = inject(SwPush);
  private readonly supabase = inject(SupabaseService);
  private readonly household = inject(HouseholdService);

  private readonly _status = signal<PushStatus>(this.initialStatus());
  readonly status = this._status.asReadonly();

  constructor() {
    this.swPush.subscription.subscribe((sub) => {
      if (sub && this._status() !== 'busy') this._status.set('subscribed');
    });
  }

  async enable(): Promise<void> {
    if (!this.swPush.isEnabled) return this._status.set('unsupported');
    if (!environment.vapidPublicKey || !this.supabase.client) return this._status.set('unconfigured');
    this._status.set('busy');
    try {
      const sub = await this.swPush.requestSubscription({ serverPublicKey: environment.vapidPublicKey });
      await this.supabase.ensureSession();
      const { data, error } = await this.supabase.client
        .from('devices')
        .update({ push_subscription: sub.toJSON() })
        .eq('id', this.household.deviceId)
        .select('id');
      if (error) throw error;
      if (!data?.length) throw new Error("Appareil non enregistré : enregistre d'abord ton profil");
      this._status.set('subscribed');
    } catch (e) {
      console.error('[ChoreReminder] push', e);
      this._status.set(Notification.permission === 'denied' ? 'denied' : 'error');
    }
  }

  async disable(): Promise<void> {
    this._status.set('busy');
    try {
      await this.swPush.unsubscribe().catch(() => undefined);
      await this.supabase.client?.from('devices').update({ push_subscription: null }).eq('id', this.household.deviceId);
    } finally {
      this._status.set('default');
    }
  }

  private initialStatus(): PushStatus {
    if (!this.swPush.isEnabled || typeof Notification === 'undefined') return 'unsupported';
    if (!environment.vapidPublicKey || !this.supabase.enabled) return 'unconfigured';
    return Notification.permission === 'denied' ? 'denied' : 'default';
  }
}
