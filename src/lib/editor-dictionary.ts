import type { Dictionary } from "@blocknote/core"
import { en } from "@blocknote/core/locales"

/** Bahasa bawaan BlockNote, ditambah batas ukuran unggahan server. */
export const dictionary: Dictionary = {
  ...en,
  file_panel: {
    ...en.file_panel,
    upload: {
      ...en.file_panel.upload,
      upload_error: "Upload failed. The maximum size is 20 MB.",
    },
  },
}
