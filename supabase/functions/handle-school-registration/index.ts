import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { sendRequestEmailOnce } from "../_shared/requestEmailDelivery.ts";
import {
  renderRegistrationConfirmation,
  renderRequestNotification,
} from "../_shared/publicRequestEmails.ts";
import {
  consumePublicNotificationRetryLimit,
  consumePublicRequestLimit,
  getTrustedClientIp,
} from "../_shared/publicRequestRateLimit.ts";
import { readJsonObject, RequestBodyError } from "../_shared/requestJson.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://academiahq.pro",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface RegistrationEmailRecord extends Record<string, unknown> {
  id: string;
  email: string;
  school_name: string;
  contact_person: string;
  phone?: string | null;
  address?: string | null;
  website?: string | null;
  requested_at?: string;
  submission_version: number;
}

const RESEND_IDEMPOTENCY_WINDOW_MS = 23 * 60 * 60 * 1000;

async function sendRegistrationEmails(
  supabaseAdmin: ReturnType<typeof createClient>,
  registration: RegistrationEmailRecord,
): Promise<string[]> {
  const notification = renderRequestNotification("school_registration", registration);
  const deliveries = [
    {
      kind: "admin notification",
      deliveryType: "admin_notification" as const,
      to: "adebayocovenant2018@gmail.com",
      subject: notification.subject,
      html: notification.html,
    },
    {
      kind: "registration confirmation",
      deliveryType: "requester_confirmation" as const,
      to: registration.email.trim().toLowerCase(),
      subject: "Academia HQ: School Registration Submitted",
      html: renderRegistrationConfirmation(registration),
    },
  ];
  const failures: string[] = [];

  for (const delivery of deliveries) {
    try {
      await sendRequestEmailOnce(
        supabaseAdmin,
        "school_registration",
        registration.id,
        delivery.deliveryType,
        { to: delivery.to, subject: delivery.subject, html: delivery.html },
        registration.submission_version,
      );
    } catch (error) {
      console.error(
        `[handle-school-registration] ${delivery.kind} failed for ${registration.id}:`,
        error,
      );
      failures.push(delivery.kind);
    }
  }

  return failures;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed." }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    console.log("[handle-school-registration] invoked");

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceRoleKey) {
      console.error("[handle-school-registration] Supabase server configuration is missing.");
      return new Response(JSON.stringify({ error: "Registration processing is unavailable." }), {
        status: 503,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);

    let body: Record<string, unknown>;
    try {
      body = await readJsonObject(req, 20_000);
    } catch (error) {
      const bodyError = error instanceof RequestBodyError ? error : null;
      return new Response(JSON.stringify({ error: bodyError?.message ?? "Invalid request body." }), {
        status: bodyError?.status ?? 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email || email.length > 255 || !emailRegex.test(email)) {
      return new Response(JSON.stringify({ error: "Invalid email address." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ──────────────────────────────────────────────────────────────────────
    // Notification retries load all message content from the saved request.
    // ──────────────────────────────────────────────────────────────────────

    if (body._notify_only === true) {
      const requestId = body.request_id;
      if (
        Object.keys(body).some((key) => !["email", "request_id", "_notify_only"].includes(key)) ||
        typeof requestId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)
      ) {
        return new Response(JSON.stringify({ error: "A valid registration request ID is required." }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const clientIp = await getTrustedClientIp(req);
      if (!clientIp) {
        console.error("[handle-school-registration] Trusted client IP signature is invalid or unavailable.");
        return new Response(JSON.stringify({ error: "Registration email retry is temporarily unavailable." }), {
          status: 503,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { data: registration, error: registrationError } = await supabaseAdmin
        .from("school_registration_requests")
        .select("id, email, school_name, contact_person, phone, address, website, requested_at, submission_version")
        .eq("id", requestId)
        .maybeSingle();

      if (registrationError) {
        console.error("[handle-school-registration] Registration lookup failed:", registrationError);
        return new Response(JSON.stringify({ error: "Registration request could not be verified." }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (!registration || registration.email.trim().toLowerCase() !== email) {
        return new Response(JSON.stringify({ error: "Registration request could not be verified." }), {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const requestCreatedAt = typeof registration.requested_at === "string"
        ? Date.parse(registration.requested_at)
        : NaN;
      const requestAge = Date.now() - requestCreatedAt;
      if (
        !Number.isFinite(requestCreatedAt) ||
        requestAge < -5 * 60 * 1000 ||
        requestAge >= RESEND_IDEMPOTENCY_WINDOW_MS
      ) {
        return new Response(JSON.stringify({ error: "Registration email retry window has expired." }), {
          status: 410,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      let retryAllowed: boolean;
      try {
        retryAllowed = await consumePublicNotificationRetryLimit(
          supabaseAdmin,
          "school_registration",
          registration.id,
          clientIp,
          registration.submission_version,
        );
      } catch (error) {
        console.error("[handle-school-registration] Notification retry rate limit failed:", error);
        return new Response(JSON.stringify({ error: "Registration email retry is temporarily unavailable." }), {
          status: 503,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (!retryAllowed) {
        return new Response(JSON.stringify({ error: "Too many notification retries. Please try again later." }), {
          status: 429,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const notificationFailures = await sendRegistrationEmails(supabaseAdmin, registration);
      return new Response(
        JSON.stringify({ success: true, notificationFailures }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    if (
      Object.keys(body).some((key) =>
        ![
          "email",
          "school_name",
          "contact_person",
          "phone",
          "address",
          "website",
          "terms_accepted_at",
          "legal_version",
        ].includes(key)
      )
    ) {
      return new Response(JSON.stringify({ error: "Invalid school registration details." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const schoolName = body.school_name;
    const contactPerson = body.contact_person;
    const phone = body.phone;
    const address = body.address;
    const website = body.website;
    const termsAcceptedAt = body.terms_accepted_at;
    const legalVersion = body.legal_version;
    if (
      typeof schoolName !== "string" || !schoolName.trim() || schoolName.trim().length > 255 ||
      typeof contactPerson !== "string" || !contactPerson.trim() || contactPerson.trim().length > 255 ||
      (phone !== undefined && phone !== null && (typeof phone !== "string" || phone.length > 20)) ||
      (address !== undefined && address !== null && (typeof address !== "string" || address.length > 10_000)) ||
      (website !== undefined && website !== null && (typeof website !== "string" || website.length > 255)) ||
      typeof termsAcceptedAt !== "string" || !Number.isFinite(Date.parse(termsAcceptedAt)) ||
      typeof legalVersion !== "string" || !legalVersion.trim() || legalVersion.length > 40
    ) {
      return new Response(JSON.stringify({ error: "Invalid school registration details." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const clientIp = await getTrustedClientIp(req);
    if (!clientIp) {
      console.error("[handle-school-registration] Trusted client IP header is unavailable.");
      return new Response(JSON.stringify({ error: "Registration is temporarily unavailable." }), {
        status: 503,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    let allowed: boolean;
    try {
      allowed = await consumePublicRequestLimit(
        supabaseAdmin,
        "school_registration",
        email,
        clientIp,
      );
    } catch (error) {
      console.error("[handle-school-registration] Rate limit check failed:", error);
      return new Response(JSON.stringify({ error: "Registration is temporarily unavailable." }), {
        status: 503,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (!allowed) {
      return new Response(JSON.stringify({ error: "Too many requests. Please try again later." }), {
        status: 429,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: existingReq, error: queryError } = await supabaseAdmin
      .from("school_registration_requests")
      .select("id, status, submission_version")
      .ilike("email", email.replace(/[\\%_]/g, "\\$&"))
      .single();

    if (queryError && queryError.code !== "PGRST116") {
      // PGRST116 = no rows found, which is expected
      console.error("[handle-school-registration] Query error:", queryError);
      return new Response(
        JSON.stringify({ error: "Database error during validation" }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    if (existingReq) {
      if (existingReq.status === "pending") {
        return new Response(
          JSON.stringify({
            error: "Your school registration is already pending approval",
          }),
          {
            status: 409,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      if (existingReq.status === "approved") {
        return new Response(
          JSON.stringify({
            error: "Your school is already registered. Please contact support if you need assistance.",
          }),
          {
            status: 409,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      // If rejected, allow re-submission
      if (existingReq.status === "rejected") {
        console.log(
          `[handle-school-registration] Allowing re-submission for ${email}`
        );
        const { data: resubmittedRequest, error: updateError } = await supabaseAdmin
          .from("school_registration_requests")
          .update({
            status: "pending",
            requested_at: new Date().toISOString(),
            rejection_reason: null,
            reviewed_by: null,
            reviewed_at: null,
            submission_version: existingReq.submission_version + 1,
          })
          .eq("id", existingReq.id)
          .eq("status", "rejected")
          .eq("submission_version", existingReq.submission_version)
          .select("id, email, school_name, contact_person, phone, address, website, requested_at, submission_version")
          .maybeSingle();

        if (updateError) {
          console.error("[handle-school-registration] Update error:", updateError);
          return new Response(
            JSON.stringify({ error: "Failed to resubmit registration" }),
            {
              status: 500,
              headers: { ...corsHeaders, "Content-Type": "application/json" },
            }
          );
        }
        if (!resubmittedRequest) {
          return new Response(
            JSON.stringify({ error: "This registration was already resubmitted. Please refresh and try again." }),
            {
              status: 409,
              headers: { ...corsHeaders, "Content-Type": "application/json" },
            }
          );
        }

        const notificationFailures = await sendRegistrationEmails(supabaseAdmin, resubmittedRequest);
        return new Response(
          JSON.stringify({
            success: true,
            message:
              "Registration resubmitted. We will review it shortly.",
            notificationFailures,
          }),
          {
            status: 200,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }
    }

    // ──────────────────────────────────────────────────────────────────────
    // Insert new registration request
    // ──────────────────────────────────────────────────────────────────────

    const { data: newRequest, error: insertError } = await supabaseAdmin
      .from("school_registration_requests")
      .insert({
        email,
        school_name: schoolName.trim(),
        contact_person: contactPerson.trim(),
        phone: typeof phone === "string" ? phone.trim() || null : null,
        address: typeof address === "string" ? address.trim() || null : null,
        website: typeof website === "string" ? website.trim() || null : null,
        terms_accepted_at: termsAcceptedAt,
        legal_version: legalVersion.trim(),
        status: "pending",
      })
      .select("id, email, school_name, contact_person, phone, address, website, requested_at, submission_version")
      .single();

    if (insertError) {
      console.error("[handle-school-registration] Insert error:", insertError);
      return new Response(
        JSON.stringify({ error: "Failed to submit registration" }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // ──────────────────────────────────────────────────────────────────────
    // Send confirmation email to the school
    // ──────────────────────────────────────────────────────────────────────

    const notificationFailures = await sendRegistrationEmails(supabaseAdmin, newRequest);
    return new Response(
      JSON.stringify({
        success: true,
        message:
          "Registration submitted successfully. We will review your application and contact you within 24-48 hours.",
        registration_id: newRequest?.id,
        notificationFailures,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (err: any) {
    console.error("[handle-school-registration] Unhandled exception:", err?.message);
    return new Response(
      JSON.stringify({
        error: "Registration processing failed. Please try again.",
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
