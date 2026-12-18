import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import {
  ITEM_STATUSES,
  type ItemRow,
  UPLOAD_DIR,
  calculateMatchScore,
  db,
  hashPassword,
  initDatabase,
  verifyPassword,
} from './server/db.ts';

dotenv.config();
initDatabase();

const APP_ROOT = path.dirname(fileURLToPath(import.meta.url));
const portArgIdx = process.argv.indexOf('--port');
const cliPort = portArgIdx !== -1 ? Number(process.argv[portArgIdx + 1]) : NaN;
const PORT = Number.isFinite(cliPort) && cliPort > 0 ? cliPort : 3000;
const TOKEN_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB per photo
const MAX_ITEM_PHOTOS = 4;

interface TokenPayload {
  userId: number;
  role: 'user' | 'admin';
  exp: number;
}

interface AuthedUser {
  id: number;
  full_name: string;
  email: string;
  phone: string;
  role: 'user' | 'admin';
  user_type: string;
  campus_id: string | null;
}

interface AuthedRequest extends Request {
  user?: AuthedUser;
}

function signToken(payload: TokenPayload): string {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(data)
    .digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expected = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(data)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const decoded = JSON.parse(
      Buffer.from(data, 'base64url').toString('utf8')
    ) as TokenPayload;
    if (decoded.exp < Date.now()) return null;
    return decoded;
  } catch {
    return null;
  }
}

function getPublicRoleLabel(role: string, userType: string): string {
  if (role === 'admin') return 'Campus Coordinator (Admin)';
  if (userType === 'staff') return 'Staff Member';
  if (userType === 'visitor') return 'Campus Visitor';
  return 'Student Member';
}

function sanitizePublicItem(row: ItemRow) {
  return {
    id: row.id,
    report_type: row.report_type,
    name: row.name,
    category_id: row.category_id,
    category_name: row.category_name,
    description: row.description,
    colour: row.colour,
    brand: row.brand,
    location: row.location,
    item_date: row.item_date,
    photo_url: row.photo_url,
    photo_count:
      typeof row.photo_count === 'number'
        ? row.photo_count
        : row.photo_url
        ? 1
        : 0,
    status: row.status,
    user_id: row.user_id,
    reporter_label: getPublicRoleLabel(
      row.reporter_role || 'user',
      row.user_type || 'student'
    ),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function saveBase64Image(
  dataUrl: string | null | undefined
): { url: string | null; error?: string } {
  if (!dataUrl) return { url: null };
  const match = dataUrl.match(
    /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/
  );
  if (!match) {
    return {
      url: null,
      error: 'Invalid image format. Only PNG, JPG, and WEBP are allowed.',
    };
  }

  const buffer = Buffer.from(match[2], 'base64');

  if (buffer.length === 0) {
    return { url: null, error: 'Uploaded image is empty.' };
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    return { url: null, error: 'Image exceeds the 5 MB maximum file size.' };
  }

  // Verify binary magic bytes and derive extension strictly from actual bytes
  const isPng =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;
  const isJpg =
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff;
  const isWebp =
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';

  const detectedExt = isPng ? 'png' : isJpg ? 'jpg' : isWebp ? 'webp' : null;
  if (!detectedExt) {
    return {
      url: null,
      error: 'Image contents do not match a valid PNG, JPG, or WEBP file.',
    };
  }

  const filename = `${crypto.randomUUID()}.${detectedExt}`;
  const targetPath = path.resolve(UPLOAD_DIR, filename);
  if (!targetPath.startsWith(UPLOAD_DIR + path.sep)) {
    return { url: null, error: 'Invalid upload destination.' };
  }

  fs.writeFileSync(targetPath, buffer);
  return { url: `/uploads/${filename}` };
}

function deleteLocalUpload(photoUrl: string | null | undefined): void {
  if (!photoUrl || !photoUrl.startsWith('/uploads/')) return;
  const filename = path.basename(photoUrl);
  const resolved = path.resolve(UPLOAD_DIR, filename);
  if (resolved.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(resolved)) {
    fs.unlinkSync(resolved);
  }
}

function normalizeCaption(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().slice(0, 100);
  return trimmed.length > 0 ? trimmed : null;
}

function getItemPhotos(itemId: number) {
  return db
    .prepare(
      `SELECT id, photo_url, caption, sort_order, created_at
       FROM item_photos
       WHERE item_id = ?
       ORDER BY sort_order ASC, id ASC`
    )
    .all(itemId) as {
    id: number;
    photo_url: string;
    caption: string | null;
    sort_order: number;
    created_at: string;
  }[];
}

function syncPrimaryPhoto(itemId: number): string | null {
  const first = db
    .prepare(
      'SELECT photo_url FROM item_photos WHERE item_id = ? ORDER BY sort_order ASC, id ASC LIMIT 1'
    )
    .get(itemId) as { photo_url: string } | undefined;
  const primaryUrl = first ? first.photo_url : null;
  db.prepare(
    "UPDATE items SET photo_url = ?, updated_at = datetime('now') WHERE id = ?"
  ).run(primaryUrl, itemId);
  return primaryUrl;
}

function deleteAllItemUploads(itemId: number, fallbackUrl: string | null): void {
  const photos = getItemPhotos(itemId);
  const urls = new Set<string>();
  if (fallbackUrl) urls.add(fallbackUrl);
  for (const p of photos) urls.add(p.photo_url);
  for (const url of urls) deleteLocalUpload(url);
}

function optionalAuth(
  req: AuthedRequest,
  _res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7);
    const payload = verifyToken(token);
    if (payload) {
      const user = db
        .prepare(
          'SELECT id, full_name, email, phone, role, user_type, campus_id FROM users WHERE id = ?'
        )
        .get(payload.userId) as AuthedUser | undefined;
      if (user) {
        req.user = user;
      }
    }
  }
  next();
}

function requireAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    res.status(401).json({ error: 'Please sign in to perform this action.' });
    return;
  }
  next();
}

function requireAdmin(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.user || req.user.role !== 'admin') {
    res.status(403).json({ error: 'Admin privileges required.' });
    return;
  }
  next();
}

function isAdminConfigured(): { configured: boolean; envManaged: boolean } {
  const envCode = (process.env.ADMIN_PASSCODE || '').trim();
  if (envCode.length > 0) {
    return { configured: true, envManaged: true };
  }
  const saved = db
    .prepare('SELECT value FROM app_settings WHERE key = ?')
    .get('admin_passcode_hash') as { value: string } | undefined;
  return { configured: Boolean(saved?.value), envManaged: false };
}

function verifyAdminPasscode(passcode: string): boolean {
  const envCode = (process.env.ADMIN_PASSCODE || '').trim();
  if (envCode.length > 0) {
    const a = Buffer.from(passcode);
    const b = Buffer.from(envCode);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  const saved = db
    .prepare('SELECT value FROM app_settings WHERE key = ?')
    .get('admin_passcode_hash') as { value: string } | undefined;
  if (!saved?.value) return false;
  return verifyPassword(passcode, saved.value);
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '28mb' }));

  app.use(
    (
      err: { type?: string; status?: number },
      _req: Request,
      res: Response,
      next: NextFunction
    ) => {
      if (err?.type === 'entity.too.large' || err?.status === 413) {
        res.status(413).json({
          error:
            'Total upload size is too large. Please upload fewer or smaller images.',
        });
        return;
      }
      next(err);
    }
  );

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  app.use(optionalAuth);

  // Serve uploaded user files safely with path confinement
  app.get('/uploads/:filename', (req, res) => {
    const safeName = path.basename(req.params.filename);
    const resolved = path.resolve(UPLOAD_DIR, safeName);
    if (!resolved.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    res.sendFile(resolved);
  });

  // --- Auth Routes ---
  app.post('/api/auth/register', (req, res) => {
    const fullName = String(req.body.full_name || '').trim();
    const userType = String(req.body.user_type || 'student')
      .trim()
      .toLowerCase();
    const campusId = String(req.body.campus_id || '').trim() || null;
    const email = String(req.body.email || '')
      .trim()
      .toLowerCase();
    const phone = String(req.body.phone || '').trim();
    const password = String(req.body.password || '');

    if (!fullName || !email || !phone || !password) {
      res.status(400).json({ error: 'Please complete all required fields.' });
      return;
    }
    if (!['student', 'staff', 'visitor'].includes(userType)) {
      res.status(400).json({ error: 'Invalid campus role type.' });
      return;
    }
    if (!email.includes('@') || !email.split('@')[1]?.includes('.')) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    const digits = phone.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 15) {
      res
        .status(400)
        .json({ error: 'Please enter a valid 10 to 15 digit phone number.' });
      return;
    }
    if (password.length < 6) {
      res
        .status(400)
        .json({ error: 'Password must be at least 6 characters long.' });
      return;
    }

    const existing = db
      .prepare('SELECT id FROM users WHERE email = ?')
      .get(email);
    if (existing) {
      res
        .status(409)
        .json({ error: 'An account with this email already exists.' });
      return;
    }

    const pwHash = hashPassword(password);
    const result = db
      .prepare(
        'INSERT INTO users (full_name, email, phone, password_hash, role, user_type, campus_id) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .run(fullName, email, phone, pwHash, 'user', userType, campusId);

    const newId = Number(result.lastInsertRowid);
    const user = db
      .prepare(
        'SELECT id, full_name, email, phone, role, user_type, campus_id FROM users WHERE id = ?'
      )
      .get(newId) as unknown as AuthedUser;

    const token = signToken({
      userId: user.id,
      role: 'user',
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
    });
    res.status(201).json({ token, user });
  });

  app.post('/api/auth/login', (req, res) => {
    const email = String(req.body.email || '')
      .trim()
      .toLowerCase();
    const password = String(req.body.password || '');

    const row = db
      .prepare(
        'SELECT id, full_name, email, phone, password_hash, role, user_type, campus_id FROM users WHERE email = ?'
      )
      .get(email) as (AuthedUser & { password_hash: string }) | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const token = signToken({
      userId: row.id,
      role: row.role,
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
    });

    const user: AuthedUser = {
      id: row.id,
      full_name: row.full_name,
      email: row.email,
      phone: row.phone,
      role: row.role,
      user_type: row.user_type,
      campus_id: row.campus_id,
    };
    res.json({ token, user });
  });

  app.get('/api/auth/me', (req: AuthedRequest, res) => {
    if (!req.user) {
      res.json({ user: null, unread_notifications: 0 });
      return;
    }
    const unread = (
      db
        .prepare(
          'SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND is_read = 0'
        )
        .get(req.user.id) as { c: number }
    ).c;
    res.json({ user: req.user, unread_notifications: unread });
  });

  app.get('/api/auth/admin-status', (_req, res) => {
    res.json(isAdminConfigured());
  });

  // First-run Admin Setup (locks once claimed or if ADMIN_PASSCODE env var is set)
  app.post('/api/auth/admin-setup', (req, res) => {
    const status = isAdminConfigured();
    if (status.configured) {
      res.status(409).json({
        error: 'Admin access is already configured. Please sign in instead.',
      });
      return;
    }

    const passcode = String(req.body.passcode || '').trim();
    const fullName = String(req.body.full_name || 'SVIT Campus Admin').trim();
    const email = String(req.body.email || 'admin@svit.edu')
      .trim()
      .toLowerCase();

    if (passcode.length < 6) {
      res
        .status(400)
        .json({ error: 'Admin passcode must be at least 6 characters.' });
      return;
    }

    const hash = hashPassword(passcode);
    const insertSetting = db.prepare(
      'INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)'
    );
    const inserted = insertSetting.run('admin_passcode_hash', hash);
    if (inserted.changes === 0) {
      res
        .status(409)
        .json({ error: 'Admin passcode was already claimed.' });
      return;
    }

    let adminUser = db
      .prepare(
        'SELECT id, full_name, email, phone, role, user_type, campus_id FROM users WHERE role = ?'
      )
      .get('admin') as AuthedUser | undefined;

    if (!adminUser) {
      const existingByEmail = db
        .prepare('SELECT id FROM users WHERE email = ?')
        .get(email) as { id: number } | undefined;
      if (existingByEmail) {
        db.prepare('UPDATE users SET role = ? WHERE id = ?').run(
          'admin',
          existingByEmail.id
        );
        adminUser = db
          .prepare(
            'SELECT id, full_name, email, phone, role, user_type, campus_id FROM users WHERE id = ?'
          )
          .get(existingByEmail.id) as unknown as AuthedUser;
      } else {
        const resUser = db
          .prepare(
            'INSERT INTO users (full_name, email, phone, password_hash, role, user_type, campus_id) VALUES (?, ?, ?, ?, ?, ?, ?)'
          )
          .run(
            fullName,
            email,
            '9000000001',
            hash,
            'admin',
            'staff',
            'SVIT-ADMIN-01'
          );
        adminUser = db
          .prepare(
            'SELECT id, full_name, email, phone, role, user_type, campus_id FROM users WHERE id = ?'
          )
          .get(Number(resUser.lastInsertRowid)) as unknown as AuthedUser;
      }
    }

    const token = signToken({
      userId: adminUser.id,
      role: 'admin',
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
    });
    res.status(201).json({ token, user: adminUser });
  });

  app.post('/api/auth/admin-login', (req, res) => {
    const status = isAdminConfigured();
    if (!status.configured) {
      res.status(400).json({
        error: 'Admin passcode has not been set up yet.',
      });
      return;
    }

    const passcode = String(req.body.passcode || '').trim();
    if (!verifyAdminPasscode(passcode)) {
      res.status(401).json({ error: 'Invalid Admin passcode.' });
      return;
    }

    let adminUser = db
      .prepare(
        'SELECT id, full_name, email, phone, role, user_type, campus_id FROM users WHERE role = ?'
      )
      .get('admin') as AuthedUser | undefined;

    if (!adminUser) {
      const resUser = db
        .prepare(
          'INSERT INTO users (full_name, email, phone, password_hash, role, user_type, campus_id) VALUES (?, ?, ?, ?, ?, ?, ?)'
        )
        .run(
          'SVIT Campus Admin',
          'admin@svit.edu',
          '9000000001',
          hashPassword(passcode),
          'admin',
          'staff',
          'SVIT-ADMIN-01'
        );
      adminUser = db
        .prepare(
          'SELECT id, full_name, email, phone, role, user_type, campus_id FROM users WHERE id = ?'
        )
        .get(Number(resUser.lastInsertRowid)) as unknown as AuthedUser;
    }

    const token = signToken({
      userId: adminUser.id,
      role: 'admin',
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
    });
    res.json({ token, user: adminUser });
  });

  // --- Categories & Stats ---
  app.get('/api/categories', (_req, res) => {
    const categories = db
      .prepare('SELECT id, name, description FROM categories ORDER BY name ASC')
      .all();
    res.json({ categories });
  });

  app.get('/api/stats', (_req, res) => {
    const total = (
      db.prepare('SELECT COUNT(*) as c FROM items').get() as { c: number }
    ).c;
    const foundCount = (
      db
        .prepare("SELECT COUNT(*) as c FROM items WHERE report_type = 'found'")
        .get() as { c: number }
    ).c;
    const lostCount = (
      db
        .prepare("SELECT COUNT(*) as c FROM items WHERE report_type = 'lost'")
        .get() as { c: number }
    ).c;
    const returnedCount = (
      db
        .prepare("SELECT COUNT(*) as c FROM items WHERE status = 'Returned'")
        .get() as { c: number }
    ).c;
    res.json({
      total,
      found_count: foundCount,
      lost_count: lostCount,
      returned_count: returnedCount,
    });
  });

  // --- Items Search, Listing, CRUD & Possible Matches ---
  app.get('/api/items', (req, res) => {
    const q = String(req.query.q || '').trim();
    const reportType = String(req.query.type || 'all').toLowerCase();
    const categoryId = req.query.category_id
      ? Number(req.query.category_id)
      : null;
    const location = String(req.query.location || '').trim();
    const status = String(req.query.status || '').trim();
    const dateFrom = String(req.query.date_from || '').trim();
    const dateTo = String(req.query.date_to || '').trim();
    const page = Math.max(1, Number(req.query.page || 1));
    const perPage = Math.min(24, Math.max(1, Number(req.query.per_page || 6)));

    const whereClauses: string[] = [];
    const params: (string | number)[] = [];

    if (q) {
      whereClauses.push(
        '(i.name LIKE ? OR i.description LIKE ? OR i.brand LIKE ? OR i.colour LIKE ? OR i.location LIKE ?)'
      );
      const pattern = `%${q}%`;
      params.push(pattern, pattern, pattern, pattern, pattern);
    }
    if (reportType === 'lost' || reportType === 'found') {
      whereClauses.push('i.report_type = ?');
      params.push(reportType);
    }
    if (categoryId && !Number.isNaN(categoryId)) {
      whereClauses.push('i.category_id = ?');
      params.push(categoryId);
    }
    if (location) {
      whereClauses.push('i.location LIKE ?');
      params.push(`%${location}%`);
    }
    if ((ITEM_STATUSES as readonly string[]).includes(status)) {
      whereClauses.push('i.status = ?');
      params.push(status);
    }
    if (dateFrom) {
      whereClauses.push('i.item_date >= ?');
      params.push(dateFrom);
    }
    if (dateTo) {
      whereClauses.push('i.item_date <= ?');
      params.push(dateTo);
    }

    const whereSql =
      whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const total = (
      db
        .prepare(`SELECT COUNT(*) as c FROM items i ${whereSql}`)
        .get(...params) as { c: number }
    ).c;

    const totalPages = Math.max(1, Math.ceil(total / perPage));
    const safePage = Math.min(page, totalPages);
    const offset = (safePage - 1) * perPage;

    const rows = db
      .prepare(
        `SELECT i.*, c.name as category_name, u.user_type as user_type, u.role as reporter_role,
                (SELECT COUNT(*) FROM item_photos p WHERE p.item_id = i.id) as photo_count
         FROM items i
         JOIN categories c ON i.category_id = c.id
         JOIN users u ON i.user_id = u.id
         ${whereSql}
         ORDER BY i.created_at DESC, i.id DESC
         LIMIT ? OFFSET ?`
      )
      .all(...params, perPage, offset) as unknown as ItemRow[];

    res.json({
      items: rows.map(sanitizePublicItem),
      pagination: {
        page: safePage,
        per_page: perPage,
        total,
        total_pages: totalPages,
      },
    });
  });

  app.get('/api/items/:id', (req: AuthedRequest, res) => {
    const itemId = Number(req.params.id);
    const row = db
      .prepare(
        `SELECT i.*, c.name as category_name, u.user_type as user_type, u.role as reporter_role
         FROM items i
         JOIN categories c ON i.category_id = c.id
         JOIN users u ON i.user_id = u.id
         WHERE i.id = ?`
      )
      .get(itemId) as ItemRow | undefined;

    if (!row) {
      res.status(404).json({ error: 'Item not found.' });
      return;
    }

    // Opposite-type active candidates for Possible Matches
    const oppositeType = row.report_type === 'lost' ? 'found' : 'lost';
    const candidates = db
      .prepare(
        `SELECT i.*, c.name as category_name, u.user_type as user_type, u.role as reporter_role
         FROM items i
         JOIN categories c ON i.category_id = c.id
         JOIN users u ON i.user_id = u.id
         WHERE i.report_type = ? AND i.id != ? AND i.status IN ('Reported', 'Under Review')`
      )
      .all(oppositeType, row.id) as unknown as ItemRow[];

    const possibleMatches = candidates
      .map((cand) => {
        const { score, reasons } = calculateMatchScore(row, cand);
        return { item: sanitizePublicItem(cand), score, reasons };
      })
      .filter((m) => m.score >= 35)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);

    const statusHistory = db
      .prepare(
        `SELECT id, old_status, new_status, note, created_at
         FROM status_history
         WHERE item_id = ?
         ORDER BY created_at ASC, id ASC`
      )
      .all(row.id);

    let userClaim = null;
    let itemClaims: unknown[] = [];

    if (req.user) {
      userClaim =
        db
          .prepare(
            'SELECT id, status, contact_shared, admin_remarks, created_at FROM claims WHERE item_id = ? AND claimant_id = ?'
          )
          .get(row.id, req.user.id) || null;

      if (req.user.id === row.user_id || req.user.role === 'admin') {
        itemClaims = db
          .prepare(
            `SELECT cl.id, cl.status, cl.contact_shared, cl.created_at, u.user_type, u.role as claimant_role
             FROM claims cl
             JOIN users u ON cl.claimant_id = u.id
             WHERE cl.item_id = ?
             ORDER BY cl.created_at DESC`
          )
          .all(row.id)
          .map((c: Record<string, unknown>) => ({
            id: c.id,
            status: c.status,
            contact_shared: Boolean(c.contact_shared),
            created_at: c.created_at,
            claimant_label: getPublicRoleLabel(
              String(c.claimant_role || 'user'),
              String(c.user_type || 'student')
            ),
          }));
      }
    }

    const canSeePrivateNotes =
      req.user && (req.user.id === row.user_id || req.user.role === 'admin');

    const photos = getItemPhotos(row.id);

    res.json({
      item: {
        ...sanitizePublicItem(row),
        photo_count: photos.length,
        private_notes: canSeePrivateNotes ? row.private_notes : undefined,
      },
      photos,
      possible_matches: possibleMatches,
      status_history: statusHistory,
      user_claim: userClaim,
      item_claims: itemClaims,
    });
  });

  app.post('/api/items', requireAuth, (req: AuthedRequest, res) => {
    const reportType = String(req.body.report_type || '').toLowerCase();
    const name = String(req.body.name || '').trim();
    const categoryId = Number(req.body.category_id);
    const description = String(req.body.description || '').trim();
    const privateNotes = String(req.body.private_notes || '').trim() || null;
    const colour = String(req.body.colour || '').trim();
    const brand = String(req.body.brand || '').trim() || null;
    const location = String(req.body.location || '').trim();
    const itemDate = String(req.body.item_date || '').trim();
    const photoData = req.body.photo_data as string | null | undefined;
    const rawPhotos = Array.isArray(req.body.photos) ? req.body.photos : null;

    if (!['lost', 'found'].includes(reportType)) {
      res.status(400).json({ error: 'Report type must be lost or found.' });
      return;
    }
    if (!name || !categoryId || !description || !colour || !location || !itemDate) {
      res.status(400).json({ error: 'Please complete all required fields.' });
      return;
    }

    const catExists = db
      .prepare('SELECT id FROM categories WHERE id = ?')
      .get(categoryId);
    if (!catExists) {
      res.status(400).json({ error: 'Selected category does not exist.' });
      return;
    }

    const incomingPhotos: { data: string; caption: string | null }[] = [];
    if (rawPhotos) {
      if (rawPhotos.length > MAX_ITEM_PHOTOS) {
        res
          .status(400)
          .json({ error: `You can upload at most ${MAX_ITEM_PHOTOS} photos per report.` });
        return;
      }
      for (const entry of rawPhotos) {
        if (entry && typeof entry.data === 'string' && entry.data.length > 0) {
          incomingPhotos.push({
            data: entry.data,
            caption: normalizeCaption(entry.caption),
          });
        }
      }
    } else if (photoData) {
      incomingPhotos.push({ data: photoData, caption: null });
    }

    const savedPhotos: { url: string; caption: string | null }[] = [];
    for (const entry of incomingPhotos) {
      const { url, error: uploadError } = saveBase64Image(entry.data);
      if (uploadError || !url) {
        for (const s of savedPhotos) deleteLocalUpload(s.url);
        res.status(400).json({ error: uploadError || 'Failed to save image.' });
        return;
      }
      savedPhotos.push({ url, caption: entry.caption });
    }

    const primaryPhotoUrl = savedPhotos[0]?.url || null;

    const insertRes = db
      .prepare(
        `INSERT INTO items (
          report_type, name, category_id, description, private_notes,
          colour, brand, location, item_date, photo_url, status, user_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Reported', ?)`
      )
      .run(
        reportType,
        name,
        categoryId,
        description,
        privateNotes,
        colour,
        brand,
        location,
        itemDate,
        primaryPhotoUrl,
        req.user!.id
      );

    const itemId = Number(insertRes.lastInsertRowid);
    if (savedPhotos.length > 0) {
      const insertPhoto = db.prepare(
        'INSERT INTO item_photos (item_id, photo_url, caption, sort_order) VALUES (?, ?, ?, ?)'
      );
      savedPhotos.forEach((p, idx) => {
        insertPhoto.run(itemId, p.url, p.caption, idx);
      });
    }

    db.prepare(
      `INSERT INTO status_history (item_id, old_status, new_status, changed_by_id, note)
       VALUES (?, NULL, 'Reported', ?, ?)`
    ).run(
      itemId,
      req.user!.id,
      `${reportType === 'found' ? 'Found' : 'Lost'} item report submitted.`
    );

    res.status(201).json({ id: itemId, message: 'Report created successfully.' });
  });

  app.put('/api/items/:id', requireAuth, (req: AuthedRequest, res) => {
    const itemId = Number(req.params.id);
    const existing = db
      .prepare('SELECT * FROM items WHERE id = ?')
      .get(itemId) as ItemRow | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Item not found.' });
      return;
    }
    if (existing.user_id !== req.user!.id && req.user!.role !== 'admin') {
      res.status(403).json({ error: 'You do not have permission to edit this report.' });
      return;
    }
    if (req.user!.role !== 'admin' && existing.status !== 'Reported') {
      res.status(400).json({
        error: 'Only reports in Reported status can be edited.',
      });
      return;
    }

    const name = String(req.body.name || '').trim();
    const categoryId = Number(req.body.category_id);
    const description = String(req.body.description || '').trim();
    const privateNotes = String(req.body.private_notes || '').trim() || null;
    const colour = String(req.body.colour || '').trim();
    const brand = String(req.body.brand || '').trim() || null;
    const location = String(req.body.location || '').trim();
    const itemDate = String(req.body.item_date || '').trim();

    if (!name || !categoryId || !description || !colour || !location || !itemDate) {
      res.status(400).json({ error: 'Please complete all required fields.' });
      return;
    }

    const catExists = db
      .prepare('SELECT id FROM categories WHERE id = ?')
      .get(categoryId);
    if (!catExists) {
      res.status(400).json({ error: 'Selected category does not exist.' });
      return;
    }

    const hasGalleryPayload =
      Array.isArray(req.body.existing_photos) || Array.isArray(req.body.new_photos);

    if (hasGalleryPayload) {
      const currentPhotos = getItemPhotos(itemId);
      const currentById = new Map(currentPhotos.map((p) => [p.id, p]));

      const keepList: { id: number; caption: string | null; requestedOrder: number; seq: number }[] = [];
      const seenIds = new Set<number>();
      let seq = 0;
      if (Array.isArray(req.body.existing_photos)) {
        for (const entry of req.body.existing_photos) {
          const pid = Number(entry?.id);
          if (currentById.has(pid) && !seenIds.has(pid)) {
            seenIds.add(pid);
            const rawOrder = Number(entry?.sort_order);
            keepList.push({
              id: pid,
              caption: normalizeCaption(entry?.caption),
              requestedOrder: Number.isFinite(rawOrder) ? rawOrder : seq,
              seq: seq++,
            });
          }
        }
      }

      const rawNew = Array.isArray(req.body.new_photos) ? req.body.new_photos : [];
      if (keepList.length + rawNew.length > MAX_ITEM_PHOTOS) {
        res
          .status(400)
          .json({ error: `You can keep at most ${MAX_ITEM_PHOTOS} photos per report.` });
        return;
      }

      const savedNew: { url: string; caption: string | null; requestedOrder: number; seq: number }[] = [];
      for (const entry of rawNew) {
        if (!entry || typeof entry.data !== 'string' || !entry.data) continue;
        const { url, error: uploadError } = saveBase64Image(entry.data);
        if (uploadError || !url) {
          for (const s of savedNew) deleteLocalUpload(s.url);
          res.status(400).json({ error: uploadError || 'Failed to save image.' });
          return;
        }
        const rawOrder = Number(entry.sort_order);
        savedNew.push({
          url,
          caption: normalizeCaption(entry.caption),
          requestedOrder: Number.isFinite(rawOrder) ? rawOrder : seq,
          seq: seq++,
        });
      }

      // Normalize final contiguous sort order (0..n-1) preserving interleaved cover choice
      const ordered = [
        ...keepList.map((k) => ({ kind: 'existing' as const, ref: k })),
        ...savedNew.map((n) => ({ kind: 'new' as const, ref: n })),
      ].sort((a, b) =>
        a.ref.requestedOrder !== b.ref.requestedOrder
          ? a.ref.requestedOrder - b.ref.requestedOrder
          : a.ref.seq - b.ref.seq
      );

      const delPhoto = db.prepare(
        'DELETE FROM item_photos WHERE id = ? AND item_id = ?'
      );
      const removedUrls: string[] = [];
      for (const prev of currentPhotos) {
        if (!seenIds.has(prev.id)) {
          delPhoto.run(prev.id, itemId);
          removedUrls.push(prev.photo_url);
        }
      }

      const updPhoto = db.prepare(
        'UPDATE item_photos SET sort_order = ?, caption = ? WHERE id = ? AND item_id = ?'
      );
      const insPhoto = db.prepare(
        'INSERT INTO item_photos (item_id, photo_url, caption, sort_order) VALUES (?, ?, ?, ?)'
      );
      ordered.forEach((entry, idx) => {
        if (entry.kind === 'existing') {
          updPhoto.run(idx, entry.ref.caption, entry.ref.id, itemId);
        } else {
          insPhoto.run(itemId, entry.ref.url, entry.ref.caption, idx);
        }
      });

      for (const url of removedUrls) {
        deleteLocalUpload(url);
      }

      const finalPhotoUrl = syncPrimaryPhoto(itemId);
      db.prepare(
        `UPDATE items
         SET name = ?, category_id = ?, description = ?, private_notes = ?,
             colour = ?, brand = ?, location = ?, item_date = ?, photo_url = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        name,
        categoryId,
        description,
        privateNotes,
        colour,
        brand,
        location,
        itemDate,
        finalPhotoUrl,
        itemId
      );
    } else {
      const photoData = req.body.photo_data as string | null | undefined;
      const removePhoto = Boolean(req.body.remove_photo);
      let finalPhotoUrl = existing.photo_url;

      if (removePhoto) {
        deleteAllItemUploads(itemId, existing.photo_url);
        db.prepare('DELETE FROM item_photos WHERE item_id = ?').run(itemId);
        finalPhotoUrl = null;
      } else if (photoData) {
        const { url: newUrl, error: uploadError } = saveBase64Image(photoData);
        if (uploadError || !newUrl) {
          res.status(400).json({ error: uploadError || 'Failed to save image.' });
          return;
        }
        const first = getItemPhotos(itemId)[0];
        if (first) {
          deleteLocalUpload(first.photo_url);
          db.prepare('UPDATE item_photos SET photo_url = ? WHERE id = ?').run(
            newUrl,
            first.id
          );
        } else {
          db.prepare(
            'INSERT INTO item_photos (item_id, photo_url, caption, sort_order) VALUES (?, ?, NULL, 0)'
          ).run(itemId, newUrl);
        }
        finalPhotoUrl = newUrl;
      }

      db.prepare(
        `UPDATE items
         SET name = ?, category_id = ?, description = ?, private_notes = ?,
             colour = ?, brand = ?, location = ?, item_date = ?, photo_url = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        name,
        categoryId,
        description,
        privateNotes,
        colour,
        brand,
        location,
        itemDate,
        finalPhotoUrl,
        itemId
      );
    }

    res.json({ message: 'Report updated successfully.' });
  });

  // Quick photo management from the item detail page
  app.post('/api/items/:id/photos', requireAuth, (req: AuthedRequest, res) => {
    const itemId = Number(req.params.id);
    const item = db
      .prepare('SELECT * FROM items WHERE id = ?')
      .get(itemId) as ItemRow | undefined;

    if (!item) {
      res.status(404).json({ error: 'Item not found.' });
      return;
    }
    const isAdmin = req.user!.role === 'admin';
    if (item.user_id !== req.user!.id && !isAdmin) {
      res.status(403).json({ error: 'You do not have permission to add photos to this report.' });
      return;
    }
    if (!isAdmin && !['Reported', 'Under Review'].includes(item.status)) {
      res.status(400).json({
        error: 'Photos can only be added while a report is Reported or Under Review.',
      });
      return;
    }

    const current = getItemPhotos(itemId);
    if (current.length >= MAX_ITEM_PHOTOS) {
      res
        .status(400)
        .json({ error: `Maximum of ${MAX_ITEM_PHOTOS} photos reached for this item.` });
      return;
    }

    const data = typeof req.body.data === 'string' ? req.body.data : '';
    const caption = normalizeCaption(req.body.caption);
    const { url, error: uploadError } = saveBase64Image(data);
    if (uploadError || !url) {
      res.status(400).json({ error: uploadError || 'Please select a valid image.' });
      return;
    }

    const nextOrder =
      current.length > 0 ? Math.max(...current.map((p) => p.sort_order)) + 1 : 0;
    const ins = db
      .prepare(
        'INSERT INTO item_photos (item_id, photo_url, caption, sort_order) VALUES (?, ?, ?, ?)'
      )
      .run(itemId, url, caption, nextOrder);

    const primaryUrl = syncPrimaryPhoto(itemId);
    const photos = getItemPhotos(itemId);
    res.status(201).json({
      id: Number(ins.lastInsertRowid),
      photo_url: primaryUrl,
      photos,
    });
  });

  app.delete(
    '/api/items/:id/photos/:photoId',
    requireAuth,
    (req: AuthedRequest, res) => {
      const itemId = Number(req.params.id);
      const photoId = Number(req.params.photoId);
      const item = db
        .prepare('SELECT * FROM items WHERE id = ?')
        .get(itemId) as ItemRow | undefined;

      if (!item) {
        res.status(404).json({ error: 'Item not found.' });
        return;
      }
      const isAdmin = req.user!.role === 'admin';
      if (item.user_id !== req.user!.id && !isAdmin) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }
      if (!isAdmin && !['Reported', 'Under Review'].includes(item.status)) {
        res.status(400).json({
          error: 'Photos can only be removed while a report is Reported or Under Review.',
        });
        return;
      }

      const photo = db
        .prepare('SELECT id, photo_url FROM item_photos WHERE id = ? AND item_id = ?')
        .get(photoId, itemId) as { id: number; photo_url: string } | undefined;
      if (!photo) {
        res.status(404).json({ error: 'Photo not found.' });
        return;
      }

      db.prepare('DELETE FROM item_photos WHERE id = ? AND item_id = ?').run(
        photoId,
        itemId
      );
      deleteLocalUpload(photo.photo_url);

      const primaryUrl = syncPrimaryPhoto(itemId);
      res.json({ photo_url: primaryUrl, photos: getItemPhotos(itemId) });
    }
  );

  app.patch(
    '/api/items/:id/photos/:photoId/cover',
    requireAuth,
    (req: AuthedRequest, res) => {
      const itemId = Number(req.params.id);
      const photoId = Number(req.params.photoId);
      const item = db
        .prepare('SELECT * FROM items WHERE id = ?')
        .get(itemId) as ItemRow | undefined;

      if (!item) {
        res.status(404).json({ error: 'Item not found.' });
        return;
      }
      const isAdmin = req.user!.role === 'admin';
      if (item.user_id !== req.user!.id && !isAdmin) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }
      if (!isAdmin && !['Reported', 'Under Review'].includes(item.status)) {
        res.status(400).json({
          error: 'Photos can only be updated while a report is Reported or Under Review.',
        });
        return;
      }

      const current = getItemPhotos(itemId);
      if (!current.some((p) => p.id === photoId)) {
        res.status(404).json({ error: 'Photo not found.' });
        return;
      }

      const reordered = [
        ...current.filter((p) => p.id === photoId),
        ...current.filter((p) => p.id !== photoId),
      ];
      const upd = db.prepare(
        'UPDATE item_photos SET sort_order = ? WHERE id = ? AND item_id = ?'
      );
      reordered.forEach((p, idx) => upd.run(idx, p.id, itemId));

      const primaryUrl = syncPrimaryPhoto(itemId);
      res.json({ photo_url: primaryUrl, photos: getItemPhotos(itemId) });
    }
  );

  app.delete('/api/items/:id', requireAuth, (req: AuthedRequest, res) => {
    const itemId = Number(req.params.id);
    const existing = db
      .prepare('SELECT * FROM items WHERE id = ?')
      .get(itemId) as ItemRow | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Item not found.' });
      return;
    }
    if (existing.user_id !== req.user!.id && req.user!.role !== 'admin') {
      res.status(403).json({ error: 'Permission denied.' });
      return;
    }
    if (req.user!.role !== 'admin' && existing.status !== 'Reported') {
      res
        .status(400)
        .json({ error: 'Items under review or claimed cannot be deleted.' });
      return;
    }

    deleteAllItemUploads(itemId, existing.photo_url);
    db.prepare('DELETE FROM items WHERE id = ?').run(itemId);
    res.json({ message: 'Report deleted.' });
  });

  // --- Claims, In-App Messaging & Notifications ---
  app.post('/api/items/:id/claim', requireAuth, (req: AuthedRequest, res) => {
    const itemId = Number(req.params.id);
    const item = db
      .prepare('SELECT * FROM items WHERE id = ?')
      .get(itemId) as ItemRow | undefined;

    if (!item) {
      res.status(404).json({ error: 'Item not found.' });
      return;
    }
    if (item.user_id === req.user!.id) {
      res
        .status(400)
        .json({ error: 'You cannot submit a claim on your own report.' });
      return;
    }
    if (['Claimed', 'Returned', 'Closed'].includes(item.status)) {
      res.status(400).json({
        error: `This item is already ${item.status} and cannot be claimed.`,
      });
      return;
    }

    const existingClaim = db
      .prepare('SELECT id FROM claims WHERE item_id = ? AND claimant_id = ?')
      .get(itemId, req.user!.id) as { id: number } | undefined;
    if (existingClaim) {
      res.status(409).json({
        error: 'You already submitted a claim for this item.',
        claim_id: existingClaim.id,
      });
      return;
    }

    const answer = String(req.body.verification_answer || '').trim();
    if (answer.length < 10) {
      res.status(400).json({
        error:
          'Please provide at least 10 characters of identifying verification details.',
      });
      return;
    }

    const proofData = req.body.proof_data as string | null | undefined;
    const { url: proofUrl, error: uploadError } = saveBase64Image(proofData);
    if (uploadError) {
      res.status(400).json({ error: uploadError });
      return;
    }

    const claimRes = db
      .prepare(
        `INSERT INTO claims (item_id, claimant_id, verification_answer, proof_url, status, contact_shared)
         VALUES (?, ?, ?, ?, 'Pending', 0)`
      )
      .run(itemId, req.user!.id, answer, proofUrl);
    const claimId = Number(claimRes.lastInsertRowid);

    if (item.status === 'Reported') {
      db.prepare("UPDATE items SET status = 'Under Review', updated_at = datetime('now') WHERE id = ?").run(
        itemId
      );
      db.prepare(
        `INSERT INTO status_history (item_id, old_status, new_status, changed_by_id, note)
         VALUES (?, 'Reported', 'Under Review', ?, 'Claim submitted; item moved to Under Review.')`
      ).run(itemId, req.user!.id);
    }

    db.prepare(
      'INSERT INTO notifications (user_id, item_id, title, message) VALUES (?, ?, ?, ?)'
    ).run(
      item.user_id,
      itemId,
      `New claim on '${item.name}'`,
      'A campus member submitted a verification request. Use the in-app thread to communicate safely.'
    );

    const admins = db
      .prepare("SELECT id FROM users WHERE role = 'admin'")
      .all() as { id: number }[];
    const insertNotif = db.prepare(
      'INSERT INTO notifications (user_id, item_id, title, message) VALUES (?, ?, ?, ?)'
    );
    for (const adm of admins) {
      insertNotif.run(
        adm.id,
        itemId,
        `Pending Claim Review: ${item.name}`,
        'A new claim request is awaiting verification in the Admin Dashboard.'
      );
    }

    res.status(201).json({ id: claimId, message: 'Claim submitted.' });
  });

  app.get('/api/claims/:id', requireAuth, (req: AuthedRequest, res) => {
    const claimId = Number(req.params.id);
    const claim = db
      .prepare(
        `SELECT cl.*, u.full_name as claimant_name, u.email as claimant_email, u.phone as claimant_phone,
                u.user_type as claimant_type, u.role as claimant_role
         FROM claims cl
         JOIN users u ON cl.claimant_id = u.id
         WHERE cl.id = ?`
      )
      .get(claimId) as Record<string, unknown> | undefined;

    if (!claim) {
      res.status(404).json({ error: 'Claim not found.' });
      return;
    }

    const item = db
      .prepare(
        `SELECT i.*, c.name as category_name, u.full_name as poster_name, u.email as poster_email,
                u.phone as poster_phone, u.user_type as poster_type, u.role as poster_role
         FROM items i
         JOIN categories c ON i.category_id = c.id
         JOIN users u ON i.user_id = u.id
         WHERE i.id = ?`
      )
      .get(Number(claim.item_id)) as Record<string, unknown>;

    const isPoster = Number(item.user_id) === req.user!.id;
    const isClaimant = Number(claim.claimant_id) === req.user!.id;
    const isAdmin = req.user!.role === 'admin';

    if (!isPoster && !isClaimant && !isAdmin) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    const canViewContact =
      isAdmin || claim.status === 'Approved' || Boolean(claim.contact_shared);

    const messages = db
      .prepare(
        `SELECT m.id, m.sender_id, m.body, m.created_at, u.user_type, u.role
         FROM claim_messages m
         JOIN users u ON m.sender_id = u.id
         WHERE m.claim_id = ?
         ORDER BY m.created_at ASC, m.id ASC`
      )
      .all(claimId)
      .map((m: Record<string, unknown>) => ({
        id: m.id,
        sender_id: m.sender_id,
        body: m.body,
        created_at: m.created_at,
        is_me: Number(m.sender_id) === req.user!.id,
        sender_label:
          Number(m.sender_id) === req.user!.id
            ? 'You'
            : m.role === 'admin'
            ? 'Campus Admin'
            : Number(m.sender_id) === Number(item.user_id)
            ? `Item Poster (${getPublicRoleLabel('user', String(m.user_type))})`
            : `Claimant (${getPublicRoleLabel('user', String(m.user_type))})`,
      }));

    res.json({
      claim: {
        id: claim.id,
        item_id: claim.item_id,
        claimant_id: claim.claimant_id,
        verification_answer: claim.verification_answer,
        proof_url: claim.proof_url,
        status: claim.status,
        contact_shared: Boolean(claim.contact_shared),
        admin_remarks: claim.admin_remarks,
        created_at: claim.created_at,
      },
      item: {
        id: item.id,
        name: item.name,
        report_type: item.report_type,
        status: item.status,
        location: item.location,
        item_date: item.item_date,
        user_id: item.user_id,
        category_name: item.category_name,
      },
      can_view_contact: canViewContact,
      contacts: canViewContact
        ? {
            poster: {
              name: item.poster_name,
              email: item.poster_email,
              phone: item.poster_phone,
            },
            claimant: {
              name: claim.claimant_name,
              email: claim.claimant_email,
              phone: claim.claimant_phone,
            },
          }
        : null,
      messages,
    });
  });

  app.post(
    '/api/claims/:id/messages',
    requireAuth,
    (req: AuthedRequest, res) => {
      const claimId = Number(req.params.id);
      const body = String(req.body.body || '').trim();
      if (!body) {
        res.status(400).json({ error: 'Message cannot be empty.' });
        return;
      }

      const claim = db
        .prepare('SELECT id, item_id, claimant_id FROM claims WHERE id = ?')
        .get(claimId) as
        | { id: number; item_id: number; claimant_id: number }
        | undefined;
      if (!claim) {
        res.status(404).json({ error: 'Claim not found.' });
        return;
      }

      const item = db
        .prepare('SELECT id, name, user_id FROM items WHERE id = ?')
        .get(claim.item_id) as { id: number; name: string; user_id: number };

      const isPoster = item.user_id === req.user!.id;
      const isClaimant = claim.claimant_id === req.user!.id;
      const isAdmin = req.user!.role === 'admin';
      if (!isPoster && !isClaimant && !isAdmin) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }

      db.prepare(
        'INSERT INTO claim_messages (claim_id, sender_id, body) VALUES (?, ?, ?)'
      ).run(claimId, req.user!.id, body);

      const recipientId = isPoster ? claim.claimant_id : item.user_id;
      if (recipientId !== req.user!.id) {
        db.prepare(
          'INSERT INTO notifications (user_id, item_id, title, message) VALUES (?, ?, ?, ?)'
        ).run(
          recipientId,
          item.id,
          `New message on '${item.name}'`,
          'You received a reply in your private claim thread.'
        );
      }

      res.status(201).json({ message: 'Sent.' });
    }
  );

  app.post(
    '/api/claims/:id/approve-contact',
    requireAuth,
    (req: AuthedRequest, res) => {
      const claimId = Number(req.params.id);
      const claim = db
        .prepare('SELECT id, item_id, claimant_id FROM claims WHERE id = ?')
        .get(claimId) as
        | { id: number; item_id: number; claimant_id: number }
        | undefined;
      if (!claim) {
        res.status(404).json({ error: 'Claim not found.' });
        return;
      }
      const item = db
        .prepare('SELECT id, name, user_id FROM items WHERE id = ?')
        .get(claim.item_id) as { id: number; name: string; user_id: number };

      if (item.user_id !== req.user!.id && req.user!.role !== 'admin') {
        res.status(403).json({ error: 'Only the item poster or Admin can approve contact sharing.' });
        return;
      }

      db.prepare('UPDATE claims SET contact_shared = 1 WHERE id = ?').run(
        claimId
      );
      db.prepare(
        'INSERT INTO notifications (user_id, item_id, title, message) VALUES (?, ?, ?, ?)'
      ).run(
        claim.claimant_id,
        item.id,
        `Contact unlocked for '${item.name}'`,
        'Contact sharing was approved in your claim thread for campus coordination.'
      );
      res.json({ message: 'Contact details unlocked.' });
    }
  );

  // --- Dashboard & Notifications ---
  app.get('/api/dashboard', requireAuth, (req: AuthedRequest, res) => {
    const myItems = db
      .prepare(
        `SELECT i.*, c.name as category_name,
                (SELECT COUNT(*) FROM claims cl WHERE cl.item_id = i.id) as claim_count
         FROM items i
         JOIN categories c ON i.category_id = c.id
         WHERE i.user_id = ?
         ORDER BY i.created_at DESC, i.id DESC`
      )
      .all(req.user!.id);

    const myClaims = db
      .prepare(
        `SELECT cl.id, cl.item_id, cl.status, cl.admin_remarks, cl.contact_shared, cl.created_at,
                i.name as item_name, i.status as item_status, i.report_type
         FROM claims cl
         JOIN items i ON cl.item_id = i.id
         WHERE cl.claimant_id = ?
         ORDER BY cl.created_at DESC, cl.id DESC`
      )
      .all(req.user!.id);

    const notifications = db
      .prepare(
        `SELECT id, item_id, title, message, is_read, created_at
         FROM notifications
         WHERE user_id = ?
         ORDER BY created_at DESC, id DESC
         LIMIT 20`
      )
      .all(req.user!.id);

    res.json({
      items: myItems,
      claims: myClaims,
      notifications,
    });
  });

  app.post(
    '/api/notifications/:id/read',
    requireAuth,
    (req: AuthedRequest, res) => {
      const notifId = Number(req.params.id);
      const notif = db
        .prepare('SELECT user_id FROM notifications WHERE id = ?')
        .get(notifId) as { user_id: number } | undefined;
      if (!notif || notif.user_id !== req.user!.id) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }
      db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').run(
        notifId
      );
      res.json({ ok: true });
    }
  );

  app.post(
    '/api/notifications/read-all',
    requireAuth,
    (req: AuthedRequest, res) => {
      db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(
        req.user!.id
      );
      res.json({ ok: true });
    }
  );

  // --- Admin Routes ---
  app.get(
    '/api/admin/overview',
    requireAuth,
    requireAdmin,
    (_req: AuthedRequest, res) => {
      const pendingClaims = db
        .prepare(
          `SELECT cl.*, i.name as item_name, i.report_type, i.private_notes, i.status as item_status,
                  poster.full_name as poster_name, poster.email as poster_email, poster.phone as poster_phone,
                  claimant.full_name as claimant_name, claimant.email as claimant_email, claimant.phone as claimant_phone,
                  claimant.campus_id as claimant_campus_id
           FROM claims cl
           JOIN items i ON cl.item_id = i.id
           JOIN users poster ON i.user_id = poster.id
           JOIN users claimant ON cl.claimant_id = claimant.id
           WHERE cl.status = 'Pending'
           ORDER BY cl.created_at ASC`
        )
        .all();

      const items = db
        .prepare(
          `SELECT i.*, c.name as category_name, u.full_name as reporter_name, u.email as reporter_email, u.phone as reporter_phone
           FROM items i
           JOIN categories c ON i.category_id = c.id
           JOIN users u ON i.user_id = u.id
           ORDER BY i.created_at DESC, i.id DESC`
        )
        .all();

      const totalUsers = (
        db
          .prepare("SELECT COUNT(*) as c FROM users WHERE role = 'user'")
          .get() as { c: number }
      ).c;

      const returnedCount = (
        db
          .prepare("SELECT COUNT(*) as c FROM items WHERE status = 'Returned'")
          .get() as { c: number }
      ).c;

      res.json({
        pending_claims: pendingClaims,
        items,
        total_users: totalUsers,
        returned_count: returnedCount,
      });
    }
  );

  app.post(
    '/api/admin/claims/:id/review',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res) => {
      const claimId = Number(req.params.id);
      const decision = String(req.body.decision || '').toLowerCase();
      const remarks = String(req.body.admin_remarks || '').trim() || null;

      if (!['approve', 'reject'].includes(decision)) {
        res.status(400).json({ error: 'Invalid review decision.' });
        return;
      }

      const claim = db
        .prepare('SELECT * FROM claims WHERE id = ?')
        .get(claimId) as
        | { id: number; item_id: number; claimant_id: number; status: string }
        | undefined;
      if (!claim) {
        res.status(404).json({ error: 'Claim not found.' });
        return;
      }

      const item = db
        .prepare('SELECT * FROM items WHERE id = ?')
        .get(claim.item_id) as unknown as ItemRow;

      if (decision === 'approve') {
        db.prepare(
          `UPDATE claims
           SET status = 'Approved', contact_shared = 1, admin_remarks = ?, reviewed_at = datetime('now')
           WHERE id = ?`
        ).run(remarks, claimId);

        if (item.status !== 'Claimed') {
          db.prepare(
            "UPDATE items SET status = 'Claimed', updated_at = datetime('now') WHERE id = ?"
          ).run(item.id);
          db.prepare(
            `INSERT INTO status_history (item_id, old_status, new_status, changed_by_id, note)
             VALUES (?, ?, 'Claimed', ?, 'Ownership verified and claim approved by Admin.')`
          ).run(item.id, item.status, req.user!.id);
        }

        // Reject competing pending claims
        const others = db
          .prepare(
            "SELECT id, claimant_id FROM claims WHERE item_id = ? AND id != ? AND status = 'Pending'"
          )
          .all(item.id, claimId) as { id: number; claimant_id: number }[];
        for (const other of others) {
          db.prepare(
            `UPDATE claims
             SET status = 'Rejected', admin_remarks = 'Another claimant was verified for this item.', reviewed_at = datetime('now')
             WHERE id = ?`
          ).run(other.id);
          db.prepare(
            'INSERT INTO notifications (user_id, item_id, title, message) VALUES (?, ?, ?, ?)'
          ).run(
            other.claimant_id,
            item.id,
            `Claim Update: ${item.name}`,
            'Your claim was closed because another owner was verified.'
          );
        }

        db.prepare(
          'INSERT INTO notifications (user_id, item_id, title, message) VALUES (?, ?, ?, ?)'
        ).run(
          claim.claimant_id,
          item.id,
          `Claim Approved: ${item.name}`,
          remarks ||
            'Your claim was approved! Please bring your SVIT/Govt ID to the Admin Desk for handover.'
        );
        db.prepare(
          'INSERT INTO notifications (user_id, item_id, title, message) VALUES (?, ?, ?, ?)'
        ).run(
          item.user_id,
          item.id,
          `Owner Verified for '${item.name}'`,
          'Admin approved the claim. Contact details are now unlocked in the claim thread.'
        );

        res.json({ message: 'Claim approved and item marked as Claimed.' });
      } else {
        db.prepare(
          `UPDATE claims
           SET status = 'Rejected', admin_remarks = ?, reviewed_at = datetime('now')
           WHERE id = ?`
        ).run(remarks, claimId);

        db.prepare(
          'INSERT INTO notifications (user_id, item_id, title, message) VALUES (?, ?, ?, ?)'
        ).run(
          claim.claimant_id,
          item.id,
          `Claim Rejected: ${item.name}`,
          remarks ||
            'Verification details did not match. Please contact the Admin Desk if needed.'
        );

        const remainingPending = (
          db
            .prepare(
              "SELECT COUNT(*) as c FROM claims WHERE item_id = ? AND id != ? AND status = 'Pending'"
            )
            .get(item.id, claimId) as { c: number }
        ).c;

        if (remainingPending === 0 && item.status === 'Under Review') {
          db.prepare(
            "UPDATE items SET status = 'Reported', updated_at = datetime('now') WHERE id = ?"
          ).run(item.id);
          db.prepare(
            `INSERT INTO status_history (item_id, old_status, new_status, changed_by_id, note)
             VALUES (?, 'Under Review', 'Reported', ?, 'Claim rejected; listing reopened as Reported.')`
          ).run(item.id, req.user!.id);
        }

        res.json({ message: 'Claim rejected.' });
      }
    }
  );

  app.post(
    '/api/admin/items/:id/status',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res) => {
      const itemId = Number(req.params.id);
      const newStatus = String(req.body.status || '').trim();
      if (!(ITEM_STATUSES as readonly string[]).includes(newStatus)) {
        res.status(400).json({ error: 'Invalid status value.' });
        return;
      }

      const item = db
        .prepare('SELECT * FROM items WHERE id = ?')
        .get(itemId) as ItemRow | undefined;
      if (!item) {
        res.status(404).json({ error: 'Item not found.' });
        return;
      }

      if (item.status !== newStatus) {
        db.prepare(
          "UPDATE items SET status = ?, updated_at = datetime('now') WHERE id = ?"
        ).run(newStatus, itemId);
        db.prepare(
          `INSERT INTO status_history (item_id, old_status, new_status, changed_by_id, note)
           VALUES (?, ?, ?, ?, ?)`
        ).run(
          itemId,
          item.status,
          newStatus,
          req.user!.id,
          `Status updated by Admin from ${item.status} to ${newStatus}.`
        );
        db.prepare(
          'INSERT INTO notifications (user_id, item_id, title, message) VALUES (?, ?, ?, ?)'
        ).run(
          item.user_id,
          itemId,
          `Status Updated: ${item.name}`,
          `Your report status is now '${newStatus}'.`
        );
      }

      res.json({ message: `Status updated to ${newStatus}.` });
    }
  );

  app.delete(
    '/api/admin/items/:id',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res) => {
      const itemId = Number(req.params.id);
      const item = db
        .prepare('SELECT * FROM items WHERE id = ?')
        .get(itemId) as ItemRow | undefined;
      if (!item) {
        res.status(404).json({ error: 'Item not found.' });
        return;
      }
      deleteAllItemUploads(itemId, item.photo_url);
      db.prepare('DELETE FROM items WHERE id = ?').run(itemId);
      res.json({ message: 'Report removed for moderation.' });
    }
  );

  // Return clean JSON 404 for unknown API routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Vite middleware in development, static dist in production/shared builds
  const distDir = path.resolve(APP_ROOT, 'dist');
  const distIndex = path.join(distDir, 'index.html');
  const useStaticDist =
    process.env.NODE_ENV === 'production' ||
    (process.env.NODE_ENV !== 'development' && fs.existsSync(distIndex));

  if (!useStaticDist) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(
      express.static(distDir, {
        index: false,
        maxAge: '1d',
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(distIndex);
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SVIT Lost & Found server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SVIT Lost & Found server:', err);
  process.exit(1);
});
