// Uploaded datasets are kept on disk briefly so "chat with your data" can look
// up real rows — the profile only carries aggregates, which can't answer
// "what is X's enrollment number". Files expire after DATASET_TTL_MS.

import { readdir, stat, unlink } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const PREFIX = "insightai-ds-";
const DATASET_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

/** Absolute path for a dataset id. Rejects ids that aren't plain UUIDs. */
export function datasetPath(id: string, ext: string): string {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Invalid dataset id");
  const safeExt = /^\.(csv|xlsx|xls)$/i.test(ext) ? ext.toLowerCase() : ".csv";
  return path.join(os.tmpdir(), `${PREFIX}${id}${safeExt}`);
}

/** Locate a stored dataset by id, whatever extension it was saved with. */
export async function findDataset(id: string): Promise<string | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  for (const ext of [".csv", ".xlsx", ".xls"]) {
    const p = path.join(os.tmpdir(), `${PREFIX}${id}${ext}`);
    try {
      await stat(p);
      return p;
    } catch {
      /* try next extension */
    }
  }
  return null;
}

/** Delete expired datasets. Cheap enough to run on every upload. */
export async function sweepOldDatasets(): Promise<void> {
  const dir = os.tmpdir();
  const cutoff = Date.now() - DATASET_TTL_MS;
  try {
    const names = await readdir(dir);
    await Promise.all(
      names
        .filter((n) => n.startsWith(PREFIX))
        .map(async (n) => {
          const p = path.join(dir, n);
          try {
            const s = await stat(p);
            if (s.mtimeMs < cutoff) await unlink(p);
          } catch {
            /* already gone */
          }
        })
    );
  } catch {
    /* sweeping is best-effort */
  }
}
