import { ApplicationFailure, log, proxyActivities, workflowInfo } from '@temporalio/workflow';
import type { Activities } from './activities';
import { cheapest, Search } from './domain';

const { fetchSupplier, saveAndQuery } = proxyActivities<Activities>({
  startToCloseTimeout: '3 seconds',
  scheduleToCloseTimeout: '8 seconds',
  retry: { maximumAttempts: 2, initialInterval: '250 milliseconds' },
});

export async function searchHotels(query: Search) {
  const [a, b] = await Promise.allSettled([
    fetchSupplier('A', query.city),
    fetchSupplier('B', query.city),
  ]);
  if (a.status === 'rejected' && b.status === 'rejected') {
    log.error('Both suppliers failed', { city: query.city });
    throw ApplicationFailure.nonRetryable('Both suppliers failed', 'NoSuppliers');
  }
  const unavailable = a.status === 'rejected' ? 'A' : b.status === 'rejected' ? 'B' : null;
  if (unavailable) log.warn('Returning partial inventory', { unavailable });
  const offers = cheapest(
    a.status === 'fulfilled' ? a.value : [],
    b.status === 'fulfilled' ? b.value : [],
  );
  const rows = await saveAndQuery(workflowInfo().workflowId, offers, query);
  log.info('Offer search complete', {
    city: query.city,
    unique: offers.length,
    returned: rows.length,
  });
  return { rows, unavailable };
}
