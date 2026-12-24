import fs from 'node:fs';
import path from 'node:path';
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';

// Palette matching StudyAI Deep Navy + Ice Blue + Cyan theme
const C_NAVY = '0B2545';
const C_DEEP = '06142E';
const C_SKY = '0284C7';
const C_CYAN = '0891B2';
const C_ICE_BG = 'EAF6FF';
const C_ICE_ALT = 'F4FBFF';
const C_BORDER = 'BAE6FD';
const C_TEXT = '1E293B';
const C_MUTED = '475569';
const C_WHITE = 'FFFFFF';

const FONT = 'Calibri';
const MONO = 'Consolas';

// Reusable helpers
function p(text, opts = {}) {
  return new Paragraph({
    spacing: { before: opts.before ?? 60, after: opts.after ?? 110, line: opts.line ?? 265 },
    alignment: opts.align ?? AlignmentType.LEFT,
    children: [
      new TextRun({
        text,
        font: opts.font ?? FONT,
        size: opts.size ?? 21,
        bold: opts.bold ?? false,
        italics: opts.italics ?? false,
        color: opts.color ?? C_TEXT,
      }),
    ],
  });
}

function richP(runs, opts = {}) {
  return new Paragraph({
    spacing: { before: opts.before ?? 40, after: opts.after ?? 100, line: opts.line ?? 265 },
    alignment: opts.align ?? AlignmentType.LEFT,
    children: runs.map(
      (r) =>
        new TextRun({
          text: r.text,
          font: r.mono ? MONO : FONT,
          size: r.size ?? 21,
          bold: r.bold ?? false,
          italics: r.italics ?? false,
          color: r.color ?? C_TEXT,
        })
    ),
  });
}

function bullet(lead, body) {
  return new Paragraph({
    bullet: { level: 0 },
    spacing: { before: 30, after: 65, line: 255 },
    children: lead
      ? [
          new TextRun({ text: lead, font: FONT, size: 20, bold: true, color: C_NAVY }),
          new TextRun({ text: body, font: FONT, size: 20, color: C_TEXT }),
        ]
      : [new TextRun({ text: body, font: FONT, size: 20, color: C_TEXT })],
  });
}

function h1(num, title) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    spacing: { before: 320, after: 140 },
    border: {
      bottom: { color: C_SKY, space: 6, style: BorderStyle.SINGLE, size: 14 },
    },
    children: [
      new TextRun({ text: `${num}. `, font: FONT, size: 30, bold: true, color: C_SKY }),
      new TextRun({ text: title, font: FONT, size: 30, bold: true, color: C_NAVY }),
    ],
  });
}

function h2(title) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 220, after: 90 },
    children: [new TextRun({ text: title, font: FONT, size: 24, bold: true, color: C_CYAN })],
  });
}

function callout(title, body) {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 6, color: C_BORDER },
      bottom: { style: BorderStyle.SINGLE, size: 6, color: C_BORDER },
      right: { style: BorderStyle.SINGLE, size: 6, color: C_BORDER },
      left: { style: BorderStyle.SINGLE, size: 24, color: C_SKY },
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            shading: { fill: C_ICE_BG, type: ShadingType.CLEAR },
            margins: { top: 140, bottom: 140, left: 200, right: 200 },
            children: [
              new Paragraph({
                spacing: { after: 50 },
                children: [new TextRun({ text: title, font: FONT, size: 20, bold: true, color: C_NAVY })],
              }),
              new Paragraph({
                spacing: { after: 0, line: 255 },
                children: [new TextRun({ text: body, font: FONT, size: 19, color: C_TEXT })],
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

function dataTable(headers, rows, colWidths) {
  const tableBorders = {
    top: { style: BorderStyle.SINGLE, size: 6, color: C_SKY },
    bottom: { style: BorderStyle.SINGLE, size: 8, color: C_NAVY },
    left: { style: BorderStyle.SINGLE, size: 4, color: C_BORDER },
    right: { style: BorderStyle.SINGLE, size: 4, color: C_BORDER },
    insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: C_BORDER },
    insideVertical: { style: BorderStyle.SINGLE, size: 4, color: C_BORDER },
  };

  const headerRow = new TableRow({
    tableHeader: true,
    children: headers.map((text, idx) => {
      return new TableCell({
        width: colWidths ? { size: colWidths[idx], type: WidthType.PERCENTAGE } : undefined,
        shading: { fill: C_NAVY, type: ShadingType.CLEAR },
        margins: { top: 100, bottom: 100, left: 130, right: 130 },
        children: [
          new Paragraph({
            spacing: { after: 0 },
            children: [new TextRun({ text, font: FONT, size: 18, bold: true, color: C_WHITE })],
          }),
        ],
      });
    }),
  });

  const bodyRows = rows.map(
    (cells, rIdx) =>
      new TableRow({
        children: cells.map((cellVal, cIdx) => {
          const isMono = typeof cellVal === 'object' && cellVal?.mono;
          const text = typeof cellVal === 'object' ? cellVal.text : String(cellVal);
          const bold = typeof cellVal === 'object' && cellVal?.bold;
          return new TableCell({
            width: colWidths ? { size: colWidths[cIdx], type: WidthType.PERCENTAGE } : undefined,
            shading: { fill: rIdx % 2 === 1 ? C_ICE_ALT : C_WHITE, type: ShadingType.CLEAR },
            margins: { top: 80, bottom: 80, left: 120, right: 120 },
            children: [
              new Paragraph({
                spacing: { after: 0, line: 230 },
                children: [
                  new TextRun({
                    text,
                    font: isMono ? MONO : FONT,
                    size: isMono ? 16 : 18,
                    bold: Boolean(bold),
                    color: cIdx === 0 && bold ? C_NAVY : C_TEXT,
                  }),
                ],
              }),
            ],
          });
        }),
      })
  );

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: tableBorders,
    rows: [headerRow, ...bodyRows],
  });
}

function spacer(pts = 120) {
  return new Paragraph({ spacing: { before: 0, after: pts }, children: [] });
}

// =========================================================================
// DOCUMENT CONTENT — 100% GROUNDED IN ACTUAL CODEBASE & LIVE SERVER DATA
// =========================================================================

const doc = new Document({
  creator: 'StudyAI Smart Campus',
  title: 'StudyAI Smart Campus — Complete Project & Technical Documentation',
  description:
    'Comprehensive technical documentation covering architecture, modules, technology stack, database schema, REST API reference, facial recognition security, 3D graphics, and deployment.',
  styles: {
    default: {
      document: {
        run: { font: FONT, size: 21, color: C_TEXT },
      },
    },
  },
  sections: [
    {
      properties: {
        titlePage: true,
        page: {
          margin: { top: 1080, right: 900, bottom: 1080, left: 900 },
        },
      },
      headers: {
        first: new Header({ children: [] }),
        default: new Header({
          children: [
            new Paragraph({
              alignment: AlignmentType.RIGHT,
              border: { bottom: { color: C_BORDER, space: 4, style: BorderStyle.SINGLE, size: 6 } },
              children: [
                new TextRun({
                  text: 'StudyAI Smart Campus  |  Complete Project & Technical Documentation',
                  font: FONT,
                  size: 16,
                  color: C_MUTED,
                }),
              ],
            }),
          ],
        }),
      },
      footers: {
        first: new Footer({ children: [] }),
        default: new Footer({
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              border: { top: { color: C_BORDER, space: 4, style: BorderStyle.SINGLE, size: 6 } },
              children: [
                new TextRun({ text: 'StudyAI Smart Campus Platform  ·  Page ', font: FONT, size: 16, color: C_MUTED }),
                new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 16, bold: true, color: C_NAVY }),
                new TextRun({ text: ' of ', font: FONT, size: 16, color: C_MUTED }),
                new TextRun({ children: [PageNumber.TOTAL_PAGES], font: FONT, size: 16, bold: true, color: C_NAVY }),
              ],
            }),
          ],
        }),
      },
      children: [
        // ============================================================
        // COVER PAGE
        // ============================================================
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: {
            top: { style: BorderStyle.NONE },
            bottom: { style: BorderStyle.SINGLE, size: 24, color: '22D3EE' },
            left: { style: BorderStyle.NONE },
            right: { style: BorderStyle.NONE },
          },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  shading: { fill: C_DEEP, type: ShadingType.CLEAR },
                  margins: { top: 900, bottom: 860, left: 600, right: 600 },
                  children: [
                    new Paragraph({
                      spacing: { after: 220 },
                      children: [
                        new TextRun({
                          text: 'TECHNICAL & PROJECT SPECIFICATION  ·  VERSION 2.0',
                          font: FONT,
                          size: 18,
                          bold: true,
                          color: '67E8F9',
                        }),
                      ],
                    }),
                    new Paragraph({
                      spacing: { after: 200 },
                      children: [
                        new TextRun({
                          text: 'StudyAI Smart Campus',
                          font: FONT,
                          size: 64,
                          bold: true,
                          color: C_WHITE,
                        }),
                      ],
                    }),
                    new Paragraph({
                      spacing: { after: 140, line: 360 },
                      children: [
                        new TextRun({
                          text: 'AI-Powered University Learning, Virtual Classroom, Encrypted Facial Attendance, 3D Gamification & Collaboration Platform',
                          font: FONT,
                          size: 26,
                          color: 'BAE6FD',
                        }),
                      ],
                    }),
                    new Paragraph({
                      spacing: { before: 120, after: 0 },
                      children: [
                        new TextRun({
                          text: 'React 19  ·  TypeScript  ·  Tailwind CSS v4  ·  Three.js  ·  Express  ·  SQLite  ·  Gemini AI',
                          font: MONO,
                          size: 18,
                          color: '38BDF8',
                        }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),

        spacer(480),

        dataTable(
          ['Project Metadata', 'Details'],
          [
            [{ text: 'Platform Name', bold: true }, 'StudyAI Smart Campus'],
            [{ text: 'Document Type', bold: true }, 'Complete Project Report, Architecture & Used Information Reference'],
            [{ text: 'Architecture', bold: true }, 'Full-Stack Single-Page Application (React 19 + Vite 8) with Express API & SQLite'],
            [{ text: 'Runtime Server', bold: true }, 'Node.js v22+ (Port 3000 via tsx server.ts)'],
            [{ text: 'Database Engine', bold: true }, 'SQLite (built-in node:sqlite driver, 36 relational tables)'],
            [{ text: 'AI Provider', bold: true }, '@google/genai SDK (server-side Interactions API, model: gemini-helium)'],
            [{ text: '3D Graphics Engine', bold: true }, 'Three.js v0.188.0 (Neural Network Backdrop, 3D Student ID, 3D Leaderboard Podium)'],
            [{ text: 'Visual Theme', bold: true }, 'Deep Navy + Ice Blue + Cyan 3D + AI Neural Network + Glassmorphism'],
            [{ text: 'Biometric Encryption', bold: true }, 'AES-256-GCM (Node crypto) for 64-D local face descriptors (no raw images saved)'],
            [{ text: 'User Portals', bold: true }, 'Student, Faculty/Teacher, and Administrator Role-Based Dashboards'],
            [{ text: 'Generated Date', bold: true }, new Date().toISOString().slice(0, 10)],
          ],
          [34, 66]
        ),

        spacer(420),

        callout(
          'Document Scope & Accuracy Guarantee',
          'Every file path, package version, database table, REST API route, seeded account, academy course, security mechanism, and architectural detail in this document has been extracted directly from the live StudyAI Smart Campus codebase and running backend server.'
        ),

        spacer(320),

        p('Table of Contents Summary', { bold: true, color: C_NAVY, size: 22, after: 80 }),
        richP([
          { text: '1. ', bold: true, color: C_SKY },
          { text: 'Executive Summary   ·   ' },
          { text: '2. ', bold: true, color: C_SKY },
          { text: 'Problem Statement & Objectives   ·   ' },
          { text: '3. ', bold: true, color: C_SKY },
          { text: 'Technology Stack & Dependencies   ·   ' },
          { text: '4. ', bold: true, color: C_SKY },
          { text: 'System Architecture   ·   ' },
          { text: '5. ', bold: true, color: C_SKY },
          { text: 'Project File Structure   ·   ' },
          { text: '6. ', bold: true, color: C_SKY },
          { text: 'Visual Design & 3D Environment   ·   ' },
          { text: '7. ', bold: true, color: C_SKY },
          { text: 'Authentication & Sign-In Face Gate   ·   ' },
          { text: '8. ', bold: true, color: C_SKY },
          { text: 'Complete Module Guide   ·   ' },
          { text: '9. ', bold: true, color: C_SKY },
          { text: 'Facial Recognition & Attendance Engine   ·   ' },
          { text: '10. ', bold: true, color: C_SKY },
          { text: 'Database Schema (36 Tables)   ·   ' },
          { text: '11. ', bold: true, color: C_SKY },
          { text: 'REST API Reference   ·   ' },
          { text: '12. ', bold: true, color: C_SKY },
          { text: 'AI Capabilities & Gemini SDK   ·   ' },
          { text: '13. ', bold: true, color: C_SKY },
          { text: 'Seeded Data & Accounts   ·   ' },
          { text: '14. ', bold: true, color: C_SKY },
          { text: 'Security & Privacy Safeguards   ·   ' },
          { text: '15. ', bold: true, color: C_SKY },
          { text: 'Setup & Deployment   ·   ' },
          { text: '16. ', bold: true, color: C_SKY },
          { text: 'Verification Summary   ·   ' },
          { text: '17. ', bold: true, color: C_SKY },
          { text: 'Future Roadmap' },
        ], { size: 18, color: C_MUTED }),

        new Paragraph({ children: [new PageBreak()] }),

        // ============================================================
        // 1. EXECUTIVE SUMMARY
        // ============================================================
        h1('1', 'Executive Summary'),
        p(
          'StudyAI Smart Campus is a next-generation, full-stack educational technology platform designed for engineering colleges and modern universities. It unifies academic management, interactive online video classrooms, dual-mode smart attendance (encrypted facial recognition and rotating 30-second QR check-ins), 3D digital student identity, semester results, 3D gamified leaderboards, a 16-path free programming academy, peer collaboration community, 3-day structured discussions, AI-powered doubt solving, private teacher feedback, industry networking, and dedicated governance portals inside one cohesive interface.'
        ),
        p(
          'The platform is wrapped in a futuristic Deep Navy, Ice Blue, and Cyan 3D interactive environment built with Three.js and glassmorphism styling—combining floating geometric glass solids, holographic light waves, a subtle moving perspective grid, an animated AI neural network with glowing signal pulses, and drifting engineering formulas and academic icons—while preserving readability, accessibility, reduced-motion compliance, and high performance across desktop and mobile devices.'
        ),

        h1('2', 'Problem Statement & Key Objectives'),
        bullet('Fragmented Campus Tools: ', 'Students and faculty normally juggle separate apps for attendance, video lectures, notes, coding practice, results, and announcements. StudyAI consolidates all workflows into one role-aware hub.'),
        bullet('Attendance Integrity & Privacy: ', 'Traditional paper sheets and static QR codes are easy to spoof. StudyAI combines HMAC-signed 30-second rotating QR codes with optional, consent-based AES-256-GCM encrypted facial verification and two-frame anti-spoofing liveness checks—never uploading or saving raw camera images.'),
        bullet('Interactive Virtual Learning: ', 'Provides live online classes with webcam/microphone controls, teacher screen sharing, persistent doubt-tagged chat, scheduling, and a course-wise recorded lecture library with chapter timestamps.'),
        bullet('Engagement & Skill Growth: ', 'Motivates continuous study via a 3D podium leaderboard, XP points, learning coins, daily streaks, badges, and 16 free computer science learning paths covering 48 structured lessons.'),
        bullet('AI-Assisted Academic Support: ', 'Integrates Gemini AI strictly server-side for doubt explanations, coding assistance, project idea generation, and structured discussion summaries while keeping API keys hidden from browsers.'),

        // ============================================================
        // 3. TECHNOLOGY STACK
        // ============================================================
        h1('3', 'Complete Technology Stack & Packages Used'),
        p('The following exact packages, frameworks, and platform capabilities are installed and actively used in the project (verified from package.json and metadata.json):'),

        h2('3.1 Runtime Dependencies'),
        dataTable(
          ['Package', 'Version', 'Category', 'Purpose in StudyAI'],
          [
            [{ text: 'react', mono: true, bold: true }, '^19.0.1', 'UI Framework', 'Component-based SPA architecture, hooks, lazy loading & Suspense'],
            [{ text: 'react-dom', mono: true, bold: true }, '^19.0.1', 'UI Renderer', 'DOM rendering for the React 19 application root'],
            [{ text: 'vite', mono: true, bold: true }, '^8.3.0', 'Build Tool', 'Fast development middleware and optimized production bundling'],
            [{ text: '@vitejs/plugin-react', mono: true, bold: true }, '^6.1.1', 'Vite Plugin', 'React JSX transform and Vite integration'],
            [{ text: 'tailwindcss', mono: true, bold: true }, '^4.3.3', 'Styling', 'Utility-first styling with CSS v4 theme variables'],
            [{ text: '@tailwindcss/vite', mono: true, bold: true }, '^4.3.3', 'CSS Plugin', 'Zero-config Tailwind CSS v4 integration inside Vite'],
            [{ text: 'express', mono: true, bold: true }, '^4.21.2', 'Backend API', 'HTTP server, JSON parsing, REST routes (/api/*), static dist serving'],
            [{ text: 'three', mono: true, bold: true }, '^0.188.0', '3D Graphics', 'Neural network backdrop, 3D Student ID card & 3D trophy podium'],
            [{ text: 'chart.js', mono: true, bold: true }, '^4.6.3', 'Data Viz', 'Attendance bar charts and dashboard doughnut statistics'],
            [{ text: 'qrcode', mono: true, bold: true }, '^1.5.4', 'Security / QR', 'Generates live rotating 30-second attendance QR code images'],
            [{ text: 'lucide-react', mono: true, bold: true }, '^0.546.0', 'Iconography', 'Crisp vector icons across navigation, dashboards & controls'],
            [{ text: 'zod', mono: true, bold: true }, '^4.6.7', 'Validation', 'Strict runtime request payload validation on backend API routes'],
            [{ text: '@google/genai', mono: true, bold: true }, '^2.4.0', 'AI SDK', 'Server-side Gemini Interactions API (model: gemini-helium)'],
            [{ text: 'dotenv', mono: true, bold: true }, '^17.2.3', 'Configuration', 'Loads environment variables from .env on server startup'],
            [{ text: 'node:sqlite', mono: true, bold: true }, 'Built-in', 'Database', 'Embedded relational SQLite storage (36 tables, prepared statements)'],
            [{ text: 'node:crypto', mono: true, bold: true }, 'Built-in', 'Cryptography', 'scrypt hashing, HMAC-SHA256 tokens, AES-256-GCM biometric encryption'],
          ],
          [27, 13, 18, 42]
        ),

        spacer(120),
        h2('3.2 Development Dependencies'),
        dataTable(
          ['Package', 'Version', 'Purpose'],
          [
            [{ text: 'typescript', mono: true, bold: true }, '^7.0.2', 'Static type checking (npm run lint → tsc --noEmit)'],
            [{ text: 'tsx', mono: true, bold: true }, '^4.21.0', 'Direct TypeScript execution for server.ts in dev and production'],
            [{ text: 'esbuild', mono: true, bold: true }, '^0.25.0', 'Fast bundling/transpilation used under the hood by Vite'],
            [{ text: 'autoprefixer', mono: true, bold: true }, '^10.4.21', 'CSS vendor prefix compatibility'],
            [{ text: '@types/node', mono: true, bold: true }, '^22.14.0', 'Type definitions for Node.js built-ins (crypto, sqlite, fs, path)'],
            [{ text: '@types/express', mono: true, bold: true }, '^4.17.21', 'Express request/response TypeScript types'],
            [{ text: '@types/react / react-dom', mono: true, bold: true }, '^19.3.0', 'React 19 TypeScript definitions'],
            [{ text: '@types/three', mono: true, bold: true }, '^0.187.0', 'Three.js TypeScript definitions'],
            [{ text: '@types/qrcode', mono: true, bold: true }, '^1.5.6', 'QR code generator TypeScript definitions'],
            [{ text: 'docx', mono: true, bold: true }, 'Latest', 'Generates this formatted Microsoft Word (.docx) documentation'],
          ],
          [32, 16, 52]
        ),

        spacer(120),
        h2('3.3 Platform Metadata & Browser APIs Used'),
        bullet('Frame Permissions (metadata.json): ', 'Declares requestFramePermissions: ["camera", "microphone"] so embedded iframes allow webcam face verification and live online video classes.'),
        bullet('Major Capability: ', 'Declares MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API for protected backend AI requests.'),
        bullet('Web MediaDevices API: ', 'navigator.mediaDevices.getUserMedia (webcam/mic access with device selector & USB camera fallback) and getDisplayMedia (teacher screen sharing).'),
        bullet('Web Permissions API: ', 'navigator.permissions.query({ name: "camera" }) displays live permission state (Allowed / Awaiting / Blocked).'),
        bullet('HTML5 Canvas 2D API: ', 'In-browser 8×8 luminance descriptor extraction (raw frames discarded immediately) and offscreen sprite textures for Three.js neural nodes and educational glyphs.'),
        bullet('WebGL2 API: ', 'Hardware-accelerated 3D graphics with software renderer detection (SwiftShader/llvmpipe) and graceful fallback.'),
        bullet('Typography: ', 'Google Fonts — Plus Jakarta Sans (Display/Headings), DM Sans (Body UI), JetBrains Mono (Code, IDs, formulas, hashes).'),

        new Paragraph({ children: [new PageBreak()] }),

        // ============================================================
        // 4. SYSTEM ARCHITECTURE
        // ============================================================
        h1('4', 'System Architecture & Data Flow'),
        p('StudyAI operates as a unified single-port full-stack server on Port 3000. In development, Express mounts Vite middleware so both /api/* endpoints and hot SPA assets share the same origin. In production, Express serves the pre-built dist/ folder alongside /api/*.'),

        dataTable(
          ['Layer', 'Technology / Component', 'Responsibility'],
          [
            [{ text: 'Presentation Layer', bold: true }, 'React 19 + Tailwind CSS v4 + Three.js', 'Role-aware dashboards, lazy-loaded 3D neural backdrop, responsive sidebar/drawer, Chart.js analytics, glassmorphism styling'],
            [{ text: 'Client State & Media', bold: true }, 'JS Memory Token + MediaDevices API', 'In-memory Bearer session token (never localStorage), local webcam 64-D descriptor capture, 2-frame liveness check, WebRTC media preview'],
            [{ text: 'API Gateway Layer', bold: true }, 'Express 4 + Zod Validation (server/routes.ts)', '65+ REST endpoints with schema validation, role middleware (requireAuth, requireRole), safe URL checks, Excel/CSV formula neutralization'],
            [{ text: 'Security & Crypto Layer', bold: true }, 'server/auth.ts & server/crypto.ts', 'scrypt password hashing, HMAC-SHA256 7-day Bearer tokens, 30s rotating QR tokens, AES-256-GCM biometric descriptor encryption'],
            [{ text: 'AI Intelligence Layer', bold: true }, '@google/genai (server/ai.ts)', 'Server-only Gemini Interactions API calls (gemini-helium) for chat, code assist, doubt explanations, project ideas & discussion summaries'],
            [{ text: 'Persistence Layer', bold: true }, 'node:sqlite (/data/studyai.sqlite)', '36 normalized tables with parameterized prepared statements, foreign keys, indexes, and idempotent demo/classroom seeding'],
          ],
          [22, 30, 48]
        ),

        spacer(120),
        h2('4.1 Authentication + Face Recognition Linked Flow'),
        bullet('Stage 1 — Primary Identity Sign-In: ', 'Users choose Student Login or Faculty Login and authenticate via Email/Password, account registration (4-step Student Onboarding or 2-step Faculty Account Creation), or one-click sample profile. The server issues a 7-day HMAC-SHA256 Bearer token held strictly in JavaScript/React memory.'),
        bullet('Stage 2 — Sign-In Face Verification Gate (SignInFaceGate.tsx): ', 'Immediately after Stage 1, users are prompted for webcam face verification. First-time users can register with explicit consent; returning users verify against their existing AES-256-GCM encrypted descriptor. Users without a camera or who decline biometrics can click Skip for now.'),
        bullet('Stage 3 — Direct Attendance Linkage: ', 'Upon successful verification, the same encrypted descriptor powers Smart Attendance → Face Verification. For students with an active live class session, sign-in verification can automatically mark them Present (method: face_verified), award +20 XP / +10 coins, log an audit entry, and show a verified receipt with one-click navigation straight into the Attendance Face Recognition tab.'),

        // ============================================================
        // 5. PROJECT FILE STRUCTURE
        // ============================================================
        h1('5', 'Complete Project File Structure'),
        dataTable(
          ['Path', 'Role / Responsibility'],
          [
            [{ text: '/server.ts', mono: true, bold: true }, 'Main entry point — initializes DB, Express API, Vite dev middleware / static dist serving on Port 3000'],
            [{ text: '/server/db.ts', mono: true }, 'SQLite initialization (36 tables, indexes) and idempotent seeding for users, colleges, courses, sessions, video classes & recordings'],
            [{ text: '/server/routes.ts', mono: true }, 'All Express REST API routes covering every campus module, RBAC checks, reports, exports & biometric lifecycle'],
            [{ text: '/server/auth.ts', mono: true }, 'scrypt password hashing, HMAC-SHA256 session tokens, requireAuth/requireRole middleware, 30s rotating QR tokens & ID hashes'],
            [{ text: '/server/crypto.ts', mono: true }, 'AES-256-GCM biometric encryption/decryption, cosine similarity matching, CSV/XML formula neutralization & URL validation'],
            [{ text: '/server/ai.ts', mono: true }, 'Gemini API wrapper using @google/genai Interactions API (text + structured JSON) with error formatting'],
            [{ text: '/index.html', mono: true }, 'HTML entry point with StudyAI metadata, Google Fonts, and deep navy base styling (#040b1a)'],
            [{ text: '/metadata.json', mono: true }, 'Platform metadata, camera/microphone frame permissions, and server-side Gemini capability declaration'],
            [{ text: '/.env.example', mono: true }, 'Environment variable template (GEMINI_API_KEY, APP_URL, optional BIOMETRIC_ENCRYPTION_KEY)'],
            [{ text: '/src/App.tsx', mono: true, bold: true }, 'Root application shell, lazy-loaded 3D backdrop, auth/face gate routing, responsive sidebar & 16-module navigation'],
            [{ text: '/src/index.css', mono: true }, 'Tailwind v4 theme tokens, Deep Navy + Ice Blue + Cyan glassmorphism surfaces, hover/button animations & print PDF stylesheet'],
            [{ text: '/src/types.ts', mono: true }, 'Shared TypeScript interfaces (UserProfile, NavSection, College, DemoAccount, etc.)'],
            [{ text: '/src/lib/api.ts', mono: true }, 'In-memory Bearer token store, typed apiFetch helper & initials formatter'],
            [{ text: '/src/lib/faceCapture.ts', mono: true }, 'Shared browser-only webcam helper: 8×8 luminance descriptor, 2-frame liveness, USB fallback, error diagnostics'],
            [{ text: '/src/components/IceBlueBackground3D.tsx', mono: true }, 'Lazy-loaded Three.js neural network, holographic waves, moving grid, glass solids & educational formulas/icons'],
            [{ text: '/src/components/AuthScreen.tsx', mono: true }, 'Student & Faculty login portals, password visibility toggles, onboarding wizards & role-filtered demo cards'],
            [{ text: '/src/components/SignInFaceGate.tsx', mono: true }, 'Step 2 sign-in face authentication screen linked directly to Smart Attendance'],
            [{ text: '/src/components/DashboardHome.tsx', mono: true }, 'Role-tailored dashboards for Admin, Faculty, and Students with KPIs, classes, announcements & doughnut chart'],
            [{ text: '/src/components/VideoClassesModule.tsx', mono: true }, 'Live online video classes, screen sharing, doubt-clearing chat, scheduling & course-wise recorded library'],
            [{ text: '/src/components/AttendanceModule.tsx', mono: true }, 'Rotating QR check-in, subject bar chart, daily/weekly/monthly reports, Excel/CSV/PDF exports & manual overrides'],
            [{ text: '/src/components/FaceAttendancePanel.tsx', mono: true }, 'Encrypted face enrollment/verification panel, device switcher, mirror toggle, lighting monitor & data deletion'],
            [{ text: '/src/components/DigitalStudentId3D.tsx', mono: true }, 'Interactive 3D digital campus ID card with holographic tilt, antigravity radiation background & verified hash'],
            [{ text: '/src/components/LeaderboardModule.tsx', mono: true }, 'Multi-category academic & coding leaderboards with XP, coins, streaks & virtual achievements'],
            [{ text: '/src/components/LeaderboardPodium3D.tsx', mono: true }, 'Three.js animated 3D podium showcasing Gold, Silver, and Bronze toppers'],
            [{ text: '/src/components/ResultsModule.tsx', mono: true }, 'Semester results, SGPA/CGPA tracking & assignment marks'],
            [{ text: '/src/components/AcademyModule.tsx', mono: true }, '16-path Free Programming & Tech Academy (48 lessons, notes, exercises, quizzes & certificates)'],
            [{ text: '/src/components/CommunityModule.tsx', mono: true }, 'Classmate discovery, friend requests, private/group messaging, study groups & moderation/privacy controls'],
            [{ text: '/src/components/DiscussionsModule.tsx', mono: true }, '3-Day scheduled discussion boards with polls, replies, status controls & AI summaries'],
            [{ text: '/src/components/ProjectsModule.tsx', mono: true }, 'Collaborative group project tracker, tasks & AI project idea generator'],
            [{ text: '/src/components/DoubtsAndFeedbackModule.tsx', mono: true }, 'AI-powered doubt solver with faculty replies + anonymous/private teacher feedback & analytics'],
            [{ text: '/src/components/IndustryAndNotificationsModule.tsx', mono: true }, 'Industry collaboration hub, organizations, events & notification center with preferences'],
            [{ text: '/src/components/PortalsModule.tsx', mono: true }, 'Faculty management portal & Admin governance portal (user verification, reports & biometric registry)'],
            [{ text: '/src/components/ChartCanvas.tsx', mono: true }, 'Reusable Chart.js lifecycle wrapper preventing canvas leaks'],
          ],
          [40, 60]
        ),

        new Paragraph({ children: [new PageBreak()] }),

        // ============================================================
        // 6. VISUAL DESIGN SYSTEM & 3D BACKGROUND
        // ============================================================
        h1('6', 'Visual Design System & 3D Neural Environment'),
        p('StudyAI uses a unified Deep Navy + Ice Blue + Cyan 3D + AI Neural Network + Glassmorphism design language designed for prolonged student study sessions without visual fatigue.'),

        h2('6.1 Color Tokens & Glassmorphism Styling'),
        dataTable(
          ['Token / Class', 'Color / Formula', 'Usage'],
          [
            [{ text: 'Base Canvas', bold: true }, '#040B1A → #092147 gradient', 'Deep navy space backdrop with soft cyan/sky radial ambient glows'],
            [{ text: 'Primary Accent', bold: true }, '#22D3EE / #06B6D4 (Cyan)', 'Active highlights, neural pulses, chart bars, hover glows & buttons'],
            [{ text: 'Ice Blue Highlight', bold: true }, '#38BDF8 / #7DD3FC / #BAE6FD', 'Glass edges, icons, formula sprites, links & gradient headings'],
            [{ text: 'Primary Ink', bold: true }, '#F0F9FF / #E0F2FE (White-Ice)', 'Crisp high-contrast headings and body text over dark glass'],
            [{ text: '.campus-surface', mono: true }, 'rgba(10,30,62,0.78) + cyan border', 'Translucent glass cards without heavy backdrop-filter overhead'],
            [{ text: '.ice-btn-primary', mono: true }, '#0284C7 → #06B6D4 → #38BDF8', 'Animated gradient CTA buttons with soft cyan glow shadow'],
            [{ text: 'Print Stylesheet', mono: true }, '#FFFFFF bg / #0B2545 ink', 'Automatic clean paper layout for PDF attendance reports & certificates'],
          ],
          [24, 34, 42]
        ),

        spacer(100),
        h2('6.2 Interactive Three.js 3D Background Layers'),
        bullet('Moving Perspective Grid: ', 'Subtle glowing cyan horizon grid plane scrolling continuously toward the camera.'),
        bullet('Holographic Light Waves: ', 'Two wide vertex-displaced undulating wireframe planes drifting in ice-blue and cyan.'),
        bullet('AI Neural Network Constellation: ', 'Up to 38 gently breathing nodes around the periphery with dynamic synaptic edges and traveling bright white-cyan signal pulses.'),
        bullet('Floating Glass Solids: ', 'Translucent glossy spheres (with orbital rings), cubes, octahedra, and icosahedra with glowing cyan wireframe edges using RoomEnvironment reflections.'),
        bullet('Floating Educational Elements: ', 'Crisp offscreen-canvas sprites showing engineering/AI equations (∇L(θ), f(x)=σ(z), E=mc², ∑ xᵢwᵢ+b, O(n log n), P(A|B), λx.x), Python/binary tokens (def ai():, import ml, 0101 1010), and icons (neural brain, atom, graduation cap, open book).'),
        bullet('Dual-Layer Starfield & Parallax: ', 'Up to 240 drifting glowing stars paired with damped mouse-movement camera parallax.'),
        bullet('Performance & Accessibility: ', 'Lazy-loaded via React.lazy + Suspense, detects mobile widths and software WebGL to scale geometry down, respects prefers-reduced-motion (static frame), avoids per-frame GC allocations, and disposes all GPU buffers on unmount.'),

        // ============================================================
        // 7. AUTHENTICATION & SIGN-IN FACE GATE
        // ============================================================
        h1('7', 'Authentication & Role-Based Sign-In Flow'),
        bullet('Explicit Role Selection at Startup: ', 'Clear Student Login and Faculty Login portal tabs at the top of the sign-in screen.'),
        bullet('Student Onboarding (4 Steps): ', 'Account details → College/course selection (with institution request form) → Roll/registration & academic year/semester → Optional DigiLocker consent notice.'),
        bullet('Faculty Account Creation (2 Steps): ', 'Faculty email/password → Department, Employee ID & specialization.'),
        bullet('One-Click Sample Profiles: ', '7 realistic campus demo accounts (filtered by role with a "Show all roles" toggle for instant evaluation, including Admin MSR INFINITY).'),
        bullet('Step 2 Sign-In Face Authentication: ', 'Runs immediately after primary sign-in using the shared encrypted face descriptor store. Never bypasses password checks; supports enrollment on first login, live anti-spoofing verification, automatic attendance marking for students, and a Skip for now QR fallback.'),

        // ============================================================
        // 8. COMPLETE MODULE GUIDE
        // ============================================================
        h1('8', 'Complete Feature & Module Guide (16 Sections)'),
        dataTable(
          ['Module / Nav Item', 'Roles', 'Key Features'],
          [
            [{ text: 'Dashboard', bold: true }, 'All', 'Separate tailored dashboards for Admin, Faculty & Students: total students/teachers, active courses, upcoming live classes, attendance doughnut chart, learning progress bars & announcements'],
            [{ text: 'Online Classes', bold: true }, 'All', 'Live virtual classes with webcam/mic controls, teacher screen sharing, persistent chat with Doubt tagging & faculty Resolve, scheduling (date/time/duration), Join Class button & recorded lecture library with chapters'],
            [{ text: 'Smart Attendance', bold: true }, 'All', 'Subject-wise % bars, live 30-second HMAC rotating QR check-ins, encrypted Face Verification panel, shortage alerts (<75%), daily/weekly/monthly reports, Excel (.xls)/CSV/PDF exports, audit logs & manual corrections'],
            [{ text: '3D Student ID', bold: true }, 'All', 'Interactive Three.js 3D campus identity card with mouse tilt, antigravity background radiation & HMAC verification hash'],
            [{ text: 'Semester Results', bold: true }, 'All', 'Official GPA/CGPA summary, subject marks, grades, credits & assignment score publishing by faculty/admin'],
            [{ text: '3D Leaderboard', bold: true }, 'All', 'Three.js Gold/Silver/Bronze 3D trophy podium plus quiz, weekly exam, monthly, subject-wise & coding rankings with XP, coins, streaks & badges'],
            [{ text: 'Free Academy', bold: true }, 'All', '16 structured engineering & AI paths (48 total lessons) with Beginner/Intermediate/Advanced content, exercises, MCQ quizzes, progress tracking & certificates'],
            [{ text: 'Community', bold: true }, 'All', 'Student directory, search, friend requests (accept/reject), private & group messaging, study groups, privacy toggles, block & report tools'],
            [{ text: '3-Day Discussions', bold: true }, 'All', 'Scheduled 3-day collaborative topic threads, replies, voting polls, status management & AI discussion summarization'],
            [{ text: 'AI Projects', bold: true }, 'All', 'Team project creation, task tracking & AI-generated project ideas tailored to courses/skills'],
            [{ text: 'AI Doubts', bold: true }, 'All', 'Submit academic questions, receive structured Gemini AI explanations & faculty follow-up replies'],
            [{ text: 'Teacher Feedback', bold: true }, 'All', 'Private post-class ratings (teaching quality, clarity, understanding, interaction), doubts & aggregated anonymous faculty analytics'],
            [{ text: 'Industry Hub', bold: true }, 'All', 'Partner organizations, campus workshops, internships & industry collaboration events'],
            [{ text: 'Notifications', bold: true }, 'All', 'Real-time academic, attendance shortage, class & verification alerts with read-state & preference controls'],
            [{ text: 'Faculty Portal', bold: true }, 'Faculty / Admin', 'Manage classes, student directory, attendance overrides, session creation, assignment marks & doubt responses'],
            [{ text: 'Admin Portal', bold: true }, 'Admin only', 'Campus governance, user verification approvals, moderation reports, announcements & admin-only biometric metadata registry with purge control'],
          ],
          [22, 14, 64]
        ),

        new Paragraph({ children: [new PageBreak()] }),

        // ============================================================
        // 9. FACIAL RECOGNITION & ATTENDANCE SYSTEM
        // ============================================================
        h1('9', 'Privacy-First Facial Recognition & Attendance System'),
        p('StudyAI implements a balanced, privacy-first biometric attendance system alongside a permanent non-biometric QR fallback:'),
        bullet('Browser-Only Feature Extraction: ', 'When a user enables their webcam, an 8×8 centered luminance grid is sampled in browser memory, mean-centered, and normalized into a 64-number mathematical descriptor. Raw camera photos/videos are discarded instantly and never transmitted or stored.'),
        bullet('Two-Frame Anti-Spoofing Liveness Check: ', 'Captures two frames ~750ms apart and evaluates micro-motion delta (≥ 0.008) plus luminance variance/contrast. Rejects blank, flat, or static photo spoofs with an audit log entry.'),
        bullet('AES-256-GCM Server Encryption: ', 'The server encrypts each 64-D vector using a unique 12-byte random IV and authentication tag (server/crypto.ts). Encrypted blobs, IVs, and auth tags are never sent back to client browsers.'),
        bullet('Informed Consent & Deletion: ', 'Enrollment requires explicit consent (plus optional parent/guardian confirmation). Users can permanently delete their biometric descriptor in one click; administrators can inspect non-sensitive metadata and purge records from the Admin Portal.'),
        bullet('Sign-In Attachment & Duplicate Prevention: ', 'Descriptors registered at sign-in immediately power Attendance Face Verification. Duplicate check-ins for the same session are blocked (HTTP 409) and verified receipts display Student Name, Student ID, Date, Status, Match %, and Session Topic.'),
        bullet('Webcam Reliability Features: ', 'Includes explicit video.play() & readyState waits, USB/external camera constraint fallback, camera device dropdown, mirror preview toggle, real-time lighting quality badge, and clear DOMException recovery tips.'),
        bullet('Attendance Reports & Formula-Safe Exports: ', 'Daily, weekly, and monthly attendance reports export directly to Microsoft Excel (.xls SpreadsheetML XML), UTF-8 BOM CSV, and printable PDF (@media print). All exported strings neutralize leading =, +, -, @, tab, and CR characters against spreadsheet formula injection.'),

        // ============================================================
        // 10. DATABASE SCHEMA CATALOG (36 TABLES)
        // ============================================================
        h1('10', 'Complete Database Schema Catalog (36 SQLite Tables)'),
        p('The database runs on Node’s embedded SQLite engine (node:sqlite) using parameterized queries and indexed foreign keys. Tables grouped by domain:'),

        dataTable(
          ['Functional Domain', 'SQLite Table Names'],
          [
            [{ text: 'Identity & Institutions (2)', bold: true }, { text: 'users, colleges', mono: true }],
            [{ text: 'Virtual Classrooms (4)', bold: true }, { text: 'video_classes, video_class_participants, video_class_messages, video_recordings', mono: true }],
            [{ text: 'Attendance & Biometrics (4)', bold: true }, { text: 'attendance_sessions, attendance_records, attendance_audit_logs, face_enrollments', mono: true }],
            [{ text: 'Academics & Subjects (3)', bold: true }, { text: 'subjects, semester_results, assignment_marks', mono: true }],
            [{ text: 'Gamification & Quizzes (2)', bold: true }, { text: 'achievements, quiz_attempts', mono: true }],
            [{ text: 'Free Academy (3)', bold: true }, { text: 'courses, course_lessons, course_progress', mono: true }],
            [{ text: 'Community & Moderation (4)', bold: true }, { text: 'friendships, messages, study_groups, moderation_reports', mono: true }],
            [{ text: '3-Day Discussions (4)', bold: true }, { text: 'discussions, discussion_replies, discussion_polls, discussion_settings', mono: true }],
            [{ text: 'Projects (3)', bold: true }, { text: 'projects, project_members, project_tasks', mono: true }],
            [{ text: 'AI Doubts & Feedback (2)', bold: true }, { text: 'doubts, teacher_feedback', mono: true }],
            [{ text: 'Industry & Alerts (5)', bold: true }, { text: 'organizations, industry_events, announcements, notifications, notification_preferences', mono: true }],
          ],
          [32, 68]
        ),
        spacer(60),
        p('Total SQLite tables verified in server/db.ts: 36 tables (counting all distinct CREATE TABLE IF NOT EXISTS definitions).', {
          italics: true,
          color: C_MUTED,
          size: 18,
        }),

        new Paragraph({ children: [new PageBreak()] }),

        // ============================================================
        // 11. REST API ENDPOINT REFERENCE
        // ============================================================
        h1('11', 'Complete REST API Endpoint Reference'),
        p('All API routes are mounted under /api inside server/routes.ts. Protected routes require Authorization: Bearer <token>.'),

        dataTable(
          ['Domain', 'Method & Endpoint Path', 'Access'],
          [
            ['Health', 'GET /api/health', 'Public'],
            ['Auth & Onboarding', 'GET /api/auth/demo-accounts  |  GET /api/colleges  |  POST /api/colleges/request', 'Public'],
            ['Auth & Onboarding', 'POST /api/auth/demo-login  |  POST /api/auth/login  |  POST /api/auth/register', 'Public'],
            ['Profile & Dashboard', 'GET /api/auth/me  |  GET /api/dashboard/overview  |  PATCH /api/profile/settings', 'Auth'],
            ['Video Classes', 'GET /api/video-classes  |  POST /api/video-classes/:id/join  |  GET/POST /api/video-classes/:id/chat', 'Auth'],
            ['Video Classes', 'POST /api/video-classes  |  PATCH /api/video-classes/:id/status  |  POST /api/video-recordings', 'Faculty/Admin'],
            ['Video Recordings', 'POST /api/video-recordings/:id/view', 'Auth'],
            ['Attendance (QR)', 'GET /api/attendance/summary  |  POST /api/attendance/checkin', 'Auth / Student'],
            ['Attendance (QR)', 'POST /api/attendance/sessions  |  PATCH /api/attendance/sessions/:id/toggle  |  POST /api/attendance/override', 'Faculty/Admin'],
            ['Attendance Reports', 'GET /api/attendance/reports  |  GET /api/attendance/reports/export?period=...&format=csv|excel', 'Auth / Staff'],
            ['Face Recognition', 'GET /api/attendance/face-status  |  POST /api/attendance/face-enroll  |  DELETE /api/attendance/face-enrollment', 'Auth'],
            ['Face Verification', 'POST /api/attendance/face-verify  |  POST /api/attendance/face-verify-signin', 'Student / Auth'],
            ['Biometric Registry', 'GET /api/admin/biometrics  |  DELETE /api/admin/biometrics/:userId', 'Admin Only'],
            ['Academics', 'GET /api/academics/results  |  POST /api/academics/results  |  POST /api/academics/assignments', 'Auth / Staff'],
            ['Leaderboard & Quiz', 'GET /api/leaderboard  |  POST /api/quizzes/submit', 'Auth'],
            ['Free Academy', 'GET /api/academy/courses  |  GET /api/academy/courses/:id  |  POST /api/academy/lessons/:id/complete', 'Auth'],
            ['Community', 'GET /api/community/overview  |  POST /api/community/friends/request  |  PATCH /api/community/friends/:id', 'Auth'],
            ['Community', 'POST /api/community/groups  |  POST /api/community/messages  |  POST /api/community/report', 'Auth'],
            ['3-Day Discussions', 'GET/POST /api/discussions  |  POST /api/discussions/:id/replies  |  POST /api/discussions/polls/:pollId/vote', 'Auth'],
            ['3-Day Discussions', 'PATCH /api/discussions/:id/status  |  PATCH /api/discussions/schedule', 'Faculty/Admin'],
            ['Projects', 'GET/POST /api/projects  |  POST /api/projects/:id/tasks  |  PATCH /api/projects/tasks/:taskId', 'Auth'],
            ['AI Services', 'POST /api/ai/chat  |  POST /api/ai/code-assist  |  POST /api/ai/project-ideas', 'Auth'],
            ['AI Services', 'POST /api/ai/explain-doubt/:id  |  POST /api/ai/discussion-summary/:id', 'Auth'],
            ['Doubts & Feedback', 'GET/POST /api/doubts  |  POST /api/doubts/:id/faculty-reply  |  POST /api/feedback  |  GET /api/feedback/reports', 'Auth / Staff'],
            ['Industry & Alerts', 'GET /api/industry/overview  |  POST /api/industry/organizations  |  POST /api/announcements', 'Auth / Staff'],
            ['Notifications', 'GET /api/notifications  |  PATCH /api/notifications/:id/read  |  POST /api/notifications/read-all  |  PUT /api/notifications/preferences', 'Auth'],
            ['Portals & Governance', 'GET /api/faculty/overview  |  GET /api/admin/overview  |  PATCH /api/admin/users/:id/verify  |  PATCH /api/admin/reports/:id', 'Faculty / Admin'],
          ],
          [20, 64, 16]
        ),

        // ============================================================
        // 12. AI CAPABILITIES
        // ============================================================
        h1('12', 'AI Capabilities & Gemini Integration'),
        p('All artificial intelligence requests run strictly on the backend via server/ai.ts using the official @google/genai SDK (v2.4.0) Interactions API targeting model gemini-helium with store: false and low thinking latency.'),
        bullet('AI Chat & Study Assistant (/api/ai/chat): ', 'Contextual tutoring and concept clarification for engineering subjects.'),
        bullet('AI Code Assistant (/api/ai/code-assist): ', 'Debugging, optimization, and guided examples for Python, Java, C, C++, SQL, JS, and DSA.'),
        bullet('AI Doubt Explainer (/api/ai/explain-doubt/:id): ', 'Generates clear step-by-step explanations saved alongside student doubts.'),
        bullet('AI Project Ideas (/api/ai/project-ideas): ', 'Uses structured JSON schema output (response_format: application/json) to generate actionable project blueprints.'),
        bullet('AI Discussion Summarizer (/api/ai/discussion-summary/:id): ', 'Condenses 3-day multi-reply class discussions into crisp takeaways.'),
        bullet('Safe Error Handling: ', 'Gracefully returns HTTP 503 if GEMINI_API_KEY is unset, HTTP 403 on rejected keys, and HTTP 429 on quota limits without crashing or leaking secrets.'),

        new Paragraph({ children: [new PageBreak()] }),

        // ============================================================
        // 13. SEEDED DATA REFERENCE
        // ============================================================
        h1('13', 'Seeded Data & Campus Directory Reference'),

        h2('13.1 Demonstration Accounts (7 Verified Profiles)'),
        dataTable(
          ['ID', 'Name', 'Role', 'Email', 'ID / Roll No.', 'Department / Branch'],
          [
            ['1', { text: 'MSR INFINITY', bold: true }, 'admin', { text: 'msr.infinity@studyai.edu', mono: true }, 'ADM-001', 'Administration · Campus Governance'],
            ['2', { text: 'Dr. Kavita Menon', bold: true }, 'faculty', { text: 'kavita.menon@studyai.edu', mono: true }, 'FAC-CSE-14', 'CSE · Artificial Intelligence'],
            ['3', { text: 'Muwazz', bold: true }, 'student', { text: 'muwazz@studyai.edu', mono: true }, '23CS101', 'CSE · Data Science'],
            ['4', { text: 'Siva Sanjay Pavan', bold: true }, 'student', { text: 'siva.pavan@studyai.edu', mono: true }, '23CS103', 'CSE · Core'],
            ['5', { text: 'Milaf', bold: true }, 'student', { text: 'milaf@studyai.edu', mono: true }, '23CS104', 'CSE · AI & ML'],
            ['6', { text: 'Siddartha', bold: true }, 'student', { text: 'siddartha@studyai.edu', mono: true }, '23CS105', 'CSE · Cybersecurity'],
            ['7', { text: 'Rohith', bold: true }, 'student', { text: 'rohith@studyai.edu', mono: true }, '23CS106', 'CSE · Web & Cloud'],
          ],
          [5, 20, 10, 27, 13, 25]
        ),

        spacer(120),
        h2('13.2 Verified Institutions (4 Colleges)'),
        dataTable(
          ['Code', 'College Name', 'Affiliated University', 'State'],
          [
            [{ text: 'SIT-HYD', mono: true, bold: true }, 'StudyAI Institute of Technology', 'National Digital Technical University', 'Telangana'],
            [{ text: 'DCCE-02', mono: true, bold: true }, 'Deccan College of Computer Engineering', 'Telangana State Technological University', 'Telangana'],
            [{ text: 'SSAI-KA', mono: true, bold: true }, 'Sahyadri School of AI & Data Science', 'Visvesvaraya Technical University', 'Karnataka'],
            [{ text: 'CIET-AP', mono: true, bold: true }, 'Coastal Institute of Emerging Tech', 'Andhra University Affiliated', 'Andhra Pradesh'],
          ],
          [14, 34, 36, 16]
        ),

        spacer(120),
        h2('13.3 Free Programming & Technology Academy (16 Paths · 48 Lessons)'),
        dataTable(
          ['#', 'Course Path', 'Category', '#', 'Course Path', 'Category'],
          [
            ['1', 'Python', 'Programming', '9', 'SQL', 'Data & Systems'],
            ['2', 'Java', 'Programming', '10', 'Artificial Intelligence', 'AI & Data'],
            ['3', 'C Programming', 'Programming', '11', 'Machine Learning', 'AI & Data'],
            ['4', 'C++', 'Programming', '12', 'Deep Learning', 'AI & Data'],
            ['5', 'Data Structures & Algorithms', 'Core CS', '13', 'Web Development', 'Web Development'],
            ['6', 'HTML5', 'Web Development', '14', 'Database Management Systems', 'Core CS'],
            ['7', 'CSS3', 'Web Development', '15', 'Operating Systems', 'Core CS'],
            ['8', 'JavaScript', 'Web Development', '16', 'Computer Networks', 'Core CS'],
          ],
          [5, 28, 17, 5, 28, 17]
        ),
        spacer(60),
        p('Additional seeded virtual classroom content: 4 online video classes (live, scheduled, completed) with chat messages, plus 4 course-wise recorded lectures with timestamped chapters.', {
          italics: true,
          color: C_MUTED,
          size: 18,
        }),

        // ============================================================
        // 14. SECURITY & PRIVACY SAFEGUARDS
        // ============================================================
        h1('14', 'Security, Privacy & Data Protection Safeguards'),
        dataTable(
          ['Security Control', 'Implementation Detail'],
          [
            [{ text: 'Password Hashing', bold: true }, 'Per-user random 16-byte salt + Node crypto.scryptSync (64-byte derived key) verified with crypto.timingSafeEqual'],
            [{ text: 'Session Management', bold: true }, 'HMAC-SHA256 signed 7-day Bearer tokens stored strictly in React/JS memory (never localStorage or sessionStorage)'],
            [{ text: 'Biometric Encryption', bold: true }, 'AES-256-GCM with 12-byte random IV & auth tag; raw camera images never uploaded or saved; ciphertext never returned to browsers'],
            [{ text: 'Two-Step Face Gate', bold: true }, 'Face authentication always executes after primary sign-in so biometric noise can never bypass password verification'],
            [{ text: 'Rotating Attendance QR', bold: true }, '30-second HMAC-SHA256 rotating tokens verified using timing-safe comparison with minimal 6-second boundary grace'],
            [{ text: 'Role-Based Access Control', bold: true }, 'Server-side requireAuth and requireRole middleware enforce Admin-only biometric registry & Faculty/Admin override routes'],
            [{ text: 'Database Safety', bold: true }, '100% parameterized prepared SQL statements (node:sqlite) and strict Zod input validation on request bodies'],
            [{ text: 'Export & URL Safety', bold: true }, 'Spreadsheet formula neutralization in Excel (.xls) & CSV exports; video recording links allow only http:/https: protocols'],
            [{ text: 'API Key Protection', bold: true }, 'GEMINI_API_KEY and BIOMETRIC_ENCRYPTION_KEY remain strictly on the server (never exposed in client bundles)'],
          ],
          [28, 72]
        ),

        // ============================================================
        // 15. SETUP, ENVIRONMENT & DEPLOYMENT
        // ============================================================
        h1('15', 'Environment Variables, Setup & Deployment Guide'),
        dataTable(
          ['Variable Name', 'Required', 'Description'],
          [
            [{ text: 'GEMINI_API_KEY', mono: true, bold: true }, 'For AI features', 'Server-side Gemini API key configured via environment secrets (never committed)'],
            [{ text: 'APP_URL', mono: true, bold: true }, 'Runtime', 'Hosted URL injected by cloud environment for self-referential links/endpoints'],
            [{ text: 'BIOMETRIC_ENCRYPTION_KEY', mono: true, bold: true }, 'Recommended', '32+ character secret key for persistent AES-256-GCM biometric enrollments across server restarts'],
            [{ text: 'SESSION_SECRET / QR_SECRET', mono: true }, 'Optional', '16+ char secrets; falls back to strong in-memory random 32-byte keys if unset'],
          ],
          [30, 16, 54]
        ),
        spacer(100),
        h2('15.1 Key NPM Scripts'),
        bullet('npm run dev  →  ', 'Starts the full-stack dev server on http://localhost:3000 (tsx server.ts with Vite middleware).'),
        bullet('npm run lint  →  ', 'Runs TypeScript strict type verification (tsc --noEmit).'),
        bullet('npm run build  →  ', 'Compiles optimized production SPA bundle into dist/ (with lazy-loaded 3D chunk).'),
        bullet('npm run start  →  ', 'Runs the production server (tsx server.ts) serving dist/ and /api/*.'),

        // ============================================================
        // 16. VERIFICATION SUMMARY
        // ============================================================
        h1('16', 'Verification & Testing Summary'),
        bullet('Production Build & Type Check: ', 'Both vite build and tsc --noEmit pass with zero errors; IceBlueBackground3D is code-split cleanly into its own lazy chunk.'),
        bullet('Authentication & RBAC Verification: ', 'All 7 demo accounts authenticate properly; students and faculty receive HTTP 403 on Admin-only /api/admin/biometrics and students receive HTTP 403 on POST /api/video-classes.'),
        bullet('Biometric & Anti-Spoofing Verification: ', 'Verified end-to-end enrollment (AES-256-GCM), status query (no crypto fields leaked), low-liveness spoof rejection (HTTP 400), mismatch rejection (HTTP 401), sign-in match & linkage, and permanent biometric deletion.'),
        bullet('Reports & Security Checks: ', 'Verified monthly report aggregation, SpreadsheetML Excel (.xls) output, UTF-8 BOM CSV output, and rejection of unsafe javascript: recording URLs (HTTP 400).'),

        // ============================================================
        // 17. FUTURE ENHANCEMENTS
        // ============================================================
        h1('17', 'Recommended Future Enhancements'),
        bullet('Full WebRTC Multi-Peer Rooms: ', 'Connect live video classrooms to a signaling server / SFU (e.g., LiveKit or Mediasoup) for real multi-user audio/video streaming across separate devices.'),
        bullet('Persistent Cloud Database: ', 'Optionally migrate from embedded SQLite to managed PostgreSQL/Cloud SQL for multi-instance horizontal scaling.'),
        bullet('Deep Learning Face Embeddings: ', 'Upgrade the lightweight browser 64-D luminance vector to an on-device neural face embedding model (e.g., ONNX/TF.js) while preserving AES-256-GCM server encryption.'),
        bullet('Official DigiLocker & SSO OAuth: ', 'Connect verified institutional OAuth/DigiLocker APIs for automated credential and transcript verification.'),
        bullet('Automated Certificates & Push Alerts: ', 'Add server-signed downloadable PDF academy certificates and Web Push notifications for upcoming live classes.'),
      ],
    },
  ],
});

// Ensure output folders exist and write .docx
const outPublicDir = path.resolve(process.cwd(), 'public');
fs.mkdirSync(outPublicDir, { recursive: true });
const publicPath = path.join(outPublicDir, 'StudyAI_Smart_Campus_Documentation.docx');
const rootPath = path.resolve(process.cwd(), 'StudyAI_Smart_Campus_Documentation.docx');

const buffer = await Packer.toBuffer(doc);
fs.writeFileSync(publicPath, buffer);
fs.writeFileSync(rootPath, buffer);
console.log(`DOCX created successfully (${buffer.length} bytes):`);
console.log(`  - ${publicPath}`);
console.log(`  - ${rootPath}`);
