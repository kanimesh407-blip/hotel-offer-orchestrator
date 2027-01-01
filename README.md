# Hotel Offer Orchestrator

A TypeScript service for choosing the cheapest listing per hotel. Express serves the search endpoint and two mock suppliers. A separate Temporal worker fans out to both suppliers, merges the results and queries Redis by price.

## Start with Docker Compose

Use Docker with Compose v2. Give the Temporal development server and the worker a few seconds to start.

```sh
docker compose up -d --build --wait
docker compose logs -f worker
```

Once the worker reports RUNNING, stop following logs with Ctrl+C. Try these in another terminal.

```sh
curl 'http://127.0.0.1:3000/health'
curl 'http://127.0.0.1:3000/api/hotels?city=delhi'
curl 'http://127.0.0.1:3000/api/hotels?city=delhi&minPrice=5340&maxPrice=5900'
```

The last call returns the following two offers.

```json
[
  {"name":"Holtin","price":5340,"supplier":"Supplier B","commissionPct":20},
  {"name":"Radison","price":5900,"supplier":"Supplier A","commissionPct":13}
]
```

The unfiltered Delhi list also includes Lodhi Gardens Inn and Ridge House. Mumbai tests a tie. An unknown city returns HTTP 200 with an empty array. Both price limits are optional and inclusive. Missing or repeated city values, malformed amounts and inverted bounds return 400.

## Inspect a search

1. Inspect the response with `curl -i`. The X-Workflow-Id header links to a run in the [Temporal UI](http://127.0.0.1:8233).
2. GET /supplierA/hotels and GET /supplierB/hotels return the mock inventory. Pass a city to scope it. The workflow schedules both HTTP activities before waiting for either. Each has a 1.5 second HTTP timeout and up to two attempts.
3. Names are normalized for case, Unicode and whitespace. The lower price wins. Ties favor A regardless of completion order. Commission travels with the winning offer. Deduplication precedes filtering so a higher losing offer cannot reappear.
4. The worker replaces a per-workflow sorted set in a Redis transaction. The score is the nightly price in INR. A server-side ZRANGEBYSCORE query returns the requested range. Keys expire after five minutes. Empty sets have no Redis key. This isolates concurrent reads and retried writes. Prices are not cached across searches.
5. Inspect the retained unfiltered snapshot with the commands below. Replace SEARCH_ID with the full header value.

```sh
docker compose exec redis redis-cli ZRANGE hotels:SEARCH_ID 0 -1 WITHSCORES
docker compose logs --tail=100 api worker
```

## Verification

For Node commands, use Node 24 and run `npm ci` once. Unit tests run without services. Integration tests expect a running stack, with BASE_URL defaulting to http://127.0.0.1:3000.

```sh
npm test
npm run test:integration
npx --yes newman@6 run HotelOffers.postman_collection.json
```

Alternatively import the collection into Postman and set baseUrl. The collection checks six requests including overlap, an inclusive range, an empty city result, invalid input and a tie.

### Exercise outages

The following examples use a POSIX shell. Wait for /health after each restart. The endpoint probes supplier reachability, not worker readiness.

```sh
SUPPLIER_B_DOWN=1 docker compose up -d api
curl -i 'http://127.0.0.1:3000/health'
SCENARIO=partial npm run test:integration
SUPPLIER_A_DOWN=1 SUPPLIER_B_DOWN=1 docker compose up -d api
SCENARIO=outage npm run test:integration
docker compose up -d api
```

One failed supplier yields the available inventory and X-Unavailable-Supplier. The health status becomes degraded. Two failures return 503. If the workflow or Redis fails, the API returns 503 with a workflow ID. Search execution is bounded to 22 seconds.

## Run without containers

Use Node 24, Redis 7 and Temporal CLI 1.4.1. Run `npm ci && npm run build`. Start each process in its own terminal in the project directory.

```sh
redis-server
temporal server start-dev
npm start
npm run worker
```

Defaults are TEMPORAL_ADDRESS=127.0.0.1:7233, REDIS_URL=redis://127.0.0.1:6379, PORT=3000 and SUPPLIER_BASE_URL=http://127.0.0.1:3000. If the port changes, update SUPPLIER_BASE_URL for both processes.

## Deployment

For a single-host demo, copy the repository to a Linux VM with Docker and run the Compose startup command. Ports bind to loopback. Use SSH forwarding for private review or put an authenticated TLS reverse proxy in front of the API. Keep Redis and Temporal private. HTTP_PORT changes the API host port. Use `docker compose down -v` to remove the demo.

The bundled Temporal server is ephemeral. For production use a durable Temporal service, authenticated Redis with TLS, persistent observability and separate supplier adapters. Real hotel matching needs stable property identifiers and currency and tax normalization. Matching by name is specific to this exercise.
