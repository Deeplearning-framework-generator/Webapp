
import { useEffect, useState } from "react";
import type { Dispatch, SetStateAction } from "react";

import { TextField, SelectField, controlClass } from "./Field";
import type { BlockPort, Param } from "../hooks/block";
import { BaseChoice, CodeSpec } from "../hooks/useCodeSpec";


type NameFieldProps = {
  value: string;
  onCommit: (value: string) => void;
};

type PortListProps = {
  title: string;
  ports: BlockPort[];
  setPorts: Dispatch<SetStateAction<BlockPort[]>>;
};

type ModuleEditorProps = {
  spec: CodeSpec | null;
  setName: (value: string) => void;
  setBase: (value: BaseChoice) => void;
  setParams: (params: Param[]) => void;
  registryName: string;
  setRegistryName: (value: string) => void;
  inputs: BlockPort[];
  setInputs: Dispatch<SetStateAction<BlockPort[]>>;
  outputs: BlockPort[];
  setOutputs: Dispatch<SetStateAction<BlockPort[]>>;
};

// Helpers

const isIdent = (s: string): boolean =>
  /^[A-Za-z_]\w*$/.test(s);

const DTYPES = [
  "float32",
  "float16",
  "bfloat16",
  "int64",
  "int32",
  "bool",
] as const;

type DType = (typeof DTYPES)[number];

// Name field

function NameField({ value, onCommit }: NameFieldProps) {
  const [draft, setDraft] = useState<string>(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  return (
    <TextField
      id="name"
      label="Name"
      value={draft}
      onChange={(v: string) => {
        setDraft(v);

        if (isIdent(v)) {
          onCommit(v);
        }
      }}
    />
  );
}

// BlockPort editor

function PortList({
  title,
  ports,
  setPorts,
}: PortListProps) {
  const update = (
    i: number,
    field: keyof BlockPort,
    value: string,
  ): void => {
    setPorts(
      ports.map((p, j) =>
        j === i ? { ...p, [field]: value } : p,
      ),
    );
  };

  const remove = (i: number): void => {
    setPorts(ports.filter((_, j) => j !== i));
  };

  const clear = (): void => {
    setPorts([]);
  };

  const add = (): void => {
    setPorts([
      ...ports,
      {
        name: "",
        shape: "",
        dtype: "float32",
      },
    ]);
  };

  return (
    <>
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">{title}</h3>

        {ports.length > 0 && (
          <button
            type="button"
            aria-label={`Clear all ${title.toLowerCase()}`}
            onClick={clear}
            className="text-xs text-muted hover:text-red-500"
          >
            Clear all
          </button>
        )}
      </div>

      {ports.map((p, i) => (
        <div
          key={i}
          className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1fr)_auto] gap-2"
        >
          <input
            aria-label={`${title} name`}
            placeholder="name"
            className={controlClass}
            value={p.name}
            onChange={(e) => update(i, "name", e.target.value)}
          />

          <input
            aria-label={`${title} shape`}
            placeholder="B, 3, 224, 224"
            className={`${controlClass} font-mono`}
            value={p.shape ?? ""}
            onChange={(e) => update(i, "shape", e.target.value)}
          />

          <select
            aria-label={`${title} dtype`}
            className={controlClass}
            value={p.dtype ?? "float32"}
            onChange={(e) => update(i, "dtype", e.target.value)}
          >
            {DTYPES.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <button
            type="button"
            aria-label={`Remove ${title}`}
            onClick={() => remove(i)}
            className={`${controlClass} text-muted hover:text-red-500`}
          >
            ×
          </button>
        </div>
      ))}

      <button
        type="button"
        className={controlClass}
        onClick={add}
      >
        Add {title.toLowerCase().replace(/s$/, "")}
      </button>
    </>
  );
}

// Main editor

export function ModuleEditor({
  spec,
  setName,
  setBase,
  setParams,
  registryName,
  setRegistryName,
  inputs,
  setInputs,
  outputs,
  setOutputs,
}: ModuleEditorProps) {
  if (!spec) {
    return (
      <p className="text-sm text-muted">
        Can't read this code right now.
      </p>
    );
  }

  const updateParam = (
    i: number,
    field: keyof Param,
    value: string,
  ): void => {
    setParams(
      spec.params.map((p, j) =>
        j === i ? { ...p, [field]: value } : p,
      ),
    );
  };

  const removeParam = (i: number): void => {
    setParams(spec.params.filter((_, j) => j !== i));
  };

  const clearParams = (): void => {
    setParams([]);
  };

  // New names must be unique because Python rejects
  // duplicate argument names.
  const nextParamName = (): string => {
    const taken = new Set(spec.params.map((p) => p.name));

    let n = 1;

    while (taken.has(`new_param_${n}`)) {
      n++;
    }

    return `new_param_${n}`;
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-4">
        <NameField
          value={spec.name}
          onCommit={setName}
        />

        <TextField
          id="registry"
          label="Registry Name"
          value={registryName}
          onChange={setRegistryName}
        />
      </div>

      <SelectField
        id="base"
        label="Base"
        endpoint="/api/v1/blocks"
        valueField="name"
        value={spec.base}
        onChange={(_, item) => {
          const b = item as { name?: string; registry_name?: string } | undefined;
          if (!b?.name || !b.registry_name) return;   // placeholder pick
          setBase({ reference: b.name, importLine: `from ${b.registry_name} import ${b.name}` });
        }}
      />

      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">
          Parameters
        </h3>

        {spec.params.length > 0 && (
          <button
            type="button"
            onClick={clearParams}
            className="text-xs text-muted hover:text-red-500"
          >
            Clear all
          </button>
        )}
      </div>

      {spec.params.map((p, i) => (
        <div
          key={i}
          className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] gap-2"
        >
          <input
            aria-label="Parameter name"
            className={controlClass}
            value={p.name}
            onChange={(e) =>
              updateParam(i, "name", e.target.value)
            }
          />

          <input
            aria-label="Parameter type"
            className={controlClass}
            value={p.type}
            onChange={(e) =>
              updateParam(i, "type", e.target.value)
            }
          />

          <input
            aria-label="Parameter default"
            className={controlClass}
            value={p.default}
            onChange={(e) =>
              updateParam(i, "default", e.target.value)
            }
          />

          <button
            type="button"
            aria-label="Remove parameter"
            onClick={() => removeParam(i)}
            className={`${controlClass} text-muted hover:text-red-500`}
          >
            ×
          </button>
        </div>
      ))}

      <button
        type="button"
        className={controlClass}
        onClick={() =>
          setParams([
            ...spec.params,
            {
              name: nextParamName(),
              type: "int",
              default: "",
            },
          ])
        }
      >
        Add parameter
      </button>

      <PortList
        title="Inputs"
        ports={inputs}
        setPorts={setInputs}
      />

      <PortList
        title="Outputs"
        ports={outputs}
        setPorts={setOutputs}
      />
    </div>
  );
}
