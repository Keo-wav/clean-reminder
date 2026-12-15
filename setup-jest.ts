import { setupZonelessTestEnv } from 'jest-preset-angular/setup-env/zoneless';

setupZonelessTestEnv();

// Chaque test part d'un stockage local vierge (foyer, profil, tâches, langue).
beforeEach(() => localStorage.clear());
