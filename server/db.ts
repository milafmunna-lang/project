import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword, generateDigitalIdHash } from './auth.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'studyai.sqlite');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS colleges (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      university TEXT NOT NULL,
      state TEXT NOT NULL,
      country TEXT NOT NULL DEFAULT 'India',
      code TEXT UNIQUE NOT NULL,
      status TEXT NOT NULL DEFAULT 'verified',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('student', 'faculty', 'admin')),
      avatar_url TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      college_id INTEGER REFERENCES colleges(id),
      department TEXT,
      branch TEXT,
      course TEXT,
      regulation TEXT,
      academic_year TEXT,
      semester INTEGER DEFAULT 1,
      roll_number TEXT,
      registration_number TEXT,
      admission_year INTEGER,
      official_email TEXT,
      verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('unverified', 'pending_verification', 'verified', 'demo')),
      digilocker_status TEXT NOT NULL DEFAULT 'skipped' CHECK (digilocker_status IN ('skipped', 'consent_pending', 'connected_sandbox')),
      digilocker_docs_json TEXT,
      digital_id_code TEXT,
      privacy_contact_visibility TEXT NOT NULL DEFAULT 'friends',
      privacy_allow_messages TEXT NOT NULL DEFAULT 'everyone',
      company_share_consent INTEGER NOT NULL DEFAULT 0,
      guardian_consent INTEGER NOT NULL DEFAULT 0,
      xp INTEGER NOT NULL DEFAULT 0,
      coins INTEGER NOT NULL DEFAULT 0,
      streak INTEGER NOT NULL DEFAULT 0,
      level INTEGER NOT NULL DEFAULT 1,
      bio TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS subjects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      department TEXT NOT NULL,
      semester INTEGER NOT NULL,
      credits INTEGER NOT NULL DEFAULT 4,
      faculty_id INTEGER REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS attendance_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      subject_id INTEGER NOT NULL REFERENCES subjects(id),
      faculty_id INTEGER NOT NULL REFERENCES users(id),
      topic TEXT NOT NULL,
      room TEXT NOT NULL,
      session_date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      verification_method TEXT NOT NULL DEFAULT 'rotating_qr',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS attendance_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL REFERENCES attendance_sessions(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'late')),
      method TEXT NOT NULL DEFAULT 'qr',
      checked_in_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(session_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS attendance_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id INTEGER REFERENCES users(id),
      actor_name TEXT NOT NULL,
      session_id INTEGER,
      student_id INTEGER,
      action TEXT NOT NULL,
      details TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS semester_results (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      semester INTEGER NOT NULL,
      subject_code TEXT NOT NULL,
      subject_name TEXT NOT NULL,
      internal_marks REAL NOT NULL DEFAULT 0,
      external_marks REAL NOT NULL DEFAULT 0,
      max_marks REAL NOT NULL DEFAULT 100,
      grade TEXT NOT NULL,
      grade_points REAL NOT NULL,
      credits INTEGER NOT NULL DEFAULT 4,
      pass_status TEXT NOT NULL CHECK (pass_status IN ('Pass', 'Fail', 'Pending')),
      source_type TEXT NOT NULL CHECK (source_type IN ('official_university', 'faculty_internal', 'student_entered', 'pending')),
      is_demo INTEGER NOT NULL DEFAULT 0,
      published_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(student_id, semester, subject_code)
    );

    CREATE TABLE IF NOT EXISTS assignment_marks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      subject_code TEXT NOT NULL,
      subject_name TEXT NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('assignment', 'internal_exam', 'quiz', 'lab', 'practical', 'project')),
      marks_obtained REAL NOT NULL,
      max_marks REAL NOT NULL,
      source_type TEXT NOT NULL DEFAULT 'faculty_internal',
      recorded_by INTEGER REFERENCES users(id),
      recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS teacher_feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL REFERENCES attendance_sessions(id) ON DELETE CASCADE,
      faculty_id INTEGER NOT NULL REFERENCES users(id),
      student_hash TEXT NOT NULL,
      teaching_quality INTEGER NOT NULL CHECK (teaching_quality BETWEEN 1 AND 5),
      clarity_rating INTEGER NOT NULL CHECK (clarity_rating BETWEEN 1 AND 5),
      understanding_rating INTEGER NOT NULL CHECK (understanding_rating BETWEEN 1 AND 5),
      interaction_rating INTEGER NOT NULL CHECK (interaction_rating BETWEEN 1 AND 5),
      suggestions TEXT,
      doubts_note TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(session_id, student_hash)
    );

    CREATE TABLE IF NOT EXISTS courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      duration_hours INTEGER NOT NULL,
      level_summary TEXT NOT NULL,
      mini_project TEXT NOT NULL,
      final_project TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS course_lessons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      level TEXT NOT NULL CHECK (level IN ('Beginner', 'Intermediate', 'Advanced')),
      title TEXT NOT NULL,
      notes TEXT NOT NULL,
      example_code TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'python',
      exercise_prompt TEXT NOT NULL,
      order_index INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS course_progress (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      lesson_id INTEGER NOT NULL REFERENCES course_lessons(id) ON DELETE CASCADE,
      completed_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, lesson_id)
    );

    CREATE TABLE IF NOT EXISTS quiz_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      subject TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('daily', 'weekly', 'monthly', 'coding', 'course')),
      score INTEGER NOT NULL,
      max_score INTEGER NOT NULL,
      xp_earned INTEGER NOT NULL,
      coins_earned INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS achievements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      badge_key TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      tier TEXT NOT NULL CHECK (tier IN ('gold', 'silver', 'bronze', 'violet')),
      awarded_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, badge_key)
    );

    CREATE TABLE IF NOT EXISTS friendships (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      requester_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK (status IN ('pending', 'accepted', 'rejected', 'blocked')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(requester_id, recipient_id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recipient_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      group_name TEXT,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS study_groups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      subject TEXT NOT NULL,
      description TEXT NOT NULL,
      creator_id INTEGER NOT NULL REFERENCES users(id),
      member_count INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS discussion_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      days_json TEXT NOT NULL,
      time_slot TEXT NOT NULL,
      updated_by INTEGER REFERENCES users(id),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS discussions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      schedule_day TEXT NOT NULL,
      body TEXT NOT NULL,
      author_id INTEGER NOT NULL REFERENCES users(id),
      status TEXT NOT NULL DEFAULT 'unresolved' CHECK (status IN ('resolved', 'unresolved')),
      ai_summary TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS discussion_replies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      discussion_id INTEGER NOT NULL REFERENCES discussions(id) ON DELETE CASCADE,
      author_id INTEGER NOT NULL REFERENCES users(id),
      body TEXT NOT NULL,
      is_faculty INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS discussion_polls (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      discussion_id INTEGER NOT NULL REFERENCES discussions(id) ON DELETE CASCADE,
      question TEXT NOT NULL,
      options_json TEXT NOT NULL,
      votes_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      tech_stack TEXT NOT NULL,
      leader_id INTEGER NOT NULL REFERENCES users(id),
      progress INTEGER NOT NULL DEFAULT 0,
      deadline TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS project_members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role_label TEXT NOT NULL DEFAULT 'Member',
      UNIQUE(project_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS project_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      assignee_id INTEGER REFERENCES users(id),
      deadline TEXT,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'done')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS doubts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES users(id),
      subject TEXT NOT NULL,
      topic TEXT,
      question TEXT NOT NULL,
      notes_excerpt TEXT,
      ai_explanation TEXT,
      faculty_response TEXT,
      faculty_id INTEGER REFERENCES users(id),
      status TEXT NOT NULL DEFAULT 'unresolved' CHECK (status IN ('resolved', 'unresolved')),
      shared_to_group INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high')),
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notification_preferences (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      attendance INTEGER NOT NULL DEFAULT 1,
      academics INTEGER NOT NULL DEFAULT 1,
      discussions INTEGER NOT NULL DEFAULT 1,
      community INTEGER NOT NULL DEFAULT 1,
      achievements INTEGER NOT NULL DEFAULT 1,
      industry INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS organizations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('company', 'university', 'institution')),
      sector TEXT NOT NULL,
      website TEXT,
      location TEXT NOT NULL,
      description TEXT NOT NULL,
      verification_status TEXT NOT NULL DEFAULT 'demo_sample' CHECK (verification_status IN ('verified', 'pending_verification', 'demo_sample')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS industry_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      organization_id INTEGER REFERENCES organizations(id),
      title TEXT NOT NULL,
      event_type TEXT NOT NULL CHECK (event_type IN ('hackathon', 'workshop', 'webinar', 'internship', 'placement', 'research', 'competition')),
      date_label TEXT NOT NULL,
      location TEXT NOT NULL,
      summary TEXT NOT NULL,
      eligibility TEXT NOT NULL,
      verification_status TEXT NOT NULL DEFAULT 'demo_sample',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      author_id INTEGER NOT NULL REFERENCES users(id),
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      audience TEXT NOT NULL DEFAULT 'all',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS moderation_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reporter_id INTEGER NOT NULL REFERENCES users(id),
      reported_user_id INTEGER REFERENCES users(id),
      context TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'resolved')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Online Video Classes & Virtual Classroom
    CREATE TABLE IF NOT EXISTS video_classes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      subject_id INTEGER REFERENCES subjects(id),
      subject_code TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      faculty_id INTEGER NOT NULL REFERENCES users(id),
      scheduled_date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      duration_min INTEGER NOT NULL DEFAULT 60,
      status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('live', 'scheduled', 'completed')),
      meeting_code TEXT NOT NULL,
      allow_chat INTEGER NOT NULL DEFAULT 1,
      recording_available INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS video_class_participants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      class_id INTEGER NOT NULL REFERENCES video_classes(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      joined_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(class_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS video_class_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      class_id INTEGER NOT NULL REFERENCES video_classes(id) ON DELETE CASCADE,
      sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      message TEXT NOT NULL,
      is_doubt INTEGER NOT NULL DEFAULT 0,
      is_resolved INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS video_recordings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      class_id INTEGER REFERENCES video_classes(id) ON DELETE SET NULL,
      subject_code TEXT NOT NULL,
      course_title TEXT NOT NULL,
      lecture_title TEXT NOT NULL,
      faculty_id INTEGER NOT NULL REFERENCES users(id),
      recorded_date TEXT NOT NULL,
      duration_min INTEGER NOT NULL DEFAULT 50,
      video_url TEXT,
      summary_notes TEXT NOT NULL,
      chapters_json TEXT NOT NULL,
      views_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Privacy-first AES-256-GCM encrypted face descriptors (zero raw photos stored)
    CREATE TABLE IF NOT EXISTS face_enrollments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      encrypted_descriptor TEXT NOT NULL,
      iv TEXT NOT NULL,
      auth_tag TEXT NOT NULL,
      descriptor_dim INTEGER NOT NULL DEFAULT 64,
      consent_given INTEGER NOT NULL DEFAULT 1,
      guardian_consent INTEGER NOT NULL DEFAULT 0,
      liveness_score REAL NOT NULL DEFAULT 0.9,
      enrolled_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Single-use SHA-256 hashed password reset tokens (never stores plaintext tokens)
    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_att_records_student ON attendance_records(student_id);
    CREATE INDEX IF NOT EXISTS idx_results_student ON semester_results(student_id, semester);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);
    CREATE INDEX IF NOT EXISTS idx_quiz_user ON quiz_attempts(user_id, category);
    CREATE INDEX IF NOT EXISTS idx_doubts_status ON doubts(status);
    CREATE INDEX IF NOT EXISTS idx_video_classes_status ON video_classes(status, scheduled_date);
    CREATE INDEX IF NOT EXISTS idx_video_chat_class ON video_class_messages(class_id);
    CREATE INDEX IF NOT EXISTS idx_pw_reset_user ON password_reset_tokens(user_id);
  `);

  // Safe non-destructive migration: add token_version column for session invalidation on password change/reset
  const userCols = db.prepare(`PRAGMA table_info(users)`).all() as Array<{ name: string }>;
  if (!userCols.some((c) => c.name === 'token_version')) {
    db.exec(`ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1;`);
  }

  // Safe case-insensitive unique index on email (only when no existing duplicates conflict)
  try {
    db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users(lower(email));`);
  } catch {
    // Keep existing data intact if legacy case-variant duplicates exist
  }

  const userCount = (db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number }).count;
  if (userCount === 0) {
    seedDatabase();
  }
  seedVirtualClassroomIfEmpty();
}

function seedVirtualClassroomIfEmpty(): void {
  const existingCount = (db.prepare('SELECT COUNT(*) AS count FROM video_classes').get() as { count: number }).count;
  if (existingCount > 0) return;

  const faculty = db
    .prepare(`SELECT id FROM users WHERE role = 'faculty' ORDER BY id ASC LIMIT 1`)
    .get() as { id: number } | undefined;
  const admin = db
    .prepare(`SELECT id FROM users WHERE role = 'admin' ORDER BY id ASC LIMIT 1`)
    .get() as { id: number } | undefined;
  const hostId = faculty?.id ?? admin?.id;
  if (!hostId) return;

  const student = db
    .prepare(`SELECT id FROM users WHERE role = 'student' ORDER BY id ASC LIMIT 1`)
    .get() as { id: number } | undefined;
  const subjRows = db.prepare(`SELECT id, code, name FROM subjects ORDER BY code`).all() as Array<{
    id: number;
    code: string;
    name: string;
  }>;
  const findSubj = (prefix: string) => subjRows.find((s) => s.code.startsWith(prefix)) ?? subjRows[0];

  const today = new Date().toISOString().slice(0, 10);
  const plusDays = (n: number) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return d.toISOString().slice(0, 10);
  };

  const insertClass = db.prepare(`
    INSERT INTO video_classes
      (subject_id, subject_code, title, description, faculty_id, scheduled_date, start_time, duration_min, status, meeting_code, allow_chat, recording_available)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);

  const s1 = findSubj('CS401');
  const s2 = findSubj('CS402');
  const s3 = findSubj('CS403');
  const s4 = findSubj('CS404');

  const cLiveId = Number(
    insertClass.run(
      s1?.id ?? null,
      s1?.code || 'CS401',
      'Neural Networks & Backpropagation — Live Interactive Lab',
      'Walkthrough of gradient flow, chain rule intuition, screen-shared PyTorch implementation, and live doubt clearing.',
      hostId,
      today,
      '10:30',
      60,
      'live',
      'ICE-AI-401',
      0
    ).lastInsertRowid
  );
  insertClass.run(
    s2?.id ?? null,
    s2?.code || 'CS402',
    'Database Indexing, B+ Trees & Query Optimization',
    'Comparing sequential scans vs clustered B+ tree indexes with live execution plan analysis.',
    hostId,
    plusDays(1),
    '14:00',
    55,
    'scheduled',
    'ICE-DB-402',
    0
  );
  insertClass.run(
    s3?.id ?? null,
    s3?.code || 'CS403',
    'Dynamic Programming Patterns & Memoization Workshop',
    'Solving knapsack, LCS, and state-transition problems step by step with student participation.',
    hostId,
    plusDays(2),
    '11:00',
    75,
    'scheduled',
    'ICE-DS-403',
    0
  );
  const cDoneId = Number(
    insertClass.run(
      s4?.id ?? null,
      s4?.code || 'CS404',
      'Operating Systems: Virtual Memory & Page Replacement',
      'Deep dive into TLBs, paging hardware, LRU vs FIFO replacement policies, and thrashing prevention.',
      hostId,
      plusDays(-2),
      '09:30',
      50,
      'completed',
      'ICE-OS-404',
      1
    ).lastInsertRowid
  );

  // Sample live chat messages
  const insertMsg = db.prepare(`
    INSERT INTO video_class_messages (class_id, sender_id, message, is_doubt, is_resolved) VALUES (?, ?, ?, ?, ?)
  `);
  insertMsg.run(
    cLiveId,
    hostId,
    'Welcome everyone! I will begin screen sharing the gradient descent notebook in a moment. Drop any doubts using the Doubt toggle.',
    0,
    0
  );
  if (student) {
    insertMsg.run(
      cLiveId,
      student.id,
      'Could you briefly explain why vanishing gradients happen with sigmoid activations compared to ReLU?',
      1,
      0
    );
  }

  // Recorded lecture library (course-wise, zero external 404 assets)
  const insertRec = db.prepare(`
    INSERT INTO video_recordings
      (class_id, subject_code, course_title, lecture_title, faculty_id, recorded_date, duration_min, video_url, summary_notes, chapters_json, views_count)
    VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)
  `);
  insertRec.run(
    cDoneId,
    s4?.code || 'CS404',
    'Operating Systems',
    'Virtual Memory, Paging & Page Replacement Policies',
    hostId,
    plusDays(-2),
    50,
    'Covers logical-to-physical address translation, TLB hit ratio calculations, FIFO vs LRU vs Optimal page replacement, and Belady\'s anomaly intuition.',
    JSON.stringify([
      { time: '00:00', title: 'Why Virtual Memory Matters' },
      { time: '12:15', title: 'Page Tables & TLB Lookup' },
      { time: '28:40', title: 'LRU vs FIFO Walkthrough' },
      { time: '41:10', title: 'Thrashing & Working Set Model' },
    ]),
    42
  );
  insertRec.run(
    null,
    s2?.code || 'CS402',
    'Database Management Systems',
    'Normalization from 1NF to BCNF with Real Schemas',
    hostId,
    plusDays(-5),
    46,
    'Step-by-step decomposition of denormalized university tables into Third Normal Form and Boyce-Codd Normal Form while preserving lossless joins.',
    JSON.stringify([
      { time: '00:00', title: 'Functional Dependencies Review' },
      { time: '14:00', title: 'Eliminating Partial Dependencies (2NF)' },
      { time: '26:30', title: 'Transitive Dependencies (3NF)' },
      { time: '37:00', title: 'BCNF Edge Cases & Q&A' },
    ]),
    68
  );
  insertRec.run(
    null,
    s1?.code || 'CS401',
    'Artificial Intelligence',
    'Gradient Descent, Learning Rate Schedules & Regularization',
    hostId,
    plusDays(-7),
    58,
    'Visual explanation of batch, mini-batch, and stochastic gradient descent, cosine annealing, and how L1/L2 penalties prevent overfitting.',
    JSON.stringify([
      { time: '00:00', title: 'Loss Landscape Intuition' },
      { time: '16:20', title: 'SGD vs Adam Optimizer' },
      { time: '34:45', title: 'L1 vs L2 Regularization Geometry' },
      { time: '48:10', title: 'Live Coding Checkpoint' },
    ]),
    91
  );
  insertRec.run(
    null,
    s3?.code || 'CS403',
    'Data Structures & Algorithms',
    'Graph Traversals: BFS, DFS & Shortest Paths (Dijkstra)',
    hostId,
    plusDays(-10),
    62,
    'Adjacency list vs matrix tradeoffs, iterative and recursive DFS, BFS shortest hops, and priority-queue implementation of Dijkstra\'s algorithm.',
    JSON.stringify([
      { time: '00:00', title: 'Graph Representations' },
      { time: '15:10', title: 'BFS Queue Pattern' },
      { time: '32:00', title: 'DFS Cycle Detection' },
      { time: '45:30', title: 'Dijkstra Priority Queue Trace' },
    ]),
    114
  );
}

function seedDatabase(): void {
  const randomDemoPass = hashPassword(`demo-disabled-${Date.now()}-${Math.random()}`);

  // Colleges / Universities
  const insertCollege = db.prepare(
    `INSERT INTO colleges (name, university, state, country, code, status) VALUES (?, ?, ?, ?, ?, ?)`
  );
  const c1 = Number(
    insertCollege.run(
      'StudyAI Institute of Technology',
      'National Digital Technical University',
      'Telangana',
      'India',
      'SIT-HYD',
      'verified'
    ).lastInsertRowid
  );
  insertCollege.run(
    'Deccan College of Computer Engineering',
    'Telangana State Technological University',
    'Telangana',
    'India',
    'DCCE-02',
    'verified'
  );
  insertCollege.run(
    'Sahyadri School of AI & Data Science',
    'Visvesvaraya Technical University',
    'Karnataka',
    'India',
    'SSAI-KA',
    'verified'
  );
  insertCollege.run(
    'Coastal Institute of Emerging Tech',
    'Andhra University Affiliated',
    'Andhra Pradesh',
    'India',
    'CIET-AP',
    'verified'
  );

  // Users (Admin renamed to MSR INFINITY, Faculty Dr. Kavita Menon, Demo Students including requested names)
  const insertUser = db.prepare(`
    INSERT INTO users (
      email, name, password_hash, role, avatar_url, is_demo, college_id,
      department, branch, course, regulation, academic_year, semester,
      roll_number, registration_number, admission_year, official_email,
      verification_status, digilocker_status, xp, coins, streak, level, bio
    ) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const adminId = Number(
    insertUser.run(
      'msr.infinity@studyai.edu',
      'MSR INFINITY',
      randomDemoPass,
      'admin',
      '/src/assets/images/avatar_admin_msr_1797863800398.jpg',
      c1,
      'Administration',
      'Campus Governance',
      'Institutional Leadership',
      'R22',
      '2026-27',
      1,
      'ADM-001',
      'REG-ADM-001',
      2022,
      'msr.infinity@studyai.edu',
      'demo',
      'skipped',
      0,
      0,
      0,
      1,
      'Institutional Administrator managing StudyAI Smart Campus analytics, governance, and verification workflows (DEMO).'
    ).lastInsertRowid
  );

  const facultyId = Number(
    insertUser.run(
      'kavita.menon@studyai.edu',
      'Dr. Kavita Menon',
      randomDemoPass,
      'faculty',
      '/src/assets/images/avatar_faculty_kavita_1797863800840.jpg',
      c1,
      'Computer Science & Engineering',
      'Artificial Intelligence',
      'Faculty',
      'R22',
      '2026-27',
      4,
      'FAC-CSE-14',
      'REG-FAC-014',
      2018,
      'kavita.menon@studyai.edu',
      'demo',
      'skipped',
      0,
      0,
      0,
      1,
      'Professor of Data Structures, Machine Learning & Intelligent Systems. Demo faculty profile.'
    ).lastInsertRowid
  );

  const studentDefs = [
    {
      email: 'muwazz@studyai.edu',
      name: 'Muwazz',
      avatar: null,
      roll: '23CS101',
      reg: 'REG23-101',
      sem: 4,
      year: '2nd Year',
      branch: 'CSE - Data Science',
      xp: 2710,
      coins: 890,
      streak: 11,
      level: 7,
      bio: 'Full-stack engineer focused on Python backends and distributed databases (Demo profile).',
      digilocker: 'skipped',
    },
    {
      email: 'siva.pavan@studyai.edu',
      name: 'Siva Sanjay Pavan',
      avatar: null,
      roll: '23CS103',
      reg: 'REG23-103',
      sem: 4,
      year: '2nd Year',
      branch: 'CSE - Core',
      xp: 2590,
      coins: 820,
      streak: 9,
      level: 7,
      bio: 'Competitive coder specializing in DSA, C++, and graph algorithms (Demo profile).',
      digilocker: 'skipped',
    },
    {
      email: 'milaf@studyai.edu',
      name: 'Milaf',
      avatar: null,
      roll: '23CS104',
      reg: 'REG23-104',
      sem: 4,
      year: '2nd Year',
      branch: 'CSE - AI & ML',
      xp: 2950,
      coins: 1080,
      streak: 18,
      level: 9,
      bio: 'Exploring deep learning, smart campus architecture, and modern web platforms (Demo profile).',
      digilocker: 'connected_sandbox',
    },
    {
      email: 'siddartha@studyai.edu',
      name: 'Siddartha',
      avatar: null,
      roll: '23CS105',
      reg: 'REG23-105',
      sem: 4,
      year: '2nd Year',
      branch: 'CSE - Cybersecurity',
      xp: 2380,
      coins: 710,
      streak: 7,
      level: 6,
      bio: 'Network security learner and IoT systems enthusiast (Demo profile).',
      digilocker: 'skipped',
    },
    {
      email: 'rohith@studyai.edu',
      name: 'Rohith',
      avatar: null,
      roll: '23CS106',
      reg: 'REG23-106',
      sem: 4,
      year: '2nd Year',
      branch: 'CSE - Web & Cloud',
      xp: 2290,
      coins: 680,
      streak: 6,
      level: 6,
      bio: 'React, TypeScript, and cloud-native developer (Demo profile).',
      digilocker: 'skipped',
    },
  ];

  const studentIds: number[] = [];
  for (const s of studentDefs) {
    const id = Number(
      insertUser.run(
        s.email,
        s.name,
        randomDemoPass,
        'student',
        s.avatar,
        c1,
        'Computer Science & Engineering',
        s.branch,
        'B.Tech CSE',
        'R22',
        s.year,
        s.sem,
        s.roll,
        s.reg,
        2023,
        s.email,
        'demo',
        s.digilocker,
        s.xp,
        s.coins,
        s.streak,
        s.level,
        s.bio
      ).lastInsertRowid
    );
    const code = generateDigitalIdHash(id, s.roll);
    db.prepare('UPDATE users SET digital_id_code = ? WHERE id = ?').run(code, id);
    db.prepare('INSERT OR IGNORE INTO notification_preferences (user_id) VALUES (?)').run(id);
    studentIds.push(id);
  }
  db.prepare('UPDATE users SET digital_id_code = ? WHERE id = ?').run(
    generateDigitalIdHash(adminId, 'ADM-001'),
    adminId
  );
  db.prepare('UPDATE users SET digital_id_code = ? WHERE id = ?').run(
    generateDigitalIdHash(facultyId, 'FAC-CSE-14'),
    facultyId
  );
  db.prepare('INSERT OR IGNORE INTO notification_preferences (user_id) VALUES (?)').run(adminId);
  db.prepare('INSERT OR IGNORE INTO notification_preferences (user_id) VALUES (?)').run(facultyId);

  const [muwazzId, sivaId, milafId, siddarthaId, rohithId] = studentIds;

  // Subjects
  const insertSubj = db.prepare(
    `INSERT INTO subjects (code, name, department, semester, credits, faculty_id) VALUES (?, ?, ?, ?, ?, ?)`
  );
  const subjRows = [
    ['CS401', 'Data Structures & Algorithms', 'CSE', 4, 4],
    ['CS402', 'Database Management Systems', 'CSE', 4, 4],
    ['CS403', 'Operating Systems', 'CSE', 4, 3],
    ['CS404', 'Machine Learning Foundations', 'CSE', 4, 4],
    ['CS405', 'Computer Networks', 'CSE', 4, 3],
  ] as const;
  const subjectIds: number[] = [];
  for (const [code, name, dept, sem, credits] of subjRows) {
    subjectIds.push(Number(insertSubj.run(code, name, dept, sem, credits, facultyId).lastInsertRowid));
  }

  // Attendance sessions (past & active live session today)
  const insertSess = db.prepare(`
    INSERT INTO attendance_sessions (subject_id, faculty_id, topic, room, session_date, start_time, is_active)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const today = new Date().toISOString().slice(0, 10);
  const sessDefs = [
    { sid: subjectIds[0], topic: 'Dynamic Programming & Memoization', room: 'Lab A-204', date: '2026-12-14', time: '09:30', active: 0 },
    { sid: subjectIds[1], topic: 'Normalization & BCNF Decomposition', room: 'Hall B-102', date: '2026-12-15', time: '11:00', active: 0 },
    { sid: subjectIds[2], topic: 'Deadlock Avoidance & Banker Algorithm', room: 'Room C-301', date: '2026-12-16', time: '10:00', active: 0 },
    { sid: subjectIds[3], topic: 'Gradient Descent & Regularization', room: 'AI Lab 401', date: '2026-12-17', time: '14:00', active: 0 },
    { sid: subjectIds[4], topic: 'TCP Congestion Control', room: 'Hall B-105', date: '2026-12-18', time: '09:30', active: 0 },
    { sid: subjectIds[0], topic: 'Graph Shortest Paths (Dijkstra)', room: 'Lab A-204', date: '2026-12-19', time: '11:00', active: 0 },
    { sid: subjectIds[3], topic: 'Neural Network Backpropagation Live Lab', room: 'AI Lab 401', date: today, time: '10:30', active: 1 },
  ];
  const sessionIds: number[] = [];
  for (const s of sessDefs) {
    sessionIds.push(
      Number(insertSess.run(s.sid, facultyId, s.topic, s.room, s.date, s.time, s.active).lastInsertRowid)
    );
  }

  // Attendance records for past 6 sessions (leave live session open for QR check-in demo!)
  const insertAtt = db.prepare(`
    INSERT INTO attendance_records (session_id, student_id, status, method) VALUES (?, ?, ?, ?)
  `);
  const patterns: Array<Array<'present' | 'absent' | 'late'>> = [
    ['present', 'present', 'absent', 'present', 'present', 'present'], // Muwazz
    ['present', 'late', 'present', 'absent', 'present', 'present'], // Siva Sanjay Pavan
    ['present', 'present', 'present', 'present', 'present', 'present'], // Milaf
    ['absent', 'present', 'absent', 'present', 'present', 'absent'], // Siddartha (shortage!)
    ['present', 'absent', 'present', 'late', 'present', 'present'], // Rohith
  ];
  studentIds.forEach((stuId, idx) => {
    patterns[idx].forEach((status, sIdx) => {
      insertAtt.run(sessionIds[sIdx], stuId, status, 'qr');
    });
  });

  db.prepare(`
    INSERT INTO attendance_audit_logs (actor_id, actor_name, session_id, student_id, action, details)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    facultyId,
    'Dr. Kavita Menon',
    sessionIds[6],
    null,
    'SESSION_CREATED',
    'Opened live QR-verified attendance session: Neural Network Backpropagation Live Lab (DEMO DATA)'
  );

  // Semester results (Sem 1–4 clearly marked as demo official/internal records)
  const insertResult = db.prepare(`
    INSERT INTO semester_results (
      student_id, semester, subject_code, subject_name, internal_marks, external_marks,
      max_marks, grade, grade_points, credits, pass_status, source_type, is_demo
    ) VALUES (?, ?, ?, ?, ?, ?, 100, ?, ?, ?, 'Pass', ?, 1)
  `);
  const semTemplates = [
    { sem: 1, code: 'CS101', name: 'Problem Solving with C', intM: 28, extM: 61, grade: 'A+', gp: 9, credits: 4, src: 'official_university' },
    { sem: 1, code: 'MA101', name: 'Linear Algebra & Calculus', intM: 27, extM: 58, grade: 'A', gp: 8, credits: 4, src: 'official_university' },
    { sem: 1, code: 'PH101', name: 'Applied Physics for CS', intM: 26, extM: 59, grade: 'A', gp: 8, credits: 3, src: 'official_university' },
    { sem: 2, code: 'CS201', name: 'Object-Oriented Programming (Java)', intM: 29, extM: 64, grade: 'O', gp: 10, credits: 4, src: 'official_university' },
    { sem: 2, code: 'CS202', name: 'Discrete Mathematics', intM: 26, extM: 60, grade: 'A+', gp: 9, credits: 4, src: 'official_university' },
    { sem: 2, code: 'EC201', name: 'Digital Logic Design', intM: 25, extM: 57, grade: 'A', gp: 8, credits: 3, src: 'official_university' },
    { sem: 3, code: 'CS301', name: 'Design & Analysis of Algorithms', intM: 28, extM: 63, grade: 'O', gp: 10, credits: 4, src: 'official_university' },
    { sem: 3, code: 'CS302', name: 'Python for AI & Data Science', intM: 29, extM: 66, grade: 'O', gp: 10, credits: 4, src: 'official_university' },
    { sem: 3, code: 'CS303', name: 'Computer Organization', intM: 27, extM: 56, grade: 'A', gp: 8, credits: 3, src: 'official_university' },
    { sem: 4, code: 'CS401', name: 'Data Structures & Algorithms', intM: 28, extM: 0, grade: 'IP', gp: 9, credits: 4, src: 'faculty_internal' },
    { sem: 4, code: 'CS402', name: 'Database Management Systems', intM: 27, extM: 0, grade: 'IP', gp: 8.5, credits: 4, src: 'faculty_internal' },
    { sem: 4, code: 'CS404', name: 'Machine Learning Foundations', intM: 29, extM: 0, grade: 'IP', gp: 9.5, credits: 4, src: 'faculty_internal' },
  ];
  studentIds.forEach((stuId, idx) => {
    const offset = idx === 3 ? 2 : idx === 0 ? 1 : idx === 1 ? 0 : idx === 2 ? -1 : -2;
    for (const r of semTemplates) {
      const iMarks = Math.min(30, Math.max(18, r.intM + offset));
      const eMarks = r.src === 'faculty_internal' ? 0 : Math.min(70, Math.max(40, r.extM + offset * 2));
      const total = iMarks + eMarks;
      let grade = 'Pending';
      let gp = r.gp;
      if (r.src === 'official_university') {
        if (total >= 90) { grade = 'O'; gp = 10; }
        else if (total >= 80) { grade = 'A+'; gp = 9; }
        else if (total >= 70) { grade = 'A'; gp = 8; }
        else { grade = 'B+'; gp = 7; }
      }
      insertResult.run(stuId, r.sem, r.code, r.name, iMarks, eMarks, grade, gp, r.credits, r.src);
    }
  });

  // Assignment & internal marks
  const insertAsgn = db.prepare(`
    INSERT INTO assignment_marks (student_id, subject_code, subject_name, title, category, marks_obtained, max_marks, source_type, recorded_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'faculty_internal', ?)
  `);
  studentIds.forEach((stuId, idx) => {
    insertAsgn.run(stuId, 'CS401', 'Data Structures & Algorithms', 'Graph Shortest Path Lab', 'lab', Math.min(20, 17 + (idx % 4)), 20, facultyId);
    insertAsgn.run(stuId, 'CS402', 'Database Management Systems', 'Mid-Semester Internal Exam', 'internal_exam', Math.min(30, 24 + (idx % 6)), 30, facultyId);
    insertAsgn.run(stuId, 'CS404', 'Machine Learning Foundations', 'Linear Regression Notebook', 'assignment', Math.min(10, 8 + (idx % 3)), 10, facultyId);
    insertAsgn.run(stuId, 'CS404', 'Machine Learning Foundations', 'Weekly ML Quiz 04', 'quiz', Math.min(10, 7 + (idx % 4)), 10, facultyId);
  });

  // Quiz attempts powering leaderboard calculations
  const insertQuiz = db.prepare(`
    INSERT INTO quiz_attempts (user_id, subject, category, score, max_score, xp_earned, coins_earned)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const quizData = [
    [milafId, 'Machine Learning', 'daily', 100, 100, 200, 80],
    [milafId, 'Python', 'coding', 98, 100, 220, 95],
    [muwazzId, 'DBMS', 'daily', 91, 100, 175, 65],
    [muwazzId, 'Python', 'coding', 93, 100, 190, 72],
    [sivaId, 'DSA', 'coding', 96, 100, 210, 85],
    [sivaId, 'C++', 'weekly', 88, 100, 165, 60],
    [siddarthaId, 'Computer Networks', 'daily', 86, 100, 160, 55],
    [rohithId, 'Web Development', 'monthly', 89, 100, 170, 58],
  ] as const;
  for (const q of quizData) {
    insertQuiz.run(...q);
  }

  // Achievements
  const insertBadge = db.prepare(`
    INSERT INTO achievements (user_id, badge_key, title, description, tier) VALUES (?, ?, ?, ?, ?)
  `);
  insertBadge.run(milafId, 'top_rank', 'Campus Trailblazer', 'Ranked #1 in the Smart Campus XP standings (DEMO).', 'gold');
  insertBadge.run(muwazzId, 'db_architect', 'SQL Explorer', 'Completed relational modeling exercises.', 'silver');
  insertBadge.run(sivaId, 'algo_ace', 'Algorithm Tactician', 'Top coding challenge accuracy in DSA.', 'bronze');

  // Teacher feedback (anonymized)
  const insertFb = db.prepare(`
    INSERT INTO teacher_feedback (session_id, faculty_id, student_hash, teaching_quality, clarity_rating, understanding_rating, interaction_rating, suggestions, doubts_note)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertFb.run(sessionIds[0], facultyId, 'anon_seed_1', 5, 5, 4, 5, 'More live walkthroughs on recursion tree pruning would help.', 'Space optimization in bottom-up DP.');
  insertFb.run(sessionIds[1], facultyId, 'anon_seed_2', 4, 4, 4, 5, 'Share SQL schema diagrams before the lab session.', null);
  insertFb.run(sessionIds[3], facultyId, 'anon_seed_3', 5, 5, 5, 4, 'Great intuition on learning rate decay.', 'Exploding gradients in deep networks.');

  // All 16 Programming & Technology Academy courses
  const courseCatalog = [
    ['python', 'Python', 'Programming', 'Clean syntax, automation, data analysis, and AI foundations.', 24, 'Beginner to Advanced', 'CLI Expense Tracker with JSON persistence', 'Smart Study Planner API with analytics'],
    ['java', 'Java', 'Programming', 'Object-oriented engineering, collections, concurrency, and enterprise apps.', 28, 'Beginner to Advanced', 'Library Book Lending System', 'Multi-threaded Campus Booking Engine'],
    ['c-programming', 'C Programming', 'Programming', 'Pointers, memory layout, structs, and systems fundamentals.', 22, 'Beginner to Advanced', 'Student Gradebook using File I/O', 'Custom Memory Allocator Simulator'],
    ['cpp', 'C++', 'Programming', 'Modern C++20, STL containers, templates, and high-performance problem solving.', 26, 'Beginner to Advanced', 'Generic Matrix Calculator', 'Shortest Path Routing Engine'],
    ['dsa', 'Data Structures & Algorithms', 'Core CS', 'Arrays, trees, graphs, dynamic programming, and complexity analysis.', 36, 'Beginner to Advanced', 'LRU Cache Implementation', 'Campus Navigation Graph Optimizer'],
    ['html', 'HTML5', 'Web Development', 'Semantic markup, forms, accessibility, and document structure.', 12, 'Beginner to Advanced', 'Accessible Course Catalog Page', 'Multi-page Campus Portal Structure'],
    ['css', 'CSS3', 'Web Development', 'Flexbox, Grid, responsive design systems, and fluid animations.', 16, 'Beginner to Advanced', 'Responsive Dashboard Layout', 'Accessible Dark/Light Theme System'],
    ['javascript', 'JavaScript', 'Web Development', 'Modern ES2024, async/await, DOM APIs, and interactive frontends.', 26, 'Beginner to Advanced', 'Interactive Flashcard Deck', 'Real-time Quiz & Timer Application'],
    ['sql', 'SQL', 'Data & Systems', 'Relational queries, joins, indexing, transactions, and query optimization.', 20, 'Beginner to Advanced', 'Attendance Report SQL Queries', 'University Transcript Relational Schema'],
    ['artificial-intelligence', 'Artificial Intelligence', 'AI & Data', 'Search, heuristics, knowledge representation, and modern foundation models.', 30, 'Beginner to Advanced', 'Minimax Tic-Tac-Toe Agent', 'Campus FAQ Retrieval Assistant'],
    ['machine-learning', 'Machine Learning', 'AI & Data', 'Supervised/unsupervised learning, evaluation metrics, and model pipelines.', 32, 'Beginner to Advanced', 'Exam Score Predictor Pipeline', 'Student Dropout Risk Classifier'],
    ['deep-learning', 'Deep Learning', 'AI & Data', 'Neural networks, CNNs, transformers, regularization, and training workflows.', 34, 'Beginner to Advanced', 'Digit Classifier Notebook', 'Lightweight Document Summarizer'],
    ['web-development', 'Web Development', 'Web Development', 'End-to-end architecture combining REST APIs, auth, and responsive UI.', 38, 'Beginner to Advanced', 'Full-Stack Notes App', 'Campus Event Registration Platform'],
    ['dbms', 'Database Management Systems', 'Core CS', 'ER modeling, normalization, ACID transactions, and recovery.', 22, 'Beginner to Advanced', 'Campus Library ER Diagram', 'ACID Transaction Simulator'],
    ['operating-systems', 'Operating Systems', 'Core CS', 'Processes, threads, CPU scheduling, deadlocks, and virtual memory.', 24, 'Beginner to Advanced', 'Round-Robin Scheduler Visualizer', 'Page Replacement Policy Benchmark'],
    ['computer-networks', 'Computer Networks', 'Core CS', 'OSI/TCP-IP stack, routing, HTTP/TLS, DNS, and socket programming.', 24, 'Beginner to Advanced', 'HTTP Header Inspector', 'Peer Chat Protocol Design'],
  ] as const;

  const insertCourse = db.prepare(`
    INSERT INTO courses (slug, title, category, description, duration_hours, level_summary, mini_project, final_project)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertLesson = db.prepare(`
    INSERT INTO course_lessons (course_id, level, title, notes, example_code, language, exercise_prompt, order_index)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const [slug, title, category, description, duration, levelSum, mini, finalP] of courseCatalog) {
    const cid = Number(insertCourse.run(slug, title, category, description, duration, levelSum, mini, finalP).lastInsertRowid);
    const lang = slug === 'sql' || slug === 'dbms' ? 'sql' : slug === 'javascript' || slug === 'web-development' || slug === 'html' || slug === 'css' ? 'javascript' : 'python';

    insertLesson.run(
      cid,
      'Beginner',
      `Core Foundations of ${title}`,
      `${title} builds essential engineering fluency. Focus on clear problem decomposition, readable syntax, and verifying assumptions with small test cases before scaling up.`,
      lang === 'javascript'
        ? `// ${title}: Beginner example\nconst topics = ["syntax", "logic", "testing"];\nconst summary = topics.map((t, i) => \`\${i + 1}. \${t}\`);\nconsole.log(summary.join(" | "));`
        : lang === 'sql'
          ? `-- ${title}: Beginner example\nSELECT subject_code, name, credits\nFROM subjects\nWHERE semester = 4\nORDER BY credits DESC;`
          : `# ${title}: Beginner example\nscores = [88, 92, 95, 84]\naverage = sum(scores) / len(scores)\nprint(f"Average score: {average:.1f}%")`,
      lang,
      `Write a concise snippet demonstrating the core syntax of ${title} and explain the output in two sentences.`,
      1
    );
    insertLesson.run(
      cid,
      'Intermediate',
      `Applied Patterns & Problem Solving in ${title}`,
      `Move beyond basics by structuring reusable modules, handling edge cases cleanly, and analyzing performance trade-offs across realistic campus workflows.`,
      lang === 'javascript'
        ? `// ${title}: Intermediate pattern\nfunction calcAttendance(attended, total) {\n  if (total <= 0) return 0;\n  return Number(((attended / total) * 100).toFixed(1));\n}\nconsole.log(calcAttendance(18, 20) + "%");`
        : lang === 'sql'
          ? `-- ${title}: Aggregation pattern\nSELECT status, COUNT(*) AS total\nFROM attendance_records\nGROUP BY status;`
          : `# ${title}: Intermediate pattern\ndef attendance_pct(attended, total):\n    return round((attended / total) * 100, 1) if total else 0.0\n\nprint(f"Attendance: {attendance_pct(18, 20)}%")`,
      lang,
      `Refactor the example to handle invalid or empty input gracefully and add a brief test case.`,
      2
    );
    insertLesson.run(
      cid,
      'Advanced',
      `Architecture, Scaling & Optimization for ${title}`,
      `Production systems require security, observability, and predictable latency. Evaluate bottlenecks, design modular abstractions, and document failure recovery.`,
      lang === 'javascript'
        ? `// ${title}: Memoized lookup\nconst cache = new Map();\nfunction fib(n) {\n  if (n <= 1) return n;\n  if (cache.has(n)) return cache.get(n);\n  const res = fib(n - 1) + fib(n - 2);\n  cache.set(n, res);\n  return res;\n}\nconsole.log("fib(10) =", fib(10));`
        : lang === 'sql'
          ? `-- ${title}: Indexed analytical query\nSELECT s.name, ROUND(AVG(r.grade_points), 2) AS cgpa\nFROM users s\nJOIN semester_results r ON r.student_id = s.id\nGROUP BY s.id\nORDER BY cgpa DESC;`
          : `# ${title}: Memoized recursion\nfrom functools import lru_cache\n\n@lru_cache(maxsize=None)\ndef fib(n):\n    return n if n <= 1 else fib(n - 1) + fib(n - 2)\n\nprint("fib(12) =", fib(12))`,
      lang,
      `Describe one real-world bottleneck in ${title} and propose an optimization strategy.`,
      3
    );
  }

  // Friendships & community
  const insertFriend = db.prepare(`
    INSERT INTO friendships (requester_id, recipient_id, status) VALUES (?, ?, ?)
  `);
  insertFriend.run(milafId, muwazzId, 'accepted');
  insertFriend.run(milafId, sivaId, 'accepted');
  insertFriend.run(muwazzId, sivaId, 'accepted');
  insertFriend.run(rohithId, milafId, 'pending');

  const insertGroup = db.prepare(`
    INSERT INTO study_groups (name, subject, description, creator_id, member_count) VALUES (?, ?, ?, ?, ?)
  `);
  insertGroup.run('ML & Neural Nets Guild', 'Machine Learning', 'Weekly paper reviews, gradient descent derivations, and quiz prep (DEMO).', milafId, 4);
  insertGroup.run('DSA Contest Prep', 'Data Structures & Algorithms', 'Daily graph, tree, and dynamic programming practice sessions (DEMO).', sivaId, 5);

  const insertMsg = db.prepare(`
    INSERT INTO messages (sender_id, recipient_id, group_name, body) VALUES (?, ?, ?, ?)
  `);
  insertMsg.run(muwazzId, milafId, null, 'Hey Milaf! Did you try the new rotating QR check-in for today\'s AI Lab?');
  insertMsg.run(milafId, muwazzId, null, 'Yes, working smoothly! Want to review our project tasks before Wednesday\'s discussion?');
  insertMsg.run(sivaId, null, 'ML & Neural Nets Guild', 'I uploaded clean revision notes for BCNF normalization in our study folder.');

  // 3-Day Group Discussions
  db.prepare(`
    INSERT INTO discussion_settings (id, days_json, time_slot, updated_by)
    VALUES (1, ?, ?, ?)
  `).run(JSON.stringify(['Monday', 'Wednesday', 'Friday']), '17:00 - 18:15 IST', adminId);

  const insertDisc = db.prepare(`
    INSERT INTO discussions (title, category, schedule_day, body, author_id, status)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const d1 = Number(
    insertDisc.run(
      'Clarification on Dynamic Programming Time Complexity',
      'Academic doubts',
      'Monday',
      'When converting top-down memoization to bottom-up tabulation, how do we verify whether space optimization is always safe?',
      sivaId,
      'unresolved'
    ).lastInsertRowid
  );
  const d2 = Number(
    insertDisc.run(
      'Wi-Fi Coverage Upgrade in Block C Study Halls',
      'College maintenance',
      'Wednesday',
      'Several students noted packet drops on the 3rd floor during afternoon coding labs. Collecting feedback for the administration.',
      muwazzId,
      'unresolved'
    ).lastInsertRowid
  );
  const d3 = Number(
    insertDisc.run(
      'Choosing Safe Tech Stacks for Final-Year AI Projects',
      'AI and technology',
      'Friday',
      'Let us compare modular FastAPI/Express APIs with SQLite/PostgreSQL and structured Gemini workflows.',
      milafId,
      'resolved'
    ).lastInsertRowid
  );

  db.prepare(`
    INSERT INTO discussion_replies (discussion_id, author_id, body, is_faculty) VALUES (?, ?, ?, ?)
  `).run(d1, facultyId, 'Check the recurrence dependency window: if row i only depends on row i-1, you can compress memory from O(N*M) to O(M).', 1);
  db.prepare(`
    INSERT INTO discussion_replies (discussion_id, author_id, body, is_faculty) VALUES (?, ?, ?, ?)
  `).run(d2, adminId, 'Thank you for raising this. IT facilities is auditing Block C access points this Thursday (DEMO).', 1);
  db.prepare(`
    INSERT INTO discussion_replies (discussion_id, author_id, body, is_faculty) VALUES (?, ?, ?, ?)
  `).run(d3, muwazzId, 'Parameterized SQL + strict RBAC middleware + server-side AI keys is a rock-solid baseline.', 0);

  db.prepare(`
    INSERT INTO discussion_polls (discussion_id, question, options_json, votes_json)
    VALUES (?, ?, ?, ?)
  `).run(
    d3,
    'Which track should our Friday live workshop cover first?',
    JSON.stringify(['RAG & AI Doubt Tutors', '3D Three.js Dashboards', 'SQL Optimization & Indexing']),
    JSON.stringify([14, 9, 11])
  );

  // Projects
  const insertProj = db.prepare(`
    INSERT INTO projects (title, category, description, tech_stack, leader_id, progress, deadline)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const p1 = Number(
    insertProj.run(
      'CampusEnergy AI Forecaster',
      'Artificial Intelligence',
      'Predicts daily lecture-hall HVAC and lighting consumption using historical schedules and occupancy trends (DEMO).',
      'Python, SQL, Chart.js, Gemini API',
      milafId,
      62,
      '2027-01-25'
    ).lastInsertRowid
  );
  const p2 = Number(
    insertProj.run(
      'Zero-Trust Campus Mesh',
      'Cybersecurity',
      'Demonstrates rotating short-lived session tokens and audit-log integrity checks for student portals (DEMO).',
      'TypeScript, Express, SQLite, Web Crypto',
      siddarthaId,
      45,
      '2027-02-10'
    ).lastInsertRowid
  );

  const insertMem = db.prepare(`INSERT INTO project_members (project_id, user_id, role_label) VALUES (?, ?, ?)`);
  insertMem.run(p1, milafId, 'Team Leader');
  insertMem.run(p1, sivaId, 'ML Engineer');
  insertMem.run(p1, muwazzId, 'Backend & Data');
  insertMem.run(p2, siddarthaId, 'Team Leader');
  insertMem.run(p2, rohithId, 'Frontend Engineer');

  const insertTask = db.prepare(`INSERT INTO project_tasks (project_id, title, assignee_id, deadline, status) VALUES (?, ?, ?, ?, ?)`);
  insertTask.run(p1, 'Prepare normalized lecture schedule CSV', muwazzId, '2026-12-28', 'done');
  insertTask.run(p1, 'Train baseline regression model', sivaId, '2027-01-05', 'in_progress');
  insertTask.run(p1, 'Build interactive forecast chart', milafId, '2027-01-12', 'pending');
  insertTask.run(p2, 'Implement HMAC token verifier', siddarthaId, '2027-01-08', 'done');
  insertTask.run(p2, 'Add audit log export view', rohithId, '2027-01-18', 'in_progress');

  // Doubts
  const insertDoubt = db.prepare(`
    INSERT INTO doubts (student_id, subject, topic, question, ai_explanation, faculty_response, faculty_id, status, shared_to_group)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertDoubt.run(
    milafId,
    'Machine Learning',
    'Regularization',
    'What is the intuitive difference between L1 (Lasso) and L2 (Ridge) regularization?',
    'L1 adds the absolute value of weights to the loss, which pushes less useful feature weights exactly to zero (creating sparse models). L2 adds the squared weights, shrinking them smoothly toward zero without eliminating them completely.',
    'Well summarized. Try plotting both constraint diamonds vs circles in your next lab notebook.',
    facultyId,
    'resolved',
    1
  );
  insertDoubt.run(
    rohithId,
    'Operating Systems',
    'Virtual Memory',
    'Why does Belady\'s anomaly happen in FIFO page replacement but not in LRU?',
    null,
    null,
    null,
    'unresolved',
    0
  );

  // Notifications
  const insertNotif = db.prepare(`
    INSERT INTO notifications (user_id, type, title, message, priority, is_read) VALUES (?, ?, ?, ?, ?, ?)
  `);
  insertNotif.run(milafId, 'attendance', 'Live QR Session Open', 'Dr. Kavita Menon opened Neural Network Backpropagation Live Lab in AI Lab 401.', 'high', 0);
  insertNotif.run(milafId, 'results', 'Internal Marks Published', 'Mid-Semester Internal Exam marks for DBMS (CS402) are now visible under Semester Results.', 'normal', 0);
  insertNotif.run(milafId, 'community', 'New Friend Request', 'Rohith sent you a classmate connection request.', 'low', 0);
  insertNotif.run(siddarthaId, 'attendance', 'Attendance Shortage Alert', 'Your current demo attendance is below 75%. Attend the live session to improve your record.', 'high', 0);

  // Organizations & Industry Events (clearly marked demo_sample)
  const insertOrg = db.prepare(`
    INSERT INTO organizations (name, type, sector, website, location, description, verification_status)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const o1 = Number(
    insertOrg.run(
      'Deccan Cloud Systems (Demo Partner)',
      'company',
      'Cloud Infrastructure & AI',
      'https://example.edu/deccan-cloud',
      'Hyderabad, India',
      'Sample industry partner profile for demonstrating workshop listings and student consent workflows. Not an official placement offer.',
      'demo_sample'
    ).lastInsertRowid
  );
  const o2 = Number(
    insertOrg.run(
      'Sahyadri School of AI & Data Science',
      'institution',
      'Higher Education',
      'https://example.edu/sahyadri-ai',
      'Bengaluru, India',
      'Sample participating institution for inter-college hackathons and joint AI research seminars.',
      'demo_sample'
    ).lastInsertRowid
  );
  const o3 = Number(
    insertOrg.run(
      'Vanguard Cyber Labs (Demo)',
      'company',
      'Cybersecurity',
      'https://example.edu/vanguard-cyber',
      'Pune, India',
      'Sample organization hosting security mentorship webinars and capture-the-flag challenges.',
      'pending_verification'
    ).lastInsertRowid
  );

  const insertEvent = db.prepare(`
    INSERT INTO industry_events (organization_id, title, event_type, date_label, location, summary, eligibility, verification_status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertEvent.run(
    o1,
    'AI Systems Engineering Workshop (Demo Listing)',
    'workshop',
    'Jan 14, 2027 · 15:00 IST',
    'Online Live Webinar',
    'Hands-on session covering evaluation metrics, structured API outputs, and cost-aware inference.',
    'B.Tech CSE / AI & ML — Sem 3–8',
    'demo_sample'
  );
  insertEvent.run(
    o2,
    'National Inter-College Smart Campus Hackathon',
    'hackathon',
    'Feb 06–07, 2027',
    'Hybrid · Hyderabad & Bengaluru',
    '36-hour collaborative build event across AI, IoT, and Sustainable Campus tracks.',
    'Teams of 2–4 verified students',
    'demo_sample'
  );
  insertEvent.run(
    o3,
    'Zero-Trust Web Security Mentorship Cohort',
    'webinar',
    'Jan 28, 2027 · 17:30 IST',
    'Online Session',
    'Interactive walkthrough of authentication hygiene, SQL parameterization, and threat modeling.',
    'Open to all students',
    'pending_verification'
  );

  // Announcements
  db.prepare(`
    INSERT INTO announcements (author_id, title, body, audience) VALUES (?, ?, ?, ?)
  `).run(
    adminId,
    'Welcome to StudyAI Smart Campus Ecosystem',
    'All demo profiles, attendance records, semester marks, and partner listings are labeled DEMO DATA. Register a personal account to test onboarding, DigiLocker consent flow, and 3D Student ID creation.',
    'all'
  );
  db.prepare(`
    INSERT INTO announcements (author_id, title, body, audience) VALUES (?, ?, ?, ?)
  `).run(
    facultyId,
    'Live QR Attendance Check-In Active Today',
    'Please open the Attendance tab and enter or scan the rotating 30-second QR token displayed during Neural Network Backpropagation Live Lab.',
    'student'
  );
}
