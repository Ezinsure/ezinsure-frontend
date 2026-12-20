# Backend: Finance feedback APIs (phases P0–P6)

Contract for schema and endpoint work needed by the Nov 2026 finance feedback rollout. Frontend already calls these surfaces (with local fallbacks where noted). Implement against **camelCase** JSON, Bearer auth, and the same envelope style as `docs/backend-finance-ledger-api.md` / `docs/backend-commission-claims-contract.md`.

| Phase | Area | FE status |
|---|---|---|
| P0 | Payout line preview + PREPARED vet export | Done (uses existing ledger APIs) |
| P1–P2 | In-batch + history microchip gates | Done (needs server enforcement) |
| P3 | Line verification gate | Done (needs new field + PUT) |
| P4 | SONARWA productions module | Done (mock/localStorage until API) |
| P5 | Contract-key productions hints | Done (uses P4 lookup) |
| P6 | Plate lookup dossier + reminders | Done (derive client-side; reminder API pending) |

---

## 1. Conventions

- Auth: `Authorization: Bearer <token>`
- Money: integer RWF unless noted
- Dates: ISO date `YYYY-MM-DD` or ISO datetime; claim forms may also send `DD/MM/YYYY`
- Normalize microchips: trim, uppercase, strip spaces / `-` / `_` / `.`
- Normalize contract keys: leading numeric id from `0731904|BASE|0000` → `0731904`

---

## 2. P0 — Payout lines (already contracted)

No new routes required if ledger already supports:

- `GET /financeLedger/lines?module=livestock&payoutId=:id`
- `GET /financeLedger/payouts/:id/vets` including `bankName`, `bankAccountNumber`, `phoneNumber`, `district`

Ensure `listPayoutVets` returns bank fields needed for the PREPARED payment Excel/PDF.

---

## 3. Commission requests — microchip validation (P1–P2)

### 3.1 Normalize + require chip

On create/update/submit of a batch, every line must have a non-empty normalized microchip. Empty → `400` with structured issues.

### 3.2 In-batch duplicates

If the same normalized chip appears more than once in the uploaded lines, mark **every** row in the group and **block** create/update (with sheet) / submit.

Suggested issue code: `DUPLICATE_IN_BATCH`.

### 3.3 History / 1-year rule

A chip is blocked when a prior claim line exists where:

- batch status ≠ `REJECTED`
- line status ≠ `REJECTED`
- prior cover is still inside the 1-year term (not expired; effective/start &lt; 1 year ago)

Renewal **allowed** when prior `expiryDate` ≤ today **or** ≥ 365 days since prior effective/start.

### 3.4 Check endpoint

```http
POST /externalVetCommissions/microchips/checkConflicts
```

```json
{
  "microchips": ["ABC123", "DEF456"],
  "excludeBatchId": "optional-when-editing"
}
```

```json
{
  "conflicts": [
    {
      "microchip": "ABC123",
      "microchipNormalized": "ABC123",
      "reason": "ACTIVE_POLICY_CONFLICT",
      "conflictingBatchId": "...",
      "conflictingBatchNumber": "CR-…",
      "conflictingLineId": "...",
      "insuranceStartAt": "2026-03-01",
      "insuranceEndAt": "2027-03-01",
      "message": "…"
    }
  ]
}
```

Also enforce the same rules inside:

- `POST /externalVetCommissions/batches`
- `PUT /externalVetCommissions/batches/:id` (when lines replaced)
- `PUT /externalVetCommissions/batches/:id/submit`

---

## 4. Line verification (P3)

### 4.1 Schema (per line)

| Field | Type | Notes |
|---|---|---|
| `verificationStatus` | enum | `UNVERIFIED` (default on submit) \| `VERIFIED_IN_SONARWA` \| `NOT_FOUND` \| `FRAUD_SUSPECT` |
| `verifiedAt` | datetime? | |
| `verifiedByName` | string? | |
| `verificationNote` | string? | |

Orthogonal to `lineStatus` / `reviewEvents`.

### 4.2 Endpoint

```http
PUT /externalVetCommissions/batches/:batchId/lines/:lineId/verification
```

```json
{ "status": "VERIFIED_IN_SONARWA", "note": "optional" }
```

Returns updated batch (or updated line + summary).

### 4.3 Advance gates

Refuse:

- `PUT …/sendToAdminReview`
- admin “ready to pay” approve

while any **non-rejected** line is not `VERIFIED_IN_SONARWA`.

Cleared when: `verificationStatus === VERIFIED_IN_SONARWA` **or** `lineStatus === REJECTED`.

`NOT_FOUND` / `FRAUD_SUSPECT` still block until the line is rejected or later verified.

Resubmit / withdraw → reset verification to `UNVERIFIED`.

---

## 5. SONARWA productions (P4–P5)

Base path: `/sonarwaProductions`

### 5.1 Models

**Import**

| Field | Notes |
|---|---|
| `id`, `module` | `livestock` first |
| `periodYear`, `periodMonth` | Finance-selected |
| `sourceFileName`, `currency` | `RWF` |
| `vetCommissionAmount`, `companyCommissionAmount`, `vatAmount`, `totalAmount` | Manual |
| `fileCommissionPlusVatSum` | number \| null |
| `contractCount`, `status` | `DRAFT` \| `POSTED` \| `VOID` |
| audit | `createdAt/By`, `postedAt/By` |

**Contract row**

| Field | Notes |
|---|---|
| `importId`, `periodYear`, `periodMonth`, `rowIndex` | |
| `transactionDate`, `branch`, `contractRaw`, `contractKey` | |
| `isRenewal` | from `RENV` |
| `classe`, `clientName`, `clientNo` | |
| `rateOthers`, `netPremium`, `vat`, `commissionDue`, `commissionPlusVat`, `totPremium` | |

Indexes: `(periodYear, periodMonth)`, `contractKey`, `(contractKey, periodYear, periodMonth)`.

### 5.2 Validation on create / post

1. `totalAmount === vet + company + vat`
2. If `fileCommissionPlusVatSum != null` → must equal `totalAmount`
3. Partial months: many POSTED imports per period allowed

### 5.3 Routes

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/imports?periodYear&periodMonth&status` | List |
| `POST` | `/imports` | Create DRAFT (+ contracts) |
| `GET` | `/imports/:id` | Detail + contracts |
| `POST` | `/imports/:id/post` | DRAFT → POSTED |
| `POST` | `/imports/:id/void` | Optional void |
| `GET` | `/contracts?periodYear&periodMonth&contractKey&importId&page` | Rows |
| `GET` | `/periodSummary?periodYear&periodMonth` | Owed dashboard |
| `POST` | `/contracts/lookup` | Match hints for claims |

**Period summary**

```
importedVetCommission = sum(POSTED import.vetCommissionAmount in period)
paidToVets = sum(vetCommission on PAID payout/claim lines whose prod/effec month = period)
stillOwedToVets = max(0, importedVetCommission - paidToVets)
```

Also return company, VAT, total, importCount, contractCount.

**Lookup**

```http
POST /sonarwaProductions/contracts/lookup
{ "contractKeys": ["0731904", "…"] }
```

Return POSTED hits only:

```json
{
  "data": [
    {
      "contractKey": "0731904",
      "periodYear": 2026,
      "periodMonth": 8,
      "contractRaw": "0731904|BASE|0000",
      "importId": "…",
      "transactionDate": "…"
    }
  ]
}
```

Hints never auto-approve commission lines.

---

## 6. Plate lookup dossier + reminders (P6)

### 6.1 Enrich `GET /getMotorPlateLookup`

In addition to the existing applications list, return:

| Field | Notes |
|---|---|
| `currentApplication` | Active/issued cover with latest `insuranceEndAt` ≥ today, else `null` |
| `previousApplications` | Remaining rows, newest `submittedAt` first |

Include on each application (as available): policy dates, status, client phone, agent phone/id.

Default sort for the list remains newest → oldest.

### 6.2 Reminders

```http
POST /sendPlateLookupReminders
```

```json
{
  "applicationId": "…",
  "recipients": ["client", "agent"]
}
```

- Reuse **expiring-insurance** SMS templates/paths for client and agent
- ACL: **FINANCE**, **ADMIN**, **SUPER_ADMIN** only
- Idempotent where practical
- Response: `{ sent, message? }`

---

## 7. FE source pointers

| Topic | Path |
|---|---|
| Payout export / lines UI | `src/features/finance-ledger/payouts/` |
| Chip normalize / batch dups | `src/features/external-vet-commissions/normalize-microchip.ts`, `batch-chip-validation.ts` |
| History conflicts | `src/features/external-vet-commissions/chip-history-conflicts.ts` |
| Verification | `src/features/external-vet-commissions/line-verification.ts` |
| Productions module | `src/features/sonarwa-productions/` |
| Plate lookup | `src/features/motor-plate-lookup/` |
| Locked product plan | `docs/finance-feedback-implementation-plan.md` |

---

## 8. Suggested backend delivery order

1. Microchip check + enforce on create/submit (P1–P2)
2. `verificationStatus` + PUT + gate transitions (P3)
3. `/sonarwaProductions/*` (P4) then lookup (P5)
4. Plate lookup dossier fields + `sendPlateLookupReminders` (P6)
5. Confirm payout vet bank fields (P0)

---

*Generated for backend implementation after FE phases P0–P6 (2026-11-30).*
