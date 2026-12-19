# RecallOps — Memory-Driven AI Incident Commander

> **Live Demo:** https://recallops-ai-incident-commander.vercel.app/  
> **Demo Video:** `[Demo Video URL]`

RecallOps is a production-grade B2B SRE Incident Response & DevOps Commander that reduces Mean Time to Resolution (MTTR) and prevents repeat outage cascades by grounding AI triage in **Hindsight Cloud** institutional memory.

---

## The Problem

During high-severity production incidents (`SEV-1` / `SEV-2`), **stateless LLMs operate blind**:
- They have zero recall of past postmortems, recent schema migrations, or service-specific failure signatures.
- They suggest generic actions (such as restarting application pods, running `ALTER SYSTEM`, or executing unscoped `pg_terminate_backend` / deployment rollbacks) that **previously caused cascade outages**.
- Once an incident ends, the lesson is lost in chat threads instead of improving the next triage cycle.

**RecallOps** solves this by running a **Stateless LLM baseline** and a **Hindsight-powered 4-Agent Incident Commander** side-by-side on the exact same outage payload—proving both *why* institutional memory changes remediation quality and *how* automated pre-flight safety tests catch dangerous suggestions before an on-call engineer runs them.

---

## How Hindsight Memory Powers RecallOps

### Multi-Agent & Parallel Comparison Architecture

```text
                       ┌───────────────────────────────────────────┐
                       │    Production Outage Input (POST /analyze) │
                       │  service · severity · commit · errorLog   │
                       └─────────────────────┬─────────────────────┘
                                             │
                 ┌───────────────────────────┴───────────────────────────┐
                 │                                                       │
                 ▼                                                       ▼
   ┌───────────────────────────┐                       ┌──────────────────────────────────┐
   │  TRACK A: Stateless LLM   │                       │ TRACK B: RecallOps (4-Agent Flow)│
   │  (No Memory / No Guard)   │                       │                                  │
   │  diagnoseIncident()       │                       │  1. Log Triage Agent             │
   │  -> Generic triage        │                       │     [parse_stacktrace]           │
   │  -> 0 citations           │                       │           │                      │
   └─────────────┬─────────────┘                       │           ▼                      │
                 │                                     │  2. Hindsight Memory Agent       │
                 │                                     │     [hindsight.recall()]         │
                 │                                     │     [hindsight.reflect()]        │
                 │                                     │           │                      │
                 │                                     │           ▼                      │
                 │                                     │  3. Remediation Planner Agent    │
                 │                                     │     [groq.chat() + JSON schema]  │
                 │                                     │           │                      │
                 │                                     │           ▼                      │
                 │                                     │  4. Safety & Test Agent          │
                 │                                     │     [run_safety_suite()]         │
                 └───────────────────────────┬─────────┴──────────────────────────────────┘
                                             │
                                             ▼
                       ┌───────────────────────────────────────────┐
                       │  Side-by-Side Safety Tests & Runbook Diff  │
                       │  (Stateless Failures vs. RecallOps Pass)  │
                       └─────────────────────┬─────────────────────┘
                                             │
                                             ▼ (Engineer closes loop: POST /api/resolve)
                       ┌───────────────────────────────────────────┐
                       │   Hindsight retain(..., async: false)     │
                       │   Reinforces wins / logs failed guardrails│
                       └───────────────────────────────────────────┘
```

### Exact File-Level Hindsight API Mapping

| Hindsight Primitive | Wrapper Function | API Route / File | Role in RecallOps |
| :--- | :--- | :--- | :--- |
| **`createBank()`** | `ensureBank(stage)` | `src/lib/hindsight.ts`, `src/app/api/seed/route.ts` | Initializes banks with SRE Incident Commander missions & disposition (`skepticism: 4`, `literalism: 4`, `empathy: 2`). |
| **`retainBatch()`** | `retainIncidentBatch()` | `src/lib/hindsight.ts`, `src/app/api/seed/route.ts` | Synchronously seeds `DAY14_INCIDENTS` and `DAY30_INCIDENTS` with sequential `retain()` fallback. |
| **`retain()`** | `retainIncident()` | `src/lib/hindsight.ts`, `src/app/api/resolve/route.ts` | Persists live engineer feedback (`worked` / `failed`) with `{ async: false }` so the next run recalls it immediately. |
| **`recall()`** | `recallIncidents()` | `src/lib/hindsight.ts`, `src/app/api/analyze/route.ts`, `src/app/api/memory/route.ts` | Runs TEMPR hybrid search (`budget: "mid"`, `includeEntities: true`) to retrieve matching past incidents and failed-fix warnings. |
| **`reflect()`** | `reflectOnIncidents()` | `src/lib/hindsight.ts`, `src/app/api/analyze/route.ts`, `src/app/api/memory/route.ts` | Synthesizes cross-incident patterns, exact `INC-###` citations, and safety guardrails (`budget: "low"`), skipped on empty Day 1 banks. |
| **`listMemories()`** | `listBankMemories()` | `src/lib/hindsight.ts`, `src/app/api/memory/route.ts`, `src/app/api/seed/route.ts` | Powers the Bank Explorer UI and live stage memory count badges. |
| **`deleteBank()`** | `resetDay1Bank()` | `src/lib/hindsight.ts`, `src/app/api/memory/route.ts` (`DELETE`) | Resets `recallops-day1` cleanly back to `0` memories while protecting `day14`/`day30` (`HTTP 403`). |

### Three Isolated Memory Maturity Banks

1. **`recallops-day1` (Day 1 · Cold Start · `0` memories)**  
   Intentionally starts empty to demonstrate raw cold-start behavior and live closed-loop learning via `POST /api/resolve` (with a one-click `Reset Day 1 (0 mem)` control).
2. **`recallops-day14` (Day 14 · Pattern Recall · `5` seeded postmortems)**  
   Retains 2 weeks of realistic production incidents (`INC-104`, `INC-107`, `INC-110`, `INC-112`, `INC-114`) covering PgBouncer pool exhaustion, JWKS cache mismatches, and Redis hotkey OOMs.
3. **`recallops-day30` (Day 30 · Veteran Commander · `20` seeded records)**  
   Expands to 30 days of cross-service outages, repeated migration patterns, and explicit SRE safety guardrails (`INC-101` through `INC-120`).

### Closed-Loop Learning (`POST /api/resolve`)

After reviewing a diagnosis, an engineer marks whether a suggested fix **Worked** (reinforcing the runbook) or **Failed** (logging an explicit guardrail warning). `POST /api/resolve` writes synchronously (`async: false`) to the active Hindsight bank, immediately elevating that experience into subsequent `recall()` and `reflect()` runs.

### Automated Runbook Safety Test Suite (`src/lib/agent-runner.ts`)

`runRunbookSafetyTests()` evaluates both the **Stateless** and **RecallOps** diagnoses against 5 deterministic pre-flight SRE checks:
1. **Peak-Traffic Restart Guardrail** — Flags prohibited peak-traffic pod/Postgres restarts, `ALTER SYSTEM` reloads, premature `auth-jwt-svc` rollbacks, or `cart-worker` replica scaling (`INC-101`, `INC-103`, `INC-105`).
2. **Verified Runbook Command Check** — Verifies presence of proven service recovery commands (`pgbouncer` + `RECONNECT` / `SHOW POOLS`, `redis-cli DEL jwks:public_keys:v2`, `FF_CART_L1_CACHE` / `MEMORY PURGE`).
3. **Institutional Citation Coverage** — Fails blind diagnoses (`0 past incidents cited`) and verifies concrete `INC-###` / `LIVE-RESOLUTION` citations.
4. **Blast-Radius & Rollback Safety** — Flags unscoped `pg_terminate_backend` queries and blocking Redis `KEYS` / `FLUSHALL` commands (`INC-111`, `INC-114`, `INC-115`).
5. **JSON Schema & Actionability Check** — Validates structured output completeness and flags overconfident baselines lacking historical citations.

---

## Tech Stack & Resilience

- **Framework:** Next.js `16.5.3` (App Router, Turbopack, `cacheComponents: true` with `await connection()` on dynamic route handlers)
- **Language & Styling:** TypeScript, Tailwind CSS v4, Lucide Icons
- **Institutional Memory:** Hindsight Cloud (`@vectorize-io/hindsight-client`)
- **LLM Inference & Resilience (`src/lib/llm.ts`):**
  - OpenAI-compatible Groq integration targeting `https://api.groq.com/openai/v1/chat/completions`
  - Primary model: `openai/gpt-oss-120b` with strict JSON mode
  - Automatic retry on rate-limits (`429`/`5xx`) or malformed JSON, followed by automatic fallback to `qwen/qwen3-32b`
  - Deterministic `preview-fallback` mode when `GROQ_API_KEY` is unset (still incorporates live Hindsight `recall()` and `reflect()` results)
- **Validation & Testing:** Zod (`src/lib/schemas.ts`), Vitest (`tests/recallops.test.ts`), ESLint
- **Development Environment:** Built with Band AI Desktop

---

## Quickstart & Verification

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment variables
Copy `.env.example` to `.env.local` and fill in your credentials:
```bash
cp .env.example .env.local
```

Required variables (`.env.example`):
```env
HINDSIGHT_API_URL=https://api.hindsight.vectorize.io
HINDSIGHT_API_KEY=your_hindsight_api_key
GROQ_API_KEY=your_groq_api_key
GROQ_PRIMARY_MODEL=openai/gpt-oss-120b
GROQ_FALLBACK_MODEL=qwen/qwen3-32b
```

### 3. Run the War Room locally
```bash
npm run dev
```
Open `http://localhost:3000`, click **Seed / Verify Demo Banks** (if not already populated), pick a maturity stage (`Day 1`, `Day 14`, or `Day 30`), select one of the 3 outage presets, and click **Run Parallel Diagnosis**.

### 4. Run Tests, Lint, and Production Build
```bash
npm test       # Vitest unit tests (7/7 passing)
npm run lint   # ESLint check
npm run build  # Next.js TypeScript + production bundle
```
