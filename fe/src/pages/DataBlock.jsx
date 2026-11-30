import { useRef,useMemo, useState } from "react";
import { Upload } from "lucide-react";
import { Field, controlClass } from "../components/Field";
import { MODALITIES, defaultParams } from "../data/modalities";
import { useDataset, labelOf, splitOf } from "../hooks/useDataset";
import { SPLIT_KEYS, assignSplits } from "../data/splitting";

// const SPLIT_KEYS = ["train", "val", "test"];
const DEFAULT_SPLITS = { train: 80, val: 10, test: 10 };

const primaryButton =
  "rounded-md bg-accent px-4 py-2 text-sm font-medium text-white disabled:opacity-50";
const secondaryButton =
  "rounded-md border border-line bg-surface px-3 py-1.5 text-sm hover:bg-hover";

// kaggle.com/datasets/{owner}/{name} -> "owner/name"
function parseKaggleLink(url) {
  const m = url.trim().match(/kaggle\.com\/datasets\/([^/?#]+)\/([^/?#]+)/i);
  return m ? `${m[1]}/${m[2]}` : null;
}

// drive.google.com/drive/folders/{id} or drive.google.com/file/d/{id}
function parseDriveLink(url) {
  const folder = url.match(/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([\w-]+)/i);
  if (folder) return { kind: "folder", id: folder[1] };
  const file = url.match(/drive\.google\.com\/file\/d\/([\w-]+)/i);
  if (file) return { kind: "file", id: file[1] };
  return null;
}

export default function DataBlock() {
  const [name, setName] = useState("");
  const [files, setFiles] = useState([]);
  const [splits, setSplits] = useState(DEFAULT_SPLITS);
  // Kept per modality, so switching data and back keeps your edits.
  const [paramsByModality, setParamsByModality] = useState({});
  const [showChecks, setShowChecks] = useState(false);
  // Same seed = same random split. Reshuffle (step 4) changes it.
  const [seed, setSeed] = useState(42);
  // When the upload already has train/val/test folders: use them, or re-split randomly.
  const [useFolderSplits, setUseFolderSplits] = useState(true);

  const dataset = useDataset(files);
  const { modality, usable, labels, presetSplits } = dataset;
  const config = modality ? MODALITIES[modality] : null;

  // "folders" = splits come from train/val/test folders, "random" = we assign them.
  const splitMode = presetSplits && useFolderSplits ? "folders" : "random";

  // One entry per file: { file, path, label, split }.
  // CSVs are skipped: a table is one file, its rows get split later.
  const manifest = useMemo(() => {
    if (modality === null || modality === "tabular") return [];
    if (splitMode === "folders") {
      return usable.map((file) => ({
        file,
        path: file.webkitRelativePath || file.name,
        label: labelOf(file),
        split: splitOf(file),
      }));
    }
    return assignSplits(usable, labelOf, splits, seed);
  }, [usable, modality, splitMode, splits, seed]);

  // { train: 18, val: 6, test: 6 }
  const splitCounts = Object.fromEntries(
    SPLIT_KEYS.map((k) => [k, manifest.filter((m) => m.split === k).length]),
  );

  const params =modality ? { ...defaultParams(modality), ...paramsByModality[modality] } : {};
  const setParam = (key, value) =>
    setParamsByModality((prev) => ({ ...prev, [modality]: { ...prev[modality], [key]: value } }));

  const fields = config ? config.fields(params, { labels, columns: dataset.table.columns }) : [];
  const { errors, warnings } = check({ name, dataset, splits, params, splitMode, manifest, splitCounts });

  const handleSave = () => {
    const block = {
      name: name.trim(),
      modality,
      fileCount: usable.length,
      labels,
      splitMode, // "folders" or "random"
      seed, // so the same random split can be rebuilt
      // percentages in random mode, real counts in folder mode
      splits:
        splitMode === "folders"
          ? splitCounts
          : Object.fromEntries(SPLIT_KEYS.map((k) => [k, Number(splits[k]) || 0])),
      splitCounts, // real number of files per split
      // File objects can't go to JSON, so keep only path / label / split
      manifest: manifest.map(({ path, label, split }) => ({ path, label, split })),
      params,
      fields,
    };
    // TODO: send to the backend once the upload API exists
    
    console.log("Data block to save:", block);
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-start gap-4">
        <div className="flex flex-col gap-2">
          <input
            aria-label="Block name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name your data block"
            className="rounded-lg border border-line bg-hover px-3 py-1.5 text-[26px] font-semibold outline-none placeholder:text-muted focus:border-accent"


          />
          <div className="flex items-center gap-2 text-xs">
            <span className="rounded bg-active px-2 py-0.5 font-medium text-active-ink">Data</span>
            {config && (
              <span className="rounded border border-line bg-surface-soft px-2 py-0.5">
                {config.label}
              </span>
            )}
            {labels.length > 0 && <span className="text-muted">{labels.length} classes</span>}
          </div>
        </div>
        <div className="ml-auto flex gap-2">
          <button onClick={() => setShowChecks(true)} className={secondaryButton}>
            Validate
          </button>
          <button onClick={handleSave} disabled={errors.length > 0} className={primaryButton}>
            Save block
          </button>
        </div>
      </div>

      {showChecks && <Checks errors={errors} warnings={warnings} />}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <div className="flex flex-col gap-4 lg:col-span-3">
          <UploadPanel files={files} dataset={dataset} config={config} onPick={setFiles} />
          <SamplePreview dataset={dataset} />
          <FieldsTable fields={fields} />
        </div>
        <div className="flex flex-col gap-4 lg:col-span-2">
          <SplitsCard
            hasFolderSplits={Boolean(presetSplits)}
            splitMode={splitMode}
            onModeChange={setUseFolderSplits}
            splits={splits}
            setSplits={setSplits}
            splitCounts={splitCounts}
            manifest={manifest}
            onReshuffle={() => setSeed((s) => s + 1)}
          />
          <ParamsCard
            config={config}
            params={params}
            setParam={setParam}
            columns={dataset.table.columns}
          />
          <CanvasNode name={name} fields={fields} />
        </div>
      </div>
    </div>
  );
}

/* ---------- checks ---------- */

const sumSplits = (splits) => SPLIT_KEYS.reduce((sum, k) => sum + (Number(splits[k]) || 0), 0);

// { circle: { train: 4, val: 1, test: 1 }, ... }  Files without a label or split are skipped.
function countByLabel(manifest) {
  const counts = {};
  for (const { label, split } of manifest) {
    if (!label || !split) continue;
    counts[label] ??= {};
    counts[label][split] = (counts[label][split] ?? 0) + 1;
  }
  return counts;
}

// errors block saving, warnings don't
function check({ name, dataset, splits, params, splitMode, manifest, splitCounts }) {
  const { modality, usable, labels, ignoredCount } = dataset;
  const errors = [];
  const warnings = [];

  if (!name.trim()) errors.push("Give the block a name.");
  if (usable.length === 0) errors.push("Upload some image, audio, video or CSV files.");
  if (modality === "tabular" && !params.targetColumn) errors.push("Pick a target column.");

  // ----- random split: the percentages must make sense -----
  if (splitMode === "random") {
    const sum = sumSplits(splits);
    if (sum !== 100) errors.push(`Splits add up to ${sum}%, they should add up to 100%.`);
    if (SPLIT_KEYS.some((k) => Number(splits[k]) < 0)) errors.push("Split percentages can't be negative.");
    if ((Number(splits.train) || 0) <= 0) errors.push("Train needs more than 0%.");

    // A split that should get files but ended up empty for some (or all) classes
    if (manifest.length > 0) {
      const byLabel = countByLabel(manifest);
      for (const k of SPLIT_KEYS) {
        if ((Number(splits[k]) || 0) <= 0) continue; // 0% = skipped on purpose
        if (splitCounts[k] === 0) {
          warnings.push(`Too few files: ${k} gets no files at ${splits[k]}%.`);
          continue;
        }
        const short = Object.keys(byLabel).filter((label) => !byLabel[label][k]);
        if (short.length > 0) {
          warnings.push(
            `${short.join(", ")} ${short.length === 1 ? "has" : "have"} too few files to get any ${k} files.`,
          );
        }
      }
    }
  }

  // ----- folder split: point out what's missing -----
  if (splitMode === "folders" && manifest.length > 0) {
    const outside = manifest.filter((m) => !m.split).length;
    if (outside > 0) {
      warnings.push(`${outside} file(s) aren't inside a train / val / test folder and won't be used.`);
    }
    const missing = SPLIT_KEYS.filter((k) => splitCounts[k] === 0);
    if (missing.length > 0) {
      warnings.push(`No ${missing.join(" or ")} files found. Choose "Re-split randomly" to create them.`);
    }
  }

  if (modality && modality !== "tabular" && labels.length === 0) {
    warnings.push("No labels found. Put files in one folder per label, like cat/001.jpg.");
  }
  if (modality && ignoredCount > 0) {
    warnings.push(
      `${ignoredCount} file(s) aren't ${MODALITIES[modality].label.toLowerCase()} files and will be ignored.`,
    );
  }
  return { errors, warnings };
}

function Checks({ errors, warnings }) {
  if (errors.length === 0 && warnings.length === 0) {
    return <p className="mb-4 text-sm text-ok">Everything looks good. You can save this block.</p>;
  }
  return (
    <ul className="mb-4 flex flex-col gap-1 rounded-xl border border-line bg-surface p-4 text-sm">
      {errors.map((e) => (
        <li key={e} className="text-red-500">✕ {e}</li>
      ))}
      {warnings.map((w) => (
        <li key={w} className="text-amber-600">! {w}</li>
      ))}
    </ul>
  );
}

/* ---------- layout pieces ---------- */

function Card({ title, action, children }) {
  return (
    <section className="rounded-xl border border-line bg-surface p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const SOURCES = [
  { key: "local", label: "From computer" },
  { key: "kaggle", label: "Kaggle" },
  { key: "drive", label: "Google Drive" },
];

function UploadPanel(props) {
  const [source, setSource] = useState("local");

  return (
    <Card title="Add data">
      {/* Same toggle style as "Use my folders / Re-split randomly" */}
      <div className="mb-3 flex rounded-md border border-line p-0.5 text-xs">
        {SOURCES.map((s) => (
          <ModeButton key={s.key} active={source === s.key} onClick={() => setSource(s.key)}>
            {s.label}
          </ModeButton>
        ))}
      </div>

      {source === "local" && <LocalUpload {...props} />}
      {source === "kaggle" && (
        <LinkSource
          id="kaggle-link"
          label="Kaggle dataset link"
          placeholder="https://www.kaggle.com/datasets/owner/name"
          parse={parseKaggleLink}
          describe={(ref) => `Kaggle dataset: ${ref}`}
          help="Open the dataset on kaggle.com and copy the link from the address bar."
        />
      )}
      {source === "drive" && (
        <LinkSource
          id="drive-link"
          label="Google Drive folder link"
          placeholder="https://drive.google.com/drive/folders/..."
          parse={parseDriveLink}
          describe={(d) => `Drive ${d.kind}: ${d.id}`}
          help='Share the folder as "Anyone with the link", then paste that link here.'
        />
      )}
    </Card>
  );
}

function LocalUpload({ files, dataset, config, onPick }) {
  const fileInput = useRef(null);
  const folderInput = useRef(null);
  const [dragging, setDragging] = useState(false);
  const { usable, labels, ignoredCount, rootFolder } = dataset;

  const handlePick = (e) => {
    onPick(Array.from(e.target.files));
    e.target.value = ""; // lets you pick the same folder again
  };

  // Note: dropping a whole folder isn't read yet; use "Browse folder" for that.
  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    onPick(Array.from(e.dataTransfer.files));
  };

  return (
    <>
      <input ref={fileInput} type="file" multiple hidden onChange={handlePick} />
      <input ref={folderInput} type="file" webkitdirectory="" hidden onChange={handlePick} />

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`flex flex-col items-center gap-3 rounded-lg border-2 border-dashed p-6 text-center ${
          dragging ? "border-accent bg-active" : "border-line"
        }`}
      >
        <Upload className="size-6 text-muted" />

        {files.length === 0 ? (
          <p className="text-sm text-muted">Drag files here, or pick files or a whole folder.</p>
        ) : (
          <p className="text-sm">
            <span className="font-semibold">{usable.length.toLocaleString()}</span>{" "}
            {config ? `${config.label.toLowerCase()} files` : "usable files"}
            {rootFolder && (
              <> from <span className="font-mono">{rootFolder}/</span></>
            )}
            {labels.length > 0 && <> · {labels.length} labels</>}
            {ignoredCount > 0 && <span className="text-muted"> · {ignoredCount} ignored</span>}
          </p>
        )}

        <div className="flex gap-2">
          <button onClick={() => fileInput.current.click()} className={secondaryButton}>
            Browse files
          </button>
          <button onClick={() => folderInput.current.click()} className={secondaryButton}>
            Browse folder
          </button>
          {files.length > 0 && (
            <button onClick={() => onPick([])} className={secondaryButton}>
              Clear
            </button>
          )}
        </div>

        <p className="text-xs text-muted">
          Tip: one folder per label (cat/, dog/), optionally inside train/ val/ test/.
        </p>
      </div>
    </>
  );
}

// Link input for remote sources. Loading isn't wired up yet; the link is only checked.
function LinkSource({ id, label, placeholder, parse, describe, help }) {
  const [url, setUrl] = useState("");
  const parsed = url.trim() ? parse(url) : null;

  return (
    <div className="flex flex-col gap-3">
      <Field id={id} label={label}>
        <div className="flex gap-2">
          <input
            id={id}
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={placeholder}
            className={`${controlClass} min-w-0 flex-1`}
          />
          <button disabled title="Coming soon" className={primaryButton}>
            Load
          </button>
        </div>
      </Field>

      {url.trim() &&
        (parsed ? (
          <p className="text-xs text-ok">✓ {describe(parsed)}</p>
        ) : (
          <p className="text-xs text-red-500">That doesn't look like a valid link.</p>
        ))}

      <p className="text-xs text-muted">{help}</p>
      <p className="rounded-md bg-hover px-3 py-2 text-xs text-muted">
        Loading from here is coming soon. For now, download the dataset and use "From computer".
      </p>
    </div>
  );
}

/* ---------- sample preview ---------- */

function ImagePreview({ url }) {
  return <img src={url} alt="" className="aspect-square w-full rounded-md bg-surface-soft object-cover" />;
}

function AudioPreview({ url }) {
  return <audio src={url} controls preload="metadata" className="w-full" />;
}

function VideoPreview({ url }) {
  return (
    <video
      src={url}
      controls
      muted
      preload="metadata"
      className="aspect-square w-full rounded-md bg-black object-cover"
    />
  );
}

const PREVIEWS = { image: ImagePreview, audio: AudioPreview, video: VideoPreview };

function TablePreview({ table }) {
  if (table.columns.length === 0) return <p className="text-sm text-muted">Reading file...</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left font-mono text-xs">
        <thead className="text-muted">
          <tr>
            {table.columns.map((c, i) => (
              <th key={i} className="px-2 py-1 font-medium">{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, i) => (
            <tr key={i} className="border-t border-line">
              {row.map((cell, j) => (
                <td key={j} className="px-2 py-1">{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SamplePreview({ dataset }) {
  const { modality, samples, table, reshuffle } = dataset;

  if (!modality) {
    return (
      <Card title="Sample preview">
        <p className="text-sm text-muted">Upload data to see samples here.</p>
      </Card>
    );
  }

  if (modality === "tabular") {
    return (
      <Card title="Sample preview">
        <TablePreview table={table} />
      </Card>
    );
  }

  const Preview = PREVIEWS[modality];
  return (
    <Card
      title="Sample preview"
      action={
        <button onClick={reshuffle} className={secondaryButton}>
          Show other samples
        </button>
      }
    >
      <div
        className={`grid gap-3 ${
          modality === "audio" ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-2 sm:grid-cols-4"
        }`}
      >
        {samples.map((s) => (
          <figure key={s.url} className="flex flex-col gap-1">
            <Preview url={s.url} />
            <figcaption className="truncate font-mono text-xs text-muted">
              {s.label ?? s.file.name}
            </figcaption>
          </figure>
        ))}
      </div>
    </Card>
  );
}

/* ---------- fields, splits, params, canvas ---------- */

function FieldsTable({ fields }) {
  return (
    <Card
      title="Fields"
      action={<span className="text-xs text-muted">Each field becomes an output on the card</span>}
    >
      {fields.length === 0 ? (
        <p className="text-sm text-muted">Fields appear once data is uploaded.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-muted">
            <tr>
              <th className="py-2 font-medium">Field</th>
              <th className="py-2 font-medium">Type</th>
              <th className="py-2 font-medium">Shape</th>
            </tr>
          </thead>
          <tbody className="font-mono text-xs">
            {fields.map((f) => (
              <tr key={f.name} className="border-t border-line">
                <td className="py-2">{f.name}</td>
                <td className="py-2">{f.type}</td>
                <td className="py-2">{f.shape}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

function SplitsCard({
  hasFolderSplits,
  splitMode,
  onModeChange,
  splits,
  setSplits,
  splitCounts,
  manifest,
  onReshuffle,
}) {
  const isRandom = splitMode === "random";
  const sum = sumSplits(splits);
  // In folder mode, only show the splits that actually have files.
  const shownKeys = isRandom ? SPLIT_KEYS : SPLIT_KEYS.filter((k) => splitCounts[k] > 0);

  return (
    <Card
      title="Splits"
      action={
        isRandom &&
        manifest.length > 0 && (
          <button onClick={onReshuffle} className={secondaryButton}>
            Reshuffle
          </button>
        )
      }
    >
      {/* Only offered when the upload already had train/val/test folders */}
      {hasFolderSplits && (
        <div className="mb-3 flex rounded-md border border-line p-0.5 text-xs">
          <ModeButton active={!isRandom} onClick={() => onModeChange(true)}>
            Use my folders
          </ModeButton>
          <ModeButton active={isRandom} onClick={() => onModeChange(false)}>
            Re-split randomly
          </ModeButton>
        </div>
      )}

      <div className="grid grid-cols-3 gap-2">
        {shownKeys.map((k) =>
          isRandom ? (
            <Field key={k} id={`split-${k}`} label={`${k} %`}>
              <input
                id={`split-${k}`}
                type="number"
                min="0"
                max="100"
                value={splits[k]}
                onChange={(e) => setSplits({ ...splits, [k]: e.target.value })}
                className={controlClass}
              />
              {/* Real count from the manifest (CSV has no manifest, so no count) */}
              {manifest.length > 0 && (
                <span className="font-mono text-xs text-muted">
                  {splitCounts[k].toLocaleString()} files
                </span>
              )}
            </Field>
          ) : (
            <div key={k} className="rounded-md border border-line p-3">
              <p className="text-xs text-muted">{k}</p>
              <p className="font-mono text-xl">{splitCounts[k].toLocaleString()}</p>
            </div>
          ),
        )}
      </div>

      {isRandom && sum !== 100 && (
        <p className="mt-2 text-xs text-red-500">Adds up to {sum}%, should be 100%.</p>
      )}
      <p className="mt-2 text-xs text-muted">
        {isRandom
          ? "Files are shuffled per label, so every class keeps the same proportions."
          : "Taken from your train / val / test folders."}
      </p>

      <LabelSplitTable manifest={manifest} keys={shownKeys} />
    </Card>
  );
}

// One half of the "Use my folders / Re-split randomly" toggle.
function ModeButton({ active, onClick, children }) {
  return (
    <button
      onClick={onClick}
      className={`flex-1 rounded px-2 py-1 font-medium ${
        active ? "bg-active text-active-ink" : "text-muted hover:bg-hover"
      }`}
    >
      {children}
    </button>
  );
}

// How many files of each label went into each split.
function LabelSplitTable({ manifest, keys }) {
  const counts = countByLabel(manifest);
  const labels = Object.keys(counts).sort();
  if (labels.length === 0) return null; // no labels → no table

  return (
    <table className="mt-3 w-full text-left text-xs">
      <thead className="text-muted">
        <tr>
          <th className="py-1 font-medium">Label</th>
          {keys.map((k) => (
            <th key={k} className="py-1 text-right font-medium">{k}</th>
          ))}
        </tr>
      </thead>
      <tbody className="font-mono">
        {labels.map((label) => (
          <tr key={label} className="border-t border-line">
            <td className="py-1">{label}</td>
            {keys.map((k) => (
              <td key={k} className="py-1 text-right">{counts[label][k] ?? 0}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ParamsCard({ config, params, setParam, columns }) {
  return (
    <Card title="Block parameters">
      {!config ? (
        <p className="text-sm text-muted">Parameters appear once data is uploaded.</p>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {config.params.map((p) => (
            <Field key={p.key} id={`param-${p.key}`} label={p.label}>
              {p.type === "number" ? (
                <input
                  id={`param-${p.key}`}
                  type="number"
                  value={params[p.key]}
                  onChange={(e) =>
                    setParam(p.key, e.target.value === "" ? "" : Number(e.target.value))
                  }
                  className={controlClass}
                />
              ) : (
                <select
                  id={`param-${p.key}`}
                  value={params[p.key]}
                  onChange={(e) => setParam(p.key, e.target.value)}
                  className={controlClass}
                >
                  {p.type === "column" && <option value="">Pick a column</option>}
                  {(p.type === "column" ? columns : p.options).map((o) => (
                    <option key={o} value={o}>{o}</option>
                  ))}
                </select>
              )}
            </Field>
          ))}
        </div>
      )}
    </Card>
  );
}

function CanvasNode({ name, fields }) {
  return (
    <Card title="How it looks on the canvas">
      <div
        className="flex justify-center rounded-lg border border-line py-8"
        style={{
          backgroundImage: "radial-gradient(var(--line) 1px, transparent 1px)",
          backgroundSize: "14px 14px",
        }}
      >
        <div className="w-52 rounded-lg border border-line bg-surface shadow-sm">
          <div className="flex items-center gap-2 border-b border-line px-3 py-2">
            <span className="size-2 rounded-full bg-accent" />
            <span className="truncate text-sm font-semibold">{name || "Untitled"}</span>
            <span className="ml-auto rounded bg-active px-1.5 py-0.5 text-[10px] font-medium uppercase text-active-ink">
              Data
            </span>
          </div>
          <div className="flex flex-col gap-1.5 py-2">
            {fields.length === 0 ? (
              <p className="px-3 text-xs text-muted">No outputs yet</p>
            ) : (
              fields.map((f) => (
                <div key={f.name} className="flex items-center justify-end gap-2 font-mono text-xs text-muted">
                  {f.name}
                  <span className="-mr-1.5 size-3 rounded-full border-2 border-accent bg-surface" />
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}
