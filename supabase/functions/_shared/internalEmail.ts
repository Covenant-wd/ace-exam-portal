interface InternalEmailMessage {
  to: string | string[];
  subject: string;
  html: string;
  idempotencyKey?: string;
}

export async function sendInternalEmail(message: InternalEmailMessage): Promise<void> {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const invokeSecret = Deno.env.get("EMAIL_INVOKE_SECRET");

  if (!supabaseUrl || !anonKey || !invokeSecret) {
    throw new Error("Internal email dispatch is not configured.");
  }
  if (
    !message.subject.trim() ||
    message.subject.length > 200 ||
    /[\u0000-\u001f\u007f]/.test(message.subject) ||
    message.html.length > 100_000 ||
    (message.idempotencyKey !== undefined &&
      (!message.idempotencyKey || message.idempotencyKey.length > 256))
  ) {
    throw new Error("Internal email message failed validation.");
  }

  const recipients = Array.isArray(message.to) ? message.to : [message.to];
  if (
    recipients.length === 0 ||
    recipients.length > 50 ||
    recipients.some((recipient) =>
      typeof recipient !== "string" ||
      recipient.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient.trim())
    )
  ) {
    throw new Error("Internal email recipients failed validation.");
  }

  const response = await fetch(`${supabaseUrl.replace(/\/+$/, "")}/functions/v1/send-email`, {
    method: "POST",
    headers: {
      apikey: anonKey,
      "x-email-invoke-secret": invokeSecret,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(message),
  });
  const responseText = await response.text();
  let responseBody: { success?: boolean } | null = null;
  try {
    responseBody = JSON.parse(responseText);
  } catch {
    responseBody = null;
  }

  if (!response.ok || responseBody?.success !== true) {
    throw new Error(`Internal email dispatcher returned ${response.status}: ${responseText.slice(0, 1000)}`);
  }
}
