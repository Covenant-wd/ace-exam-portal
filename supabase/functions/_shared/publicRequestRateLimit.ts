import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

type SupabaseAdmin = ReturnType<typeof createClient>;
const SIGNATURE_MAX_AGE_SECONDS = 60;
const CLIENT_IP_SIGNATURE_MESSAGE = "academiahq-public-request-ip:v1";

export async function consumePublicRequestLimit(
  supabaseAdmin: SupabaseAdmin,
  requestType: "implementation" | "school_registration",
  email: string,
  ipAddress: string,
): Promise<boolean> {
  const [ipHash, emailHash] = await Promise.all([
    hashRateLimitKey(`rate-limit:v1:ip:${ipAddress}`),
    hashRateLimitKey(`rate-limit:v1:email:${requestType}:${email.trim().toLowerCase()}`),
  ]);
  const { data, error } = await supabaseAdmin.rpc("consume_public_request_rate_limit", {
    _request_type: requestType,
    _ip_hash: ipHash,
    _email_hash: emailHash,
  });
  if (error) {
    throw new Error(`Public request rate limit could not be checked: ${error.message}`);
  }
  if (typeof data !== "boolean") {
    throw new Error("Public request rate limit returned no decision.");
  }
  return data;
}

export async function consumePublicNotificationRetryLimit(
  supabaseAdmin: SupabaseAdmin,
  requestType: "implementation" | "school_registration",
  requestId: string,
  ipAddress: string,
  requestVersion = 1,
): Promise<boolean> {
  if (!Number.isSafeInteger(requestVersion) || requestVersion < 1) {
    throw new Error("Public notification retry version is invalid.");
  }
  const [ipHash, requestHash] = await Promise.all([
    hashRateLimitKey(`notification-retry:v1:ip:${ipAddress}`),
    hashRateLimitKey(
      `notification-retry:v1:request:${requestType}:${requestId.toLowerCase()}:${requestVersion}`,
    ),
  ]);
  const { data, error } = await supabaseAdmin.rpc("consume_public_notification_retry_rate_limit", {
    _request_type: requestType,
    _ip_hash: ipHash,
    _request_hash: requestHash,
  });
  if (error) {
    throw new Error(`Public notification retry limit could not be checked: ${error.message}`);
  }
  if (typeof data !== "boolean") {
    throw new Error("Public notification retry limit returned no decision.");
  }
  return data;
}

export async function getTrustedClientIp(req: Request): Promise<string | null> {
  const ipAddress = normalizeIp(req.headers.get("x-academia-client-ip") ?? "");
  const timestamp = req.headers.get("x-academia-client-ip-timestamp") ?? "";
  const signature = req.headers.get("x-academia-client-ip-signature") ?? "";
  let secret: string;
  try {
    secret = getRateLimitSecret();
  } catch {
    return null;
  }
  if (!ipAddress || !/^\d{10}$/.test(timestamp) || !/^[0-9a-f]{64}$/.test(signature)) return null;

  const timestampSeconds = Number(timestamp);
  if (Math.abs(Math.floor(Date.now() / 1000) - timestampSeconds) > SIGNATURE_MAX_AGE_SECONDS) {
    return null;
  }

  try {
    const key = await importHmacKey(secret);
    const message = `${CLIENT_IP_SIGNATURE_MESSAGE}\n${ipAddress}\n${timestamp}`;
    return await crypto.subtle.verify(
      "HMAC",
      key,
      hexToBytes(signature),
      new TextEncoder().encode(message),
    ) ? ipAddress : null;
  } catch {
    return null;
  }
}

async function hashRateLimitKey(value: string): Promise<string> {
  const key = await importHmacKey(getRateLimitSecret());
  const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function getRateLimitSecret(): string {
  const secret = Deno.env.get("PUBLIC_REQUEST_RATE_LIMIT_HMAC_SECRET");
  if (!secret || new TextEncoder().encode(secret).length < 32) {
    throw new Error("PUBLIC_REQUEST_RATE_LIMIT_HMAC_SECRET is missing or too short.");
  }
  return secret;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

function hexToBytes(value: string): Uint8Array {
  const bytes = new Uint8Array(value.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

function normalizeIp(value: string): string | null {
  const ipAddress = value.trim();
  if (!ipAddress || ipAddress.length > 45 || /[\s,]/.test(ipAddress)) return null;

  const ipv4 = ipAddress.split(".");
  if (ipv4.length === 4 && ipv4.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255)) {
    return ipv4.map((part) => String(Number(part))).join(".");
  }
  if (ipAddress.includes(":")) {
    try {
      const hostname = new URL(`http://[${ipAddress}]/`).hostname;
      if (hostname.startsWith("[") && hostname.endsWith("]")) {
        return hostname.slice(1, -1).toLowerCase();
      }
    } catch {
      return null;
    }
  }
  return null;
}
