import { computed, inject, Injectable, signal } from '@angular/core';
import { DeviceProfile, OnboardingStep, TimeSlot } from './models';
import { normalizeSlots } from './slots';
import { SupabaseService } from './supabase.service';

const CODE_KEY = 'tidypulse.householdCode';
const PROFILE_KEY = 'tidypulse.profile';
const DEVICE_KEY = 'tidypulse.deviceId';

const CODE_WORDS = ['APPART', 'NID', 'COCON', 'LOFT', 'CABANE', 'MAISON', 'DUPLEX', 'STUDIO', 'TERRIER', 'CHALET'];
const CODE_PATTERN = /^[A-Z]+-\d{3,4}$/;

export interface HouseholdMember {
  deviceId: string;
  displayName: string;
}

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function normalizeCode(input: string): string {
  return input.trim().toUpperCase().replace(/\s+/g, '').replace(/_/g, '-');
}

export function generateHouseholdCode(): string {
  const word = CODE_WORDS[Math.floor(Math.random() * CODE_WORDS.length)]!;
  const digits = String(Math.floor(100 + Math.random() * 900));
  return `${word}-${digits}`;
}

@Injectable({ providedIn: 'root' })
export class HouseholdService {
  private readonly supabase = inject(SupabaseService);

  readonly deviceId = this.loadDeviceId();
  private readonly _code = signal<string | null>(localStorage.getItem(CODE_KEY));
  private readonly _profile = signal<DeviceProfile | null>(readJson<DeviceProfile>(PROFILE_KEY));
  private readonly _members = signal<HouseholdMember[]>([]);

  readonly code = this._code.asReadonly();
  readonly profile = this._profile.asReadonly();
  readonly members = this._members.asReadonly();
  readonly onboarding = computed<OnboardingStep | null>(() => (this._code() ? (this._profile()?.onboarding ?? 'profile') : null));
  readonly isReady = computed(() => this.onboarding() === 'done');
  readonly syncEnabled = this.supabase.enabled;

  /** Crée un foyer (code unique vérifié côté serveur si Supabase est configuré). */
  async createHousehold(): Promise<string> {
    let code = generateHouseholdCode();
    const client = this.supabase.client;
    if (client) {
      await this.supabase.ensureSession();
      for (let attempt = 0; ; attempt++) {
        const { data, error } = await client.rpc('create_household', { p_code: code });
        if (error) throw error;
        if (data === true) break;
        if (attempt >= 8) throw new Error('Impossible de générer un code foyer unique');
        code = generateHouseholdCode();
      }
    }
    this.setCode(code, 'creator');
    return code;
  }

  /** Rejoint un foyer existant. Renvoie false si le code est inconnu. */
  async joinHousehold(rawCode: string): Promise<boolean> {
    const code = normalizeCode(rawCode);
    if (!CODE_PATTERN.test(code)) return false;
    const client = this.supabase.client;
    if (client) {
      await this.supabase.ensureSession();
      const { data, error } = await client.rpc('join_household', { p_code: code });
      if (error) throw error;
      if (data !== true) return false;
    }
    this.setCode(code, 'member');
    return true;
  }

  async saveProfile(displayName: string, slots: TimeSlot[]): Promise<void> {
    const current = this._profile();
    const code = this._code();
    if (!current || !code) throw new Error('Aucun foyer');
    const next: DeviceProfile = {
      ...current,
      displayName: displayName.trim(),
      slots: normalizeSlots(slots),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      onboarding: current.onboarding === 'profile' ? (current.role === 'creator' ? 'catalog' : 'done') : current.onboarding,
    };
    this.persistProfile(next);
    await this.pushDevice(next);
  }

  completeOnboarding(): void {
    const current = this._profile();
    if (current) this.persistProfile({ ...current, onboarding: 'done' });
  }

  async loadMembers(): Promise<void> {
    const client = this.supabase.client;
    const code = this._code();
    if (!client || !code) return;
    await this.supabase.ensureSession();
    const { data, error } = await client.from('devices').select('id, device_name').eq('household_code', code);
    if (error) throw error;
    this._members.set(
      (data ?? []).map((d: { id: string; device_name: string }) => ({ deviceId: d.id, displayName: d.device_name })),
    );
  }

  /** Oublie le foyer sur cet appareil (les données serveur restent pour l'autre membre). */
  async leave(): Promise<void> {
    const client = this.supabase.client;
    if (client) {
      await client.from('devices').delete().eq('id', this.deviceId);
    }
    localStorage.removeItem(CODE_KEY);
    localStorage.removeItem(PROFILE_KEY);
    localStorage.removeItem('tidypulse.tasks');
    this._code.set(null);
    this._profile.set(null);
    this._members.set([]);
  }

  private setCode(code: string, role: DeviceProfile['role']): void {
    localStorage.setItem(CODE_KEY, code);
    this._code.set(code);
    this.persistProfile({
      deviceId: this.deviceId,
      householdCode: code,
      role,
      displayName: '',
      slots: [],
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      onboarding: 'profile',
    });
  }

  private persistProfile(profile: DeviceProfile): void {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    this._profile.set(profile);
  }

  private async pushDevice(profile: DeviceProfile): Promise<void> {
    const client = this.supabase.client;
    if (!client) return;
    await this.supabase.ensureSession();
    const { error } = await client.from('devices').upsert({
      id: profile.deviceId,
      household_code: profile.householdCode,
      device_name: profile.displayName,
      quiet_slots: profile.slots,
      timezone: profile.timezone,
    });
    if (error) throw error;
  }

  private loadDeviceId(): string {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  }
}
