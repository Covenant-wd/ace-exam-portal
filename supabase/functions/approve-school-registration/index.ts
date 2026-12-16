import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { sendInternalEmail } from "../_shared/internalEmail.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function escapeEmailHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}

function createTemporaryPassword(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function createPasswordSetupLink(
  supabaseAdmin: ReturnType<typeof createClient>,
  email: string,
  expectedUserId: string,
) {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  if (!supabaseUrl) throw new Error("Supabase URL is unavailable.");
  const { data, error } = await supabaseAdmin.auth.admin.generateLink({
    type: "recovery",
    email,
    options: { redirectTo: "https://academiahq.pro/auth/set-password" },
  });
  const actionLink = data.properties?.action_link;
  const expectedOrigin = new URL(supabaseUrl).origin;
  if (
    error ||
    !actionLink ||
    data.user?.id !== expectedUserId ||
    data.user?.email?.toLowerCase() !== email.toLowerCase()
  ) {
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

async function cleanupCreatedAdminAccount(
  supabaseAdmin: ReturnType<typeof createClient>,
  userId: string,
): Promise<boolean> {
  let cleanupSucceeded = true;
  for (const [label, cleanup] of [
    ["school admin mapping", () => supabaseAdmin.from("school_admins").delete().eq("user_id", userId)],
    ["user role", () => supabaseAdmin.from("user_roles").delete().eq("user_id", userId)],
    ["profile", () => supabaseAdmin.from("profiles").delete().eq("user_id", userId)],
  ] as const) {
    try {
      const { error } = await cleanup();
      if (error) {
        cleanupSucceeded = false;
        console.error(`[approve-school-registration] Failed to remove created admin ${label}:`, error);
      }
    } catch (error) {
      cleanupSucceeded = false;
      console.error(`[approve-school-registration] Failed to remove created admin ${label}:`, error);
    }
  }

  try {
    const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
    if (error) {
      cleanupSucceeded = false;
      console.error("[approve-school-registration] Failed to delete created admin account:", error);
    }
  } catch (error) {
    cleanupSucceeded = false;
    console.error("[approve-school-registration] Failed to delete created admin account:", error);
  }
  return cleanupSucceeded;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    console.log("[approve-school-registration] invoked");

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceRoleKey) {
      console.error("[approve-school-registration] Supabase server configuration is missing.");
      return new Response(JSON.stringify({ error: "Approval processing is unavailable." }), {
        status: 503,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);

    // ──────────────────────────────────────────────────────────────────────
    // Verify caller is super_admin
    // ──────────────────────────────────────────────────────────────────────

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Missing authorization header" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const token = authHeader.replace("Bearer ", "");
    const { data: { user: caller }, error: userError } = await supabaseAdmin.auth.getUser(token);

    if (userError || !caller) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: isSuperAdmin } = await supabaseAdmin.rpc("has_role", {
      _user_id: caller.id,
      _role: "super_admin",
    });

    if (!isSuperAdmin) {
      return new Response(
        JSON.stringify({ error: "Forbidden: super_admin only" }),
        {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const body = await req.json();
    const { action, registration_id, rejection_reason, admin_email, admin_name } = body;

    // ──────────────────────────────────────────────────────────────────────
    // ACTION: APPROVE
    // ──────────────────────────────────────────────────────────────────────

    if (action === "approve") {
      if (
        typeof registration_id !== "string" ||
        typeof admin_email !== "string" ||
        typeof admin_name !== "string" ||
        !admin_email.trim() ||
        !admin_name.trim() ||
        admin_name.trim().length > 160 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(admin_email.trim())
      ) {
        return new Response(
          JSON.stringify({
            error: "Missing or invalid fields: registration_id, admin_email, admin_name",
          }),
          {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      // Fetch the registration request
      const { data: req_data, error: reqError } = await supabaseAdmin
        .from("school_registration_requests")
        .select("*")
        .eq("id", registration_id)
        .single();

      if (reqError || !req_data) {
        return new Response(
          JSON.stringify({ error: "Registration request not found" }),
          {
            status: 404,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      if (req_data.status !== "pending") {
        return new Response(
          JSON.stringify({
            error: `Registration is not pending (status: ${req_data.status})`,
          }),
          {
            status: 409,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      // Step 1: Approve the registration via SQL function
      const { data: approvalResult, error: approvalError } = await supabaseAdmin.rpc(
        "approve_school_registration",
        {
          _req_id: registration_id,
          _reviewed_by: caller.id,
        }
      );

      if (approvalError) {
        console.error("[approve-school-registration] Approval error:", approvalError);
        return new Response(
          JSON.stringify({ error: approvalError.message || "Failed to approve registration" }),
          {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      const school_id = approvalResult?.[0]?.school_id;
      const school_slug = approvalResult?.[0]?.school_slug;

      if (!school_id || !school_slug) {
        return new Response(
          JSON.stringify({ error: "School creation failed" }),
          {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }
      const emailSchoolName = String(req_data.school_name ?? "")
        .replace(/[\u0000-\u001f\u007f]+/g, " ")
        .trim();
      const emailSchoolSlug = encodeURIComponent(String(school_slug));

      // Step 2: Create school admin auth account
      const { data: newUser, error: createError } = await supabaseAdmin.auth.admin.createUser({
        email: admin_email.trim().toLowerCase(),
        password: createTemporaryPassword(),
        email_confirm: true,
        user_metadata: {
          full_name: admin_name.trim(),
          school_id,
          school_name: req_data.school_name,
        },
      });

      if (createError) {
        console.error("[approve-school-registration] Administrator account creation failed.");
        return new Response(
          JSON.stringify({ error: "Administrator account could not be created." }),
          {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      const admin_user_id = newUser.user?.id;
      if (!admin_user_id) {
        console.error("[approve-school-registration] User creation returned no account.");
        return new Response(JSON.stringify({ error: "Administrator account could not be created." }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      let setupUrl: string;
      try {
        setupUrl = await createPasswordSetupLink(
          supabaseAdmin,
          admin_email.trim().toLowerCase(),
          admin_user_id,
        );

        const { data: profile, error: profileError } = await supabaseAdmin
          .from("profiles")
          .update({
            full_name: admin_name.trim(),
            school_id,
          })
          .eq("user_id", admin_user_id)
          .select("user_id")
          .maybeSingle();
        if (profileError || !profile) {
          throw new Error("Administrator profile could not be updated.");
        }

        const { error: roleDeleteError } = await supabaseAdmin
          .from("user_roles")
          .delete()
          .eq("user_id", admin_user_id);
        if (roleDeleteError) throw new Error("Default administrator roles could not be replaced.");

        const { error: roleError } = await supabaseAdmin.from("user_roles").insert({
          user_id: admin_user_id,
          role: "admin",
          school_id,
        });
        if (roleError) throw new Error("Administrator role could not be assigned.");

        const { error: mappingError } = await supabaseAdmin.from("school_admins").insert({
          school_id,
          user_id: admin_user_id,
        });
        if (mappingError) throw new Error("School administrator mapping could not be created.");
      } catch (setupError) {
        console.error("[approve-school-registration] Administrator setup failed:", setupError);
        const cleanedUp = await cleanupCreatedAdminAccount(supabaseAdmin, admin_user_id);
        if (!cleanedUp) {
          console.error("[approve-school-registration] Created administrator cleanup was incomplete.");
        }
        return new Response(
          JSON.stringify({ error: "Administrator setup could not be completed. Contact support." }),
          {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      // Send the school approval email independently from the administrator setup email.
      const approvalEmailHtml = `
        <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
          <h2>Your School Registration is Approved! 🎉</h2>
          <p>Dear <strong>${escapeEmailHtml(req_data.contact_person)}</strong>,</p>
          <p>Great news! Your school <strong>${escapeEmailHtml(req_data.school_name)}</strong> has been approved and is now active on Academia HQ.</p>
          
          <div style="margin: 20px 0; padding: 15px; background-color: #d4edda; border-left: 4px solid #28a745; border-radius: 4px;">
            <p><strong style="color: #155724;">Your School Portal is Ready</strong></p>
            <p>Login URL: <code style="background-color: #fff; padding: 2px 6px; border-radius: 3px;">/school/${escapeEmailHtml(emailSchoolSlug)}</code></p>
          </div>

          <h3>Next Steps</h3>
          <ol style="margin: 15px 0; padding-left: 20px;">
            <li>Visit your school portal: <a href="https://academiahq.pro/school/${escapeEmailHtml(emailSchoolSlug)}">/school/${escapeEmailHtml(emailSchoolSlug)}</a></li>
            <li>The school administrator will receive a separate secure account setup email</li>
            <li>Update your school settings (logo, contact info, etc.)</li>
            <li>Add instructors, classes, and students</li>
            <li>Create your first exam</li>
          </ol>

          <div style="margin-top: 30px; padding: 15px; background-color: #f8f9fa; border-radius: 4px;">
            <p><strong>Need Help?</strong></p>
            <p>Contact us at <a href="mailto:support@academiahq.pro">support@academiahq.pro</a></p>
            <p>WhatsApp: <a href="https://wa.me/2349039580317">+234-903-958-0317</a></p>
          </div>

          <div style="margin-top: 40px; padding-top: 20px; border-top: 1px solid #ddd; font-size: 12px; color: #666;">
            <p>© 2026 Academia HQ. All rights reserved.</p>
          </div>
        </div>
      `;

      try {
        await sendInternalEmail({
          to: req_data.email,
          subject: `Welcome! ${emailSchoolName} is Approved`,
          html: approvalEmailHtml,
        });
        console.log("[approve-school-registration] Approval email sent to", req_data.email);
      } catch (emailError) {
        console.error("[approve-school-registration] Failed to send approval email:", emailError);
      }

      try {
        await sendInternalEmail({
          to: admin_email.trim().toLowerCase(),
          subject: `Set up your ${emailSchoolName} administrator account`,
          html: `
            <div style="font-family:Arial,sans-serif;line-height:1.6;color:#333;">
              <h2>Your ${escapeEmailHtml(emailSchoolName)} admin account is ready</h2>
              <p>Hello ${escapeEmailHtml(admin_name.trim())},</p>
              <p>Your administrator account has been created. Use the secure, single-use link below to set your password.</p>
              <p><a href="${escapeEmailHtml(setupUrl)}" style="display:inline-block;padding:12px 24px;background:#2563eb;color:#fff;text-decoration:none;border-radius:6px;">Set up your password</a></p>
              <p>For your security, this link will expire. If it has expired, contact support to request a new one.</p>
              <p>School portal: <a href="https://academiahq.pro/school/${escapeEmailHtml(emailSchoolSlug)}">https://academiahq.pro/school/${escapeEmailHtml(emailSchoolSlug)}</a></p>
            </div>
          `,
          idempotencyKey: `school-admin-setup:${admin_user_id}`,
        });
      } catch (emailError) {
        console.error("[approve-school-registration] Failed to send admin setup email:", emailError);
        const cleanedUp = await cleanupCreatedAdminAccount(supabaseAdmin, admin_user_id);
        if (!cleanedUp) {
          console.error("[approve-school-registration] Created administrator cleanup was incomplete.");
        }
        return new Response(
          JSON.stringify({ error: "Administrator setup email could not be sent. Contact support." }),
          {
            status: 502,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      return new Response(
        JSON.stringify({
          success: true,
          message: "School registration approved successfully",
          school_id,
          school_slug,
          admin_user_id,
        }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // ──────────────────────────────────────────────────────────────────────
    // ACTION: REJECT
    // ──────────────────────────────────────────────────────────────────────

    if (action === "reject") {
      if (!registration_id || !rejection_reason) {
        return new Response(
          JSON.stringify({
            error: "Missing required fields: registration_id, rejection_reason",
          }),
          {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      // Fetch the registration request
      const { data: req_data, error: reqError } = await supabaseAdmin
        .from("school_registration_requests")
        .select("*")
        .eq("id", registration_id)
        .single();

      if (reqError || !req_data) {
        return new Response(
          JSON.stringify({ error: "Registration request not found" }),
          {
            status: 404,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      if (req_data.status !== "pending") {
        return new Response(
          JSON.stringify({
            error: `Registration is not pending (status: ${req_data.status})`,
          }),
          {
            status: 409,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      // Call SQL function to reject
      const { error: rejectError } = await supabaseAdmin.rpc(
        "reject_school_registration",
        {
          _req_id: registration_id,
          _reviewed_by: caller.id,
          _rejection_reason: rejection_reason.trim(),
        }
      );

      if (rejectError) {
        console.error("[approve-school-registration] Rejection error:", rejectError);
        return new Response(
          JSON.stringify({ error: rejectError.message || "Failed to reject registration" }),
          {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      // Send rejection email
      const rejectionEmailHtml = `
        <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
          <h2>School Registration - Status Update</h2>
          <p>Dear <strong>${escapeEmailHtml(req_data.contact_person)}</strong>,</p>
          <p>Thank you for your interest in Academia HQ. After careful review, we are unable to approve your school registration at this time.</p>
          
          <div style="margin: 20px 0; padding: 15px; background-color: #f8d7da; border-left: 4px solid #dc3545; border-radius: 4px;">
            <p><strong style="color: #721c24;">Reason for Rejection:</strong></p>
            <p style="white-space: pre-wrap;">${escapeEmailHtml(rejection_reason.trim())}</p>
          </div>

          <h3>Next Steps</h3>
          <p>If you have questions about this decision or would like to resubmit your application with corrections, please contact us.</p>

          <div style="margin-top: 30px; padding: 15px; background-color: #f8f9fa; border-radius: 4px;">
            <p><strong>Questions?</strong></p>
            <p>Contact us at <a href="mailto:support@academiahq.pro">support@academiahq.pro</a></p>
            <p>WhatsApp: <a href="https://wa.me/2349039580317">+234-903-958-0317</a></p>
          </div>

          <div style="margin-top: 40px; padding-top: 20px; border-top: 1px solid #ddd; font-size: 12px; color: #666;">
            <p>© 2026 Academia HQ. All rights reserved.</p>
          </div>
        </div>
      `;

      try {
        await sendInternalEmail({
          to: req_data.email,
          subject: "School Registration - Update",
          html: rejectionEmailHtml,
        });
        console.log("[approve-school-registration] Rejection email sent to", req_data.email);
      } catch (emailError) {
        console.error("[approve-school-registration] Failed to send rejection email:", emailError);
      }

      return new Response(
        JSON.stringify({
          success: true,
          message: "Registration rejected successfully",
        }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    return new Response(
      JSON.stringify({ error: "Invalid action. Use 'approve' or 'reject'" }),
      {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (err: any) {
    console.error("[approve-school-registration] Unhandled exception:", err?.message);
    return new Response(
      JSON.stringify({
        error: "Approval processing failed. Please contact support.",
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
