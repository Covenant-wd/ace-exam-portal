import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { sendInternalEmail } from "../_shared/internalEmail.ts";
import {
  renderNotificationEmail,
  type NotificationEmailType,
} from "../_shared/notificationTemplates.ts";
import { readJsonObject, RequestBodyError } from "../_shared/requestJson.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const EMAIL_TYPES = new Set<NotificationEmailType>([
  "admin_welcome",
  "instructor_welcome",
  "parent_welcome",
  "announcement",
  "exam_result",
  "fee_payment",
  "absence",
  "student_welcome",
  "exam_published",
  "grades_published",
  "outreach_welcome",
  "platform_broadcast",
]);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INSTRUCTOR_PERMISSIONS = {
  student_welcome: "can_manage_students",
  announcement: "can_post_announcements",
  exam_result: "can_view_results",
  fee_payment: "can_manage_fees",
  absence: "can_mark_attendance",
  exam_published: "can_manage_exams",
  grades_published: "can_manage_grades",
} as const;

type AdminClient = ReturnType<typeof createClient>;
type JsonRecord = Record<string, unknown>;

interface Caller {
  id: string;
  isSuperAdmin: boolean;
  adminSchoolIds: Set<string>;
  instructorSchoolIds: Set<string>;
}

class EmailDeliveryError extends Error {}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

function hasOnlyKeys(body: JsonRecord, allowed: string[]): boolean {
  return Object.keys(body).every((key) => allowed.includes(key));
}

function requiredText(value: unknown, maxLength: number): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= maxLength;
}

async function getCaller(
  supabaseAdmin: AdminClient,
  userId: string,
): Promise<Caller> {
  const { data: roleRows, error } = await supabaseAdmin
    .from("user_roles")
    .select("role, school_id")
    .eq("user_id", userId);
  if (error || !roleRows?.length) throw new Error("Caller has no valid application role.");

  const rows = roleRows as Array<{ role: string; school_id: string | null }>;
  return {
    id: userId,
    isSuperAdmin: rows.some((row) => row.role === "super_admin"),
    adminSchoolIds: new Set(
      rows.filter((row) => row.role === "admin" && row.school_id).map((row) => row.school_id!),
    ),
    instructorSchoolIds: new Set(
      rows.filter((row) => row.role === "instructor" && row.school_id).map((row) => row.school_id!),
    ),
  };
}

async function getSchool(
  supabaseAdmin: AdminClient,
  schoolId: string,
): Promise<{ id: string; name: string; slug: string | null }> {
  const { data, error } = await supabaseAdmin
    .from("schools")
    .select("id, name, slug")
    .eq("id", schoolId)
    .maybeSingle();
  if (error || !data) throw new Error("School record is unavailable.");
  return data as { id: string; name: string; slug: string | null };
}

async function getProfile(supabaseAdmin: AdminClient, userId: string): Promise<JsonRecord> {
  const profiles = await getProfiles(supabaseAdmin, [userId]);
  const profile = profiles.get(userId);
  if (!profile) throw new Error("User profile is unavailable.");
  return profile;
}

async function getProfiles(
  supabaseAdmin: AdminClient,
  userIds: string[],
): Promise<Map<string, JsonRecord>> {
  const ids = [...new Set(userIds)];
  if (!ids.length) return new Map();
  const { data, error } = await supabaseAdmin
    .from("profiles")
    .select("*")
    .in("user_id", ids);
  if (error) throw new Error("User profiles are unavailable.");
  return new Map(
    ((data ?? []) as Array<Record<string, unknown>>)
      .map((profile) => [String(profile.user_id), profile as JsonRecord]),
  );
}

async function getUserEmail(supabaseAdmin: AdminClient, userId: string): Promise<string> {
  const { data, error } = await supabaseAdmin.auth.admin.getUserById(userId);
  const email = data.user?.email?.trim().toLowerCase();
  if (error || !email || !EMAIL_PATTERN.test(email) || email.length > 254) {
    throw new Error("A verified recipient email is unavailable.");
  }
  return email;
}

async function getUserRoles(
  supabaseAdmin: AdminClient,
  userId: string,
  schoolId: string,
): Promise<string[]> {
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("school_id", schoolId);
  if (error) throw new Error("Recipient role could not be verified.");
  return ((data ?? []) as Array<{ role: string }>).map((row) => row.role);
}

async function hasAdminAccess(caller: Caller, schoolId: string): Promise<boolean> {
  if (caller.isSuperAdmin) return true;
  return caller.adminSchoolIds.has(schoolId);
}

async function authorizeSchoolEvent(
  supabaseAdmin: AdminClient,
  caller: Caller,
  emailType: NotificationEmailType,
  schoolId: string,
  classId?: string | null,
): Promise<void> {
  if (await hasAdminAccess(caller, schoolId)) return;
  const permission = INSTRUCTOR_PERMISSIONS[emailType as keyof typeof INSTRUCTOR_PERMISSIONS];
  if (
    !permission ||
    !caller.instructorSchoolIds.has(schoolId) ||
    !classId
  ) {
    throw new Error("Not authorized for this school notification.");
  }

  const { data: assignment, error: assignmentError } = await supabaseAdmin
    .from("class_instructors")
    .select("id")
    .eq("instructor_id", caller.id)
    .eq("class_id", classId)
    .eq("school_id", schoolId)
    .maybeSingle();
  const { data: instructorPermission, error: permissionError } = await supabaseAdmin
    .from("instructor_permissions")
    .select(permission)
    .eq("instructor_id", caller.id)
    .eq("school_id", schoolId)
    .maybeSingle();
  if (
    assignmentError ||
    permissionError ||
    !assignment ||
    !instructorPermission ||
    (instructorPermission as Record<string, unknown>)[permission] !== true
  ) {
    throw new Error("Instructor is not authorized for this class notification.");
  }
}

async function getClass(
  supabaseAdmin: AdminClient,
  classId: string,
): Promise<{ id: string; name: string; school_id: string }> {
  const { data, error } = await supabaseAdmin
    .from("classes")
    .select("id, name, school_id")
    .eq("id", classId)
    .maybeSingle();
  if (error || !data) throw new Error("Class record is unavailable.");
  return data as { id: string; name: string; school_id: string };
}

async function getParentIds(supabaseAdmin: AdminClient, studentIds: string[]): Promise<string[]> {
  if (!studentIds.length) return [];
  const { data, error } = await supabaseAdmin
    .from("parent_students")
    .select("parent_id, student_id")
    .in("student_id", studentIds);
  if (error) throw new Error("Parent relationships could not be verified.");

  const links = (data ?? []) as Array<{ parent_id: string; student_id: string }>;
  const profiles = await getProfiles(supabaseAdmin, links.flatMap((row) => [row.parent_id, row.student_id]));
  const parentIds = links
    .filter((row) => {
      const parentProfile = profiles.get(row.parent_id);
      const studentProfile = profiles.get(row.student_id);
      return Boolean(
        parentProfile?.school_id &&
        studentProfile?.school_id &&
        parentProfile.school_id === studentProfile.school_id,
      );
    })
    .map((row) => row.parent_id);
  return [...new Set(parentIds)];
}

async function roleCheckedUserIds(
  supabaseAdmin: AdminClient,
  userIds: string[],
  schoolId: string,
  role: "student" | "parent" | "instructor",
): Promise<string[]> {
  if (!userIds.length) return [];
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("user_id")
    .eq("school_id", schoolId)
    .eq("role", role)
    .in("user_id", [...new Set(userIds)]);
  if (error) throw new Error("Notification recipients could not be verified.");
  return [...new Set(((data ?? []) as Array<{ user_id: string }>).map((row) => row.user_id))];
}

async function emailsForUsers(supabaseAdmin: AdminClient, userIds: string[]): Promise<string[]> {
  const ids = [...new Set(userIds)];
  const emails: string[] = [];
  for (let offset = 0; offset < ids.length; offset += 50) {
    const batch = ids.slice(offset, offset + 50);
    emails.push(...await Promise.all(batch.map((id) => getUserEmail(supabaseAdmin, id))));
  }
  const unique = [...new Set(emails)];
  if (unique.some((email) => !EMAIL_PATTERN.test(email) || email.length > 254)) {
    throw new Error("Notification recipients failed validation.");
  }
  return unique;
}

async function deliver(
  recipients: string[],
  subject: string,
  html: string,
  idempotencyKey: string,
): Promise<void> {
  if (!Deno.env.get("EMAIL_INVOKE_SECRET") || !Deno.env.get("SUPABASE_ANON_KEY")) {
    throw new EmailDeliveryError("Internal email dispatch is not configured.");
  }
  for (let offset = 0; offset < recipients.length; offset += 50) {
    const batch = recipients.slice(offset, offset + 50);
    try {
      await sendInternalEmail({
        to: batch,
        subject,
        html,
        idempotencyKey: `${idempotencyKey}:batch:${offset / 50}`,
      });
    } catch {
      throw new EmailDeliveryError("Internal email dispatch failed.");
    }
  }
}

async function stableDigest(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function schoolEmail(
  recipients: string[],
  emailType: NotificationEmailType,
  school: { id: string; name: string; slug: string | null },
  data: JsonRecord,
  idempotencyKey: string,
): Promise<void> {
  if (!recipients.length) return;
  const rendered = renderNotificationEmail(emailType, school.name, data);
  await deliver(recipients, rendered.subject, rendered.html, idempotencyKey);
}

async function generatePasswordSetupLink(
  supabaseAdmin: AdminClient,
  email: string,
): Promise<string> {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  if (!supabaseUrl) throw new Error("Supabase URL is unavailable.");
  const expectedOrigin = new URL(supabaseUrl).origin;
  const { data, error } = await supabaseAdmin.auth.admin.generateLink({
    type: "recovery",
    email,
    options: { redirectTo: "https://academiahq.pro/auth/set-password" },
  });
  const actionLink = data.properties?.action_link;
  if (error || !actionLink || data.user?.email?.toLowerCase() !== email.toLowerCase()) {
    throw new Error("Account setup link could not be generated.");
  }
  const url = new URL(actionLink);
  if (
    url.protocol !== "https:" ||
    url.origin !== expectedOrigin ||
    url.username ||
    url.password ||
    url.searchParams.get("type") !== "recovery" ||
    url.searchParams.get("redirect_to") !== "https://academiahq.pro/auth/set-password"
  ) {
    throw new Error("Generated account setup link is invalid.");
  }
  return url.toString();
}

async function handleWelcome(
  supabaseAdmin: AdminClient,
  caller: Caller,
  emailType: "admin_welcome" | "instructor_welcome" | "parent_welcome" | "student_welcome" | "outreach_welcome",
  payload: JsonRecord,
): Promise<void> {
  const expectedKeys = emailType === "parent_welcome"
    ? ["userId", "schoolId"]
    : emailType === "outreach_welcome"
    ? ["userId"]
    : ["userId", "schoolId"];
  if (!hasOnlyKeys(payload, expectedKeys) || !isUuid(payload.userId)) {
    throw new Error("Invalid welcome notification.");
  }
  const targetId = payload.userId;
  const profile = await getProfile(supabaseAdmin, targetId);
  const email = await getUserEmail(supabaseAdmin, targetId);
  const name = typeof profile.full_name === "string" ? profile.full_name : "User";

  if (emailType === "outreach_welcome") {
    if (!caller.isSuperAdmin) {
      throw new Error("Only a Super Admin can send an outreach welcome.");
    }
    const { data: roles, error } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", targetId)
      .eq("role", "outreach_officer");
    if (error || !roles?.length) throw new Error("Outreach user role could not be verified.");
    const setupUrl = await generatePasswordSetupLink(supabaseAdmin, email);
    const rendered = renderNotificationEmail(emailType, "Academia HQ", {
      name,
      email,
      setupUrl,
    });
    await deliver([email], rendered.subject, rendered.html, `welcome:outreach:${targetId}`);
    return;
  }

  if (!isUuid(payload.schoolId)) throw new Error("A valid school is required.");
  const schoolId = payload.schoolId;
  const school = await getSchool(supabaseAdmin, schoolId);
  const roles = await getUserRoles(supabaseAdmin, targetId, schoolId);
  const expectedRole = emailType === "admin_welcome"
    ? "admin"
    : emailType === "instructor_welcome"
    ? "instructor"
    : emailType === "parent_welcome"
    ? "parent"
    : "student";
  if (!roles.includes(expectedRole) || profile.school_id !== schoolId) {
    throw new Error("Recipient does not have the expected role in this school.");
  }

  if (emailType === "admin_welcome" && !caller.isSuperAdmin) {
    throw new Error("Only a Super Admin can send an administrator welcome.");
  }
  if (emailType !== "admin_welcome" && !(await hasAdminAccess(caller, schoolId))) {
    if (emailType !== "student_welcome" || !caller.instructorSchoolIds.has(schoolId) ||
      !isUuid(profile.class_id)) {
      throw new Error("Not authorized to send this welcome notification.");
    }
    await authorizeSchoolEvent(
      supabaseAdmin,
      caller,
      "student_welcome",
      schoolId,
      profile.class_id,
    );
  }
  let children = "";
  if (emailType === "parent_welcome") {
    const { data: links, error } = await supabaseAdmin
      .from("parent_students")
      .select("student_id")
      .eq("parent_id", targetId);
    if (error || !links?.length) throw new Error("Parent has no verified student relationship.");
    const studentIds = (links as Array<{ student_id: string }>).map((link) => link.student_id);
    const profiles = await getProfiles(supabaseAdmin, studentIds);
    if (
      profiles.size !== new Set(studentIds).size ||
      [...profiles.values()].some((student) => student.school_id !== schoolId)
    ) {
      throw new Error("Parent student relationship does not match the school.");
    }
    children = [...profiles.values()].map((student) => String(student.full_name ?? "")).join(", ");
  }

  const setupUrl = await generatePasswordSetupLink(supabaseAdmin, email);
  const rendered = renderNotificationEmail(emailType, school.name, {
    name,
    email,
    setupUrl,
    username: profile.username ?? profile.email ?? email,
    children,
    schoolSlug: school.slug,
  });
  await deliver([email], rendered.subject, rendered.html, `welcome:${emailType}:${targetId}:${schoolId}`);
}

async function handleAnnouncement(
  supabaseAdmin: AdminClient,
  caller: Caller,
  payload: JsonRecord,
): Promise<void> {
  if (!hasOnlyKeys(payload, ["announcementId"]) || !isUuid(payload.announcementId)) {
    throw new Error("Invalid announcement notification.");
  }
  const { data: announcement, error } = await supabaseAdmin
    .from("announcements")
    .select("id, school_id, title, content, target_role, target_class_id, created_by")
    .eq("id", payload.announcementId)
    .maybeSingle();
  if (error || !announcement) throw new Error("Announcement record is unavailable.");
  const school = await getSchool(supabaseAdmin, announcement.school_id);
  const classId = announcement.target_class_id as string | null;
  if (!classId && caller.instructorSchoolIds.has(school.id) && !caller.isSuperAdmin) {
    throw new Error("Instructors may only notify their explicitly assigned class.");
  }
  if (
    caller.instructorSchoolIds.has(school.id) &&
    !caller.adminSchoolIds.has(school.id) &&
    !caller.isSuperAdmin &&
    announcement.created_by !== caller.id
  ) {
    throw new Error("Instructors can only notify with announcements they created.");
  }
  await authorizeSchoolEvent(supabaseAdmin, caller, "announcement", school.id, classId);
  const roleNames = announcement.target_role === "all"
    ? ["student", "parent", "instructor"]
    : [announcement.target_role];
  if (roleNames.some((role: string) => !["student", "parent", "instructor"].includes(role))) {
    throw new Error("Announcement audience is invalid.");
  }
  let query = supabaseAdmin
    .from("user_roles")
    .select("user_id")
    .eq("school_id", school.id)
    .in("role", roleNames);
  if (classId) {
    const { data: profiles, error: profileError } = await supabaseAdmin
      .from("profiles")
      .select("user_id")
      .eq("school_id", school.id)
      .eq("class_id", classId);
    if (profileError) throw new Error("Class recipients could not be verified.");
    const classUsers = ((profiles ?? []) as Array<{ user_id: string }>).map((profile) => profile.user_id);
    if (!classUsers.length) return;
    query = query.in("user_id", classUsers);
  }
  const { data: roleRows, error: recipientsError } = await query;
  if (recipientsError) throw new Error("Announcement recipients could not be verified.");
  const recipients = await emailsForUsers(
    supabaseAdmin,
    ((roleRows ?? []) as Array<{ user_id: string }>).map((row) => row.user_id),
  );
  await schoolEmail(recipients, "announcement", school, {
    title: announcement.title,
    content: announcement.content,
  }, `announcement:${announcement.id}`);
}

async function handleFeePayment(
  supabaseAdmin: AdminClient,
  caller: Caller,
  payload: JsonRecord,
): Promise<void> {
  if (!hasOnlyKeys(payload, ["paymentId"]) || !isUuid(payload.paymentId)) {
    throw new Error("Invalid fee notification.");
  }
  const { data: payment, error } = await supabaseAdmin
    .from("fee_payments")
    .select("id, student_id, fee_type_id, school_id, amount_paid, payment_date, receipt_number, receipt_ref, recorded_by")
    .eq("id", payload.paymentId)
    .maybeSingle();
  if (error || !payment) throw new Error("Fee payment record is unavailable.");
  const student = await getProfile(supabaseAdmin, payment.student_id);
  const school = await getSchool(supabaseAdmin, payment.school_id);
  const classId = isUuid(student.class_id) ? student.class_id : null;
  await authorizeSchoolEvent(supabaseAdmin, caller, "fee_payment", school.id, classId);
  if (
    caller.instructorSchoolIds.has(school.id) &&
    !caller.adminSchoolIds.has(school.id) &&
    !caller.isSuperAdmin &&
    payment.recorded_by !== caller.id
  ) {
    throw new Error("Instructors may only notify about payments they recorded.");
  }
  const roles = await getUserRoles(supabaseAdmin, payment.student_id, school.id);
  if (!roles.includes("student") || student.school_id !== school.id) {
    throw new Error("Fee payment student does not belong to this school.");
  }
  const { data: feeType, error: feeError } = await supabaseAdmin
    .from("fee_types")
    .select("name")
    .eq("id", payment.fee_type_id)
    .maybeSingle();
  if (feeError || !feeType) throw new Error("Fee details are unavailable.");
  const parentIds = await getParentIds(supabaseAdmin, [payment.student_id]);
  const verifiedParents = await roleCheckedUserIds(supabaseAdmin, parentIds, school.id, "parent");
  const recipients = await emailsForUsers(supabaseAdmin, [
    payment.student_id,
    ...verifiedParents,
  ]);
  await schoolEmail(recipients, "fee_payment", school, {
    studentName: student.full_name ?? "Student",
    feeName: feeType.name,
    amountPaid: payment.amount_paid,
    paymentDate: payment.payment_date,
    receiptNumber: payment.receipt_ref ?? payment.receipt_number,
  }, `fee-payment:${payment.id}`);
}

async function handleAbsence(
  supabaseAdmin: AdminClient,
  caller: Caller,
  payload: JsonRecord,
): Promise<void> {
  if (
    !hasOnlyKeys(payload, ["classId", "date"]) ||
    !isUuid(payload.classId) ||
    typeof payload.date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(payload.date)
  ) {
    throw new Error("Invalid absence notification.");
  }
  const classRecord = await getClass(supabaseAdmin, payload.classId);
  const school = await getSchool(supabaseAdmin, classRecord.school_id);
  await authorizeSchoolEvent(supabaseAdmin, caller, "absence", school.id, classRecord.id);
  const { data: attendance, error } = await supabaseAdmin
    .from("attendance")
    .select("student_id")
    .eq("school_id", school.id)
    .eq("class_id", classRecord.id)
    .eq("date", payload.date)
    .eq("status", "absent");
  if (error) throw new Error("Attendance records could not be verified.");
  for (const record of (attendance ?? []) as Array<{ student_id: string }>) {
    const student = await getProfile(supabaseAdmin, record.student_id);
    if (student.school_id !== school.id || student.class_id !== classRecord.id) continue;
    const parents = await roleCheckedUserIds(
      supabaseAdmin,
      await getParentIds(supabaseAdmin, [record.student_id]),
      school.id,
      "parent",
    );
    if (!parents.length) continue;
    const recipients = await emailsForUsers(supabaseAdmin, parents);
    await schoolEmail(recipients, "absence", school, {
      parentName: "Parent",
      studentName: student.full_name ?? "Student",
      className: classRecord.name,
      date: payload.date,
    }, `absence:${classRecord.id}:${payload.date}:${record.student_id}`);
  }
}

async function handleExamResult(
  supabaseAdmin: AdminClient,
  caller: Caller,
  payload: JsonRecord,
): Promise<void> {
  if (!hasOnlyKeys(payload, ["attemptId"]) || !isUuid(payload.attemptId)) {
    throw new Error("Invalid exam result notification.");
  }
  const { data: attempt, error } = await supabaseAdmin
    .from("exam_attempts")
    .select("id, exam_id, student_id, score, total_questions, is_submitted")
    .eq("id", payload.attemptId)
    .maybeSingle();
  if (error || !attempt || attempt.is_submitted !== true) throw new Error("Submitted exam attempt is unavailable.");
  const { data: exam, error: examError } = await supabaseAdmin
    .from("exams")
    .select("id, title, class_id, subject_id")
    .eq("id", attempt.exam_id)
    .maybeSingle();
  if (examError || !exam || !isUuid(exam.class_id)) throw new Error("Exam record is unavailable.");
  const classRecord = await getClass(supabaseAdmin, exam.class_id);
  const school = await getSchool(supabaseAdmin, classRecord.school_id);
  await authorizeSchoolEvent(supabaseAdmin, caller, "exam_result", school.id, classRecord.id);
  const student = await getProfile(supabaseAdmin, attempt.student_id);
  if (student.school_id !== school.id || student.class_id !== classRecord.id) {
    throw new Error("Exam result student does not belong to the exam class.");
  }
  const studentRoles = await getUserRoles(supabaseAdmin, attempt.student_id, school.id);
  if (!studentRoles.includes("student")) throw new Error("Exam result recipient is not a student.");
  const parentIds = await roleCheckedUserIds(
    supabaseAdmin,
    await getParentIds(supabaseAdmin, [attempt.student_id]),
    school.id,
    "parent",
  );
  const recipients = await emailsForUsers(supabaseAdmin, [attempt.student_id, ...parentIds]);
  await schoolEmail(recipients, "exam_result", school, {
    recipientName: "Student",
    studentName: student.full_name ?? "Student",
    examTitle: exam.title,
    score: attempt.score ?? 0,
    totalQuestions: attempt.total_questions ?? 0,
  }, `exam-result:${attempt.id}`);
}

async function handleExamPublished(
  supabaseAdmin: AdminClient,
  caller: Caller,
  payload: JsonRecord,
): Promise<void> {
  if (!hasOnlyKeys(payload, ["examId"]) || !isUuid(payload.examId)) {
    throw new Error("Invalid exam notification.");
  }
  const { data: exam, error } = await supabaseAdmin
    .from("exams")
    .select("id, title, subject_id, class_id, duration_minutes, is_published")
    .eq("id", payload.examId)
    .maybeSingle();
  if (error || !exam || !exam.is_published || !isUuid(exam.class_id)) {
    throw new Error("Published exam record is unavailable.");
  }
  const classRecord = await getClass(supabaseAdmin, exam.class_id);
  const school = await getSchool(supabaseAdmin, classRecord.school_id);
  await authorizeSchoolEvent(supabaseAdmin, caller, "exam_published", school.id, classRecord.id);
  const { data: subject, error: subjectError } = await supabaseAdmin
    .from("subjects")
    .select("name")
    .eq("id", exam.subject_id)
    .maybeSingle();
  if (subjectError || !subject) throw new Error("Exam subject is unavailable.");
  const { data: profiles, error: profilesError } = await supabaseAdmin
    .from("profiles")
    .select("user_id")
    .eq("school_id", school.id)
    .eq("class_id", classRecord.id);
  if (profilesError) throw new Error("Exam recipients could not be verified.");
  const recipientsByRole = await roleCheckedUserIds(
    supabaseAdmin,
    ((profiles ?? []) as Array<{ user_id: string }>).map((profile) => profile.user_id),
    school.id,
    "student",
  );
  const recipients = await emailsForUsers(supabaseAdmin, recipientsByRole);
  await schoolEmail(recipients, "exam_published", school, {
    examTitle: exam.title,
    subjectName: subject.name,
    durationMinutes: exam.duration_minutes,
  }, `exam-published:${exam.id}`);
}

async function handleGradesPublished(
  supabaseAdmin: AdminClient,
  caller: Caller,
  payload: JsonRecord,
): Promise<void> {
  if (
    !hasOnlyKeys(payload, ["classId", "subjectId", "termId", "categoryId", "audience"]) ||
    !isUuid(payload.classId) ||
    !isUuid(payload.subjectId) ||
    !isUuid(payload.termId) ||
    !isUuid(payload.categoryId) ||
    (payload.audience !== "students" && payload.audience !== "parents")
  ) {
    throw new Error("Invalid grade notification.");
  }
  const classRecord = await getClass(supabaseAdmin, payload.classId);
  const school = await getSchool(supabaseAdmin, classRecord.school_id);
  await authorizeSchoolEvent(supabaseAdmin, caller, "grades_published", school.id, classRecord.id);
  const { data: subject, error: subjectError } = await supabaseAdmin
    .from("subjects")
    .select("name")
    .eq("id", payload.subjectId)
    .maybeSingle();
  if (subjectError || !subject) throw new Error("Grade subject is unavailable.");
  const { data: category, error: categoryError } = await supabaseAdmin
    .from("grade_categories")
    .select("name, school_id")
    .eq("id", payload.categoryId)
    .eq("school_id", school.id)
    .maybeSingle();
  if (categoryError || !category) throw new Error("Grade category is unavailable.");
  const { data: grades, error: gradesError } = await supabaseAdmin
    .from("grades")
    .select("student_id")
    .eq("school_id", school.id)
    .eq("class_id", classRecord.id)
    .eq("subject_id", payload.subjectId)
    .eq("term_id", payload.termId)
    .eq("category_id", payload.categoryId);
  if (gradesError) throw new Error("Published grade records could not be verified.");
  const studentIds = [...new Set(((grades ?? []) as Array<{ student_id: string }>).map((row) => row.student_id))];
  const studentRecipients = await roleCheckedUserIds(supabaseAdmin, studentIds, school.id, "student");
  const userIds = payload.audience === "students"
    ? studentRecipients
    : await roleCheckedUserIds(
      supabaseAdmin,
      await getParentIds(supabaseAdmin, studentRecipients),
      school.id,
      "parent",
    );
  const recipients = await emailsForUsers(supabaseAdmin, userIds);
  await schoolEmail(recipients, "grades_published", school, {
    recipientName: payload.audience === "parents" ? "Parent" : "Student",
    subjectName: subject.name,
    categoryName: category.name,
    className: classRecord.name,
    audience: payload.audience,
  }, `grades:${classRecord.id}:${payload.subjectId}:${payload.termId}:${payload.categoryId}:${payload.audience}`);
}

async function handlePlatformBroadcast(
  supabaseAdmin: AdminClient,
  caller: Caller,
  payload: JsonRecord,
): Promise<void> {
  if (
    !caller.isSuperAdmin ||
    !hasOnlyKeys(payload, ["userIds", "subject", "message"]) ||
    !Array.isArray(payload.userIds) ||
    payload.userIds.length === 0 ||
    payload.userIds.length > 100 ||
    payload.userIds.some((id) => !isUuid(id)) ||
    !requiredText(payload.subject, 200) ||
    /[\r\n]/.test(String(payload.subject)) ||
    !requiredText(payload.message, 10_000)
  ) {
    throw new Error("Invalid or unauthorized platform broadcast.");
  }
  const recipients = await emailsForUsers(supabaseAdmin, payload.userIds as string[]);
  const rendered = renderNotificationEmail("platform_broadcast", "Academia HQ", {
    subject: payload.subject,
    message: payload.message,
  });
  const recipientKey = (payload.userIds as string[]).slice().sort().join(",");
  const key = await stableDigest(`${payload.subject}\n${payload.message}\n${recipientKey}`);
  await deliver(recipients, rendered.subject, rendered.html, `platform-broadcast:${key}`);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (req.method !== "POST") return jsonResponse({ success: false, error: "Method not allowed." }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("[send-notification-email] Supabase server configuration is missing.");
    return jsonResponse({ success: false, error: "Notification service is unavailable." }, 503);
  }

  const tokenMatch = (req.headers.get("Authorization") ?? "").match(/^Bearer\s+([^\s]+)$/i);
  if (!tokenMatch) return jsonResponse({ success: false, error: "Unauthorized." }, 401);

  try {
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);
    const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(tokenMatch[1]);
    if (authError || !authData.user) return jsonResponse({ success: false, error: "Unauthorized." }, 401);

    let body: JsonRecord;
    try {
      body = await readJsonObject(req, 25_000);
    } catch (error) {
      const bodyError = error instanceof RequestBodyError ? error : null;
      return jsonResponse({
        success: false,
        error: bodyError?.message ?? "Invalid request body.",
      }, bodyError?.status ?? 400);
    }
    if (typeof body.emailType !== "string" || !EMAIL_TYPES.has(body.emailType as NotificationEmailType)) {
      return jsonResponse({ success: false, error: "Invalid notification type." }, 400);
    }
    const emailType = body.emailType as NotificationEmailType;
    const payload = { ...body };
    delete payload.emailType;
    const caller = await getCaller(supabaseAdmin, authData.user.id);

    if (
      emailType === "admin_welcome" ||
      emailType === "instructor_welcome" ||
      emailType === "parent_welcome" ||
      emailType === "student_welcome" ||
      emailType === "outreach_welcome"
    ) {
      await handleWelcome(supabaseAdmin, caller, emailType, payload);
    } else if (emailType === "announcement") {
      await handleAnnouncement(supabaseAdmin, caller, payload);
    } else if (emailType === "fee_payment") {
      await handleFeePayment(supabaseAdmin, caller, payload);
    } else if (emailType === "absence") {
      await handleAbsence(supabaseAdmin, caller, payload);
    } else if (emailType === "exam_result") {
      await handleExamResult(supabaseAdmin, caller, payload);
    } else if (emailType === "exam_published") {
      await handleExamPublished(supabaseAdmin, caller, payload);
    } else if (emailType === "grades_published") {
      await handleGradesPublished(supabaseAdmin, caller, payload);
    } else if (emailType === "platform_broadcast") {
      await handlePlatformBroadcast(supabaseAdmin, caller, payload);
    }

    return jsonResponse({ success: true });
  } catch (error) {
    if (error instanceof EmailDeliveryError) {
      console.error("[send-notification-email] Internal email delivery failed.");
      return jsonResponse({ success: false, error: "Email delivery failed." }, 502);
    }
    console.error("[send-notification-email] Notification authorization or validation failed.");
    return jsonResponse({ success: false, error: "Notification could not be sent." }, 403);
  }
});
