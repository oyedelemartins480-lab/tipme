-- Tip Me schema. The platform never stores balances: money moves through Paystack split payments.
CREATE TABLE users (
  id          TEXT PRIMARY KEY,
  google_sub  TEXT UNIQUE NOT NULL,
  email       TEXT NOT NULL,
  name        TEXT,
  created_at  INTEGER NOT NULL
);

CREATE TABLE profiles (
  user_id         TEXT PRIMARY KEY REFERENCES users(id),
  handle          TEXT UNIQUE NOT NULL,
  display_name    TEXT NOT NULL,
  bio             TEXT NOT NULL DEFAULT '',
  avatar_url      TEXT NOT NULL DEFAULT '',
  accent          TEXT NOT NULL DEFAULT '#C2410C',
  amounts_json    TEXT NOT NULL DEFAULT '[500,1000,2000,5000]',
  bank_code       TEXT NOT NULL DEFAULT '',
  bank_name       TEXT NOT NULL DEFAULT '',
  account_name    TEXT NOT NULL DEFAULT '',
  account_last4   TEXT NOT NULL DEFAULT '',
  subaccount_code TEXT NOT NULL DEFAULT '',
  status          TEXT NOT NULL DEFAULT 'active',   -- active | paused | suspended
  notify_email    INTEGER NOT NULL DEFAULT 1,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);

CREATE TABLE tips (
  id                 TEXT PRIMARY KEY,
  reference          TEXT UNIQUE NOT NULL,
  creator_id         TEXT NOT NULL REFERENCES users(id),
  amount_kobo        INTEGER NOT NULL,    -- the tip the supporter chose
  platform_tip_kobo  INTEGER NOT NULL DEFAULT 0,
  total_kobo         INTEGER NOT NULL,    -- what the supporter pays
  fee_kobo           INTEGER NOT NULL DEFAULT 0,  -- Paystack fee, filled when paid
  covered_fee        INTEGER NOT NULL DEFAULT 0,
  status             TEXT NOT NULL DEFAULT 'pending',  -- pending | paid | failed | flagged
  channel            TEXT NOT NULL DEFAULT '',
  supporter_name     TEXT NOT NULL DEFAULT '',
  supporter_email    TEXT NOT NULL DEFAULT '',
  message            TEXT NOT NULL DEFAULT '',
  hidden             INTEGER NOT NULL DEFAULT 0,
  src                TEXT NOT NULL DEFAULT '',  -- page | embed
  created_at         INTEGER NOT NULL,
  paid_at            INTEGER
);
CREATE INDEX idx_tips_creator ON tips(creator_id, created_at DESC);
CREATE INDEX idx_tips_status ON tips(status, created_at);

CREATE TABLE webhook_events (
  id           TEXT PRIMARY KEY,
  reference    TEXT NOT NULL,
  event        TEXT NOT NULL,
  received_at  INTEGER NOT NULL
);

CREATE TABLE reports (
  id          TEXT PRIMARY KEY,
  handle      TEXT NOT NULL,
  reason      TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);
