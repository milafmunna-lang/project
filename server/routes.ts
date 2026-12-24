import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { db } from './db.ts';
import {
  hashPassword,
  verifyPassword,
  hashResetToken,
  createSessionToken,
  setSessionCookie,
  clearSessionCookie,
  requireAuth,
  requireRole,
  generateRotatingQrToken,
  verifyRotatingQrToken,
  generateDigitalIdHash,
} from './auth.ts';
import { generateAiText, generateAiJson, formatAiError } from './ai.ts';
import {
  DESCRIPTOR_DIM,
  encryptBiometricDescriptor,
  decryptBiometricDescriptor,
  cosineSimilarity,
  sanitizeCsvCell,
  escapeXml,
  isSafeHttpUrl,
} from './crypto.ts';

export const apiRouter = Router();

function sanitizeUser(row: Record<string, unknown>) {
  if (!row) return null;
  const copy = { ...row };
  delete copy.password_hash;
  delete copy.token_version;
  return copy;
}

function getPublicUser(row: Record<string, unknown>) {
  // Never expose personal email/roll/contact info publicly unless allowed
  return {
    id: row.id,
    name: row.name,
    role: row.role,
    avatar_url: row.avatar_url,
    department: row.department,
    branch: row.branch,
    academic_year: row.academic_year,
    semester: row.semester,
    bio: row.bio,
    xp: row.xp,
    coins: row.coins,
    streak: row.streak,
    level: row.level,
    is_demo: row.is_demo,
    verification_status: row.verification_status,
    college_name: row.college_name,
  };
}

function recalcLevel(xp: number): number {
  return Math.max(1, Math.floor(xp / 350) + 1);
}

// ============================================================
// PUBLIC & AUTH ROUTES
// ============================================================

apiRouter.get('/health', (_req, res) => {
  res.json({ status: 'ok', database: 'sqlite', timestamp: new Date().toISOString() });
});

apiRouter.get('/colleges', (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  if (q) {
    const pattern = `%${q}%`;
    const rows = db
      .prepare(
        `SELECT * FROM colleges WHERE lower(name) LIKE ? OR lower(university) LIKE ? OR lower(state) LIKE ? OR lower(code) LIKE ? ORDER BY name`
      )
      .all(pattern, pattern, pattern, pattern);
    res.json({ colleges: rows });
    return;
  }
  const rows = db.prepare(`SELECT * FROM colleges ORDER BY name`).all();
  res.json({ colleges: rows });
});

apiRouter.post('/colleges/request', (req, res) => {
  const parsed = z
    .object({
      name: z.string().min(3).max(120),
      university: z.string().min(3).max(120),
      state: z.string().min(2).max(60),
      country: z.string().min(2).max(60).default('India'),
      code: z.string().min(2).max(24),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide valid institution details.' });
    return;
  }
  try {
    const result = db
      .prepare(
        `INSERT INTO colleges (name, university, state, country, code, status) VALUES (?, ?, ?, ?, ?, 'pending_verification')`
      )
      .run(
        parsed.data.name.trim(),
        parsed.data.university.trim(),
        parsed.data.state.trim(),
        parsed.data.country.trim(),
        parsed.data.code.trim().toUpperCase()
      );
    res.status(201).json({ id: Number(result.lastInsertRowid), status: 'pending_verification' });
  } catch {
    res.status(409).json({ error: 'An institution with that code is already registered.' });
  }
});

apiRouter.get('/auth/demo-accounts', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT id, email, name, role, avatar_url, branch, roll_number, department
       FROM users WHERE is_demo = 1 ORDER BY
       CASE role WHEN 'admin' THEN 1 WHEN 'faculty' THEN 2 ELSE 3 END, id ASC`
    )
    .all();
  res.json({ accounts: rows });
});

apiRouter.post('/auth/demo-login', (req, res) => {
  const parsed = z.object({ userId: z.number().int().positive() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid demo profile ID is required.' });
    return;
  }
  const row = db
    .prepare(
      `SELECT u.*, c.name AS college_name, c.university AS university_name
       FROM users u LEFT JOIN colleges c ON c.id = u.college_id
       WHERE u.id = ? AND u.is_demo = 1`
    )
    .get(parsed.data.userId) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Demo profile not found.' });
    return;
  }
  const token = createSessionToken({
    id: Number(row.id),
    email: String(row.email),
    name: String(row.name),
    role: row.role as 'student' | 'faculty' | 'admin',
    isDemo: true,
    tokenVersion: Number(row.token_version ?? 1),
  });
  setSessionCookie(res, token);
  res.json({ token, user: sanitizeUser(row), message: 'Login successful. Redirecting to dashboard.' });
});

apiRouter.post('/auth/register', (req, res) => {
  const parsed = z
    .object({
      name: z.string().trim().min(2).max(100),
      email: z.string().trim().email().max(160),
      password: z.string().min(8).max(128),
      role: z.enum(['student', 'faculty']).default('student'),
      collegeId: z.number().int().positive().optional(),
      department: z.string().trim().max(100).optional(),
      branch: z.string().trim().max(100).optional(),
      course: z.string().trim().max(100).optional(),
      regulation: z.string().trim().max(40).optional(),
      academicYear: z.string().trim().max(40).optional(),
      semester: z.number().int().min(1).max(8).optional(),
      rollNumber: z.string().trim().max(50).optional(),
      registrationNumber: z.string().trim().max(60).optional(),
      admissionYear: z.number().int().min(2000).max(2035).optional(),
      officialEmail: z.string().trim().email().optional().or(z.literal('')),
      digilockerChoice: z.enum(['skip', 'connect']).default('skip'),
      digilockerConsent: z.boolean().default(false),
      guardianConsent: z.boolean().default(false),
    })
    .safeParse(req.body);

  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    const field = firstIssue?.path?.[0] ? String(firstIssue.path[0]) : '';
    const detail =
      field === 'password'
        ? 'Password must be at least 8 characters.'
        : field === 'email' || field === 'officialEmail'
          ? 'Please enter a valid email address.'
          : field === 'name'
            ? 'Please enter your full name (at least 2 characters).'
            : 'Please complete all required registration fields (password min 8 chars).';
    res.status(400).json({ error: detail });
    return;
  }

  const d = parsed.data;
  const normalizedEmail = d.email.trim().toLowerCase();
  const normalizedOfficialEmail = d.officialEmail ? d.officialEmail.trim().toLowerCase() : null;
  const existing = db
    .prepare(
      `SELECT id FROM users
       WHERE lower(email) = ?
          OR (official_email IS NOT NULL AND lower(official_email) = ?)
          OR (? IS NOT NULL AND (lower(email) = ? OR (official_email IS NOT NULL AND lower(official_email) = ?)))`
    )
    .get(
      normalizedEmail,
      normalizedEmail,
      normalizedOfficialEmail,
      normalizedOfficialEmail,
      normalizedOfficialEmail
    );
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists. Please sign in instead.' });
    return;
  }

  let resolvedCollegeId = d.collegeId;
  if (resolvedCollegeId !== undefined) {
    const foundCollege = db.prepare('SELECT id FROM colleges WHERE id = ?').get(resolvedCollegeId) as { id: number } | undefined;
    if (!foundCollege) {
      res.status(400).json({ error: 'Selected institution was not found. Please pick a listed college.' });
      return;
    }
  } else {
    const defaultCollege = db.prepare('SELECT id FROM colleges ORDER BY id ASC LIMIT 1').get() as { id: number } | undefined;
    resolvedCollegeId = defaultCollege?.id ?? 1;
  }

  const hash = hashPassword(d.password);
  const verificationStatus = d.rollNumber && resolvedCollegeId ? 'pending_verification' : 'unverified';
  const digiStatus = d.digilockerChoice === 'connect' && d.digilockerConsent ? 'connected_sandbox' : 'skipped';
  const digiDocs =
    digiStatus === 'connected_sandbox'
      ? JSON.stringify([
          { type: 'Consent Logged', status: 'Pending Official DigiLocker API Authorization', note: 'No password or OTP collected.' },
        ])
      : null;

  const insert = db.prepare(`
    INSERT INTO users (
      email, name, password_hash, role, is_demo, college_id,
      department, branch, course, regulation, academic_year, semester,
      roll_number, registration_number, admission_year, official_email,
      verification_status, digilocker_status, digilocker_docs_json, guardian_consent,
      xp, coins, streak, level
    ) VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 50, 25, 1, 1)
  `);

  const result = insert.run(
    normalizedEmail,
    d.name,
    hash,
    d.role,
    resolvedCollegeId,
    d.department || 'Computer Science & Engineering',
    d.branch || 'CSE',
    d.course || 'B.Tech',
    d.regulation || 'R22',
    d.academicYear || '1st Year',
    d.semester ?? 1,
    d.rollNumber || null,
    d.registrationNumber || null,
    d.admissionYear ?? new Date().getFullYear(),
    normalizedOfficialEmail,
    verificationStatus,
    digiStatus,
    digiDocs,
    d.guardianConsent ? 1 : 0
  );

  const userId = Number(result.lastInsertRowid);
  const idCode = generateDigitalIdHash(userId, d.rollNumber || `STU-${userId}`);
  db.prepare('UPDATE users SET digital_id_code = ? WHERE id = ?').run(idCode, userId);
  db.prepare('INSERT OR IGNORE INTO notification_preferences (user_id) VALUES (?)').run(userId);
  db.prepare(`
    INSERT INTO notifications (user_id, type, title, message, priority)
    VALUES (?, 'academics', 'Welcome to StudyAI Smart Campus', ?, 'normal')
  `).run(
    userId,
    'Your account has been created. Complete verification through your college administrator for official student ID status.'
  );

  const row = db
    .prepare(
      `SELECT u.*, c.name AS college_name, c.university AS university_name
       FROM users u LEFT JOIN colleges c ON c.id = u.college_id WHERE u.id = ?`
    )
    .get(userId) as Record<string, unknown>;

  const token = createSessionToken({
    id: userId,
    email: String(row.email),
    name: String(row.name),
    role: row.role as 'student' | 'faculty' | 'admin',
    isDemo: false,
    tokenVersion: Number(row.token_version ?? 1),
  });

  setSessionCookie(res, token);
  res.status(201).json({
    token,
    user: sanitizeUser(row),
    message: 'Account created successfully.',
  });
});

apiRouter.post('/auth/login', (req, res) => {
  const parsed = z
    .object({
      email: z.string().trim().email(),
      password: z.string().min(1),
      portalRole: z.enum(['student', 'faculty']).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid email address and password.' });
    return;
  }
  const normalizedEmail = parsed.data.email.trim().toLowerCase();
  const row = db
    .prepare(
      `SELECT u.*, c.name AS college_name, c.university AS university_name
       FROM users u LEFT JOIN colleges c ON c.id = u.college_id
       WHERE lower(u.email) = ? OR (u.official_email IS NOT NULL AND lower(u.official_email) = ?)`
    )
    .get(normalizedEmail, normalizedEmail) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(401).json({
      error:
        parsed.data.portalRole === 'faculty'
          ? 'No faculty account found with this email. Please create a faculty account first.'
          : 'Account not registered. Please complete Student Onboarding.',
    });
    return;
  }

  if (Boolean(row.is_demo)) {
    res.status(401).json({
      error: `This is a sample profile (${row.name}). Click its card under Sample Profiles below to sign in directly.`,
    });
    return;
  }

  if (!verifyPassword(parsed.data.password, String(row.password_hash))) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const userRole = row.role as 'student' | 'faculty' | 'admin';
  if (parsed.data.portalRole === 'faculty' && userRole === 'student') {
    res.status(403).json({
      error: 'This account is registered as a Student. Please switch to the Student Login tab.',
    });
    return;
  }
  if (parsed.data.portalRole === 'student' && (userRole === 'faculty' || userRole === 'admin')) {
    res.status(403).json({
      error: 'This account is registered as Faculty/Admin. Please switch to the Faculty Login tab.',
    });
    return;
  }

  const token = createSessionToken({
    id: Number(row.id),
    email: String(row.email),
    name: String(row.name),
    role: userRole,
    isDemo: false,
    tokenVersion: Number(row.token_version ?? 1),
  });
  setSessionCookie(res, token);
  res.json({
    token,
    user: sanitizeUser(row),
    message: 'Login successful. Redirecting to dashboard.',
  });
});

apiRouter.post('/auth/logout', (_req, res) => {
  clearSessionCookie(res);
  res.json({ success: true, message: 'Logged out successfully.' });
});

apiRouter.post('/auth/forgot-password', (req, res) => {
  const parsed = z
    .object({
      email: z.string().trim().email(),
      identifier: z.string().trim().min(2).max(60),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter your registered email and Roll Number / Faculty ID.' });
    return;
  }
  const normalizedEmail = parsed.data.email.trim().toLowerCase();
  const normalizedId = parsed.data.identifier.trim().toLowerCase();

  const row = db
    .prepare(
      `SELECT id, email, name, is_demo, roll_number, registration_number
       FROM users
       WHERE lower(email) = ? OR (official_email IS NOT NULL AND lower(official_email) = ?)`
    )
    .get(normalizedEmail, normalizedEmail) as
    | {
        id: number;
        email: string;
        name: string;
        is_demo: number;
        roll_number: string | null;
        registration_number: string | null;
      }
    | undefined;

  if (!row) {
    res.status(404).json({
      error: 'No account found with that email. Please complete Student Onboarding or Faculty Account Creation.',
    });
    return;
  }
  if (row.is_demo) {
    res.status(400).json({
      error: 'Sample profiles do not use passwords. Click the profile card on the Sign In screen to enter directly.',
    });
    return;
  }

  const storedRoll = (row.roll_number || '').trim().toLowerCase();
  const storedReg = (row.registration_number || '').trim().toLowerCase();
  const matchesId =
    (storedRoll && storedRoll === normalizedId) || (storedReg && storedReg === normalizedId);

  if (!matchesId) {
    res.status(403).json({
      error:
        'Roll Number / Registration Number / Faculty ID did not match this account. Please double-check or ask an administrator for a one-time reset code.',
    });
    return;
  }

  // Invalidate any previous unused reset codes for this user
  db.prepare(`DELETE FROM password_reset_tokens WHERE user_id = ? AND used_at IS NULL`).run(row.id);

  const rawCode = crypto.randomBytes(6).toString('hex').toUpperCase();
  const tokenHash = hashResetToken(rawCode);
  const expiresAt = Date.now() + 15 * 60 * 1000; // 15 minutes
  db.prepare(
    `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)`
  ).run(row.id, tokenHash, expiresAt);

  res.json({
    success: true,
    resetCode: rawCode,
    expiresInMinutes: 15,
    message: 'Identity verified. Use this one-time reset code within 15 minutes to set a new password.',
  });
});

apiRouter.post('/auth/reset-password', (req, res) => {
  const parsed = z
    .object({
      email: z.string().trim().email(),
      resetCode: z.string().trim().min(6).max(64),
      newPassword: z.string().min(8).max(128),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Enter your registered email, valid reset code, and a new password of at least 8 characters.',
    });
    return;
  }

  const normalizedEmail = parsed.data.email.trim().toLowerCase();
  const userRow = db
    .prepare(
      `SELECT id, is_demo FROM users
       WHERE lower(email) = ? OR (official_email IS NOT NULL AND lower(official_email) = ?)`
    )
    .get(normalizedEmail, normalizedEmail) as { id: number; is_demo: number } | undefined;

  if (!userRow || userRow.is_demo) {
    res.status(400).json({ error: 'Invalid or expired reset request.' });
    return;
  }

  const tokenHash = hashResetToken(parsed.data.resetCode.toUpperCase());
  const tokenRow = db
    .prepare(
      `SELECT id, expires_at, used_at FROM password_reset_tokens
       WHERE user_id = ? AND token_hash = ?
       ORDER BY id DESC LIMIT 1`
    )
    .get(userRow.id, tokenHash) as
    | { id: number; expires_at: number; used_at: string | null }
    | undefined;

  if (!tokenRow || tokenRow.used_at || Date.now() > tokenRow.expires_at) {
    res.status(400).json({ error: 'Invalid or expired reset code. Please request a new code.' });
    return;
  }

  const newHash = hashPassword(parsed.data.newPassword);
  db.prepare(
    `UPDATE users SET password_hash = ?, token_version = COALESCE(token_version, 1) + 1 WHERE id = ?`
  ).run(newHash, userRow.id);
  db.prepare(`UPDATE password_reset_tokens SET used_at = datetime('now') WHERE id = ?`).run(tokenRow.id);
  clearSessionCookie(res);

  res.json({
    success: true,
    message: 'Password reset successfully. You can now sign in with your new password.',
  });
});

apiRouter.post('/auth/change-password', requireAuth, (req, res) => {
  const parsed = z
    .object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(8).max(128),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter your current password and a new password of at least 8 characters.' });
    return;
  }
  if (parsed.data.currentPassword === parsed.data.newPassword) {
    res.status(400).json({ error: 'New password must be different from your current password.' });
    return;
  }

  const row = db
    .prepare(
      `SELECT u.*, c.name AS college_name, c.university AS university_name
       FROM users u LEFT JOIN colleges c ON c.id = u.college_id WHERE u.id = ?`
    )
    .get(req.user!.id) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }
  if (Boolean(row.is_demo)) {
    res.status(400).json({ error: 'Password changes are disabled for shared demonstration profiles.' });
    return;
  }
  if (!verifyPassword(parsed.data.currentPassword, String(row.password_hash))) {
    res.status(401).json({ error: 'Current password is incorrect.' });
    return;
  }

  const newHash = hashPassword(parsed.data.newPassword);
  const nextVersion = Number(row.token_version ?? 1) + 1;
  db.prepare(`UPDATE users SET password_hash = ?, token_version = ? WHERE id = ?`).run(
    newHash,
    nextVersion,
    req.user!.id
  );

  const token = createSessionToken({
    id: Number(row.id),
    email: String(row.email),
    name: String(row.name),
    role: row.role as 'student' | 'faculty' | 'admin',
    isDemo: false,
    tokenVersion: nextVersion,
  });
  setSessionCookie(res, token);

  res.json({
    success: true,
    token,
    message: 'Password updated successfully.',
  });
});

apiRouter.get('/auth/me', requireAuth, (req, res) => {
  const row = db
    .prepare(
      `SELECT u.*, c.name AS college_name, c.university AS university_name
       FROM users u LEFT JOIN colleges c ON c.id = u.college_id WHERE u.id = ?`
    )
    .get(req.user!.id) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  res.json({ user: sanitizeUser(row) });
});

apiRouter.patch('/profile/settings', requireAuth, (req, res) => {
  const parsed = z
    .object({
      bio: z.string().max(400).optional(),
      privacy_contact_visibility: z.enum(['nobody', 'friends', 'college']).optional(),
      privacy_allow_messages: z.enum(['nobody', 'friends', 'everyone']).optional(),
      company_share_consent: z.boolean().optional(),
      digilocker_status: z.enum(['skipped', 'consent_pending', 'connected_sandbox']).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile settings payload.' });
    return;
  }
  const d = parsed.data;
  if (d.bio !== undefined) {
    db.prepare('UPDATE users SET bio = ? WHERE id = ?').run(d.bio.trim(), req.user!.id);
  }
  if (d.privacy_contact_visibility !== undefined) {
    db.prepare('UPDATE users SET privacy_contact_visibility = ? WHERE id = ?').run(
      d.privacy_contact_visibility,
      req.user!.id
    );
  }
  if (d.privacy_allow_messages !== undefined) {
    db.prepare('UPDATE users SET privacy_allow_messages = ? WHERE id = ?').run(
      d.privacy_allow_messages,
      req.user!.id
    );
  }
  if (d.company_share_consent !== undefined) {
    db.prepare('UPDATE users SET company_share_consent = ? WHERE id = ?').run(
      d.company_share_consent ? 1 : 0,
      req.user!.id
    );
  }
  if (d.digilocker_status !== undefined) {
    db.prepare('UPDATE users SET digilocker_status = ? WHERE id = ?').run(
      d.digilocker_status,
      req.user!.id
    );
  }
  const updated = db
    .prepare(
      `SELECT u.*, c.name AS college_name, c.university AS university_name
       FROM users u LEFT JOIN colleges c ON c.id = u.college_id WHERE u.id = ?`
    )
    .get(req.user!.id) as Record<string, unknown>;
  res.json({ user: sanitizeUser(updated) });
});

// ============================================================
// DASHBOARD OVERVIEW
// ============================================================

apiRouter.get('/dashboard/overview', requireAuth, (req, res) => {
  const userId = req.user!.id;
  const user = db
    .prepare(
      `SELECT u.*, c.name AS college_name, c.university AS university_name
       FROM users u LEFT JOIN colleges c ON c.id = u.college_id WHERE u.id = ?`
    )
    .get(userId) as Record<string, unknown>;

  const totalSessions = (
    db.prepare('SELECT COUNT(*) AS c FROM attendance_sessions WHERE is_active = 0').get() as { c: number }
  ).c;
  const attended = (
    db
      .prepare(
        `SELECT COUNT(*) AS c FROM attendance_records WHERE student_id = ? AND status IN ('present', 'late')`
      )
      .get(userId) as { c: number }
  ).c;
  const conductedForStudent = (
    db.prepare(`SELECT COUNT(*) AS c FROM attendance_records WHERE student_id = ?`).get(userId) as { c: number }
  ).c;
  const denom = Math.max(conductedForStudent, req.user!.role === 'student' && user.is_demo ? totalSessions : conductedForStudent);
  const attendancePct = denom > 0 ? Number(((attended / denom) * 100).toFixed(1)) : 0;

  const unreadNotifications = (
    db.prepare('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0').get(userId) as { c: number }
  ).c;

  const topStudents = db
    .prepare(
      `SELECT id, name, roll_number, branch, xp, coins, streak, level, avatar_url, is_demo
       FROM users WHERE role = 'student' ORDER BY xp DESC LIMIT 3`
    )
    .all();

  const announcements = db
    .prepare(
      `SELECT a.*, u.name AS author_name, u.role AS author_role
       FROM announcements a JOIN users u ON u.id = a.author_id
       WHERE a.audience IN ('all', ?) ORDER BY a.created_at DESC LIMIT 4`
    )
    .all(req.user!.role);

  const liveSessions = db
    .prepare(
      `SELECT s.*, sub.code AS subject_code, sub.name AS subject_name, u.name AS faculty_name
       FROM attendance_sessions s
       JOIN subjects sub ON sub.id = s.subject_id
       JOIN users u ON u.id = s.faculty_id
       WHERE s.is_active = 1 ORDER BY s.id DESC LIMIT 3`
    )
    .all();

  const lessonsCompleted = (
    db.prepare('SELECT COUNT(*) AS c FROM course_progress WHERE user_id = ?').get(userId) as { c: number }
  ).c;

  const cgpaRow = db
    .prepare(
      `SELECT ROUND(SUM(grade_points * credits) * 1.0 / NULLIF(SUM(credits), 0), 2) AS cgpa
       FROM semester_results WHERE student_id = ? AND source_type = 'official_university'`
    )
    .get(userId) as { cgpa: number | null };

  const totalStudents = (
    db.prepare(`SELECT COUNT(*) AS c FROM users WHERE role = 'student'`).get() as { c: number }
  ).c;
  const totalTeachers = (
    db.prepare(`SELECT COUNT(*) AS c FROM users WHERE role = 'faculty'`).get() as { c: number }
  ).c;
  const activeCourses = (
    db.prepare(`SELECT COUNT(*) AS c FROM courses`).get() as { c: number }
  ).c;
  const totalLessons = (
    db.prepare(`SELECT COUNT(*) AS c FROM course_lessons`).get() as { c: number }
  ).c;
  const upcomingClasses = db
    .prepare(
      `SELECT vc.*, u.name AS faculty_name,
        (SELECT COUNT(*) FROM video_class_participants p WHERE p.class_id = vc.id) AS participant_count
       FROM video_classes vc
       JOIN users u ON u.id = vc.faculty_id
       WHERE vc.status IN ('live', 'scheduled')
       ORDER BY CASE vc.status WHEN 'live' THEN 0 ELSE 1 END, vc.scheduled_date ASC, vc.start_time ASC
       LIMIT 4`
    )
    .all();

  const classWideAtt = db
    .prepare(
      `SELECT
         COUNT(*) AS total_records,
         SUM(CASE WHEN status IN ('present','late') THEN 1 ELSE 0 END) AS present_records,
         SUM(CASE WHEN status = 'late' THEN 1 ELSE 0 END) AS late_records,
         SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) AS absent_records
       FROM attendance_records`
    )
    .get() as { total_records: number; present_records: number | null; late_records: number | null; absent_records: number | null };

  const enrolledBiometrics = (
    db.prepare(`SELECT COUNT(*) AS c FROM face_enrollments`).get() as { c: number }
  ).c;
  const totalRecordings = (
    db.prepare(`SELECT COUNT(*) AS c FROM video_recordings`).get() as { c: number }
  ).c;

  const learningProgress = db
    .prepare(
      `SELECT c.id, c.title, c.category,
         (SELECT COUNT(*) FROM course_lessons l WHERE l.course_id = c.id) AS total_lessons,
         (SELECT COUNT(*) FROM course_progress p WHERE p.course_id = c.id AND p.user_id = ?) AS done_lessons
       FROM courses c
       ORDER BY done_lessons DESC, c.id ASC
       LIMIT 4`
    )
    .all(userId);

  const unresolvedDoubtsCount = (
    db.prepare(`SELECT COUNT(*) AS c FROM doubts WHERE status = 'unresolved'`).get() as { c: number }
  ).c;

  const myFaceEnrolled = Boolean(
    db.prepare(`SELECT id FROM face_enrollments WHERE user_id = ?`).get(userId)
  );

  const overallCampusPct =
    classWideAtt.total_records > 0
      ? Number((((classWideAtt.present_records || 0) / classWideAtt.total_records) * 100).toFixed(1))
      : 0;

  res.json({
    user: sanitizeUser(user),
    metrics: {
      attendancePct,
      overallCampusPct,
      attended,
      conducted: denom,
      unreadNotifications,
      lessonsCompleted,
      totalLessons,
      cgpa: cgpaRow?.cgpa ?? null,
      activeLiveSessions: liveSessions.length,
      totalStudents,
      totalTeachers,
      activeCourses,
      totalRecordings,
      enrolledBiometrics,
      unresolvedDoubtsCount,
      myFaceEnrolled,
      attendanceStats: {
        present: Math.max(0, Number(classWideAtt.present_records || 0) - Number(classWideAtt.late_records || 0)),
        late: Number(classWideAtt.late_records || 0),
        absent: Number(classWideAtt.absent_records || 0),
      },
    },
    topStudents,
    announcements,
    liveSessions,
    upcomingClasses,
    learningProgress,
  });
});

// ============================================================
// ATTENDANCE & ROTATING QR
// ============================================================

apiRouter.get('/attendance/summary', requireAuth, (req, res) => {
  const userId = req.user!.id;
  const subjects = db
    .prepare(
      `SELECT sub.id, sub.code, sub.name, sub.credits, u.name AS faculty_name,
        (SELECT COUNT(*) FROM attendance_sessions s WHERE s.subject_id = sub.id) AS total_sessions,
        (SELECT COUNT(*) FROM attendance_records r
         JOIN attendance_sessions s ON s.id = r.session_id
         WHERE s.subject_id = sub.id AND r.student_id = ? AND r.status IN ('present','late')) AS attended_sessions
       FROM subjects sub
       LEFT JOIN users u ON u.id = sub.faculty_id
       ORDER BY sub.code`
    )
    .all(userId) as Array<Record<string, unknown>>;

  const formattedSubjects = subjects.map((s) => {
    const total = Number(s.total_sessions || 0);
    const att = Number(s.attended_sessions || 0);
    const pct = total > 0 ? Number(((att / total) * 100).toFixed(1)) : 0;
    return {
      ...s,
      total_sessions: total,
      attended_sessions: att,
      percentage: pct,
      shortage: total > 0 && pct < 75,
    };
  });

  const sessions = db
    .prepare(
      `SELECT s.*, sub.code AS subject_code, sub.name AS subject_name, u.name AS faculty_name,
        (SELECT status FROM attendance_records r WHERE r.session_id = s.id AND r.student_id = ?) AS my_status,
        (SELECT checked_in_at FROM attendance_records r WHERE r.session_id = s.id AND r.student_id = ?) AS checked_in_at,
        (SELECT COUNT(*) FROM attendance_records r WHERE r.session_id = s.id AND r.status IN ('present','late')) AS present_count
       FROM attendance_sessions s
       JOIN subjects sub ON sub.id = s.subject_id
       JOIN users u ON u.id = s.faculty_id
       ORDER BY s.is_active DESC, s.session_date DESC, s.id DESC`
    )
    .all(userId, userId);

  const totalAtt = formattedSubjects.reduce((acc, s) => acc + Number(s.attended_sessions || 0), 0);
  const totalSess = formattedSubjects.reduce((acc, s) => acc + Number(s.total_sessions || 0), 0);
  const overallPct = totalSess > 0 ? Number(((totalAtt / totalSess) * 100).toFixed(1)) : 0;

  const auditLogs =
    req.user!.role === 'admin' || req.user!.role === 'faculty'
      ? db.prepare(`SELECT * FROM attendance_audit_logs ORDER BY id DESC LIMIT 40`).all()
      : [];

  res.json({
    overallPct,
    totalAttended: totalAtt,
    totalConducted: totalSess,
    shortageAlert: totalSess > 0 && overallPct < 75,
    subjects: formattedSubjects,
    sessions,
    auditLogs,
  });
});

apiRouter.get(
  '/attendance/sessions/:id/qr',
  requireAuth,
  requireRole('faculty', 'admin'),
  (req, res) => {
    const sessionId = Number(req.params.id);
    const session = db.prepare('SELECT * FROM attendance_sessions WHERE id = ?').get(sessionId) as
      | Record<string, unknown>
      | undefined;
    if (!session) {
      res.status(404).json({ error: 'Attendance session not found.' });
      return;
    }
    const qr = generateRotatingQrToken(sessionId, 0);
    res.json({ sessionId, isActive: Boolean(session.is_active), ...qr });
  }
);

apiRouter.post('/attendance/checkin', requireAuth, requireRole('student'), (req, res) => {
  const parsed = z
    .object({
      sessionId: z.number().int().positive(),
      qrToken: z.string().min(6).max(100),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Session ID and QR token are required.' });
    return;
  }
  const { sessionId, qrToken } = parsed.data;
  const session = db.prepare('SELECT * FROM attendance_sessions WHERE id = ?').get(sessionId) as
    | Record<string, unknown>
    | undefined;
  if (!session || !session.is_active) {
    res.status(400).json({ error: 'This attendance session is closed or does not exist.' });
    return;
  }
  const existing = db
    .prepare('SELECT id FROM attendance_records WHERE session_id = ? AND student_id = ?')
    .get(sessionId, req.user!.id);
  if (existing) {
    res.status(409).json({ error: 'Duplicate check-in blocked: attendance already recorded for this session.' });
    return;
  }
  if (!verifyRotatingQrToken(sessionId, qrToken)) {
    db.prepare(
      `INSERT INTO attendance_audit_logs (actor_id, actor_name, session_id, student_id, action, details)
       VALUES (?, ?, ?, ?, 'QR_EXPIRED_REJECTED', ?)`
    ).run(req.user!.id, req.user!.name, sessionId, req.user!.id, 'Rejected expired or invalid rotating QR token.');
    res.status(400).json({ error: 'QR token is invalid or expired. Scan the current rotating code shown by faculty.' });
    return;
  }

  db.prepare(
    `INSERT INTO attendance_records (session_id, student_id, status, method) VALUES (?, ?, 'present', 'rotating_qr')`
  ).run(sessionId, req.user!.id);
  db.prepare(
    `INSERT INTO attendance_audit_logs (actor_id, actor_name, session_id, student_id, action, details)
     VALUES (?, ?, ?, ?, 'QR_CHECKIN_VERIFIED', ?)`
  ).run(req.user!.id, req.user!.name, sessionId, req.user!.id, `Verified live QR attendance check-in.`);
  db.prepare(`UPDATE users SET xp = xp + 20, coins = coins + 10 WHERE id = ?`).run(req.user!.id);
  db.prepare(
    `INSERT INTO notifications (user_id, type, title, message, priority)
     VALUES (?, 'attendance', 'Attendance Recorded', ?, 'normal')`
  ).run(req.user!.id, `Marked Present via rotating QR for "${session.topic}". (+20 XP)`);

  res.status(201).json({ status: 'present', message: 'Attendance verified and recorded successfully (+20 XP).' });
});

apiRouter.post('/attendance/sessions', requireAuth, requireRole('faculty', 'admin'), (req, res) => {
  const parsed = z
    .object({
      subjectId: z.number().int().positive(),
      topic: z.string().min(3).max(160),
      room: z.string().min(2).max(60),
      sessionDate: z.string().min(8).max(20),
      startTime: z.string().min(3).max(20),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all session fields.' });
    return;
  }
  const d = parsed.data;
  const result = db
    .prepare(
      `INSERT INTO attendance_sessions (subject_id, faculty_id, topic, room, session_date, start_time, is_active)
       VALUES (?, ?, ?, ?, ?, ?, 1)`
    )
    .run(d.subjectId, req.user!.id, d.topic.trim(), d.room.trim(), d.sessionDate, d.startTime);
  const sid = Number(result.lastInsertRowid);
  db.prepare(
    `INSERT INTO attendance_audit_logs (actor_id, actor_name, session_id, student_id, action, details)
     VALUES (?, ?, ?, NULL, 'SESSION_CREATED', ?)`
  ).run(req.user!.id, req.user!.name, sid, `Opened live QR session: ${d.topic.trim()} (${d.room.trim()})`);
  res.status(201).json({ id: sid });
});

apiRouter.patch('/attendance/sessions/:id/toggle', requireAuth, requireRole('faculty', 'admin'), (req, res) => {
  const sid = Number(req.params.id);
  const session = db.prepare('SELECT * FROM attendance_sessions WHERE id = ?').get(sid) as
    | Record<string, unknown>
    | undefined;
  if (!session) {
    res.status(404).json({ error: 'Session not found.' });
    return;
  }
  const nextActive = session.is_active ? 0 : 1;
  db.prepare('UPDATE attendance_sessions SET is_active = ? WHERE id = ?').run(nextActive, sid);
  db.prepare(
    `INSERT INTO attendance_audit_logs (actor_id, actor_name, session_id, student_id, action, details)
     VALUES (?, ?, ?, NULL, ?, ?)`
  ).run(
    req.user!.id,
    req.user!.name,
    sid,
    nextActive ? 'SESSION_REOPENED' : 'SESSION_CLOSED',
    `Changed session active state to ${nextActive ? 'open' : 'closed'}.`
  );
  res.json({ isActive: Boolean(nextActive) });
});

apiRouter.post('/attendance/override', requireAuth, requireRole('faculty', 'admin'), (req, res) => {
  const parsed = z
    .object({
      sessionId: z.number().int().positive(),
      studentId: z.number().int().positive(),
      status: z.enum(['present', 'absent', 'late']),
      reason: z.string().min(4).max(200),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Session, student, status, and audit reason are required.' });
    return;
  }
  const d = parsed.data;
  db.prepare(
    `INSERT INTO attendance_records (session_id, student_id, status, method)
     VALUES (?, ?, ?, 'faculty_authorized')
     ON CONFLICT(session_id, student_id) DO UPDATE SET status = excluded.status, method = 'faculty_authorized'`
  ).run(d.sessionId, d.studentId, d.status);
  db.prepare(
    `INSERT INTO attendance_audit_logs (actor_id, actor_name, session_id, student_id, action, details)
     VALUES (?, ?, ?, ?, 'AUTHORIZED_OVERRIDE', ?)`
  ).run(req.user!.id, req.user!.name, d.sessionId, d.studentId, `Set to ${d.status}. Reason: ${d.reason.trim()}`);
  res.json({ success: true });
});

// ============================================================
// SEMESTER RESULTS & ASSIGNMENTS
// ============================================================

apiRouter.get('/academics/results', requireAuth, (req, res) => {
  const requestedStudent = Number(req.query.studentId || req.user!.id);
  const targetId =
    req.user!.role === 'admin' || req.user!.role === 'faculty' ? requestedStudent : req.user!.id;

  const rows = db
    .prepare(`SELECT * FROM semester_results WHERE student_id = ? ORDER BY semester ASC, subject_code ASC`)
    .all(targetId) as Array<Record<string, unknown>>;

  const assignments = db
    .prepare(`SELECT * FROM assignment_marks WHERE student_id = ? ORDER BY recorded_at DESC, id DESC`)
    .all(targetId);

  const bySem = new Map<number, { semester: number; credits: number; weighted: number; rows: Array<Record<string, unknown>> }>();
  for (const r of rows) {
    const sem = Number(r.semester);
    if (!bySem.has(sem)) bySem.set(sem, { semester: sem, credits: 0, weighted: 0, rows: [] });
    const entry = bySem.get(sem)!;
    const credits = Number(r.credits || 0);
    const gp = Number(r.grade_points || 0);
    entry.credits += credits;
    entry.weighted += credits * gp;
    entry.rows.push(r);
  }

  const semesters = Array.from(bySem.values()).map((s) => ({
    semester: s.semester,
    credits: s.credits,
    sgpa: s.credits > 0 ? Number((s.weighted / s.credits).toFixed(2)) : 0,
    subjects: s.rows,
  }));

  const official = rows.filter((r) => r.source_type === 'official_university');
  const totalCredits = official.reduce((a, r) => a + Number(r.credits || 0), 0);
  const totalWeighted = official.reduce((a, r) => a + Number(r.credits || 0) * Number(r.grade_points || 0), 0);
  const cgpa = totalCredits > 0 ? Number((totalWeighted / totalCredits).toFixed(2)) : 0;
  const backlogs = rows.filter((r) => r.pass_status === 'Fail').length;

  res.json({ cgpa, totalCredits, backlogs, semesters, assignments });
});

apiRouter.post('/academics/results', requireAuth, requireRole('admin', 'faculty'), (req, res) => {
  const parsed = z
    .object({
      studentId: z.number().int().positive(),
      semester: z.number().int().min(1).max(8),
      subjectCode: z.string().min(2).max(20),
      subjectName: z.string().min(2).max(120),
      internalMarks: z.number().min(0).max(50),
      externalMarks: z.number().min(0).max(100),
      credits: z.number().int().min(1).max(6),
      sourceType: z.enum(['official_university', 'faculty_internal', 'pending']),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid result record fields.' });
    return;
  }
  const d = parsed.data;
  // Only admin may publish official_university results
  const source = d.sourceType === 'official_university' && req.user!.role !== 'admin' ? 'faculty_internal' : d.sourceType;
  const total = d.internalMarks + d.externalMarks;
  let grade = 'Pending';
  let gp = 0;
  let passStatus: 'Pass' | 'Fail' | 'Pending' = 'Pending';
  if (source === 'official_university') {
    if (total >= 90) { grade = 'O'; gp = 10; passStatus = 'Pass'; }
    else if (total >= 80) { grade = 'A+'; gp = 9; passStatus = 'Pass'; }
    else if (total >= 70) { grade = 'A'; gp = 8; passStatus = 'Pass'; }
    else if (total >= 60) { grade = 'B+'; gp = 7; passStatus = 'Pass'; }
    else if (total >= 45) { grade = 'C'; gp = 6; passStatus = 'Pass'; }
    else { grade = 'F'; gp = 0; passStatus = 'Fail'; }
  } else if (source === 'faculty_internal') {
    grade = 'IP';
    gp = Number(((d.internalMarks / 30) * 10).toFixed(1));
    passStatus = 'Pending';
  }

  db.prepare(`
    INSERT INTO semester_results (
      student_id, semester, subject_code, subject_name, internal_marks, external_marks,
      max_marks, grade, grade_points, credits, pass_status, source_type, is_demo
    ) VALUES (?, ?, ?, ?, ?, ?, 100, ?, ?, ?, ?, ?, 0)
    ON CONFLICT(student_id, semester, subject_code) DO UPDATE SET
      internal_marks = excluded.internal_marks,
      external_marks = excluded.external_marks,
      grade = excluded.grade,
      grade_points = excluded.grade_points,
      pass_status = excluded.pass_status,
      source_type = excluded.source_type,
      published_at = datetime('now')
  `).run(d.studentId, d.semester, d.subjectCode.trim().toUpperCase(), d.subjectName.trim(), d.internalMarks, d.externalMarks, grade, gp, d.credits, passStatus, source);

  db.prepare(
    `INSERT INTO notifications (user_id, type, title, message, priority)
     VALUES (?, 'results', 'Academic Record Updated', ?, 'high')`
  ).run(d.studentId, `${d.subjectName} (${d.subjectCode}) Semester ${d.semester} marks updated (${source.replace('_', ' ')}).`);

  res.status(201).json({ success: true, source });
});

apiRouter.post('/academics/assignments', requireAuth, requireRole('admin', 'faculty'), (req, res) => {
  const parsed = z
    .object({
      studentId: z.number().int().positive(),
      subjectCode: z.string().min(2).max(20),
      subjectName: z.string().min(2).max(120),
      title: z.string().min(3).max(140),
      category: z.enum(['assignment', 'internal_exam', 'quiz', 'lab', 'practical', 'project']),
      marksObtained: z.number().min(0).max(100),
      maxMarks: z.number().min(1).max(100),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid assignment marks data.' });
    return;
  }
  const d = parsed.data;
  db.prepare(`
    INSERT INTO assignment_marks (student_id, subject_code, subject_name, title, category, marks_obtained, max_marks, source_type, recorded_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'faculty_internal', ?)
  `).run(d.studentId, d.subjectCode.toUpperCase(), d.subjectName.trim(), d.title.trim(), d.category, d.marksObtained, d.maxMarks, req.user!.id);

  db.prepare(
    `INSERT INTO notifications (user_id, type, title, message, priority)
     VALUES (?, 'results', 'New Assessment Marks Posted', ?, 'normal')`
  ).run(d.studentId, `${d.title}: ${d.marksObtained}/${d.maxMarks} in ${d.subjectCode}.`);

  res.status(201).json({ success: true });
});

// ============================================================
// GAMIFICATION & 3D LEADERBOARD
// ============================================================

apiRouter.get('/leaderboard', requireAuth, (req, res) => {
  const category = String(req.query.category || 'overall');
  const rows = db
    .prepare(`
      SELECT u.id, u.name, u.roll_number, u.branch, u.department, u.avatar_url,
        u.xp, u.coins, u.streak, u.level, u.is_demo, c.name AS college_name,
        COALESCE((SELECT SUM(score) FROM quiz_attempts q WHERE q.user_id = u.id ${
          ['daily', 'weekly', 'monthly', 'coding'].includes(category) ? 'AND q.category = ?' : ''
        }), 0) AS category_score,
        (SELECT COUNT(*) FROM achievements a WHERE a.user_id = u.id) AS badge_count
      FROM users u
      LEFT JOIN colleges c ON c.id = u.college_id
      WHERE u.role = 'student'
      ORDER BY ${['daily', 'weekly', 'monthly', 'coding'].includes(category) ? 'category_score DESC, u.xp DESC' : 'u.xp DESC'}
    `)
    .all(...(['daily', 'weekly', 'monthly', 'coding'].includes(category) ? [category] : [])) as Array<Record<string, unknown>>;

  const myBadges = db.prepare('SELECT * FROM achievements WHERE user_id = ? ORDER BY awarded_at DESC').all(req.user!.id);
  const myQuizzes = db.prepare('SELECT * FROM quiz_attempts WHERE user_id = ? ORDER BY created_at DESC LIMIT 12').all(req.user!.id);

  res.json({
    category,
    rankings: rows.map((r, i) => ({ rank: i + 1, ...r })),
    myBadges,
    myQuizzes,
    scoringRules: [
      'Live QR attendance check-in: +20 XP, +10 coins',
      'Programming Academy lesson completion: +50 XP, +25 coins',
      'Daily / weekly / coding quiz: +2 XP per percentage point scored',
      'Leaderboard rankings derive strictly from recorded DB activity.',
    ],
  });
});

apiRouter.post('/quizzes/submit', requireAuth, (req, res) => {
  const parsed = z
    .object({
      subject: z.string().min(2).max(80),
      category: z.enum(['daily', 'weekly', 'monthly', 'coding', 'course']).default('daily'),
      score: z.number().int().min(0).max(100),
      maxScore: z.number().int().min(1).max(100).default(100),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid quiz score is required.' });
    return;
  }
  const { subject, category, score, maxScore } = parsed.data;
  const pct = Math.round((score / maxScore) * 100);
  const xpEarned = Math.max(10, pct * 2);
  const coinsEarned = Math.max(5, Math.round(pct * 0.75));

  db.prepare(
    `INSERT INTO quiz_attempts (user_id, subject, category, score, max_score, xp_earned, coins_earned)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(req.user!.id, subject.trim(), category, pct, 100, xpEarned, coinsEarned);

  const cur = db.prepare('SELECT xp, streak FROM users WHERE id = ?').get(req.user!.id) as { xp: number; streak: number };
  const nextXp = cur.xp + xpEarned;
  const nextLevel = recalcLevel(nextXp);
  db.prepare('UPDATE users SET xp = ?, coins = coins + ?, level = ? WHERE id = ?').run(
    nextXp,
    coinsEarned,
    nextLevel,
    req.user!.id
  );

  if (pct >= 90) {
    db.prepare(
      `INSERT OR IGNORE INTO achievements (user_id, badge_key, title, description, tier)
       VALUES (?, 'quiz_master', 'Quiz Ace', 'Scored 90% or above on a verified assessment.', 'gold')`
    ).run(req.user!.id);
  }
  db.prepare(
    `INSERT INTO notifications (user_id, type, title, message, priority)
     VALUES (?, 'achievements', 'Quiz Completed', ?, 'normal')`
  ).run(req.user!.id, `Scored ${pct}% in ${subject} (${category}). Earned +${xpEarned} XP and +${coinsEarned} coins.`);

  res.status(201).json({ pct, xpEarned, coinsEarned, newXp: nextXp, newLevel: nextLevel });
});

// ============================================================
// TEACHER FEEDBACK (PRIVACY-PRESERVING)
// ============================================================

apiRouter.post('/feedback', requireAuth, requireRole('student'), (req, res) => {
  const parsed = z
    .object({
      sessionId: z.number().int().positive(),
      teachingQuality: z.number().int().min(1).max(5),
      clarityRating: z.number().int().min(1).max(5),
      understandingRating: z.number().int().min(1).max(5),
      interactionRating: z.number().int().min(1).max(5),
      suggestions: z.string().max(600).optional(),
      doubtsNote: z.string().max(600).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please rate all four feedback criteria (1-5).' });
    return;
  }
  const d = parsed.data;
  const sess = db.prepare('SELECT id, faculty_id FROM attendance_sessions WHERE id = ?').get(d.sessionId) as
    | { id: number; faculty_id: number }
    | undefined;
  if (!sess) {
    res.status(404).json({ error: 'Class session not found.' });
    return;
  }
  // One-way anonymous hash prevents exposing student identity while preventing duplicate submissions per session
  const studentHash = crypto
    .createHash('sha256')
    .update(`fb:${d.sessionId}:${req.user!.id}`)
    .digest('hex')
    .slice(0, 24);
  try {
    db.prepare(`
      INSERT INTO teacher_feedback (
        session_id, faculty_id, student_hash, teaching_quality, clarity_rating,
        understanding_rating, interaction_rating, suggestions, doubts_note
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      d.sessionId,
      sess.faculty_id,
      studentHash,
      d.teachingQuality,
      d.clarityRating,
      d.understandingRating,
      d.interactionRating,
      d.suggestions?.trim() || null,
      d.doubtsNote?.trim() || null
    );
    res.status(201).json({ success: true, message: 'Anonymous feedback submitted securely.' });
  } catch {
    res.status(409).json({ error: 'You have already submitted private feedback for this class session.' });
  }
});

apiRouter.get('/feedback/reports', requireAuth, requireRole('faculty', 'admin'), (_req, res) => {
  const aggregate = db
    .prepare(`
      SELECT s.id AS session_id, s.topic, sub.code AS subject_code, sub.name AS subject_name, u.name AS faculty_name,
        COUNT(f.id) AS responses,
        ROUND(AVG(f.teaching_quality), 2) AS avg_quality,
        ROUND(AVG(f.clarity_rating), 2) AS avg_clarity,
        ROUND(AVG(f.understanding_rating), 2) AS avg_understanding,
        ROUND(AVG(f.interaction_rating), 2) AS avg_interaction
      FROM attendance_sessions s
      JOIN subjects sub ON sub.id = s.subject_id
      JOIN users u ON u.id = s.faculty_id
      LEFT JOIN teacher_feedback f ON f.session_id = s.id
      GROUP BY s.id
      HAVING responses > 0
      ORDER BY s.id DESC
    `)
    .all();

  // Anonymized suggestions only — never return student_hash or user identity
  const notes = db
    .prepare(`
      SELECT sub.name AS subject_name, f.suggestions, f.doubts_note, f.created_at
      FROM teacher_feedback f
      JOIN attendance_sessions s ON s.id = f.session_id
      JOIN subjects sub ON sub.id = s.subject_id
      WHERE f.suggestions IS NOT NULL OR f.doubts_note IS NOT NULL
      ORDER BY f.id DESC LIMIT 20
    `)
    .all();

  res.json({ aggregate, anonymizedNotes: notes });
});

// ============================================================
// FREE PROGRAMMING & TECHNOLOGY ACADEMY
// ============================================================

apiRouter.get('/academy/courses', requireAuth, (req, res) => {
  const courses = db
    .prepare(`
      SELECT c.*,
        (SELECT COUNT(*) FROM course_lessons l WHERE l.course_id = c.id) AS total_lessons,
        (SELECT COUNT(*) FROM course_progress p WHERE p.course_id = c.id AND p.user_id = ?) AS completed_lessons
      FROM courses c ORDER BY c.id ASC
    `)
    .all(req.user!.id);
  res.json({ courses });
});

apiRouter.get('/academy/courses/:id', requireAuth, (req, res) => {
  const cid = Number(req.params.id);
  const course = db.prepare('SELECT * FROM courses WHERE id = ?').get(cid);
  if (!course) {
    res.status(404).json({ error: 'Course not found.' });
    return;
  }
  const lessons = db
    .prepare(`
      SELECT l.*,
        EXISTS(SELECT 1 FROM course_progress p WHERE p.lesson_id = l.id AND p.user_id = ?) AS completed
      FROM course_lessons l WHERE l.course_id = ? ORDER BY l.order_index ASC
    `)
    .all(req.user!.id, cid);
  res.json({ course, lessons });
});

apiRouter.post('/academy/lessons/:id/complete', requireAuth, (req, res) => {
  const lid = Number(req.params.id);
  const lesson = db.prepare('SELECT id, course_id, title FROM course_lessons WHERE id = ?').get(lid) as
    | { id: number; course_id: number; title: string }
    | undefined;
  if (!lesson) {
    res.status(404).json({ error: 'Lesson not found.' });
    return;
  }
  const exists = db
    .prepare('SELECT id FROM course_progress WHERE user_id = ? AND lesson_id = ?')
    .get(req.user!.id, lid);
  if (!exists) {
    db.prepare('INSERT INTO course_progress (user_id, course_id, lesson_id) VALUES (?, ?, ?)').run(
      req.user!.id,
      lesson.course_id,
      lid
    );
    const cur = db.prepare('SELECT xp FROM users WHERE id = ?').get(req.user!.id) as { xp: number };
    const nextXp = cur.xp + 50;
    db.prepare('UPDATE users SET xp = ?, coins = coins + 25, level = ? WHERE id = ?').run(
      nextXp,
      recalcLevel(nextXp),
      req.user!.id
    );
    res.status(201).json({ completed: true, xpEarned: 50, coinsEarned: 25 });
    return;
  }
  res.json({ completed: true, xpEarned: 0, coinsEarned: 0 });
});

// ============================================================
// COMMUNITY, FRIENDS & MESSAGING
// ============================================================

apiRouter.get('/community/overview', requireAuth, (req, res) => {
  const uid = req.user!.id;
  const q = String(req.query.q || '').trim().toLowerCase();
  const branchFilter = String(req.query.branch || '').trim().toLowerCase();

  let classmates = db
    .prepare(`
      SELECT u.id, u.name, u.role, u.avatar_url, u.department, u.branch, u.academic_year,
        u.semester, u.bio, u.xp, u.coins, u.streak, u.level, u.is_demo, u.verification_status,
        u.privacy_contact_visibility, c.name AS college_name
      FROM users u LEFT JOIN colleges c ON c.id = u.college_id
      WHERE u.id != ? AND u.role = 'student'
      ORDER BY u.name ASC
    `)
    .all(uid) as Array<Record<string, unknown>>;

  if (q) {
    classmates = classmates.filter(
      (u) =>
        String(u.name || '').toLowerCase().includes(q) ||
        String(u.branch || '').toLowerCase().includes(q) ||
        String(u.college_name || '').toLowerCase().includes(q)
    );
  }
  if (branchFilter) {
    classmates = classmates.filter((u) => String(u.branch || '').toLowerCase().includes(branchFilter));
  }

  const friendships = db
    .prepare(`
      SELECT f.*, u1.name AS requester_name, u2.name AS recipient_name
      FROM friendships f
      JOIN users u1 ON u1.id = f.requester_id
      JOIN users u2 ON u2.id = f.recipient_id
      WHERE f.requester_id = ? OR f.recipient_id = ?
      ORDER BY f.id DESC
    `)
    .all(uid, uid);

  const groups = db.prepare(`SELECT g.*, u.name AS creator_name FROM study_groups g JOIN users u ON u.id = g.creator_id ORDER BY g.id DESC`).all();
  const messages = db
    .prepare(`
      SELECT m.*, u.name AS sender_name, r.name AS recipient_name
      FROM messages m
      JOIN users u ON u.id = m.sender_id
      LEFT JOIN users r ON r.id = m.recipient_id
      WHERE m.sender_id = ? OR m.recipient_id = ? OR m.group_name IS NOT NULL
      ORDER BY m.id DESC LIMIT 50
    `)
    .all(uid, uid);

  res.json({
    classmates: classmates.map(getPublicUser),
    friendships,
    groups,
    messages,
  });
});

apiRouter.post('/community/friends/request', requireAuth, (req, res) => {
  const parsed = z.object({ recipientId: z.number().int().positive() }).safeParse(req.body);
  if (!parsed.success || parsed.data.recipientId === req.user!.id) {
    res.status(400).json({ error: 'Valid classmate ID required.' });
    return;
  }
  try {
    db.prepare(`INSERT INTO friendships (requester_id, recipient_id, status) VALUES (?, ?, 'pending')`).run(
      req.user!.id,
      parsed.data.recipientId
    );
    db.prepare(
      `INSERT INTO notifications (user_id, type, title, message, priority)
       VALUES (?, 'community', 'New Friend Request', ?, 'low')`
    ).run(parsed.data.recipientId, `${req.user!.name} sent you a classmate connection request.`);
    res.status(201).json({ success: true });
  } catch {
    res.status(409).json({ error: 'A connection request already exists.' });
  }
});

apiRouter.patch('/community/friends/:id', requireAuth, (req, res) => {
  const parsed = z.object({ status: z.enum(['accepted', 'rejected', 'blocked']) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid status required.' });
    return;
  }
  const fid = Number(req.params.id);
  const f = db.prepare('SELECT * FROM friendships WHERE id = ?').get(fid) as Record<string, unknown> | undefined;
  if (!f || (Number(f.recipient_id) !== req.user!.id && Number(f.requester_id) !== req.user!.id)) {
    res.status(404).json({ error: 'Connection request not found.' });
    return;
  }
  db.prepare('UPDATE friendships SET status = ? WHERE id = ?').run(parsed.data.status, fid);
  res.json({ success: true });
});

apiRouter.post('/community/groups', requireAuth, (req, res) => {
  const parsed = z
    .object({
      name: z.string().min(3).max(80),
      subject: z.string().min(2).max(80),
      description: z.string().min(5).max(300),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all study group fields.' });
    return;
  }
  const result = db
    .prepare(`INSERT INTO study_groups (name, subject, description, creator_id, member_count) VALUES (?, ?, ?, ?, 1)`)
    .run(parsed.data.name.trim(), parsed.data.subject.trim(), parsed.data.description.trim(), req.user!.id);
  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

apiRouter.post('/community/messages', requireAuth, (req, res) => {
  const parsed = z
    .object({
      recipientId: z.number().int().positive().optional(),
      groupName: z.string().min(2).max(80).optional(),
      body: z.string().min(1).max(1000),
    })
    .safeParse(req.body);
  if (!parsed.success || (!parsed.data.recipientId && !parsed.data.groupName)) {
    res.status(400).json({ error: 'Message text and recipient or study group are required.' });
    return;
  }
  db.prepare(`INSERT INTO messages (sender_id, recipient_id, group_name, body) VALUES (?, ?, ?, ?)`).run(
    req.user!.id,
    parsed.data.recipientId ?? null,
    parsed.data.groupName ?? null,
    parsed.data.body.trim()
  );
  res.status(201).json({ success: true });
});

apiRouter.post('/community/report', requireAuth, (req, res) => {
  const parsed = z
    .object({
      reportedUserId: z.number().int().positive().optional(),
      context: z.string().min(2).max(100),
      reason: z.string().min(5).max(500),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please describe the issue for moderation.' });
    return;
  }
  db.prepare(
    `INSERT INTO moderation_reports (reporter_id, reported_user_id, context, reason) VALUES (?, ?, ?, ?)`
  ).run(req.user!.id, parsed.data.reportedUserId ?? null, parsed.data.context.trim(), parsed.data.reason.trim());
  res.status(201).json({ success: true, message: 'Report submitted to campus moderators.' });
});

// ============================================================
// THREE-DAY GROUP DISCUSSIONS
// ============================================================

apiRouter.get('/discussions', requireAuth, (_req, res) => {
  const settings = db.prepare('SELECT * FROM discussion_settings WHERE id = 1').get() as Record<string, unknown>;
  const discussions = db
    .prepare(`
      SELECT d.*, u.name AS author_name, u.role AS author_role
      FROM discussions d JOIN users u ON u.id = d.author_id ORDER BY d.id DESC
    `)
    .all() as Array<Record<string, unknown>>;

  const enriched = discussions.map((d) => ({
    ...d,
    replies: db
      .prepare(`
        SELECT r.*, u.name AS author_name, u.role AS author_role
        FROM discussion_replies r JOIN users u ON u.id = r.author_id
        WHERE r.discussion_id = ? ORDER BY r.id ASC
      `)
      .all(Number(d.id)),
    polls: db.prepare(`SELECT * FROM discussion_polls WHERE discussion_id = ?`).all(Number(d.id)),
  }));

  res.json({
    schedule: {
      days: settings?.days_json ? JSON.parse(String(settings.days_json)) : ['Monday', 'Wednesday', 'Friday'],
      timeSlot: settings?.time_slot || '17:00 - 18:15 IST',
    },
    discussions: enriched,
  });
});

apiRouter.post('/discussions', requireAuth, (req, res) => {
  const parsed = z
    .object({
      title: z.string().min(4).max(160),
      category: z.string().min(2).max(60),
      scheduleDay: z.string().min(3).max(20),
      body: z.string().min(8).max(1500),
      pollQuestion: z.string().max(160).optional(),
      pollOptions: z.array(z.string().min(1).max(80)).max(5).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete the discussion topic fields.' });
    return;
  }
  const d = parsed.data;
  const result = db
    .prepare(`INSERT INTO discussions (title, category, schedule_day, body, author_id) VALUES (?, ?, ?, ?, ?)`)
    .run(d.title.trim(), d.category.trim(), d.scheduleDay.trim(), d.body.trim(), req.user!.id);
  const did = Number(result.lastInsertRowid);
  if (d.pollQuestion && d.pollOptions && d.pollOptions.length >= 2) {
    db.prepare(`INSERT INTO discussion_polls (discussion_id, question, options_json, votes_json) VALUES (?, ?, ?, ?)`).run(
      did,
      d.pollQuestion.trim(),
      JSON.stringify(d.pollOptions),
      JSON.stringify(d.pollOptions.map(() => 0))
    );
  }
  res.status(201).json({ id: did });
});

apiRouter.post('/discussions/:id/replies', requireAuth, (req, res) => {
  const parsed = z.object({ body: z.string().min(2).max(1200) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Reply text is required.' });
    return;
  }
  db.prepare(`INSERT INTO discussion_replies (discussion_id, author_id, body, is_faculty) VALUES (?, ?, ?, ?)`).run(
    Number(req.params.id),
    req.user!.id,
    parsed.data.body.trim(),
    req.user!.role === 'faculty' || req.user!.role === 'admin' ? 1 : 0
  );
  res.status(201).json({ success: true });
});

apiRouter.post('/discussions/polls/:pollId/vote', requireAuth, (req, res) => {
  const parsed = z.object({ optionIndex: z.number().int().min(0).max(10) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid poll option.' });
    return;
  }
  const poll = db.prepare('SELECT * FROM discussion_polls WHERE id = ?').get(Number(req.params.pollId)) as
    | { id: number; votes_json: string }
    | undefined;
  if (!poll) {
    res.status(404).json({ error: 'Poll not found.' });
    return;
  }
  const votes = JSON.parse(poll.votes_json) as number[];
  if (parsed.data.optionIndex >= votes.length) {
    res.status(400).json({ error: 'Option index out of bounds.' });
    return;
  }
  votes[parsed.data.optionIndex] = (votes[parsed.data.optionIndex] || 0) + 1;
  db.prepare('UPDATE discussion_polls SET votes_json = ? WHERE id = ?').run(JSON.stringify(votes), poll.id);
  res.json({ votes });
});

apiRouter.patch('/discussions/:id/status', requireAuth, (req, res) => {
  const parsed = z.object({ status: z.enum(['resolved', 'unresolved']) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid status.' });
    return;
  }
  db.prepare('UPDATE discussions SET status = ? WHERE id = ?').run(parsed.data.status, Number(req.params.id));
  res.json({ success: true });
});

apiRouter.patch('/discussions/schedule', requireAuth, requireRole('admin'), (req, res) => {
  const parsed = z
    .object({
      days: z.array(z.string().min(3).max(20)).min(1).max(7),
      timeSlot: z.string().min(4).max(60),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid discussion schedule settings.' });
    return;
  }
  db.prepare(`UPDATE discussion_settings SET days_json = ?, time_slot = ?, updated_by = ?, updated_at = datetime('now') WHERE id = 1`).run(
    JSON.stringify(parsed.data.days),
    parsed.data.timeSlot.trim(),
    req.user!.id
  );
  res.json({ success: true });
});

// ============================================================
// AI GROUP PROJECT COLLABORATION
// ============================================================

apiRouter.get('/projects', requireAuth, (_req, res) => {
  const projects = db
    .prepare(`SELECT p.*, u.name AS leader_name FROM projects p JOIN users u ON u.id = p.leader_id ORDER BY p.id DESC`)
    .all() as Array<Record<string, unknown>>;
  const enriched = projects.map((p) => {
    const pid = Number(p.id);
    const members = db
      .prepare(`SELECT pm.*, u.name, u.branch FROM project_members pm JOIN users u ON u.id = pm.user_id WHERE pm.project_id = ?`)
      .all(pid);
    const tasks = db
      .prepare(`SELECT pt.*, u.name AS assignee_name FROM project_tasks pt LEFT JOIN users u ON u.id = pt.assignee_id WHERE pt.project_id = ? ORDER BY pt.id DESC`)
      .all(pid) as Array<Record<string, unknown>>;
    const doneCount = tasks.filter((t) => t.status === 'done').length;
    const progress = tasks.length > 0 ? Math.round((doneCount / tasks.length) * 100) : Number(p.progress || 0);
    return { ...p, members, tasks, progress };
  });
  res.json({ projects: enriched });
});

apiRouter.post('/projects', requireAuth, (req, res) => {
  const parsed = z
    .object({
      title: z.string().min(3).max(120),
      category: z.string().min(2).max(60),
      description: z.string().min(8).max(800),
      techStack: z.string().min(2).max(200),
      deadline: z.string().max(30).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all project details.' });
    return;
  }
  const d = parsed.data;
  const result = db
    .prepare(`INSERT INTO projects (title, category, description, tech_stack, leader_id, deadline) VALUES (?, ?, ?, ?, ?, ?)`)
    .run(d.title.trim(), d.category.trim(), d.description.trim(), d.techStack.trim(), req.user!.id, d.deadline || null);
  const pid = Number(result.lastInsertRowid);
  db.prepare(`INSERT INTO project_members (project_id, user_id, role_label) VALUES (?, ?, 'Team Leader')`).run(
    pid,
    req.user!.id
  );
  res.status(201).json({ id: pid });
});

apiRouter.post('/projects/:id/tasks', requireAuth, (req, res) => {
  const parsed = z
    .object({
      title: z.string().min(3).max(160),
      assigneeId: z.number().int().positive().optional(),
      deadline: z.string().max(30).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Task title is required.' });
    return;
  }
  db.prepare(`INSERT INTO project_tasks (project_id, title, assignee_id, deadline, status) VALUES (?, ?, ?, ?, 'pending')`).run(
    Number(req.params.id),
    parsed.data.title.trim(),
    parsed.data.assigneeId ?? req.user!.id,
    parsed.data.deadline || null
  );
  res.status(201).json({ success: true });
});

apiRouter.patch('/projects/tasks/:taskId', requireAuth, (req, res) => {
  const parsed = z.object({ status: z.enum(['pending', 'in_progress', 'done']) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid task status required.' });
    return;
  }
  db.prepare('UPDATE project_tasks SET status = ? WHERE id = ?').run(parsed.data.status, Number(req.params.taskId));
  res.json({ success: true });
});

// ============================================================
// AI DOUBT CLEARING CENTRE
// ============================================================

apiRouter.get('/doubts', requireAuth, (_req, res) => {
  const doubts = db
    .prepare(`
      SELECT d.*, u.name AS student_name, f.name AS faculty_name
      FROM doubts d
      JOIN users u ON u.id = d.student_id
      LEFT JOIN users f ON f.id = d.faculty_id
      ORDER BY d.id DESC
    `)
    .all();
  res.json({ doubts });
});

apiRouter.post('/doubts', requireAuth, (req, res) => {
  const parsed = z
    .object({
      subject: z.string().min(2).max(80),
      topic: z.string().max(80).optional(),
      question: z.string().min(6).max(1500),
      notesExcerpt: z.string().max(2000).optional(),
      sharedToGroup: z.boolean().default(false),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Subject and question are required.' });
    return;
  }
  const d = parsed.data;
  const result = db
    .prepare(
      `INSERT INTO doubts (student_id, subject, topic, question, notes_excerpt, shared_to_group) VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(req.user!.id, d.subject.trim(), d.topic?.trim() || null, d.question.trim(), d.notesExcerpt?.trim() || null, d.sharedToGroup ? 1 : 0);
  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

apiRouter.post('/doubts/:id/faculty-reply', requireAuth, requireRole('faculty', 'admin'), (req, res) => {
  const parsed = z.object({ reply: z.string().min(4).max(1500) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Reply text is required.' });
    return;
  }
  db.prepare(`UPDATE doubts SET faculty_response = ?, faculty_id = ?, status = 'resolved' WHERE id = ?`).run(
    parsed.data.reply.trim(),
    req.user!.id,
    Number(req.params.id)
  );
  res.json({ success: true });
});

// ============================================================
// NOTIFICATIONS & PREFERENCES
// ============================================================

apiRouter.get('/notifications', requireAuth, (req, res) => {
  const items = db
    .prepare(`SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 40`)
    .all(req.user!.id);
  const prefs = db
    .prepare(`SELECT * FROM notification_preferences WHERE user_id = ?`)
    .get(req.user!.id);
  res.json({ notifications: items, preferences: prefs });
});

apiRouter.patch('/notifications/:id/read', requireAuth, (req, res) => {
  db.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`).run(
    Number(req.params.id),
    req.user!.id
  );
  res.json({ success: true });
});

apiRouter.post('/notifications/read-all', requireAuth, (req, res) => {
  db.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ?`).run(req.user!.id);
  res.json({ success: true });
});

apiRouter.put('/notifications/preferences', requireAuth, (req, res) => {
  const parsed = z
    .object({
      attendance: z.boolean(),
      academics: z.boolean(),
      discussions: z.boolean(),
      community: z.boolean(),
      achievements: z.boolean(),
      industry: z.boolean(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid preference flags.' });
    return;
  }
  const p = parsed.data;
  db.prepare(`
    INSERT INTO notification_preferences (user_id, attendance, academics, discussions, community, achievements, industry)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      attendance = excluded.attendance,
      academics = excluded.academics,
      discussions = excluded.discussions,
      community = excluded.community,
      achievements = excluded.achievements,
      industry = excluded.industry
  `).run(req.user!.id, p.attendance ? 1 : 0, p.academics ? 1 : 0, p.discussions ? 1 : 0, p.community ? 1 : 0, p.achievements ? 1 : 0, p.industry ? 1 : 0);
  res.json({ success: true });
});

// ============================================================
// INTER-COLLEGE & INDUSTRY COLLABORATION NETWORK
// ============================================================

apiRouter.get('/industry/overview', requireAuth, (_req, res) => {
  const organizations = db.prepare('SELECT * FROM organizations ORDER BY id DESC').all();
  const events = db
    .prepare(`
      SELECT e.*, o.name AS organization_name, o.type AS org_type
      FROM industry_events e LEFT JOIN organizations o ON o.id = e.organization_id
      ORDER BY e.id DESC
    `)
    .all();
  const colleges = db.prepare('SELECT * FROM colleges ORDER BY name').all();
  res.json({ organizations, events, colleges });
});

apiRouter.post('/industry/organizations', requireAuth, (req, res) => {
  const parsed = z
    .object({
      name: z.string().min(3).max(120),
      type: z.enum(['company', 'university', 'institution']),
      sector: z.string().min(2).max(80),
      location: z.string().min(2).max(80),
      description: z.string().min(8).max(500),
      website: z.string().url().optional().or(z.literal('')),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all organization fields.' });
    return;
  }
  const d = parsed.data;
  const result = db
    .prepare(`INSERT INTO organizations (name, type, sector, website, location, description, verification_status) VALUES (?, ?, ?, ?, ?, ?, 'pending_verification')`)
    .run(d.name.trim(), d.type, d.sector.trim(), d.website || null, d.location.trim(), d.description.trim());
  res.status(201).json({ id: Number(result.lastInsertRowid), status: 'pending_verification' });
});

// ============================================================
// ADMIN & FACULTY PORTALS
// ============================================================

apiRouter.get('/admin/overview', requireAuth, requireRole('admin'), (_req, res) => {
  const students = db
    .prepare(`SELECT u.id, u.name, u.email, u.roll_number, u.branch, u.semester, u.verification_status, u.is_demo, u.xp, u.level, c.name AS college_name FROM users u LEFT JOIN colleges c ON c.id = u.college_id WHERE u.role = 'student' ORDER BY u.id DESC`)
    .all();
  const faculty = db
    .prepare(`SELECT id, name, email, department, branch, verification_status, is_demo FROM users WHERE role = 'faculty' ORDER BY id DESC`)
    .all();
  const subjects = db.prepare(`SELECT sub.*, u.name AS faculty_name FROM subjects sub LEFT JOIN users u ON u.id = sub.faculty_id ORDER BY sub.code`).all();
  const reports = db
    .prepare(`SELECT r.*, u1.name AS reporter_name, u2.name AS reported_name FROM moderation_reports r JOIN users u1 ON u1.id = r.reporter_id LEFT JOIN users u2 ON u2.id = r.reported_user_id ORDER BY r.id DESC`)
    .all();
  const colleges = db.prepare('SELECT * FROM colleges ORDER BY id DESC').all();
  const organizations = db.prepare('SELECT * FROM organizations ORDER BY id DESC').all();
  const auditLogs = db.prepare('SELECT * FROM attendance_audit_logs ORDER BY id DESC LIMIT 50').all();
  const announcements = db.prepare(`SELECT a.*, u.name AS author_name FROM announcements a JOIN users u ON u.id = a.author_id ORDER BY a.id DESC`).all();
  res.json({
    counts: {
      students: students.length,
      faculty: faculty.length,
      subjects: subjects.length,
      colleges: colleges.length,
      openReports: (reports as Array<{ status: string }>).filter((r) => r.status === 'open').length,
    },
    students,
    faculty,
    subjects,
    reports,
    colleges,
    organizations,
    auditLogs,
    announcements,
  });
});

apiRouter.patch('/admin/users/:id/verify', requireAuth, requireRole('admin'), (req, res) => {
  const parsed = z.object({ status: z.enum(['verified', 'pending_verification', 'unverified']) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid verification status.' });
    return;
  }
  db.prepare('UPDATE users SET verification_status = ? WHERE id = ?').run(parsed.data.status, Number(req.params.id));
  res.json({ success: true });
});

apiRouter.post('/admin/users/:id/reset-code', requireAuth, requireRole('admin'), (req, res) => {
  const userId = Number(req.params.id);
  const userRow = db
    .prepare(`SELECT id, name, email, is_demo FROM users WHERE id = ?`)
    .get(userId) as { id: number; name: string; email: string; is_demo: number } | undefined;
  if (!userRow) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  if (userRow.is_demo) {
    res.status(400).json({ error: 'Reset codes are only for registered non-demo accounts.' });
    return;
  }
  db.prepare(`DELETE FROM password_reset_tokens WHERE user_id = ? AND used_at IS NULL`).run(userId);
  const rawCode = crypto.randomBytes(6).toString('hex').toUpperCase();
  const expiresAt = Date.now() + 15 * 60 * 1000;
  db.prepare(
    `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)`
  ).run(userId, hashResetToken(rawCode), expiresAt);
  res.json({
    success: true,
    userEmail: userRow.email,
    resetCode: rawCode,
    expiresInMinutes: 15,
    message: `One-time 15-minute reset code generated for ${userRow.name}.`,
  });
});

apiRouter.patch('/admin/reports/:id', requireAuth, requireRole('admin'), (req, res) => {
  const parsed = z.object({ status: z.enum(['reviewed', 'resolved']) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid status.' });
    return;
  }
  db.prepare('UPDATE moderation_reports SET status = ? WHERE id = ?').run(parsed.data.status, Number(req.params.id));
  res.json({ success: true });
});

apiRouter.post('/announcements', requireAuth, requireRole('admin', 'faculty'), (req, res) => {
  const parsed = z
    .object({
      title: z.string().min(4).max(140),
      body: z.string().min(6).max(1200),
      audience: z.enum(['all', 'student', 'faculty']).default('all'),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Title and message are required.' });
    return;
  }
  db.prepare('INSERT INTO announcements (author_id, title, body, audience) VALUES (?, ?, ?, ?)').run(
    req.user!.id,
    parsed.data.title.trim(),
    parsed.data.body.trim(),
    parsed.data.audience
  );
  res.status(201).json({ success: true });
});

apiRouter.get('/faculty/overview', requireAuth, requireRole('faculty', 'admin'), (_req, res) => {
  const subjects = db.prepare('SELECT * FROM subjects ORDER BY code').all();
  const students = db
    .prepare(`SELECT id, name, roll_number, branch, semester, xp, streak, level, is_demo FROM users WHERE role = 'student' ORDER BY name`)
    .all();
  const sessions = db
    .prepare(`SELECT s.*, sub.code AS subject_code, sub.name AS subject_name, (SELECT COUNT(*) FROM attendance_records r WHERE r.session_id = s.id AND r.status IN ('present','late')) AS present_count FROM attendance_sessions s JOIN subjects sub ON sub.id = s.subject_id ORDER BY s.is_active DESC, s.id DESC`)
    .all();
  const unresolvedDoubts = db
    .prepare(`SELECT d.*, u.name AS student_name FROM doubts d JOIN users u ON u.id = d.student_id WHERE d.status = 'unresolved' ORDER BY d.id DESC`)
    .all();
  res.json({ subjects, students, sessions, unresolvedDoubts });
});

// ============================================================
// SERVER-SIDE GEMINI AI ENDPOINTS
// ============================================================

apiRouter.post('/ai/chat', requireAuth, async (req: Request, res: Response) => {
  const parsed = z.object({ message: z.string().min(2).max(2000), context: z.string().max(400).optional() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid question.' });
    return;
  }
  try {
    const reply = await generateAiText(
      parsed.data.context ? `Context: ${parsed.data.context}\n\nQuestion: ${parsed.data.message}` : parsed.data.message,
      'You are StudyAI, an encouraging, clear university academic tutor. Give structured, step-by-step explanations suitable for engineering and computer science students. Keep answers concise (under 250 words) and avoid markdown clutter.'
    );
    res.json({ reply });
  } catch (err) {
    const e = formatAiError(err);
    res.status(e.status).json({ error: e.message });
  }
});

apiRouter.post('/ai/explain-doubt/:id', requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const doubt = db.prepare('SELECT * FROM doubts WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!doubt) {
    res.status(404).json({ error: 'Doubt record not found.' });
    return;
  }
  try {
    const result = await generateAiJson<{ topic: string; explanation: string; studyTip: string }>(
      `Subject: ${doubt.subject}\nQuestion: ${doubt.question}\nNotes: ${doubt.notes_excerpt || 'None'}`,
      'Provide a clear, beginner-friendly step-by-step academic explanation, a concise topic label, and one practical study tip.',
      {
        type: 'object',
        properties: {
          topic: { type: 'string' },
          explanation: { type: 'string' },
          studyTip: { type: 'string' },
        },
        required: ['topic', 'explanation', 'studyTip'],
      }
    );
    const fullText = `${result.explanation}\n\nStudy Tip: ${result.studyTip}`;
    db.prepare('UPDATE doubts SET topic = ?, ai_explanation = ? WHERE id = ?').run(result.topic, fullText, id);
    res.json({ topic: result.topic, explanation: fullText });
  } catch (err) {
    const e = formatAiError(err);
    res.status(e.status).json({ error: e.message });
  }
});

apiRouter.post('/ai/code-assist', requireAuth, async (req, res) => {
  const parsed = z
    .object({
      language: z.string().min(1).max(30),
      code: z.string().min(1).max(4000),
      question: z.string().max(600).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Code snippet and language are required.' });
    return;
  }
  try {
    const reply = await generateAiText(
      `Language: ${parsed.data.language}\nCode:\n${parsed.data.code}\n\nRequest: ${parsed.data.question || 'Explain what this code does, catch any bugs, and suggest one improvement.'}`,
      'You are an experienced programming mentor. Explain code clearly with concise bullet points and practical debugging guidance.'
    );
    res.json({ reply });
  } catch (err) {
    const e = formatAiError(err);
    res.status(e.status).json({ error: e.message });
  }
});

apiRouter.post('/ai/project-ideas', requireAuth, async (req, res) => {
  const parsed = z
    .object({
      category: z.string().min(2).max(60),
      skillLevel: z.string().max(40).default('Intermediate'),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Project category is required.' });
    return;
  }
  try {
    const ideas = await generateAiJson<Array<{ title: string; summary: string; techStack: string }>>(
      `Suggest 3 practical student team projects for category "${parsed.data.category}" at "${parsed.data.skillLevel}" level.`,
      'Return concrete, realistic academic project ideas with recommended modern, free tech stacks.',
      {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            summary: { type: 'string' },
            techStack: { type: 'string' },
          },
          required: ['title', 'summary', 'techStack'],
        },
      }
    );
    res.json({ ideas });
  } catch (err) {
    const e = formatAiError(err);
    res.status(e.status).json({ error: e.message });
  }
});

apiRouter.post('/ai/discussion-summary/:id', requireAuth, async (req, res) => {
  const did = Number(req.params.id);
  const disc = db.prepare('SELECT * FROM discussions WHERE id = ?').get(did) as Record<string, unknown> | undefined;
  if (!disc) {
    res.status(404).json({ error: 'Discussion not found.' });
    return;
  }
  const replies = db
    .prepare(`SELECT r.body, u.name, u.role FROM discussion_replies r JOIN users u ON u.id = r.author_id WHERE r.discussion_id = ?`)
    .all(did) as Array<{ body: string; name: string; role: string }>;
  try {
    const transcript = replies.map((r) => `${r.name} (${r.role}): ${r.body}`).join('\n');
    const summary = await generateAiText(
      `Title: ${disc.title}\nOriginal post: ${disc.body}\nReplies:\n${transcript || 'No replies yet.'}`,
      'Summarize the key points, faculty guidance, and next action items from this academic discussion in 3 concise sentences.'
    );
    db.prepare('UPDATE discussions SET ai_summary = ? WHERE id = ?').run(summary, did);
    res.json({ summary });
  } catch (err) {
    const e = formatAiError(err);
    res.status(e.status).json({ error: e.message });
  }
});

// ============================================================
// ONLINE VIDEO CLASSES & RECORDED LECTURE LIBRARY
// ============================================================

apiRouter.get('/video-classes', requireAuth, (req, res) => {
  const classes = db
    .prepare(
      `SELECT vc.*, u.name AS faculty_name,
         (SELECT COUNT(*) FROM video_class_participants p WHERE p.class_id = vc.id) AS participant_count,
         (SELECT COUNT(*) FROM video_class_messages m WHERE m.class_id = vc.id) AS message_count,
         (SELECT 1 FROM video_class_participants p WHERE p.class_id = vc.id AND p.user_id = ?) AS has_joined
       FROM video_classes vc
       JOIN users u ON u.id = vc.faculty_id
       ORDER BY CASE vc.status WHEN 'live' THEN 0 WHEN 'scheduled' THEN 1 ELSE 2 END,
         vc.scheduled_date ASC, vc.start_time ASC`
    )
    .all(req.user!.id);

  const recordings = db
    .prepare(
      `SELECT r.*, u.name AS faculty_name
       FROM video_recordings r
       JOIN users u ON u.id = r.faculty_id
       ORDER BY r.recorded_date DESC, r.id DESC`
    )
    .all()
    .map((row) => {
      const r = row as Record<string, unknown>;
      let chapters: Array<{ time: string; title: string }> = [];
      try {
        chapters = JSON.parse(String(r.chapters_json || '[]'));
      } catch {
        chapters = [];
      }
      return { ...r, chapters };
    });

  const subjects = db.prepare(`SELECT id, code, name FROM subjects ORDER BY code`).all();

  res.json({ classes, recordings, subjects });
});

apiRouter.post('/video-classes', requireAuth, requireRole('faculty', 'admin'), (req, res) => {
  const parsed = z
    .object({
      subjectId: z.number().int().positive().optional(),
      subjectCode: z.string().trim().min(2).max(20),
      title: z.string().trim().min(3).max(160),
      description: z.string().trim().min(4).max(600),
      scheduledDate: z.string().trim().min(8).max(20),
      startTime: z.string().trim().min(3).max(20),
      durationMin: z.number().int().min(15).max(240).default(60),
      status: z.enum(['scheduled', 'live']).default('scheduled'),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all class schedule fields.' });
    return;
  }
  const d = parsed.data;
  const code = `ICE-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const result = db
    .prepare(
      `INSERT INTO video_classes
         (subject_id, subject_code, title, description, faculty_id, scheduled_date, start_time, duration_min, status, meeting_code, allow_chat, recording_available)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0)`
    )
    .run(
      d.subjectId ?? null,
      d.subjectCode.toUpperCase(),
      d.title,
      d.description,
      req.user!.id,
      d.scheduledDate,
      d.startTime,
      d.durationMin,
      d.status,
      code
    );
  const classId = Number(result.lastInsertRowid);

  // Notify students about the newly scheduled/live class
  const students = db.prepare(`SELECT id FROM users WHERE role = 'student'`).all() as Array<{ id: number }>;
  const insNotif = db.prepare(
    `INSERT INTO notifications (user_id, type, title, message, priority) VALUES (?, 'academics', ?, ?, ?)`
  );
  for (const s of students) {
    insNotif.run(
      s.id,
      d.status === 'live' ? `Live Class Started: ${d.subjectCode}` : `Online Class Scheduled: ${d.subjectCode}`,
      `${d.title} on ${d.scheduledDate} at ${d.startTime} (${d.durationMin} min).`,
      d.status === 'live' ? 'high' : 'normal'
    );
  }
  res.status(201).json({ id: classId, meetingCode: code });
});

apiRouter.patch('/video-classes/:id/status', requireAuth, requireRole('faculty', 'admin'), (req, res) => {
  const classId = Number(req.params.id);
  const parsed = z
    .object({
      status: z.enum(['live', 'scheduled', 'completed']),
      publishRecording: z.boolean().optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid class status is required.' });
    return;
  }
  const vc = db.prepare(`SELECT * FROM video_classes WHERE id = ?`).get(classId) as Record<string, unknown> | undefined;
  if (!vc) {
    res.status(404).json({ error: 'Online class not found.' });
    return;
  }
  const recFlag = parsed.data.publishRecording ? 1 : Number(vc.recording_available || 0);
  db.prepare(`UPDATE video_classes SET status = ?, recording_available = ? WHERE id = ?`).run(
    parsed.data.status,
    recFlag,
    classId
  );

  if (parsed.data.status === 'completed' && parsed.data.publishRecording) {
    const existingRec = db.prepare(`SELECT id FROM video_recordings WHERE class_id = ?`).get(classId);
    if (!existingRec) {
      const subj = db.prepare(`SELECT name FROM subjects WHERE id = ?`).get(Number(vc.subject_id ?? 0)) as { name: string } | undefined;
      db.prepare(
        `INSERT INTO video_recordings
           (class_id, subject_code, course_title, lecture_title, faculty_id, recorded_date, duration_min, video_url, summary_notes, chapters_json, views_count)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, 0)`
      ).run(
        classId,
        String(vc.subject_code),
        subj?.name || String(vc.subject_code),
        String(vc.title),
        Number(vc.faculty_id),
        String(vc.scheduled_date),
        Number(vc.duration_min || 50),
        String(vc.description),
        JSON.stringify([
          { time: '00:00', title: 'Introduction & Learning Goals' },
          { time: '15:00', title: 'Core Concept Walkthrough' },
          { time: '35:00', title: 'Live Examples & Screen Share' },
          { time: '48:00', title: 'Doubt Clearing & Recap' },
        ])
      );
    }
  }

  res.json({ success: true, status: parsed.data.status });
});

apiRouter.post('/video-classes/:id/join', requireAuth, (req, res) => {
  const classId = Number(req.params.id);
  const vc = db.prepare(`SELECT id, title, status FROM video_classes WHERE id = ?`).get(classId) as
    | { id: number; title: string; status: string }
    | undefined;
  if (!vc) {
    res.status(404).json({ error: 'Online class not found.' });
    return;
  }
  db.prepare(
    `INSERT OR IGNORE INTO video_class_participants (class_id, user_id) VALUES (?, ?)`
  ).run(classId, req.user!.id);
  res.json({ joined: true, classId: vc.id });
});

apiRouter.get('/video-classes/:id/chat', requireAuth, (req, res) => {
  const classId = Number(req.params.id);
  const messages = db
    .prepare(
      `SELECT m.*, u.name AS sender_name, u.role AS sender_role
       FROM video_class_messages m
       JOIN users u ON u.id = m.sender_id
       WHERE m.class_id = ?
       ORDER BY m.id ASC
       LIMIT 120`
    )
    .all(classId);

  const participants = db
    .prepare(
      `SELECT u.id, u.name, u.role, p.joined_at
       FROM video_class_participants p
       JOIN users u ON u.id = p.user_id
       WHERE p.class_id = ?
       ORDER BY p.joined_at DESC`
    )
    .all(classId);

  res.json({ messages, participants });
});

apiRouter.post('/video-classes/:id/chat', requireAuth, (req, res) => {
  const classId = Number(req.params.id);
  const parsed = z
    .object({
      message: z.string().trim().min(1).max(800),
      isDoubt: z.boolean().default(false),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please type a message.' });
    return;
  }
  const vc = db.prepare(`SELECT id FROM video_classes WHERE id = ?`).get(classId);
  if (!vc) {
    res.status(404).json({ error: 'Online class not found.' });
    return;
  }
  const result = db
    .prepare(`INSERT INTO video_class_messages (class_id, sender_id, message, is_doubt) VALUES (?, ?, ?, ?)`)
    .run(classId, req.user!.id, parsed.data.message, parsed.data.isDoubt ? 1 : 0);
  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

apiRouter.patch(
  '/video-classes/:id/chat/:msgId/resolve',
  requireAuth,
  requireRole('faculty', 'admin'),
  (req, res) => {
    const classId = Number(req.params.id);
    const msgId = Number(req.params.msgId);
    db.prepare(`UPDATE video_class_messages SET is_resolved = 1 WHERE id = ? AND class_id = ?`).run(
      msgId,
      classId
    );
    res.json({ success: true });
  }
);

apiRouter.post('/video-recordings', requireAuth, requireRole('faculty', 'admin'), (req, res) => {
  const parsed = z
    .object({
      subjectCode: z.string().trim().min(2).max(20),
      courseTitle: z.string().trim().min(2).max(120),
      lectureTitle: z.string().trim().min(3).max(160),
      durationMin: z.number().int().min(5).max(300).default(45),
      videoUrl: z.string().trim().max(400).optional().or(z.literal('')),
      summaryNotes: z.string().trim().min(5).max(1200),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all recording fields.' });
    return;
  }
  const d = parsed.data;
  if (d.videoUrl && !isSafeHttpUrl(d.videoUrl)) {
    res.status(400).json({ error: 'Recording URL must begin with http:// or https://.' });
    return;
  }
  const today = new Date().toISOString().slice(0, 10);
  const result = db
    .prepare(
      `INSERT INTO video_recordings
         (class_id, subject_code, course_title, lecture_title, faculty_id, recorded_date, duration_min, video_url, summary_notes, chapters_json, views_count)
       VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
    )
    .run(
      d.subjectCode.toUpperCase(),
      d.courseTitle,
      d.lectureTitle,
      req.user!.id,
      today,
      d.durationMin,
      d.videoUrl || null,
      d.summaryNotes,
      JSON.stringify([
        { time: '00:00', title: 'Lecture Overview' },
        { time: '15:00', title: 'Key Concepts & Diagrams' },
        { time: '32:00', title: 'Summary & Next Steps' },
      ])
    );
  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

apiRouter.post('/video-recordings/:id/view', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  db.prepare(`UPDATE video_recordings SET views_count = views_count + 1 WHERE id = ?`).run(id);
  res.json({ success: true });
});

// ============================================================
// PRIVACY-FIRST FACIAL RECOGNITION ATTENDANCE (AES-256-GCM)
// ============================================================

const descriptorSchema = z
  .array(z.number().finite().min(-5).max(5))
  .length(DESCRIPTOR_DIM);

apiRouter.get('/attendance/face-status', requireAuth, (req, res) => {
  const row = db
    .prepare(
      `SELECT id, consent_given, guardian_consent, liveness_score, descriptor_dim, enrolled_at, updated_at
       FROM face_enrollments WHERE user_id = ?`
    )
    .get(req.user!.id) as Record<string, unknown> | undefined;
  res.json({
    enrolled: Boolean(row),
    enrollment: row || null,
  });
});

function markStudentAttendanceFromFace(
  userId: number,
  userName: string,
  confidencePct: number,
  livenessPct: number,
  requestedSessionId?: number,
  auditLabel = 'FACE_CHECKIN_VERIFIED'
): {
  studentName: string;
  studentId: string;
  date: string;
  status: string;
  confidencePct: number;
  livenessPct: number;
  sessionTopic: string;
  alreadyMarked: boolean;
} | null {
  const session = requestedSessionId
    ? (db.prepare(`SELECT * FROM attendance_sessions WHERE id = ? AND is_active = 1`).get(requestedSessionId) as
        | Record<string, unknown>
        | undefined)
    : (db.prepare(`SELECT * FROM attendance_sessions WHERE is_active = 1 ORDER BY id DESC LIMIT 1`).get() as
        | Record<string, unknown>
        | undefined);

  if (!session) return null;
  const sessionId = Number(session.id);

  const userRow = db
    .prepare(`SELECT name, roll_number FROM users WHERE id = ?`)
    .get(userId) as { name: string; roll_number: string | null } | undefined;
  const today = new Date().toISOString().slice(0, 10);

  const existing = db
    .prepare(`SELECT id, status, checked_in_at FROM attendance_records WHERE session_id = ? AND student_id = ?`)
    .get(sessionId, userId) as { id: number; status: string; checked_in_at: string } | undefined;

  if (existing) {
    return {
      studentName: userRow?.name || userName,
      studentId: userRow?.roll_number || `STU-${userId}`,
      date: today,
      status: existing.status,
      confidencePct,
      livenessPct,
      sessionTopic: String(session.topic || session.subject_code),
      alreadyMarked: true,
    };
  }

  db.prepare(
    `INSERT INTO attendance_records (session_id, student_id, status, method) VALUES (?, ?, 'present', 'face_verified')`
  ).run(sessionId, userId);
  db.prepare(
    `INSERT INTO attendance_audit_logs (actor_id, actor_name, session_id, student_id, action, details)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    userId,
    userName,
    sessionId,
    userId,
    auditLabel,
    `Verified face match (${confidencePct}%, liveness ${livenessPct}%).`
  );
  db.prepare(`UPDATE users SET xp = xp + 20, coins = coins + 10 WHERE id = ?`).run(userId);
  db.prepare(
    `INSERT INTO notifications (user_id, type, title, message, priority)
     VALUES (?, 'attendance', 'Face Attendance Verified', ?, 'normal')`
  ).run(userId, `Marked Present via encrypted facial verification for "${session.topic}". (+20 XP)`);

  return {
    studentName: userRow?.name || userName,
    studentId: userRow?.roll_number || `STU-${userId}`,
    date: today,
    status: 'present',
    confidencePct,
    livenessPct,
    sessionTopic: String(session.topic || session.subject_code),
    alreadyMarked: false,
  };
}

apiRouter.post('/attendance/face-enroll', requireAuth, (req, res) => {
  const parsed = z
    .object({
      descriptor: descriptorSchema,
      consentGiven: z.literal(true),
      guardianConsent: z.boolean().default(false),
      livenessScore: z.number().min(0.65).max(1),
      autoMarkAttendance: z.boolean().optional(),
      sessionId: z.number().int().positive().optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Explicit consent, a valid 64-point face descriptor, and passed liveness anti-spoofing check are required.',
    });
    return;
  }

  const enc = encryptBiometricDescriptor(parsed.data.descriptor);
  db.prepare(
    `INSERT INTO face_enrollments
       (user_id, encrypted_descriptor, iv, auth_tag, descriptor_dim, consent_given, guardian_consent, liveness_score, updated_at)
     VALUES (?, ?, ?, ?, ?, 1, ?, ?, datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET
       encrypted_descriptor = excluded.encrypted_descriptor,
       iv = excluded.iv,
       auth_tag = excluded.auth_tag,
       consent_given = 1,
       guardian_consent = excluded.guardian_consent,
       liveness_score = excluded.liveness_score,
       updated_at = datetime('now')`
  ).run(
    req.user!.id,
    enc.ciphertext,
    enc.iv,
    enc.tag,
    DESCRIPTOR_DIM,
    parsed.data.guardianConsent ? 1 : 0,
    Number(parsed.data.livenessScore.toFixed(3))
  );

  db.prepare(
    `INSERT INTO attendance_audit_logs (actor_id, actor_name, session_id, student_id, action, details)
     VALUES (?, ?, NULL, ?, 'FACE_ENROLLED_ENCRYPTED', ?)`
  ).run(
    req.user!.id,
    req.user!.name,
    req.user!.id,
    `Consent recorded and mathematical face descriptor encrypted (AES-256-GCM). No raw photo saved.`
  );

  let attendanceReceipt: ReturnType<typeof markStudentAttendanceFromFace> = null;
  if (parsed.data.autoMarkAttendance && req.user!.role === 'student') {
    attendanceReceipt = markStudentAttendanceFromFace(
      req.user!.id,
      req.user!.name,
      100,
      Math.round(parsed.data.livenessScore * 100),
      parsed.data.sessionId,
      'SIGNIN_FACE_ENROLL_CHECKIN'
    );
  }

  res.status(201).json({
    enrolled: true,
    attendanceLinked: true,
    attendanceReceipt,
    message: attendanceReceipt
      ? attendanceReceipt.alreadyMarked
        ? `Face enrolled & linked to Attendance. You were already marked ${attendanceReceipt.status.toUpperCase()} for "${attendanceReceipt.sessionTopic}".`
        : `Face enrolled, linked to Attendance, and marked PRESENT for "${attendanceReceipt.sessionTopic}" (+20 XP).`
      : 'Face verification descriptor encrypted and linked to Attendance with your consent. Zero raw images were stored.',
  });
});

apiRouter.post('/attendance/face-verify-signin', requireAuth, (req, res) => {
  const parsed = z
    .object({
      descriptor: descriptorSchema,
      livenessScore: z.number().min(0).max(1),
      motionDelta: z.number().min(0).max(1),
      autoMarkAttendance: z.boolean().default(true),
      sessionId: z.number().int().positive().optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid live webcam face scan is required.' });
    return;
  }
  const { descriptor, livenessScore, motionDelta, autoMarkAttendance, sessionId } = parsed.data;

  if (livenessScore < 0.65 || motionDelta < 0.008) {
    db.prepare(
      `INSERT INTO attendance_audit_logs (actor_id, actor_name, session_id, student_id, action, details)
       VALUES (?, ?, NULL, ?, 'SIGNIN_FACE_SPOOF_REJECTED', ?)`
    ).run(req.user!.id, req.user!.name, req.user!.id, 'Sign-in face scan rejected due to insufficient live motion/liveness score.');
    res.status(400).json({
      error: 'Anti-spoofing liveness check failed. Please gently blink or nod in clear lighting and retry.',
    });
    return;
  }

  const enrollment = db
    .prepare(`SELECT encrypted_descriptor, iv, auth_tag FROM face_enrollments WHERE user_id = ?`)
    .get(req.user!.id) as { encrypted_descriptor: string; iv: string; auth_tag: string } | undefined;
  if (!enrollment) {
    res.status(404).json({
      error: 'No face verification descriptor is registered yet. Please register your face with consent below.',
    });
    return;
  }

  const stored = decryptBiometricDescriptor({
    ciphertext: enrollment.encrypted_descriptor,
    iv: enrollment.iv,
    tag: enrollment.auth_tag,
  });
  if (!stored) {
    res.status(409).json({
      error: 'Encrypted descriptor could not be unlocked with the current server key. Please re-register your face once below.',
    });
    return;
  }

  const similarity = cosineSimilarity(stored, descriptor);
  const confidencePct = Math.round(similarity * 100);
  const livenessPct = Math.round(livenessScore * 100);
  if (similarity < 0.84) {
    db.prepare(
      `INSERT INTO attendance_audit_logs (actor_id, actor_name, session_id, student_id, action, details)
       VALUES (?, ?, NULL, ?, 'SIGNIN_FACE_MISMATCH', ?)`
    ).run(req.user!.id, req.user!.name, req.user!.id, `Sign-in face similarity ${similarity.toFixed(2)} below 0.84.`);
    res.status(401).json({
      error: `Face verification did not match (${confidencePct}%). Improve lighting and center your face inside the oval, or skip for now.`,
    });
    return;
  }

  db.prepare(
    `INSERT INTO attendance_audit_logs (actor_id, actor_name, session_id, student_id, action, details)
     VALUES (?, ?, NULL, ?, 'SIGNIN_FACE_VERIFIED', ?)`
  ).run(req.user!.id, req.user!.name, req.user!.id, `Sign-in face verified (${confidencePct}%, liveness ${livenessPct}%).`);

  let attendanceReceipt: ReturnType<typeof markStudentAttendanceFromFace> = null;
  if (autoMarkAttendance && req.user!.role === 'student') {
    attendanceReceipt = markStudentAttendanceFromFace(
      req.user!.id,
      req.user!.name,
      confidencePct,
      livenessPct,
      sessionId,
      'SIGNIN_FACE_CHECKIN_VERIFIED'
    );
  }

  res.json({
    verified: true,
    attendanceLinked: true,
    confidencePct,
    livenessPct,
    attendanceReceipt,
    message: attendanceReceipt
      ? attendanceReceipt.alreadyMarked
        ? `Sign-in face verified (${confidencePct}%). You were already marked ${attendanceReceipt.status.toUpperCase()} for "${attendanceReceipt.sessionTopic}".`
        : `Sign-in face verified (${confidencePct}%) & Attendance marked PRESENT for "${attendanceReceipt.sessionTopic}" (+20 XP).`
      : `Sign-in face verified (${confidencePct}%) and linked to the Attendance Face Recognition System.`,
  });
});

apiRouter.delete('/attendance/face-enrollment', requireAuth, (req, res) => {
  db.prepare(`DELETE FROM face_enrollments WHERE user_id = ?`).run(req.user!.id);
  db.prepare(
    `INSERT INTO attendance_audit_logs (actor_id, actor_name, session_id, student_id, action, details)
     VALUES (?, ?, NULL, ?, 'FACE_DATA_DELETED', ?)`
  ).run(req.user!.id, req.user!.name, req.user!.id, 'User permanently deleted their encrypted biometric descriptor.');
  res.json({ deleted: true, message: 'Your encrypted biometric verification data has been permanently deleted.' });
});

apiRouter.post('/attendance/face-verify', requireAuth, requireRole('student'), (req, res) => {
  const parsed = z
    .object({
      sessionId: z.number().int().positive(),
      descriptor: descriptorSchema,
      livenessScore: z.number().min(0).max(1),
      motionDelta: z.number().min(0).max(1),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Active class session and valid face liveness scan are required.' });
    return;
  }
  const { sessionId, descriptor, livenessScore, motionDelta } = parsed.data;

  if (livenessScore < 0.65 || motionDelta < 0.008) {
    db.prepare(
      `INSERT INTO attendance_audit_logs (actor_id, actor_name, session_id, student_id, action, details)
       VALUES (?, ?, ?, ?, 'FACE_SPOOF_REJECTED', ?)`
    ).run(req.user!.id, req.user!.name, sessionId, req.user!.id, 'Rejected scan due to insufficient live motion/liveness score.');
    res.status(400).json({
      error: 'Anti-spoofing liveness check failed. Please gently tilt your head or blink inside good lighting and retry, or use Rotating QR Check-In.',
    });
    return;
  }

  const session = db.prepare(`SELECT * FROM attendance_sessions WHERE id = ?`).get(sessionId) as
    | Record<string, unknown>
    | undefined;
  if (!session || !session.is_active) {
    res.status(400).json({ error: 'Selected attendance session is closed or does not exist.' });
    return;
  }

  const existing = db
    .prepare(`SELECT id, status, checked_in_at FROM attendance_records WHERE session_id = ? AND student_id = ?`)
    .get(sessionId, req.user!.id) as { id: number; status: string; checked_in_at: string } | undefined;
  if (existing) {
    res.status(409).json({
      error: `Duplicate entry blocked: your attendance for this session is already recorded as ${existing.status.toUpperCase()}.`,
    });
    return;
  }

  const enrollment = db
    .prepare(`SELECT encrypted_descriptor, iv, auth_tag FROM face_enrollments WHERE user_id = ?`)
    .get(req.user!.id) as { encrypted_descriptor: string; iv: string; auth_tag: string } | undefined;
  if (!enrollment) {
    res.status(400).json({
      error: 'Please enroll your face with consent first, or use the Rotating QR Check-In alternative.',
    });
    return;
  }

  const stored = decryptBiometricDescriptor({
    ciphertext: enrollment.encrypted_descriptor,
    iv: enrollment.iv,
    tag: enrollment.auth_tag,
  });
  if (!stored) {
    res.status(409).json({
      error: 'Encrypted descriptor could not be unlocked with the current server key. Please re-enroll your face once or use Rotating QR.',
    });
    return;
  }

  const similarity = cosineSimilarity(stored, descriptor);
  if (similarity < 0.84) {
    db.prepare(
      `INSERT INTO attendance_audit_logs (actor_id, actor_name, session_id, student_id, action, details)
       VALUES (?, ?, ?, ?, 'FACE_MISMATCH_REJECTED', ?)`
    ).run(
      req.user!.id,
      req.user!.name,
      sessionId,
      req.user!.id,
      `Verification similarity ${similarity.toFixed(2)} below threshold 0.84.`
    );
    res.status(401).json({
      error: `Face verification did not match (confidence ${Math.round(similarity * 100)}%). Improve lighting and try again, or use Rotating QR.`,
    });
    return;
  }

  const userRow = db
    .prepare(`SELECT name, roll_number FROM users WHERE id = ?`)
    .get(req.user!.id) as { name: string; roll_number: string | null };

  const status = 'present';
  const today = new Date().toISOString().slice(0, 10);
  db.prepare(
    `INSERT INTO attendance_records (session_id, student_id, status, method) VALUES (?, ?, ?, 'face_verified')`
  ).run(sessionId, req.user!.id, status);
  db.prepare(
    `INSERT INTO attendance_audit_logs (actor_id, actor_name, session_id, student_id, action, details)
     VALUES (?, ?, ?, ?, 'FACE_CHECKIN_VERIFIED', ?)`
  ).run(
    req.user!.id,
    req.user!.name,
    sessionId,
    req.user!.id,
    `Verified face match (${Math.round(similarity * 100)}%, liveness ${Math.round(livenessScore * 100)}%).`
  );
  db.prepare(`UPDATE users SET xp = xp + 20, coins = coins + 10 WHERE id = ?`).run(req.user!.id);
  db.prepare(
    `INSERT INTO notifications (user_id, type, title, message, priority)
     VALUES (?, 'attendance', 'Face Attendance Verified', ?, 'normal')`
  ).run(req.user!.id, `Marked Present via encrypted facial verification for "${session.topic}". (+20 XP)`);

  res.status(201).json({
    studentName: userRow.name,
    studentId: userRow.roll_number || `STU-${req.user!.id}`,
    date: today,
    status: 'present',
    confidencePct: Math.round(similarity * 100),
    livenessPct: Math.round(livenessScore * 100),
    sessionTopic: String(session.topic),
    message: `Verified ${userRow.name} (${Math.round(similarity * 100)}% match). Marked PRESENT.`,
  });
});

// Admin-only biometric governance registry (never returns ciphertext/iv/tag!)
apiRouter.get('/admin/biometrics', requireAuth, requireRole('admin'), (_req, res) => {
  const rows = db
    .prepare(
      `SELECT u.id AS user_id, u.name, u.roll_number, u.branch, u.role,
         f.consent_given, f.guardian_consent, f.liveness_score, f.enrolled_at, f.updated_at
       FROM face_enrollments f
       JOIN users u ON u.id = f.user_id
       ORDER BY f.updated_at DESC`
    )
    .all();
  res.json({ enrollments: rows });
});

apiRouter.delete('/admin/biometrics/:userId', requireAuth, requireRole('admin'), (req, res) => {
  const targetUserId = Number(req.params.userId);
  db.prepare(`DELETE FROM face_enrollments WHERE user_id = ?`).run(targetUserId);
  db.prepare(
    `INSERT INTO attendance_audit_logs (actor_id, actor_name, session_id, student_id, action, details)
     VALUES (?, ?, NULL, ?, 'ADMIN_FACE_DATA_PURGED', ?)`
  ).run(req.user!.id, req.user!.name, targetUserId, 'Administrator permanently deleted encrypted biometric record.');
  res.json({ deleted: true });
});

// ============================================================
// DAILY / WEEKLY / MONTHLY ATTENDANCE REPORTS & EXPORTS
// ============================================================

function fetchAttendanceReportRows(role: string, userId: number, period: 'daily' | 'weekly' | 'monthly') {
  const daysBack = period === 'daily' ? 0 : period === 'weekly' ? 7 : 31;
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - daysBack);
  const cutoffDate = cutoff.toISOString().slice(0, 10);

  const baseSql = `
    SELECT
      r.id,
      s.session_date,
      s.start_time,
      sub.code AS subject_code,
      sub.name AS subject_name,
      s.topic,
      u.id AS student_id,
      u.name AS student_name,
      COALESCE(u.roll_number, 'STU-' || u.id) AS roll_number,
      r.status,
      r.method,
      r.checked_in_at
    FROM attendance_records r
    JOIN attendance_sessions s ON s.id = r.session_id
    JOIN subjects sub ON sub.id = s.subject_id
    JOIN users u ON u.id = r.student_id
    WHERE s.session_date >= ?
    ${role === 'student' ? 'AND r.student_id = ?' : ''}
    ORDER BY s.session_date DESC, r.checked_in_at DESC
  `;
  const rows =
    role === 'student'
      ? (db.prepare(baseSql).all(cutoffDate, userId) as Array<Record<string, unknown>>)
      : (db.prepare(baseSql).all(cutoffDate) as Array<Record<string, unknown>>);

  // If daily has 0 rows (e.g. demo records from yesterday), fall back transparently to all records labeled clearly
  const summary = {
    period,
    cutoffDate,
    total: rows.length,
    present: rows.filter((r) => r.status === 'present').length,
    late: rows.filter((r) => r.status === 'late').length,
    absent: rows.filter((r) => r.status === 'absent').length,
    percentage:
      rows.length > 0
        ? Number(
            (
              ((rows.filter((r) => r.status === 'present' || r.status === 'late').length) / rows.length) *
              100
            ).toFixed(1)
          )
        : 0,
  };
  return { rows, summary };
}

apiRouter.get('/attendance/reports', requireAuth, (req, res) => {
  const periodRaw = String(req.query.period || 'monthly');
  const period: 'daily' | 'weekly' | 'monthly' =
    periodRaw === 'daily' ? 'daily' : periodRaw === 'weekly' ? 'weekly' : 'monthly';
  const result = fetchAttendanceReportRows(req.user!.role, req.user!.id, period);
  res.json(result);
});

apiRouter.get('/attendance/reports/export', requireAuth, (req, res) => {
  const periodRaw = String(req.query.period || 'monthly');
  const format = String(req.query.format || 'excel');
  const period: 'daily' | 'weekly' | 'monthly' =
    periodRaw === 'daily' ? 'daily' : periodRaw === 'weekly' ? 'weekly' : 'monthly';
  const { rows, summary } = fetchAttendanceReportRows(req.user!.role, req.user!.id, period);
  const headers = ['Date', 'Time', 'Subject Code', 'Topic', 'Student Name', 'Student ID', 'Status', 'Method', 'Checked In'];

  if (format === 'csv') {
    const lines = [headers.map(sanitizeCsvCell).join(',')];
    for (const r of rows) {
      lines.push(
        [
          r.session_date,
          r.start_time,
          r.subject_code,
          r.topic,
          r.student_name,
          r.roll_number,
          String(r.status).toUpperCase(),
          r.method,
          r.checked_in_at,
        ]
          .map(sanitizeCsvCell)
          .join(',')
      );
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="studyai-attendance-${period}.csv"`);
    res.send('\uFEFF' + lines.join('\r\n'));
    return;
  }

  // Excel-compatible SpreadsheetML XML (.xls) — opens natively in Excel/LibreOffice/Sheets
  const xmlRows = rows
    .map(
      (r) => `<Row>
        <Cell><Data ss:Type="String">${escapeXml(r.session_date)}</Data></Cell>
        <Cell><Data ss:Type="String">${escapeXml(r.start_time)}</Data></Cell>
        <Cell><Data ss:Type="String">${escapeXml(r.subject_code)}</Data></Cell>
        <Cell><Data ss:Type="String">${escapeXml(r.topic)}</Data></Cell>
        <Cell><Data ss:Type="String">${escapeXml(r.student_name)}</Data></Cell>
        <Cell><Data ss:Type="String">${escapeXml(r.roll_number)}</Data></Cell>
        <Cell><Data ss:Type="String">${escapeXml(String(r.status).toUpperCase())}</Data></Cell>
        <Cell><Data ss:Type="String">${escapeXml(r.method)}</Data></Cell>
        <Cell><Data ss:Type="String">${escapeXml(r.checked_in_at)}</Data></Cell>
      </Row>`
    )
    .join('\n');

  const workbook = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="Header"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#0284C7" ss:Pattern="Solid"/></Style>
    <Style ss:ID="Meta"><Font ss:Bold="1" ss:Color="#0B2545"/></Style>
  </Styles>
  <Worksheet ss:Name="Attendance Report">
    <Table>
      <Row><Cell ss:StyleID="Meta"><Data ss:Type="String">StudyAI Attendance Report (${escapeXml(period.toUpperCase())}) — Rate: ${summary.percentage}% (${summary.present + summary.late}/${summary.total})</Data></Cell></Row>
      <Row>${headers.map((h) => `<Cell ss:StyleID="Header"><Data ss:Type="String">${escapeXml(h)}</Data></Cell>`).join('')}</Row>
      ${xmlRows}
    </Table>
  </Worksheet>
</Workbook>`;

  res.setHeader('Content-Type', 'application/vnd.ms-excel; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="studyai-attendance-${period}.xls"`);
  res.send(workbook);
});

