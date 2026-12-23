import { GYMS } from './gyms/seed';

/** Address that opens a gym's day on the map. Holds nothing about the person sharing it. */
export function gymPath(gymId: string, day: string): string {
  return `/?${new URLSearchParams({ gym: gymId, day })}`;
}

export function readGymLink(search: string): { gymId: string; day: string | null } | null {
  const params = new URLSearchParams(search);
  const gymId = params.get('gym');
  if (!gymId || !GYMS.some((g) => g.id === gymId)) return null;
  const day = params.get('day');
  return { gymId, day: day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null };
}
