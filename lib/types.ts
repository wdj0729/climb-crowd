export type Source = 'somoim' | 'daangn';

export interface RawGroup {
  source: Source;
  externalId: string;
  name: string;
  url: string;
}

export interface RawMeetup {
  source: Source;
  externalId: string;
  groupExternalId: string;
  title: string;
  startsAt: Date;
  participants: number;
  capacity: number | null;
  placeText: string | null;
  placeLat: number | null;
  placeLon: number | null;
  url: string;
}

/** Sent from the API to the browser as JSON. */
export interface WeekMeetup {
  id: string;
  source: Source;
  gymId: string;
  title: string;
  groupName: string;
  startsAt: string;
  participants: number;
  capacity: number | null;
  url: string;
}

/** What a normal week looks like, from the meetups stored over the past weeks. */
export interface UsualPattern {
  /** How many days of each weekday (0 = Sunday) were observed. */
  days: number[];
  /** Per gym: [weekday, start minute of the day, participants summed over the observed days]. */
  slots: Record<string, [number, number, number][]>;
}

export interface WeekResponse {
  days: string[];
  lastScrapeAt: string | null;
  meetups: WeekMeetup[];
  /** Missing in responses cached before this field existed. */
  usual?: UsualPattern;
}
