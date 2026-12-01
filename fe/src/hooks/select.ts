import { useEffect, useState } from "react";

export type SelectItem = string | Record<string, unknown>;

// plain list, or PageWrapper { data: [...] }
type SelectResponse = SelectItem[] | { data: SelectItem[] };

function toList(body: SelectResponse): SelectItem[] {
  if (Array.isArray(body)) return body;
  if (body && Array.isArray(body.data)) return body.data;
  throw new Error("Unexpected response shape");
}

export function useSelectData(endpoint?: string) {
  const [data, setData] = useState<SelectItem[]>([]);
  const [loading, setLoading] = useState(Boolean(endpoint));
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!endpoint) {
      setData([]);
      setLoading(false);
      setError(null);
      return;
    }

    const controller = new AbortController();

    setLoading(true);
    setError(null);

    fetch(endpoint, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) {
          throw new Error(`Request failed: ${res.status}`);
        }

        return res.json() as Promise<SelectResponse>;
      })
      .then((body) => setData(toList(body)))
      .catch((err: unknown) => {
        if (err instanceof Error && err.name !== "AbortError") {
          setError(err);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [endpoint]);

  return { data, loading, error };
}