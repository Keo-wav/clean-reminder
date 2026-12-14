const DAY_MS = 86_400_000;

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function lastDoneLabel(iso: string | null, now = new Date()): string {
  if (!iso) return 'Jamais fait';
  const days = Math.round((startOfDay(now) - startOfDay(new Date(iso))) / DAY_MS);
  if (days <= 0) return "Fait aujourd'hui";
  if (days === 1) return 'Fait hier';
  return `Fait il y a ${days} jours`;
}

export function frequencyLabel(days: number): string {
  switch (days) {
    case 7:
      return 'Chaque semaine';
    case 15:
      return 'Toutes les 2 semaines';
    case 30:
      return 'Chaque mois';
    case 90:
      return 'Chaque trimestre';
    default:
      return `Tous les ${days} jours`;
  }
}

export function formatTime(d: Date): string {
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}
