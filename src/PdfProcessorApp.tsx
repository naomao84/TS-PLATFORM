import React, { useState, useEffect } from "react";
import PdfProcessor from "./components/pdfsplit/PdfProcessor";
import { syncDocumentTheme } from "./utils/themeColorAdapter";
import { syncDocumentDensity, useDocumentDensity } from "./shared/ui";

export default function PdfProcessorApp() {
  useDocumentDensity();

  const [dbPath, setDbPath] = useState<string>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get("dbPath") || "";
    } catch {
      return "";
    }
  });

  const [theme, setTheme] = useState<string>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const urlTheme = params.get("theme");
      if (urlTheme) return urlTheme;
      return localStorage.getItem("app_theme") || "dark";
    } catch {
      return "dark";
    }
  });

  // Apply theme to html root (Dual-Sync: data-theme + .light-theme)
  useEffect(() => {
    syncDocumentTheme(theme === "light" ? "light" : "dark");
  }, [theme]);

  // Listen for parent messages when embedded in an iframe
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || typeof data !== "object") return;

      switch (data.type) {
        case "INIT_PDF_STATE":
          if (data.theme) {
            const nextTheme = data.theme === "light" ? "light" : "dark";
            syncDocumentTheme(nextTheme);
            setTheme(nextTheme);
          }
          if (data.density === "compact" || data.density === "comfortable") {
            syncDocumentDensity(data.density);
          }
          if (data.dbPath !== undefined) setDbPath(data.dbPath);
          break;

        case "THEME_CHANGE":
          if (data.theme) {
            const nextTheme = data.theme === "light" ? "light" : "dark";
            syncDocumentTheme(nextTheme);
            setTheme(nextTheme);
          }
          if (data.density === "compact" || data.density === "comfortable") {
            syncDocumentDensity(data.density);
          }
          break;

        case "DENSITY_CHANGE":
          if (data.density === "compact" || data.density === "comfortable") {
            syncDocumentDensity(data.density);
          }
          break;

        case "DB_PATH_CHANGE":
          if (data.dbPath !== undefined) setDbPath(data.dbPath);
          break;

        default:
          break;
      }
    };

    window.addEventListener("message", handleMessage);

    // Notify parent window that PDF processor iframe is ready
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: "PDF_PROCESSOR_READY" }, "*");
      }
    } catch (e) {
      console.error("Failed to notify parent window", e);
    }

    return () => {
      window.removeEventListener("message", handleMessage);
    };
  }, []);

  const handleExportToRequirements = (exportedData: any[]) => {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(
        {
          type: "EXPORT_TO_REQUIREMENTS",
          payload: exportedData,
        },
        "*"
      );
    } else {
      console.log("Standalone mode - exported items:", exportedData.length);
      alert(`${exportedData.length}개의 요구조건 데이터가 추출되었습니다.`);
    }
  };

  return (
    <div className="w-screen h-screen overflow-hidden bg-[var(--sys-surface-canvas)] text-[var(--sys-fg-primary)] flex flex-col font-sans">
      <div className="flex-1 overflow-auto">
        <PdfProcessor
          dbPath={dbPath}
          onExportToRequirements={handleExportToRequirements}
        />
      </div>
    </div>
  );
}
