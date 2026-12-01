import { api } from "../utils/api";

export type Param = { name: string; type: string; default: string };
export type BlockPort = { name: string; shape?: string | null; dtype?: string | null };

export type BlockLink = {
  kind?: "extends" | "uses" | null;
  slot_name?: string | null;
  position?: number | null;
  child_version_id?: number | null;
};

export type BlockVersion = {
  id?: number | null;
  block_id?: number | null;
  version?: number | null;
  code?: string | null;
  params?: Param[] | null;
  inputs?: BlockPort[] | null;
  outputs?: BlockPort[] | null;
  validated_at?: string | null;
  links?: BlockLink[] | null;
};

export type Block = {
  id?: number | null;
  name?: string | null;
  registry_name?: string | null;
  source?: "external" | "library" | "user" | null;
  root_id?: number | null;
  versions?: BlockVersion[] | null;
};

export type BlockPage = {
  data: Block[];
  page_items: { number: number; current: boolean }[];
  current_page: number;
  page_size: number;
  total_pages: number;
  total_items: number;
  prev_block_page: number | null;
  next_block_page: number | null;
};

export type CreateBlockBody = {
  name: string;
  registry_name: string;
  versions: {
    code: string;
    params: Param[];
    inputs: BlockPort[];
    outputs: BlockPort[];
    links: BlockLink[];
  }[];
};

export type BlockQuery = { name?: string; current_page?: number };

// GETs are silent: a failed dropdown load shouldn't pop a toast on every keystroke
export function getBlocks(
  { name, current_page = 1 }: BlockQuery = {},
  signal?: AbortSignal,
): Promise<BlockPage> {
  const params = new URLSearchParams({ current_page: String(current_page) });
  if (name) params.set("name", name);
  return api<BlockPage>(`/api/v1/blocks?${params}`, { signal, silent: true });
}

const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export const validateBlock = (body: CreateBlockBody) =>
  api<unknown>("/api/v1/blocks/validate", { ...json(body), success: "Block is valid" });

export const createBlock = (body: CreateBlockBody) =>
  api<Block>("/api/v1/blocks/create", { ...json(body), success: "Block saved" });