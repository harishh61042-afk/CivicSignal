const apiBase = (process.env.CIVICSIGNAL_API_URL ?? 'http://127.0.0.1:3000/api/v1').replace(/\/$/, '');
const sampleCount = Number(process.env.BENCHMARK_SAMPLES ?? 60);
const warmupCount = Number(process.env.BENCHMARK_WARMUPS ?? 10);
const paths = ['/health', '/analytics/public-transparency'];

if (!Number.isInteger(sampleCount) || sampleCount < 10) {
  throw new Error('BENCHMARK_SAMPLES must be an integer of at least 10.');
}

const percentile = (sorted, fraction) => sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)];

for (const path of paths) {
  const url = `${apiBase}${path}`;
  for (let index = 0; index < warmupCount; index += 1) {
    const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    await response.arrayBuffer();
    if (!response.ok) throw new Error(`${path} warmup failed with HTTP ${response.status}`);
  }

  const timings = [];
  for (let index = 0; index < sampleCount; index += 1) {
    const startedAt = performance.now();
    const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    await response.arrayBuffer();
    if (!response.ok) throw new Error(`${path} sample failed with HTTP ${response.status}`);
    timings.push(performance.now() - startedAt);
  }

  timings.sort((left, right) => left - right);
  console.log(`${path} n=${sampleCount} p50=${percentile(timings, 0.50).toFixed(2)}ms p95=${percentile(timings, 0.95).toFixed(2)}ms p99=${percentile(timings, 0.99).toFixed(2)}ms`);
}
