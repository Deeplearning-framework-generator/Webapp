import { useEffect, useState } from "react";
import { Block, getBlocks } from "../../hooks/block";
import { controlClass, Field } from "../Field";

function useDebounced<T>(value: T, ms = 250): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

type Props = {
  id: string;
  label: string;
  value: string; // a registry_name
  onChange: (registryName: string, block?: Block) => void;
};

export function BlockPicker({ id, label, value, onChange }: Props) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<Block[]>([]);
  const [loading, setLoading] = useState(false);
  const debounced = useDebounced(query);

  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    setLoading(true);
    getBlocks({ name: debounced, current_page: 1 }, ctrl.signal)
      .then((page) => setOptions(page.data))
      .catch((e) => {
        if (e.name !== "AbortError") setOptions([]);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [debounced, open]);

  return (
    <Field id={id} label={label}>
      <div className="relative">
        <input
          id={id}
          className={controlClass}
          value={open ? query : value}
          placeholder="Search blocks..."
          onFocus={() => { setQuery(""); setOpen(true); }}
          onBlur={() => setOpen(false)}
          onChange={(e) => setQuery(e.target.value)}
        />
        {open && (
          <ul className="absolute z-10 mt-1 max-h-60 w-full overflow-auto rounded-md border border-line bg-surface">
            {loading && <li className="px-3 py-2 text-sm text-muted">Loading...</li>}
            {!loading && options.length === 0 && (
              <li className="px-3 py-2 text-sm text-muted">No matches</li>
            )}
            {options.map((b) => (
              <li
                key={b.id}
                className="cursor-pointer px-3 py-2 text-sm hover:bg-surface-soft"
                // mousedown fires before blur, so the click isn't lost when the list closes
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(b.registry_name ?? "", b);
                  setOpen(false);
                }}
              >
                {b.name} <span className="text-muted">{b.registry_name}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Field>
  );
}