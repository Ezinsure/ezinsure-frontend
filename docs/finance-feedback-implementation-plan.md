# Finance feedback — implementation plan

Professional, phased plan for livestock/motor finance feedback (Nov 2026).  
Decisions below are locked from product/finance clarification. Build for **scalability** (new remittance formats, rates, portals) without forcing a rewrite of the existing finance ledger.

---

## 0. Locked decisions (summary)

| # | Topic | Decision |
|---|---|---|
| 1 | Plate lookup reminders | SMS to **client + agent**; same templates as expiring-insurance; **finance/admin only** |
| 2 | Payout export | **PREPARED only**; UI shows **all lines** first; export = **one sheet, one row per vet** |
| 3 | SONARWA productions | **New parallel module** + separate nav screen (does not replace ledger yet) |
| 3 | Import money | Finance **manually** enters vet portion, company portion, VAT, total |
| 3 | File vs bank total | **Block** save until entered total **matches** file-derived commission+VAT sum when that sum exists; file may lack totals |
| 3 | Period | Finance selects **month + year** for the upload (not inferred only from rows) |
| 3 | Partials | **Multiple imports** allowed for the same month |
| 3 | Matching | Match commission-request **contract** to SONARWA contract using leading numeric id (`0731904` from `0731904\|BASE\|0000`) |
| 3 | Owed to vets | Import vet portion for month − payouts whose lines belong to that month (via production/effective date) |
| 3 | VAT | VAT is on **combined** commission only |
| 4 | Dup in batch | Same microchip/tag **>1× in batch** → mark **all** duplicates; **block submit** |
| 4 | Dup vs history | Block if chip previously claimed (incl. **pending/in review**) and insurance **&lt; 1 year** old |
| 4 | Renewal | Allowed after expiry / ≥1 year |
| 4 | UX | Highlight issues; vet/user **fixes file and re-uploads**; no silent accept |
| 5 | Verification | **Every line** must be verified before batch advances |

---

## 1. Architecture principles

1. **Parallel domain, shared primitives** — SONARWA production imports live beside the finance ledger (payouts/statements/receipts). Later they can *feed* the ledger; they must not break current livestock finance screens.
2. **Canonical IDs** — Normalize contract keys (`0731904|BASE|0000` → `0731904`) and microchips (trim, case, strip junk) in one shared utility used by import, claims, and verification.
3. **Server is source of truth** — Validation (duplicates, 1-year rule, totals match, line verification gate) is enforced on the API; UI mirrors it for fast feedback.
4. **Append-only audit** — Imports, verification decisions, and remittance totals keep actor + timestamp for finance disputes.
5. **Feature modules stay small** — Prefer `features/sonarwa-productions/`, extend `external-vet-commissions/` and `finance-ledger/payouts/` rather than one mega-feature.
6. **Config over hardcoding** — Commission split defaults (10% / 3.5%) and “policy term = 1 year” are config/constants, even though import amounts are manual.

```
┌─────────────────────┐     ┌──────────────────────────┐
│ SONARWA .xls/.xlsx  │────▶│ SonarwaProductions module│
│ (contract rows)     │     │ period + manual totals   │
└─────────────────────┘     │ + contract rows table    │
                            └────────────┬─────────────┘
                                         │ match on contract key
┌─────────────────────┐     ┌────────────▼─────────────┐
│ Vet commission      │────▶│ Claim validation         │
│ request sheet       │     │ dup / 1yr / optional hint│
└─────────────────────┘     └────────────┬─────────────┘
                                         │ admin verifies every line
                            ┌────────────▼─────────────┐
                            │ Line verification gate   │
                            │ then existing review/pay │
                            └──────────────────────────┘

Finance ledger (existing) ── payouts ──▶ NEW: line preview + vet-level export
Motor plate lookup ────────▶ enrich current/history + reminder actions
```

---

## 2. Workstream A — Plate lookup dossier + reminders

### Goal
Plate search becomes a vehicle dossier: **current cover**, **previous applications**, and **send reminder** (client + agent) for finance/admin.

### Backend
- Extend `GET /getMotorPlateLookup` (or sibling) to return:
  - `currentApplication` (active/issued with latest `insuranceEndAt` ≥ today, else null)
  - `previousApplications[]` (rest, newest first — already sorting separately)
  - policy dates, status, client phone, agent phone/id
- Reminder: reuse **expiring-insurance SMS** paths for **client and agent**; restrict to finance/admin roles.
- Suggested: `POST /sendPlateLookupReminders` `{ applicationId, recipients: ['client','agent'] }` idempotent.

### Frontend
- Redesign plate lookup result:
  - **Current insurance** card (dates, status, parties, Reminder actions)
  - **Previous applications** table/timeline
- Gate reminder buttons: `finance` | `admin` | `super_admin` only.
- Keep date-range search; default sort newest → oldest.

### Acceptance
- Finance/admin can remind both parties with same SMS behaviour as expiring-insurance.
- Agent/other roles can view history but not send reminders (if they have plate lookup).

### Effort
Medium. Depends on existing SMS service reuse.

---

## 3. Workstream B — Payout line preview + vet payment export

### Goal
Before paying, finance sees **every line** in a PREPARED payout; then exports **one Excel/PDF sheet: one row per vet**.

### Frontend (`finance-ledger/payouts`)
- On payout detail (status `PREPARED`):
  1. **Lines panel** — paginated list of lines in the payout (contract, chip if any, vet, amounts, dates). Needs `GET` lines-by-payout (use existing ledger `lines?payoutId=` or add `GET /financeLedger/payouts/:id/lines`).
  2. **Export Excel / Export PDF** — enabled only when `status === 'PREPARED'`.
- Export columns (vet-level): payout number, vet name, phone, district, bank, account, line count, amount (vet commission), prepared at. No company commission on this payment file.

### Backend
- Ensure `listPayoutVets` returns bank fields needed for payment.
- Ensure lines can be listed by `payoutId` (already in ledger query contract).

### Acceptance
- Cannot export PAID/CANCELLED from this action (or hide buttons).
- Export totals match payout `totalAmount`.
- Line preview count matches `lineCount`.

### Effort
Small–medium. Mostly frontend; API likely exists.

---

## 4. Workstream C — SONARWA productions module (parallel “Comnet”)

### Goal
Finance uploads SONARWA’s monthly contract file, selects period, enters money manually, stores contracts, and later sees **how much is still owed to vets** for past months. Commission requests can **hint-match** on contract number; chips stay manually verified.

### 4.1 Domain model (scalable)

**`SonarwaProductionImport`** (header / remittance batch)

| Field | Notes |
|---|---|
| `id`, `module` | `livestock` first |
| `periodYear`, `periodMonth` | Finance-selected (e.g. 2026, 8) |
| `sourceFileName` | |
| `currency` | RWF |
| `vetCommissionAmount` | Manual |
| `companyCommissionAmount` | Manual |
| `vatAmount` | Manual (VAT on combined commission) |
| `totalAmount` | Manual; must equal vet + company + VAT |
| `fileCommissionPlusVatSum` | Computed from rows when present; null if file has no usable total |
| `status` | `DRAFT` \| `POSTED` \| `VOID` |
| `createdAt/By`, `postedAt/By` | Audit |

**`SonarwaProductionContract`** (row)

| Field | Notes |
|---|---|
| `importId`, `periodYear`, `periodMonth` | Denormalize period for queries |
| `transactionDate` | From file |
| `branch`, `contractRaw` | Full `0731904\|BASE\|0000` |
| `contractKey` | Normalized `0731904` (indexed) |
| `isRenewal` | From `RENV` segment; still a normal row |
| `classe`, `clientName`, `clientNo` | |
| `rateOthers`, `netPremium`, `vat`, `commissionDue`, `commissionPlusVat`, `totPremium` | As in file |
| `rowIndex` | Stable within file |

**Indexes:** `(periodYear, periodMonth)`, `contractKey`, `(contractKey, periodYear, periodMonth)`.

### 4.2 Import rules

1. Parse `.xls` / `.xlsx` with column aliases (TRANSACTION DATE, CONTRACT, NET PREMIUM, VAT, COMMISSION DUE, COMMISSION + VAT, …).
2. Skip empty trailing rows; detect footer total row if present (e.g. only commission+VAT filled).
3. Finance selects **month/year**, enters four money fields.
4. Validation before POST:
   - `totalAmount === vet + company + vat`
   - If `fileCommissionPlusVatSum` is known → **must equal** `totalAmount` (block otherwise)
   - If file has **no** total → skip file-sum check; still require internal four-field consistency
5. Partial months: many imports for same `(year, month)` allowed; **owed** sums all POSTED imports for that period.
6. BASE and RENV both stored; transaction date kept for issue/renew timing.

### 4.3 “Still owed to vets”

For period `P` (e.g. Aug 2026):

```
owedVets(P) =
  sum(import.vetCommissionAmount for POSTED imports in P)
  − sum(vetCommission on PAID payout lines whose production/effective month = P)
```

- Production month = line `prodDate` / `effecDate` / policy start (define one canonical field on claim lines + platform lines later).
- Screen: period picker → cards: imported vet portion, already paid to vets, **still owed**, company portion, VAT, SONARWA total.
- Drill-down: contracts in period; claims/payouts attributed to period.

### 4.4 UI (Finance livestock nav)

New group item e.g. **SONARWA productions** (name TBD with finance):

- List imports by period  
- Upload wizard: period → file → preview rows → manual amounts → validate → post  
- Period dashboard: owed / paid / remaining  

### 4.5 Match hint for commission requests

When vet uploads a claim line with contract `C`:

- Normalize to `contractKey`
- Look up POSTED `SonarwaProductionContract` (any period or same production month)
- UI hint: **Found in SONARWA productions (Aug 2026)** / **Not in imported productions yet**
- **Never auto-approve** from this alone (current month claims often precede SONARWA file)

### 4.6 Backend API sketch (camelCase)

- `GET/POST /sonarwaProductions/imports`
- `GET /sonarwaProductions/imports/:id`
- `POST /sonarwaProductions/imports/:id/post`
- `GET /sonarwaProductions/contracts?periodYear&periodMonth&contractKey&page`
- `GET /sonarwaProductions/periodSummary?periodYear&periodMonth`
- `POST /sonarwaProductions/imports/parse` (optional preview without save)

### Acceptance
- August file imports with manual totals; blocked if totals mismatch when file sum exists.
- Second partial file for August adds contracts and adds to vet portion.
- Period summary still-owed decreases when matching vet lines are paid.
- RENV rows stored with transaction date.

### Effort
Large. Own phase; backend + frontend + docs.

---

## 5. Workstream D — Commission request: duplicates, 1-year rule, verify-all gate

### Goal
Fraud/duplicate control on upload; every line verified before the batch moves forward; renewals allowed after expiry.

### 5.1 Normalize microchip/tag

Shared `normalizeMicrochip(value)` — trim, uppercase, remove spaces/dashes; empty → validation error (cannot claim without chip).

### 5.2 Within-batch duplicates

- After parse: group by normalized chip.
- If count > 1 → mark **every** row in the group `DUPLICATE_IN_BATCH`.
- Preview: clear badges + list; **Submit blocked** until file re-uploaded without dups.

### 5.3 Cross-batch / history rule

A chip is **blocked** if there exists a prior claim line where:

- status ∈ pending review, approved, ready, initiated, **paid** (and any other “open or settled” statuses — **exclude** rejected/withdrawn only), **and**
- insurance start/effective (or prior claim’s policy start) is **&lt; 1 year** before today (cattle/pig term).

Renewal **allowed** when prior cover is expired / ≥ 1 year elapsed.

API returns structured conflicts: `{ microchip, reason, conflictingBatchId, conflictingLineId, insuranceEndAt }`.

### 5.4 Submit gate

- Block submit while any row has `DUPLICATE_IN_BATCH`, `ACTIVE_POLICY_CONFLICT`, or server conflict.
- User edits spreadsheet and re-uploads (no “force submit”).

### 5.5 Line verification (admin/finance)

New per-line verification state (orthogonal to SONARWA/admin approve):

| Status | Meaning |
|---|---|
| `UNVERIFIED` | Default on submit |
| `VERIFIED_IN_SONARWA` | Chip/contract confirmed in external SONARWA system |
| `NOT_FOUND` | Not found externally |
| `FRAUD_SUSPECT` | Flagged |
| `WAIVED` | Optional later — **out of scope** unless finance insists; default = no waive |

**Gate:** batch cannot leave “awaiting verification” / cannot proceed to next review stage until **every line** is `VERIFIED_IN_SONARWA` (or product later allows NOT_FOUND path — **default: only VERIFIED counts**).

Confirm with finance if `NOT_FOUND` should hard-block or allow reject-line only. **Plan default:** lines must be `VERIFIED_IN_SONARWA` or **rejected** (removed from payable set); batch advances when no `UNVERIFIED` remain.

UI to make manual work easy:

- Line table: chip, contract, contract-key match hint from productions, verification status
- One-click verify / not found / reject
- Keyboard-friendly queue + copy chip
- Filter: Unverified only
- Progress: `12 / 40 verified`

### 5.6 Backend

- Validate on `createBatch` / `submitBatch`
- `PUT …/lines/:id/verification`
- `GET` batch detail includes verification summary; transition endpoints refuse if unverified lines remain

### Acceptance
- Duplicate chips in one file: all marked, submit blocked.
- Second claim within 1 year on same chip (pending or paid): blocked with explanation.
- After 1 year / expired: allowed.
- Batch cannot move forward with unverified lines.

### Effort
Medium–large (wizard + API + verification UI).

---

## 6. Phased delivery (recommended)

| Phase | Scope | Why first |
|---|---|---|
| **P0** | B — Payout line preview + vet export (PREPARED) | Fast win; no domain risk |
| **P1** | D — In-batch duplicates + submit block | Immediate fraud control |
| **P2** | D — History/1-year conflicts + normalize chip | Completes claim integrity |
| **P3** | D — Line verification gate + admin UX | Matches “every line verified” |
| **P4** | C — SONARWA productions import + period owed dashboard | New module; needs API design |
| **P5** | C — Contract-key hints on claim preview | Depends on P4 data |
| **P6** | A — Plate lookup current/history + reminders | Parallel motor track |

After each phase: commit message for you to apply manually; update API docs for backend.

---

## 7. Backend documentation deliverables

For each phase that needs new APIs, extend or add:

- `docs/backend-sonarwa-productions-api.md` (P4)
- Short addenda for plate-lookup reminders, payout lines, claim validation/verification

Keep camelCase, envelopes, idempotency consistent with finance ledger docs.

---

## 8. Risks & mitigations

| Risk | Mitigation |
|---|---|
| Contract key `0731904` collides across years/products | Always pair match with period / transaction date; show multiple hits |
| File without totals | Allow post if internal four fields consistent; skip file-sum check |
| “Owed” wrong if production date missing on claims | Require `prodDate`/`effecDate` on claim lines; block submit if missing |
| Verification bottleneck | Unverified filter + bulk tools later; don’t waive silently |
| Double-counting partial imports | Sum all POSTED imports in period; show import list on dashboard |
| Ledger vs productions confusion | Separate nav label; glossary tooltip: “SONARWA productions ≠ Solektra payout month” |

---

## 9. Out of scope (for now)

- Replacing finance ledger statements/receipts with SONARWA productions
- Auto-calculating import splits from %
- Auto-approving claims from contract match alone
- Chip-level data inside SONARWA file (file has none)
- Motor SONARWA productions (design livestock-first; `module` field ready)

---

## 10. Suggested first implementation step

**Start P0 (payout lines + export)** — no open product questions, uses existing payout APIs, unblocks finance’s bank payment workflow immediately.

Then P1–P3 on commission requests, then P4+ SONARWA module with a dedicated backend contract doc before coding.

---

*Plan version: 2026-11-30 — aligned with finance clarifications A–F and sample file `solektra aug new.xls`.*
