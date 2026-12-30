# Academia HQ

**A complete, multi-school management platform for Nigerian schools** — CBT examinations, student management, attendance, fee tracking, grade reports, timetable scheduling and real-time email notifications, all in one production-ready web application.

🌐 **Live:** [academiahq.pro](https://academiahq.pro)
📞 **Support:** [+2349039580317](https://wa.me/2349039580317)
📧 **Email:** support@academiahq.pro

---

## Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Tech Stack](#tech-stack)
- [User Roles](#user-roles)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [Supabase Setup](#supabase-setup)
- [Authentication Security Status](#authentication-security-status)
- [Edge Functions](#edge-functions)
- [Email Notifications](#email-notifications)
- [Deployment](#deployment)
- [Database Migrations](#database-migrations)
- [Contact](#contact--support)

---

## Overview

Academia HQ is a multi-tenant SaaS platform where each school gets its own branded portal, isolated data and unique login URL (`/school/:slug`). A single Super Admin manages all schools, subscriptions and outreach officers from a central dashboard, while each school's admin manages everything within their own school independently.

The platform supports both **objective (MCQ) CBT exams** and **theory-based exams**, with anti-cheat enforcement, automatic grading, result publication and email notifications at every step.

---

## Features

### Multi-School Architecture
- Each school has a unique slug-based login URL and fully isolated data
- Super admin creates and manages all schools from one dashboard
- Per-school branding: custom name and logo
- Subscription management with `active`, `grace`, `restricted` and `suspended` states

### CBT Examinations
- Create timed objective (MCQ) and theory exams per subject and class
- Rich question editor with LaTeX/KaTeX math support
- Anti-cheat enforcement: fullscreen lock, tab-switch detection, right-click and keyboard shortcut blocking
- Configurable violation limit before auto-submit (default: 3)
- Automatic grading for objective exams; manual marking for theory
- Exam review panel for instructors to grade theory submissions

### Student & User Management
- Enroll students with class assignment, username/password login and profile details
- Manage instructors with granular permission control (subject-scoped or class-scoped)
- Manage parents and link them to their children for notifications
- Welcome emails sent automatically on account creation

### Timetable & Attendance
- Build weekly class timetables per session and term
- Mark daily attendance per class; absent notifications sent to parents instantly
- Attendance history viewable by admin and instructors

### Fee Management
- Define fee types and record payments per student
- Track outstanding balances and generate debtor lists
- Payment confirmation emails sent to students and parents
- Student fee drawer for quick per-student fee history

### Grades & Report Cards
- Record grades per subject, class and term
- Generate printable PDF report cards per student
- Grade publication triggers email notifications to students and parents

### Announcements
- Post announcements school-wide or targeted to specific classes
- Supports rich text content via built-in editor
- Announcement emails sent to all relevant users instantly

### Email Notifications (via Resend)
- All notifications are toggleable per school via the Settings panel
- Covers: announcements, exam published, exam result, fee payment, attendance absent, grades published (students), grades published (parents), welcome email
- Powered by Supabase Edge Functions and the Resend API

### Role-Based Access Control
- `super_admin` — platform-wide control
- `admin` — full school management
- `instructor` — subject or class scoped (configurable)
- `student` — exam taking, results, timetable, fees view
- `parent` — child performance, attendance, fee status
- `outreach_officer` — school acquisition tracking and earnings

### Subscription System
- Plans: Basic, Standard, Premium
- Status auto-computed from expiry date: active → grace (7 days) → restricted (14 days) → suspended
- Super admin can manually override subscription status
- Subscription history logged per school

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18, TypeScript, Vite (SWC) |
| Routing | React Router v6 |
| UI Components | shadcn/ui + Radix UI primitives |
| Styling | Tailwind CSS v3 |
| Animations | Framer Motion |
| Forms | React Hook Form + Zod |
| Data Fetching | TanStack Query v5 |
| Charts | Recharts |
| Math Rendering | KaTeX |
| Backend / DB | Supabase (PostgreSQL + Row Level Security) |
| Auth | Supabase Auth |
| Edge Functions | Deno (Supabase Edge Functions) |
| Email | Resend API |
| File Storage | Supabase Storage |
| Deployment | Vercel |
| Service Worker | Custom offline-first PWA shell |

---

## User Roles

| Role | Login URL | Access |
|---|---|---|
| Super Admin | `/super-admin/login` | All schools, subscriptions, outreach officers, implementation requests |
| School Admin | `/school/:slug` → admin login | Full school: students, instructors, exams, fees, grades, settings |
| Instructor | `/school/:slug` → admin login | Subject/class scoped: exams, grades, attendance, announcements |
| Student | `/school/:slug` → student login | Exams, results, timetable, fee status, announcements |
| Parent | `/school/:slug` → admin login | Child's attendance, grades, fees, announcements |
| Outreach Officer | `/outreach/login` | Schools acquired, commission earnings |

---

## Project Structure

```
ace-exam-portal/
├── public/
│   ├── favicon.ico
│   ├── robots.txt
│   ├── sitemap.xml
│   └── sw.js                        # Service worker (offline-first PWA)
├── src/
│   ├── components/
│   │   ├── ui/                      # shadcn/ui component library
│   │   ├── Calculator.tsx           # In-exam scientific calculator
│   │   ├── DashboardLayout.tsx      # Shared admin/instructor layout
│   │   ├── InstructorAssignments.tsx
│   │   ├── ReportCard.tsx           # Printable PDF report card
│   │   ├── RequestDemoSection.tsx   # Homepage implementation request form
│   │   ├── RichTextEditor.tsx       # Announcement rich text editor
│   │   ├── SubscriptionGuard.tsx    # Blocks restricted schools
│   │   └── SuperAdminLayout.tsx
│   ├── hooks/
│   │   ├── useInstructorPermissions.ts
│   │   ├── useInstructorRoles.ts
│   │   ├── useSchoolSettings.ts
│   │   └── useSubscription.ts
│   ├── lib/
│   │   ├── auth.tsx                 # Auth context and role resolution
│   │   ├── email.ts                 # All email template functions + sendEmail()
│   │   └── utils.ts
│   ├── pages/
│   │   ├── Index.tsx                # Public homepage
│   │   ├── admin/                   # School admin pages
│   │   │   ├── AdminDashboard.tsx
│   │   │   ├── Announcements.tsx
│   │   │   ├── Attendance.tsx
│   │   │   ├── Classes.tsx
│   │   │   ├── Debtors.tsx
│   │   │   ├── ExamReview.tsx
│   │   │   ├── Exams.tsx
│   │   │   ├── Fees.tsx
│   │   │   ├── Grades.tsx
│   │   │   ├── Instructors.tsx
│   │   │   ├── Parents.tsx
│   │   │   ├── Questions.tsx
│   │   │   ├── Results.tsx
│   │   │   ├── Sessions.tsx
│   │   │   ├── Settings.tsx
│   │   │   ├── Students.tsx
│   │   │   ├── Subjects.tsx
│   │   │   ├── TheoryQuestions.tsx
│   │   │   └── Timetable.tsx
│   │   ├── student/                 # Student portal
│   │   │   ├── StudentDashboard.tsx
│   │   │   ├── StudentExams.tsx
│   │   │   ├── StudentResults.tsx
│   │   │   ├── TakeExam.tsx
│   │   │   └── ViewTheoryExam.tsx
│   │   ├── super-admin/             # Platform admin
│   │   │   ├── ImplementationRequests.tsx
│   │   │   ├── OutreachOfficers.tsx
│   │   │   ├── SuperAdminDashboard.tsx
│   │   │   ├── SuperAdminSubscriptions.tsx
│   │   │   └── SuperAdminUsers.tsx
│   │   ├── instructor/
│   │   ├── parent/
│   │   └── outreach/
│   └── integrations/
│       └── supabase/
│           ├── client.ts
│           └── types.ts             # Auto-generated DB types
├── supabase/
│   ├── functions/
│   │   ├── send-email/              # Resend email dispatcher
│   │   ├── manage-student/          # Creates student auth accounts
│   │   ├── manage-instructor/       # Creates instructor auth accounts
│   │   ├── manage-parent/           # Creates parent auth accounts
│   │   └── manage-school-admin/     # Creates school admin auth accounts
│   └── migrations/                  # 29 sequential SQL migrations
├── index.html                       # SEO-optimised entry point
├── vercel.json                      # SPA rewrite rules for Vercel
├── vite.config.ts
├── tailwind.config.ts
└── tsconfig.json
```

---

## Getting Started

### Prerequisites

- Node.js 18+ or [Bun](https://bun.sh)
- A [Supabase](https://supabase.com) project
- A [Resend](https://resend.com) account with a verified sending domain

### Local Development

```bash
# 1. Clone the repository
git clone https://github.com/your-org/ace-exam-portal.git
cd ace-exam-portal

# 2. Install dependencies
npm install
# or
bun install

# 3. Configure environment variables
cp .env.example .env
# Then edit .env with your Supabase credentials

# 4. Start the development server
npm run dev
# or
bun dev
```

The app will be available at `http://localhost:8080`.

---

## Environment Variables

Create a `.env` file in the project root:

```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-supabase-anon-key
VITE_PUBLIC_REQUEST_PROXY_URL=https://your-worker.example.workers.dev/public-requests
```

> The Supabase anon key is safe to expose in the browser. All data access is controlled by Row Level Security (RLS) policies in PostgreSQL — never by the client key.

`VITE_PUBLIC_REQUEST_PROXY_URL` is the Cloudflare Worker base URL ending in `/public-requests`. Public school-registration and implementation submissions must use this proxy; direct browser calls to their Supabase Edge Functions are rejected because they lack a trusted client-IP assertion.

---

## Supabase Setup

### 1. Run all migrations

In the Supabase Dashboard → **SQL Editor**, run each file from `supabase/migrations/` in chronological order. The timestamp prefix in each filename ensures correct ordering.

### 2. Set Edge Function secrets

In **Supabase Dashboard → Project Settings → Edge Functions → Secrets**, add:

| Key | Value |
|---|---|
| `RESEND_API_KEY` | Your Resend API key (starts with `re_`) |
| `EMAIL_INVOKE_SECRET` | Long random shared secret used only by server-side Edge Functions to authenticate to `send-email` |
| `PUBLIC_REQUEST_RATE_LIMIT_HMAC_SECRET` | Random secret of at least 32 bytes, shared with the public-request Cloudflare Worker |

Supabase provides `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions. Ensure `SUPABASE_ANON_KEY` is the legacy JWT-form anon key required by `verify_jwt` and the internal dispatcher. Never add the service-role key, `EMAIL_INVOKE_SECRET`, or HMAC secret to a `VITE_` variable.

### Public request trusted proxy

The public school registration and implementation-request functions require a signed client-IP assertion from a trusted Cloudflare Worker. Do not expose the Supabase Edge Function URLs as the browser form endpoint and do not forward a browser-supplied IP header as trusted identity.

Deploy `cloudflare/public-request-proxy.ts` as a Cloudflare Worker and configure these Worker variables/secrets:

| Worker binding | Type | Required value |
|---|---|---|
| `SUPABASE_URL` | Variable | This project's HTTPS Supabase URL |
| `SUPABASE_ANON_KEY` | Secret | The legacy JWT-form Supabase anon key. The functions have `verify_jwt = true` and require this key as a Bearer JWT; a newer `sb_publishable_...` key is not a JWT. |
| `PUBLIC_REQUEST_RATE_LIMIT_HMAC_SECRET` | Secret | Same random value set in Supabase Edge Function secrets; at least 32 bytes |
| `ALLOWED_ORIGINS` | Variable | Comma-separated exact browser origins, such as `https://academiahq.pro,https://www.academiahq.pro`; add only origins actually used |

Expose the Worker route as `/public-requests/<function-name>` and set `VITE_PUBLIC_REQUEST_PROXY_URL` to the Worker origin plus `/public-requests`. The Worker derives the IP from Cloudflare's edge-provided `CF-Connecting-IP`, signs it with a timestamp, limits request-body size, and forwards only the two allowed public request functions. If Cloudflare is not the trusted ingress, configure an equivalent proxy that overwrites/derives client IP at the trusted edge and produces the same HMAC assertion; never trust an unsigned forwarded header.

Apply the public request rate-limit migration before deploying the updated Edge Functions. The SQL RPC uses the HMAC identifiers and remains executable only by `service_role`. No rate-limit IP can be established when requests bypass the trusted proxy, so those requests fail closed.

Password setup emails use Supabase Auth recovery links. Add `https://academiahq.pro/auth/set-password` to **Authentication → URL Configuration → Redirect URLs** in the Supabase Dashboard; do not broaden the redirect allow-list to arbitrary domains.

### 3. Deploy Edge Functions

```bash
# Install Supabase CLI
npm install -g supabase

# Authenticate
supabase login

# Link to your project
supabase link --project-ref your-project-ref

# Deploy all functions
supabase functions deploy send-email
supabase functions deploy send-notification-email
supabase functions deploy handle-school-registration
supabase functions deploy notify-implementation-request
supabase functions deploy approve-school-registration
supabase functions deploy manage-student
supabase functions deploy manage-instructor
supabase functions deploy manage-parent
supabase functions deploy manage-school-admin
```

### 4. Create storage bucket

In Supabase Dashboard → **Storage**, create a public bucket named `school-assets`. This stores school logo uploads.

---

## Authentication Security Status

Strict per-account login lockout is deferred while Academia HQ uses the Supabase Free plan. Supabase's Password Verification Attempt Auth Hook, which is required to enforce the policy server-side for the existing Auth flow, is available on Teams and Enterprise plans.

No frontend login attempt counter or Edge Function-only login wrapper is used as a substitute. Supabase's standard Auth rate limits are IP-based and do not provide the requested per-account failed-attempt lockout. Revisit this feature if the project moves to a plan that supports the Auth Hook.

---

## Edge Functions

All functions are written in Deno TypeScript and run on the Supabase Edge runtime.

| Function | Purpose |
|---|---|
| `send-email` | Internal-only Resend dispatcher. Requires the server-side `EMAIL_INVOKE_SECRET`; browser clients must use purpose-specific notification operations. |
| `send-notification-email` | Authenticated structured notifications, with server-side recipient resolution, authorization, templates and password setup links. |
| `handle-school-registration` | Validates and stores public registration requests, applies rate limits and sends request notifications. Requires the trusted proxy for client-IP assertions. |
| `notify-implementation-request` | Validates and stores public implementation requests, applies rate limits and sends request notifications. Requires the trusted proxy for client-IP assertions. |
| `approve-school-registration` | Super Admin-only registration approval, school-admin account creation and password setup email. |
| `manage-student` | Creates a student auth account in `auth.users`, inserts their profile and assigns the `student` role. |
| `manage-instructor` | Creates an instructor auth account with configurable subject and class permissions. |
| `manage-parent` | Creates a parent account and links them to student children. |
| `manage-school-admin` | Creates a school admin account scoped to a specific school. |

All user-management functions use the **service role key** server-side so they can write to `auth.users` securely without exposing the key to the browser.

---

## Email Notifications

### How the flow works

1. A school action occurs (for example, an administrator records a fee payment).
2. The frontend checks the relevant school notification setting and invokes `send-notification-email` with the event or user IDs.
3. The Edge Function authenticates and authorizes the caller, resolves recipients and message content from Supabase records, and renders the email server-side.
4. It calls the internal-only `send-email` Edge Function, which forwards messages to Resend in batches of up to 50 recipients.
5. Delivery uses stable idempotency keys so retries do not create duplicate messages.

The browser never chooses notification recipients or supplies notification HTML. Public school-registration and implementation-request emails are handled by their respective Edge Functions and use server-controlled recipients, trusted-proxy IP verification, rate limits, delivery claims, and Resend idempotency.

### Notification settings

| Setting Key | Trigger Event |
|---|---|
| `notify_announcement` | Announcement posted |
| `notify_exam_published` | Exam published to students |
| `notify_exam_result` | Exam results released |
| `notify_fee_payment` | Fee payment recorded |
| `notify_attendance_absent` | Student marked absent |
| `notify_grades_published` | Grades entered — student notification |
| `notify_grades_parent` | Grades entered — parent notification |
| `notify_welcome_email` | New instructor or student account created |

All settings are toggled per school under **Admin → Settings → Email Notifications**.

---

## Deployment

The app deploys to **Vercel** as a static SPA. The `vercel.json` at the project root rewrites all routes to `index.html` so React Router handles client-side navigation:

```json
{
  "rewrites": [
    { "source": "/(.*)", "destination": "/index.html" }
  ]
}
```

### Deploy via CLI

```bash
npm install -g vercel
vercel --prod
```

Or connect the GitHub repository in the [Vercel Dashboard](https://vercel.com/dashboard) for automatic deployments on every push to `main`.

### Production build

```bash
npm run build
# Output: dist/
```

---

## Database Migrations

There are **29 SQL migrations** in `supabase/migrations/`, covering:

- Core schema: `schools`, `profiles`, `user_roles`, `classes`, `subjects`, `sessions`
- Exam system: `exams`, `questions`, `exam_attempts`, theory submissions
- Academic: `grades`, `attendance`, `announcements`, `timetable`
- Financial: `fees`, `subscriptions`, debtor tracking
- Permissions: `instructor_permissions`, `instructor_subjects`, `class_instructors`
- Email helpers: `get_user_emails_by_ids`, `get_email_by_user_id`, `get_school_students_only` (SECURITY DEFINER RPCs)
- Subscription system: status computation and refresh functions
- Row Level Security policies for every table

To apply migrations to an existing Supabase project, run each `.sql` file in the Supabase SQL Editor in timestamp order.

---

## Contact & Support

| Channel | Details |
|---|---|
| WhatsApp | [+2349039580317](https://wa.me/2349039580317) |
| Email | support@academiahq.pro |
| Website | [academiahq.pro](https://academiahq.pro) |

---

*© 2026 Academia HQ. All rights reserved.*
