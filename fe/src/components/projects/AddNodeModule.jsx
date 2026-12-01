import { Box, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { getBlocks, getCategories } from "../../hooks/block";
import { useEffect, useState } from "react";
import { BlockDraggable } from "../blocks/BlockDraggable";

export default function AddNodeModule({ onClose, onSelect }) {
  const [categories, setCategories] = useState([]);
  const [category, setCategory] = useState(null); // null = top level
  const [blocks, setBlocks] = useState([]);
  const [catStatus, setCatStatus] = useState("loading");
  const [blockStatus, setBlockStatus] = useState("loading");
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");

  // debounce the search text
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);

  // load categories once
  useEffect(() => {
    const ctrl = new AbortController();
    getCategories(ctrl.signal)
      .then((data) => {
        setCategories(data);
        setCatStatus("ready");
      })
      .catch((err) => {
        if (err.name !== "AbortError") setCatStatus("error");
      });
    return () => ctrl.abort();
  }, []);

  // load blocks when category or search changes
  useEffect(() => {
    if (!category) return;
    const ctrl = new AbortController();
    setBlockStatus("loading");
    getBlocks({ category: category.key, q: debouncedQuery }, ctrl.signal)
      .then((data) => {
        setBlocks(data);
        setBlockStatus("ready");
      })
      .catch((err) => {
        if (err.name !== "AbortError") setBlockStatus("error");
      });
    return () => ctrl.abort();
  }, [category, debouncedQuery]);

  const resetSearch = () => {
    setQuery("");
    setDebouncedQuery("");
  };

  const goBack = () => {
    setCategory(null);
    setBlocks([]);
    resetSearch();
  };

  const openCategory = (c) => {
    setBlocks([]); // clear the previous category's blocks
    resetSearch();
    setCategory(c);
  };

  const pickBlock = (b) => {
    onSelect?.(b);
    onClose?.();
  };

  const status = category ? blockStatus : catStatus;
  const q = query.trim().toLowerCase();
  const items = category
    ? blocks // server already filtered
    : categories.filter((c) => c.label.toLowerCase().includes(q));

  return (
    <div className="rounded-xl border border-line bg-surface">
      <div className="flex flex-col gap-2 p-3">
        <label className="flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-2">
          <Search size={16} />
          <input
            className="w-full bg-transparent text-sm outline-none"
            placeholder={category ? `Search in ${category.label}` : "Search blocks"}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>

        {category && (
          <button
            onClick={goBack}
            className="flex items-center gap-1 px-1 text-sm opacity-70 hover:opacity-100"
          >
            <ChevronLeft size={16} />
            {category.label}
          </button>
        )}

        {status === "loading" && (
          <p className="px-4 py-6 text-sm opacity-60">Loading…</p>
        )}
        {status === "error" && (
          <p className="px-4 py-6 text-sm text-red-600">Couldn't load. Try again.</p>
        )}
        {status === "ready" && items.length === 0 && (
          <p className="px-4 py-6 text-sm opacity-60">Nothing found.</p>
        )}
        {status === "ready" && items.length > 0 && !category && (
          <ul className="max-h-[60vh] overflow-y-auto">
            {items.map((c) => (
              <li key={c.key}>
                <button
                  onClick={() => openCategory(c)}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-black/5"
                >
                  <Box size={18} />
                  <span className="flex-1">{c.label}</span>
                  <ChevronRight size={16} className="opacity-50" />
                </button>
              </li>
            ))}
          </ul>
        )}

        {status === "ready" && items.length > 0 && category && (
          <div className="grid max-h-[60vh] grid-cols-2 gap-2 overflow-y-auto">
            {items.map((b) => (
              <BlockDraggable key={b.key} block={b} onClick={pickBlock} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}