import { NewTask } from './models';

export interface CatalogTask extends NewTask {
  readonly key: string;
  /** Titre anglais (`title` est le titre français). */
  readonly titleEn: string;
}

/** 25 micro-tâches de départ (2 à 10 min). */
export const STARTER_CATALOG: readonly CatalogTask[] = [
  { key: 'kettle', titleEn: 'Descale the kettle', title: 'Détartrer la bouilloire', durationMinutes: 2, frequencyDays: 30, room: 'Cuisine' },
  { key: 'vacuum-filter', titleEn: 'Empty the vacuum filter', title: "Vider le filtre de l'aspirateur", durationMinutes: 2, frequencyDays: 15, room: 'Toute la maison' },
  { key: 'handles', titleEn: 'Wipe door handles and switches', title: 'Nettoyer poignées et interrupteurs', durationMinutes: 2, frequencyDays: 7, room: 'Toute la maison' },
  { key: 'shower-drain', titleEn: 'Clean the shower drain', title: 'Nettoyer la bonde de douche', durationMinutes: 5, frequencyDays: 15, room: 'Salle de bain' },
  { key: 'fridge-seal', titleEn: 'Wipe the fridge door seal', title: 'Essuyer le joint du frigo', durationMinutes: 5, frequencyDays: 30, room: 'Cuisine' },
  { key: 'vmc', titleEn: 'Dust the ventilation grilles', title: 'Dépoussiérer les grilles VMC', durationMinutes: 5, frequencyDays: 90, room: 'Salle de bain' },
  { key: 'hood-filters', titleEn: 'Degrease the cooker hood filters', title: 'Dégraisser les filtres de la hotte', durationMinutes: 10, frequencyDays: 30, room: 'Cuisine' },
  { key: 'microwave', titleEn: 'Clean inside the microwave', title: "Nettoyer l'intérieur du micro-ondes", durationMinutes: 10, frequencyDays: 15, room: 'Cuisine' },
  { key: 'remotes', titleEn: 'Disinfect the remote controls', title: 'Désinfecter les télécommandes', durationMinutes: 2, frequencyDays: 15, room: 'Salon' },
  { key: 'mirror', titleEn: 'Polish the bathroom mirror', title: 'Faire briller le miroir de la salle de bain', durationMinutes: 2, frequencyDays: 7, room: 'Salle de bain' },
  { key: 'sponge', titleEn: 'Replace the sponge and dishcloth', title: "Changer l'éponge et la lavette", durationMinutes: 2, frequencyDays: 7, room: 'Cuisine' },
  { key: 'toilet', titleEn: 'Disinfect toilet seat and flush', title: 'Désinfecter lunette et chasse d’eau', durationMinutes: 2, frequencyDays: 7, room: 'Toilettes' },
  { key: 'doormat', titleEn: 'Shake out the entrance doormat', title: 'Secouer le tapis de l’entrée', durationMinutes: 2, frequencyDays: 7, room: 'Entrée' },
  { key: 'showerhead', titleEn: 'Soak the shower head in vinegar', title: 'Mettre le pommeau de douche à tremper (vinaigre)', durationMinutes: 2, frequencyDays: 90, room: 'Salle de bain' },
  { key: 'dishwasher-filter', titleEn: 'Rinse the dishwasher filter', title: 'Rincer le filtre du lave-vaisselle', durationMinutes: 5, frequencyDays: 30, room: 'Cuisine' },
  { key: 'washer-seal', titleEn: 'Wipe the washing machine door seal', title: 'Essuyer le joint du hublot du lave-linge', durationMinutes: 5, frequencyDays: 30, room: 'Salle de bain' },
  { key: 'bin', titleEn: 'Wash the bottom of the bin', title: 'Laver le fond de la poubelle', durationMinutes: 5, frequencyDays: 15, room: 'Cuisine' },
  { key: 'baseboards', titleEn: 'Dust the baseboards of one room', title: 'Dépoussiérer les plinthes d’une pièce', durationMinutes: 5, frequencyDays: 30, room: 'Toute la maison' },
  { key: 'shelves', titleEn: 'Dust frames and shelves', title: 'Dépoussiérer cadres et étagères', durationMinutes: 5, frequencyDays: 15, room: 'Salon' },
  { key: 'lamps', titleEn: 'Dust lamps and lampshades', title: 'Dépoussiérer luminaires et abat-jour', durationMinutes: 5, frequencyDays: 90, room: 'Salon' },
  { key: 'behind-appliances', titleEn: 'Wipe behind small appliances', title: 'Essuyer derrière les petits électroménagers', durationMinutes: 5, frequencyDays: 15, room: 'Cuisine' },
  { key: 'mattress', titleEn: 'Flip and air the mattress', title: 'Retourner et aérer le matelas', durationMinutes: 5, frequencyDays: 90, room: 'Chambre parentale' },
  { key: 'under-bed', titleEn: 'Vacuum under the bed', title: 'Aspirer sous le lit', durationMinutes: 10, frequencyDays: 30, room: 'Chambre parentale' },
  { key: 'window-rails', titleEn: 'Clean the window tracks', title: 'Nettoyer les rails de fenêtres', durationMinutes: 10, frequencyDays: 90, room: 'Toute la maison' },
  { key: 'fridge-sort', titleEn: 'Sort the fridge, toss expired food', title: 'Trier le frigo et jeter les périmés', durationMinutes: 10, frequencyDays: 7, room: 'Cuisine' },
];

const BY_TITLE = new Map(STARTER_CATALOG.flatMap((c) => [[c.title, c] as const, [c.titleEn, c] as const]));

/**
 * Retrouve une tâche du catalogue par son titre enregistré, FR ou EN.
 * Modifier un titre du catalogue casse ce lien pour les foyers qui l'ont déjà activé.
 */
export function findCatalogTask(title: string): CatalogTask | undefined {
  return BY_TITLE.get(title);
}
