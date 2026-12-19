import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { sendInternalEmail } from "./internalEmail.ts";

type RequestEmailDeliveryType = "admin_notification" | "requester_confirmation";
type RequestType = "implementation" | "school_registration";
type SupabaseAdmin = ReturnType<typeof createClient>;

interface DeliveryMessage {
  to: string | string[];
  subject: string;
  html: string;
}

export async function sendRequestEmailOnce(
  supabaseAdmin: SupabaseAdmin,
  requestType: RequestType,
  requestId: string,
  deliveryType: RequestEmailDeliveryType,
  message: DeliveryMessage,
  deliveryVersion = 1,
): Promise<void> {
  if (!Number.isSafeInteger(deliveryVersion) || deliveryVersion < 1) {
    throw new Error("Request email delivery version is invalid.");
  }

  const claimToken = crypto.randomUUID();
  const { data: claimRows, error: claimError } = await supabaseAdmin.rpc(
    "claim_request_email_delivery",
    {
      _request_type: requestType,
      _request_id: requestId,
      _delivery_type: deliveryType,
      _claim_token: claimToken,
      _delivery_version: deliveryVersion,
    },
  );
  if (claimError) throw new Error(`Could not claim ${deliveryType}: ${claimError.message}`);

  const claim = Array.isArray(claimRows) ? claimRows[0] : null;
  if (!claim || typeof claim.current_status !== "string") {
    throw new Error(`Could not read the ${deliveryType} claim result.`);
  }
  if (claim.claimed !== true) {
    if (claim.current_status === "sent" || claim.current_status === "processing") return;
    throw new Error(`${deliveryType} cannot be retried after the Resend idempotency window.`);
  }
  if (typeof claim.idempotency_key !== "string" || !claim.idempotency_key) {
    throw new Error(`The ${deliveryType} claim has no idempotency key.`);
  }

  try {
    await sendInternalEmail({
      ...message,
      idempotencyKey: claim.idempotency_key,
    });
  } catch (sendError) {
    const errorMessage = sendError instanceof Error ? sendError.message : String(sendError);
    const { data: completed, error: completionError } = await supabaseAdmin.rpc(
      "complete_request_email_delivery",
      {
        _request_type: requestType,
        _request_id: requestId,
        _delivery_type: deliveryType,
        _claim_token: claimToken,
        _delivery_version: deliveryVersion,
        _success: false,
        _error: errorMessage,
      },
    );
    if (completionError || completed !== true) {
      console.error(
        `[request-email] Failed to record ${deliveryType} failure for ${requestId}:`,
        completionError ?? "claim token is no longer current",
      );
    }
    throw sendError;
  }

  const { data: completed, error: completionError } = await supabaseAdmin.rpc(
    "complete_request_email_delivery",
    {
      _request_type: requestType,
      _request_id: requestId,
      _delivery_type: deliveryType,
      _claim_token: claimToken,
      _success: true,
      _delivery_version: deliveryVersion,
    },
  );
  if (completionError || completed !== true) {
    throw new Error(
      `Email was accepted but ${deliveryType} status could not be finalized: ${
        completionError?.message ?? "claim token is no longer current"
      }`,
    );
  }
}
