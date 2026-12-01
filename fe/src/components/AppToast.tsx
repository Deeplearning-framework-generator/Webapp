import toast, { type Toast } from "react-hot-toast";
import type { ReactNode } from "react";

type Variant = "error" | "success";

const accent: Record<Variant, string> = {
  error: "bg-danger",
  success: "bg-ok",
};

function ToastCard({ t, variant, children }: { t: Toast; variant: Variant; children: ReactNode }) {
  return (
    <div
      className={`pointer-events-auto flex w-full max-w-md overflow-hidden rounded-lg border border-line bg-surface text-ink shadow-lg transition-all duration-200 ${
        t.visible ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"
      }`}
    >
      <div className={`w-1 shrink-0 ${accent[variant]}`} />
      <div className="min-w-0 flex-1 break-words p-4 text-sm">{children}</div>
      <button
        onClick={() => toast.dismiss(t.id)}
        className="border-l border-line px-4 text-sm font-medium text-accent hover:bg-hover focus:outline-none"
      >
        Close
      </button>
    </div>
  );
}

const TOAST_ID = "api"; // fixed id: a new toast replaces the old one

export function showError(messages: string | string[]) {
  const list = [messages].flat();
  toast.custom(
    (t) => (
      <ToastCard t={t} variant="error">
        {list.length === 1 ? (
          list[0]
        ) : (
          <ul className="list-disc space-y-1 pl-4">
            {list.map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        )}
      </ToastCard>
    ),
    { id: TOAST_ID, duration: 8000 },
  );
}

export function showSuccess(message: string) {
  toast.custom(
    (t) => (
      <ToastCard t={t} variant="success">
        {message}
      </ToastCard>
    ),
    { id: TOAST_ID, duration: 3000 },
  );
}