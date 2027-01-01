import express from 'express';
import { randomUUID } from 'node:crypto';
import { Client, Connection } from '@temporalio/client';
import type { searchHotels } from './workflows';
import { queue, parseQuery } from './domain';
import { catalog, requestListings } from './suppliers';

async function main() {
  const connection = await Connection.connect({
    address: process.env.TEMPORAL_ADDRESS || '127.0.0.1:7233',
  });
  const client = new Client({ connection });
  const app = express();
  app.disable('x-powered-by');
  for (const id of ['A', 'B'] as const) {
    app.get('/supplier' + id + '/hotels', (req, res) => {
      if (process.env['SUPPLIER_' + id + '_DOWN'] === '1') {
        res.status(503).json({ error: 'Supplier offline' });
        return;
      }
      try {
        const city =
          req.query.city === undefined ? null : parseQuery({ city: req.query.city }).city;
        res.json(catalog[id].filter((h) => city === null || h.city === city));
      } catch {
        res.status(400).json({ error: 'Invalid city' });
      }
    });
  }
  app.get('/health', async (_req, res) => {
    const [A, B] = await Promise.all(
      ['A', 'B'].map(async (id) => {
        try {
          await requestListings(id as 'A' | 'B', 'delhi');
          return 'up';
        } catch {
          return 'down';
        }
      }),
    );
    const status = A === 'up' && B === 'up' ? 'ok' : A === B ? 'unavailable' : 'degraded';
    res.status(status === 'unavailable' ? 503 : 200).json({ status, suppliers: { A, B } });
  });
  app.get('/api/hotels', async (req, res) => {
    let query;
    try {
      query = parseQuery(req.query);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
      return;
    }
    const workflowId = 'search-' + randomUUID();
    res.set('X-Workflow-Id', workflowId);
    try {
      const { rows, unavailable } = await client.workflow.execute<typeof searchHotels>(
        'searchHotels',
        {
          taskQueue: queue,
          workflowId,
          args: [query],
          workflowExecutionTimeout: '22 seconds',
        },
      );
      if (unavailable) res.set('X-Unavailable-Supplier', unavailable);
      res.json(rows);
    } catch (err) {
      console.error('Search failed', workflowId, err);
      res.status(503).json({ error: 'Hotel search temporarily unavailable', workflowId });
    }
  });
  const port = Number(process.env.PORT || 3000);
  const server = app.listen(port, '0.0.0.0', () => console.log('Listening on', port));
  const stop = () =>
    server.close(() => {
      void connection.close();
    });
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
}
main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
