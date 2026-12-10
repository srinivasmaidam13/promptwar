export interface ApiFetchOptions extends RequestInit {
  rawResponse?: boolean;
}

export async function apiFetch<T = any>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const { headers, rawResponse, ...rest } = options;
  const reqHeaders = new Headers(headers);
  reqHeaders.set("X-Detective-Request", "1");
  if (rest.body && !(rest.body instanceof FormData) && !reqHeaders.has("Content-Type")) {
    reqHeaders.set("Content-Type", "application/json");
  }

  const res = await fetch(path, {
    credentials: "include",
    headers: reqHeaders,
    ...rest,
  });

  if (rawResponse) {
    return res as unknown as T;
  }

  const text = await res.text();
  let data: any = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { detail: text };
    }
  }

  if (!res.ok) {
    const msg = typeof data?.detail === "string"
      ? data.detail
      : Array.isArray(data?.detail)
        ? data.detail.map((e: any) => e.msg || String(e)).join("; ")
        : `Request failed (${res.status})`;
    throw new Error(msg);
  }

  return data as T;
}

export function mediaUrl(path?: string | null): string | null {
  if (!path) return null;
  if (path.startsWith("http://") || path.startsWith("https://") || path.startsWith("data:") || path.startsWith("/")) {
    return path;
  }
  return `/${path}`;
}
