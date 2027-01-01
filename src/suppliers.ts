import { Listing, Supplier, listings } from './domain';

export const catalog: Record<Supplier, Listing[]> = {
  A: [
    { hotelId: 'a1', name: 'Holtin', city: 'delhi', price: 6000, commissionPct: 10 },
    { hotelId: 'a2', name: 'Radison', city: 'delhi', price: 5900, commissionPct: 13 },
    { hotelId: 'a3', name: 'Lodhi Gardens Inn', city: 'delhi', price: 4400, commissionPct: 11 },
    { hotelId: 'a4', name: 'Harbour View', city: 'mumbai', price: 7000, commissionPct: 12 },
  ],
  B: [
    { hotelId: 'b1', name: 'Holtin', city: 'delhi', price: 5340, commissionPct: 20 },
    { hotelId: 'b2', name: 'Radison', city: 'delhi', price: 6300, commissionPct: 14 },
    { hotelId: 'b3', name: 'Ridge House', city: 'delhi', price: 8200, commissionPct: 9 },
    { hotelId: 'b4', name: 'Harbour View', city: 'mumbai', price: 7000, commissionPct: 14 },
  ],
};

export async function requestListings(id: Supplier, city: string) {
  const base = process.env.SUPPLIER_BASE_URL || 'http://127.0.0.1:3000';
  const url = new URL('/supplier' + id + '/hotels', base);
  url.searchParams.set('city', city);
  const res = await fetch(url, { signal: AbortSignal.timeout(1500) });
  if (!res.ok) throw new Error('Supplier ' + id + ' returned HTTP ' + res.status);
  return listings(await res.json(), city);
}
