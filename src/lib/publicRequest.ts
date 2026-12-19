type PublicRequestFunction = "handle-school-registration" | "notify-implementation-request";

interface PublicRequestError extends Error {
  context?: Response;
}

interface PublicRequestResponse {
  success?: boolean;
  error?: string;
  message?: string;
  notificationFailures?: string[];
  registration_id?: string;
}

export async function invokePublicRequest(
  functionName: PublicRequestFunction,
  body: Record<string, unknown>,
): Promise<{ data: PublicRequestResponse | null; error: PublicRequestError | null }> {
  const proxyUrl = import.meta.env.VITE_PUBLIC_REQUEST_PROXY_URL as string | undefined;
  if (!proxyUrl) {
    return {
      data: null,
      error: new Error("Public request proxy is not configured.") as PublicRequestError,
    };
  }

  let endpoint: URL;
  try {
    endpoint = new URL(`${proxyUrl.replace(/\/+$/, "")}/${functionName}`);
    const developmentHost = ["localhost", "127.0.0.1"].includes(endpoint.hostname);
    if (
      (endpoint.protocol !== "https:" && !developmentHost) ||
      endpoint.username ||
      endpoint.password ||
      endpoint.search ||
      endpoint.hash
    ) {
      throw new Error("Invalid public request proxy URL.");
    }
  } catch {
    return {
      data: null,
      error: new Error("Public request proxy configuration is invalid.") as PublicRequestError,
    };
  }

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    let data: PublicRequestResponse | null = null;
    try {
      const parsed: unknown = await response.clone().json();
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const record = parsed as Record<string, unknown>;
        data = {
          success: typeof record.success === "boolean" ? record.success : undefined,
          error: typeof record.error === "string" ? record.error : undefined,
          message: typeof record.message === "string" ? record.message : undefined,
          notificationFailures: Array.isArray(record.notificationFailures)
            ? record.notificationFailures.filter((value): value is string => typeof value === "string")
            : undefined,
          registration_id: typeof record.registration_id === "string" ? record.registration_id : undefined,
        };
      }
    } catch {
      data = null;
    }

    if (!response.ok) {
      const error = new Error(
        typeof data?.error === "string" ? data.error : "Public request could not be completed.",
      ) as PublicRequestError;
      error.context = response;
      return { data, error };
    }
    return { data, error: null };
  } catch (caught) {
    return {
      data: null,
      error: caught instanceof Error
        ? caught as PublicRequestError
        : new Error("Public request proxy could not be reached.") as PublicRequestError,
    };
  }
}
