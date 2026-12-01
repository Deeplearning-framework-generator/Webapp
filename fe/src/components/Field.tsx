
import type { ReactNode } from "react";
import { SelectItem, useSelectData } from "../hooks/select";

export const controlClass =
  "rounded-md border border-line bg-surface-soft px-3 py-2 text-sm outline-none focus:border-accent";

type FieldProps = {
  id: string;
  label: string;
  children: ReactNode;
};

export function Field({ id, label, children }: FieldProps) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-xs text-muted">
        {label}
      </label>
      {children}
    </div>
  );
}

type TextFieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
};

export function TextField({
  id,
  label,
  value,
  onChange,
}: TextFieldProps) {
  return (
    <Field id={id} label={label}>
      <input
        id={id}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={controlClass}
      />
    </Field>
  );
}

type SelectOption = {
  value: string | number;
  label: string;
  item?: unknown;
};

type SelectFieldProps = {
  id: string;
  label: string;
  endpoint: string;
  value: string;
  onChange: (value: string, item?: unknown) => void;
  valueField?: string;
  placeholder?: string;
};
export function SelectField({
  id,
  label,
  endpoint,
  value,
  onChange,
  valueField = "id",
  placeholder = "Select one",
}: SelectFieldProps) {
  const { data, loading, error } = useSelectData(endpoint);

  const options: SelectOption[] = data.map((d: SelectItem) => {
    if (typeof d === "string") {
      return { value: d, label: d };
    }

    return {
      value: d[valueField] as string | number,
      label: String(d.name ?? ""),
      item: d,
    };
  });

  return (
    <Field id={id} label={label}>
      {error ? (
        <p className="text-sm text-red-500">Couldn't load options.</p>
      ) : (
        <select
          id={id}
          value={value}
          onChange={(e) => {
            const selected = options.find(
              (o) => String(o.value) === e.target.value,
            );

            onChange(e.target.value, selected?.item);
          }}
          disabled={loading}
          className={controlClass}
        >
          <option value="">
            {loading ? "Loading..." : placeholder}
          </option>

          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}
