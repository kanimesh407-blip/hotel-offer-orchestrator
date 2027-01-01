export type Supplier = 'A' | 'B';
export interface Listing {
  hotelId: string;
  city: string;
  name: string;
  price: number;
  commissionPct: number;
}
export type Offer = Pick<Listing, 'name' | 'price' | 'commissionPct'> & {
  supplier: 'Supplier A' | 'Supplier B';
};
export type Search = { city: string; minPrice?: number; maxPrice?: number };
export const queue = 'hotel-offers-v1';

export const normalize = (s: string) =>
  s.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();

export function parseQuery(query: Record<string, unknown>): Search {
  if (typeof query.city !== 'string') throw new Error('city is required');
  const city = normalize(query.city);
  if (!/^[\p{L}][\p{L}\p{M} '.-]{0,79}$/u.test(city)) throw new Error('Invalid city');
  function price(input: unknown) {
    if (input === undefined) return undefined;
    if (typeof input !== 'string' || !/^\d{1,10}(\.\d{1,2})?$/.test(input)) {
      throw new Error('Prices must be non-negative decimal numbers (up to two decimal places)');
    }
    return Number(input);
  }
  const minPrice = price(query.minPrice);
  const maxPrice = price(query.maxPrice);
  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice)
    throw new Error('minPrice must be at most maxPrice');
  return { city, minPrice, maxPrice };
}

export function listings(data: unknown, city: string): Listing[] {
  if (
    !Array.isArray(data) ||
    !data.every(
      (h) =>
        h &&
        typeof h.hotelId === 'string' &&
        typeof h.name === 'string' &&
        normalize(h.name) &&
        typeof h.city === 'string' &&
        normalize(h.city) === city &&
        Number.isFinite(h.price) &&
        h.price >= 0 &&
        Number.isFinite(h.commissionPct) &&
        h.commissionPct >= 0 &&
        h.commissionPct <= 100,
    )
  ) {
    throw new Error('Invalid supplier data');
  }
  return data;
}

// The order is fixed even when B finishes first. Equal prices retain A.
export function cheapest(a: Listing[], b: Listing[]): Offer[] {
  const winners = new Map<string, Offer>();
  for (const [supplier, rows] of [
    ['Supplier A', a],
    ['Supplier B', b],
  ] as const) {
    for (const { name, price, commissionPct } of rows) {
      const key = normalize(name);
      const current = winners.get(key);
      if (!current || price < current.price) {
        winners.set(key, { name: name.trim(), price, supplier, commissionPct });
      }
    }
  }
  return [...winners.values()];
}
