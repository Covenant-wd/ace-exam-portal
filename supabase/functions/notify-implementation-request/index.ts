import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { sendRequestEmailOnce } from "../_shared/requestEmailDelivery.ts";
import {
  renderImplementationConfirmation,
  renderRequestNotification,
} from "../_shared/publicRequestEmails.ts";
import {
  consumePublicNotificationRetryLimit,
  consumePublicRequestLimit,
  getTrustedClientIp,
} from "../_shared/publicRequestRateLimit.ts";
import { readJsonObject, RequestBodyError } from "../_shared/requestJson.ts";

const TARGET_EMAIL = "adebayocovenant2018@gmail.com";
const RESEND_IDEMPOTENCY_WINDOW_MS = 23 * 60 * 60 * 1000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SCHOOL_TYPES = new Set(["Academy", "Primary", "Secondary", "College", "University", "Other"]);
const STUDENT_RANGES = new Set([
  "Under 100",
  "100 – 300",
  "300 – 600",
  "600 – 1,000",
  "1,000 – 3,000",
  "3,000+",
]);
const SERVICE_OPTIONS = new Set([
  "Product Demo",
  "Implementation",
  "cbt",
  "sms",
  "results",
  "fees",
  "full",
  "training",
]);

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://academiahq.pro",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function isValidRequestRecord(request: Record<string, unknown>): boolean {
  const requiredTextFields: Array<[string, number]> = [
    ["school_name", 255],
    ["contact_name", 255],
    ["phone", 40],
    ["email", 254],
    ["school_type", 40],
    ["student_count", 80],
    ["location", 255],
  ];

  if (requiredTextFields.some(([field, maxLength]) =>
    typeof request[field] !== "string" ||
    (request[field] as string).trim().length === 0 ||
    (request[field] as string).length > maxLength
  )) {
    return false;
  }

  if (
    !EMAIL_PATTERN.test(String(request.email).trim()) ||
    !SCHOOL_TYPES.has(String(request.school_type).trim()) ||
    !STUDENT_RANGES.has(String(request.student_count).trim()) ||
    typeof request.book_visit !== "boolean" ||
    !Array.isArray(request.services_needed) ||
    request.services_needed.length === 0 ||
    request.services_needed.length > 12 ||
    request.services_needed.some((service) =>
      typeof service !== "string" ||
      service.length > 80 ||
      !SERVICE_OPTIONS.has(service)
    ) ||
    (request.message !== null &&
      request.message !== undefined &&
      (typeof request.message !== "string" || request.message.length > 5000)) ||
    typeof request.created_at !== "string" ||
    !Number.isFinite(Date.parse(request.created_at))
  ) {
    return false;
  }

  return true;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ success: false, error: "Method not allowed." }, 405);
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonObject(req, 20_000);
  } catch (error) {
    const bodyError = error instanceof RequestBodyError ? error : null;
    return jsonResponse({
      success: false,
      error: bodyError?.message ?? "Invalid request body.",
    }, bodyError?.status ?? 400);
  }

  const isNewSubmission = body.action === "submit";
  if (isNewSubmission) {
    const allowedKeys = new Set([
      "action",
      "school_name",
      "contact_name",
      "phone",
      "email",
      "school_type",
      "student_count",
      "location",
      "services_needed",
      "message",
      "book_visit",
    ]);
    if (Object.keys(body).some((key) => !allowedKeys.has(key))) {
      return jsonResponse({ success: false, error: "Invalid request details." }, 400);
    }
    const submission = {
      school_name: body.school_name,
      contact_name: body.contact_name,
      phone: body.phone,
      email: body.email,
      school_type: body.school_type,
      student_count: body.student_count,
      location: body.location,
      services_needed: body.services_needed,
      message: body.message,
      book_visit: body.book_visit,
      created_at: new Date().toISOString(),
    };
    if (!isValidRequestRecord(submission)) {
      return jsonResponse({ success: false, error: "Invalid request details." }, 400);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceRoleKey) {
      console.error("[notify-implementation-request] Supabase server configuration is missing.");
      return jsonResponse({ success: false, error: "Request submission is unavailable." }, 503);
    }
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);
    const clientIp = await getTrustedClientIp(req);
    if (!clientIp) {
      console.error("[notify-implementation-request] Trusted client IP header is unavailable.");
      return jsonResponse({ success: false, error: "Request submission is temporarily unavailable." }, 503);
    }

    let allowed: boolean;
    try {
      allowed = await consumePublicRequestLimit(
        supabaseAdmin,
        "implementation",
        String(submission.email),
        clientIp,
      );
    } catch (error) {
      console.error("[notify-implementation-request] Rate limit check failed:", error);
      return jsonResponse({ success: false, error: "Request submission is temporarily unavailable." }, 503);
    }
    if (!allowed) {
      return jsonResponse({ success: false, error: "Too many recent requests. Please try again later." }, 429);
    }

    const requestId = crypto.randomUUID();
    const { error: insertError } = await supabaseAdmin
      .from("implementation_requests")
      .insert({
        ...submission,
        id: requestId,
        email: String(submission.email).trim().toLowerCase(),
        school_name: String(submission.school_name).trim(),
        contact_name: String(submission.contact_name).trim(),
        phone: String(submission.phone).trim(),
        school_type: String(submission.school_type).trim(),
        student_count: String(submission.student_count).trim(),
        location: String(submission.location).trim(),
        services_needed: submission.services_needed,
        message: typeof submission.message === "string" ? submission.message.trim() || null : null,
        status: "New",
      });
    if (insertError) {
      console.error("[notify-implementation-request] Request insert failed:", insertError);
      return jsonResponse({ success: false, error: "Request could not be submitted. Please try again." }, 500);
    }
    body = { request_id: requestId, email: String(submission.email).trim().toLowerCase() };
  }

  if (
    Object.keys(body).some((key) => key !== "request_id" && key !== "email") ||
    typeof body.request_id !== "string" ||
    !UUID_PATTERN.test(body.request_id) ||
    typeof body.email !== "string" ||
    body.email.length > 254 ||
    !EMAIL_PATTERN.test(body.email.trim())
  ) {
    return jsonResponse({ success: false, error: "Invalid request reference or email." }, 400);
  }

  let retryClientIp = "";
  if (!isNewSubmission) {
    const clientIp = await getTrustedClientIp(req);
    if (!clientIp) {
      console.error("[notify-implementation-request] Trusted client IP signature is invalid or unavailable.");
      return jsonResponse({ success: false, error: "Request notification is temporarily unavailable." }, 503);
    }
    retryClientIp = clientIp;
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("[notify-implementation-request] Supabase server configuration is missing.");
    return jsonResponse({ success: false, error: "Request notification is unavailable." }, 503);
  }

  try {
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);
    const { data: request, error } = await supabaseAdmin
      .from("implementation_requests")
      .select("id, school_name, contact_name, phone, email, school_type, student_count, location, services_needed, message, book_visit, created_at")
      .eq("id", body.request_id)
      .maybeSingle();

    if (error) {
      console.error("[notify-implementation-request] Request lookup failed:", error);
      return jsonResponse({ success: false, error: "Request notification is unavailable." }, 500);
    }
    if (!request || request.email.trim().toLowerCase() !== body.email.trim().toLowerCase()) {
      return jsonResponse({ success: false, error: "Request could not be verified." }, 404);
    }
    const requestCreatedAt = Date.parse(request.created_at);
    const requestAge = Date.now() - requestCreatedAt;
    if (
      !Number.isFinite(requestCreatedAt) ||
      requestAge < -5 * 60 * 1000 ||
      requestAge >= RESEND_IDEMPOTENCY_WINDOW_MS
    ) {
      return jsonResponse({ success: false, error: "Request email retry window has expired." }, 410);
    }
    if (!isValidRequestRecord(request)) {
      console.error("[notify-implementation-request] Saved request failed notification validation.", request.id);
      return jsonResponse({ success: false, error: "Request details could not be validated." }, 422);
    }

    if (!isNewSubmission) {
      let retryAllowed: boolean;
      try {
        retryAllowed = await consumePublicNotificationRetryLimit(
          supabaseAdmin,
          "implementation",
          request.id,
          retryClientIp,
        );
      } catch (error) {
        console.error("[notify-implementation-request] Notification retry rate limit failed:", error);
        return jsonResponse({ success: false, error: "Request notification is temporarily unavailable." }, 503);
      }
      if (!retryAllowed) {
        return jsonResponse({ success: false, error: "Too many notification retries. Please try again later." }, 429);
      }
    }

    const requestType = request.services_needed.includes("Product Demo")
      ? "product_demo"
      : "implementation";
    const notification = renderRequestNotification(requestType, request);
    const deliveries = [
      {
        kind: "admin notification",
        deliveryType: "admin_notification" as const,
        to: TARGET_EMAIL,
        subject: notification.subject,
        html: notification.html,
      },
      {
        kind: "requester confirmation",
        deliveryType: "requester_confirmation" as const,
        to: request.email.trim().toLowerCase(),
        subject: "We Received Your Request — Academia HQ",
        html: renderImplementationConfirmation(request),
      },
    ];

    const notificationFailures: string[] = [];
    for (const delivery of deliveries) {
      try {
        await sendRequestEmailOnce(
          supabaseAdmin,
          "implementation",
          request.id,
          delivery.deliveryType,
          { to: delivery.to, subject: delivery.subject, html: delivery.html },
        );
      } catch (deliveryError) {
        console.error(
          `[notify-implementation-request] ${delivery.kind} failed for ${request.id}:`,
          deliveryError,
        );
        notificationFailures.push(delivery.kind);
      }
    }

    return jsonResponse({ success: true, notificationFailures });
  } catch (error) {
    console.error("[notify-implementation-request] Unexpected processing error:", error);
    return jsonResponse({ success: false, error: "Request notification is unavailable." }, 500);
  }
});
