require('dotenv').config();
const express = require('express');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');
const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';
const JWT_SECRET = process.env.JWT_SECRET || 'fallback_secret_key_change_me';
const DB_FILE = process.env.DB_FILE || 'database.db';
const isProd = process.env.NODE_ENV === 'production';

// In-memory session store and brute-force trackers
const sessions = new Map(); // sessionId -> { lastActivity: timestamp, csrfToken: string, admin: boolean }
const totpAttempts = {};     // { ip: { count: 0, lockUntil: timestamp } }
const passwordAttempts = {}; // { ip: { count: 0, lockUntil: timestamp } }

// Clean up expired sessions periodically (every 1 hour)
setInterval(() => {
  const now = Date.now();
  const idleLimit = 2 * 60 * 60 * 1000;
  for (const [sessionId, session] of sessions.entries()) {
    if (now - session.lastActivity > idleLimit) {
      sessions.delete(sessionId);
    }
  }
}, 60 * 60 * 1000).unref();

// Ensure database file directory exists (if nested path is used)
const dbDir = path.dirname(path.resolve(DB_FILE));
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

// Initialize SQLite database connection using Node's built-in node:sqlite
const db = new DatabaseSync(DB_FILE);

// --- Cơ chế in-memory caching bằng Map để giảm tải cho SQLite (TTL 5 phút) ---
const cache = new Map();
const CACHE_TTL = 5 * 60 * 1000; // 5 phút tính bằng miligiây

/**
 * Lấy dữ liệu từ cache nếu chưa hết hạn
 * @param {string} key - Cache key
 * @returns {any|null} Dữ liệu trong cache hoặc null nếu hết hạn/không tồn tại
 */
function cacheGet(key) {
  const cached = cache.get(key);
  if (!cached) return null;
  if (Date.now() > cached.expiry) {
    cache.delete(key);
    return null;
  }
  return cached.value;
}

/**
 * Lưu dữ liệu vào cache kèm thời gian hết hạn
 * @param {string} key - Cache key
 * @param {any} value - Dữ liệu cần lưu
 */
function cacheSet(key, value) {
  cache.set(key, {
    value,
    expiry: Date.now() + CACHE_TTL
  });
}

/**
 * Xóa toàn bộ cache khi có thay đổi dữ liệu (invalidate cache)
 */
function cacheClearAll() {
  cache.clear();
}


// Initialize DB schema
db.exec(`
  CREATE TABLE IF NOT EXISTS tips (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    category TEXT NOT NULL,
    category_en TEXT,
    title_en TEXT,
    content_en TEXT,
    translation_status TEXT DEFAULT 'pending',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME
  );
  CREATE INDEX IF NOT EXISTS idx_tips_category ON tips(category);
`);

// Run migration for existing databases
try {
  db.exec('ALTER TABLE tips ADD COLUMN updated_at DATETIME;');
  console.log('Migration: Added updated_at column successfully.');
} catch (err) {
  // Ignored if column already exists
}

try {
  db.exec('ALTER TABLE tips ADD COLUMN title_en TEXT;');
  console.log('Migration: Added title_en column successfully.');
} catch (err) {
  // Ignored if column already exists
}

try {
  db.exec('ALTER TABLE tips ADD COLUMN content_en TEXT;');
  console.log('Migration: Added content_en column successfully.');
} catch (err) {
  // Ignored if column already exists
}

try {
  db.exec("ALTER TABLE tips ADD COLUMN translation_status TEXT DEFAULT 'pending';");
  console.log('Migration: Added translation_status column successfully.');
} catch (err) {
  // Ignored if column already exists
}

try {
  db.exec("ALTER TABLE tips ADD COLUMN category_en TEXT;");
  console.log('Migration: Added category_en column successfully.');
} catch (err) {
  // Ignored if column already exists
}

// Seed initial tips if database is completely empty
const checkEmpty = db.prepare('SELECT COUNT(*) as count FROM tips').get();
if (checkEmpty.count === 0) {
  const insertStmt = db.prepare('INSERT INTO tips (title, content, category, created_at) VALUES (?, ?, ?, ?)');
  const now = new Date().toISOString();
  
  insertStmt.run(
    'Sử dụng LLM hiệu quả', 
    'Để khai thác tối đa sức mạnh của LLM (như Gemini, GPT), hãy áp dụng kỹ thuật RAG (Retrieval-Augmented Generation) kết hợp với prompt có cấu trúc rõ ràng:\n- Vai trò (Role)\n- Bối cảnh (Context)\n- Nhiệm vụ (Task)\n- Định dạng kết quả (Output format)\n\nTránh đưa các yêu cầu mơ hồ để nhận kết quả chính xác hơn.',
    'AI',
    now
  );
  insertStmt.run(
    'node:sqlite trong Node.js', 
    'Kể từ Node.js v22.5.0, bạn có thể sử dụng module built-in `node:sqlite` mà không cần cài thêm thư viện ngoài như `sqlite3` hay `better-sqlite3`.\nThao tác qua `DatabaseSync` rất nhanh, đồng bộ và loại bỏ hoàn toàn các lỗi liên quan đến biên dịch binary native trên hệ điều hành.',
    'Code',
    now
  );
  insertStmt.run(
    'Quy tắc 2 phút', 
    'Nếu một công việc nào đó chỉ mất dưới 2 phút để hoàn thành, hãy thực hiện nó ngay lập tức.\nQuy tắc này giúp bạn tránh tích tụ những việc vặt vãnh, giảm trì hoãn và giữ cho không gian làm việc cũng như tâm trí của bạn luôn gọn gàng.',
    'Life',
    now
  );
  console.log('Database pre-seeded with 3 starter tips.');
}

// Middleware setup
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Sliding session expiration middleware for authenticated admins
app.use((req, res, next) => {
  const authPaths = ['/api/verify-totp', '/api/totp-status', '/api/login', '/api/logout'];
  const isAuthPath = authPaths.some(p => req.path === p);
  const isStatic = req.path.match(/\.(js|css|png|jpg|jpeg|gif|ico|svg)$/);

  if (!isAuthPath && !isStatic) {
    const active = getActiveSession(req);
    if (active) {
      active.session.lastActivity = Date.now();
    }
  }
  next();
});

// Serve static assets from public folder
app.use(express.static(path.join(__dirname, 'public')));

// Helper to retrieve and validate an active session
function getActiveSession(req) {
  const token = req.cookies.auth_token;
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const { sessionId } = decoded;
    if (!sessionId) return null;
    const session = sessions.get(sessionId);
    if (!session) return null;
    
    const now = Date.now();
    const idleLimit = 2 * 60 * 60 * 1000; // 2 hours
    if (now - session.lastActivity > idleLimit) {
      sessions.delete(sessionId);
      return null;
    }
    return { session, sessionId };
  } catch (err) {
    return null;
  }
}

// Authentication Middleware
function requireAuth(req, res, next) {
  const active = getActiveSession(req);
  if (!active) {
    res.clearCookie('auth_token');
    return res.status(401).json({ error: 'Unauthorized: Vui lòng đăng nhập.' });
  }

  // Extend lastActivity
  active.session.lastActivity = Date.now();

  req.session = active.session;
  req.sessionId = active.sessionId;
  req.admin = { admin: true };

  // CSRF verification for state-changing requests
  if (['POST', 'PUT', 'DELETE'].includes(req.method)) {
    const clientToken = req.headers['x-csrf-token'];
    if (!clientToken || clientToken !== active.session.csrfToken) {
      return res.status(403).json({ error: 'Lỗi bảo mật: CSRF token không hợp lệ hoặc bị thiếu.' });
    }
  }

  next();
}

// OpenAI API Translation helper
async function translateTipViaOpenAI(title, content) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error('OPENAI_API_KEY is not configured in .env file.');
  }

  const model = process.env.OPENAI_MODEL || 'gpt-5.4-mini';
  console.log(`Translating tip via OpenAI API using model: ${model}...`);
  
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: model,
      response_format: { type: "json_object" },
      messages: [
        {
          role: 'system',
          content: 'You are a translation assistant. Translate the following Vietnamese blog tip (title and content) to English. Return a JSON object with two fields: "title" and "content". Keep English technical terms (such as tool names, programming code, JWT, RAG, etc.) exactly as they are in the original text (do not translate them). Keep the format, newlines, bullet points, numbers, and emojis (e.g. ✅, ❌) exactly the same as the original text.'
        },
        {
          role: 'user',
          content: JSON.stringify({ title, content })
        }
      ],
      temperature: 0.3
    })
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`OpenAI API returned status ${response.status}: ${errorBody}`);
  }

  const data = await response.json();
  if (!data.choices || data.choices.length === 0) {
    throw new Error('OpenAI API returned empty choices.');
  }

  try {
    const parsed = JSON.parse(data.choices[0].message.content);
    if (!parsed.title || !parsed.content) {
      throw new Error('OpenAI API response JSON does not contain title or content.');
    }
    return {
      title_en: parsed.title.trim(),
      content_en: parsed.content.trim()
    };
  } catch (parseErr) {
    throw new Error('Failed to parse translation JSON from OpenAI response: ' + parseErr.message + '. Content was: ' + data.choices[0].message.content);
  }
}

// OpenAI API Translation helper for Category
async function translateCategoryViaOpenAI(category) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error('OPENAI_API_KEY is not configured in .env file.');
  }

  const model = process.env.OPENAI_MODEL || 'gpt-5.4-mini';
  console.log(`Translating category via OpenAI API using model: ${model}...`);
  
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: model,
      messages: [
        {
          role: 'system',
          content: 'Translate this Vietnamese category/topic name to a short, natural English equivalent. Return ONLY the translated text, no explanation, no quotes.'
        },
        {
          role: 'user',
          content: category
        }
      ],
      temperature: 0.3
    })
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`OpenAI API returned status ${response.status}: ${errorBody}`);
  }

  const data = await response.json();
  if (!data.choices || data.choices.length === 0) {
    throw new Error('OpenAI API returned empty choices.');
  }

  const translatedText = data.choices[0].message.content.trim();
  // Loại bỏ dấu ngoặc kép bọc ngoài nếu có
  return translatedText.replace(/^["']|["']$/g, '').trim();
}

// Page Routes (HTML template views)
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'index.html'));
});

app.get('/tips/:id', (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'tip-detail.html'));
});

app.get('/login', (req, res) => {
  const active = getActiveSession(req);
  if (active) {
    active.session.lastActivity = Date.now();
    return res.redirect('/admin');
  }
  res.sendFile(path.join(__dirname, 'views', 'login.html'));
});

app.get('/admin', (req, res) => {
  const active = getActiveSession(req);
  if (!active) {
    res.clearCookie('auth_token');
    return res.redirect('/login');
  }
  active.session.lastActivity = Date.now();
  res.sendFile(path.join(__dirname, 'views', 'admin.html'));
});

// REST API Routes

// 1. Auth APIs

// Verify TOTP token
app.post('/api/verify-totp', (req, res) => {
  const ip = req.ip;
  const now = Date.now();

  // Brute force check
  if (totpAttempts[ip] && totpAttempts[ip].lockUntil > now) {
    const waitMinutes = Math.ceil((totpAttempts[ip].lockUntil - now) / 1000 / 60);
    return res.status(429).json({ error: `Quá nhiều lần thử sai. Vui lòng thử lại sau ${waitMinutes} phút.` });
  }

  const { code } = req.body;
  if (!code) {
    return res.status(400).json({ error: 'Mã xác thực là bắt buộc.' });
  }

  const totpSecret = process.env.ADMIN_TOTP_SECRET;
  if (!totpSecret) {
    console.error('Lỗi: ADMIN_TOTP_SECRET chưa được cấu hình trong .env');
    return res.status(401).json({ error: 'Mã xác thực không chính xác.' });
  }

  // Validate format: must be exactly 6 digits
  const trimmedCode = code.trim();
  if (!/^\d{6}$/.test(trimmedCode)) {
    return res.status(400).json({ error: 'Mã xác thực phải gồm đúng 6 chữ số.' });
  }

  const { verifySync } = require('otplib');
  let result;
  try {
    result = verifySync({
      token: trimmedCode,
      secret: totpSecret,
      epochTolerance: 30 // ±30s time window drift (±1 time step)
    });
  } catch (err) {
    // otplib throws TokenFormatError, SecretTooShortError, etc.
    console.error('TOTP verifySync error:', err.message);
    result = { valid: false };
  }

  if (!result || !result.valid) {
    if (!totpAttempts[ip]) {
      totpAttempts[ip] = { count: 0, lockUntil: 0 };
    }
    totpAttempts[ip].count++;
    if (totpAttempts[ip].count >= 5) {
      totpAttempts[ip].lockUntil = now + 5 * 60 * 1000; // Lock for 5 minutes
      return res.status(429).json({ error: 'Mã xác thực không chính xác. Tài khoản đã bị tạm khóa nhập mã trong 5 phút do thử sai quá nhiều lần.' });
    }
    return res.status(401).json({ error: 'Mã xác thực không chính xác.' });
  }

  // Reset TOTP attempts count upon successful verification
  delete totpAttempts[ip];

  // Set session-based totp_token cookie
  const totpToken = jwt.sign({ totp_verified: true }, JWT_SECRET, { expiresIn: '15m' });
  res.cookie('totp_token', totpToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'strict'
  });

  res.json({ success: true });
});

// Check if TOTP has already been verified in this session
app.get('/api/totp-status', (req, res) => {
  const totpToken = req.cookies.totp_token;
  if (!totpToken) {
    return res.json({ verified: false });
  }
  try {
    jwt.verify(totpToken, JWT_SECRET);
    res.json({ verified: true });
  } catch (err) {
    res.clearCookie('totp_token');
    res.json({ verified: false });
  }
});

app.post('/api/login', (req, res) => {
  // Check if TOTP is verified first
  const totpToken = req.cookies.totp_token;
  if (!totpToken) {
    return res.status(403).json({ error: 'Vui lòng nhập mã xác thực TOTP trước.', requireTotp: true });
  }
  try {
    jwt.verify(totpToken, JWT_SECRET);
  } catch (err) {
    res.clearCookie('totp_token');
    return res.status(403).json({ error: 'Phiên xác thực TOTP đã hết hạn. Vui lòng thử lại.', requireTotp: true });
  }

  const ip = req.ip;
  const now = Date.now();

  // Brute force check for password
  if (passwordAttempts[ip] && passwordAttempts[ip].lockUntil > now) {
    const waitMinutes = Math.ceil((passwordAttempts[ip].lockUntil - now) / 1000 / 60);
    return res.status(429).json({ error: `Quá nhiều lần thử sai. Vui lòng thử lại sau ${waitMinutes} phút.` });
  }

  const { password } = req.body;
  if (!password) {
    return res.status(400).json({ error: 'Password là bắt buộc.' });
  }
  if (password !== ADMIN_PASSWORD) {
    if (!passwordAttempts[ip]) {
      passwordAttempts[ip] = { count: 0, lockUntil: 0 };
    }
    passwordAttempts[ip].count++;
    if (passwordAttempts[ip].count >= 5) {
      passwordAttempts[ip].lockUntil = now + 5 * 60 * 1000; // Lock for 5 minutes
      return res.status(429).json({ error: 'Mật khẩu không chính xác. Tài khoản đã bị tạm khóa nhập mật khẩu trong 5 phút do thử sai quá nhiều lần.' });
    }
    return res.status(401).json({ error: 'Mật khẩu không đúng.' });
  }
  
  // Login success! Reset attempts
  delete passwordAttempts[ip];
  if (totpAttempts[ip]) {
    delete totpAttempts[ip];
  }

  // Clear TOTP verification cookie since authentication is complete
  res.clearCookie('totp_token');

  // Create server-side session
  const sessionId = require('crypto').randomUUID();
  const csrfToken = require('crypto').randomBytes(32).toString('hex');
  
  sessions.set(sessionId, {
    lastActivity: Date.now(),
    csrfToken: csrfToken,
    admin: true
  });

  // Sign JWT token containing sessionId
  const token = jwt.sign({ sessionId: sessionId }, JWT_SECRET);
  
  res.cookie('auth_token', token, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'strict'
  });
  
  res.json({ success: true });
});

app.post('/api/logout', (req, res) => {
  const token = req.cookies.auth_token;
  if (token) {
    try {
      const decoded = jwt.verify(token, JWT_SECRET);
      const { sessionId } = decoded;
      if (sessionId) {
        sessions.delete(sessionId);
      }
    } catch (err) {
      // Ignore
    }
  }
  res.clearCookie('auth_token');
  res.clearCookie('totp_token');
  res.json({ success: true });
});

app.get('/api/auth-check', (req, res) => {
  const active = getActiveSession(req);
  if (!active) {
    res.clearCookie('auth_token');
    return res.json({ authenticated: false });
  }
  active.session.lastActivity = Date.now();
  res.json({ authenticated: true, csrfToken: active.session.csrfToken });
});

// 2. Tips APIs

// Get all tips (supports search & category filters)
app.get('/api/tips', (req, res, next) => {
  const { search, category } = req.query;
  // Cache key phân biệt theo search và category query string
  const cacheKey = `tips:${search || ''}:${category || ''}`;
  const cachedData = cacheGet(cacheKey);

  if (cachedData) {
    // Trả về dữ liệu từ cache nếu hit
    return res.json(cachedData);
  }

  let sql = 'SELECT * FROM tips';
  const params = [];
  const conditions = [];

  if (category) {
    conditions.push('category = ?');
    params.push(category);
  }

  if (search) {
    conditions.push('(title LIKE ? OR content LIKE ?)');
    params.push(`%${search}%`);
    params.push(`%${search}%`);
  }

  if (conditions.length > 0) {
    sql += ' WHERE ' + conditions.join(' AND ');
  }

  sql += ' ORDER BY created_at DESC';

  try {
    const stmt = db.prepare(sql);
    const rows = stmt.all(...params);
    // Lưu kết quả truy vấn vào cache
    cacheSet(cacheKey, rows);
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// Get list of unique categories
app.get('/api/categories', (req, res, next) => {
  // Cache key cố định cho danh sách các categories
  const cacheKey = 'categories';
  const cachedData = cacheGet(cacheKey);

  if (cachedData) {
    // Trả về dữ liệu từ cache nếu hit
    return res.json(cachedData);
  }

  try {
    const stmt = db.prepare('SELECT category, MAX(category_en) as category_en FROM tips GROUP BY category ORDER BY category ASC');
    const rows = stmt.all();
    const categories = rows
      .filter(r => r.category)
      .map(r => ({
        category: r.category,
        category_en: r.category_en || null
      }));
    // Lưu kết quả truy vấn vào cache
    cacheSet(cacheKey, categories);
    res.json(categories);
  } catch (err) {
    next(err);
  }
});

// Get details of a single tip (for editing)
app.get('/api/tips/:id', (req, res, next) => {
  const { id } = req.params;
  // Cache key theo từng tip id
  const cacheKey = `tip:${id}`;
  const cachedData = cacheGet(cacheKey);

  if (cachedData) {
    // Trả về dữ liệu từ cache nếu hit
    return res.json(cachedData);
  }

  try {
    const stmt = db.prepare('SELECT * FROM tips WHERE id = ?');
    const tip = stmt.get(id);
    if (!tip) {
      return res.status(404).json({ error: 'Không tìm thấy tip.' });
    }
    // Lưu kết quả truy vấn vào cache
    cacheSet(cacheKey, tip);
    res.json(tip);
  } catch (err) {
    next(err);
  }
});

// Create a new tip (Auth required)
app.post('/api/tips', requireAuth, async (req, res, next) => {
  const { title, content, category, title_en, content_en, translate_category } = req.body;
  if (!title || !content || !category) {
    return res.status(400).json({ error: 'Tiêu đề, nội dung và category là bắt buộc.' });
  }
  
  const trimmedCategory = category.trim();
  if (!trimmedCategory) {
    return res.status(400).json({ error: 'Category không được để trống.' });
  }

  const now = new Date().toISOString();
  let finalTitleEn = title_en ? title_en.trim() : null;
  let finalContentEn = content_en ? content_en.trim() : null;
  let translationStatus = 'pending';

  // If the admin manually input English title and content, we use them and set status to 'done'
  if (finalTitleEn && finalContentEn) {
    translationStatus = 'done';
  } else {
    // Attempt automatic translation
    try {
      const translation = await translateTipViaOpenAI(title.trim(), content.trim());
      finalTitleEn = translation.title_en;
      finalContentEn = translation.content_en;
      translationStatus = 'done';
    } catch (err) {
      console.error('Translation error during tip creation:', err.message);
      translationStatus = 'failed';
    }
  }

  // --- Dịch category tự động dựa trên flag translate_category ---
  let finalCategoryEn = null;
  const shouldTranslateCategory = translate_category === true || translate_category === 'true';
  if (shouldTranslateCategory && trimmedCategory) {
    try {
      finalCategoryEn = await translateCategoryViaOpenAI(trimmedCategory);
    } catch (err) {
      console.error('Category translation error during tip creation:', err.message);
      finalCategoryEn = null;
    }
  }

  try {
    const stmt = db.prepare('INSERT INTO tips (title, content, category, category_en, title_en, content_en, translation_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    const info = stmt.run(title.trim(), content.trim(), trimmedCategory, finalCategoryEn, finalTitleEn, finalContentEn, translationStatus, now);
    
    // Xóa toàn bộ cache khi tạo mới tip thành công
    cacheClearAll();

    res.status(201).json({
      id: info.lastInsertRowid,
      title: title.trim(),
      content: content.trim(),
      category: trimmedCategory,
      category_en: finalCategoryEn,
      title_en: finalTitleEn,
      content_en: finalContentEn,
      translation_status: translationStatus,
      created_at: now
    });
  } catch (err) {
    next(err);
  }
});

// Update an existing tip (Auth required)
app.put('/api/tips/:id', requireAuth, async (req, res, next) => {
  const { id } = req.params;
  const { title, content, category, title_en, content_en, translate_category } = req.body;
  
  if (!title || !content || !category) {
    return res.status(400).json({ error: 'Tiêu đề, nội dung và category là bắt buộc.' });
  }
  
  const trimmedCategory = category.trim();
  if (!trimmedCategory) {
    return res.status(400).json({ error: 'Category không được để trống.' });
  }

  // Get current tip from DB
  let existingTip;
  try {
    existingTip = db.prepare('SELECT * FROM tips WHERE id = ?').get(id);
    if (!existingTip) {
      return res.status(404).json({ error: 'Không tìm thấy tip để cập nhật.' });
    }
  } catch (err) {
    return next(err);
  }

  const viTitleChanged = existingTip.title.trim() !== title.trim();
  const viContentChanged = existingTip.content.trim() !== content.trim();
  const categoryChanged = existingTip.category.trim() !== trimmedCategory;

  let finalTitleEn = title_en ? title_en.trim() : null;
  let finalContentEn = content_en ? content_en.trim() : null;
  let translationStatus = existingTip.translation_status || 'pending';

  // If Vietnamese content has changed, we must re-translate!
  if (viTitleChanged || viContentChanged) {
    try {
      const translation = await translateTipViaOpenAI(title.trim(), content.trim());
      finalTitleEn = translation.title_en;
      finalContentEn = translation.content_en;
      translationStatus = 'done';
    } catch (err) {
      console.error('Translation error during tip update:', err.message);
      translationStatus = 'failed';
    }
  } else {
    // Vietnamese content did NOT change.
    // If English translation has been manually updated by user:
    const enTitleChanged = (existingTip.title_en || '').trim() !== (finalTitleEn || '').trim();
    const enContentChanged = (existingTip.content_en || '').trim() !== (finalContentEn || '').trim();
    
    if (enTitleChanged || enContentChanged) {
      translationStatus = 'done';
    }
  }

  // --- Dịch category tự động dựa trên flag translate_category ---
  let finalCategoryEn = existingTip.category_en;
  const shouldTranslateCategory = translate_category === true || translate_category === 'true';

  if (shouldTranslateCategory) {
    try {
      finalCategoryEn = await translateCategoryViaOpenAI(trimmedCategory);
    } catch (err) {
      console.error('Category translation error during tip update:', err.message);
      finalCategoryEn = null;
    }
  } else {
    if (categoryChanged) {
      finalCategoryEn = null;
    }
  }

  try {
    const stmt = db.prepare('UPDATE tips SET title = ?, content = ?, category = ?, category_en = ?, title_en = ?, content_en = ?, translation_status = ?, updated_at = ? WHERE id = ?');
    const now = new Date().toISOString();
    const info = stmt.run(title.trim(), content.trim(), trimmedCategory, finalCategoryEn, finalTitleEn, finalContentEn, translationStatus, now, id);
    
    if (info.changes === 0) {
      return res.status(404).json({ error: 'Không tìm thấy tip để cập nhật.' });
    }
    
    // Xóa toàn bộ cache khi cập nhật tip thành công
    cacheClearAll();

    res.json({
      id: Number(id),
      title: title.trim(),
      content: content.trim(),
      category: trimmedCategory,
      category_en: finalCategoryEn,
      title_en: finalTitleEn,
      content_en: finalContentEn,
      translation_status: translationStatus,
      updated_at: now
    });
  } catch (err) {
    next(err);
  }
});

// Translate a specific tip (Auth required)
app.post('/api/tips/:id/translate', requireAuth, async (req, res, next) => {
  const { id } = req.params;
  try {
    const tip = db.prepare('SELECT * FROM tips WHERE id = ?').get(id);
    if (!tip) {
      return res.status(404).json({ error: 'Không tìm thấy tip.' });
    }

    const translation = await translateTipViaOpenAI(tip.title, tip.content);
    
    const stmt = db.prepare('UPDATE tips SET title_en = ?, content_en = ?, translation_status = ?, updated_at = ? WHERE id = ?');
    const now = new Date().toISOString();
    stmt.run(translation.title_en, translation.content_en, 'done', now, id);

    // Xóa toàn bộ cache khi dịch tip thành công
    cacheClearAll();

    res.json({
      success: true,
      title_en: translation.title_en,
      content_en: translation.content_en,
      translation_status: 'done'
    });
  } catch (err) {
    console.error(`Translation error on manual request for ID ${id}:`, err.message);
    try {
      db.prepare("UPDATE tips SET translation_status = 'failed' WHERE id = ?").run(id);
      // Xóa toàn bộ cache khi cập nhật status dịch sang failed thành công
      cacheClearAll();
    } catch (dbErr) {
      console.error('Failed to set translation status to failed in DB:', dbErr.message);
    }
    next(err);
  }
});

// Bulk translate all untranslated tips (Auth required)
app.post('/api/tips/translate-all', requireAuth, async (req, res, next) => {
  try {
    const tips = db.prepare("SELECT * FROM tips WHERE translation_status IS NULL OR translation_status != 'done'").all();
    if (tips.length === 0) {
      return res.json({ message: 'Không có tip nào cần dịch.' });
    }

    let successCount = 0;
    let failCount = 0;

    for (const tip of tips) {
      try {
        const translation = await translateTipViaOpenAI(tip.title, tip.content);
        const stmt = db.prepare('UPDATE tips SET title_en = ?, content_en = ?, translation_status = ?, updated_at = ? WHERE id = ?');
        const now = new Date().toISOString();
        stmt.run(translation.title_en, translation.content_en, 'done', now, tip.id);
        successCount++;
      } catch (err) {
        console.error(`Error translating tip ID ${tip.id}:`, err.message);
        try {
          db.prepare("UPDATE tips SET translation_status = 'failed' WHERE id = ?").run(tip.id);
        } catch (dbErr) {
          console.error('Failed to set status to failed in DB:', dbErr.message);
        }
        failCount++;
      }
    }

    // Xóa toàn bộ cache khi kết thúc dịch hàng loạt nếu có ít nhất 1 tip thay đổi trạng thái/dữ liệu
    if (successCount > 0 || failCount > 0) {
      cacheClearAll();
    }

    res.json({
      message: `Hoàn thành dịch hàng loạt. Thành công: ${successCount}, Thất bại: ${failCount}.`
    });
  } catch (err) {
    next(err);
  }
});

// Delete a tip (Auth required)
app.delete('/api/tips/:id', requireAuth, (req, res, next) => {
  const { id } = req.params;
  try {
    const stmt = db.prepare('DELETE FROM tips WHERE id = ?');
    const info = stmt.run(id);
    
    if (info.changes === 0) {
      return res.status(404).json({ error: 'Không tìm thấy tip để xoá.' });
    }
    
    // Xóa toàn bộ cache khi xóa tip thành công
    cacheClearAll();

    res.json({ success: true, message: 'Đã xoá tip thành công.' });
  } catch (err) {
    next(err);
  }
});

// Global error handling middleware
app.use((err, req, res, next) => {
  console.error('Server Error:', {
    message: err.message,
    stack: err.stack,
    method: req.method,
    url: req.url,
    ip: req.ip,
    body: req.body,
    query: req.query
  });

  if (res.headersSent) {
    return next(err);
  }

  res.status(500).json({ error: 'Đã có lỗi xảy ra, vui lòng thử lại.' });
});

// Start Server
app.listen(PORT, () => {
  console.log(`=================================================`);
  console.log(`🚀 Tips Hub Server đang chạy tại: http://localhost:${PORT}`);
  console.log(`🛡️  Trang admin (ẩn): http://localhost:${PORT}/admin`);
  console.log(`📂 Database SQLite: ${path.resolve(DB_FILE)}`);
  console.log(`=================================================`);
});
