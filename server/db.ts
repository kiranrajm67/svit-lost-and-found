import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_DATA_DIR = path.join(APP_ROOT, 'data');
const DEFAULT_UPLOAD_DIR = path.join(APP_ROOT, 'uploads');
const FALLBACK_ROOT = path.join(os.tmpdir(), 'svit-lost-and-found');

function isWritableDir(dir: string): boolean {
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.accessSync(dir, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

function isWritableFileOrMissing(filePath: string): boolean {
  if (!fs.existsSync(filePath)) return true;
  try {
    fs.accessSync(filePath, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

const defaultDbPath = path.join(DEFAULT_DATA_DIR, 'lost_and_found.db');
const canUseDefaultData =
  isWritableDir(DEFAULT_DATA_DIR) && isWritableFileOrMissing(defaultDbPath);

const DATA_DIR = canUseDefaultData
  ? DEFAULT_DATA_DIR
  : path.join(FALLBACK_ROOT, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const DB_PATH = path.join(DATA_DIR, 'lost_and_found.db');
if (!canUseDefaultData && !fs.existsSync(DB_PATH) && fs.existsSync(defaultDbPath)) {
  try {
    fs.copyFileSync(defaultDbPath, DB_PATH);
  } catch {
    // Proceed with fresh database initialization if source cannot be copied
  }
}

const canUseDefaultUploads = isWritableDir(DEFAULT_UPLOAD_DIR);
export const UPLOAD_DIR = canUseDefaultUploads
  ? DEFAULT_UPLOAD_DIR
  : path.join(FALLBACK_ROOT, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

if (!canUseDefaultUploads && fs.existsSync(DEFAULT_UPLOAD_DIR)) {
  try {
    for (const entry of fs.readdirSync(DEFAULT_UPLOAD_DIR)) {
      const src = path.join(DEFAULT_UPLOAD_DIR, entry);
      const dst = path.join(UPLOAD_DIR, entry);
      if (fs.statSync(src).isFile() && !fs.existsSync(dst)) {
        fs.copyFileSync(src, dst);
      }
    }
  } catch {
    // Ignore unreadable legacy uploads
  }
}

export const db = new DatabaseSync(DB_PATH);

export const ITEM_STATUSES = [
  'Reported',
  'Under Review',
  'Claimed',
  'Returned',
  'Closed',
] as const;

export type ItemStatus = (typeof ITEM_STATUSES)[number];

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function initDatabase(): void {
  db.exec(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
      user_type TEXT NOT NULL DEFAULT 'student' CHECK (user_type IN ('student', 'staff', 'visitor')),
      campus_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      description TEXT
    );

    CREATE TABLE IF NOT EXISTS items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      report_type TEXT NOT NULL CHECK (report_type IN ('lost', 'found')),
      name TEXT NOT NULL,
      category_id INTEGER NOT NULL,
      description TEXT NOT NULL,
      private_notes TEXT,
      colour TEXT NOT NULL,
      brand TEXT,
      location TEXT NOT NULL,
      item_date TEXT NOT NULL,
      photo_url TEXT,
      status TEXT NOT NULL DEFAULT 'Reported' CHECK (
        status IN ('Reported', 'Under Review', 'Claimed', 'Returned', 'Closed')
      ),
      user_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS claims (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id INTEGER NOT NULL,
      claimant_id INTEGER NOT NULL,
      verification_answer TEXT NOT NULL,
      proof_url TEXT,
      status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Approved', 'Rejected')),
      contact_shared INTEGER NOT NULL DEFAULT 0 CHECK (contact_shared IN (0, 1)),
      admin_remarks TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      reviewed_at TEXT,
      FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE,
      FOREIGN KEY (claimant_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS claim_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      claim_id INTEGER NOT NULL,
      sender_id INTEGER NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (claim_id) REFERENCES claims(id) ON DELETE CASCADE,
      FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      item_id INTEGER,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS status_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id INTEGER NOT NULL,
      old_status TEXT,
      new_status TEXT NOT NULL,
      changed_by_id INTEGER,
      note TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE,
      FOREIGN KEY (changed_by_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS item_photos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id INTEGER NOT NULL,
      photo_url TEXT NOT NULL,
      caption TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_items_type_status ON items(report_type, status);
    CREATE INDEX IF NOT EXISTS idx_items_category ON items(category_id);
    CREATE INDEX IF NOT EXISTS idx_claims_item ON claims(item_id);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);
    CREATE INDEX IF NOT EXISTS idx_item_photos_item ON item_photos(item_id, sort_order);
  `);

  seedInitialData();
  backfillItemPhotos();
}

function backfillItemPhotos(): void {
  const missing = db
    .prepare(
      `SELECT i.id, i.photo_url
       FROM items i
       WHERE i.photo_url IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM item_photos p WHERE p.item_id = i.id)`
    )
    .all() as { id: number; photo_url: string }[];

  if (missing.length === 0) return;

  const insertPhoto = db.prepare(
    'INSERT INTO item_photos (item_id, photo_url, caption, sort_order) VALUES (?, ?, NULL, 0)'
  );
  for (const row of missing) {
    insertPhoto.run(row.id, row.photo_url);
  }
}

function seedInitialData(): void {
  const catCount = (db.prepare('SELECT COUNT(*) as c FROM categories').get() as { c: number }).c;
  if (catCount === 0) {
    const categories = [
      ['Electronics', 'Phones, chargers, earphones, calculators, laptops'],
      ['ID Cards & Documents', 'College ID cards, hall tickets, wallets, certificates'],
      ['Books & Stationery', 'Textbooks, lab manuals, notebooks, pencil cases'],
      ['Bags & Wallets', 'Backpacks, laptop sleeves, handbags, purses'],
      ['Keys', 'Bike keys, hostel keys, locker keys'],
      ['Accessories', 'Watches, spectacles, water bottles, umbrellas'],
      ['Other', 'Any other personal belongings'],
    ];
    const insertCat = db.prepare('INSERT INTO categories (name, description) VALUES (?, ?)');
    for (const [name, desc] of categories) {
      insertCat.run(name, desc);
    }
  }

  const userCount = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  if (userCount === 0) {
    // Seed non-loginable campus reference profiles for sample listings (never hardcoded login passwords)
    const disabledHash = 'locked:seed-profile';
    const insertUser = db.prepare(
      'INSERT INTO users (full_name, email, phone, password_hash, role, user_type, campus_id) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    insertUser.run(
      'Kiran Raj',
      'kiran.sample@svit.edu',
      '9876543210',
      disabledHash,
      'user',
      'student',
      '1VA23CD015'
    );
    insertUser.run(
      'Anita Sharma',
      'anita.sample@svit.edu',
      '9876501234',
      disabledHash,
      'user',
      'staff',
      'SVIT-FAC-042'
    );
  }

  const itemCount = (db.prepare('SELECT COUNT(*) as c FROM items').get() as { c: number }).c;
  if (itemCount === 0) {
    const student = db
      .prepare('SELECT id FROM users WHERE email = ?')
      .get('kiran.sample@svit.edu') as { id: number } | undefined;
    const staff = db
      .prepare('SELECT id FROM users WHERE email = ?')
      .get('anita.sample@svit.edu') as { id: number } | undefined;
    if (!student || !staff) return;

    const cats = db.prepare('SELECT id, name FROM categories').all() as {
      id: number;
      name: string;
    }[];
    const catMap = Object.fromEntries(cats.map((c) => [c.name, c.id]));

    const daysAgo = (n: number): string => {
      const d = new Date();
      d.setDate(d.getDate() - n);
      return d.toISOString().slice(0, 10);
    };

    const insertItem = db.prepare(`
      INSERT INTO items (
        report_type, name, category_id, description, private_notes,
        colour, brand, location, item_date, photo_url, status, user_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertHistory = db.prepare(`
      INSERT INTO status_history (item_id, old_status, new_status, changed_by_id, note)
      VALUES (?, ?, ?, ?, ?)
    `);

    const sampleItems = [
      {
        report_type: 'found',
        name: 'Casio fx-991EX Scientific Calculator',
        category_id: catMap['Electronics'],
        description: 'Found on desk #4 after the morning Data Science internal exam.',
        private_notes: "Initials 'A.M.' written lightly inside the sliding cover.",
        colour: 'Black',
        brand: 'Casio',
        location: 'Main Block - Exam Hall 302',
        item_date: daysAgo(1),
        photo_url: '/src/assets/images/item_calculator_1795502379786.jpg',
        status: 'Reported',
        user_id: staff.id,
      },
      {
        report_type: 'lost',
        name: 'Wildcraft Black Laptop Backpack',
        category_id: catMap['Bags & Wallets'],
        description: 'Left near the reference section table. Contains a blue spiral notebook.',
        private_notes: 'Keychain with a small green guitar attached to the front zipper.',
        colour: 'Black',
        brand: 'Wildcraft',
        location: 'Central Library - 2nd Floor',
        item_date: daysAgo(2),
        photo_url: '/src/assets/images/item_backpack_1795502380621.jpg',
        status: 'Reported',
        user_id: student.id,
      },
      {
        report_type: 'found',
        name: 'SVIT Student ID Card (CSE-DS)',
        category_id: catMap['ID Cards & Documents'],
        description: 'Student ID card with blue lanyard found near the billing counter.',
        private_notes: 'USN starts with 1VA23CD; ask claimant for full USN and date of birth.',
        colour: 'Blue',
        brand: 'SVIT',
        location: 'Campus Canteen',
        item_date: daysAgo(1),
        photo_url: '/src/assets/images/item_id_card_1795502380318.jpg',
        status: 'Under Review',
        user_id: staff.id,
      },
      {
        report_type: 'lost',
        name: 'Boat Airdopes 141 Charging Case',
        category_id: catMap['Electronics'],
        description: 'Lost white charging case with one earbud inside near CSE Lab 2.',
        private_notes: 'Minor scratch near the USB-C charging port.',
        colour: 'White',
        brand: 'Boat',
        location: 'CSE Department - Lab 2',
        item_date: daysAgo(3),
        photo_url: '/src/assets/images/item_earbuds_1795502379355.jpg',
        status: 'Reported',
        user_id: student.id,
      },
      {
        report_type: 'found',
        name: 'Insulated Stainless Steel Water Bottle',
        category_id: catMap['Accessories'],
        description: '1-litre insulated steel bottle left on the wooden bench beside the seminar hall.',
        private_notes: 'Small circular SVIT Hackathon sticker on the bottom.',
        colour: 'Silver',
        brand: 'Milton',
        location: 'Auditorium Corridor',
        item_date: daysAgo(0),
        photo_url: '/src/assets/images/item_bottle_1795502380488.jpg',
        status: 'Reported',
        user_id: student.id,
      },
    ];

    for (const item of sampleItems) {
      const res = insertItem.run(
        item.report_type,
        item.name,
        item.category_id,
        item.description,
        item.private_notes,
        item.colour,
        item.brand,
        item.location,
        item.item_date,
        item.photo_url,
        item.status,
        item.user_id
      );
      const newId = Number(res.lastInsertRowid);
      insertHistory.run(
        newId,
        null,
        'Reported',
        item.user_id,
        `${item.report_type === 'found' ? 'Found' : 'Lost'} item report submitted.`
      );
      if (item.status === 'Under Review') {
        insertHistory.run(
          newId,
          'Reported',
          'Under Review',
          item.user_id,
          'Moved to Under Review for ID verification.'
        );
      }
    }
  }
}

export interface ItemPhotoRow {
  id: number;
  item_id: number;
  photo_url: string;
  caption: string | null;
  sort_order: number;
  created_at: string;
}

export interface ItemRow {
  id: number;
  report_type: 'lost' | 'found';
  name: string;
  category_id: number;
  category_name?: string;
  description: string;
  private_notes?: string | null;
  colour: string;
  brand: string | null;
  location: string;
  item_date: string;
  photo_url: string | null;
  photo_count?: number;
  status: ItemStatus;
  user_id: number;
  user_type?: string;
  reporter_role?: string;
  created_at: string;
  updated_at: string;
}

function tokenize(text: string | null | undefined): Set<string> {
  if (!text) return new Set();
  const matches = text.toLowerCase().match(/[a-z0-9]+/g) || [];
  return new Set(matches.filter((w) => w.length >= 3));
}

export function calculateMatchScore(
  target: ItemRow,
  candidate: ItemRow
): { score: number; reasons: string[] } {
  let score = 0;
  const reasons: string[] = [];

  if (target.category_id === candidate.category_id) {
    score += 40;
    reasons.push('Same category');
  }

  const c1 = (target.colour || '').trim().toLowerCase();
  const c2 = (candidate.colour || '').trim().toLowerCase();
  if (c1 && c2 && (c1 === c2 || c1.includes(c2) || c2.includes(c1))) {
    score += 20;
    reasons.push('Similar colour');
  }

  const loc1 = tokenize(target.location);
  const loc2 = tokenize(candidate.location);
  const locOverlap = [...loc1].some((w) => loc2.has(w));
  if (locOverlap) {
    score += 20;
    reasons.push('Similar location');
  }

  if (target.item_date && candidate.item_date) {
    const t1 = new Date(target.item_date).getTime();
    const t2 = new Date(candidate.item_date).getTime();
    const daysDiff = Math.abs(t1 - t2) / (1000 * 60 * 60 * 24);
    if (daysDiff <= 3) {
      score += 15;
      reasons.push('Within 3 days');
    } else if (daysDiff <= 7) {
      score += 10;
      reasons.push('Within 7 days');
    } else if (daysDiff <= 14) {
      score += 5;
      reasons.push('Within 14 days');
    }
  }

  const words1 = tokenize(`${target.name} ${target.brand || ''}`);
  const words2 = tokenize(`${candidate.name} ${candidate.brand || ''}`);
  let overlapCount = 0;
  for (const w of words1) {
    if (words2.has(w)) overlapCount++;
  }
  if (overlapCount > 0) {
    score += Math.min(overlapCount * 5, 15);
    reasons.push('Matching keywords');
  }

  return { score: Math.min(score, 100), reasons };
}
