import { TestBed } from '@angular/core/testing';
import { FakeSupabase, provideTestBackend } from '../../testing/fake-supabase';
import { flushPromises, HOUSEHOLD, makeTask, seedReadyDevice } from '../../testing/fixtures';
import { I18n } from './i18n.service';
import { DEFAULT_ROOMS, MAX_ROOMS } from './models';
import { RoomStore } from './room-store.service';
import { SupabaseService } from './supabase.service';
import { TaskStore } from './task-store.service';

async function setup(supabase?: SupabaseService) {
  TestBed.configureTestingModule({ providers: provideTestBackend(supabase) });
  const rooms = TestBed.inject(RoomStore);
  const tasks = TestBed.inject(TaskStore);
  TestBed.tick();
  await flushPromises(10);
  return { rooms, tasks };
}

describe('RoomStore', () => {
  describe('mode local', () => {
    beforeEach(() =>
      seedReadyDevice({
        tasks: [makeTask({ id: 'a', room: 'Salon' }), makeTask({ id: 'b', room: 'Cuisine' }), makeTask({ id: 'c', room: 'Salon' })],
      }),
    );

    it('démarre avec les pièces par défaut', async () => {
      const { rooms } = await setup();
      expect(rooms.rooms()).toEqual(DEFAULT_ROOMS);
      expect(rooms.rooms()).toContain('Toilettes');
      expect(rooms.rooms()).toContain('Chambre parentale');
      expect(rooms.rooms()).toContain("Chambre d'enfant");
    });

    it('ajoute une pièce, mise en cache pour ce foyer', async () => {
      const { rooms } = await setup();
      expect(await rooms.add('  Buanderie ')).toBe('ok');
      expect(rooms.rooms().at(-1)).toBe('Buanderie');
      expect(JSON.parse(localStorage.getItem('tidypulse.rooms')!)).toEqual({ code: HOUSEHOLD, rooms: rooms.rooms() });
    });

    it('refuse un nom vide ou en double (casse et nom traduit compris)', async () => {
      const { rooms } = await setup();
      expect(await rooms.add('   ')).toBe('empty');
      expect(await rooms.add('salon')).toBe('duplicate');
      TestBed.inject(I18n).setLang('en');
      expect(await rooms.add('Kitchen')).toBe('duplicate');
      expect(rooms.rooms()).toEqual(DEFAULT_ROOMS);
    });

    it(`limite la liste à ${MAX_ROOMS} pièces`, async () => {
      const { rooms } = await setup();
      for (let i = rooms.rooms().length; i < MAX_ROOMS; i++) expect(await rooms.add(`Pièce ${i}`)).toBe('ok');
      expect(await rooms.add('Une de trop')).toBe('too-many');
    });

    it('renomme une pièce et déplace ses tâches', async () => {
      const { rooms, tasks } = await setup();
      expect(await rooms.rename('Salon', 'Séjour')).toBe('ok');
      expect(rooms.rooms()).toContain('Séjour');
      expect(rooms.rooms()).not.toContain('Salon');
      expect(tasks.tasks().map((t) => t.room)).toEqual(['Séjour', 'Cuisine', 'Séjour']);
    });

    it('refuse de renommer vers une pièce existante, accepte de garder le même nom', async () => {
      const { rooms } = await setup();
      expect(await rooms.rename('Salon', 'Cuisine')).toBe('duplicate');
      expect(await rooms.rename('Salon', 'Salon')).toBe('ok');
      expect(rooms.rooms()).toEqual(DEFAULT_ROOMS);
    });

    it('supprime une pièce : ses tâches passent en « Sans pièce »', async () => {
      const { rooms, tasks } = await setup();
      await rooms.remove('Salon');
      expect(rooms.rooms()).not.toContain('Salon');
      expect(tasks.tasks().map((t) => t.room)).toEqual([undefined, 'Cuisine', undefined]);
    });

    it('ignore le cache d’un autre foyer', async () => {
      localStorage.setItem('tidypulse.rooms', JSON.stringify({ code: 'NID-999', rooms: ['Garage'] }));
      const { rooms } = await setup();
      expect(rooms.rooms()).toEqual(DEFAULT_ROOMS);
    });
  });

  describe('avec Supabase', () => {
    let fake: FakeSupabase;

    beforeEach(() => {
      fake = new FakeSupabase();
      seedReadyDevice({ tasks: [makeTask({ id: 'a', room: 'Salon' })] });
      fake.respond = (call) =>
        call.target === 'households' && call.op === 'select'
          ? { data: [{ rooms: ['Cuisine', 'Salon', 'Garage'] }], error: null }
          : undefined;
    });

    it('charge les pièces du foyer', async () => {
      const { rooms } = await setup(fake.asService());
      const [select] = fake.callsTo('households', 'select');
      expect(select!.filters).toContainEqual(['eq', 'code', HOUSEHOLD]);
      expect(rooms.rooms()).toEqual(['Cuisine', 'Salon', 'Garage']);
    });

    it('garde la liste actuelle si la colonne rooms n’existe pas encore', async () => {
      fake.respond = () => ({ data: [{}], error: null });
      const { rooms } = await setup(fake.asService());
      expect(rooms.rooms()).toEqual(DEFAULT_ROOMS);
    });

    it('enregistre un ajout dans households.rooms', async () => {
      const { rooms } = await setup(fake.asService());
      await rooms.add('Buanderie');
      const [update] = fake.callsTo('households', 'update');
      expect(update!.payload).toEqual({ rooms: ['Cuisine', 'Salon', 'Garage', 'Buanderie'] });
      expect(update!.filters).toContainEqual(['eq', 'code', HOUSEHOLD]);
    });

    it('renomme : met à jour la liste et les tâches du foyer en une requête', async () => {
      const { rooms } = await setup(fake.asService());
      await rooms.rename('Salon', 'Séjour');
      expect(fake.callsTo('households', 'update')[0]!.payload).toEqual({ rooms: ['Cuisine', 'Séjour', 'Garage'] });
      const [tasksUpdate] = fake.callsTo('tasks', 'update');
      expect(tasksUpdate!.payload).toEqual({ room: 'Séjour' });
      expect(tasksUpdate!.filters).toEqual([
        ['eq', 'household_code', HOUSEHOLD],
        ['eq', 'room', 'Salon'],
      ]);
    });

    it('supprime : les tâches de la pièce passent à room = null', async () => {
      const { rooms } = await setup(fake.asService());
      await rooms.remove('Garage');
      expect(fake.callsTo('households', 'update')[0]!.payload).toEqual({ rooms: ['Cuisine', 'Salon'] });
      expect(fake.callsTo('tasks', 'update')[0]!.payload).toEqual({ room: null });
    });

    it('applique les changements de l’autre téléphone (Realtime)', async () => {
      const { rooms } = await setup(fake.asService());
      fake.emit('UPDATE', { new: { code: HOUSEHOLD, rooms: ['Cuisine', 'Toilettes'] } }, 'households');
      expect(rooms.rooms()).toEqual(['Cuisine', 'Toilettes']);
      fake.emit('UPDATE', { new: { code: 'NID-999', rooms: ['Garage'] } }, 'households');
      expect(rooms.rooms()).toEqual(['Cuisine', 'Toilettes']);
    });

    it('recharge la liste du serveur si l’enregistrement échoue', async () => {
      const { rooms } = await setup(fake.asService());
      const respond = fake.respond;
      fake.respond = (call) => (call.op === 'update' ? { data: null, error: new Error('refusé') } : respond(call));
      jest.spyOn(console, 'error').mockImplementation(() => undefined);
      await rooms.add('Buanderie');
      await flushPromises(10);
      expect(rooms.rooms()).toEqual(['Cuisine', 'Salon', 'Garage']);
    });
  });
});
