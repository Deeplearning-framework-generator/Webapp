import { useEffect, useState } from "react";
import { python } from "@codemirror/lang-python";
import { EditorView } from "@codemirror/view";
import CodeMirror from "@uiw/react-codemirror";

import { ModuleEditor } from "../components/ModuleEditor";
import { useCodeSpec, lockExtension } from "../hooks/useCodeSpec";
import { createBlock, validateBlock, type BlockPort, type CreateBlockBody } from "../hooks/block";
import { ApiError } from "../utils/api";
import { showError } from "../components/AppToast";

const INITIAL_CODE = `import torch.nn as nn
from torch.nn import Module

class MyModule(Module):
  def __init__(self):
    super().__init__()
    
  def forward(self, x):
    return x
`;

const transparentBg = EditorView.theme({
  "&": { backgroundColor: "transparent" },
  ".cm-gutters": { backgroundColor: "transparent", border: "none" },
  ".cm-activeLine, .cm-activeLineGutter": {
    backgroundColor: "rgba(127,127,127,0.08)",
  },
});

const extensions = [python(), transparentBg, lockExtension];

function useIsDark(): boolean {
  const get = (): boolean => document.documentElement.classList.contains("dark");
  const [dark, setDark] = useState<boolean>(get);

  useEffect(() => {
    const obs = new MutationObserver(() => setDark(get()));
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => obs.disconnect();
  }, []);

  return dark;
}

export default function CreateBlock() {
  const [code, setCode] = useState<string>(INITIAL_CODE);
  const [registryName, setRegistryName] = useState<string>("my_module");
  const [inputs, setInputs] = useState<BlockPort[]>([]);
  const [outputs, setOutputs] = useState<BlockPort[]>([]);
  const [validating, setValidating] = useState(false);
  const [saving, setSaving] = useState(false);

  const isDark = useIsDark();
  const { spec, onCreateEditor, onUpdate, setName, setBase, setParams } = useCodeSpec();

  const getPayload = (): CreateBlockBody => {
    if (!spec.valid) throw new Error("Code must contain a class definition");
    return {
      name: spec.name,
      registry_name: registryName,
      versions: [{ code, params: spec.params, inputs, outputs, links: [] }],
    };
  };

  // api() already toasts request errors. Anything else (like getPayload) we toast here.
  const run = async (setBusy: (b: boolean) => void, action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      if (!(err instanceof ApiError)) {
        showError(err instanceof Error ? err.message : "An unexpected error occurred");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleValidate = () => run(setValidating, () => validateBlock(getPayload()));
  const handleSave = () => run(setSaving, () => createBlock(getPayload()));

  return (
    <div>
      <div className="mb-4 flex items-start justify-end gap-3">
        <button
          onClick={handleValidate}
          disabled={validating || saving}
          className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {validating ? "Validating..." : "Validate"}
        </button>

        <button
          onClick={handleSave}
          disabled={validating || saving}
          className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {saving ? "Saving..." : "Save block"}
        </button>
      </div>

      <div className="grid grid-rows-1 grid-cols-5 gap-4">
        <div className="col-span-3">
          <div className="overflow-hidden rounded-xl border border-line bg-surface">
            <div className="border-b border-line bg-surface-soft px-4 py-2 font-mono text-xs text-muted">
              {registryName || "unregistered"}.py
            </div>

            <CodeMirror
              value={code}
              onChange={setCode}
              onCreateEditor={onCreateEditor}
              onUpdate={onUpdate}
              theme={isDark ? "dark" : "light"}
              extensions={extensions}
              height="320px"
              basicSetup={{ lineNumbers: true, foldGutter: true }}
            />
          </div>
        </div>

        <div className="col-span-2">
          <div className="rounded-xl border border-line bg-surface p-4">
            <ModuleEditor
              spec={spec}
              setName={setName}
              setBase={setBase}
              registryName={registryName}
              setRegistryName={setRegistryName}
              setParams={setParams}
              inputs={inputs}
              setInputs={setInputs}
              outputs={outputs}
              setOutputs={setOutputs}
            />
          </div>
        </div>
      </div>
    </div>
  );
}