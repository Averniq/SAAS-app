# Authorization tests

`pnpm run test:authorization` verifies Aveniq's public Data API boundary, restaurant isolation, and role restrictions against an explicitly selected local disposable Supabase instance.

The verifier accepts only an explicit loopback `http://` Supabase URL and publishable key from the current shell. It has no configured-project fallback. It uses reads and deliberately nonexistent order IDs; it never creates an order, changes a status, sends an invitation, or writes credentials to disk. Do not point security acceptance commands at a hosted environment.

## Public boundary

The public checks need no credentials:

```powershell
$env:AVENIQ_SUPABASE_URL = "http://127.0.0.1:54321"
$env:AVENIQ_SUPABASE_PUBLISHABLE_KEY = "<local anon key>"
pnpm run test:authorization
```

They verify that anonymous users cannot read `restaurants` or call staff RPCs, retired public RPCs are denied, and the current token scoped QR RPCs are callable with invalid fixture values.

## Role matrix

Use dedicated test accounts. Set credentials only in the current PowerShell process:

```powershell
$env:AVENIQ_MANAGER_EMAIL = "manager-test@example.com"
$env:AVENIQ_MANAGER_PASSWORD = "..."
$env:AVENIQ_ALLROUND_EMAIL = "allround-test@example.com"
$env:AVENIQ_ALLROUND_PASSWORD = "..."
$env:AVENIQ_KITCHEN_EMAIL = "kitchen-test@example.com"
$env:AVENIQ_KITCHEN_PASSWORD = "..."
$env:AVENIQ_CASHIER_EMAIL = "cashier-test@example.com"
$env:AVENIQ_CASHIER_PASSWORD = "..."
$env:AVENIQ_OTHER_RESTAURANT_ID = "00000000-0000-0000-0000-000000000000"
$env:AVENIQ_REQUIRE_ROLE_TESTS = "1"
pnpm run test:authorization
```

`AVENIQ_OTHER_RESTAURANT_ID` must identify a real restaurant to which none of those test accounts belongs. It enables cross-restaurant checks for restaurants, staff, categories, tables, menu items, orders, order items, and the order-status RPC.

If an account has memberships at more than one restaurant, set its intended test restaurant explicitly, for example:

```powershell
$env:AVENIQ_MANAGER_RESTAURANT_ID = "..."
```

Equivalent overrides exist for `ALLROUND`, `KITCHEN`, `CASHIER`, and optional `OWNER` accounts. Never commit passwords or a populated environment file.

For each role, set `AVENIQ_<ROLE>_ORDER_ID` to an existing **completed** order in that role's intended disposable restaurant. The verifier checks its tenant and completed status before probing an invalid Kitchen transition. Missing probe orders are reported as skipped coverage and fail when `AVENIQ_REQUIRE_ROLE_TESTS=1`. Populate the foreign restaurant's catalogue and order tables so empty cross-tenant results establish isolation against known rows.

To include the full Owner role matrix in the local disposable instance, set `AVENIQ_OWNER_PASSWORD` (and optionally
`AVENIQ_OWNER_EMAIL`) when running the provisioning command. This creates or updates
the local fixture user and assigns it the Owner role only for the `demo` restaurant. Then set `AVENIQ_OWNER_EMAIL` and
`AVENIQ_OWNER_PASSWORD` for `pnpm run test:authorization`.

Keep passwords out of source control and chat. Set them only in the current shell.

To recreate or reset those users in a disposable local database, set `AVENIQ_SUPABASE_URL`, `AVENIQ_SUPABASE_SERVICE_ROLE_KEY`, and the account password variables in the current shell, then run:

```powershell
pnpm run provision:authorization-users
```

The provisioning script rejects non-loopback targets before making a request. It uses Supabase Auth Admin API, confirms the users' emails, and upserts their `restaurant_staff` memberships for the `demo` restaurant. It does not read `.env.local`, fall back to `supabase-config.js`, or print the service key or passwords.

## Expected role behavior

| Role | Kitchen action | Front-desk action | Team list |
| --- | --- | --- | --- |
| Owner | Allowed | Allowed | Allowed |
| Manager | Allowed | Allowed | Allowed |
| All-round Staff | Allowed | Denied | Denied |
| Kitchen | Allowed | Denied | Denied |
| Cashier | Denied | Allowed | Denied |

Kitchen probes use the confirmed completed order: authorized roles reach `INVALID_KITCHEN_TRANSITION`, while Cashier reaches `KITCHEN_ROLE_REQUIRED`. Payment probes call the canonical `record_authoritative_payment` RPC with zero amount: Owner, Manager and Cashier reach `INVALID_PAYMENT_AMOUNT`, while other roles reach `CASHIER_ROLE_REQUIRED`. These deliberate validation failures do not update an order or create a payment. A nonexistent-order lookup is not used as evidence of action-role enforcement.
