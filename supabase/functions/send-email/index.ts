const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-email-invoke-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  const invokeSecret = Deno.env.get("EMAIL_INVOKE_SECRET");
  const incomingSecret = req.headers.get("x-email-invoke-secret");
  if (!invokeSecret || !incomingSecret || incomingSecret !== invokeSecret) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }

  const resendApiKey = Deno.env.get("RESEND_API_KEY");
  if (!resendApiKey) {
    console.error("[send-email] RESEND_API_KEY secret is not set");
    return jsonResponse({ error: "Email delivery is not configured" }, 503);
  }

  try {
    const body: unknown = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return jsonResponse({ error: "Invalid request body" }, 400);
    }
    const payload = body as Record<string, unknown>;
    const { to, subject, html, idempotencyKey } = payload;
    if (
      Object.keys(payload).some((key) => !["to", "subject", "html", "idempotencyKey"].includes(key)) ||
      typeof subject !== "string" ||
      !subject.trim() ||
      subject.length > 200 ||
      /[\u0000-\u001f\u007f]/.test(subject) ||
      typeof html !== "string" ||
      html.length === 0 ||
      html.length > 100_000 ||
      !(typeof to === "string" || (Array.isArray(to) && to.every((recipient) => typeof recipient === "string"))) ||
      (idempotencyKey !== undefined &&
        (typeof idempotencyKey !== "string" ||
          idempotencyKey.length === 0 ||
          idempotencyKey.length > 256))
    ) {
      return jsonResponse({ error: "Invalid email message" }, 400);
    }

    const recipients = Array.from(new Set(
      (Array.isArray(to) ? to : [to])
        .map((recipient) => (recipient as string).trim().toLowerCase())
        .filter(Boolean)
    ));
    if (
      recipients.length === 0 ||
      recipients.length > 50 ||
      recipients.some((recipient) =>
        recipient.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)
      )
    ) {
      return jsonResponse({ error: "Invalid email recipients" }, 400);
    }

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
        ...(typeof idempotencyKey === "string"
          ? { "Idempotency-Key": idempotencyKey }
          : {}),
      },
      body: JSON.stringify({
        from: "Academia HQ <support@academiahq.pro>",
        to: recipients,
        subject,
        html,
      }),
    });

    const responseText = await response.text();
    if (!response.ok) {
      console.error("[send-email] Resend API error:", response.status, responseText.slice(0, 1000));
      return jsonResponse({ error: "Failed to send email" }, 502);
    }

    let responseData: unknown = null;
    try {
      responseData = JSON.parse(responseText);
    } catch {
      responseData = { accepted: true };
    }
    return jsonResponse({ success: true, data: responseData }, 200);
  } catch (error) {
    console.error("[send-email] Dispatcher failed:", error);
    return jsonResponse({ error: "Email delivery failed" }, 502);
  }
});
