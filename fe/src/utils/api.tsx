import { showError, showSuccess } from "../components/AppToast";

export class ApiError extends Error {
  constructor(public messages: string[]) {
    super(messages.join("; "));
  }
}

async function readErrors(res: Response): Promise<string[]> {
  try {
    const body = await res.json();
    if (typeof body.detail === "string") return [body.detail];
    if (Array.isArray(body.detail)) {
      return body.detail.map((d: unknown) =>
        typeof d === "string"
          ? d
          : `${(d as any).loc?.slice(1).join(".")}: ${(d as any).msg}`,
      );
    }
  } catch {
    // body wasn't JSON
  }
  return [`Request failed: ${res.status}`];
}

// Same id every time, so a new toast replaces the old one (one message at a time)
const TOAST_ID = "api";

type ApiInit = RequestInit & {
  success?: string; // toast shown when the request works
  silent?: boolean; // skip the error toast (GET helpers, inline errors)
};

export async function api<T>(url: string, init: ApiInit = {}): Promise<T> {
  const { success, silent, ...fetchInit } = init;
  const res = await fetch(url, fetchInit);

  if (!res.ok) {
    const messages = await readErrors(res);
    if (!silent) showError(messages);
    throw new ApiError(messages);
  }

  if (success) showSuccess(success);
  return res.json() as Promise<T>;
}