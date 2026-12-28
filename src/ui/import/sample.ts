import { refused, type Failure } from "../../api/outcome.ts";
import { SAMPLE_BYTES } from "../../domain/csvPreview.ts";

/** The start of a file. It is read here for the preview, and is not kept anywhere. */
export interface Sample {
  /** Null without a file. */
  readonly bytes: Uint8Array | null;
}

/** A file that was moved or changed on the disk can no longer be read. */
export async function sampleOf(file: File | null): Promise<Sample | Failure> {
  if (file === null) {
    return { bytes: null };
  }
  try {
    return { bytes: new Uint8Array(await file.slice(0, SAMPLE_BYTES).arrayBuffer()) };
  } catch {
    return refused(0, "file_unreadable");
  }
}
