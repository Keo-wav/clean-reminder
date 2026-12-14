import { NewTask } from './models';

export interface CatalogTask extends NewTask {
  readonly key: string;
}

/** 25 micro-tâches de départ (2 à 10 min). */
export const STARTER_CATALOG: readonly CatalogTask[] = [
  { key: 'kettle', title: 'Détartrer la bouilloire', durationMinutes: 2, frequencyDays: 30, room: 'Cuisine' },
  { key: 'vacuum-filter', title: "Vider le filtre de l'aspirateur", durationMinutes: 2, frequencyDays: 15, room: 'Toute la maison' },
  { key: 'handles', title: 'Nettoyer poignées et interrupteurs', durationMinutes: 2, frequencyDays: 7, room: 'Toute la maison' },
  { key: 'shower-drain', title: 'Nettoyer la bonde de douche', durationMinutes: 5, frequencyDays: 15, room: 'Salle de bain' },
  { key: 'fridge-seal', title: 'Essuyer le joint du frigo', durationMinutes: 5, frequencyDays: 30, room: 'Cuisine' },
  { key: 'vmc', title: 'Dépoussiérer les grilles VMC', durationMinutes: 5, frequencyDays: 90, room: 'Salle de bain' },
  { key: 'hood-filters', title: 'Dégraisser les filtres de la hotte', durationMinutes: 10, frequencyDays: 30, room: 'Cuisine' },
  { key: 'microwave', title: "Nettoyer l'intérieur du micro-ondes", durationMinutes: 10, frequencyDays: 15, room: 'Cuisine' },
  { key: 'remotes', title: 'Désinfecter les télécommandes', durationMinutes: 2, frequencyDays: 15, room: 'Salon' },
  { key: 'mirror', title: 'Faire briller le miroir de la salle de bain', durationMinutes: 2, frequencyDays: 7, room: 'Salle de bain' },
  { key: 'sponge', title: "Changer l'éponge et la lavette", durationMinutes: 2, frequencyDays: 7, room: 'Cuisine' },
  { key: 'toilet', title: 'Désinfecter lunette et chasse d’eau', durationMinutes: 2, frequencyDays: 7, room: 'Salle de bain' },
  { key: 'doormat', title: 'Secouer le tapis de l’entrée', durationMinutes: 2, frequencyDays: 7, room: 'Entrée' },
  { key: 'showerhead', title: 'Mettre le pommeau de douche à tremper (vinaigre)', durationMinutes: 2, frequencyDays: 90, room: 'Salle de bain' },
  { key: 'dishwasher-filter', title: 'Rincer le filtre du lave-vaisselle', durationMinutes: 5, frequencyDays: 30, room: 'Cuisine' },
  { key: 'washer-seal', title: 'Essuyer le joint du hublot du lave-linge', durationMinutes: 5, frequencyDays: 30, room: 'Salle de bain' },
  { key: 'bin', title: 'Laver le fond de la poubelle', durationMinutes: 5, frequencyDays: 15, room: 'Cuisine' },
  { key: 'baseboards', title: 'Dépoussiérer les plinthes d’une pièce', durationMinutes: 5, frequencyDays: 30, room: 'Toute la maison' },
  { key: 'shelves', title: 'Dépoussiérer cadres et étagères', durationMinutes: 5, frequencyDays: 15, room: 'Salon' },
  { key: 'lamps', title: 'Dépoussiérer luminaires et abat-jour', durationMinutes: 5, frequencyDays: 90, room: 'Salon' },
  { key: 'behind-appliances', title: 'Essuyer derrière les petits électroménagers', durationMinutes: 5, frequencyDays: 15, room: 'Cuisine' },
  { key: 'mattress', title: 'Retourner et aérer le matelas', durationMinutes: 5, frequencyDays: 90, room: 'Chambre' },
  { key: 'under-bed', title: 'Aspirer sous le lit', durationMinutes: 10, frequencyDays: 30, room: 'Chambre' },
  { key: 'window-rails', title: 'Nettoyer les rails de fenêtres', durationMinutes: 10, frequencyDays: 90, room: 'Toute la maison' },
  { key: 'fridge-sort', title: 'Trier le frigo et jeter les périmés', durationMinutes: 10, frequencyDays: 7, room: 'Cuisine' },
];
