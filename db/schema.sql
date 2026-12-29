-- Event booking system schema (PostgreSQL). Applied when the app starts; every statement is idempotent.

CREATE TABLE IF NOT EXISTS bookings (
  id               SERIAL PRIMARY KEY,
  seq              INTEGER NOT NULL UNIQUE,          -- numeric part of BookingRef
  booking_ref      TEXT NOT NULL UNIQUE,             -- e.g. OH2ABC-7
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  callsign         TEXT NOT NULL,
  name             TEXT NOT NULL,
  email            TEXT NOT NULL,
  phone            TEXT NOT NULL DEFAULT '',
  country          TEXT NOT NULL DEFAULT '',
  type             TEXT NOT NULL CHECK (type IN ('room','camper','tent','singlebed','dayvisitor','vendor')),
  room_id          TEXT NOT NULL DEFAULT '',
  room_ref         TEXT NOT NULL,                    -- primary booking_ref of the room/spot
  is_primary       BOOLEAN NOT NULL DEFAULT false,
  extra_nights     TEXT NOT NULL DEFAULT '',         -- comma-separated extra-night keys from the event structure
  nights           TEXT NOT NULL DEFAULT '',         -- per-night mode: core nights booked (day keys); empty = all core nights
  visitor_days     TEXT NOT NULL DEFAULT '',         -- day visitors: comma-separated day keys
  full_board       BOOLEAN NOT NULL DEFAULT false,   -- meal package
  dietary          TEXT NOT NULL DEFAULT '',
  shirt_size       TEXT NOT NULL DEFAULT '',
  total_price      NUMERIC(8,2) NOT NULL DEFAULT 0,  -- in `currency`
  price_breakdown  TEXT NOT NULL DEFAULT '',
  status           TEXT NOT NULL DEFAULT 'CONFIRMED'
                   CHECK (status IN ('CONFIRMED','CHECKED_IN','NEEDS_ATTENTION','CANCELLED')),
  room_number      TEXT NOT NULL DEFAULT '',
  org_comment      TEXT NOT NULL DEFAULT '',
  publish_consent  BOOLEAN NOT NULL DEFAULT true,    -- show callsign and first name on the public list
  solo_room        BOOLEAN NOT NULL DEFAULT false,
  is_organizer     BOOLEAN NOT NULL DEFAULT false,
  free_text        TEXT NOT NULL DEFAULT '',
  privacy_ack_at   TIMESTAMPTZ,                      -- when the person confirmed the privacy notice
  language         TEXT NOT NULL DEFAULT '',         -- language used when booking (emails use it); '' = event default
  currency         TEXT NOT NULL DEFAULT 'EUR',      -- native currency of the event when booked
  display_currency TEXT NOT NULL DEFAULT '',         -- extra currency the guest picked for an indicative conversion
  display_rate     NUMERIC(18,8)                     -- its rate (units per 1 native unit), fixed when booked
);

-- One active booking per callsign (cancelled bookings do not block a new one)
CREATE UNIQUE INDEX IF NOT EXISTS bookings_active_callsign_uq
  ON bookings (callsign) WHERE status <> 'CANCELLED';
CREATE INDEX IF NOT EXISTS bookings_room_ref_idx ON bookings (room_ref);
CREATE INDEX IF NOT EXISTS bookings_room_id_idx  ON bookings (room_id);

-- Admin-editable settings (key/value)
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Diagnostic and audit log
CREATE TABLE IF NOT EXISTS event_log (
  id         BIGSERIAL PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  level      TEXT NOT NULL,
  event      TEXT NOT NULL,
  callsign   TEXT NOT NULL DEFAULT '',
  detail     TEXT NOT NULL DEFAULT ''
);

-- Event identity and branding, edited in the admin panel ("Event setup").
-- Single row (id = 1). While the row does not exist the app shows a "not set up yet" page.
CREATE TABLE IF NOT EXISTS event_config (
  id         SMALLINT PRIMARY KEY CHECK (id = 1),
  config     JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Room catalog (editable in the admin panel). Seeded from src/config.js defaults on first start.
-- price_eur is the price in the event's native currency.
CREATE TABLE IF NOT EXISTS room_types (
  id         TEXT PRIMARY KEY,
  sort       INTEGER NOT NULL DEFAULT 0,
  persons    INTEGER NOT NULL CHECK (persons BETWEEN 1 AND 20),
  count      INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
  price_eur  NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (price_eur >= 0),
  note_en    TEXT NOT NULL,
  note_fi    TEXT NOT NULL DEFAULT ''  -- no longer used (see translations)
);

-- Event structure (days, extra nights, meal package), edited in the admin panel.
CREATE TABLE IF NOT EXISTS event_structure (
  id SMALLINT PRIMARY KEY CHECK (id = 1),
  structure JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Admin-edited texts per language (overrides of the built-in catalog and translated event content)
CREATE TABLE IF NOT EXISTS translations (
  lang       TEXT NOT NULL,
  key        TEXT NOT NULL,
  value      TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (lang, key)
);

-- Room types used to have a separate Finnish description; it is now an ordinary translation like every other event text.
INSERT INTO translations (lang, key, value)
  SELECT 'fi', 'content.room.' || id || '.note', note_fi FROM room_types WHERE note_fi <> ''
  ON CONFLICT (lang, key) DO NOTHING;
UPDATE room_types SET note_fi = '' WHERE note_fi <> '';

-- Exchange rates for the extra display currencies (event_config.CURRENCIES). The event has one native currency
-- (event_config.CURRENCY, default EUR). rate = units of `code` per 1 unit of `base` (the native currency when saved).
CREATE TABLE IF NOT EXISTS currency_rates (
  code        TEXT PRIMARY KEY,
  rate        NUMERIC(18,8) NOT NULL CHECK (rate > 0),
  manual      BOOLEAN NOT NULL DEFAULT true,        -- true = entered by hand, kept when fetching ECB rates
  base        TEXT NOT NULL DEFAULT 'EUR',
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Payment tracking. Today payment happens at the event: the admin marks bookings as paid.
-- (Online payment via Stripe/SumUp can set the same field later.)
-- set by the language filter: the booking is kept off public lists until the organizer clears it
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS flagged BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'UNPAID';
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;
DO $$ BEGIN
  ALTER TABLE bookings ADD CONSTRAINT bookings_payment_status_chk CHECK (payment_status IN ('UNPAID','PAID','WAIVED'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Optional extras the organizer offers (meals, excursions, workshops ...), edited in Event setup.
-- capacity 0 = unlimited. closes = last day guests can add it (empty = until registration closes).
CREATE TABLE IF NOT EXISTS addons (
  id          TEXT PRIMARY KEY,
  sort        INTEGER NOT NULL DEFAULT 0,
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price       NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (price >= 0),
  max_qty     INTEGER NOT NULL DEFAULT 1 CHECK (max_qty BETWEEN 1 AND 20),
  capacity    INTEGER NOT NULL DEFAULT 0 CHECK (capacity >= 0),
  closes      DATE,
  enabled     BOOLEAN NOT NULL DEFAULT true
);

-- What each booking chose. name and unit_price are a snapshot, so history survives catalog edits.
CREATE TABLE IF NOT EXISTS booking_addons (
  booking_id  INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  addon_id    TEXT NOT NULL,
  qty         INTEGER NOT NULL CHECK (qty >= 1),
  unit_price  NUMERIC(10,2) NOT NULL,
  name        TEXT NOT NULL,
  PRIMARY KEY (booking_id, addon_id)
);

-- Vendor spaces (flea market tables, trunk sales, booths ...) are catalog rows of kind 'vendor': the same table, plus
-- type, day, times, size, power, location, a pricing mode and a question the booker answers (what will you sell/demo?).
-- pricing: item = price x quantity, metre = price x metres (quantity is the number of metres), day = price x quantity x event days
-- (when the space is not tied to one day).
ALTER TABLE addons ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'extra';
ALTER TABLE addons ADD COLUMN IF NOT EXISTS space_type TEXT NOT NULL DEFAULT '';
ALTER TABLE addons ADD COLUMN IF NOT EXISTS day_key TEXT NOT NULL DEFAULT '';
ALTER TABLE addons ADD COLUMN IF NOT EXISTS starts TEXT NOT NULL DEFAULT '';
ALTER TABLE addons ADD COLUMN IF NOT EXISTS ends TEXT NOT NULL DEFAULT '';
ALTER TABLE addons ADD COLUMN IF NOT EXISTS size TEXT NOT NULL DEFAULT '';
ALTER TABLE addons ADD COLUMN IF NOT EXISTS power TEXT NOT NULL DEFAULT '';
ALTER TABLE addons ADD COLUMN IF NOT EXISTS location TEXT NOT NULL DEFAULT '';
ALTER TABLE addons ADD COLUMN IF NOT EXISTS pricing TEXT NOT NULL DEFAULT 'item';
ALTER TABLE addons ADD COLUMN IF NOT EXISTS unit TEXT NOT NULL DEFAULT '';
ALTER TABLE addons ADD COLUMN IF NOT EXISTS prompt TEXT NOT NULL DEFAULT '';
ALTER TABLE addons ADD COLUMN IF NOT EXISTS prompt_required BOOLEAN NOT NULL DEFAULT false;
DO $$ BEGIN
  ALTER TABLE addons ADD CONSTRAINT addons_kind_chk CHECK (kind IN ('extra','vendor'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE addons ADD CONSTRAINT addons_pricing_chk CHECK (pricing IN ('item','metre','day'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
-- The booker's answer to the space's question (what will you sell or show?)
ALTER TABLE booking_addons ADD COLUMN IF NOT EXISTS note TEXT NOT NULL DEFAULT '';

-- Booking type 'vendor' (vendor-only registration, no accommodation). The original CHECK did not list it.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'bookings_type_check' AND pg_get_constraintdef(oid) NOT LIKE '%vendor%') THEN
    ALTER TABLE bookings DROP CONSTRAINT bookings_type_check;
    ALTER TABLE bookings ADD CONSTRAINT bookings_type_check CHECK (type IN ('room','camper','tent','singlebed','dayvisitor','vendor'));
  END IF;
END $$;

-- Names that get an entry ticket besides the contact person (vendor helpers and companions). Supplied by the booker.
CREATE TABLE IF NOT EXISTS booking_tickets (
  booking_id  INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  sort        INTEGER NOT NULL,
  name        TEXT NOT NULL,
  PRIMARY KEY (booking_id, sort)
);

-- ---- Public API (see docs/API.md) ----
-- Named API keys. Only a SHA-256 hash of the key is stored; the key itself is shown once when it is created.
-- scopes: stats (no personal data), bookings:read, bookings:write.
CREATE TABLE IF NOT EXISTS api_keys (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  prefix        TEXT NOT NULL,                      -- first characters of the key, to recognise it in the list
  key_hash      TEXT NOT NULL UNIQUE,
  scopes        TEXT NOT NULL,                      -- comma-separated
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at    TIMESTAMPTZ,
  last_used_at  TIMESTAMPTZ,
  request_count BIGINT NOT NULL DEFAULT 0,
  revoked_at    TIMESTAMPTZ
);

-- Idempotency-Key support for POST /api/v1/bookings: the stored response is replayed on a retry (kept 24 hours).
CREATE TABLE IF NOT EXISTS api_idempotency (
  key_id       INTEGER NOT NULL REFERENCES api_keys(id) ON DELETE CASCADE,
  idem_key     TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  status_code  INTEGER,
  response     JSONB,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (key_id, idem_key)
);

-- Webhook endpoints. secret signs every delivery (HMAC-SHA256), payload 'full' or 'minimal' (no personal data).
CREATE TABLE IF NOT EXISTS webhooks (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  url           TEXT NOT NULL,
  secret        TEXT NOT NULL,
  events        TEXT NOT NULL,                      -- comma-separated event types
  payload       TEXT NOT NULL DEFAULT 'full' CHECK (payload IN ('full','minimal')),
  enabled       BOOLEAN NOT NULL DEFAULT true,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_status   TEXT NOT NULL DEFAULT '',
  last_at       TIMESTAMPTZ,
  failures      INTEGER NOT NULL DEFAULT 0          -- consecutive failed deliveries
);

-- Delivery queue and log. The payload is removed once a delivery has succeeded (it holds personal data).
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id              UUID PRIMARY KEY,
  webhook_id      INTEGER NOT NULL REFERENCES webhooks(id) ON DELETE CASCADE,
  event           TEXT NOT NULL,
  booking_ref     TEXT NOT NULL DEFAULT '',
  payload         TEXT,
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','ok','failed')),
  attempts        INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_code       INTEGER,
  last_error      TEXT NOT NULL DEFAULT '',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at     TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS webhook_deliveries_due_idx ON webhook_deliveries (next_attempt_at) WHERE status = 'pending';

-- ---- Admin accounts with two-factor authentication (see docs/ADMIN-GUIDE.md) ----
-- Named users replace the shared admin/setup passwords. role: setup (event setup + bookings) or admin (bookings only).
-- Secrets: password_hash is scrypt; totp_secret is AES-256-GCM encrypted with a key derived from SESSION_SECRET;
-- recovery codes and invite/reset tokens are stored only as SHA-256 hashes.
CREATE TABLE IF NOT EXISTS admin_users (
  id               SERIAL PRIMARY KEY,
  email            TEXT NOT NULL,
  name             TEXT NOT NULL DEFAULT '',
  role             TEXT NOT NULL CHECK (role IN ('setup','admin')),
  password_hash    TEXT NOT NULL DEFAULT '',
  totp_secret      TEXT NOT NULL DEFAULT '',
  totp_enabled     BOOLEAN NOT NULL DEFAULT false,
  totp_last_step   BIGINT NOT NULL DEFAULT 0,
  email_otp_enabled BOOLEAN NOT NULL DEFAULT false,
  recovery_codes   JSONB NOT NULL DEFAULT '[]',
  disabled         BOOLEAN NOT NULL DEFAULT false,
  token_hash       TEXT NOT NULL DEFAULT '',
  token_kind       TEXT NOT NULL DEFAULT '',
  token_expires    TIMESTAMPTZ,
  failed_logins    INTEGER NOT NULL DEFAULT 0,
  locked_until     TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_login_at    TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS admin_users_email_idx ON admin_users (lower(email));

CREATE TABLE IF NOT EXISTS admin_passkeys (
  id           SERIAL PRIMARY KEY,
  user_id      INTEGER NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  cred_id      TEXT NOT NULL UNIQUE,
  public_key   TEXT NOT NULL,
  counter      BIGINT NOT NULL DEFAULT 0,
  transports   TEXT NOT NULL DEFAULT '',
  name         TEXT NOT NULL DEFAULT '',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at TIMESTAMPTZ
);

-- Login sessions. stage: mfa (password ok, waiting for the second factor), enrol (password ok, must set up 2FA), ok (fully signed in).
CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash  TEXT PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  stage       TEXT NOT NULL CHECK (stage IN ('mfa','enrol','ok')),
  meta        JSONB NOT NULL DEFAULT '{}',
  ip          TEXT NOT NULL DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at  TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS admin_sessions_user_idx ON admin_sessions (user_id);

-- ---- Front page (event home page) ----
-- Uploaded pictures (hero, highlights, gallery, partner logos). Stored in the database so they are part of every backup.
CREATE TABLE IF NOT EXISTS site_images (
  id         SERIAL PRIMARY KEY,
  mime       TEXT NOT NULL CHECK (mime IN ('image/png','image/jpeg','image/webp')),
  data       BYTEA NOT NULL,
  bytes      INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Highlight cards ("magician, bearded lady ...") and gallery pictures, in the order shown.
-- the same table also holds the safety plan PDF
ALTER TABLE site_images DROP CONSTRAINT IF EXISTS site_images_mime_check;
ALTER TABLE site_images ADD CONSTRAINT site_images_mime_check CHECK (mime IN ('image/png','image/jpeg','image/webp','application/pdf'));

CREATE TABLE IF NOT EXISTS frontpage_items (
  id         SERIAL PRIMARY KEY,
  kind       TEXT NOT NULL CHECK (kind IN ('highlight','gallery')),
  sort       INTEGER NOT NULL DEFAULT 0,
  title      TEXT NOT NULL DEFAULT '',
  body       TEXT NOT NULL DEFAULT '',
  when_text  TEXT NOT NULL DEFAULT '',
  image_id   INTEGER REFERENCES site_images(id) ON DELETE SET NULL,
  enabled    BOOLEAN NOT NULL DEFAULT true
);

-- The event programme. addon_id links an entry that needs a sign-up to an extra (places and price live there).
CREATE TABLE IF NOT EXISTS schedule_items (
  id        SERIAL PRIMARY KEY,
  day       TEXT NOT NULL,
  starts    TEXT NOT NULL,
  ends      TEXT NOT NULL DEFAULT '',
  title     TEXT NOT NULL,
  location  TEXT NOT NULL DEFAULT '',
  speaker   TEXT NOT NULL DEFAULT '',
  body      TEXT NOT NULL DEFAULT '',
  addon_id  TEXT NOT NULL DEFAULT '',
  seats     INTEGER NOT NULL DEFAULT 0,
  enabled   BOOLEAN NOT NULL DEFAULT true
);
ALTER TABLE schedule_items ADD COLUMN IF NOT EXISTS featured BOOLEAN NOT NULL DEFAULT false;   -- highlighted on the front page

-- Personal links for signing up to programme items after registering (only a hash of the token is stored).
CREATE TABLE IF NOT EXISTS signup_links (
  token_hash TEXT PRIMARY KEY,
  booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('request','invite')),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- What had been paid when a later sign-up raised the total of a PAID booking
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS paid_total NUMERIC(8,2);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS company TEXT NOT NULL DEFAULT '';   -- vendors: company or organisation name (optional)

-- Partners, sponsors and advertisers shown at the bottom of the front page.
-- source 'organizer': added by the organizer. source 'booking': created when a vendor books an advertising slot; the vendor fills in
-- name, link, text and logo on a private page (token) and the organizer approves before anything is shown.
CREATE TABLE IF NOT EXISTS partners (
  id         SERIAL PRIMARY KEY,
  sort       INTEGER NOT NULL DEFAULT 0,
  tier       TEXT NOT NULL DEFAULT 'standard' CHECK (tier IN ('gold','silver','standard')),
  name       TEXT NOT NULL DEFAULT '',
  url        TEXT NOT NULL DEFAULT '',
  blurb      TEXT NOT NULL DEFAULT '',
  image_id   INTEGER REFERENCES site_images(id) ON DELETE SET NULL,
  status     TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  source     TEXT NOT NULL DEFAULT 'organizer' CHECK (source IN ('organizer','booking')),
  booking_id INTEGER REFERENCES bookings(id) ON DELETE CASCADE,
  token      TEXT UNIQUE,
  submitted  BOOLEAN NOT NULL DEFAULT false,
  uploads    INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Online payments with the organizer's own accounts (see src/payments/). API keys in `config` are encrypted.
CREATE TABLE IF NOT EXISTS payment_settings (
  id         SMALLINT PRIMARY KEY CHECK (id = 1),
  config     JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- One row per payment attempt. No card or account data: only the provider's own identifiers.
CREATE TABLE IF NOT EXISTS payments (
  id           SERIAL PRIMARY KEY,
  booking_id   INTEGER REFERENCES bookings(id) ON DELETE CASCADE, -- NULL = the organizer's test payment
  provider     TEXT NOT NULL,
  provider_ref TEXT,                               -- Stripe checkout session id / PayPal order id
  capture_ref  TEXT NOT NULL DEFAULT '',           -- Stripe payment intent / PayPal capture id (for refunds)
  amount       NUMERIC(10,2) NOT NULL,
  refunded     NUMERIC(10,2) NOT NULL DEFAULT 0,
  currency     TEXT NOT NULL,
  test         BOOLEAN NOT NULL DEFAULT false,
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','failed')),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_at      TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS payments_ref_uq ON payments (provider, provider_ref) WHERE provider_ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS payments_booking_idx ON payments (booking_id);
