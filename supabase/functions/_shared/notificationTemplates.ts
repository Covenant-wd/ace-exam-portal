export type NotificationEmailType =
  | "admin_welcome"
  | "instructor_welcome"
  | "parent_welcome"
  | "announcement"
  | "exam_result"
  | "fee_payment"
  | "absence"
  | "student_welcome"
  | "exam_published"
  | "grades_published"
  | "outreach_welcome"
  | "platform_broadcast";

type EmailData = Record<string, unknown>;

const APP_ORIGIN = "https://academiahq.pro";
const HTML_ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeEmailHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (character) => HTML_ENTITIES[character] ?? character);
}

function safePath(path: string): string {
  if (!path.startsWith("/") || path.startsWith("//") || /[\r\n]/.test(path)) {
    throw new Error("Email link path is invalid.");
  }
  const url = new URL(path, APP_ORIGIN);
  if (url.origin !== APP_ORIGIN) throw new Error("Email link origin is invalid.");
  return url.toString();
}

function button(text: string, path: string): string {
  const href = escapeEmailHtml(safePath(path));
  return `<a href="${href}" style="display:inline-block;margin-top:20px;padding:12px 28px;background:linear-gradient(135deg,#7c3aed,#2563eb);color:#fff;text-decoration:none;border-radius:10px;font-size:14px;font-weight:600;">${escapeEmailHtml(text)}</a>`;
}

function setupButton(value: unknown): string {
  if (typeof value !== "string") throw new Error("Account setup link is unavailable.");
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error("Account setup link is invalid.");
  }
  return `<a href="${escapeEmailHtml(url.toString())}" style="display:inline-block;margin-top:20px;padding:12px 28px;background:linear-gradient(135deg,#7c3aed,#2563eb);color:#fff;text-decoration:none;border-radius:10px;font-size:14px;font-weight:600;">Set Up Your Password</a>`;
}

function shell(content: string, schoolName: string): string {
  const escapedSchoolName = escapeEmailHtml(schoolName);
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;padding:0;background:#f5f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;"><table width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px;"><tr><td align="center"><table width="100%" style="max-width:560px;background:#fff;border-radius:16px;overflow:hidden;"><tr><td style="background:linear-gradient(135deg,#7c3aed,#2563eb);padding:32px 40px;text-align:center;"><p style="margin:0;font-size:20px;font-weight:800;color:#fff;">${escapedSchoolName}</p><p style="margin:6px 0 0;font-size:12px;color:rgba(255,255,255,.7);">Powered by Academia HQ</p></td></tr><tr><td style="padding:36px 40px;">${content}</td></tr><tr><td style="padding:20px 40px;border-top:1px solid #f0f0f0;text-align:center;"><p style="margin:0;font-size:12px;color:#999;">This is an automated message from ${escapedSchoolName} via Academia HQ.</p></td></tr></table></td></tr></table></body></html>`;
}

function heading(value: string): string {
  return `<h1 style="margin:0 0 8px;font-size:22px;font-weight:800;color:#111;">${escapeEmailHtml(value)}</h1>`;
}

function paragraph(value: string): string {
  return `<p style="margin:8px 0;font-size:15px;color:#444;line-height:1.6;">${value}</p>`;
}

function rows(items: Array<[string, unknown]>): string {
  const content = items
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .map(([label, value]) => `<tr><td style="padding:8px 16px;font-size:13px;color:#666;font-weight:500;width:40%;">${escapeEmailHtml(label)}</td><td style="padding:8px 16px;font-size:13px;color:#111;font-weight:600;">${escapeEmailHtml(value)}</td></tr>`)
    .join("");
  return `<table style="width:100%;background:#f8f8fc;border-radius:10px;margin:16px 0;border-collapse:collapse;">${content}</table>`;
}

function cleanSubject(value: string): string {
  const subject = value.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 200);
  if (!subject) throw new Error("Email subject is invalid.");
  return subject;
}

function formatDate(value: unknown): string {
  const date = new Date(String(value ?? ""));
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("en-GB");
}

export function renderNotificationEmail(
  type: NotificationEmailType,
  schoolName: string,
  data: EmailData,
): { subject: string; html: string } {
  let subject: string;
  let content: string;

  switch (type) {
    case "admin_welcome":
    case "instructor_welcome":
    case "student_welcome": {
      const role = type === "admin_welcome" ? "School Admin" : type === "instructor_welcome" ? "Instructor" : "Student";
      const name = escapeEmailHtml(data.name);
      const safeSchool = escapeEmailHtml(schoolName);
      const loginPath = type === "admin_welcome"
        ? `/school/${encodeURIComponent(String(data.schoolSlug))}`
        : type === "instructor_welcome"
        ? "/instructor/dashboard"
        : "/student";
      const loginLabel = type === "admin_welcome" ? "Log In to Admin Panel" : type === "instructor_welcome" ? "Log In as Instructor" : "Log In to Student Portal";
      const title = type === "instructor_welcome" ? "You've been added as an Instructor! 👋" : `Welcome to ${schoolName}! 🎉`;
      const details: Array<[string, unknown]> = [
        ["Role", role],
        ["Email", data.email],
        ...(type === "student_welcome" && data.username ? [["Username", data.username] as [string, unknown]] : []),
        ["School", schoolName],
      ];
      content = `${heading(title)}${paragraph(`Hi ${name}, your ${escapeEmailHtml(role.toLowerCase())} account has been created for <strong>${safeSchool}</strong> on Academia HQ.`)}${rows(details)}${paragraph("Set a secure password using the link below. For your security, this link can only be used once.")}${setupButton(data.setupUrl)}${button(loginLabel, loginPath)}`;
      subject = `Welcome to ${schoolName} — ${role} Account Created`;
      break;
    }
    case "parent_welcome":
      content = `${heading(`Welcome to ${schoolName} Parent Portal! 👨‍👩‍👧`)}${paragraph(`Hi ${escapeEmailHtml(data.name)}, your parent account has been created on Academia HQ for <strong>${escapeEmailHtml(schoolName)}</strong>.`)}${rows([["Username", data.username], ["Child(ren)", data.children], ["School", schoolName]])}${paragraph("Set a secure password to access your child's attendance, grades, exam results, and fee payments.")}${setupButton(data.setupUrl)}${button("Log In to Parent Portal", "/parent")}`;
      subject = `${schoolName} — Parent Portal Access`;
      break;
    case "announcement":
      content = `${heading("📢 New Announcement")}${paragraph(`<strong>${escapeEmailHtml(schoolName)}</strong> has posted a new announcement:`)}<div style="background:#f8f8fc;border-left:4px solid #7c3aed;padding:16px 20px;margin:16px 0;"><p style="font-size:16px;font-weight:700;color:#111;">${escapeEmailHtml(data.title)}</p><p style="font-size:14px;color:#555;line-height:1.6;">${escapeEmailHtml(data.content).replace(/\r?\n/g, "<br/>")}</p></div>${button("View on Portal", "/")}`;
      subject = `${schoolName} — ${String(data.title ?? "")}`;
      break;
    case "exam_result": {
      const total = Number(data.totalQuestions);
      const score = Number(data.score);
      const percentage = total > 0 ? Math.round((score / total) * 100) : 0;
      const result = percentage >= 50 ? "PASS" : "FAIL";
      content = `${heading("Exam Result Available 📝")}${paragraph(`Hi ${escapeEmailHtml(data.recipientName)}, the result for <strong>${escapeEmailHtml(data.examTitle)}</strong> is now available.`)}${rows([["Student", data.studentName], ["Exam", data.examTitle], ["Score", `${score} / ${total}`], ["Percentage", `${percentage}%`], ["Result", result]])}${button("View Full Result", "/student/results")}`;
      subject = `${schoolName} — Exam Result: ${String(data.examTitle ?? "")}`;
      break;
    }
    case "fee_payment":
      content = `${heading("Fee Payment Recorded 💳")}${paragraph(`Hi ${escapeEmailHtml(data.studentName)}, a fee payment has been recorded for <strong>${escapeEmailHtml(data.studentName)}</strong>.`)}${rows([["Student", data.studentName], ["Fee", data.feeName], ["Amount Paid", `₦${Number(data.amountPaid).toLocaleString()}`], ["Date", formatDate(data.paymentDate)], ["Receipt No.", data.receiptNumber]])}${button("View Payment Details", "/admin/fees")}`;
      subject = `${schoolName} — Fee Payment: ${String(data.feeName ?? "")}`;
      break;
    case "absence":
      content = `${heading("Absence Notification ⚠️")}${paragraph(`Dear ${escapeEmailHtml(data.parentName)}, this is to inform you that <strong>${escapeEmailHtml(data.studentName)}</strong> was marked absent today.`)}${rows([["Student", data.studentName], ["Class", data.className], ["Date", formatDate(data.date)], ["Status", "Absent"]])}${paragraph("If this is an error or your child was excused, please contact the school.")}${button("View Attendance Record", "/parent")}`;
      subject = `${schoolName} — Absence Alert: ${String(data.studentName ?? "")}`;
      break;
    case "exam_published":
      content = `${heading("New Exam Available 📝")}${paragraph(`A new exam has been published on <strong>${escapeEmailHtml(schoolName)}</strong>.`)}${rows([["Exam", data.examTitle], ["Subject", data.subjectName], ["Duration", `${data.durationMinutes} minutes`]])}${paragraph("Log in to your student portal to view and take the exam.")}${button("View Exams", "/student/exams")}`;
      subject = `${schoolName} — New Exam: ${String(data.examTitle ?? "")}`;
      break;
    case "grades_published":
      content = `${heading("Grades Updated 📊")}${paragraph(`Hi ${escapeEmailHtml(data.recipientName)}, grades have been published for <strong>${escapeEmailHtml(schoolName)}</strong>.`)}${rows([["Subject", data.subjectName], ["Category", data.categoryName], ["Class", data.className]])}${paragraph("Log in to view the detailed scores and report card.")}${button("View Grades", data.audience === "parents" ? "/parent" : "/student/results")}`;
      subject = `${schoolName} — Grades Published: ${String(data.subjectName ?? "")}`;
      break;
    case "outreach_welcome":
      content = `${heading("Welcome to Academia HQ! 🤝")}${paragraph(`Hi ${escapeEmailHtml(data.name)}, you've been added as an <strong>Outreach Officer</strong> on Academia HQ.`)}${rows([["Role", "Outreach Officer"], ["Email", data.email]])}${paragraph("Set a secure password using the link below. For your security, this link can only be used once.")}${setupButton(data.setupUrl)}${button("Log In to Outreach Portal", "/outreach/login")}`;
      subject = "Welcome to Academia HQ — Outreach Officer Account Created";
      schoolName = "Academia HQ";
      break;
    case "platform_broadcast":
      content = `${heading(String(data.subject))}${paragraph(escapeEmailHtml(data.message).replace(/\r?\n/g, "<br/>"))}${button("Log In to Academia HQ", "/")}${paragraph('<span style="color:#999;font-size:13px;">This message was sent to you by the Academia HQ team.</span>')}`;
      subject = String(data.subject);
      schoolName = "Academia HQ";
      break;
  }

  return { subject: cleanSubject(subject), html: shell(content, schoolName) };
}
