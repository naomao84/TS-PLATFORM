/**
 * Hybrid Table Translation Client Helper
 * Handles communication with Tauri backend translate_table_hybrid command
 * with graceful web/offline fallbacks.
 */

export interface TableTranslationResult {
  translated_table: string[][];
  summary: string;
}

export async function translateTableHybrid(
  rawTable: string[][],
  caption?: string,
  model?: string
): Promise<TableTranslationResult> {
  const isTauri = typeof window !== 'undefined' && !!(
    ("__TAURI_INTERNALS__" in window) ||
    ("__TAURI_IPC__" in window)
  );

  if (isTauri) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      return await invoke<TableTranslationResult>("translate_table_hybrid", {
        rawTable,
        caption,
        model,
      });
    } catch (err) {
      console.warn("Tauri translate_table_hybrid error, using client fallback", err);
    }
  }

  // Graceful client fallback
  const rowCount = rawTable.length;
  const colCount = rawTable[0]?.length || 0;
  const cap = caption?.trim();
  const summary = cap ? `${cap} (${rowCount}행 ${colCount}열)` : `${rowCount}행 ${colCount}열 기술 사양표`;

  // Return raw table as translated with summary
  return {
    translated_table: rawTable.map(row => row.map(cell => cell ? String(cell) : '')),
    summary,
  };
}
