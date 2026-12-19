interface Env {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  PUBLIC_REQUEST_RATE_LIMIT_HMAC_SECRET: string;
  ALLOWED_ORIGINS: string;
}

const CLIENT_IP_SIGNATURE_MESSAGE = "academiahq-public-request-ip:v1";
const MAX_BODY_BYTES = 20_000;
const ALLOWED_FUNCTIONS = new Set([
  "handle-school-registration",
  "notify-implementation-request",
]);

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get("origin") ?? "";
    const allowedOrigins = new Set(env.ALLOWED_ORIGINS.split(",").map((value) => value.trim()));
    if (!origin || !allowedOrigins.has(origin)) {
      return new Response("Forbidden", { status: 403 });
    }

    const corsHeaders = {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "content-type",
      "Access-Control-Max-Age": "600",
      "Vary": "Origin",
    };
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }
    if (request.method !== "POST") {
      return jsonResponse({ error: "Method not allowed." }, 405, corsHeaders);
    }

    const functionName = requestUrlFunctionName(request.url);
    if (!functionName || !ALLOWED_FUNCTIONS.has(functionName)) {
      return jsonResponse({ error: "Not found." }, 404, corsHeaders);
    }
    if (new TextEncoder().encode(env.PUBLIC_REQUEST_RATE_LIMIT_HMAC_SECRET).length < 32) {
      console.error("Public request proxy HMAC secret is missing or too short.");
      return jsonResponse({ error: "Request service is unavailable." }, 503, corsHeaders);
    }

    const clientIp = normalizeIp(request.headers.get("cf-connecting-ip") ?? "");
    if (!clientIp) {
      console.error("Cloudflare did not provide a valid client IP.");
      return jsonResponse({ error: "Request service is unavailable." }, 503, corsHeaders);
    }
    const contentLength = Number(request.headers.get("content-length") ?? 0);
    if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
      return jsonResponse({ error: "Request is too large." }, 413, corsHeaders);
    }

    const body = await readBoundedBody(request, MAX_BODY_BYTES);
    if (!body) {
      return jsonResponse({ error: "Request is too large." }, 413, corsHeaders);
    }

    const timestamp = Math.floor(Date.now() / 1000).toString();
    const signature = await signClientIp(
      env.PUBLIC_REQUEST_RATE_LIMIT_HMAC_SECRET,
      clientIp,
      timestamp,
    );
    const supabaseOrigin = new URL(env.SUPABASE_URL);
    if (supabaseOrigin.protocol !== "https:") {
      console.error("Supabase URL must use HTTPS.");
      return jsonResponse({ error: "Request service is unavailable." }, 503, corsHeaders);
    }

    const upstreamHeaders = new Headers({
      "apikey": env.SUPABASE_ANON_KEY,
      "authorization": `Bearer ${env.SUPABASE_ANON_KEY}`,
      "content-type": "application/json",
      "x-academia-client-ip": clientIp,
      "x-academia-client-ip-timestamp": timestamp,
      "x-academia-client-ip-signature": signature,
    });
    const upstreamUrl = `${env.SUPABASE_URL.replace(/\/+$/, "")}/functions/v1/${functionName}`;
    const upstreamResponse = await fetch(upstreamUrl, {
      method: "POST",
      headers: upstreamHeaders,
      body,
      redirect: "manual",
    });
    const responseHeaders = new Headers(upstreamResponse.headers);
    responseHeaders.set("Access-Control-Allow-Origin", origin);
    responseHeaders.set("Access-Control-Allow-Methods", "POST, OPTIONS");
    responseHeaders.set("Access-Control-Allow-Headers", "content-type");
    responseHeaders.set("Vary", "Origin");
    responseHeaders.set("Cache-Control", "no-store");
    return new Response(upstreamResponse.body, {
      status: upstreamResponse.status,
      headers: responseHeaders,
    });
  },
};

async function readBoundedBody(request: Request, maxBytes: number): Promise<Uint8Array | null> {
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

function requestUrlFunctionName(requestUrl: string): string | null {
  const url = new URL(requestUrl);
  const match = url.pathname.match(/^\/public-requests\/([a-z-]+)$/);
  return match?.[1] ?? null;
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

async function signClientIp(secret: string, ipAddress: string, timestamp: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const message = `${CLIENT_IP_SIGNATURE_MESSAGE}\n${ipAddress}\n${timestamp}`;
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function jsonResponse(
  body: unknown,
  status: number,
  headers: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "Content-Type": "application/json" },
  });
}
