import { supabase } from "@/integrations/supabase/client";

type EmailType =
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

async function sendEmail(emailType: EmailType, payload: Record<string, unknown>): Promise<boolean> {
  try {
    const { data, error } = await supabase.functions.invoke("send-notification-email", {
      body: { emailType, ...payload },
    });
    if (error) {
      console.error("[sendEmail] Notification function invocation failed:", error.message, error);
      return false;
    }
    if (data?.success !== true) {
      console.error("[sendEmail] Notification function rejected delivery:", data);
      return false;
    }
    return true;
  } catch (error) {
    console.error("[sendEmail] Unexpected notification failure:", error);
    return false;
  }
}

export async function isNotificationEnabled(schoolId: string, key: string): Promise<boolean> {
  try {
    const { data } = await supabase
      .from("school_settings")
      .select("value")
      .eq("school_id", schoolId)
      .eq("key", key)
      .maybeSingle();
    return data ? data.value === "true" : true;
  } catch {
    return true;
  }
}

export function sendAdminWelcomeEmail(input: { userId: string; schoolId: string }) {
  return sendEmail("admin_welcome", input);
}

export function sendInstructorWelcomeEmail(input: { userId: string; schoolId: string }) {
  return sendEmail("instructor_welcome", input);
}

export function sendParentWelcomeEmail(input: { userId: string; schoolId: string }) {
  return sendEmail("parent_welcome", input);
}

export function sendStudentWelcomeEmail(input: { userId: string; schoolId: string }) {
  return sendEmail("student_welcome", input);
}

export function sendOutreachOfficerWelcomeEmail(input: { userId: string }) {
  return sendEmail("outreach_welcome", input);
}

export function sendAnnouncementEmail(input: { announcementId: string }) {
  return sendEmail("announcement", input);
}

export function sendExamResultEmail(input: { attemptId: string }) {
  return sendEmail("exam_result", input);
}

export function sendFeePaymentEmail(input: { paymentId: string }) {
  return sendEmail("fee_payment", input);
}

export function sendAbsentNotificationEmail(input: {
  classId: string;
  date: string;
}) {
  return sendEmail("absence", input);
}

export function sendExamPublishedEmail(input: { examId: string }) {
  return sendEmail("exam_published", input);
}

export function sendGradesPublishedEmail(input: {
  classId: string;
  subjectId: string;
  termId: string;
  categoryId: string;
  audience: "students" | "parents";
}) {
  return sendEmail("grades_published", input);
}

export function sendPlatformBroadcastEmail(input: {
  userIds: string[];
  subject: string;
  message: string;
}) {
  return sendEmail("platform_broadcast", input);
}
