import { dayOf, type Export, ExportSchema } from "@enzo/shared";
import { useMutation } from "@tanstack/react-query";
import { getJson, type Parser } from "./http.ts";

/**
 * Checks the export's shape, and gives back all that the server answered. What
 * the schema gives back lacks each field that it doesn't name, such as a new one
 * that a page left open over an update of Enzo doesn't know. The file would then
 * lack it without a word.
 */
const wholeExport: Parser<Export> = {
  parse: (data) => {
    ExportSchema.parse(data);
    return data as Export;
  },
};

/** How long the browser may take to read the file. Safari on the phone still reads it after the click. */
const READ_WITHIN_MS = 40_000;

/** Has the browser download the export as one JSON file, named for the local day it was made. */
function saveExport(answer: Export): void {
  const file = new Blob([JSON.stringify(answer)], { type: "application/json" });
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = `enzo-export-${dayOf(new Date(answer.exportedAt))}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), READ_WITHIN_MS);
}

/**
 * Downloads everything in Enzo. It reads, but only when John asks, so it is a
 * mutation. It gives nothing back, so that no cache keeps a copy of the data.
 */
export function useExportData() {
  return useMutation({
    mutationFn: async () => {
      saveExport(await getJson("/api/export", wholeExport));
    },
  });
}
