import { useCallback, useMemo, useRef, useState } from "react";
import { syntaxTree } from "@codemirror/language";
import {
  Annotation,
  EditorState,
  StateField,
  type ChangeSpec,
} from "@codemirror/state";
import { Decoration, EditorView, type ViewUpdate } from "@codemirror/view";
import type { SyntaxNode } from "@lezer/common";

import type { Param } from "./block";

// ───────────── types ─────────────

type Range = [number, number];

export type CodeSpec = {
  valid: boolean;              // false when no class could be parsed
  name: string;
  nameRange: Range;
  base: string;
  baseRange: Range | null;     // empty range (from === to) = insertion point
  params: Param[];
  paramsRange: Range | null;   // null when there is no __init__
  locked: Range[];
};

export type BaseChoice = {
  reference: string;           // goes in class Foo(<reference>)
  importLine?: string;         // added at the top if not already there
};

const EMPTY_SPEC: CodeSpec = {
  valid: false,
  name: "",
  nameRange: [0, 0],
  base: "",
  baseRange: null,
  params: [],
  paramsRange: null,
  locked: [],
};

// ───────────── parsing (code -> spec) ─────────────

const PUNCTUATION = new Set(["(", ")", ","]);

const text = (state: EditorState, n: { from: number; to: number }) =>
  state.doc.sliceString(n.from, n.to);

/** Index of `ch` outside any brackets or strings, or -1. */
function topLevelIndex(s: string, ch: string): number {
  let depth = 0;
  let quote = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      if (c === quote && s[i - 1] !== "\\") quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) depth--;
    else if (c === ch && depth === 0) return i;
  }
  return -1;
}

function splitTopLevel(s: string): string[] {
  const parts: string[] = [];
  let rest = s;
  for (let i = topLevelIndex(rest, ","); i !== -1; i = topLevelIndex(rest, ",")) {
    parts.push(rest.slice(0, i));
    rest = rest.slice(i + 1);
  }
  parts.push(rest);
  return parts;
}

function parseParam(raw: string): Param {
  const eq = topLevelIndex(raw, "=");
  const declaration = eq === -1 ? raw : raw.slice(0, eq);
  const colon = topLevelIndex(declaration, ":");
  return {
    name: (colon === -1 ? declaration : declaration.slice(0, colon)).trim(),
    type: colon === -1 ? "" : declaration.slice(colon + 1).trim(),
    default: eq === -1 ? "" : raw.slice(eq + 1).trim(),
  };
}

function findClass(state: EditorState): SyntaxNode | null {
  let found: SyntaxNode | null = null;
  syntaxTree(state).iterate({
    enter(node) {
      if (found) return false;
      if (node.name === "ClassDefinition") {
        found = node.node;
        return false;
      }
    },
  });
  return found;
}

function parseSpec(state: EditorState): CodeSpec {
  const cls = findClass(state);
  const nameNode = cls?.getChild("VariableName");
  if (!cls || !nameNode) return EMPTY_SPEC;

  const locked: Range[] = [];
  const lock = (from: number, to: number) => to > from && locked.push([from, to]);

  // base class
  let base = "";
  let baseRange: Range | null = null;
  const args = cls.getChild("ArgList");
  if (args) {
    let n = args.firstChild;
    const open = n;
    while (n && PUNCTUATION.has(n.name)) n = n.nextSibling;
    if (n) {
      base = text(state, n);
      baseRange = [n.from, n.to];
    } else if (open) {
      baseRange = [open.to, open.to]; // class Foo(): insert right after "("
    }
  } // class Foo: leaves baseRange null, applyBase adds the parens

  // methods (direct children of the class body only)
  let params: Param[] = [];
  let paramsRange: Range | null = null;

  for (const fn of cls.getChild("Body")?.getChildren("FunctionDefinition") ?? []) {
    const fnName = fn.getChild("VariableName");
    const plist = fn.getChild("ParamList");
    if (!fnName || !plist) continue;
    const methodName = text(state, fnName);

    if (methodName === "__init__" && !paramsRange) {
      paramsRange = [plist.from + 1, plist.to - 1];
      params = splitTopLevel(state.doc.sliceString(...paramsRange))
        .map((p) => p.trim())
        .filter((p) => p && p !== "self")
        .map(parseParam);
      lock(fn.from, plist.to);
    } else if (methodName === "forward") {
      lock(fn.from, plist.to);
    }
  }

  // class line and super().__init__()
  const classLine = state.doc.lineAt(cls.from);
  lock(classLine.from, classLine.to);
  for (const m of state.doc.toString().matchAll(/^.*super\(\)\.__init__\(\).*$/gm)) {
    lock(m.index!, m.index! + m[0].length);
  }

  return {
    valid: true,
    name: text(state, nameNode),
    nameRange: [nameNode.from, nameNode.to],
    base,
    baseRange,
    params,
    paramsRange,
    locked: locked.sort((a, b) => a[0] - b[0]),
  };
}

// One parse per document change. Lock, shading and the hook all read this.
const specField = StateField.define<CodeSpec>({
  create: parseSpec,
  update: (spec, tr) => (tr.docChanged ? parseSpec(tr.state) : spec),
});

// ───────────── form -> code (each is one dispatch) ─────────────

/** Marks changes made by the form, so the lock lets them through. */
const fromForm = Annotation.define<boolean>();

function applyName(view: EditorView, name: string) {
  const spec = view.state.field(specField);
  if (!spec.valid || !name) return;
  view.dispatch({
    changes: { from: spec.nameRange[0], to: spec.nameRange[1], insert: name },
    annotations: fromForm.of(true),
  });
}

function applyBase(view: EditorView, base: BaseChoice) {
  const spec = view.state.field(specField);
  if (!spec.valid || !base.reference) return; // placeholder pick does nothing

  const changes: ChangeSpec[] = [
    spec.baseRange
      ? { from: spec.baseRange[0], to: spec.baseRange[1], insert: base.reference }
      : { from: spec.nameRange[1], insert: `(${base.reference})` },
  ];
  if (base.importLine && !view.state.doc.toString().includes(base.importLine)) {
    changes.push({ from: 0, insert: base.importLine + "\n" });
  }
  // both changes use positions in the ORIGINAL doc, CodeMirror maps them together
  view.dispatch({ changes, annotations: fromForm.of(true) });
}

function applyParams(view: EditorView, params: Param[]) {
  const spec = view.state.field(specField);
  if (!spec.valid || !spec.paramsRange) return;

  const items = params.map((p) => {
    let v = p.name;
    if (p.type) v += `: ${p.type}`;
    if (p.default) v += ` = ${p.default}`;
    return v;
  });

  view.dispatch({
    changes: {
      from: spec.paramsRange[0],
      to: spec.paramsRange[1],
      insert: ["self", ...items].join(", "),
    },
    annotations: fromForm.of(true),
  });
}

// ───────────── locking ─────────────

const blockEdits = EditorState.changeFilter.of((tr) => {
  if (tr.annotation(fromForm)) return true;

  const locked = tr.startState.field(specField).locked;
  let allowed = true;

  tr.changes.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
    const s = inserted.toString();
    const isInsertion = fromA === toA;

    const hit = locked.some(([from, to]) => {
      if (!isInsertion) return fromA < to && toA > from;
      // Enter at the end of a locked line, or a new line above it, is harmless
      if (fromA === to && s.startsWith("\n")) return false;
      if (fromA === from && s.endsWith("\n")) return false;
      return fromA >= from && fromA <= to;
    });
    if (hit) allowed = false;
  });

  return allowed;
});

const lockedMark = Decoration.mark({ class: "cm-locked" });

const shading = EditorView.decorations.compute([specField], (state) =>
  Decoration.set(
    state.field(specField).locked.map(([from, to]) => lockedMark.range(from, to)),
  ),
);

const lockTheme = EditorView.theme({
  ".cm-locked": {
    opacity: "0.65",
    backgroundColor: "rgba(128, 128, 128, 0.08)",
  },
});

/** Pass this to CodeMirror's `extensions`. It also installs specField. */
export const lockExtension = [specField, blockEdits, shading, lockTheme];

// ───────────── the hook ─────────────

export function useCodeSpec() {
  const viewRef = useRef<EditorView | null>(null);
  const [spec, setSpec] = useState<CodeSpec>(EMPTY_SPEC);

  const onCreateEditor = useCallback((view: EditorView) => {
    viewRef.current = view;
    setSpec(view.state.field(specField));
  }, []);

  // the field is already parsed, so this just copies it into React state
  const onUpdate = useCallback((vu: ViewUpdate) => {
    if (vu.docChanged) setSpec(vu.state.field(specField));
  }, []);

  // stable setters, created once
  const actions = useMemo(() => {
    const run = (fn: (view: EditorView) => void) => {
      if (viewRef.current) fn(viewRef.current);
    };
    return {
      setName: (name: string) => run((v) => applyName(v, name)),
      setBase: (base: BaseChoice) => run((v) => applyBase(v, base)),
      setParams: (params: Param[]) => run((v) => applyParams(v, params)),
    };
  }, []);

  return { spec, onCreateEditor, onUpdate, ...actions };
}