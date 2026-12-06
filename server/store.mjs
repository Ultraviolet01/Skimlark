// Storage with two kinds of safe write:
//   create(key, value)        -> true only if the key did not exist (used for unique pilot names)
//   update(key, value, etag)  -> true only if nobody changed the key since read() gave that etag
// Redis (Upstash, from the Vercel Marketplace) in production, shared by every function instance; a Map for local runs and tests.

export function memoryStore() {
  const m = new Map(); // key -> { value, etag }
  let n = 0;
  return {
    async read(key) { const e = m.get(key); return e ? { value: structuredClone(e.value), etag: e.etag } : { value: null, etag: null }; },
    async create(key, value) { if (m.has(key)) return false; m.set(key, { value: structuredClone(value), etag: String(++n) }); return true; },
    async update(key, value, etag) {
      const e = m.get(key);
      if (!e || e.etag !== etag) return false;
      m.set(key, { value: structuredClone(value), etag: String(++n) });
      return true;
    },
    async put(key, value) { m.set(key, { value: structuredClone(value), etag: String(++n) }); },
  };
}

// Upstash Redis over its REST API (plain fetch, no package). Vercel's Upstash integration sets
// KV_REST_API_URL + KV_REST_API_TOKEN (or UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN).
// Each key holds {"e": etag, "d": data}; update() swaps it only if the etag still matches, in one Lua script, so it is atomic.
const CAS = `local cur = redis.call('GET', KEYS[1])
if not cur then return 0 end
if cjson.decode(cur)['e'] ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[1], ARGV[2])
return 1`;

export function redisStore({ url, token, prefix = "skimlark:", fetchImpl = fetch } = {}) {
  url = url || process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  token = token || process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error("Redis is not configured: connect Upstash for Redis to the Vercel project (KV_REST_API_URL, KV_REST_API_TOKEN)");
  async function cmd(...args) {
    const res = await fetchImpl(url, { method: "POST", headers: { authorization: "Bearer " + token, "content-type": "application/json" }, body: JSON.stringify(args) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.error) throw new Error("Redis: " + (j.error || "HTTP " + res.status));
    return j.result;
  }
  const k = (key) => prefix + key;
  const wrap = (value) => { const e = crypto.randomUUID(); return { e, text: JSON.stringify({ e, d: value }) }; };
  return {
    async read(key) {
      const raw = await cmd("GET", k(key));
      if (raw == null) return { value: null, etag: null };
      const { e, d } = JSON.parse(raw);
      return { value: d, etag: e };
    },
    async create(key, value) { return (await cmd("SET", k(key), wrap(value).text, "NX")) === "OK"; },
    async update(key, value, etag) { return (await cmd("EVAL", CAS, "1", k(key), String(etag), wrap(value).text)) === 1; },
    async put(key, value) { await cmd("SET", k(key), wrap(value).text); },
  };
}

// Read-modify-write on one key, retrying if someone else wrote in between.
export async function mutate(store, key, fn, fallback) {
  for (let i = 0; i < 8; i++) {
    const { value, etag } = await store.read(key);
    const next = fn(value ?? structuredClone(fallback));
    if (next === undefined) return value; // fn chose not to change anything
    const ok = etag === null ? await store.create(key, next) : await store.update(key, next, etag);
    if (ok) return next;
  }
  throw new Error("Too much contention on " + key);
}
