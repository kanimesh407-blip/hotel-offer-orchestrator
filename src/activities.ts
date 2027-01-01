import { log } from '@temporalio/activity';
import { createClient } from 'redis';
import { Supplier, Offer, Search } from './domain';
import { requestListings } from './suppliers';

export function activities(db: ReturnType<typeof createClient>) {
  return {
    async fetchSupplier(id: Supplier, city: string) {
      try {
        const hotels = await requestListings(id, city);
        log.info('Supplier responded', { id, city, count: hotels.length });
        return hotels;
      } catch (err) {
        log.warn('Supplier failed', { id, city, error: String(err) });
        throw err;
      }
    },
    async saveAndQuery(workflowId: string, offers: Offer[], query: Search): Promise<Offer[]> {
      // Each search has a private snapshot. Repeating the activity replaces that snapshot.
      const key = 'hotels:' + workflowId;
      const tx = db.multi().del(key);
      if (offers.length) {
        tx.zAdd(
          key,
          offers.map((row) => ({ score: row.price, value: JSON.stringify(row) })),
        );
        tx.expire(key, 300);
      }
      await tx.exec();
      const rows = await db.zRangeByScore(key, query.minPrice ?? '-inf', query.maxPrice ?? '+inf');
      return rows.map((row) => JSON.parse(row) as Offer);
    },
  };
}
export type Activities = ReturnType<typeof activities>;
