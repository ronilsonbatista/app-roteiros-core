/** Teto do roteiro: no máximo 8 pessoas, contando o dono e os convidados. */
export const TRIP_MAX_PEOPLE = 8;

export function peopleOnTrip(guestCount: number): number {
  return 1 + Math.max(0, guestCount);
}

export function tripIsAtCapacity(guestCount: number): boolean {
  return peopleOnTrip(guestCount) >= TRIP_MAX_PEOPLE;
}
