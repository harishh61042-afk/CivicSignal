# CivicSignal 2.0 performance report

**Measured:** 29 November 2026
**Environment:** Windows 11, Node.js 24.14.0, local Docker Compose, PostgreSQL/PostGIS 16. Dataset at measurement time: 1 user, 1 complaint, 1 complaint image. Exact hardware model and RAM were not recorded.

## Warm API response samples

Command: `npm run benchmark:api`. The script sends 10 warm-up requests, then 60 sequential requests per endpoint using Node's `fetch` over loopback. It reads each response body and reports nearest-rank percentiles. Values include local HTTP and response-body time; there was no concurrent load.

| Endpoint | Samples | p50 | p95 | p99 |
| --- | ---: | ---: | ---: | ---: |
| `/api/v1/health` | 60 | 4.16 ms | 6.44 ms | 8.04 ms |
| `/api/v1/analytics/public-transparency` | 60 | 6.25 ms | 10.72 ms | 19.92 ms |

Both sampled routes were below the requested 500 ms API p95 target in this warm, single-user, one-complaint local setup. These numbers do not predict authenticated endpoints, larger datasets, concurrent use or remote hosting. The request path and script are in `scripts/benchmark-api.mjs`.

## Database query plans

Read-only `EXPLAIN (ANALYZE, BUFFERS)` checks were run against the existing database with the production hotspot cluster query and public one-kilometre cell aggregation shape, using one stored complaint:

| Query | Planning time | Execution time | Rows returned | Buffers |
| --- | ---: | ---: | ---: | ---: |
| PostGIS `ST_ClusterDBSCAN` hotspot query | 0.740 ms | 14.315 ms | 0 | 153 shared hits |
| Public aggregate map-cell query | 0.454 ms | 10.031 ms | 0 | 157 shared hits |

Both returned zero groups because the stored report did not meet the configured minimums. PostgreSQL used a sequential scan, appropriate for this one-row dataset. These plans are correctness and local overhead checks, not evidence of scale or index effectiveness at 100, 1,000 or 10,000 reports.

## Production web build

`npm run build` passed. Vite reported:

| Asset | Minified | Gzip |
| --- | ---: | ---: |
| Initial entry JavaScript | 306.78 kB | 97.22 kB |
| Lazy chart chunk | 346.47 kB | 104.49 kB |
| Lazy MapLibre/map view chunk | 1,099.55 kB | 304.66 kB |
| CSS | 149.26 kB | 25.20 kB |

Route modules are lazy-loaded and the map is loaded separately from the public entry view. Vite warns about the large MapLibre chunk and circular Recharts re-exports in administrator and transparency pages. These remain optimization work. The E2E suite measured whole-test duration, not per-route navigation latency, and Lighthouse was not run.

## Target assessment

- **Measured:** warm health and public aggregate API p95 were far under 500 ms for this dataset. The E2E public suite passed, including the small-group transparency state and a 390 px viewport.
- **Not measured:** cold startup, authenticated dashboard latency, search/filter latency, image processing latency under load, model inference latency distribution, memory, concurrent users, mobile device navigation, or module navigation p95.
- **Not representative:** the complaint table has one row, so no database-size curve or supported hotspot/forecast output can be established.
- **Next benchmark:** use a disposable database populated with clearly labeled synthetic rows at 100, 1,000 and 10,000 counts; record fixture generation, hardware and concurrency, then repeat query, API, browser and memory measurements without touching user records.
