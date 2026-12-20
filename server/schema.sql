-- Idempotent schema. Runs on every start.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'staff')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  disabled_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS login_attempts (
  username TEXT PRIMARY KEY,
  fail_count INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  letterhead JSONB NOT NULL DEFAULT '{}'::jsonb,
  message_template TEXT NOT NULL DEFAULT '',
  email_subject_template TEXT NOT NULL DEFAULT '',
  next_ref_no INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS contacts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  designation TEXT NOT NULL DEFAULT '',
  groups TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_contacts_phone ON contacts(phone);
CREATE INDEX IF NOT EXISTS idx_contacts_name ON contacts(lower(name));

CREATE TABLE IF NOT EXISTS letters (
  id TEXT PRIMARY KEY,
  ref_no TEXT NOT NULL DEFAULT '',
  letter_date DATE NOT NULL,
  to_text TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  include_signature BOOLEAN NOT NULL DEFAULT true,
  merge_attachments BOOLEAN NOT NULL DEFAULT true,
  pdf_key TEXT,
  pdf_built_at TIMESTAMPTZ,
  author_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_letters_created ON letters(created_at DESC);

CREATE TABLE IF NOT EXISTS attachments (
  id TEXT PRIMARY KEY,
  letter_id TEXT NOT NULL REFERENCES letters(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  mime TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  file_key TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_att_letter ON attachments(letter_id, position);

-- One row per (letter, recipient). The token gives that recipient their own link,
-- so we can see who opened it. Sending again reuses the same row and link.
CREATE TABLE IF NOT EXISTS deliveries (
  id TEXT PRIMARY KEY,
  letter_id TEXT NOT NULL REFERENCES letters(id) ON DELETE CASCADE,
  contact_id TEXT REFERENCES contacts(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  token TEXT NOT NULL UNIQUE,
  revoked_at TIMESTAMPTZ,
  first_opened_at TIMESTAMPTZ,
  last_opened_at TIMESTAMPTZ,
  open_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (letter_id, contact_id)
);
CREATE INDEX IF NOT EXISTS idx_deliveries_letter ON deliveries(letter_id);
CREATE INDEX IF NOT EXISTS idx_deliveries_contact ON deliveries(contact_id);

-- Every send attempt (WhatsApp tap, SMS tap, email sent, share sheet).
CREATE TABLE IF NOT EXISTS send_events (
  id TEXT PRIMARY KEY,
  delivery_id TEXT NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
  letter_id TEXT NOT NULL REFERENCES letters(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('whatsapp', 'sms', 'email', 'share', 'copy')),
  status TEXT NOT NULL DEFAULT 'opened_app',
  detail TEXT NOT NULL DEFAULT '',
  actor_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_send_letter ON send_events(letter_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_send_created ON send_events(created_at DESC);

CREATE TABLE IF NOT EXISTS files (
  key TEXT PRIMARY KEY,
  mime TEXT NOT NULL,
  data BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS pdf_key TEXT;

-- Thank-you cards ("धन्यवाद") sent to people whose work was done, with feedback.
ALTER TABLE settings ADD COLUMN IF NOT EXISTS thanks JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS thanks (
  id TEXT PRIMARY KEY,
  contact_id TEXT REFERENCES contacts(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  work TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  photo TEXT NOT NULL DEFAULT '',
  token TEXT NOT NULL UNIQUE,
  card_key TEXT,
  first_opened_at TIMESTAMPTZ,
  last_opened_at TIMESTAMPTZ,
  open_count INTEGER NOT NULL DEFAULT 0,
  rating INTEGER,
  feedback TEXT NOT NULL DEFAULT '',
  feedback_at TIMESTAMPTZ,
  author_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_thanks_created ON thanks(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_thanks_contact ON thanks(contact_id);

CREATE TABLE IF NOT EXISTS thank_events (
  id TEXT PRIMARY KEY,
  thank_id TEXT NOT NULL REFERENCES thanks(id) ON DELETE CASCADE,
  channel TEXT NOT NULL,
  actor_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_thank_events ON thank_events(thank_id, created_at DESC);

-- Birthdays (day + month; year optional) and birthday greeting cards (thanks.kind = 'birthday').
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS birth_day INTEGER;
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS birth_month INTEGER;
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS birth_year INTEGER;
CREATE INDEX IF NOT EXISTS idx_contacts_birthday ON contacts(birth_month, birth_day);
ALTER TABLE thanks ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'thanks';

-- Photos: a contact's own photo (used on their birthday card) and photos of the work on thank-you cards.
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS photo_key TEXT;
ALTER TABLE thanks ADD COLUMN IF NOT EXISTS work_photos JSONB NOT NULL DEFAULT '[]'::jsonb;
-- Old default texts → new wording (only if never customised).
UPDATE settings SET thanks = thanks - 'cardLine' WHERE thanks->>'cardLine' = 'आपण दाखवलेल्या विश्वासाबद्दल मनःपूर्वक आभार. सेवेसाठी सदैव तत्पर.';

-- Per-card word before the name ("प्रिय", "आदरणीय", or nothing). NULL = the default from settings.
ALTER TABLE thanks ADD COLUMN IF NOT EXISTS salutation TEXT;
-- Cards are re-drawn when the design version changes.
ALTER TABLE thanks ADD COLUMN IF NOT EXISTS card_ver INTEGER NOT NULL DEFAULT 0;
