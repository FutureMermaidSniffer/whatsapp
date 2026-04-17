# WhatsApp Marketing SaaS Platform — Backend Implementation Plan

> **What this is:** A precise, step-by-step backend implementation plan for a multi-tenant WhatsApp Marketing & Automation SaaS platform. The WhatsApp API is already available. This covers the SaaS application layer around it.

> **What this is NOT:** This is not a frontend project. No billing/payment processing on the platform — the super admin manually assigns plans to tenants. No premium features in Phase 1.

---

## Scope & Constraints

### Tech Stack (Locked)
| Layer | Technology | Rationale |
|-------|-----------|-----------|
| **Runtime** | Node.js 20+ | Async I/O, large ecosystem |
| **Framework** | Express.js | Lightweight, full control |
| **Database** | PostgreSQL 16 | JSONB, robust multi-tenant queries |
| **ORM/Query** | Knex.js (migrations + query builder) | SQL-level control, explicit migrations |
| **Cache/Queue** | Redis + BullMQ | Campaign queues, rate limiting, caching |
| **Real-time** | Socket.io | Live chat message streaming |
| **Validation** | Zod | Runtime schema validation |
| **Testing** | Jest + Supertest | Unit + integration |
| **Auth** | JWT (access + refresh tokens) | Stateless, multi-tenant scoped |
| **AI** | OpenAI / Anthropic APIs | Chat tools, bot intelligence |
| **Storage** | Local disk (Phase 1), S3 (later) | Media files |

### Multi-Tenant Strategy
- Shared database, **`tenant_id` column on every tenant-scoped table**
- Tenant resolved from URL path: `/api/v1/:tenantSlug/...`
- Super admin routes: `/api/admin/...` (no tenant scope)
- All queries include `WHERE tenant_id = ?` — enforced at the data-access layer

### Explicit Non-Goals (Phase 1)
- ❌ No payment gateway integration (Stripe, Razorpay, PayPal)
- ❌ No automated billing, invoices, or payment processing
- ❌ No frontend / UI work
- ❌ No Facebook Messenger integration
- ❌ No visual bot flow builder (text-based bots only)
- ❌ No N8N/Zapier integrations
- ❌ No landing page / CMS

### How Subscriptions Work (Admin-Assigned)
The super admin manages plans and manually assigns them to tenants. There is no self-serve checkout, no payment gateway. The flow is:
1. Admin creates plans with feature limits (contacts, campaigns, bots, etc.)
2. Admin creates a tenant
3. Admin assigns a plan to the tenant (with start/end dates, optional trial)
4. The system enforces plan limits via middleware
5. Admin can upgrade/downgrade/cancel a tenant's plan at any time

---

## Architecture: Layered Structure

```
Request → Route → Middleware (auth, tenant, permissions, plan-limits)
                       ↓
                  Controller (parse input, call service, send response)
                       ↓
                  Service (business logic, orchestration)
                       ↓
                  Data Access (Knex queries, always tenant-scoped)
                       ↓
                  PostgreSQL
```

Centralized error handling middleware catches all thrown errors and returns consistent JSON error responses.

---

## Database Schema Overview

All tables below. Each step will reference which tables it creates.

### Core / Auth
```sql
tenants (id UUID PK, name, slug UNIQUE, company_name, country, timezone, address, phone, email, status [active/inactive/suspended], settings JSONB, created_at, updated_at)
users (id UUID PK, tenant_id FK NULL, email UNIQUE, password_hash, firstname, lastname, phone, role [super_admin/tenant_admin/staff], avatar_url, status [active/inactive], last_login_at, created_at, updated_at)
roles (id UUID PK, tenant_id FK, name, description, is_system BOOLEAN, created_at)
permissions (id SERIAL PK, key UNIQUE, group_name, description)
role_permissions (role_id FK, permission_id FK, PK(role_id, permission_id))
user_roles (user_id FK, role_id FK, PK(user_id, role_id))
refresh_tokens (id UUID PK, user_id FK, token_hash, expires_at, revoked_at, created_at)
audit_logs (id UUID PK, user_id FK, tenant_id FK NULL, action, entity_type, entity_id, old_values JSONB, new_values JSONB, ip_address, created_at)
```

### Plans & Subscriptions (Admin-Assigned, No Billing)
```sql
plans (id UUID PK, name, slug UNIQUE, description, is_free BOOLEAN, is_active BOOLEAN, sort_order INT, features JSONB, created_at, updated_at)
-- features JSONB example: {"contacts": 1000, "campaigns": 20, "template_bots": 5, "message_bots": 10, "ai_prompts": 50, "canned_replies": 100, "staff_members": 10, "conversations": -1, "bot_flows": 5, "whatsapp_numbers": 3}
-- -1 = unlimited, 0 = disabled

tenant_subscriptions (id UUID PK, tenant_id FK UNIQUE, plan_id FK, status [active/trial/paused/expired/cancelled], starts_at, ends_at, trial_ends_at, assigned_by FK users, notes TEXT, created_at, updated_at)
```

### Contacts
```sql
contacts (id UUID PK, tenant_id FK, phone UNIQUE(tenant_id, phone), email, firstname, lastname, type [lead/customer], source_id FK NULL, status_id FK NULL, country, avatar_url, custom_fields JSONB, opted_in BOOLEAN DEFAULT true, opted_out_at TIMESTAMP NULL, dnd BOOLEAN DEFAULT false, created_at, updated_at)
contact_groups (id UUID PK, tenant_id FK, name, description, color, created_at, updated_at)
contact_group_members (contact_id FK, group_id FK, PK(contact_id, group_id), added_at)
contact_sources (id UUID PK, tenant_id FK, name, description, created_at)
contact_statuses (id UUID PK, tenant_id FK, name, color, sort_order, created_at)
contact_notes (id UUID PK, contact_id FK, user_id FK, content TEXT, created_at)
```

### WhatsApp
```sql
whatsapp_accounts (id UUID PK, tenant_id FK, waba_id, access_token_encrypted, phone_number_id UNIQUE, display_phone, verified_name, quality_rating, messaging_limit, label, status [connected/disconnected/error], connected_at, created_at, updated_at)
-- No UNIQUE on tenant_id: a tenant can have multiple numbers.
-- phone_number_id is globally unique (Meta's identifier for the number).
-- label: human-readable name to identify the number (e.g. "Sales", "Support")
whatsapp_templates (id UUID PK, tenant_id FK, whatsapp_account_id FK, wa_template_id, name, language, category [marketing/utility/authentication], status [approved/pending/rejected], header_type, header_content, body TEXT, footer, buttons JSONB, synced_at, created_at)
-- Templates are scoped to a whatsapp_account because each WABA has its own template library.
```

### Conversations & Messages (Live Chat)
```sql
conversations (id UUID PK, tenant_id FK, whatsapp_account_id FK, contact_id FK, channel [whatsapp], assigned_to FK users NULL, status [open/pending/resolved/closed], last_message_at, unread_count INT DEFAULT 0, created_at, updated_at)
-- whatsapp_account_id: which number this conversation arrived on / is replied from.
messages (id UUID PK, conversation_id FK, sender_type [contact/agent/bot/system], sender_id UUID NULL, type [text/image/video/document/audio/template/location], content TEXT, media_url, media_mime_type, metadata JSONB, wa_message_id, status [pending/sent/delivered/read/failed], error_message, created_at)
canned_replies (id UUID PK, tenant_id FK, title, shortcode, content TEXT, category, created_by FK, created_at, updated_at)
```

### Campaigns
```sql
campaigns (id UUID PK, tenant_id FK, whatsapp_account_id FK, name, type [template/text/media], status [draft/scheduled/running/paused/completed/failed/cancelled], template_id FK NULL, message_content TEXT, media_url, target_type [all/group/custom], target_group_id FK NULL, scheduled_at, started_at, completed_at, total_recipients INT DEFAULT 0, sent_count INT DEFAULT 0, delivered_count INT DEFAULT 0, read_count INT DEFAULT 0, failed_count INT DEFAULT 0, created_by FK, created_at, updated_at)
-- whatsapp_account_id: which number the campaign messages are sent from.
campaign_recipients (id UUID PK, campaign_id FK, contact_id FK, status [pending/queued/sent/delivered/read/failed], sent_at, delivered_at, read_at, error_message, created_at)
```

### Bots
```sql
template_bots (id UUID PK, tenant_id FK, name, trigger_type [keyword/always_on], trigger_value, template_id FK, is_active BOOLEAN, send_count INT DEFAULT 0, created_at, updated_at)
message_bots (id UUID PK, tenant_id FK, name, trigger_keyword, match_type [exact/contains/starts_with], response_type [text/media], response_content TEXT, response_media_url, is_active BOOLEAN, priority INT, business_hours_only BOOLEAN DEFAULT false, send_count INT DEFAULT 0, created_at, updated_at)
```

### AI
```sql
ai_prompts (id UUID PK, tenant_id FK, name, system_prompt TEXT, model [gpt-4/claude/gemini], temperature DECIMAL, max_tokens INT, is_active BOOLEAN, usage_count INT DEFAULT 0, created_at, updated_at)
```

### Staff (Tenant Team)
```sql
-- Uses the `users` table with role=staff and tenant_id set
staff_invitations (id UUID PK, tenant_id FK, email, role_id FK, invited_by FK, token_hash, expires_at, accepted_at, created_at)
```

### API Tokens
```sql
api_tokens (id UUID PK, tenant_id FK, name, token_hash, last_used_at, expires_at, is_active, created_by FK, created_at)
```

---

## Implementation Steps

> **Rules:**
> 1. Follow these steps in order. Do not move to the next step until tests pass for the current step.
> 2. Use TDD where possible: write or update tests before or together with implementation.
> 3. Every new route must have unit tests for validation/business logic AND integration tests hitting the real route against a test DB.
> 4. `npm test` must run all tests and pass at every step.
> 5. Handle common errors (DB down, invalid input, unauthorized, tenant not found) with centralized error middleware.
> 6. Use async/await everywhere. No callbacks.
> 7. Validate all incoming payloads with Zod schemas.
> 8. After each step, produce: updated file tree, test results summary, known risks/TODOs.

---

### STEP 1: Project Bootstrap

**Goal:** Working Express app that starts, has env config, structured logging, and a health endpoint.

**Tasks:**
1. Initialize Node project (`package.json` with scripts: `start`, `dev`, `test`, `migrate`, `seed`)
2. Install core dependencies: `express`, `dotenv`, `cors`, `helmet`, `morgan`, `winston`, `zod`, `uuid`
3. Install dev dependencies: `jest`, `supertest`, `nodemon`, `eslint`
4. Create entry point `src/index.js` — Express app with middleware stack
5. Create `src/config/index.js` — env var loader with validation (Zod schema for required vars)
6. Create `src/middleware/errorHandler.js` — centralized error handling
7. Create `src/utils/AppError.js` — custom error class with statusCode
8. Create `GET /health` — returns `{ status: "ok", timestamp, uptime }`
9. Create `jest.config.js` and first test: `health.test.js`

**Acceptance Criteria:**
- [ ] `npm start` runs the server
- [ ] `npm test` runs and passes
- [ ] `GET /health` returns 200 with JSON body
- [ ] Missing required env vars cause a clear startup error
- [ ] Unknown routes return 404 JSON response
- [ ] Thrown errors return structured JSON `{ error: { message, statusCode } }`

**File Structure After Step 1:**
```
src/
├── index.js
├── app.js                    # Express app factory (no listen — for testing)
├── config/
│   └── index.js
├── middleware/
│   ├── errorHandler.js
│   └── notFound.js
├── routes/
│   └── health.routes.js
├── utils/
│   └── AppError.js
tests/
├── setup.js
└── health.test.js
.env.example
.eslintrc.js
jest.config.js
package.json
```

---

### STEP 2: Database Setup

**Goal:** PostgreSQL connection with pooling, migration system, and core schema tables created.

**Tasks:**
1. Install `knex`, `pg`
2. Create `knexfile.js` with environments (development, test, production)
3. Create `src/database/connection.js` — Knex instance with pool config
4. Create migrations for Step 1 tables:
   - `001_create_tenants.js`
   - `002_create_users.js`
   - `003_create_roles_permissions.js`
   - `004_create_refresh_tokens.js`
   - `005_create_audit_logs.js`
5. Create seed file: `seeds/001_permissions.js` — seed all permission keys
6. Create seed file: `seeds/002_super_admin.js` — create default super admin user
7. Update `GET /health` to check DB connectivity
8. Add `npm run migrate` and `npm run seed` scripts
9. Write integration test: health endpoint with DB check

**Acceptance Criteria:**
- [ ] `npm run migrate` creates all tables in PostgreSQL
- [ ] `npm run seed` seeds permissions and super admin
- [ ] `GET /health` returns DB status (connected/disconnected)
- [ ] Test database is separate from dev database
- [ ] Tests create/destroy tables in test DB via before/afterAll hooks
- [ ] `npm test` passes

**New Files:**
```
knexfile.js
src/database/
├── connection.js
├── migrations/
│   ├── 001_create_tenants.js
│   ├── 002_create_users.js
│   ├── 003_create_roles_permissions.js
│   ├── 004_create_refresh_tokens.js
│   └── 005_create_audit_logs.js
└── seeds/
    ├── 001_permissions.js
    └── 002_super_admin.js
tests/
└── database.test.js
```

---

### STEP 3: Authentication Module

**Goal:** Register, login, refresh token, logout, password reset, and `GET /auth/me`. JWT-based with refresh tokens.

**Tasks:**
1. Install `bcryptjs`, `jsonwebtoken`
2. Create data access: `src/data/users.data.js` — `findByEmail`, `findById`, `create`, `update`
3. Create data access: `src/data/refreshTokens.data.js` — `create`, `findByToken`, `revoke`, `revokeAllForUser`
4. Create service: `src/services/auth.service.js` — `register`, `login`, `refreshToken`, `logout`, `forgotPassword`, `resetPassword`, `getMe`
5. Create controller: `src/controllers/auth.controller.js`
6. Create validation: `src/validation/auth.validation.js` — Zod schemas for each endpoint
7. Create middleware: `src/middleware/authenticate.js` — verify JWT, attach `req.user`
8. Create routes: `src/routes/auth.routes.js`
9. Write unit tests for auth service (mock data layer)
10. Write integration tests for all auth endpoints

**Endpoints:**
```
POST /auth/register         — Body: { email, password, firstname, lastname, phone, companyName, tenantName }
                              → Creates tenant + tenant_admin user. Returns { user, tokens }
POST /auth/login            — Body: { email, password }
                              → Returns { user, tenant, tokens: { access, refresh } }
POST /auth/refresh          — Body: { refreshToken }
                              → Returns { tokens: { access, refresh } }
POST /auth/logout           — Header: Authorization Bearer <token>
                              → Revokes refresh token
POST /auth/forgot-password  — Body: { email }
                              → Generates reset token (log it for now, email later)
POST /auth/reset-password   — Body: { token, newPassword }
                              → Resets password
GET  /auth/me               — Header: Authorization Bearer <token>
                              → Returns { user, tenant, permissions }
```

**Acceptance Criteria:**
- [ ] Registration creates both a tenant and a user (tenant_admin role)
- [ ] Login returns valid JWT access token (15min) and refresh token (7d)
- [ ] Expired access token returns 401
- [ ] Refresh token rotates (old one revoked, new one issued)
- [ ] Duplicate email on register returns 409
- [ ] Invalid credentials return 401
- [ ] `GET /auth/me` returns current user with tenant and permissions
- [ ] All validation errors return 400 with field-level messages
- [ ] Passwords are bcrypt-hashed (never stored plain)
- [ ] `npm test` passes (unit + integration)

---

### STEP 4: Multi-Tenant Middleware & Permission Guards

**Goal:** Tenant resolution from URL, tenant-scoped request context, and permission-checking middleware.

**Tasks:**
1. Create middleware: `src/middleware/resolveTenant.js` — extracts `:tenantSlug` from URL, loads tenant, attaches `req.tenant`
2. Create middleware: `src/middleware/requirePermission.js` — checks if `req.user` has a specific permission for the action
3. Create middleware: `src/middleware/checkPlanLimit.js` — checks if tenant's plan allows the action (e.g., creating another contact)
4. Create data access: `src/data/tenants.data.js`
5. Create data access: `src/data/plans.data.js`
6. Create data access: `src/data/subscriptions.data.js`
7. Create helper: `src/utils/planLimits.js` — `checkLimit(tenantId, featureKey)` → returns `{ allowed, current, limit }`
8. Write unit tests for each middleware
9. Write integration tests: request with invalid tenant slug returns 404, request to suspended tenant returns 403, request without permission returns 403, request over plan limit returns 429

**Plan Limit Enforcement Logic:**
```javascript
// featureKey examples: "contacts", "campaigns", "message_bots", "template_bots", "staff_members", "ai_prompts", "canned_replies"
// planFeatures[featureKey]:
//   -1 → unlimited (always allow)
//    0 → disabled (always deny)
//   >0 → check current count against limit
```

**Acceptance Criteria:**
- [ ] `req.tenant` is populated on all `/api/v1/:tenantSlug/*` routes
- [ ] Invalid tenant slug → 404 `{ error: "Tenant not found" }`
- [ ] Suspended/inactive tenant → 403 `{ error: "Tenant suspended" }`
- [ ] Missing permission → 403 `{ error: "Insufficient permissions" }`
- [ ] Over plan limit → 429 `{ error: "Plan limit reached", feature, current, limit }`
- [ ] Super admin bypasses tenant checks on admin routes
- [ ] `npm test` passes

---

### STEP 5: Plan & Subscription Management (Admin-Assigned)

**Goal:** Super admin can CRUD plans and assign/manage subscriptions for tenants. No self-serve, no payments.

**Tasks:**
1. Create migrations: `006_create_plans.js`, `007_create_tenant_subscriptions.js`
2. Create data access: `src/data/plans.data.js` — CRUD
3. Create data access: `src/data/subscriptions.data.js` — `assign`, `findByTenant`, `update`, `cancel`
4. Create service: `src/services/plans.service.js`
5. Create service: `src/services/subscriptions.service.js`
6. Create controllers + routes for plans and subscriptions
7. Create validation schemas
8. Write unit tests for services
9. Write integration tests for all endpoints

**Endpoints (Admin only):**
```
# Plans
GET    /admin/plans             — List all plans
POST   /admin/plans             — Create plan with feature limits
GET    /admin/plans/:id         — Plan detail
PUT    /admin/plans/:id         — Update plan
DELETE /admin/plans/:id         — Delete plan (guard: no active subscriptions using it)

# Subscriptions
GET    /admin/subscriptions                    — List all subscriptions
POST   /admin/tenants/:tenantId/subscription   — Assign plan to tenant
GET    /admin/tenants/:tenantId/subscription    — View tenant's subscription
PUT    /admin/tenants/:tenantId/subscription    — Update (change plan, dates, status)
DELETE /admin/tenants/:tenantId/subscription    — Cancel subscription

# Tenant-facing (read-only)
GET    /api/v1/:tenantSlug/subscription        — View own subscription + usage
```

**Plan Feature Limits JSON Structure:**
```json
{
  "contacts": 1000,
  "campaigns": 20,
  "template_bots": 5,
  "message_bots": 10,
  "ai_prompts": 50,
  "canned_replies": 100,
  "staff_members": 10,
  "conversations": -1,
  "bot_flows": 5,
  "whatsapp_numbers": 3
}
```

**Acceptance Criteria:**
- [ ] Admin can create plans with feature limits
- [ ] Admin can assign a plan to a tenant (creates subscription)
- [ ] Only one active subscription per tenant at a time
- [ ] Assigning a new plan replaces (expires) the old subscription
- [ ] Tenant can view own subscription and current usage counts
- [ ] Deleting a plan with active subscribers returns 409
- [ ] `npm test` passes

---

### STEP 6: Tenant Management (Admin)

**Goal:** Super admin can create, list, view, edit, delete, and change status of tenants. Impersonation support.

**Tasks:**
1. Create service: `src/services/tenants.service.js`
2. Create controller: `src/controllers/admin/tenants.controller.js`
3. Create routes: `src/routes/admin/tenants.routes.js`
4. Create validation schemas
5. Implement tenant impersonation (issue JWT as tenant admin)
6. Write unit tests for tenant service
7. Write integration tests for all endpoints

**Endpoints:**
```
GET    /admin/tenants                       — List (paginated, searchable by name/email/slug)
POST   /admin/tenants                       — Create tenant + admin user + optionally assign plan
GET    /admin/tenants/:id                   — Detail (includes subscription, usage stats)
PUT    /admin/tenants/:id                   — Update
DELETE /admin/tenants/:id                   — Delete (guard: no active subscription)
PATCH  /admin/tenants/:id/status            — Change status { status: "active"|"inactive"|"suspended" }
POST   /admin/tenants/:id/impersonate       — Returns JWT as tenant admin (logged in audit)
```

**Acceptance Criteria:**
- [ ] Creating a tenant also creates a tenant_admin user with hashed password
- [ ] Tenant slug is auto-generated from company name if not provided, and is unique
- [ ] Listing supports `?search=`, `?status=`, `?page=`, `?limit=`
- [ ] Detail view includes subscription info and feature usage counts
- [ ] Impersonation returns a valid JWT for the tenant admin and creates an audit log entry
- [ ] Deleting a tenant with active subscription returns 409
- [ ] Status change to "suspended" blocks tenant login
- [ ] `npm test` passes

---

### STEP 7: Staff & Roles (Tenant-Scoped)

**Goal:** Tenant admin can invite staff, assign roles with granular permissions, manage team.

**Tasks:**
1. Create migration: `008_create_staff_invitations.js`
2. Create data access: `src/data/roles.data.js`, `src/data/staff.data.js`
3. Create services: `src/services/roles.service.js`, `src/services/staff.service.js`
4. Create controllers and routes
5. Create validation schemas
6. Write tests

**Endpoints:**
```
# Roles
GET    /api/v1/:tenantSlug/roles             — List roles
POST   /api/v1/:tenantSlug/roles             — Create role + assign permissions
GET    /api/v1/:tenantSlug/roles/:id         — Role detail with permissions
PUT    /api/v1/:tenantSlug/roles/:id         — Update role + permissions
DELETE /api/v1/:tenantSlug/roles/:id         — Delete role (guard: no users assigned)

# Staff
GET    /api/v1/:tenantSlug/staff             — List staff members
POST   /api/v1/:tenantSlug/staff/invite      — Send invitation (email + role)
PUT    /api/v1/:tenantSlug/staff/:id         — Update staff member (role, status)
DELETE /api/v1/:tenantSlug/staff/:id         — Remove staff member
POST   /auth/accept-invite                   — Accept invitation (set password, activate)
```

**Acceptance Criteria:**
- [ ] Staff invitation creates a token-based invite (logged for now, email later)
- [ ] Accepting invite creates a user with `role=staff` and the assigned role
- [ ] Staff count enforced by plan limit (`staff_members`)
- [ ] System roles (tenant_admin) cannot be deleted
- [ ] Permissions are granular: `contacts.create`, `contacts.view`, `campaigns.create`, etc.
- [ ] `npm test` passes

---

### STEP 8: Contact Management

**Goal:** Full CRUD for contacts, groups, sources, statuses. CSV import. Opt-in/out. Notes.

**Tasks:**
1. Create migrations: `009_create_contacts.js`, `010_create_contact_groups.js`, `011_create_contact_sources.js`, `012_create_contact_statuses.js`, `013_create_contact_notes.js`
2. Create data access layer for each entity
3. Create services
4. Create controllers and routes
5. Install `csv-parse` for CSV import
6. Create validation schemas
7. Write tests

**Endpoints:**
```
# Contacts
POST   /api/v1/:tenantSlug/contacts              — Create (enforces plan limit)
GET    /api/v1/:tenantSlug/contacts              — List (paginated, filterable by type/source/status/group)
GET    /api/v1/:tenantSlug/contacts/:id          — Detail (includes groups, notes, activity)
PUT    /api/v1/:tenantSlug/contacts/:id          — Update
DELETE /api/v1/:tenantSlug/contacts/:id          — Delete
POST   /api/v1/:tenantSlug/contacts/import       — CSV bulk import (multipart upload)
POST   /api/v1/:tenantSlug/contacts/:id/opt-out  — Mark opted out
POST   /api/v1/:tenantSlug/contacts/:id/notes    — Add note

# Groups
GET    /api/v1/:tenantSlug/groups                — List
POST   /api/v1/:tenantSlug/groups                — Create
GET    /api/v1/:tenantSlug/groups/:id            — Detail with member count
PUT    /api/v1/:tenantSlug/groups/:id            — Update
DELETE /api/v1/:tenantSlug/groups/:id            — Delete
POST   /api/v1/:tenantSlug/groups/:id/members    — Add contacts to group
DELETE /api/v1/:tenantSlug/groups/:id/members     — Remove contacts from group

# Sources & Statuses
CRUD   /api/v1/:tenantSlug/sources
CRUD   /api/v1/:tenantSlug/statuses
```

**Acceptance Criteria:**
- [ ] Contact phone is unique per tenant
- [ ] Contact creation enforced by plan limit (`contacts`)
- [ ] CSV import validates rows, reports errors per row, creates valid contacts
- [ ] Filtering: `?type=lead`, `?group_id=xxx`, `?source_id=xxx`, `?status_id=xxx`, `?search=`
- [ ] Opt-out sets `opted_out_at` and `opted_in=false` — opted-out contacts excluded from campaigns
- [ ] Notes are timestamped and attributed to the creating user
- [ ] `npm test` passes

---

### STEP 9: WhatsApp Account Connection

**Goal:** Tenant connects one or more WhatsApp numbers (each is a separate WABA phone number). Store credentials per number. Single shared webhook receiver routes events to the correct account by `phone_number_id`. Tenant admin can label each number (e.g. "Sales", "Support").

**Tasks:**
1. Create migration: `014_create_whatsapp_accounts.js` (no UNIQUE on `tenant_id`; UNIQUE on `phone_number_id`)
2. Install `crypto` — for encrypting access tokens at rest
3. Create service: `src/services/whatsapp.service.js` — `connect`, `disconnect`, `getStatus`, `list`, `sendTestMessage`
4. Create webhook handler: `src/webhooks/whatsapp.webhook.js` — receives all WhatsApp events, looks up account by `phone_number_id` to resolve tenant
5. Create controller and routes
6. Create migration: `015_create_webhook_logs.js`
7. Write tests (mock WhatsApp API calls)

**Endpoints:**
```
# Per-number management
GET    /api/v1/:tenantSlug/whatsapp                         — List all connected numbers (id, label, display_phone, status)
POST   /api/v1/:tenantSlug/whatsapp/connect                 — { wabaId, accessToken, label } → validate & store a new number
GET    /api/v1/:tenantSlug/whatsapp/:accountId/status        — Health + phone info for one number
PATCH  /api/v1/:tenantSlug/whatsapp/:accountId              — Update label
POST   /api/v1/:tenantSlug/whatsapp/:accountId/disconnect    — Remove one number
POST   /api/v1/:tenantSlug/whatsapp/:accountId/test-message  — { phone } → send hello_world template

# Webhook (public, no auth — verified by Meta signature)
POST   /webhooks/whatsapp                                    — Receives ALL WhatsApp events for ALL accounts
GET    /webhooks/whatsapp                                    — Webhook verification (Meta challenge)
```

**Webhook Routing:**
```
Incoming webhook payload contains entry[].changes[].value.metadata.phone_number_id
  → Look up whatsapp_accounts WHERE phone_number_id = ? → resolves to correct tenant + account
  → Route event to the right tenant context

Event types:
  messages        → Create/update conversation scoped to that whatsapp_account_id + trigger bots
  message.status  → Update message delivery status (sent/delivered/read/failed)
  template.status → Update template approval status for that account's templates
```

**Acceptance Criteria:**
- [ ] Access token stored encrypted in DB, decrypted only when calling WhatsApp API
- [ ] A tenant can connect multiple numbers (each with a unique `phone_number_id`)
- [ ] Connecting a number validates the token by calling WhatsApp API (get phone number details)
- [ ] Attempting to connect an already-connected `phone_number_id` (by any tenant) returns 409
- [ ] Webhook resolves the correct tenant and account from `phone_number_id` — no cross-tenant leakage
- [ ] Webhook verifies Meta signature before processing
- [ ] Webhook logs all received events (with resolved `whatsapp_account_id`) for debugging
- [ ] Test message sends the `hello_world` template via the specified account
- [ ] Number count enforced by plan limit (`whatsapp_numbers`)
- [ ] `npm test` passes

---

### STEP 10: Template Management

**Goal:** Sync WhatsApp message templates from the API per connected number. Templates are scoped to a `whatsapp_account` because each WABA has its own independent template library. Read-only listing. Template detail with parameter info.

**Tasks:**
1. Create migration: `016_create_whatsapp_templates.js` (includes `whatsapp_account_id FK`)
2. Create service: `src/services/templates.service.js` — `syncForAccount`, `syncAll`, `list`, `getById`
3. Create controller and routes
4. Write tests

**Endpoints:**
```
# Scoped to a specific number
GET    /api/v1/:tenantSlug/whatsapp/:accountId/templates          — List templates for one number
GET    /api/v1/:tenantSlug/whatsapp/:accountId/templates/:id      — Detail with parameter info
POST   /api/v1/:tenantSlug/whatsapp/:accountId/templates/sync     — Force re-sync for that number

# Convenience: all templates across all of the tenant's numbers
GET    /api/v1/:tenantSlug/templates                              — List all templates (includes whatsapp_account info)
```

**Acceptance Criteria:**
- [ ] Sync fetches templates from WhatsApp API for the specified account and upserts by `wa_template_id`
- [ ] `syncAll` iterates every connected account for the tenant and syncs each
- [ ] Templates are read-only in our system (created via Meta Business Manager)
- [ ] Category filter: `marketing`, `utility`, `authentication`
- [ ] Status filter: `approved`, `pending`, `rejected`
- [ ] Webhook `template.status` events update the correct template (matched by `whatsapp_account_id` + `wa_template_id`)
- [ ] `npm test` passes

---

### STEP 11: Messaging Service (Send Messages)

**Goal:** Send text, template, and media messages via WhatsApp API. Auto-create contacts. Respect 24-hour window.

**Tasks:**
1. Create service: `src/services/messaging.service.js` — `sendText`, `sendTemplate`, `sendMedia`
2. Create message storage in conversations/messages tables (migration already in Step 12, but message-sending logic here)
3. Create controller and routes
4. Create validation schemas (phone, template params, media URL)
5. Write tests (mock WhatsApp API)

**Endpoints:**
```
POST   /api/v1/:tenantSlug/messages/send       — { accountId, phone, message } → text message
POST   /api/v1/:tenantSlug/messages/template    — { accountId, phone, templateId, parameters[] } → template message
POST   /api/v1/:tenantSlug/messages/media       — { accountId, phone, mediaUrl, caption, mediaType } → media message
```

**Key Behavior:**
- `accountId` specifies which WhatsApp number to send from; must belong to the tenant
- If `phone` doesn't belong to an existing contact → auto-create contact (type: "lead", source: "whatsapp")
- Conversation lookup uses `(contact_id, whatsapp_account_id)` — each number maintains its own conversation thread with a contact
- Text/media messages: only within 24-hour window (check last inbound message timestamp on that account's conversation)
- Template messages: can be sent anytime
- Store outbound message in `messages` table linked to conversation
- Return `{ messageId, contactId, conversationId, whatsappAccountId, status: "sent" }`

**Acceptance Criteria:**
- [ ] `accountId` must belong to the requesting tenant — invalid account returns 403
- [ ] Sending to unknown phone auto-creates contact
- [ ] Same contact on two different numbers creates two separate conversations
- [ ] Text message outside 24-hour window returns 400 with clear error
- [ ] Template message works anytime
- [ ] Media message validates supported types (image, video, document, audio)
- [ ] Response includes IDs for contact, conversation, account, and message
- [ ] `npm test` passes

---

### STEP 12: Live Chat (Conversations)

**Goal:** Conversation management, message history, real-time events, agent assignment, canned replies.

**Tasks:**
1. Create migrations: `017_create_conversations.js`, `018_create_messages.js`, `019_create_canned_replies.js`
2. Create data access for conversations, messages, canned replies
3. Create services
4. Create Socket.io setup: `src/realtime/socket.js`
5. Create controllers and routes
6. Create validation schemas
7. Write tests

**Endpoints:**
```
# Conversations
GET    /api/v1/:tenantSlug/conversations                  — List all conversations across ALL numbers (filterable: status, assigned_to, account_id)
GET    /api/v1/:tenantSlug/conversations/:id              — Detail with contact info + which number it came through
PATCH  /api/v1/:tenantSlug/conversations/:id/assign       — { userId } → assign agent
PATCH  /api/v1/:tenantSlug/conversations/:id/status       — { status } → open/resolved/closed
GET    /api/v1/:tenantSlug/conversations/:id/messages     — Message history (paginated, oldest first)
POST   /api/v1/:tenantSlug/conversations/:id/messages     — Send message in conversation (reply uses the conversation's whatsapp_account)

# Canned Replies
CRUD   /api/v1/:tenantSlug/canned-replies
```

**Real-Time Events (Socket.io):**
```
# Server → Client
conversation:new_message     — { conversationId, message }
conversation:status_update   — { conversationId, messageId, status }
conversation:assigned        — { conversationId, assignedTo }

# Client → Server
conversation:join            — Join room for a conversation
conversation:typing          — Typing indicator
```

**Acceptance Criteria:**
- [ ] Incoming WhatsApp messages create/update conversations and emit Socket events
- [ ] Agent can send messages within a conversation; reply is sent via the same number the conversation arrived on (`whatsapp_account_id` on the conversation)
- [ ] Conversations list defaults to all numbers; supports `?account_id=` to filter to one number
- [ ] Conversation detail includes `whatsappAccount: { id, label, displayPhone }` so the agent knows which line is active
- [ ] Conversations sorted by `last_message_at` descending
- [ ] Agent assignment emits real-time event
- [ ] Canned reply count enforced by plan limit
- [ ] Message history is paginated (default 50, cursor-based)
- [ ] `npm test` passes

---

### STEP 13: Campaign Manager

**Goal:** Create, schedule, and execute bulk message campaigns. Queue-based processing. Analytics.

**Tasks:**
1. Create migrations: `020_create_campaigns.js`, `021_create_campaign_recipients.js`
2. Install and configure BullMQ
3. Create data access layer
4. Create service: `src/services/campaigns.service.js`
5. Create job: `src/jobs/campaignDispatcher.job.js` — runs on schedule, picks ready campaigns, enqueues per-recipient jobs
6. Create job: `src/jobs/messageSender.job.js` — sends single message via WhatsApp API (rate-limited)
7. Create controller and routes
8. Create validation schemas
9. Write tests

**Endpoints:**
```
POST   /api/v1/:tenantSlug/campaigns                — Create (enforces plan limit); body includes { accountId, ... }
GET    /api/v1/:tenantSlug/campaigns                — List (filterable by status, account_id)
GET    /api/v1/:tenantSlug/campaigns/:id            — Detail + live stats (includes which number was used)
PUT    /api/v1/:tenantSlug/campaigns/:id            — Update (only draft)
POST   /api/v1/:tenantSlug/campaigns/:id/start      — Start or schedule
POST   /api/v1/:tenantSlug/campaigns/:id/pause      — Pause running campaign
POST   /api/v1/:tenantSlug/campaigns/:id/cancel     — Cancel
GET    /api/v1/:tenantSlug/campaigns/:id/recipients  — Recipient list with status (paginated)
```

**Queue Architecture:**
```
Campaign starts →
  CampaignDispatcher:
    1. Load target contacts (all / group / custom)
    2. Exclude opted-out and DND contacts
    3. Create campaign_recipient records (status: pending)
    4. Enqueue MessageSender jobs in batches of 50
    5. Update campaign status: running

  MessageSender (per recipient):
    1. Load campaign's whatsapp_account_id → decrypt access token for that account
    2. Call WhatsApp API (text/template/media based on campaign type)
    3. Update campaign_recipient status: sent/failed
    4. Increment campaign sent_count/failed_count

  Webhook delivery updates →
    Update campaign_recipient: delivered/read
    Increment campaign delivered_count/read_count
```

**Acceptance Criteria:**
- [ ] Campaign creation enforced by plan limit
- [ ] Only draft campaigns can be edited
- [ ] Starting a campaign targeting a group sends to all group members minus opted-out/DND
- [ ] Scheduled campaigns fire at `scheduled_at` time (checked by BullMQ repeatable job)
- [ ] Rate limiting: max 80 messages/second per WhatsApp account (configurable)
- [ ] Pausing stops the queue; resuming re-enqueues remaining recipients
- [ ] Campaign detail shows live counters: total, sent, delivered, read, failed
- [ ] `npm test` passes

---

### STEP 14: Bot Engine (Message Bots + Template Bots)

**Goal:** Keyword-triggered auto-replies. Template bots send templates on triggers. Business hours awareness.

**Tasks:**
1. Create migrations: `022_create_message_bots.js`, `023_create_template_bots.js`
2. Create service: `src/services/botEngine.service.js` — processes incoming messages against bot rules
3. Create data access and CRUD services for both bot types
4. Integrate bot engine into webhook message handler (from Step 9)
5. Create controllers and routes
6. Write tests

**Bot Processing Flow (on incoming message):**
```
Incoming message from contact →
  1. Load active message bots for tenant (ordered by priority)
  2. Match message text against trigger keywords (exact/contains/starts_with)
  3. First match wins → send response (text or media)
  4. If no message bot match → check template bots
  5. If no bot match → leave for human agent (conversation stays open)
  6. If business_hours_only=true and outside hours → skip bot
```

**Endpoints:**
```
# Message Bots
CRUD   /api/v1/:tenantSlug/message-bots       — (plan limit enforced)

# Template Bots
CRUD   /api/v1/:tenantSlug/template-bots      — (plan limit enforced)
```

**Acceptance Criteria:**
- [ ] Incoming message triggers matching bot and sends auto-reply
- [ ] Priority ordering: lower number = higher priority
- [ ] `exact` match: message === keyword (case-insensitive)
- [ ] `contains` match: message includes keyword
- [ ] `starts_with` match: message starts with keyword
- [ ] Business hours check (configurable per tenant in settings)
- [ ] Bot response is stored as a message with `sender_type: "bot"`
- [ ] Both bot types enforce plan limits
- [ ] `npm test` passes

---

### STEP 15: AI Features

**Goal:** AI prompt management. AI chat tools for agents (grammar, translate, tone). Optional AI bot mode.

**Tasks:**
1. Create migration: `024_create_ai_prompts.js`
2. Install `openai` SDK (or use fetch for Anthropic/Google)
3. Create service: `src/services/ai.service.js` — `complete`, `grammarFix`, `translate`, `adjustTone`
4. Create data access and CRUD for ai_prompts
5. Create controller and routes
6. Integrate AI into bot engine: if no bot matches and AI prompt is active → send to AI
7. Write tests (mock AI API)

**Endpoints:**
```
# AI Prompts
CRUD   /api/v1/:tenantSlug/ai-prompts         — (plan limit enforced)

# AI Tools (used by agents in chat)
POST   /api/v1/:tenantSlug/ai/grammar          — { text } → corrected text
POST   /api/v1/:tenantSlug/ai/translate         — { text, targetLanguage } → translated text
POST   /api/v1/:tenantSlug/ai/tone              — { text, tone } → adjusted text
POST   /api/v1/:tenantSlug/ai/complete          — { promptId, messages[] } → AI response
```

**Acceptance Criteria:**
- [ ] AI prompts enforce plan limit
- [ ] AI tools return processed text without sending it (agent decides to send)
- [ ] AI bot mode: when enabled, unmatched messages go to AI with system prompt + conversation context
- [ ] AI responses stored as messages with `sender_type: "bot"` and metadata `{ ai: true, model, promptId }`
- [ ] Token usage tracked per prompt
- [ ] `npm test` passes

---

### STEP 16: Admin Dashboard Data & Analytics

**Goal:** API endpoints that power the super admin dashboard. Stats, charts, tenant overview.

**Tasks:**
1. Create service: `src/services/analytics.service.js`
2. Create controller: `src/controllers/admin/dashboard.controller.js`
3. Create routes
4. Write tests

**Endpoints:**
```
GET /admin/dashboard/stats              — { totalTenants, activeTenants, totalCampaigns, totalContacts, totalMessages }
GET /admin/dashboard/tenant-growth      — Monthly tenant signups (last 12 months)
GET /admin/dashboard/campaign-activity  — Monthly campaigns created (last 12 months)
GET /admin/dashboard/top-plans          — Plans ranked by active subscription count
GET /admin/dashboard/recent-tenants     — Last 10 created tenants
```

**Acceptance Criteria:**
- [ ] Stats are computed from real data (not cached) for accuracy
- [ ] Growth charts return `[{ month: "2026-01", count: 5 }, ...]` format
- [ ] Top plans include plan name and active subscriber count
- [ ] All endpoints require super_admin role
- [ ] `npm test` passes

---

### STEP 17: Tenant Dashboard Data & Analytics

**Goal:** API endpoints for tenant's own dashboard. Usage stats, message volume, audience growth.

**Tasks:**
1. Create service: `src/services/tenantAnalytics.service.js`
2. Create controller and routes
3. Write tests

**Endpoints:**
```
GET /api/v1/:tenantSlug/dashboard/stats           — { contacts, campaigns, bots, templates, conversations } with plan limits
GET /api/v1/:tenantSlug/dashboard/message-volume   — Weekly message volume (sent vs delivered) last 8 weeks
GET /api/v1/:tenantSlug/dashboard/audience-growth   — Monthly contact growth last 6 months
GET /api/v1/:tenantSlug/dashboard/source-breakdown  — Contact count by source (pie chart data)
```

**Acceptance Criteria:**
- [ ] Stats include current usage AND plan limit for each feature
- [ ] Message volume returns `[{ week: "2026-W12", sent: 150, delivered: 140 }]`
- [ ] Audience growth returns `[{ month: "2026-01", total: 500, new: 50 }]`
- [ ] All data is tenant-scoped (no cross-tenant leakage)
- [ ] `npm test` passes

---

### STEP 18: External REST API (Tenant API Tokens)

**Goal:** Tenants can generate API tokens for external integrations. Same endpoints, token-based auth.

**Tasks:**
1. Create migration: `025_create_api_tokens.js`
2. Create service: `src/services/apiTokens.service.js`
3. Create middleware: `src/middleware/authenticateApiToken.js`
4. Create controller and routes for token management
5. Apply API token auth as alternative to JWT on tenant-scoped routes
6. Write tests

**Endpoints:**
```
# Token Management
GET    /api/v1/:tenantSlug/api-tokens        — List tokens (masked)
POST   /api/v1/:tenantSlug/api-tokens        — Create (returns full token ONCE)
DELETE /api/v1/:tenantSlug/api-tokens/:id     — Revoke

# External API Usage
# All existing /api/v1/:tenantSlug/* endpoints accept:
# Header: Authorization: Bearer <api_token>
```

**Acceptance Criteria:**
- [ ] Token shown in full only on creation (stored as hash)
- [ ] Expired tokens return 401
- [ ] Revoked tokens return 401
- [ ] `last_used_at` updated on each API call
- [ ] Rate limiting on token-based requests (configurable)
- [ ] `npm test` passes

---

## Final Project Structure

```
whatsapp-saas/
├── src/
│   ├── index.js                      # Server entry (listen)
│   ├── app.js                        # Express app factory
│   ├── config/
│   │   └── index.js                  # Env config with Zod validation
│   ├── database/
│   │   ├── connection.js             # Knex instance
│   │   ├── migrations/               # 025 migration files
│   │   └── seeds/                    # Permissions, super admin, sample data
│   ├── middleware/
│   │   ├── authenticate.js           # JWT verification
│   │   ├── authenticateApiToken.js   # API token verification
│   │   ├── resolveTenant.js          # Tenant from URL slug
│   │   ├── requirePermission.js      # Permission check
│   │   ├── checkPlanLimit.js         # Plan feature limit enforcement
│   │   ├── errorHandler.js           # Centralized error responses
│   │   ├── notFound.js               # 404 handler
│   │   └── validate.js               # Zod schema validation middleware
│   ├── routes/
│   │   ├── health.routes.js
│   │   ├── auth.routes.js
│   │   ├── admin/
│   │   │   ├── tenants.routes.js
│   │   │   ├── plans.routes.js
│   │   │   ├── subscriptions.routes.js
│   │   │   └── dashboard.routes.js
│   │   └── tenant/
│   │       ├── contacts.routes.js
│   │       ├── groups.routes.js
│   │       ├── sources.routes.js
│   │       ├── statuses.routes.js
│   │       ├── staff.routes.js
│   │       ├── roles.routes.js
│   │       ├── whatsapp.routes.js
│   │       ├── templates.routes.js
│   │       ├── messages.routes.js
│   │       ├── conversations.routes.js
│   │       ├── cannedReplies.routes.js
│   │       ├── campaigns.routes.js
│   │       ├── messageBots.routes.js
│   │       ├── templateBots.routes.js
│   │       ├── aiPrompts.routes.js
│   │       ├── ai.routes.js
│   │       ├── dashboard.routes.js
│   │       ├── subscription.routes.js
│   │       └── apiTokens.routes.js
│   ├── controllers/
│   │   ├── auth.controller.js
│   │   ├── admin/
│   │   │   ├── tenants.controller.js
│   │   │   ├── plans.controller.js
│   │   │   ├── subscriptions.controller.js
│   │   │   └── dashboard.controller.js
│   │   └── tenant/
│   │       ├── contacts.controller.js
│   │       ├── groups.controller.js
│   │       ├── sources.controller.js
│   │       ├── statuses.controller.js
│   │       ├── staff.controller.js
│   │       ├── roles.controller.js
│   │       ├── whatsapp.controller.js
│   │       ├── templates.controller.js
│   │       ├── messages.controller.js
│   │       ├── conversations.controller.js
│   │       ├── cannedReplies.controller.js
│   │       ├── campaigns.controller.js
│   │       ├── messageBots.controller.js
│   │       ├── templateBots.controller.js
│   │       ├── aiPrompts.controller.js
│   │       ├── ai.controller.js
│   │       ├── dashboard.controller.js
│   │       ├── subscription.controller.js
│   │       └── apiTokens.controller.js
│   ├── services/
│   │   ├── auth.service.js
│   │   ├── tenants.service.js
│   │   ├── plans.service.js
│   │   ├── subscriptions.service.js
│   │   ├── staff.service.js
│   │   ├── roles.service.js
│   │   ├── contacts.service.js
│   │   ├── groups.service.js
│   │   ├── whatsapp.service.js
│   │   ├── templates.service.js
│   │   ├── messaging.service.js
│   │   ├── conversations.service.js
│   │   ├── campaigns.service.js
│   │   ├── botEngine.service.js
│   │   ├── ai.service.js
│   │   ├── analytics.service.js
│   │   ├── tenantAnalytics.service.js
│   │   └── apiTokens.service.js
│   ├── data/                          # Data access layer (Knex queries)
│   │   ├── users.data.js
│   │   ├── tenants.data.js
│   │   ├── plans.data.js
│   │   ├── subscriptions.data.js
│   │   ├── roles.data.js
│   │   ├── contacts.data.js
│   │   ├── groups.data.js
│   │   ├── sources.data.js
│   │   ├── statuses.data.js
│   │   ├── whatsappAccounts.data.js
│   │   ├── templates.data.js
│   │   ├── conversations.data.js
│   │   ├── messages.data.js
│   │   ├── cannedReplies.data.js
│   │   ├── campaigns.data.js
│   │   ├── campaignRecipients.data.js
│   │   ├── messageBots.data.js
│   │   ├── templateBots.data.js
│   │   ├── aiPrompts.data.js
│   │   ├── refreshTokens.data.js
│   │   ├── apiTokens.data.js
│   │   └── auditLogs.data.js
│   ├── validation/                    # Zod schemas
│   │   ├── auth.validation.js
│   │   ├── tenants.validation.js
│   │   ├── plans.validation.js
│   │   ├── contacts.validation.js
│   │   ├── campaigns.validation.js
│   │   ├── bots.validation.js
│   │   ├── messages.validation.js
│   │   └── common.validation.js       # Shared: pagination, UUID, phone
│   ├── jobs/                          # BullMQ workers
│   │   ├── campaignDispatcher.job.js
│   │   ├── messageSender.job.js
│   │   └── templateSync.job.js
│   ├── webhooks/
│   │   └── whatsapp.webhook.js
│   ├── realtime/
│   │   └── socket.js                  # Socket.io setup + event handlers
│   └── utils/
│       ├── AppError.js
│       ├── planLimits.js
│       ├── encryption.js              # Encrypt/decrypt access tokens
│       ├── pagination.js              # Standard paginated response helper
│       └── logger.js                  # Winston logger
├── tests/
│   ├── setup.js                       # Global test setup (DB connect, migrate, seed)
│   ├── teardown.js                    # Global teardown (drop test DB)
│   ├── helpers/
│   │   ├── auth.helper.js             # Login and get token for tests
│   │   ├── factory.js                 # Create test tenants, users, contacts, etc.
│   │   └── request.js                 # Supertest wrapper with auth
│   ├── unit/
│   │   ├── services/
│   │   └── middleware/
│   └── integration/
│       ├── health.test.js
│       ├── auth.test.js
│       ├── admin/
│       │   ├── tenants.test.js
│       │   ├── plans.test.js
│       │   └── subscriptions.test.js
│       └── tenant/
│           ├── contacts.test.js
│           ├── groups.test.js
│           ├── campaigns.test.js
│           ├── conversations.test.js
│           ├── bots.test.js
│           └── ai.test.js
├── .env.example
├── .env.test
├── .eslintrc.js
├── jest.config.js
├── knexfile.js
├── package.json
└── README.md
```

---

## Quality Rules (Enforced at Every Step)

1. **TDD where possible:** Write or update tests before or alongside implementation.
2. **Every route must have:**
   - Unit tests for validation and business logic
   - Integration tests hitting the real route against a test database
3. **Fail the step if:**
   - Tests do not run from `npm test`
   - No coverage for happy-path and main error cases
   - Code does not handle common errors (DB down, invalid input, unauthorized, tenant not found, plan limit exceeded)
4. **Code expectations:**
   - Layered: `routes → controllers → services → data access`
   - `async/await` and centralized error handling middleware
   - All payloads validated with Zod before reaching controller logic
   - All tenant-scoped queries include `tenant_id` — never leak cross-tenant data
5. **Work iteratively:** Finish one module with tests before starting the next.
6. **Self-check before declaring a step complete:**
   - Are all new functions covered by at least one test?
   - Are obvious edge cases handled (empty input, duplicate, not found, unauthorized)?
   - Are errors passed through the error middleware?
   - Do route signatures match test expectations?
   - List any known risks or TODOs — do not hide gaps.
