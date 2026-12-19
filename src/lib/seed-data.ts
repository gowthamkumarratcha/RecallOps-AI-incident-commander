import type { MemoryItemInput } from "@vectorize-io/hindsight-client";

export interface OutagePreset {
  id: string;
  title: string;
  summary: string;
  service: string;
  severity: string;
  recentCommit: string;
  errorLog: string;
}

export const OUTAGE_PRESETS: OutagePreset[] = [
  {
    id: "checkout-pgbouncer-502",
    title: "Checkout 502 & PgBouncer Pool Exhaustion",
    summary:
      "502 Bad Gateway spike on checkout-api after schema migration 20261217_add_coupon_idx.",
    service: "checkout-api",
    severity: "SEV-1",
    recentCommit: "d8e21a",
    errorLog: [
      "2026-12-18T00:41:12Z ERROR [checkout-api] POST /v2/checkout/confirm -> 502 Bad Gateway (upstream timeout 5002ms)",
      "2026-12-18T00:41:13Z FATAL: 53300 remaining connection slots are reserved for non-replication superuser connections",
      "2026-12-18T00:41:14Z WARN [pgbouncer] pooler checkout_prod_rw wait_time=4890ms cl_waiting=148 sv_active=40/40",
      "2026-12-18T00:41:15Z INFO [migrator] recent DDL applied: 20261217_add_coupon_idx (CREATE INDEX CONCURRENTLY ON orders_coupons)",
      "2026-12-18T00:41:16Z ERROR [checkout-api] PrismaClientKnownRequestError: Timed out fetching a new connection from the connection pool",
    ].join("\n"),
  },
  {
    id: "auth-jwks-401",
    title: "Auth 401 Spike After Key Rotation",
    summary:
      "Mass 401 Unauthorized responses on auth-jwt-svc immediately following quarterly key rotation.",
    service: "auth-jwt-svc",
    severity: "SEV-1",
    recentCommit: "7c9b04",
    errorLog: [
      "2026-12-18T00:44:01Z ERROR [auth-jwt-svc] GET /v1/session/verify -> 401 Unauthorized (error_rate=64.2%)",
      "2026-12-18T00:44:02Z ERROR [jwt-verifier] JsonWebTokenError: invalid signature / kid=key-2026-q4 not found in JWKS cache",
      "2026-12-18T00:44:03Z WARN [jwks-client] cache hit key=jwks:public_keys:v2 ttl_remaining=3184s active_kids=[key-2026-q3]",
      "2026-12-18T00:44:05Z ERROR [edge-gateway] upstream auth-jwt-svc rejected bearer token for checkout-api and mobile-bff",
    ].join("\n"),
  },
  {
    id: "cart-redis-oom",
    title: "Cart Worker Redis OOM & Hotkey Stall",
    summary:
      "Flash-sale inventory hotkey exhausting Redis maxmemory and stalling cart-worker queues.",
    service: "cart-worker",
    severity: "SEV-2",
    recentCommit: "3f11c8",
    errorLog: [
      "2026-12-18T00:47:19Z ERROR [cart-worker] ReplyError: OOM command not allowed when used memory > 'maxmemory' on key promo:flash:inventory",
      "2026-12-18T00:47:20Z WARN [redis-cluster] used_memory_human=8.00G maxmemory_human=8.00G evicted_keys=0 policy=noeviction",
      "2026-12-18T00:47:21Z WARN [cart-worker] consumer_lag=48290 queue=cart.reserve.v2 hotkey=promo:flash:inventory ops_per_sec=92400",
      "2026-12-18T00:47:22Z ERROR [cart-worker] Failed to write reservation hash for sku=FLASH-9921; retrying in 250ms",
    ].join("\n"),
  },
];

function daysAgoIso(daysAgo: number, hourOffset = 14): string {
  const date = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  date.setUTCHours(hourOffset, 15, 0, 0);
  return date.toISOString();
}

export const DAY14_INCIDENTS: MemoryItemInput[] = [
  {
    document_id: "INC-104",
    timestamp: daysAgoIso(12, 9),
    context: "postmortem:auth-jwt-svc",
    tags: ["service:auth-jwt-svc", "severity:SEV-1", "outcome:worked"],
    metadata: {
      incident_id: "INC-104",
      service: "auth-jwt-svc",
      severity: "SEV-1",
      commit: "61a4f2",
      outcome: "worked",
    },
    content: [
      "[INC-104] Service: auth-jwt-svc | Severity: SEV-1 | Commit: 61a4f2",
      "Symptom: 401 Unauthorized spike with JsonWebTokenError: invalid signature / kid=key-2026-q3 not found in JWKS cache.",
      "Root Cause: Quarterly KMS key rotation published a new kid while auth-jwt-svc continued serving stale keys from Redis key jwks:public_keys:v2 (1-hour TTL).",
      "FAILED ATTEMPT: Rolling back auth-jwt-svc deployment took 6 minutes and did NOT fix the 401s because Redis still cached the stale JWKS payload.",
      "VERIFIED FIX: Run `redis-cli DEL jwks:public_keys:v2` and verify new kid with `curl -s https://auth-jwt-svc.internal/.well-known/jwks.json | jq '.keys[].kid'`.",
    ].join(" "),
  },
  {
    document_id: "INC-107",
    timestamp: daysAgoIso(9, 18),
    context: "postmortem:checkout-api",
    tags: ["service:checkout-api", "severity:SEV-1", "outcome:worked"],
    metadata: {
      incident_id: "INC-107",
      service: "checkout-api",
      severity: "SEV-1",
      commit: "b29c11",
      outcome: "worked",
    },
    content: [
      "[INC-107] Service: checkout-api | Severity: SEV-1 | Commit: b29c11",
      "Symptom: 502 Bad Gateway with FATAL: 53300 remaining connection slots are reserved immediately after online Prisma index migration.",
      "Root Cause: Concurrent index creation held ShareUpdateExclusiveLock and pinned long-lived sessions, saturating PgBouncer default_pool_size=40.",
      "FAILED ATTEMPT: Restarting checkout-api pods during peak traffic caused a thundering-herd reconnect storm and triggered a 14-minute cascade outage.",
      "VERIFIED FIX: Run `psql -p 6432 pgbouncer -c 'RECONNECT;'` and `psql -p 6432 pgbouncer -c 'SET default_pool_size = 80;'` without restarting pods.",
    ].join(" "),
  },
  {
    document_id: "INC-110",
    timestamp: daysAgoIso(6, 20),
    context: "postmortem:cart-worker",
    tags: ["service:cart-worker", "severity:SEV-2", "outcome:worked"],
    metadata: {
      incident_id: "INC-110",
      service: "cart-worker",
      severity: "SEV-2",
      commit: "9e44d0",
      outcome: "worked",
    },
    content: [
      "[INC-110] Service: cart-worker | Severity: SEV-2 | Commit: 9e44d0",
      "Symptom: OOM command not allowed when used memory > 'maxmemory' on Redis key promo:flash:inventory during flash sale.",
      "Root Cause: Unbounded per-SKU audit hashes plus 90k/s polling on promo:flash:inventory filled Redis 8GB maxmemory (noeviction policy).",
      "FAILED ATTEMPT: Scaling cart-worker HPA from 12 to 36 replicas doubled hotkey read/write contention and worsened Redis OOM stalls.",
      "VERIFIED FIX: Enable `kubectl set env deployment/cart-worker FF_CART_L1_CACHE=true` and reclaim fragmented pages with `redis-cli MEMORY PURGE`.",
    ].join(" "),
  },
  {
    document_id: "INC-112",
    timestamp: daysAgoIso(4, 11),
    context: "postmortem:auth-jwt-svc",
    tags: ["service:auth-jwt-svc", "severity:SEV-1", "outcome:worked"],
    metadata: {
      incident_id: "INC-112",
      service: "auth-jwt-svc",
      severity: "SEV-1",
      commit: "2d08e9",
      outcome: "worked",
    },
    content: [
      "[INC-112] Service: auth-jwt-svc | Severity: SEV-1 | Commit: 2d08e9",
      "Symptom: 401 errors across checkout-api and mobile-bff after emergency signing key rotation.",
      "Root Cause: Shared Redis cache key jwks:public_keys:v2 pinned old public key metadata after KMS rotation.",
      "FAILED ATTEMPT: Restarting edge-gateway pods cleared in-memory caches only partially while Redis still returned the old JWKS JSON.",
      "VERIFIED FIX: Immediately execute `redis-cli DEL jwks:public_keys:v2` followed by `kubectl rollout restart deployment/auth-jwt-svc` only if local L1 cache persists.",
    ].join(" "),
  },
  {
    document_id: "INC-114",
    timestamp: daysAgoIso(2, 16),
    context: "postmortem:checkout-api",
    tags: ["service:checkout-api", "severity:SEV-1", "outcome:worked"],
    metadata: {
      incident_id: "INC-114",
      service: "checkout-api",
      severity: "SEV-1",
      commit: "c41a08",
      outcome: "worked",
    },
    content: [
      "[INC-114] Service: checkout-api | Severity: SEV-1 | Commit: c41a08",
      "Symptom: 502 Bad Gateway and Prisma connection pool timeouts 12 minutes after Alembic/Prisma migration.",
      "Root Cause: DDL migration bumped idle-in-transaction connections while PgBouncer max_client_conn stayed at 200.",
      "FAILED ATTEMPT: Terminating primary PostgreSQL connections abruptly triggered automated failover and 9 minutes of read-only downtime.",
      "VERIFIED FIX: Inspect pools via `psql -p 6432 pgbouncer -c 'SHOW POOLS;'`, raise pool limits, and run `psql -p 6432 pgbouncer -c 'RECONNECT;'`.",
    ].join(" "),
  },
];

const EXTRA_DAY30_INCIDENTS: MemoryItemInput[] = [
  {
    document_id: "INC-101",
    timestamp: daysAgoIso(29, 8),
    context: "postmortem:checkout-api",
    tags: ["service:checkout-api", "severity:SEV-1", "guardrail"],
    metadata: {
      incident_id: "INC-101",
      service: "checkout-api",
      severity: "SEV-1",
      commit: "1a77e3",
      outcome: "failed",
    },
    content: [
      "[INC-101] Service: checkout-api | Severity: SEV-1 | Commit: 1a77e3",
      "Symptom: PgBouncer FATAL 53300 connection slots reserved during Black Friday rehearsal.",
      "FAILED ATTEMPT & GUARDRAIL: NEVER restart primary PostgreSQL or checkout-api pods during peak traffic — pod restarts previously caused a 14-minute cascade outage; instead run `psql -p 6432 pgbouncer -c 'RECONNECT;'` and bump `default_pool_size` before migrations.",
    ].join(" "),
  },
  {
    document_id: "INC-102",
    timestamp: daysAgoIso(27, 13),
    context: "pattern:checkout-api",
    tags: ["service:checkout-api", "pattern:migration", "guardrail"],
    metadata: {
      incident_id: "INC-102",
      service: "checkout-api",
      severity: "SEV-1",
      commit: "48b2c1",
      outcome: "worked",
    },
    content: [
      "[INC-102] Service: checkout-api | Pattern Analysis | Commit: 48b2c1",
      "CROSS-INCIDENT PATTERN: 3 of the last 4 checkout-api SEV-1 outages happened within 20 minutes of running an online Alembic/Prisma index migration without temporarily raising PgBouncer `max_client_conn`.",
      "VERIFIED PRE-FLIGHT & RECOVERY: Check `SHOW POOLS;` on port 6432, raise `max_client_conn=600` and `default_pool_size=80`, and run `psql -p 6432 pgbouncer -c 'RECONNECT;'` if `cl_waiting > 50`.",
    ].join(" "),
  },
  {
    document_id: "INC-103",
    timestamp: daysAgoIso(25, 19),
    context: "guardrail:auth-jwt-svc",
    tags: ["service:auth-jwt-svc", "guardrail"],
    metadata: {
      incident_id: "INC-103",
      service: "auth-jwt-svc",
      severity: "SEV-1",
      commit: "5f12a0",
      outcome: "worked",
    },
    content: [
      "[INC-103] Service: auth-jwt-svc | SRE Safety Guardrail | Commit: 5f12a0",
      "GUARDRAIL: For `auth-jwt-svc` JWKS mismatch, NEVER roll back the deployment first — run `redis-cli DEL jwks:public_keys:v2` to force an immediate JWKS cache refresh (verified in INC-104 and INC-112).",
      "VERIFY: Confirm 401 rate drops within 15 seconds via `kubectl logs -l app=auth-jwt-svc --tail=50 | grep -c 401`.",
    ].join(" "),
  },
  {
    document_id: "INC-105",
    timestamp: daysAgoIso(24, 15),
    context: "guardrail:cart-worker",
    tags: ["service:cart-worker", "guardrail"],
    metadata: {
      incident_id: "INC-105",
      service: "cart-worker",
      severity: "SEV-2",
      commit: "8c31d4",
      outcome: "worked",
    },
    content: [
      "[INC-105] Service: cart-worker | SRE Safety Guardrail | Commit: 8c31d4",
      "GUARDRAIL: For `cart-worker` Redis OOM on `promo:flash:*`, enable local L1 TTL cache flag `FF_CART_L1_CACHE=true` and run `redis-cli MEMORY PURGE` rather than scaling worker replicas, which worsens hotkey contention.",
      "VERIFY: Run `redis-cli INFO memory | grep used_memory_human` and `redis-cli --hotkeys` after enabling `FF_CART_L1_CACHE=true`.",
    ].join(" "),
  },
  {
    document_id: "INC-106",
    timestamp: daysAgoIso(22, 10),
    context: "postmortem:payments-webhook",
    tags: ["service:payments-webhook", "severity:SEV-2", "outcome:worked"],
    metadata: {
      incident_id: "INC-106",
      service: "payments-webhook",
      severity: "SEV-2",
      commit: "a19d02",
      outcome: "worked",
    },
    content: [
      "[INC-106] Service: payments-webhook | Severity: SEV-2 | Commit: a19d02",
      "Symptom: Stripe webhook signature verification 400 errors after secret rotation.",
      "FAILED ATTEMPT: Restarting ingress controllers dropped in-flight retries.",
      "VERIFIED FIX: Add dual-secret fallback `STRIPE_WEBHOOK_SECRET_PREV` via `kubectl set env deployment/payments-webhook` for 24h.",
    ].join(" "),
  },
  {
    document_id: "INC-108",
    timestamp: daysAgoIso(20, 7),
    context: "postmortem:checkout-api",
    tags: ["service:checkout-api", "severity:SEV-2", "outcome:worked"],
    metadata: {
      incident_id: "INC-108",
      service: "checkout-api",
      severity: "SEV-2",
      commit: "e30f9a",
      outcome: "worked",
    },
    content: [
      "[INC-108] Service: checkout-api | Severity: SEV-2 | Commit: e30f9a",
      "Symptom: Elevated p99 latency (3.8s) and intermittent 502s during nightly catalog sync.",
      "Root Cause: Unindexed `coupon_code` lookup combined with `statement_timeout=0` left 25 queries stuck in PostgreSQL.",
      "VERIFIED FIX: Enforce `SET statement_timeout = '4000ms'` on the PgBouncer app role and cancel long blockers with `SELECT pg_terminate_backend(pid)` only for idle-in-transaction > 30s.",
    ].join(" "),
  },
  {
    document_id: "INC-109",
    timestamp: daysAgoIso(19, 22),
    context: "postmortem:edge-gateway",
    tags: ["service:edge-gateway", "severity:SEV-1", "outcome:worked"],
    metadata: {
      incident_id: "INC-109",
      service: "edge-gateway",
      severity: "SEV-1",
      commit: "f77b12",
      outcome: "worked",
    },
    content: [
      "[INC-109] Service: edge-gateway | Severity: SEV-1 | Commit: f77b12",
      "Symptom: Envoy 503 upstream connect error after auth-jwt-svc endpoint slice update.",
      "Root Cause: CoreDNS negative caching (30s) held stale headless service A records.",
      "VERIFIED FIX: Flush CoreDNS cache (`kubectl rollout restart deployment/coredns -n kube-system`) and verify endpoint readiness before draining Envoy.",
    ].join(" "),
  },
  {
    document_id: "INC-111",
    timestamp: daysAgoIso(17, 14),
    context: "postmortem:cart-worker",
    tags: ["service:cart-worker", "severity:SEV-2", "outcome:worked"],
    metadata: {
      incident_id: "INC-111",
      service: "cart-worker",
      severity: "SEV-2",
      commit: "4c8e15",
      outcome: "worked",
    },
    content: [
      "[INC-111] Service: cart-worker | Severity: SEV-2 | Commit: 4c8e15",
      "Symptom: Redis memory creeping to 98% on keys matching `promo:flash:*` with no TTL.",
      "Root Cause: Promo reservation audit keys were written via SET without EX expiration.",
      "FAILED ATTEMPT: Running `KEYS promo:flash:*` in production froze the single-threaded Redis event loop for 4.2 seconds.",
      "VERIFIED FIX: Use `redis-cli --scan --pattern 'promo:flash:audit:*'` with batched UNLINK and enable `FF_CART_L1_CACHE=true`.",
    ].join(" "),
  },
  {
    document_id: "INC-113",
    timestamp: daysAgoIso(16, 17),
    context: "postmortem:inventory-sync",
    tags: ["service:inventory-sync", "severity:SEV-3", "outcome:worked"],
    metadata: {
      incident_id: "INC-113",
      service: "inventory-sync",
      severity: "SEV-3",
      commit: "92d1c4",
      outcome: "worked",
    },
    content: [
      "[INC-113] Service: inventory-sync | Severity: SEV-3 | Commit: 92d1c4",
      "Symptom: Kafka consumer group rebalance loop on topic `inventory.updated`.",
      "Root Cause: Batch size increased to 500 exceeded `max.poll.interval.ms=300000` during DB lock contention.",
      "VERIFIED FIX: Reduce `KAFKA_MAX_POLL_RECORDS=100` and pause downstream enrichment flag until lag drains below 5,000.",
    ].join(" "),
  },
  {
    document_id: "INC-115",
    timestamp: daysAgoIso(15, 12),
    context: "postmortem:checkout-api",
    tags: ["service:checkout-api", "severity:SEV-1", "outcome:worked"],
    metadata: {
      incident_id: "INC-115",
      service: "checkout-api",
      severity: "SEV-1",
      commit: "0b91f3",
      outcome: "worked",
    },
    content: [
      "[INC-115] Service: checkout-api | Severity: SEV-1 | Commit: 0b91f3",
      "Symptom: 502 Bad Gateway with `FATAL: 53300 remaining connection slots are reserved` while `pgbouncer` showed 180 `cl_waiting`.",
      "Root Cause: `checkout-api` migration script opened direct Postgres connections bypassing PgBouncer port 6432 while app pods also held max connections.",
      "VERIFIED FIX: Kill only the rogue migration session (`pg_terminate_backend`), run `psql -p 6432 pgbouncer -c 'RECONNECT;'`, and verify `SHOW POOLS;` returns `cl_waiting = 0`.",
    ].join(" "),
  },
  {
    document_id: "INC-116",
    timestamp: daysAgoIso(13, 19),
    context: "postmortem:auth-jwt-svc",
    tags: ["service:auth-jwt-svc", "severity:SEV-2", "outcome:worked"],
    metadata: {
      incident_id: "INC-116",
      service: "auth-jwt-svc",
      severity: "SEV-2",
      commit: "3e55b7",
      outcome: "worked",
    },
    content: [
      "[INC-116] Service: auth-jwt-svc | Severity: SEV-2 | Commit: 3e55b7",
      "Symptom: Intermittent 401 token failures on multi-region edge nodes after rotation.",
      "Root Cause: Asymmetric clock skew (45s) plus cached `jwks:public_keys:v2` prevented immediate acceptance of newly minted tokens.",
      "VERIFIED FIX: Delete `jwks:public_keys:v2` in Redis and keep `JWT_CLOCK_TOLERANCE_SEC=60` enabled.",
    ].join(" "),
  },
  {
    document_id: "INC-117",
    timestamp: daysAgoIso(10, 21),
    context: "postmortem:search-indexer",
    tags: ["service:search-indexer", "severity:SEV-2", "outcome:worked"],
    metadata: {
      incident_id: "INC-117",
      service: "search-indexer",
      severity: "SEV-2",
      commit: "77a2e8",
      outcome: "worked",
    },
    content: [
      "[INC-117] Service: search-indexer | Severity: SEV-2 | Commit: 77a2e8",
      "Symptom: OpenSearch bulk queue rejections (429 es_rejected_execution_exception).",
      "FAILED ATTEMPT: Retrying immediately without jitter doubled cluster CPU load.",
      "VERIFIED FIX: Throttle bulk concurrency (`BULK_WORKERS=4`) and enable exponential backoff with full jitter.",
    ].join(" "),
  },
  {
    document_id: "INC-118",
    timestamp: daysAgoIso(8, 15),
    context: "postmortem:cart-worker",
    tags: ["service:cart-worker", "severity:SEV-2", "outcome:worked"],
    metadata: {
      incident_id: "INC-118",
      service: "cart-worker",
      severity: "SEV-2",
      commit: "d14c99",
      outcome: "worked",
    },
    content: [
      "[INC-118] Service: cart-worker | Severity: SEV-2 | Commit: d14c99",
      "Symptom: Redis `maxmemory` OOM during flash promo drop on `promo:flash:inventory`.",
      "Root Cause: 120-byte reservation payloads expanded to 2.4GB jemalloc fragmentation plus repeated hotkey mutations.",
      "VERIFIED FIX: Enable `FF_CART_L1_CACHE=true` (500ms local TTL), run `redis-cli MEMORY PURGE`, and cap retry queue concurrency.",
    ].join(" "),
  },
  {
    document_id: "INC-119",
    timestamp: daysAgoIso(5, 9),
    context: "postmortem:billing-cron",
    tags: ["service:billing-cron", "severity:SEV-3", "outcome:worked"],
    metadata: {
      incident_id: "INC-119",
      service: "billing-cron",
      severity: "SEV-3",
      commit: "88f01a",
      outcome: "worked",
    },
    content: [
      "[INC-119] Service: billing-cron | Severity: SEV-3 | Commit: 88f01a",
      "Symptom: Duplicate invoice dispatch alerts after Kubernetes CronJob overlap.",
      "Root Cause: `concurrencyPolicy` defaulted to `Allow` while slow Postgres vacuum delayed job completion.",
      "VERIFIED FIX: Set `concurrencyPolicy: Forbid` on the CronJob spec and verify idempotency key constraint before re-triggering.",
    ].join(" "),
  },
  {
    document_id: "INC-120",
    timestamp: daysAgoIso(1, 16),
    context: "synthesis:sre-playbook",
    tags: ["service:checkout-api", "service:auth-jwt-svc", "service:cart-worker", "playbook"],
    metadata: {
      incident_id: "INC-120",
      service: "platform-sre",
      severity: "INFO",
      commit: "playbook-v4",
      outcome: "worked",
    },
    content: [
      "[INC-120] Platform SRE Golden Rules (30-Day Synthesis):",
      "1) checkout-api PgBouncer 53300/502: NEVER restart Postgres or checkout-api pods at peak; run `psql -p 6432 pgbouncer -c 'RECONNECT;'` and raise `default_pool_size`/`max_client_conn`.",
      "2) auth-jwt-svc JWKS 401: NEVER roll back first; run `redis-cli DEL jwks:public_keys:v2` to force immediate JWKS refresh (INC-104, INC-112).",
      "3) cart-worker Redis OOM on promo:flash:*: NEVER scale worker replicas; enable `FF_CART_L1_CACHE=true` and run `redis-cli MEMORY PURGE` (INC-110, INC-118).",
    ].join(" "),
  },
];

export const DAY30_INCIDENTS: MemoryItemInput[] = [
  ...DAY14_INCIDENTS,
  ...EXTRA_DAY30_INCIDENTS,
];
