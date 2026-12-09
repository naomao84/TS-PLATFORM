import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Legend } from 'recharts';
import React, { useState, useCallback, useRef, useEffect } from 'react';
import { TableVirtuoso, Virtuoso } from 'react-virtuoso';
import { Sparkles, Layers, Lock, Unlock, Upload, FileText, Table, Download, Loader2, AlertCircle, AlertTriangle, Code, Maximize2, Minimize2, Hash, Zap, ArrowUp, ArrowDown, ArrowRight, CornerLeftUp, CornerLeftDown, Edit2, Check, X, Scissors, Search, Filter, Users, UserPlus, Trash2, List, BarChart as BarChartIcon, PieChart as PieChartIcon, Plus, ArrowUpToLine, ArrowDownToLine, Activity, ChevronRight, Settings2 } from 'lucide-react';
import { extractTextFromPDF, getPdfInfo, extractTextFromPageRange, splitIntoSentences, splitIntoSentencesWithHierarchy, renderPageToDataURL } from './lib/pdf';
import { exportSentencesToExcel } from './lib/excel';
import { Requirement, WBS_GROUPS } from './types';
import GlossaryManager from './GlossaryManager';
import { AnalysisProfileView } from './AnalysisProfileView';
import AdvancedAnalysisModal from './AdvancedAnalysisModal';
import TableFlattenModal from './TableFlattenModal';
import { translateTableHybrid } from './lib/tableTranslation';

interface SplitStrategy {
  name: string;
  instruction: string;
  description: string;
}

interface HierarchyItem {
  depth: number;
  marker: string;
  text: string;
}

interface StructureAnalysisData {
  strategies: SplitStrategy[];
  raw_hierarchy: HierarchyItem[];
}


const InlineEditor = ({ initialText, onSave, onCancel }: { initialText: string, onSave: (text: string) => void, onCancel: () => void }) => {
  const [text, setText] = React.useState(initialText);
  return (
    <div className="flex flex-col gap-2">
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="w-full p-2 text-sm border border-brand-outline rounded bg-transparent focus:outline-none focus:border-brand-primary resize-y min-h-[60px]"
        placeholder="엔터키로 줄바꿈 시 분리됩니다. (ESC로 저장)"
        autoFocus
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            onSave(text);
          }
        }}
      />
      <div className="flex items-center gap-2 text-xs">
        <button
          onClick={(e) => { e.stopPropagation(); onSave(text); }}
          className="flex items-center gap-1 px-3 py-1.5 bg-brand-primary text-accent-on rounded hover:bg-brand-primary-container transition-colors"
        >
          <Check className="w-3 h-3" />
          저장 및 재분리
        </button>
        <button
          onClick={(e) => { e.stopPropagation(); onCancel(); }}
          className="flex items-center gap-1 px-3 py-1.5 bg-brand-surface-highest text-brand-on-surface rounded hover:bg-brand-outline-variant transition-colors"
        >
          <X className="w-3 h-3" />
          취소
        </button>
      </div>




    </div>
  );
}


const ResizableHeader = ({ children, width, onResize, className, colId, onDragStart, onDragOver, onDrop }: { children: React.ReactNode, width: number, onResize: (w: number) => void, className?: string, colId?: string, onDragStart?: (e: React.DragEvent, id: string) => void, onDragOver?: (e: React.DragEvent) => void, onDrop?: (e: React.DragEvent, id: string) => void, key?: string }) => {
  const handleMouseDown = (e: React.MouseEvent) => {
    e.stopPropagation(); // prevent drag from triggering during resize
    const startX = e.clientX;
    const startWidth = width;
    e.preventDefault();
    
    const handleMouseMove = (moveEvent: MouseEvent) => {
      const delta = moveEvent.clientX - startX;
      onResize(Math.max(50, startWidth + delta));
    };
    
    const handleMouseUp = () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
    
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  return (
    <th 
      className={`relative select-none ${className}`} 
      style={{ width, minWidth: width, maxWidth: width }}
      draggable={!!colId}
      onDragStart={(e) => colId && onDragStart && onDragStart(e, colId)}
      onDragOver={(e) => { e.preventDefault(); onDragOver && onDragOver(e); }}
      onDrop={(e) => colId && onDrop && onDrop(e, colId)}
    >
      {children}
      <div 
        className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-brand-primary hover:opacity-50 z-10 transition-colors"
        onMouseDown={handleMouseDown}
      />
    </th>
  );
};


const VirtuosoTable = ({ style, ...props }: any) => <table {...props} className="w-full text-left relative" style={{ ...style, borderCollapse: 'collapse', tableLayout: 'fixed', minWidth: 'max-content' }} />;

const VirtuosoTableHead = React.forwardRef(({ style, ...props }: any, ref: any) => (
  <thead {...props} ref={ref} className="bg-brand-surface sticky top-0 border-b border-brand-outline-variant z-10 shadow-sm" style={{ ...style, zIndex: 10 }} />
));

const VirtuosoTableRow = ({ item, context, ...props }: any) => {
  if (!item) return <tr {...props} />;
  const { req, originalIndex } = item;
  const isSelected = context?.selectedIds?.has(req.id);
  return (
    <tr
      {...props}
      data-row-index={originalIndex}
      id={`row-${req.id}`}
      onClick={(e) => context?.handleRowClick(e, req.id, item.filteredIndex)}
      className={`border-b border-brand-outline-variant transition-colors group ${isSelected ? 'bg-brand-primary/10' : 'hover:bg-brand-surface-high'}`}
    />
  );
};

let globalStack: { id: string, headingLevel: number, indent: number }[] = [];


const renderTableWithSpans = (grid: any[][]) => {
  if (!grid || !Array.isArray(grid) || grid.length === 0) return <tr><td className="px-4 py-3 text-brand-outline text-center">표 데이터가 없습니다.</td></tr>;
  
  try {
      // Calculate approximate column widths based on text length
      const colLengths: number[] = [];
      grid.forEach(row => {
        (Array.isArray(row) ? row : [row]).forEach((cell, cIdx) => {
          const len = cell ? String(cell).length : 0;
          if (!colLengths[cIdx] || len > colLengths[cIdx]) {
            colLengths[cIdx] = len;
          }
        });
      });
      const totalLength = colLengths.reduce((a, b) => a + b, 0) || 1;
      const colWidths = colLengths.map(len => Math.max(8, (len / totalLength) * 100));

      const spans = grid.map(row => (Array.isArray(row) ? row : [row]).map(cell => ({ 
        text: cell, 
        rowSpan: 1, 
        colSpan: 1, 
        skip: false 
      })));

      for (let r = 0; r < spans.length; r++) {
        for (let c = 0; c < spans[r].length; c++) {
          if (spans[r][c].skip) continue;
          
          let colSpan = 1;
          while (c + colSpan < spans[r].length && (grid[r][c + colSpan] === null || grid[r][c + colSpan] === '')) {
            spans[r][c + colSpan].skip = true;
            colSpan++;
          }
          spans[r][c].colSpan = colSpan;
        }
      }

      for (let r = 0; r < spans.length; r++) {
        for (let c = 0; c < spans[r].length; c++) {
          if (spans[r][c].skip) continue;
          
          let rowSpan = 1;
          while (r + rowSpan < spans.length) {
            let isSpan = true;
            for (let i = 0; i < spans[r][c].colSpan; i++) {
               if (c + i >= spans[r + rowSpan].length || (grid[r + rowSpan][c + i] !== null && grid[r + rowSpan][c + i] !== '')) {
                 isSpan = false;
                 break;
               }
            }
            if (isSpan) {
               for (let i = 0; i < spans[r][c].colSpan; i++) {
                 spans[r + rowSpan][c + i].skip = true;
               }
               rowSpan++;
            } else {
               break;
            }
          }
          spans[r][c].rowSpan = rowSpan;
        }
      }

      return spans.map((row, rIdx) => (
        <tr key={rIdx} className="border-b border-brand-outline hover:bg-brand-surface-high/30">
          {row.map((cell, cIdx) => {
            if (cell.skip) return null;
            return (
              <td 
                key={cIdx} 
                colSpan={cell.colSpan > 1 ? cell.colSpan : undefined}
                rowSpan={cell.rowSpan > 1 ? cell.rowSpan : undefined}
                style={{ width: `${colWidths[cIdx]}%` }}
                className={`px-4 py-3 align-top whitespace-pre-wrap break-words border border-brand-outline ${rIdx === 0 ? 'bg-brand-surface-high font-semibold' : ''}`}
              >
                {cell.text || '\u00A0'}
              </td>
            );
          })}
        </tr>
      ));
  } catch (err) {
      // Fallback
      return grid.map((row, rIdx) => (
        <tr key={rIdx} className="border-b border-brand-outline hover:bg-brand-surface-high/30">
          {Array.isArray(row) ? row.map((cell, cIdx) => (
            <td key={cIdx} className="px-4 py-3 align-top whitespace-pre-wrap break-words border border-brand-outline min-w-[100px]">{cell || '\u00A0'}</td>
          )) : <td className="px-4 py-3 align-top whitespace-pre-wrap break-words border border-brand-outline min-w-[100px]">{String(row) || '\u00A0'}</td>}
        </tr>
      ));
  }
};

export default function PdfProcessor({ onExportToRequirements, dbPath }: { onExportToRequirements?: (data: any[]) => void, dbPath?: string }) {
  const [isDragging, setIsDragging] = useState(false);
  const [previewItem, setPreviewItem] = useState<{
    type: 'image' | 'table';
    data: any;
    translatedData?: any;
    summary?: string;
    title?: string;
    reqItem?: Requirement;
  } | null>(null);
  const [previewTab, setPreviewTab] = useState<'raw' | 'translated' | 'bilingual'>('raw');
  const [isTranslatingPreviewTable, setIsTranslatingPreviewTable] = useState(false);
  const [flattenModalItem, setFlattenModalItem] = useState<Requirement | null>(null);
  const [previewImageUrl, setPreviewImageUrl] = useState<string>("");

  const handleTranslateSingleTable = async (reqItem: Requirement) => {
    if (!reqItem.tableData || reqItem.tableData.length === 0) return;
    setIsTranslatingPreviewTable(true);
    try {
      const res = await translateTableHybrid(
        reqItem.tableData,
        reqItem.text || reqItem.caption
      );
      setSentences(prev => prev.map(r => {
        if (r.id === reqItem.id) {
          return {
            ...r,
            translatedTableData: res.translated_table,
            tableSummary: res.summary,
            translatedText: res.summary,
          };
        }
        return r;
      }));
      setPreviewItem(prev => {
        if (!prev) return null;
        return {
          ...prev,
          translatedData: res.translated_table,
          summary: res.summary,
        };
      });
      setPreviewTab('translated');
    } catch (e) {
      console.error("Single table translation failed", e);
    } finally {
      setIsTranslatingPreviewTable(false);
    }
  };

  const handleFlattenApply = (master: Requirement, children: Requirement[]) => {
    setSentences(prev => {
      const idx = prev.findIndex(r => r.id === master.id);
      if (idx === -1) return prev;
      const next = [...prev];
      next.splice(idx, 1, master, ...children);
      return next;
    });
  };

  useEffect(() => {
    if (previewItem?.type === 'image' && previewItem.data) {
      if (dbPath) {
        const lastSlash = Math.max(dbPath.lastIndexOf('/'), dbPath.lastIndexOf('\\'));
        if (lastSlash !== -1) {
          const dirPath = dbPath.substring(0, lastSlash);
          const absolutePath = `${dirPath}/${previewItem.data}`;
          
          import("@tauri-apps/plugin-fs").then(({ readFile }) => {
            readFile(absolutePath).then((bytes) => {
              const ext = absolutePath.split('.').pop()?.toLowerCase();
              const mimeType = ext === 'png' ? 'image/png' : ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'bmp' ? 'image/bmp' : ext === 'gif' ? 'image/gif' : 'image/jpeg';
              const blob = new Blob([bytes], { type: mimeType });
              const url = URL.createObjectURL(blob);
              setPreviewImageUrl(url);
            }).catch((err) => {
              console.error("Failed to read image via plugin-fs:", err);
              // Fallback to convertFileSrc
              import("@tauri-apps/api/core").then(({ convertFileSrc }) => {
                setPreviewImageUrl(convertFileSrc(absolutePath));
              });
            });
          }).catch(() => {
            setPreviewImageUrl(previewItem.data);
          });
          
          return;
        }
      }
      setPreviewImageUrl(previewItem.data);
    } else {
      setPreviewImageUrl("");
    }
  }, [previewItem, dbPath]);
  const [pythonEnvStatus, setPythonEnvStatus] = useState<'checking' | 'ok' | 'error'>('checking');
  const [pythonEnvMessage, setPythonEnvMessage] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [sentences, _setSentences] = useState<Requirement[]>([
    {
      id: "req-ex-1",
      text: "1. System Overview",
      translatedText: "1. 시스템 개요",
      wbsGroup: "100그룹",
      assignee: "John Doe",
      headingLevel: 1
    },
    {
      id: "req-ex-2",
      text: "1.1 The system shall provide real-time updates.",
      translatedText: "1.1 시스템은 실시간 업데이트를 제공해야 한다.",
      wbsGroup: "200그룹",
      assignee: "Jane Doe",
      headingLevel: 2
    },
    {
      id: "req-ex-3",
      text: "The updates should be reflected within 2 seconds.",
      translatedText: "업데이트는 2초 이내에 반영되어야 한다.",
      wbsGroup: "300그룹",
      assignee: "Alex",
      headingLevel: 0
    }
  ]);
  const historyRef = useRef<Requirement[][]>([[
    {
      id: "req-ex-1",
      text: "1. System Overview",
      translatedText: "1. 시스템 개요",
      wbsGroup: "100그룹",
      assignee: "John Doe",
      headingLevel: 1
    },
    {
      id: "req-ex-2",
      text: "1.1 The system shall provide real-time updates.",
      translatedText: "1.1 시스템은 실시간 업데이트를 제공해야 한다.",
      wbsGroup: "200그룹",
      assignee: "Jane Doe",
      headingLevel: 2
    },
    {
      id: "req-ex-3",
      text: "The updates should be reflected within 2 seconds.",
      translatedText: "업데이트는 2초 이내에 반영되어야 한다.",
      wbsGroup: "300그룹",
      assignee: "Alex",
      headingLevel: 0
    }
]]);
  const historyIndexRef = useRef<number>(0);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const setSentences = useCallback((action: React.SetStateAction<Requirement[]>) => {
    _setSentences(prev => {
      const newSentences = typeof action === 'function' ? (action as any)(prev) : action;
      const history = historyRef.current;
      const index = historyIndexRef.current;
      
      if (JSON.stringify(history[index]) !== JSON.stringify(newSentences)) {
        const nextHistory = history.slice(0, index + 1);
        nextHistory.push(newSentences);
        if (nextHistory.length > 21) {
          nextHistory.shift();
        }
        historyRef.current = nextHistory;
        historyIndexRef.current = nextHistory.length - 1;
        
        setCanUndo(historyIndexRef.current > 0);
        setCanRedo(false);
      }
      return newSentences;
    });
  }, []);

  const handleUndo = useCallback(() => {
    if (historyIndexRef.current > 0) {
      historyIndexRef.current -= 1;
      const prevSentences = historyRef.current[historyIndexRef.current];
      _setSentences(prevSentences);
      setCanUndo(historyIndexRef.current > 0);
      setCanRedo(historyIndexRef.current < historyRef.current.length - 1);
    }
  }, []);

  const handleRedo = useCallback(() => {
    if (historyIndexRef.current < historyRef.current.length - 1) {
      historyIndexRef.current += 1;
      const nextSentences = historyRef.current[historyIndexRef.current];
      _setSentences(nextSentences);
      setCanUndo(historyIndexRef.current > 0);
      setCanRedo(historyIndexRef.current < historyRef.current.length - 1);
    }
  }, []);
    const [fileName, setFileName] = useState<string | null>(null);
  const [isDebugMode, setIsDebugMode] = useState<boolean>(false);
  const [debugLogs, setDebugLogs] = useState<{time: string, message: string}[]>([]);
  const [llmDebugLogs, setLlmDebugLogs] = useState<any[]>([]);
  const [startPageInput, setStartPageInput] = useState<string>("1");
  const [maxConcurrent, setMaxConcurrent] = useState<number>(4);
  const [maxChunkSize, setMaxChunkSize] = useState<number>(3);
  const [activeLogTab, setActiveLogTab] = useState<"terminal" | "llm" | "events">("terminal");
  const logsEndRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if(logsEndRef.current) logsEndRef.current.scrollIntoView({ behavior: "smooth" }); }, [debugLogs]);
  const [progressModalOpen, setProgressModalOpen] = useState(false);
  const [isTaskFinished, setIsTaskFinished] = useState(false);
  const [pipelineStats, setPipelineStats] = useState<any>(null);
  const [pipelineState, setPipelineState] = useState({
    phase: 'init',
    title: '준비 중',
    phases: [
      {id:'init',label:'초기화'}, {id:'layer',label:'레이어 검증'},
      {id:'profile',label:'프로파일링'}, {id:'pages',label:'페이지 분석'},
      {id:'llm',label:'AI 보완'}, {id:'finalize',label:'검증 및 출력'}
    ],
    ledger: { raw: 0, body: 0, table: 0, header_footer: 0, page_number: 0, caption: 0, unknown: 0 },
    counters: { chapter: 0, section: 0, subsection: 0, table: 0, image: 0, ai: 0, header: 0, footer: 0, pageno: 0, unknown: 0 },
    events: [] as any[],
    exclusions: [] as any[],
    tick: { done: 0, total: 0, message: '' },
    profile: null as any
  });
  const [error, setError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [inputText, setInputText] = useState<string>('');
  const [showDashboard, setShowDashboard] = useState<boolean>(false);
  const [showInputArea, setShowInputArea] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<'pdf' | 'drm' | 'text'>('text');
  
  // PDF Extraction Settings UI states
  const [pendingPdfFilePath, setPendingPdfFilePath] = useState<string | null>(null);
  const [pdfSettingsStartPage, setPdfSettingsStartPage] = useState<number>(1);
  const [pdfTitleStart, setPdfTitleStart] = useState<number>(0);
  const [pdfTitleEnd, setPdfTitleEnd] = useState<number>(0);
  const [pdfTocStart, setPdfTocStart] = useState<number>(0);
  const [pdfTocEnd, setPdfTocEnd] = useState<number>(0);
  const [pdfSampleStart, setPdfSampleStart] = useState<number>(1);
  const [pdfSampleEnd, setPdfSampleEnd] = useState<number>(10);
  const [pdfDebugMode, setPdfDebugMode] = useState<boolean>(false);
  const [pdfCustomH1, setPdfCustomH1] = useState<number>(0.0);
  const [pdfCustomH2, setPdfCustomH2] = useState<number>(0.0);
  const [pdfCustomLineGap, setPdfCustomLineGap] = useState<number>(0.0);
  const [pdfCustomXTolerance, setPdfCustomXTolerance] = useState<number>(0.0);
  const [pdfCustomYTolerance, setPdfCustomYTolerance] = useState<number>(0.0);
  const [pdfMainStart, setPdfMainStart] = useState<number>(1);
  const [pdfMainEnd, setPdfMainEnd] = useState<number>(0);
  const [previewPageImage, setPreviewPageImage] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewPageNum, setPreviewPageNum] = useState<number>(1);
  const [previewTotalPages, setPreviewTotalPages] = useState<number>(1);
  const [isEnlargedPreview, setIsEnlargedPreview] = useState<boolean>(false);
  const [pdfSettingsMarginTop, setPdfSettingsMarginTop] = useState<number>(0.1);
  const [pdfSettingsMarginBottom, setPdfSettingsMarginBottom] = useState<number>(0.1);
  const [isPdfSettingsModalOpen, setIsPdfSettingsModalOpen] = useState(false);
  const [showAdvancedAnalysis, setShowAdvancedAnalysis] = useState(false);
  const [showEnvCheckModal, setShowEnvCheckModal] = useState(false);

  const [drmError, setDrmError] = useState(false);
  const [showStartPageModal, setShowStartPageModal] = useState(false);
  const [pdfInfo, setPdfInfo] = useState<{ numPages: number, file: File, fileName: string } | null>(null);
  const [extractStartPage, setExtractStartPage] = useState('1');
  const [extractEndPage, setExtractEndPage] = useState('1');
  const [analysisPage, setAnalysisPage] = useState('1');
  const [showStructureLevelModal, setShowStructureLevelModal] = useState(false);
  const [customInstruction, setCustomInstruction] = useState<string>('제1장, 2장 등 큰 제목(대분류)을 기준으로 내용을 묶어주세요.');
  const [structureAnalysisData, setStructureAnalysisData] = useState<StructureAnalysisData | null>(null);
  const [editableHierarchy, setEditableHierarchy] = useState<HierarchyItem[]>([]);
  const [processingProgress, setProcessingProgress] = useState<{ current: number, total: number } | null>(null);
  const [totalTokensUsed, setTotalTokensUsed] = useState<number>(0);
  const [isChunkProcessing, setIsChunkProcessing] = useState(false);
  const chunkProcessCancelRef = useRef(false);

  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editingTranslationIndex, setEditingTranslationIndex] = useState<number | null>(null);
  const [focusedParentSelectId, setFocusedParentSelectId] = useState<string | null>(null);

  const [columnOrder, setColumnOrder] = useState<string[]>([
    'checkbox', 'number', 'reqId', 'serialNumber', 'sentence', 'translation', 'debugReason', 'debugYGap', 'debugXIndent', 'pageNumber', 'parentId', 'status', 'wbsGroup', 'assignee', 'delete'
  ]);

  const [isAppendMode, setIsAppendMode] = useState(false);
  const [isFormattedPaste, setIsFormattedPaste] = useState(true);
  const [colWidths, setColWidths] = useState<Record<string, number>>({
    checkbox: 48,
    serialNumber: 100,
    reqId: 64,
    number: 64,
    sentence: 400,
    translation: 400,
    debugReason: 200,
    debugYGap: 80,
    debugXIndent: 80,
    pageNumber: 80,
    parentId: 128,
    status: 96,
    wbsGroup: 144,
    assignee: 192,
    delete: 64
  });

  const totalTableWidth = Object.values(colWidths).reduce((sum: number, w: number) => sum + w, 0);

  const virtuosoComponents = React.useMemo(() => ({
    Table: ({ style, ...props }: any) => <table {...props} onKeyDown={handleTableKeyDown} className="text-left relative outline-none" style={{ ...style, borderCollapse: 'collapse', tableLayout: 'fixed', width: totalTableWidth, minWidth: totalTableWidth }} />,
    TableHead: VirtuosoTableHead,
    TableRow: VirtuosoTableRow
  }), [totalTableWidth]);

  
  const handleTableKeyDown = (e: React.KeyboardEvent<HTMLTableElement>) => {
    const target = e.target as HTMLElement;
    const td = target.closest('td');
    if (!td) return;

    const tr = td.closest('tr');
    if (!tr) return;

    const rowIndexStr = tr.getAttribute('data-row-index');
    if (!rowIndexStr) return;
    const rowIndex = parseInt(rowIndexStr, 10);

    const tds = Array.from(tr.children) as HTMLElement[];
    const colIndex = tds.indexOf(td as HTMLElement);

    let nextRowIndex = rowIndex;
    let nextColIndex = colIndex;

    const isInput = target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA';

    if (e.key === 'ArrowUp') {
      if (isInput && target.tagName !== 'INPUT') return;
      nextRowIndex = rowIndex - 1;
    } else if (e.key === 'ArrowDown') {
      if (isInput && target.tagName !== 'INPUT') return;
      nextRowIndex = rowIndex + 1;
    } else if (e.key === 'ArrowLeft') {
      if (isInput && (target as HTMLInputElement).selectionStart !== 0) return;
      nextColIndex = colIndex - 1;
    } else if (e.key === 'ArrowRight') {
      if (isInput && (target as HTMLInputElement).selectionEnd !== (target as HTMLInputElement).value.length) return;
      nextColIndex = colIndex + 1;
    } else if (e.key === 'Enter') {
      if (!isInput) {
        const input = td.querySelector('input, select, textarea, button') as HTMLElement;
        if (input) {
          input.focus();
          e.preventDefault();
        } else if (td.getAttribute('data-col-id') === 'sentence' || td.getAttribute('data-col-id') === 'translation') {
          // Trigger double click manually? Actually we can't easily. Just let double click work.
        }
      }
      return;
    } else {
      return;
    }

    if (nextRowIndex < 0 || nextRowIndex >= filteredSentences.length) return;
    if (nextColIndex < 0 || nextColIndex >= tds.length) return;

    e.preventDefault();

    if (nextRowIndex !== rowIndex) {
      virtuosoRef.current?.scrollToIndex({ index: nextRowIndex, align: 'center' });
      setTimeout(() => {
        const nextTr = document.querySelector(`tr[data-row-index="${nextRowIndex}"]`);
        if (nextTr) {
          const nextTd = nextTr.children[nextColIndex] as HTMLElement;
          if (nextTd) {
            if (isInput) {
               const input = nextTd.querySelector('input, select, textarea') as HTMLElement;
               if (input) input.focus();
               else nextTd.focus();
            } else {
               nextTd.focus();
            }
          }
        }
      }, 50);
    } else if (nextColIndex !== colIndex) {
       const nextTd = tr.children[nextColIndex] as HTMLElement;
       if (nextTd) {
         if (isInput) {
            const input = nextTd.querySelector('input, select, textarea') as HTMLElement;
            if (input) input.focus();
            else nextTd.focus();
         } else {
            nextTd.focus();
         }
       }
    }
  };

  const handleColResize = (col: string, newWidth: number) => {
    setColWidths(prev => ({ ...prev, [col]: newWidth }));
  };

  const [draggedCol, setDraggedCol] = useState<string | null>(null);

  const handleColDragStart = (e: React.DragEvent, id: string) => {
    setDraggedCol(id);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleColDrop = (e: React.DragEvent, id: string) => {
    e.preventDefault();
    if (!draggedCol || draggedCol === id) return;
    
    setColumnOrder(prev => {
      const newOrder = [...prev];
      const fromIndex = newOrder.indexOf(draggedCol);
      const toIndex = newOrder.indexOf(id);
      newOrder.splice(fromIndex, 1);
      newOrder.splice(toIndex, 0, draggedCol);
      return newOrder;
    });
    setDraggedCol(null);
  };

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [searchTerm, setSearchTerm] = useState('');
  const [filterWbs, setFilterWbs] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterLevel, setFilterLevel] = useState('');
  const [filterAssignee, setFilterAssignee] = useState('');
  const [filterType, setFilterType] = useState('');
  const [bulkWbs, setBulkWbs] = useState('');
  const [bulkAssignee, setBulkAssignee] = useState('');

  const [bulkParentId, setBulkParentId] = useState('');
  const [bulkStatus, setBulkStatus] = useState<string>('');

  const inheritedNos = React.useMemo(() => {
    const result: string[] = [];
    let currentNo = '';
    for (const req of sentences) {
      if (req.no) {
        currentNo = req.no;
      }
      result.push(currentNo);
    }
    return result;
  }, [sentences]);

  // moved

  const deleteKeywordRef = useRef<HTMLInputElement>(null);
  const virtuosoRef = useRef<import('react-virtuoso').TableVirtuosoHandle>(null);
  const REQ_STATUSES = ['대기', '진행중', '완료'];


  const [assignees, setAssignees] = useState<string[]>(['곽용범', '권정욱', '김계림', '김상문', '김언철', '김영제', '김윤식', '김중근', '류창수', '배수용', '서병수', '신상윤', '이동규', '이명환', '이승재', '장승원']);
  const [isAssigneeModalOpen, setIsAssigneeModalOpen] = useState(false);
  const [newAssignee, setNewAssignee] = useState('');

  const [editingAssignee, setEditingAssignee] = useState<string | null>(null);
  const [sidebarMode, setSidebarMode] = useState<'headings' | 'tree'>('headings');

  const [glossary, setGlossary] = useState<import('./types').GlossaryEntry[]>([]);
  const [showGlossary, setShowGlossary] = useState(false);
  const [newGlossaryTerm, setNewGlossaryTerm] = useState('');
  const [newGlossaryTranslation, setNewGlossaryTranslation] = useState('');
  const [isTranslating, setIsTranslating] = useState(false);
  const cancelTranslationRef = useRef(false);
  const [translationBatchSize, setTranslationBatchSize] = useState<number>(4);
  const [translateProgress, setTranslateProgress] = useState<{ current: number, total: number } | null>(null);
  const [ollamaStatus, setOllamaStatus] = useState<'checking' | 'online' | 'offline' | 'web'>('checking');
  const [ollamaDebug, setOllamaDebug] = useState<string>('');
  const [ollamaModel, setOllamaModel] = useState<string>('');
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [systemMemory, setSystemMemory] = useState<number | null>(null);

  useEffect(() => {
    let intervalId: any;
    const monitorMemory = async () => {
      const isTauri = typeof window !== 'undefined' && (('__TAURI_INTERNALS__' in window) || ('__TAURI_IPC__' in window) || ('__TAURI__' in window));
      if (!isTauri) return;
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const mem = await invoke('get_system_memory');
        setSystemMemory(mem as number);
      } catch (err) {
        console.error("Failed to fetch system memory:", err);
      }
    };
    monitorMemory();
    intervalId = setInterval(monitorMemory, 5000);
    return () => {
      if (intervalId) clearInterval(intervalId);
    };
  }, []);

  useEffect(() => {
    const checkEnv = async () => {
      try {
        const isTauri = typeof window !== 'undefined' && (('__TAURI_INTERNALS__' in window) || ('__TAURI_IPC__' in window) || ('__TAURI__' in window));
        if (!isTauri) {
            setPythonEnvStatus('error');
            setPythonEnvMessage('데스크톱 환경(Tauri)에서만 지원됩니다.');
            return;
        }
        const { invoke } = await import('@tauri-apps/api/core');
        const res = await invoke('check_python_env') as string;
        setPythonEnvStatus('ok');
        setPythonEnvMessage(res);
      } catch (err: any) {
        setPythonEnvStatus('error');
        setPythonEnvMessage(err.toString());
      }
    };
    checkEnv();
  }, []);

  useEffect(() => {
    const checkOllama = async () => {
      const isTauri = typeof window !== 'undefined' && (('__TAURI_INTERNALS__' in window) || ('__TAURI_IPC__' in window) || ('__TAURI__' in window));
      if (isTauri) {
        try {
          const { invoke } = await import('@tauri-apps/api/core');
          const result = await invoke('check_ollama') as string;
          if (result.startsWith('ok')) {
            setOllamaStatus('online');
            setOllamaDebug(result);
            const match = result.match(/\(Models: (.*?)\)/);
            if (match && match[1]) {
                const models = match[1].split(', ').map(m => m.trim()).filter(Boolean);
                setAvailableModels(models);
                setOllamaModel(prev => (prev && models.includes(prev)) ? prev : (models[0] || ''));
            } else if (result.includes('(No models installed)')) {
                setAvailableModels([]);
            }
          } else {
            setOllamaStatus('offline');
            setOllamaDebug(result);
          }
        } catch (err) {
          setOllamaStatus('offline');
          setOllamaDebug(String(err));
        }
      } else {
        setOllamaStatus('web');
        setOllamaDebug('Web preview mode');
      }
    };
    checkOllama();
    const interval = setInterval(checkOllama, 10000); // Check every 10 seconds
    return () => clearInterval(interval);
  }, []);


  // Glossary Effect
  useEffect(() => {
    const loadGlossary = async () => {
      const isTauri = typeof window !== 'undefined' && (('__TAURI_INTERNALS__' in window) || ('__TAURI_IPC__' in window) || ('__TAURI__' in window));
      if (isTauri) {
        try {
          const { invoke } = await import('@tauri-apps/api/core');
          const data = await invoke('load_local_data', { filename: 'glossary.json' });
          if (data && data !== 'null') {
            setGlossary(JSON.parse(data as string));
          }
        } catch (err) {
          console.error("Failed to load glossary:", err);
        }
      }
    };
    loadGlossary();
  }, []);

  const saveGlossary = async (newGlossary: import('./types').GlossaryEntry[]) => {
    setGlossary(newGlossary);
    const isTauri = typeof window !== 'undefined' && (('__TAURI_INTERNALS__' in window) || ('__TAURI_IPC__' in window) || ('__TAURI__' in window));
    if (isTauri) {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('save_local_data', { filename: 'glossary.json', data: JSON.stringify(newGlossary) });
      } catch (err) {
        console.error("Failed to save glossary:", err);
      }
    }
  };

  const handleAddGlossary = () => {
    if (newGlossaryTerm.trim() && newGlossaryTranslation.trim()) {
      const entry: import('./types').GlossaryEntry = {
        id: Math.random().toString(36).substring(2, 9),
        term: newGlossaryTerm.trim(),
        translation: newGlossaryTranslation.trim()
      };
      saveGlossary([...glossary, entry]);
      setNewGlossaryTerm('');
      setNewGlossaryTranslation('');
    }
  };

  const handleRemoveGlossary = (id: string) => {
    saveGlossary(glossary.filter(g => g.id !== id));
  };

  const handleCancelTranslation = () => {
    cancelTranslationRef.current = true;
  };

  const translateSentences = async (reqsToTranslate: import('./types').Requirement[]) => {
    reqsToTranslate = reqsToTranslate.filter(req => !req.translationLocked);
    if (reqsToTranslate.length === 0) return;
    setIsTranslating(true);
    cancelTranslationRef.current = false;
    let completedCount = 0;
    setTranslateProgress({ current: 0, total: reqsToTranslate.length });
    const isTauri = typeof window !== 'undefined' && (('__TAURI_INTERNALS__' in window) || ('__TAURI_IPC__' in window) || ('__TAURI__' in window));
    
    try {
      if (isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        
        // Sliding window concurrency limit
        let i = 0;
        const processNext = async (): Promise<void> => {
          if (cancelTranslationRef.current || i >= reqsToTranslate.length) return;
          const req = reqsToTranslate[i++];
          
          try {
            const translated = await invoke('translate_text_hybrid', {
              text: req.text,
              matchedGlossary: glossary.filter(g => req.text.toLowerCase().includes(g.term.toLowerCase())).map(g => `- ${g.term}: ${g.translation}`),
              model: ollamaModel
            }).catch((err) => {
              console.error(err);
              let errorReason = err.toString();
              if (errorReason.includes('fetch failed') || errorReason.includes('연결 실패')) {
                  return '(번역 오류: LLM 서버 미연결/포트 닫힘)';
              } else if (errorReason.includes('choices 필드가 없습니다') || errorReason.includes('모델 미로드')) {
                  return '(번역 오류: LLM 모델 미로드 또는 메모리 초과)';
              } else if (errorReason.includes('빈 텍스트')) {
                  return '(번역 오류: 빈 응답 - 모델이 너무 작거나 컨텍스트 초과)';
              }
              return `(번역 오류: ${errorReason})`;
            });
            
            let cleanTranslated = typeof translated === 'string' ? translated : String(translated);
            // Remove reasoning blocks like <think>...</think> generated by LM Studio or Ollama reasoning models
            // Handles both closed and unclosed <think> tags.
            cleanTranslated = cleanTranslated.replace(/<think>[\s\S]*?(?:<\/think>\s*|$)/gi, '').trim();
            
            // If the reasoning model only returned the <think> block without actual translation, fallback gracefully
            if (!cleanTranslated && typeof translated === 'string' && translated.toLowerCase().includes('<think>')) {
                cleanTranslated = "(번역 오류: 모델이 결과 없이 추론만 반환했습니다)";
            }
            
            setSentences(prev => {
              const next = [...prev];
              const idx = next.findIndex(r => r.id === req.id);
              if (idx !== -1) {
                next[idx] = { ...next[idx], translatedText: cleanTranslated as string, translationLocked: cleanTranslated !== "(번역 오류)" };
              }
              return next;
            });
          } catch (e) {
            console.error(e);
          } finally {
            completedCount++;
            setTranslateProgress({ current: completedCount, total: reqsToTranslate.length });
            if (!cancelTranslationRef.current) {
              await processNext();
            }
          }
        };

        const workers = [];
        for (let j = 0; j < translationBatchSize && j < reqsToTranslate.length; j++) {
          workers.push(processNext());
        }
        await Promise.all(workers);

      } else {
        // Fallback for web preview - sliding window
        let i = 0;
        const processNext = async (): Promise<void> => {
          if (cancelTranslationRef.current || i >= reqsToTranslate.length) return;
          const req = reqsToTranslate[i++];
          
          try {
            await new Promise(resolve => setTimeout(resolve, 500));
            setSentences(prev => {
              const next = [...prev];
              const idx = next.findIndex(r => r.id === req.id);
              if (idx !== -1) {
                next[idx] = { ...next[idx], translatedText: "(웹 환경 임시 번역) " + req.text, translationLocked: true };
              }
              return next;
            });
          } finally {
            completedCount++;
            setTranslateProgress({ current: completedCount, total: reqsToTranslate.length });
            if (!cancelTranslationRef.current) {
              await processNext();
            }
          }
        };

        const workers = [];
        for (let j = 0; j < translationBatchSize && j < reqsToTranslate.length; j++) {
          workers.push(processNext());
        }
        await Promise.all(workers);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsTranslating(false);
      setTranslateProgress(null);
      

    }
  };


  const getDepth = useCallback((req: import('./types').Requirement, reqs: import('./types').Requirement[], visited = new Set<string>()): number => {
    if (!req.parentId || visited.has(req.id)) return 0;
    visited.add(req.id);
    const parent = reqs.find(r => r.id === req.parentId);
    if (!parent) return 0;
    return 1 + getDepth(parent, reqs, visited);
  }, []);

  const depthMap = React.useMemo(() => {
    const map = new Map<string, number>();
    const reqMap = new Map<string, import('./types').Requirement>();
    sentences.forEach(r => reqMap.set(r.id, r));

    const computeDepth = (id: string, visited = new Set<string>()): number => {
      if (map.has(id)) return map.get(id)!;
      if (visited.has(id)) return 0;
      
      const req = reqMap.get(id);
      if (!req || !req.parentId) {
        map.set(id, 0);
        return 0;
      }
      
      visited.add(id);
      const depth = 1 + computeDepth(req.parentId, visited);
      map.set(id, depth);
      return depth;
    };

    sentences.forEach(r => computeDepth(r.id));
    return map;
  }, [sentences]);

  const [editingAssigneeText, setEditingAssigneeText] = useState<string>('');
  const [lastSelectedIndex, setLastSelectedIndex] = useState<number | null>(null);



  

  const handleAddAssignee = () => {
    if (newAssignee.trim() && !assignees.includes(newAssignee.trim())) {
      setAssignees([...assignees, newAssignee.trim()]);
      setNewAssignee('');
    }
  };

  const handleRemoveAssignee = (name: string) => {
    setAssignees(assignees.filter(a => a !== name));
  };

  const handleEditAssigneeStart = (name: string) => {
    setEditingAssignee(name);
    setEditingAssigneeText(name);
  };

  const handleEditAssigneeSave = (oldName: string) => {
    const newName = editingAssigneeText.trim();
    if (newName && newName !== oldName && !assignees.includes(newName)) {
      setAssignees(assignees.map(a => a === oldName ? newName : a));
      setSentences(sentences.map(req => 
        req.assignee === oldName ? { ...req, assignee: newName } : req
      ));
    }
    setEditingAssignee(null);
  };


  const getHeadingLevel = (text: string): number => {
    const chapterRegex = /^([0-9]+(\.[0-9]+)*)\.?\s+(.+)$/;
    const match = text.match(chapterRegex);
    if (match) {
      const level = match[1].split('.').length;
      return level <= 6 ? level : 0;
    }
    return 0;
  };

  const renumberRequirements = (reqs: import('./types').Requirement[]): import('./types').Requirement[] => {
    let hasAnyChanges = false;
    const processed = reqs.map(req => {
      const headingLevel = getHeadingLevel(req.text);
      const newHeadingLevel = headingLevel > 0 ? headingLevel : req.headingLevel;
      if (!req.id || req.headingLevel !== newHeadingLevel) {
        hasAnyChanges = true;
        return {
          ...req,
          id: req.id || `req-${Math.random().toString(36).substr(2, 9)}-${Date.now()}`,
          headingLevel: newHeadingLevel
        };
      }
      return req;
    });

    const childrenMap = new Map<string, string[]>();
    const topLevel: string[] = [];

    processed.forEach(req => {
      if (req.parentId && processed.find(r => r.id === req.parentId)) {
        if (!childrenMap.has(req.parentId)) childrenMap.set(req.parentId, []);
        childrenMap.get(req.parentId)!.push(req.id);
      } else {
        topLevel.push(req.id);
      }
    });

    const reqIdMap = new Map<string, string>();
    
    const assignIds = (ids: string[], prefix: string) => {
      ids.forEach((id, index) => {
        const num = String(index + 1).padStart(prefix === 'REQ-' ? 4 : 2, '0');
        const reqId = prefix + num;
        reqIdMap.set(id, reqId);
        if (childrenMap.has(id)) {
          assignIds(childrenMap.get(id)!, reqId + '-');
        }
      });
    };

    assignIds(topLevel, 'REQ-');

    const finalReqs = processed.map(req => {
      const newReqId = reqIdMap.get(req.id) || req.id;
      if (req.reqId !== newReqId) {
        hasAnyChanges = true;
        return {
          ...req,
          reqId: newReqId
        };
      }
      return req;
    });
    
    // Return original array reference if completely untouched
    if (!hasAnyChanges) {
      let isSame = true;
      for (let i = 0; i < reqs.length; i++) {
        if (reqs[i] !== finalReqs[i]) {
          isSame = false;
          break;
        }
      }
      if (isSame) return reqs;
    }

    return finalReqs;
  };

  const fileInputRef = useRef<HTMLInputElement>(null);

  const stats = React.useMemo(() => {
    if (sentences.length === 0) return null;
    
    let wordCount = 0;
    let longestSentence = sentences[0].text;
    let shortestSentence = sentences[0].text;
    
    for (const req of sentences) {
      const s = req.text;
      wordCount += s.split(/\s+/).filter(w => w.trim().length > 0).length;
      if (s.length > longestSentence.length) longestSentence = s;
      if (s.length < shortestSentence.length) shortestSentence = s;
    }
    
    return {
      wordCount,
      longestSentence,
      shortestSentence
    };
  }, [sentences]);

  const processFile = async (file: File) => {
    setError('이 기능은 오프라인 데스크톱 앱(Tauri) 환경에서만 작동합니다. 브라우저 미리보기에서는 지원되지 않습니다.');
  };

  const handleTextSubmit = () => {
    if (!inputText.trim()) return;
    
    setIsProcessing(true);
    setError(null);

    try {
      const extractedSentences = splitIntoSentencesWithHierarchy(inputText);
      
      let newReqs = [];
      let lastChapterId = undefined;
      let lastSectionId = undefined;
      let lastSubsectionId = undefined;

      for (let i = 0; i < extractedSentences.length; i++) {
        const s = extractedSentences[i];
        const newId = 'req-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9);
        
        let parentId = undefined;
        let headingLevel = undefined;

        if (s.hierarchy === '장 제목' || (s.depth === 0 && s.text.length < 50)) {
            headingLevel = 1;
            lastChapterId = newId;
            lastSectionId = undefined;
            lastSubsectionId = undefined;
        } else if (s.hierarchy === '절 제목' || (s.depth === 1 && s.text.length < 50)) {
            headingLevel = 2;
            parentId = lastChapterId;
            lastSectionId = newId;
            lastSubsectionId = undefined;
        } else if (s.hierarchy === '항 제목' || (s.depth === 2 && s.text.length < 50)) {
            headingLevel = 3;
            parentId = lastSectionId || lastChapterId;
            lastSubsectionId = newId;
        } else {
            parentId = lastSubsectionId || lastSectionId || lastChapterId;
        }

        newReqs.push({
          id: newId,
          seq: '',
          hierarchy: s.hierarchy || '',
          category: s.category || '내용',
          text: s.text,
          translatedText: '',
          status: '미검토',
          assignee: '',
          confidence: 1.0,
          parentId,
          headingLevel,
          pageNumber: undefined,
          contentType: 'text',
          tableData: null
        });
      }

      const reqs = renumberRequirements(newReqs);

      if (isAppendMode) {
        setSentences(prev => renumberRequirements([...prev, ...reqs]));
      } else {
        setSentences(reqs);
      }
      
      setShowInputArea(false);
      setFileName('Pasted_Text');
    } catch (err) {
      setError('텍스트 분석 중 오류가 발생했습니다: ' + (err.message || String(err)));
    } finally {
      setIsProcessing(false);
    }
  };

  useEffect(() => {
    if (isPdfSettingsModalOpen && pendingPdfFilePath) {
      const loadPreview = async () => {
        try {
          const { readFile } = await import('@tauri-apps/plugin-fs');
          const fileData = await readFile(pendingPdfFilePath);
          
          if (previewTotalPages === 1) {
             const info = await getPdfInfo(fileData.buffer);
             setPreviewTotalPages(info.numPages);
          }
          
          const dataUrl = await renderPageToDataURL(fileData.buffer, previewPageNum);
          setPreviewPageImage(dataUrl);
          setPreviewError(null);
        } catch (e: any) {
          console.error("Failed to load PDF preview:", e);
          setPreviewError(e.message || String(e));
        }
      };
      loadPreview();
    }
  }, [isPdfSettingsModalOpen, pendingPdfFilePath, previewPageNum]);

  const executeTauriPdfAnalysis = async (
    filePath: string, startPage: number, marginTop: number, marginBottom: number,
    titleStart: number, titleEnd: number, tocStart: number, tocEnd: number, mainStart: number, mainEnd: number,
    maxConcurrent: number, maxChunkSize: number, sampleStart: number, sampleEnd: number,
    debugMode: boolean, customH1: number, customH2: number, customLineGap: number, customXTolerance: number, customYTolerance: number
  ) => {
    setIsPdfSettingsModalOpen(false); // Close modal immediately
    setProgressModalOpen(true);
    setIsTaskFinished(false);
    try {
      setIsProcessing(true);
      setError(null);
      setProcessingProgress({ current: 0, total: 100 });
      setDebugLogs([]);
      setLlmDebugLogs([]);
      setActiveLogTab("terminal");
      setPipelineStats(null);
      setStructureAnalysisData(null);

      const { invoke } = await import('@tauri-apps/api/core');
      const { listen } = await import('@tauri-apps/api/event');

      setFileName(filePath.split(/[\\/]/).pop() || 'Document.pdf');

      // Listen to progress events
      const unlisten = await listen('pdf_progress', (event: any) => {
        let payload = event.payload;
        if (payload) {
          // Adapter to map backend properties to what UI expects
          payload.t = payload.type;
          if (payload.t === 'run.start') {
            payload.doc = { fileName: payload.file_name, pageCount: payload.total_pages, parserVersion: payload.parser_version };
            payload.phases = [
              {id:'init',label:'초기화'}, {id:'layer',label:'텍스트 레이어 검증'},
              {id:'profile',label:'문서 프로파일링'}, {id:'pages',label:'페이지 구조 분석'},
              {id:'llm',label:'AI 보완 판정'}, {id:'finalize',label:'검증 및 출력'},
            ];
          }
          if (payload.t === 'phase.start')    payload.label = payload.title;
          if (payload.t === 'tick')           payload.overall = payload.progress;
          if (payload.t === 'ledger')         payload.accounts = payload.data;
          if (payload.t === 'counter') {
             payload.k = {};
             for (const [k, v] of Object.entries(payload.data)) {
                 payload.k[k.toUpperCase()] = v;
             }
             payload.k.LLM_CLASSIFIED = (payload.data as any).ai;
          }
          if (payload.t === 'decision')       payload.kind = payload.action;
          if (payload.t === 'exclusion.list') payload.items = payload.exclusions.map((x: any) => ({
            code:x.category, label:x.text, zone:x.zone, count:x.count, chars:x.chars }));
        }
        if (payload) {
          if (payload.type) {
            setProcessingProgress({ current: Math.floor((payload.progress || 0) * 100), total: 100 });
            if (payload.message) {
              setPythonEnvMessage(payload.message);
              setDebugLogs(prev => [...prev, { time: new Date().toLocaleTimeString(), message: payload.message }]);
            }
            setPipelineState(prev => {
              const next = { ...prev };
              if (payload.type === 'phase.start') {
                next.phase = payload.phase;
                next.title = payload.title;
              } else if (payload.type === 'tick') {
                if (payload.total !== undefined) {
                  next.tick = { done: payload.done || 0, total: payload.total || 0, message: payload.message || '' };
                }
              } else if (payload.type === 'ledger') {
                next.ledger = payload.data;
              } else if (payload.type === 'counter') {
                next.counters = payload.data;
              } else if (payload.type === 'profile_stats') {
                next.profile = payload;
              } else if (payload.type === 'decision' || payload.type === 'notice' || payload.type === 'exclusion') {
                next.events = [payload, ...prev.events].slice(0, 500);
              }
              if (payload.type === 'exclusion') {
                next.exclusions = [payload, ...prev.exclusions];
              } else if (payload.type === 'exclusion.list') {
                next.exclusions = payload.exclusions;
              }
              return next;
            });
          } else {
            setProcessingProgress({ current: Math.floor((payload.progress || 0) * 100), total: 100 });
            if (payload.message) {
              setPythonEnvMessage(payload.message);
              setDebugLogs(prev => [...prev, { time: new Date().toLocaleTimeString(), message: payload.message }]);
            }
          }
        }
      });

      // Invoke the new streaming analysis command
      const jsonString = await invoke('start_pdf_analysis', { 
        filePath, 
        dbPath,
        startPage,
        marginTop,
        marginBottom,
        titleStart, titleEnd, tocStart, tocEnd, mainStart, mainEnd,
        maxConcurrent, maxChunkSize, sampleStart, sampleEnd,
        debugMode, customH1, customH2, customLineGap, customXTolerance, customYTolerance,
        model: ollamaModel || undefined
      });
      unlisten();

      const parsed = JSON.parse(jsonString as string);

      if (parsed.status === 'error') {
          throw new Error(parsed.message || 'PDF 분석 중 오류가 발생했습니다.');
      }

      const rows = parsed.rows || parsed.data || [];
      
      // Extract LLM Debug Logs
      const debugEntries = rows.filter((r: any) => r.llmDebug).map((r: any) => r.llmDebug);
      setLlmDebugLogs(debugEntries);
      if (parsed.stats) setPipelineStats(parsed.stats);
      if (rows.length === 0) {
        throw new Error('추출된 데이터가 없습니다.');
      }

      // Map rows to Requirement objects
      let newReqs = [];
      let lastChapterId: string | undefined = undefined;
      let lastSectionId: string | undefined = undefined;
      let lastSubsectionId: string | undefined = undefined;
      let lastHeadingLevel = 0;

      for (const r of rows) {
          const newId = 'req-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9);
          let parentId: string | undefined = undefined;
          let headingLevel: number | undefined = undefined;
          const category = r.category || '내용';

          if (category === '장 제목' || category === 'CHAPTER') {
              headingLevel = 1;
              lastChapterId = newId;
              lastSectionId = undefined;
              lastSubsectionId = undefined;
              lastHeadingLevel = 1;
          } else if (category === '절 제목' || category === 'SECTION') {
              headingLevel = 2;
              parentId = lastChapterId;
              lastSectionId = newId;
              lastSubsectionId = undefined;
              lastHeadingLevel = 2;
          } else if (category === '항 제목' || category === 'SUBSECTION') {
              headingLevel = 3;
              parentId = lastSectionId || lastChapterId;
              lastSubsectionId = newId;
              lastHeadingLevel = 3;
          } else {
              parentId = lastSubsectionId || lastSectionId || lastChapterId;
          }

          const isTableType = r.contentType === 'table' || (r.tableData && r.tableData.length > 0);
          const defaultTableTitle = r.seq ? `표 ${r.seq}` : `표 (Page ${r.page || 1})`;
          const cleanedText = isTableType ? (r.text || defaultTableTitle) : (r.text || '').replace(/^표 \(Page \d+\)$/, '');

          newReqs.push({
              id: newId,
              seq: String(r.seq || ''),
              hierarchy: r.hierarchy || '',
              category: category,
              text: cleanedText,
              translatedText: isTableType ? (r.translatedText || '') : '',
              status: r.status || '미검토',
              assignee: '',
              confidence: typeof r.confidence === 'number' ? r.confidence : 1.0,
              parentId,
              headingLevel,
              pageNumber: r.page,
              contentType: isTableType ? 'table' : r.contentType,
              tableData: r.tableData,
              assetPath: r.assetPath,
              debugInfo: r.debugInfo
          });
      }

      setSentences(renumberRequirements(newReqs));
      setShowInputArea(false);
    } catch (err: any) {
      console.error(err);
      setError(typeof err === 'string' ? err : (err.message || 'PDF 파일을 처리하는 중 오류가 발생했습니다.'));
    } finally {
      setIsProcessing(false);
      setIsTaskFinished(true);
    }
  };

  const initiatePdfUpload = () => {
    setShowEnvCheckModal(true);
  };

  const proceedWithTauriFileOpen = async () => {
    setShowEnvCheckModal(false);
    try {
      const isTauri = typeof window !== 'undefined' && (('__TAURI_INTERNALS__' in window) || ('__TAURI_IPC__' in window) || ('__TAURI__' in window));
      if (!isTauri) {
        setError('이 기능은 오프라인 데스크톱 앱(Tauri) 환경에서만 작동합니다. 브라우저 미리보기에서는 지원되지 않습니다.');
        return;
      }

      const { open } = await import('@tauri-apps/plugin-dialog');
      const selected = await open({
        multiple: false,
        filters: [{ name: 'PDF', extensions: ['pdf'] }]
      });

      if (!selected) {
        return;
      }

      const filePath = Array.isArray(selected) ? selected[0] : selected;
      setPendingPdfFilePath(filePath);
      setIsPdfSettingsModalOpen(true);
      setPdfSettingsStartPage(1);
      setPdfSettingsMarginTop(0.0);
      setPdfSettingsMarginBottom(0.0);

    } catch (err: any) {
      console.error(err);
      setError(err.message || '파일을 여는 중 오류가 발생했습니다.');
    }
  };



  
// Uint8Array를 Base64로 변환하는 유틸리티
  const bufferToBase64 = (buffer: Uint8Array) => {
    let binary = '';
    const bytes = new Uint8Array(buffer);
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return window.btoa(binary);
  };

  const handleDrmCapture = async () => {
    try {
      setIsProcessing(true);
      setError(null);

      const isTauri = typeof window !== 'undefined' && (('__TAURI_INTERNALS__' in window) || ('__TAURI_IPC__' in window) || ('__TAURI__' in window));
      
      let imagePathsRaw;
      let imagePaths = [];
      let invoke;

      if (!isTauri) {
        setDebugLogs(prev => [...prev, { time: new Date().toLocaleTimeString(), message: '웹 브라우저 프리뷰 감지: 데스크톱 전용 기능을 Mock 데이터로 대체합니다.' }]);
        // Mock delay for RPA capture
        await new Promise(r => setTimeout(r, 1000));
        imagePaths = ['mock_page_1.png', 'mock_page_2.png'];
        alert('웹 브라우저 프리뷰(AI Studio) 모드입니다.\n데스크톱 앱(Tauri) 환경이 아니므로, 임시 모의(Mock) 데이터 2장으로 테스트를 진행합니다.');
      } else {
        // @ts-ignore
        const tauriApi = await import('@tauri-apps/api/core');
        invoke = tauriApi.invoke;

        setDebugLogs(prev => [...prev, { time: new Date().toLocaleTimeString(), message: 'Phase 1: RPA 자동 화면 캡처 시작... (Acrobat Pro 창 제어 중)' }]);
        imagePathsRaw = await invoke('run_acrobat_rpa_capture');
        imagePaths = JSON.parse(imagePathsRaw);
      }

      if (!imagePaths || imagePaths.length === 0) {
         throw new Error('캡처된 페이지가 없습니다. Acrobat Pro 2020 창이 활성화되어 있는지 확인해주세요.');
      }

      setDebugLogs(prev => [...prev, { time: new Date().toLocaleTimeString(), message: `캡처 완료: 총 ${imagePaths.length}페이지. Phase 2: AI 분석 시작...` }]);
      
      let allExtractedReqs = [];
      const stack = [];

      // 3. 이미지들을 순회하며 LM Studio Vision API로 전송 (또는 Mock 처리)
      for (let i = 0; i < imagePaths.length; i++) {
        setProcessingProgress({ current: i + 1, total: imagePaths.length });
        setDebugLogs(prev => [...prev, { time: new Date().toLocaleTimeString(), message: `[${i + 1}/${imagePaths.length}] 페이지 AI 분석 중...` }]);
        
        try {
          let parsedData = [];

          if (isTauri) {
            // 로컬 이미지 파일을 Uint8Array로 읽기
            const imageBytes = await invoke('read_file_direct', { path: imagePaths[i] });
            const base64Image = bufferToBase64(imageBytes);

            const prompt = `Analyze the provided document image and extract the text with its precise hierarchical structure.
Rules:
1. Pay strictly attention to indentation, font weight (boldness), and font size to determine the hierarchy level (1 to 5).
2. Level 1 is the main title or largest bold heading.
3. Level 2 is a sub-heading (indented or slightly smaller/unbolded compared to Level 1).
4. Level 3+ are nested bullets or deeper indentations.
5. Return ONLY a valid JSON array of objects without markdown blocks.
Format: [{ "level": 1, "text": "...", "isBold": true, "isIndented": false }]`;

            const response = await fetch("http://127.0.0.1:1234/v1/chat/completions", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    model: "gemma-4-26b-vision", // 호환되는 Vision 모델 식별자
                    messages: [
                        {
                            role: "user",
                            content: [
                                { type: "text", text: prompt },
                                { type: "image_url", image_url: { url: `data:image/png;base64,${base64Image}` } }
                            ]
                        }
                    ],
                    temperature: 0.1
                })
            });

            if (!response.ok) {
               throw new Error(`LM Studio API request failed with status ${response.status}`);
            }

            const data = await response.json();
            const textContent = data.choices[0].message.content;
            
            // JSON 포맷 강제 파싱 (Markdown 블록이 있을 수 있으므로)
            const jsonMatch = textContent.match(/\[\s*\{[\s\S]*\}\s*\]/);
            if (jsonMatch) {
                parsedData = JSON.parse(jsonMatch[0]);
            } else {
                // 배열이 아닐 경우 객체 매칭 시도
                const objMatch = textContent.match(/\{[\s\S]*?\}/g);
                if (objMatch) {
                   parsedData = objMatch.map(str => {
                      try { return JSON.parse(str); } catch(e) { return null; }
                   }).filter(Boolean);
                } else {
                   setDebugLogs(prev => [...prev, { time: new Date().toLocaleTimeString(), message: `⚠️ [${i + 1}p] JSON 구조를 찾지 못했습니다. Raw Text: ${textContent.substring(0, 50)}...` }]);
                   continue;
                }
            }
          } else {
            // Mock API Response delay
            await new Promise(r => setTimeout(r, 1500));
            parsedData = [
               { level: 1, text: `[Mock] 대문서 챕터 ${i + 1}`, isBold: true, isIndented: false },
               { level: 2, text: `[Mock] 문서 내용 분할 항목 ${i + 1}-1`, isBold: false, isIndented: true },
               { level: 2, text: `[Mock] 문서 내용 분할 항목 ${i + 1}-2`, isBold: false, isIndented: true }
            ];
          }

          // 파싱된 데이터를 Requirement 형태로 변환
          for (const item of parsedData) {
             // 들여쓰기 깊이를 level 속성에 기반하여 계산 (level 1 -> indent 0, level 2 -> indent 4, 등)
             const itemLevel = typeof item.level === 'number' ? item.level : (item.isIndented ? 2 : 1);
             const calculatedIndent = (itemLevel - 1) * 4;

             while (stack.length > 0 && stack[stack.length - 1].indent >= calculatedIndent) {
                stack.pop();
             }
             const parentId = stack.length > 0 ? stack[stack.length - 1].id : undefined;
             const newId = `req-${Math.random().toString(36).substr(2, 9)}-${Date.now()}`;

             const req = {
               id: newId,
               text: item.text || '',
               wbsGroup: '',
               assignee: '',
               parentId,
               headingLevel: Math.floor(calculatedIndent / 4) + 1
             };
             
             if (req.text.trim()) {
               allExtractedReqs.push(req);
               stack.push({ id: newId, indent: calculatedIndent });
             }
          }
          
          setDebugLogs(prev => [...prev, { time: new Date().toLocaleTimeString(), message: `[${i + 1}/${imagePaths.length}] 성공: ${parsedData.length}개 항목 추출 완료` }]);

        } catch (e) {
           setDebugLogs(prev => [...prev, { time: new Date().toLocaleTimeString(), message: `❌ [${i + 1}p] 추출 에러: ${e.message}` }]);
        }
      } // for loop 끝

      setDebugLogs(prev => [...prev, { time: new Date().toLocaleTimeString(), message: 'Phase 3: 데이터 바인딩 및 UI 반영 중...' }]);
      if (allExtractedReqs.length > 0) {
        setSentences(renumberRequirements(allExtractedReqs));
        setShowInputArea(false);
        setDebugLogs(prev => [...prev, { time: new Date().toLocaleTimeString(), message: '✅ 모든 작업 완료.' }]);
      } else {
        setError('추출된 데이터가 없습니다.');
      }

    } catch (err) {
      console.error(err);
      setError(err.message || 'DRM 자동 분석 중 오류가 발생했습니다.');
      setDebugLogs(prev => [...prev, { time: new Date().toLocaleTimeString(), message: `🚨 크리티컬 에러: ${err.message}` }]);
    } finally {
      setIsProcessing(false);
      setProcessingProgress(null);
    }
  };

  const handleMergeUp = (idx: number, withNewline: boolean = false) => {

    if (idx <= 0) return;
    const newSentences = [...sentences];
    const removedId = newSentences[idx].id;
    newSentences[idx - 1] = {
      ...newSentences[idx - 1],
      text: newSentences[idx - 1].text + (withNewline ? '\n' : ' ') + newSentences[idx].text
    };
    newSentences.splice(idx, 1);
    newSentences.forEach(r => { if (r.parentId === removedId) r.parentId = newSentences[idx - 1].id; });
    setSentences(renumberRequirements(newSentences));
  };

  const handleMergeDown = (idx: number, withNewline: boolean = false) => {
    if (idx >= sentences.length - 1) return;
    const newSentences = [...sentences];
    const removedId = newSentences[idx + 1].id;
    newSentences[idx] = {
      ...newSentences[idx],
      text: newSentences[idx].text + (withNewline ? '\n' : ' ') + newSentences[idx + 1].text
    };
    newSentences.splice(idx + 1, 1);
    newSentences.forEach(r => { if (r.parentId === removedId) r.parentId = newSentences[idx].id; });
    setSentences(renumberRequirements(newSentences));
  };

  const handleEditSave = (idx: number, textToSave: string) => {
    if (!textToSave.trim()) {
      setEditingIndex(null);
      return;
    }
    const newParts = textToSave.split('\n').map(s => s.trim()).filter(s => s.length > 0);
    const newSentences = [...sentences];
    const baseReq = newSentences[idx];
    const replacementReqs = newParts.map((part, i) => ({
      ...baseReq,
      id: i === 0 ? baseReq.id : '',
      text: part
    }));
    newSentences.splice(idx, 1, ...replacementReqs);
    setSentences(renumberRequirements(newSentences));
    setEditingIndex(null);
  };

  const handleEditCancel = () => {
    setEditingIndex(null);
  };

  const startEditing = (idx: number, text: string) => {
    setEditingIndex(idx);
  };

  const handleTranslationEditSave = (idx: number, newTranslation: string) => {
    setSentences(prev => {
      const next = [...prev];
      next[idx] = { ...next[idx], translatedText: newTranslation, translationLocked: true };
      return next;
    });
    setEditingTranslationIndex(null);
  };

  const handleTranslationEditCancel = () => {
    setEditingTranslationIndex(null);
  };

  const startTranslationEditing = (idx: number) => {
    setEditingTranslationIndex(idx);
  };

  const parseClipboardLines = (e: React.ClipboardEvent): string[] => {
    const html = e.clipboardData.getData('text/html');
    if (html && html.match(/<table/i)) {
      try {
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, 'text/html');
        const trs = doc.querySelectorAll('tr');
        if (trs.length > 0) {
          const rows: string[] = [];
          trs.forEach(tr => {
            const tds = tr.querySelectorAll('td, th');
            if (tds.length > 0) {
              const firstCellText = tds[0].textContent || '';
              rows.push(firstCellText.trim());
            }
          });
          if (rows.length > 0) return rows;
        }
      } catch (err) {
        console.error("Failed to parse HTML table clipboard", err);
      }
    }

    const rawText = e.clipboardData.getData('text');
    if (!rawText) return [];

    const lines = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    if (lines.length > 1 && lines[lines.length - 1] === '') {
      lines.pop();
    }
    return lines.map(line => {
      let col = line.split('\t')[0].trim();
      if (col.startsWith('"') && col.endsWith('"') && col.length >= 2) {
        col = col.slice(1, -1).replace(/""/g, '"');
      }
      return col;
    });
  };

  const handleSerialNumberPaste = (e: React.ClipboardEvent, startIdx: number) => {
    const lines = parseClipboardLines(e);
    if (lines.length === 0) return;

    if (lines.length > 1 || lines[0] !== '') {
      e.preventDefault();
      e.stopPropagation();

      setSentences(prev => {
        const next = [...prev];
        for (let i = 0; i < lines.length; i++) {
          const targetIdx = startIdx + i;
          const val = lines[i];
          if (targetIdx < next.length) {
            next[targetIdx] = {
              ...next[targetIdx],
              serialNumber: val
            };
          } else {
            next.push({
              id: `req-${Math.random().toString(36).substr(2, 9)}-${Date.now()}-${i}`,
              text: '',
              serialNumber: val,
              translatedText: '',
              headingLevel: 0,
              wbsGroup: '',
              assignee: ''
            });
          }
        }
        return renumberRequirements(next);
      });
    }
  };

  const handleSentencePaste = (e: React.ClipboardEvent, startIdx: number) => {
    const lines = parseClipboardLines(e);
    if (lines.length <= 1) return;

    e.preventDefault();
    e.stopPropagation();

    setSentences(prev => {
      const next = [...prev];
      for (let i = 0; i < lines.length; i++) {
        const targetIdx = startIdx + i;
        const val = lines[i];
        if (targetIdx < next.length) {
          next[targetIdx] = {
            ...next[targetIdx],
            text: val
          };
        } else {
          next.push({
            id: `req-${Math.random().toString(36).substr(2, 9)}-${Date.now()}-${i}`,
            text: val,
            translatedText: '',
            headingLevel: 0,
            wbsGroup: '',
            assignee: ''
          });
        }
      }
      return renumberRequirements(next);
    });
  };
  
  

  // moved 2
  const handleRowClick = (e: React.MouseEvent, id: string, index: number) => {
    const target = e.target as HTMLElement;
    // Ignore clicks on interactive elements other than the row itself or the checkbox
    if (target.closest('button, select, input:not([type="checkbox"]), textarea')) {
      return;
    }

    if (e.shiftKey && lastSelectedIndex !== null) {
      const start = Math.min(lastSelectedIndex, index);
      const end = Math.max(lastSelectedIndex, index);
      
      const newSelection = new Set(selectedIds);
      for (let i = start; i <= end; i++) {
        newSelection.add(filteredSentences[i].req.id);
      }
      setSelectedIds(newSelection);
    } else if (e.ctrlKey || e.metaKey) {
      const newSelection = new Set(selectedIds);
      if (newSelection.has(id)) {
        newSelection.delete(id);
      } else {
        newSelection.add(id);
      }
      setSelectedIds(newSelection);
      setLastSelectedIndex(index);
    } else {
      if (target.tagName.toLowerCase() === 'input' && (target as HTMLInputElement).type === 'checkbox') {
        const newSelection = new Set(selectedIds);
        if (newSelection.has(id)) {
          newSelection.delete(id);
        } else {
          newSelection.add(id);
        }
        setSelectedIds(newSelection);
      } else {
        // Standard click - just select this row if not selected, or toggle if it's the only one
        const newSelection = new Set<string>();
        if (!selectedIds.has(id) || selectedIds.size > 1) {
            newSelection.add(id);
        }
        setSelectedIds(newSelection);
      }
      setLastSelectedIndex(index);
    }
  };

  const toggleSelection = (id: string) => {
    // Kept for fallback, though handleRowClick is primary
    const newSelection = new Set(selectedIds);
    if (newSelection.has(id)) {
      newSelection.delete(id);
    } else {
      newSelection.add(id);
    }
    setSelectedIds(newSelection);
  };


  const toggleAllSelection = (ids: string[]) => {
    if (selectedIds.size === ids.length && ids.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(ids));
    }
  };

  

  const applyBulkEdit = () => {
    if (selectedIds.size === 0) return;
    
    const newSentences = sentences.map(req => {
      if (selectedIds.has(req.id)) {
        const newWbsGroup = bulkWbs || req.wbsGroup;
        const newAssignee = bulkAssignee !== '' ? bulkAssignee : req.assignee;
        let newStatus = (bulkStatus as any) || req.status;
        
        if (!bulkStatus && newWbsGroup && newAssignee) {
          newStatus = '완료';
        }

        return {
          ...req,
          wbsGroup: newWbsGroup,
          assignee: newAssignee,
          parentId: bulkParentId || req.parentId,
          status: newStatus
        };
      }
      return req;
    });
    setSentences(renumberRequirements(newSentences));
    
    setBulkWbs('');
    setBulkAssignee('');
    setBulkParentId('');
    setBulkStatus('');
    setSelectedIds(new Set());
  };

  const handleDeleteByKeyword = () => {
    const keyword = deleteKeywordRef.current?.value || '';
    if (!keyword.trim()) return;
    if (window.confirm(`'${keyword}'가 포함된 문장을 모두 삭제하시겠습니까?`)) {
        let newSentences = sentences.filter(s => !s.text.toLowerCase().includes(keyword.toLowerCase()));
        if (newSentences.length === 0) newSentences = [{ id: 'req-' + Date.now(), text: '', wbsGroup: '', assignee: '' }];
        setSentences(renumberRequirements(newSentences));
        if (deleteKeywordRef.current) deleteKeywordRef.current.value = '';
        
        // Clean up selections
        const newSelectedIds = new Set(selectedIds);
        sentences.forEach(s => {
            if (s.text.toLowerCase().includes(keyword.toLowerCase())) {
                newSelectedIds.delete(s.id);
            }
        });
        setSelectedIds(newSelectedIds);
    }
  };

  const handleDeleteRow = (index: number) => {
    if (window.confirm('이 행을 삭제하시겠습니까?')) {
      setSentences(prev => {
        let newSentences = prev.filter((_, i) => i !== index);
        if (newSentences.length === 0) newSentences = [{ id: 'req-' + Date.now(), text: '', wbsGroup: '', assignee: '' }];
        return renumberRequirements(newSentences);
      });
      // remove from selection if exists
      const deletedId = sentences[index].id;
      if (selectedIds.has(deletedId)) {
        const newSel = new Set(selectedIds);
        newSel.delete(deletedId);
        setSelectedIds(newSel);
      }
    }
  };

  const virtuosoContext = React.useMemo(() => ({ selectedIds, handleRowClick, inheritedNos }), [selectedIds, handleRowClick, inheritedNos]);

  const filteredSentences = sentences
    .map((req, originalIndex) => ({ req, originalIndex }))
    .filter(({ req }) => {
      if (searchTerm && !req.text.toLowerCase().includes(searchTerm.toLowerCase())) return false;
      if (filterWbs && req.wbsGroup !== filterWbs) return false;
      if (filterStatus && (req.status || '대기') !== filterStatus) return false;
      if (filterType && req.contentType !== filterType) return false;
      if (filterLevel) {
        if (!req.reqId) return false;
        const level = req.reqId.split('-').length - 1;
        if (level.toString() !== filterLevel) return false;
      }
      if (filterAssignee && !req.assignee.toLowerCase().includes(filterAssignee.toLowerCase())) return false;
      return true;
    })
    .map((item, filteredIndex) => ({ ...item, filteredIndex }));

  
  const runDiagnostics = () => {
    let newSentences = [...sentences];
    let brokenCount = 0;
    for(let i=0; i<newSentences.length-1; i++) {
        const curr = newSentences[i].text.trim();
        const next = newSentences[i+1].text.trim();
        // Check if current doesn't end with typical sentence endings and next doesn't start with typical list markers
        if (!curr.match(/[.!?]$/) && !next.match(/^([0-9]+|제|[a-zA-Z가-힣]\.)/)) {
            newSentences[i].isBrokenCandidate = true;
            newSentences[i+1].isBrokenCandidate = true;
            brokenCount++;
        } else {
            newSentences[i].isBrokenCandidate = false;
        }
    }
    setSentences(newSentences);
    if (brokenCount > 0) {
      alert(`진단 완료: 문장이 비정상적으로 끊어진(마침표로 끝나지 않은) 단절 의심 구간 ${brokenCount}개가 발견되었습니다.\n\n분홍색 배경으로 표시된 블록들을 확인하고 '병합(줄바꿈)' 버튼을 이용해 자연스럽게 이어붙여주세요.`);
    } else {
      alert("진단 완료: 단절 의심 구간이 없습니다.");
    }
  };

  const analyzeHierarchyAsync = async () => {
    // Regex based hierarchy
    let newSentences = [...sentences];
    for (let i = 0; i < newSentences.length; i++) {
        const text = newSentences[i].text.trim();
        if (text.match(/^제\s*\d+\s*장/)) newSentences[i].headingLevel = 1;
        else if (text.match(/^제\s*\d+\s*절/)) newSentences[i].headingLevel = 2;
        else if (text.match(/^제\s*\d+\s*항/)) newSentences[i].headingLevel = 3;
        else if (text.match(/^[\dIVX]+\./)) newSentences[i].headingLevel = 2; // heuristic for numbers
    }
    setSentences(newSentences);
    alert("정규표현식 기반 계층 분류가 적용되었습니다.");
  };

  const handleMergeSelected = () => {
    if (selectedIds.size < 2) {
      alert("병합할 행을 2개 이상 선택해주세요.");
      return;
    }
    
    // Sort selected indices based on their order in sentences array
    const sortedIndices = Array.from(selectedIds)
      .map(id => sentences.findIndex(s => s.id === id))
      .filter(idx => idx !== -1)
      .sort((a, b) => a - b);
      
    if (sortedIndices.length < 2) return;
    
    const firstIdx = sortedIndices[0];
    let newSentences = [...sentences];
    
    const mergedText = sortedIndices.map(idx => sentences[idx].text).join(" ");
    const mergedTranslation = sortedIndices.map(idx => sentences[idx].translatedText).filter(Boolean).join(" ");
    
    newSentences[firstIdx].text = mergedText;
    newSentences[firstIdx].translatedText = mergedTranslation;
    newSentences[firstIdx].isBrokenCandidate = false;
    
    // Remove other selected indices
    const indicesToRemove = new Set(sortedIndices.slice(1));
    newSentences = newSentences.filter((_, idx) => !indicesToRemove.has(idx));
    
    setSentences(newSentences);
    setSelectedIds(new Set());
    
    // Add debug log
    setDebugLogs(prev => [...prev, { time: new Date().toLocaleTimeString(), message: `[Merge] 수동 병합 완료 (${sortedIndices.length}개 블록 -> 1개 블록)` }]);
  };

  const updateRequirement = (idx: number, field: keyof Requirement, value: any) => {
    const newSentences = [...sentences];
    newSentences[idx] = { ...newSentences[idx], [field]: value };
    
    if (field === 'assignee' || field === 'wbsGroup') {
      const current = newSentences[idx];
      if (current.assignee && current.wbsGroup) {
        current.status = '완료';
      }
    }
    
    setSentences(renumberRequirements(newSentences));
  };


  const handleIndent = useCallback((direction: 'in' | 'out') => {
    if (selectedIds.size === 0) return;
    
    setSentences(prev => {
      const newSentences = [...prev];
      const oldParent = new Map<string, string | undefined>();
      prev.forEach(r => oldParent.set(r.id, r.parentId));
      
      const newParent = new Map<string, string | undefined>();
      
      for (let i = 0; i < newSentences.length; i++) {
        const req = newSentences[i];
        if (selectedIds.has(req.id)) {
          if (req.parentId && selectedIds.has(req.parentId)) {
             newParent.set(req.id, req.parentId);
             continue;
          }
          
          if (direction === 'in') {
            let prevSibling: typeof req | undefined = undefined;
            for (let j = i - 1; j >= 0; j--) {
              if (oldParent.get(newSentences[j].id) === req.parentId) {
                prevSibling = newSentences[j];
                break;
              }
            }
            
            if (prevSibling) {
              if (selectedIds.has(prevSibling.id)) {
                newParent.set(req.id, newParent.get(prevSibling.id));
                newSentences[i] = { ...req, parentId: newParent.get(prevSibling.id) };
              } else {
                newParent.set(req.id, prevSibling.id);
                newSentences[i] = { ...req, parentId: prevSibling.id };
              }
            } else {
              newParent.set(req.id, req.parentId);
            }
          } else {
            if (req.parentId) {
              const p = prev.find(r => r.id === req.parentId);
              const targetParentId = p ? oldParent.get(p.id) : undefined;
              newParent.set(req.id, targetParentId);
              newSentences[i] = { ...req, parentId: targetParentId };
            } else {
              newParent.set(req.id, req.parentId);
            }
          }
        }
      }
      return renumberRequirements(newSentences);
    });
  }, [selectedIds]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName.toLowerCase() === 'input' || target.tagName.toLowerCase() === 'textarea' || target.tagName.toLowerCase() === 'select') {
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        toggleAllSelection(filteredSentences.map(f => f.req.id));
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        applyBulkEdit();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        handleDownload();
      } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'z')) {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (e.key === 'Tab') {
        if (selectedIds.size > 0) {
          e.preventDefault();
          handleIndent(e.shiftKey ? 'out' : 'in');
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [filteredSentences, selectedIds, bulkWbs, bulkAssignee, assignees, handleIndent, handleUndo, handleRedo]);

  const scrollToRow = (id: string) => {
    const index = filteredSentences.findIndex(f => f.req.id === id);
    if (index !== -1 && virtuosoRef.current) {
      virtuosoRef.current.scrollToIndex({ index, align: 'center', behavior: 'smooth' });
    }
  };

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processFile(e.dataTransfer.files[0]);
    }
  }, []);

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      processFile(e.target.files[0]);
    }
  };

  const handleSaveJson = async () => {
    if (sentences.length === 0) return;
    try {
      const isTauri = typeof window !== 'undefined' && (('__TAURI_INTERNALS__' in window) || ('__TAURI_IPC__' in window) || ('__TAURI__' in window));
      const exportData = {
        version: "1.0",
        sentences: sentences,
        columnOrder: columnOrder,
        colWidths: colWidths
      };
      const dataStr = JSON.stringify(exportData, null, 2);
      const now = new Date();
      const yy = String(now.getFullYear()).slice(-2);
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const dd = String(now.getDate()).padStart(2, '0');
      const hh = String(now.getHours()).padStart(2, '0');
      const min = String(now.getMinutes()).padStart(2, '0');
      const dateStr = `${yy}${mm}${dd}_${hh}${min}`;
      const baseName = fileName ? fileName.replace(/\.[^/.]+$/, "") : 'Pasted_Text';
      const defaultName = `${baseName}_data_${dateStr}.json`;
      
      if (isTauri) {
        const { save } = await import('@tauri-apps/plugin-dialog');
        const { invoke } = await import('@tauri-apps/api/core');
        const filePath = await save({
          defaultPath: defaultName,
          filters: [{ name: 'JSON', extensions: ['json'] }]
        });
        if (filePath) {
          await invoke('save_text_file_direct', { path: filePath, data: dataStr });
        }
      } else {
        const blob = new Blob([dataStr], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = defaultName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      console.error(err);
      setError('JSON 파일 저장 중 오류가 발생했습니다.');
    }
  };

  const handleLoadJson = async () => {
    try {
      const isTauri = typeof window !== 'undefined' && (('__TAURI_INTERNALS__' in window) || ('__TAURI_IPC__' in window) || ('__TAURI__' in window));
      if (isTauri) {
        const { open } = await import('@tauri-apps/plugin-dialog');
        const { invoke } = await import('@tauri-apps/api/core');
        const selected = await open({
          multiple: false,
          filters: [{ name: 'JSON', extensions: ['json'] }]
        });
        if (selected) {
          const filePath = Array.isArray(selected) ? selected[0] : selected;
          const content = await invoke('read_text_file_direct', { path: filePath }) as string;
          const parsed = JSON.parse(content);
          if (Array.isArray(parsed)) {
            setSentences(parsed);
          } else {
            setSentences(parsed.sentences || []);
            if (parsed.columnOrder) {
              const loadedCols = parsed.columnOrder;
              if (!loadedCols.includes('serialNumber')) {
                const senIdx = loadedCols.indexOf('sentence');
                if (senIdx !== -1) {
                  loadedCols.splice(senIdx, 0, 'serialNumber');
                } else {
                  loadedCols.push('serialNumber');
                }
              }
              setColumnOrder(loadedCols);
            }
            if (parsed.colWidths) setColWidths(parsed.colWidths);
          }
          setFileName(filePath.split(/[\\/]/).pop() || 'Loaded_Data.json');
          setShowInputArea(false);
        }
      } else {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json,application/json';
        input.onchange = (e) => {
          const file = (e.target as HTMLInputElement).files?.[0];
          if (file) {
            const reader = new FileReader();
            reader.onload = (ev) => {
              try {
                const parsed = JSON.parse(ev.target?.result as string);
                if (Array.isArray(parsed)) {
                  setSentences(parsed);
                } else {
                  setSentences(parsed.sentences || []);
                  if (parsed.columnOrder) {
              const loadedCols = parsed.columnOrder;
              if (!loadedCols.includes('serialNumber')) {
                const senIdx = loadedCols.indexOf('sentence');
                if (senIdx !== -1) {
                  loadedCols.splice(senIdx, 0, 'serialNumber');
                } else {
                  loadedCols.push('serialNumber');
                }
              }
              setColumnOrder(loadedCols);
            }
                  if (parsed.colWidths) setColWidths(parsed.colWidths);
                }
                setFileName(file.name);
                setShowInputArea(false);
              } catch (err) {
                console.error(err);
                setError('JSON 파싱 오류가 발생했습니다.');
              }
            };
            reader.readAsText(file);
          }
        };
        input.click();
      }
    } catch (err) {
      console.error(err);
      setError('불러오기 중 오류가 발생했습니다.');
    }
  };

  const handleDownload = async () => {
    if (sentences.length === 0) return;
    const baseName = fileName ? fileName.replace(/\.[^/.]+$/, "") : 'extracted';
    try {
      await exportSentencesToExcel(sentences, columnOrder, colWidths, `${baseName}_sentences.xlsx`);
    } catch (err: any) {
      setError(`엑셀 파일 저장 중 오류가 발생했습니다: ${err?.message || err}`);
      console.error(err);
    }
  };

  const handleDownloadApp = async () => {
    try {
      setIsExporting(true);
      const isTauri = typeof window !== 'undefined' && (('__TAURI_INTERNALS__' in window) || ('__TAURI_IPC__' in window) || ('__TAURI__' in window));
      if (isTauri) {
        let htmlText = "";
        try {
          const res = await fetch(window.location.href);
          htmlText = await res.text();
        } catch {
          htmlText = "<!DOCTYPE html>\n" + document.documentElement.outerHTML;
        }
        if (htmlText.length < 50000) {
          try {
            const devPdfRes = await fetch('/api/download-pdf-html');
            if (devPdfRes.ok) {
              htmlText = await devPdfRes.text();
            }
          } catch {}
        }
        const { save, message } = await import("@tauri-apps/plugin-dialog");
        const { invoke } = await import("@tauri-apps/api/core");
        const filePath = await save({
          filters: [{ name: "HTML Document", extensions: ["html"] }],
          defaultPath: `pdf.html`,
        });
        if (filePath) {
          try {
            await invoke("save_text_file_direct", { path: filePath, data: htmlText });
          } catch {
            const { writeTextFile } = await import("@tauri-apps/plugin-fs");
            await writeTextFile(filePath, htmlText);
          }
          await message("PDF 분석기 HTML 파일이 성공적으로 저장되었습니다.", {
            title: "내보내기 완료",
            kind: "info",
          });
        }
        return;
      }

      const response = await fetch('/api/download-pdf-html');
      if (!response.ok) throw new Error('Network response was not ok');
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pdf.html`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Failed to download app:', err);
      setError('앱 내보내기에 실패했습니다.');
    } finally {
      setIsExporting(false);
    }
  };

  const startChunkProcessing = async (instruction: string) => {
    setShowStructureLevelModal(false);
    setShowInputArea(false);
    
    if (!pdfInfo) return;
    
    setIsChunkProcessing(true);
    chunkProcessCancelRef.current = false;
    
    const startPage = parseInt(startPageInput, 10);
    const totalPages = pdfInfo.numPages;
    const CHUNK_SIZE = maxChunkSize;
    
    const backupSentences = [...sentences];
    
    try {
      const isTauri = typeof window !== 'undefined' && (('__TAURI_INTERNALS__' in window) || ('__TAURI_IPC__' in window) || ('__TAURI__' in window));
      let invoke: any = null;
      if (isTauri) {
        const tauriApi = await import('@tauri-apps/api/core');
        invoke = tauriApi.invoke;
      }
      
      if (!isAppendMode) {
        setSentences([]);
      }
      
      setProcessingProgress({ current: startPage, total: totalPages });
      
      // Prepare all chunks
      const chunks = [];
      for (let p = startPage; p <= totalPages; p += CHUNK_SIZE) {
        const endPage = Math.min(p + CHUNK_SIZE - 1, totalPages);
        chunks.push({ p, endPage });
      }
      
      // Process chunks concurrently (max 4)
      const MAX_CONCURRENT = maxConcurrent;
      let activePromises = new Set();
      const results = [];
      
      const arrayBuffer = await pdfInfo.file.arrayBuffer();
      
      for (const chunk of chunks) {
        if (chunkProcessCancelRef.current) break;
        
        // Wait if we reached the max concurrency
        if (activePromises.size >= MAX_CONCURRENT) {
          await Promise.race(activePromises);
        }
        
        const promise = (async () => {
          try {
            const chunkText = await extractTextFromPageRange(arrayBuffer.slice(0), chunk.p, chunk.endPage);
            let newReqs = [];
            
            if (isTauri && invoke) {
              const resultStr = await invoke('process_pdf_chunk', {
                text: chunkText,
                level: instruction,
                model: ollamaModel
              });
              const parsed = JSON.parse(resultStr);
              if (Array.isArray(parsed?.data)) {
                 newReqs = parsed.data.map((item: any) => ({
                  id: `req-${Math.random().toString(36).substr(2, 9)}-${Date.now()}`,
                  text: item.text || item.title || '',
                  wbsGroup: '',
                  assignee: '',
                  headingLevel: item.headingLevel || 0
                }));
              }
            } else {
               const extracted = splitIntoSentences(chunkText);
               newReqs = extracted.map((s: string) => ({ id: `req-${Math.random().toString(36).substr(2, 9)}-${Date.now()}`, text: s, wbsGroup: '', assignee: '', headingLevel: 0 }));
            }
            
            results.push({ p: chunk.p, reqs: newReqs });
            
            // Update progress
            setProcessingProgress(prev => {
                const newCurrent = Math.min((prev?.current || 0) + CHUNK_SIZE, totalPages);
                return { current: newCurrent, total: totalPages };
            });
            
          } catch (err) {
            console.error('Chunk fail:', err);
            throw err;
          }
        })();
        
        activePromises.add(promise);
        promise.then(() => activePromises.delete(promise)).catch(() => activePromises.delete(promise));
      }
      
      // Wait for remaining tasks
      await Promise.all(activePromises);
      
      // Sort results back into correct page order and append
      results.sort((a, b) => a.p - b.p);
      const allNewReqs = results.flatMap(r => r.reqs);
      
      if (allNewReqs.length > 0) {
        setSentences(prev => renumberRequirements([...prev, ...allNewReqs]));
      }
      
    } catch (err: any) {
      console.error(err);
      let errorReason = err.message || (typeof err === 'string' ? err : '알 수 없는 오류');
      
      if (errorReason.includes('fetch failed') || errorReason.includes('Failed to fetch') || errorReason.includes('연결 거부')) {
          errorReason = '로컬 LLM 서버(LM Studio 등)와 연결할 수 없습니다.\n- 해결: 서버가 켜져 있는지, 포트(1234)가 열려 있는지 확인하세요.';
      } else if (errorReason.includes('choices 필드가 없습니다')) {
          errorReason = 'LLM이 유효한 응답을 생성하지 못했습니다.\n- 사유: LLM 모델 미로드 상태이거나 메모리 초과로 백그라운드에서 비정상 종료되었을 수 있습니다.';
      } else if (errorReason.includes('LLM이 빈 텍스트(Empty Response)를 반환했습니다')) {
          errorReason = 'LLM이 빈 텍스트(Empty Response)를 반환했습니다.\n- 사유: 모델이 작아 프롬프트를 이해하지 못했거나, 컨텍스트 길이 초과(Context Overflow), 또는 잘못된 포맷의 모델일 수 있습니다.';
      }
      
      alert(`[문서 분할 분석 실패]\n작업 중 오류가 발생하여 취소되었습니다.\n\n구체적 사유: ${errorReason}`);
      
      setSentences(backupSentences);
      setShowInputArea(true);
    } finally {
      setIsChunkProcessing(false);
      setProcessingProgress(null);
    }
  };

  return (
    <div data-ui-v2="pdf-processor" className="min-h-screen w-full flex flex-col p-4 md:p-8 overflow-y-auto bg-[var(--surface-canvas)] text-[var(--fg-primary)]">
      {previewItem && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[rgba(15,23,42,0.60)] backdrop-blur-sm p-4">
          <div className="bg-brand-surface border border-brand-outline-variant/60 rounded-xl shadow-2xl flex flex-col max-w-[92vw] max-h-[92vh] overflow-hidden w-full">
            <div className="flex flex-wrap items-center justify-between px-6 py-4 border-b border-brand-outline-variant/40 gap-3 bg-brand-surface-high/30 shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent)]">
                  {previewItem.type === 'image' ? <FileText className="w-5 h-5" /> : <Table className="w-5 h-5" />}
                </div>
                <div>
                  <h3 className="font-semibold text-lg text-brand-on-surface flex items-center gap-2">
                    {previewItem.type === 'image' ? '그림 미리보기' : '표(Table) 미리보기'}
                    {previewItem.title && <span className="text-xs text-brand-on-surface-variant font-normal">({previewItem.title})</span>}
                  </h3>
                </div>
              </div>

              {previewItem.type === 'table' && (
                <div className="flex items-center gap-2">
                  {/* View Tabs */}
                  <div className="flex items-center bg-brand-surface-low p-1 rounded-lg border border-brand-outline-variant/60">
                    <button
                      type="button"
                      onClick={() => setPreviewTab('raw')}
                      className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                        previewTab === 'raw'
                          ? 'bg-brand-primary text-accent-on shadow-xs'
                          : 'text-brand-on-surface-variant hover:text-brand-on-surface'
                      }`}
                    >
                      원문 (English)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewTab('translated')}
                      className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                        previewTab === 'translated'
                          ? 'bg-[var(--accent)] text-[var(--fg-primary)] shadow-xs'
                          : 'text-brand-on-surface-variant hover:text-brand-on-surface'
                      }`}
                    >
                      번역문 (한국어)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewTab('bilingual')}
                      className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                        previewTab === 'bilingual'
                          ? 'bg-[var(--status-success-fg)] text-[var(--fg-primary)] shadow-xs'
                          : 'text-brand-on-surface-variant hover:text-brand-on-surface'
                      }`}
                    >
                      양방향 대조 뷰
                    </button>
                  </div>

                  {/* Actions */}
                  {previewItem.reqItem && (
                    <>
                      <button
                        type="button"
                        disabled={isTranslatingPreviewTable}
                        onClick={() => previewItem.reqItem && handleTranslateSingleTable(previewItem.reqItem)}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-[var(--accent-soft)] hover:opacity-90 text-[var(--accent)] border border-[var(--accent)] rounded-lg text-xs font-semibold cursor-pointer transition-colors disabled:opacity-50"
                      >
                        {isTranslatingPreviewTable ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
                        )}
                        {previewItem.translatedData ? '표 재번역' : '표 번역 실행'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (previewItem.reqItem) {
                            setFlattenModalItem(previewItem.reqItem);
                            setPreviewItem(null);
                          }
                        }}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-[var(--accent-soft)] hover:opacity-90 text-[var(--accent)] border border-[var(--accent)] rounded-lg text-xs font-semibold cursor-pointer transition-colors"
                      >
                        <Layers className="w-3.5 h-3.5 text-[var(--accent)]" />
                        단문화 마법사
                      </button>
                    </>
                  )}
                </div>
              )}

              <button onClick={() => setPreviewItem(null)} className="p-2 text-brand-outline hover:text-brand-on-surface hover:bg-brand-surface-high rounded-full transition-colors cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-auto custom-scrollbar flex-1 flex flex-col bg-brand-surface-lowest">
              {previewItem.type === 'image' ? (
                previewImageUrl ? (
                  <div className="flex-1 flex items-center justify-center">
                    <img src={previewImageUrl} alt="Preview" className="max-w-full max-h-full object-contain rounded shadow" />
                  </div>
                ) : (
                  <div className="flex items-center justify-center text-brand-outline h-32">이미지를 불러오는 중입니다...</div>
                )
              ) : (
                <div className="w-full flex flex-col gap-4">
                  {/* Summary Banner */}
                  {previewItem.summary && (
                    <div className="px-4 py-2.5 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent)] text-xs flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-[var(--accent)] shrink-0" />
                      <span className="font-bold text-brand-on-surface shrink-0">표 1줄 요약:</span>
                      <span className="text-brand-on-surface-variant font-medium">{previewItem.summary}</span>
                    </div>
                  )}

                  {/* Table Viewer according to tab */}
                  {previewTab === 'raw' && (
                    <div className="w-full overflow-x-auto rounded border-2 border-brand-outline shadow-sm bg-brand-surface">
                      <table className="w-full text-sm text-left border-collapse" style={{ tableLayout: 'fixed', wordBreak: 'keep-all' }}>
                        <tbody>
                          {renderTableWithSpans(previewItem.data)}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {previewTab === 'translated' && (
                    previewItem.translatedData && previewItem.translatedData.length > 0 ? (
                      <div className="w-full overflow-x-auto rounded border-2 border-brand-outline shadow-sm bg-brand-surface">
                        <table className="w-full text-sm text-left border-collapse" style={{ tableLayout: 'fixed', wordBreak: 'keep-all' }}>
                          <tbody>
                            {renderTableWithSpans(previewItem.translatedData)}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="p-12 flex flex-col items-center justify-center text-center gap-3 border-2 border-dashed border-brand-outline rounded-xl bg-brand-surface/40">
                        <AlertCircle className="w-8 h-8 text-[var(--accent)]" />
                        <p className="text-sm font-semibold text-brand-on-surface">아직 한국어로 번역되지 않았습니다.</p>
                        <p className="text-xs text-brand-on-surface-variant max-w-md">
                          [표 번역 실행] 버튼을 클릭하면 AI/오프라인 번역 파이프라인을 통해 모든 셀을 한국어로 번역하고 1줄 핵심 요약을 생성합니다.
                        </p>
                        {previewItem.reqItem && (
                          <button
                            type="button"
                            disabled={isTranslatingPreviewTable}
                            onClick={() => previewItem.reqItem && handleTranslateSingleTable(previewItem.reqItem)}
                            className="mt-2 flex items-center gap-2 px-4 py-2 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--fg-primary)] rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                          >
                            {isTranslatingPreviewTable ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                            지금 표 번역 실행
                          </button>
                        )}
                      </div>
                    )
                  )}

                  {previewTab === 'bilingual' && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 w-full">
                      {/* Left: Original */}
                      <div className="flex flex-col gap-2">
                        <div className="px-3 py-1.5 rounded-t-lg bg-brand-surface-high font-bold text-xs text-brand-on-surface flex items-center justify-between border-t border-x border-brand-outline">
                          <span>[원문] English Table</span>
                          <span className="type-caption text-brand-on-surface-variant font-normal">Original</span>
                        </div>
                        <div className="overflow-x-auto rounded-b-lg border-2 border-brand-outline shadow-sm bg-brand-surface">
                          <table className="w-full text-xs text-left border-collapse" style={{ tableLayout: 'fixed', wordBreak: 'keep-all' }}>
                            <tbody>
                              {renderTableWithSpans(previewItem.data)}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      {/* Right: Translated */}
                      <div className="flex flex-col gap-2">
                        <div className="px-3 py-1.5 rounded-t-lg bg-[var(--accent-soft)] font-bold text-xs text-[var(--accent)] flex items-center justify-between border-t border-x border-[var(--accent)]">
                          <span>[번역문] 한국어 표</span>
                          <span className="type-caption text-[var(--accent)] font-normal">Translated</span>
                        </div>
                        <div className="overflow-x-auto rounded-b-lg border-2 border-[var(--accent)] shadow-sm bg-brand-surface">
                          {previewItem.translatedData ? (
                            <table className="w-full text-xs text-left border-collapse" style={{ tableLayout: 'fixed', wordBreak: 'keep-all' }}>
                              <tbody>
                                {renderTableWithSpans(previewItem.translatedData)}
                              </tbody>
                            </table>
                          ) : (
                            <div className="p-8 text-center text-xs text-brand-on-surface-variant flex flex-col items-center gap-2">
                              <span>번역 데이터가 없습니다.</span>
                              {previewItem.reqItem && (
                                <button
                                  type="button"
                                  onClick={() => previewItem.reqItem && handleTranslateSingleTable(previewItem.reqItem)}
                                  className="text-xs text-[var(--accent)] hover:underline cursor-pointer"
                                >
                                  지금 번역 실행
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {flattenModalItem && (
        <TableFlattenModal
          item={flattenModalItem}
          isOpen={!!flattenModalItem}
          onClose={() => setFlattenModalItem(null)}
          onFlatten={handleFlattenApply}
        />
      )}
      {showGlossary ? (
        <GlossaryManager onClose={() => setShowGlossary(false)} glossary={glossary} saveGlossary={saveGlossary} />
      ) : (
      <>
      <div className="w-full mx-auto flex flex-col flex-grow">
        
        {/* Header Section */}
        <header className="flex justify-between items-center mb-8 pb-4 border-b border-brand-outline-variant flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-brand-primary rounded-lg flex items-center justify-center">
              <FileText className="w-6 h-6 text-[var(--fg-primary)]" />
            </div>
            <h1 className="text-xl font-semibold tracking-tight text-brand-on-surface">
              PDF<span className="text-brand-primary">SPLIT</span>
            </h1>
          </div>
          <nav className="flex gap-4 items-center">
            <label className="flex items-center gap-2 text-xs font-medium text-brand-on-surface cursor-pointer">
              <input
                type="checkbox"
                checked={isDebugMode}
                onChange={(e) => setIsDebugMode(e.target.checked)}
                className="w-4 h-4 rounded border-brand-outline text-brand-primary focus:ring-brand-primary"
              />
              디버그 모드
            </label>
            
            {ollamaStatus === 'online' && (
              <select
                value={ollamaModel || (availableModels[0] || '')}
                onChange={(e) => setOllamaModel(e.target.value)}
                className="px-2 py-1 text-xs border border-brand-outline-variant rounded bg-brand-surface text-brand-on-surface font-medium"
                title="로컬 LLM 모델 선택 (LM Studio / Ollama)"
              >
                {availableModels.length > 0 ? (
                  availableModels.map(m => <option key={m} value={m}>{m}</option>)
                ) : (
                  <option value={ollamaModel || 'default'}>{ollamaModel || '기본 모델'}</option>
                )}
              </select>
            )}

            <div className="flex items-center gap-2 px-3 py-1.5 border border-brand-outline-variant rounded-md bg-brand-surface group" title="로컬 LLM 번역 모델 연결 상태" onMouseEnter={(e) => { const el = document.getElementById('ollama-debug-tooltip'); if(el) el.classList.remove('hidden'); }} onMouseLeave={(e) => { const el = document.getElementById('ollama-debug-tooltip'); if(el) el.classList.add('hidden'); }}>
              <span className="relative flex h-2.5 w-2.5">
                {ollamaStatus === 'online' && (
                  <>
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[var(--status-success-fg)] opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[var(--status-success-fg)]"></span>
                  </>
                )}
                {ollamaStatus === 'offline' && <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[var(--status-danger-fg)]"></span>}
                {ollamaStatus === 'checking' && <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[var(--status-warning-fg)]"></span>}
                {ollamaStatus === 'web' && <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[var(--accent)]"></span>}
              </span>
              <span className="text-xs font-medium text-brand-on-surface">
                {ollamaStatus === 'online' ? '로컬 LLM 연결됨' : ollamaStatus === 'offline' ? '로컬 LLM 오프라인' : ollamaStatus === 'checking' ? '로컬 LLM 확인 중' : '웹 미리보기 모드'}
              </span>
            </div>
            {ollamaDebug && (
              <div className="absolute top-16 right-4 z-50 p-2 type-caption bg-[rgba(15,23,42,0.80)] text-accent-on rounded max-w-xs break-all hidden group-hover:block" id="ollama-debug-tooltip">
                [디버그] {ollamaDebug}
              </div>
            )}
            <button
              onClick={() => setShowGlossary(true)}
              className="flex items-center gap-2 px-3 py-1.5 bg-brand-surface border border-brand-outline-variant rounded-md font-medium text-xs text-brand-on-surface hover:bg-brand-surface-high transition-colors"
            >
              <Users className="w-4 h-4 text-brand-primary" />
              용어 사전 관리
            </button>
            <button 
              onClick={() => setShowDashboard(!showDashboard)}

              className="flex items-center gap-2 px-3 py-1.5 bg-brand-surface border border-brand-outline-variant rounded-md font-medium text-xs text-brand-on-surface hover:bg-brand-surface-high transition-colors"
            >
              {showDashboard ? <PieChartIcon className="w-4 h-4 text-brand-on-surface-variant" /> : <BarChartIcon className="w-4 h-4 text-brand-primary" />}
              대시보드 {showDashboard ? '숨기기' : '보기'}
            </button>
            <div className="px-3 py-1.5 bg-brand-surface border border-brand-outline-variant rounded-md font-medium text-xs text-brand-on-surface-variant tracking-wider">문장 추출기</div>
          </nav>
        </header>

        {/* Debug Panel */}
        {isDebugMode && (
          <section className="mb-6 bg-brand-surface-highest border border-brand-outline text-brand-on-surface p-4 rounded-xl font-mono text-xs shadow-inner flex flex-col md:flex-row gap-4 h-96">
            <div className="flex-1 flex flex-col border-r border-brand-outline-variant pr-4">
              <div className="flex justify-between items-center mb-2 border-b border-brand-outline-variant pb-2">
                <span className="font-bold">🛠️ 디버그 패널 (States & Stats)</span>
                <button onClick={() => setIsDebugMode(false)} className="text-brand-on-surface-variant hover:text-brand-primary">닫기</button>
              </div>
              <div className="grid grid-cols-2 gap-4 flex-1 overflow-auto">
                <div>
                  <p><strong>Python Env Status:</strong> {pythonEnvStatus}</p>
                  <p><strong>Ollama Status:</strong> {ollamaStatus}</p>
                  <p><strong>Ollama Model:</strong> {ollamaModel}</p>
                  <p><strong>System Memory:</strong> {systemMemory ? `${(systemMemory / 1024 / 1024 / 1024).toFixed(2)} GB Free` : 'N/A'}</p>
                  <div className="mt-4 border-t border-brand-outline-variant pt-2">
                    <p><strong>[App States]</strong></p>
                    <p className="text-brand-on-surface-variant type-caption mb-1">※ false인 경우 작업이 완료(유휴 상태)됨을 의미합니다.</p>
                    <p><strong>isProcessing:</strong> <span className={isProcessing ? "text-brand-tertiary" : ""}>{String(isProcessing)}</span></p>
                    <p><strong>isChunkProcessing:</strong> <span className={isChunkProcessing ? "text-brand-tertiary" : ""}>{String(isChunkProcessing)}</span></p>
                  </div>
                </div>
                <div>
                  <p><strong>Total Output Rows:</strong> {sentences.length}</p>
                  {processingProgress && (
                    <p><strong>Progress:</strong> {processingProgress.current} %</p>
                  )}
                  {totalTokensUsed > 0 && <p><strong>Tokens Used:</strong> {totalTokensUsed}</p>}
                  
                  {pipelineStats && (
                    <div className="mt-4 border-t border-brand-outline-variant pt-2">
                      <p><strong>[Pipeline Stats]</strong></p>
                                            <p><strong>Rule-based Blocks:</strong> {pipelineStats.rule_parsed_blocks}</p>
                      <p><strong>LLM Refined Blocks:</strong> {pipelineStats.llm_refined_blocks}</p>
                      <p><strong>Tables Found:</strong> {pipelineStats.tables_found}</p>
                      <p><strong>Images Found:</strong> {pipelineStats.images_found}</p>
                      {pipelineStats.match_rate !== undefined && (
                        <div className={`mt-2 p-2 rounded text-sm font-semibold ${pipelineStats.match_rate >= 95 ? 'bg-[var(--status-success-soft-bg)] text-[var(--status-success-fg)]' : 'bg-[var(--status-warning-soft-bg)] text-[var(--status-warning-fg)]'}`}>
                          데이터 추출 정합성 (Match Rate): {pipelineStats.match_rate}%
                          <p className="text-xs font-normal opacity-80 mt-1">문서 정합성(Match Rate)은 원본 PDF의 전체 텍스트 글자 수 대비 최종 추출된 텍스트들의 글자 수 비율입니다. 머리말/꼬리말 등 제외된 영역이 많을수록 수치가 낮아질 수 있으며, 일반적으로 90% 이상이면 본문이 누락 없이 잘 추출된 것으로 판단합니다.</p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
            <div className="flex-1 flex flex-col">
              <div className="font-bold mb-2 pb-2 border-b border-brand-outline-variant">
                📜 파이프라인 실시간 로그 (Python & LLM)
              </div>
              <div className="flex-1 overflow-auto bg-[rgba(15,23,42,0.05)] rounded p-2 type-caption leading-relaxed font-mono">
                {debugLogs.length === 0 ? (
                  <div className="opacity-50 text-center py-4">로그가 없습니다. PDF 분석을 시작해주세요.</div>
                ) : (
                  debugLogs.map((log, idx) => (
                    <div key={idx} className="mb-1">
                      <span className="opacity-50">[{log.time}]</span>{' '}
                      <span className={log.message.includes('[LLM]') ? 'text-brand-tertiary font-semibold' : 'text-brand-primary'}>
                        {log.message}
                      </span>
                    </div>
                  ))
                )}
                <div id="debug-log-end"></div>
              </div>
            </div>
          </section>
        )}

        {/* Stats Dashboard */}
        {!isProcessing && sentences.length > 0 && stats && showDashboard && (
          <section className="mb-6 grid grid-cols-1 md:grid-cols-3 gap-4 animate-fade-slide-up">
            <div className="bg-brand-surface border border-brand-outline-variant p-4 rounded-xl flex items-center gap-4">
              <div className="w-10 h-10 rounded-full bg-brand-primary/10 flex items-center justify-center flex-shrink-0 border border-brand-primary/20">
                <Hash className="w-5 h-5 text-brand-primary" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-brand-on-surface-variant tracking-wider">Total Words</p>
                <p className="text-xl font-bold text-brand-on-surface mt-0.5 tabular-nums">{stats.wordCount.toLocaleString()}</p>
              </div>
            </div>
            
            <div className="bg-brand-surface border border-brand-outline-variant p-4 rounded-xl flex items-center gap-4">
              <div className="w-10 h-10 rounded-full bg-brand-success/10 flex items-center justify-center flex-shrink-0 border border-brand-success/20">
                <Maximize2 className="w-5 h-5 text-brand-success" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold uppercase text-brand-on-surface-variant tracking-wider">Longest Sentence</p>
                <div className="flex items-end gap-2 mt-0.5">
                  <p className="text-xl font-bold text-brand-on-surface tabular-nums">{stats.longestSentence.length.toLocaleString()}</p>
                  <span className="text-xs text-brand-on-surface-variant mb-1">chars</span>
                </div>
              </div>
            </div>
            
            <div className="bg-brand-surface border border-brand-outline-variant p-4 rounded-xl flex items-center gap-4">
              <div className="w-10 h-10 rounded-full bg-brand-primary/10 flex items-center justify-center flex-shrink-0 border border-brand-primary/20">
                <Minimize2 className="w-5 h-5 text-brand-primary" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold uppercase text-brand-on-surface-variant tracking-wider">Shortest Sentence</p>
                <div className="flex items-end gap-2 mt-0.5">
                  <p className="text-xl font-bold text-brand-on-surface tabular-nums">{stats.shortestSentence.length.toLocaleString()}</p>
                  <span className="text-xs text-brand-on-surface-variant mb-1">chars</span>
                </div>
              </div>
            </div>
          </section>
        )}
        
        {/* Coverage Chart */}
        {!isProcessing && sentences.length > 0 && showDashboard && (
          <section className="mb-6 grid grid-cols-1 lg:grid-cols-2 gap-6 animate-fade-slide-up">
            <div className="bg-brand-surface border border-brand-outline-variant p-5 rounded-xl flex flex-col">
              <h3 className="text-sm font-semibold text-brand-on-surface mb-4 flex items-center gap-2">
                <BarChartIcon className="w-4 h-4 text-brand-primary" />
                WBS별 요구사항 커버리지 (완료율)
              </h3>
              <div className="h-64 w-full">
                {(() => {
                  const coverageData = WBS_GROUPS.map(group => {
                    const reqsInGroup = sentences.filter(s => s.wbsGroup === group);
                    const total = reqsInGroup.length;
                    const completed = reqsInGroup.filter(s => s.status === '완료').length;
                    const inProgress = reqsInGroup.filter(s => s.status === '진행중').length;
                    const pending = reqsInGroup.filter(s => !s.status || s.status === '대기').length;
                    return {
                      name: group,
                      total,
                      '완료': completed,
                      '진행중': inProgress,
                      '대기': pending,
                      completionRate: total === 0 ? 0 : Math.round((completed / total) * 100)
                    };
                  }).filter(d => d.total > 0);

                  if (coverageData.length === 0) {
                    return <div className="h-full flex items-center justify-center text-sm text-brand-on-surface-variant">분류된 요구사항이 없습니다.</div>;
                  }

                  return (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={coverageData} margin={{ top: 5, right: 30, left: 0, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--sys-brand-outline-variant)" vertical={false} />
                        <XAxis dataKey="name" stroke="var(--sys-brand-on-surface-variant)" fontSize={12} tickLine={false} axisLine={false} />
                        <YAxis stroke="var(--sys-brand-on-surface-variant)" fontSize={12} tickLine={false} axisLine={false} />
                        <Tooltip 
                          contentStyle={{ backgroundColor: 'var(--sys-brand-surface-highest)', borderColor: 'var(--sys-brand-outline)', borderRadius: '8px', color: 'var(--sys-brand-on-surface)' }}
                          itemStyle={{ fontSize: '12px' }}
                        />
                        <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }} />
                        <Bar dataKey="대기" stackId="a" fill="var(--sys-brand-on-surface-variant)" radius={[0, 0, 4, 4]} />
                        <Bar dataKey="진행중" stackId="a" fill="var(--sys-brand-primary)" />
                        <Bar dataKey="완료" stackId="a" fill="var(--sys-brand-success)" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  );
                })()}
              </div>
            </div>
            
            <div className="bg-brand-surface border border-brand-outline-variant p-5 rounded-xl flex flex-col">
              <h3 className="text-sm font-semibold text-brand-on-surface mb-4 flex items-center gap-2">
                <PieChartIcon className="w-4 h-4 text-brand-primary" />
                전체 진행 상태
              </h3>
              <div className="h-64 w-full">
                {(() => {
                  const total = sentences.length;
                  const completed = sentences.filter(s => s.status === '완료').length;
                  const inProgress = sentences.filter(s => s.status === '진행중').length;
                  const pending = sentences.filter(s => !s.status || s.status === '대기').length;
                  
                  const pieData = [
                    { name: '대기', value: pending, color: 'var(--sys-brand-on-surface-variant)' },
                    { name: '진행중', value: inProgress, color: 'var(--sys-brand-primary)' },
                    { name: '완료', value: completed, color: 'var(--sys-brand-success)' }
                  ].filter(d => d.value > 0);

                  if (pieData.length === 0) return null;

                  return (
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={pieData}
                          cx="50%"
                          cy="50%"
                          innerRadius={60}
                          outerRadius={80}
                          paddingAngle={5}
                          dataKey="value"
                        >
                          {pieData.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip 
                          contentStyle={{ backgroundColor: 'var(--sys-brand-surface-highest)', borderColor: 'var(--sys-brand-outline)', borderRadius: '8px', color: 'var(--sys-brand-on-surface)' }}
                          itemStyle={{ fontSize: '12px', color: 'var(--fg-primary)' }}
                        />
                        <Legend wrapperStyle={{ fontSize: '12px' }} />
                      </PieChart>
                    </ResponsiveContainer>
                  );
                })()}
              </div>
            </div>
          </section>
        )}

        {/* Main Content */}
        <div className="flex-grow flex flex-col md:flex-row gap-6 min-h-0">
          <main className="flex-1 grid grid-cols-12 gap-6 items-start min-h-0">
          
          {/* Input Area */}
          {showInputArea && (
            <section 
              className={`relative ${sentences.length > 0 && !isProcessing ? 'col-span-12 lg:col-span-4 xl:col-span-3' : 'col-span-12 lg:col-start-4 lg:col-span-6'} bg-brand-surface border border-brand-outline-variant rounded-xl flex flex-col p-5 group transition-colors`}
            >
              {sentences.length > 0 && (
                <button 
                  onClick={() => setShowInputArea(false)}
                  className="absolute top-2 right-2 p-1.5 text-brand-on-surface-variant hover:bg-brand-surface-high hover:text-brand-on-surface rounded transition-colors"
                  title="닫기"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <div className="flex gap-1 mb-5 bg-brand-surface-high p-1 rounded-lg border border-brand-outline-variant">
              <button 
                onClick={() => setActiveTab('pdf')}
                className={`flex-1 flex items-center justify-center gap-2 py-2 text-sm font-medium rounded-md transition-colors ${activeTab === 'pdf' ? 'bg-brand-surface text-brand-on-surface shadow-sm border border-brand-outline' : 'text-brand-on-surface-variant hover:text-brand-on-surface'}`}
              >
                <FileText className="w-4 h-4" />
                일반 PDF 업로드
              </button>
              <button 
                onClick={() => setActiveTab('drm')}
                className={`flex-1 flex items-center justify-center gap-2 py-2 text-sm font-medium rounded-md transition-colors ${activeTab === 'drm' ? 'bg-brand-surface text-brand-on-surface shadow-sm border border-brand-outline' : 'text-brand-on-surface-variant hover:text-brand-on-surface'}`}
              >
                <Zap className="w-4 h-4" />
                DRM 문서 자동 분석
              </button>
              
              <button 
                onClick={() => setActiveTab('text')}
                className={`flex-1 flex items-center justify-center gap-2 py-2 text-sm font-medium rounded-md transition-colors ${activeTab === 'text' ? 'bg-brand-surface text-brand-on-surface shadow-sm border border-brand-outline' : 'text-brand-on-surface-variant hover:text-brand-on-surface'}`}
              >
                <Code className="w-4 h-4" />
                텍스트 붙여넣기
              </button>
            </div>

            
            {pythonEnvStatus === 'error' && (
              <div className="mb-4 p-3 bg-[var(--status-danger-soft-bg)] border border-[var(--status-danger-border)] rounded-md text-[var(--status-danger-fg)] flex items-center gap-2 text-sm">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>[파이썬 환경 오류] {pythonEnvMessage}</span>
              </div>
            )}
            {pythonEnvStatus === 'ok' && activeTab === 'pdf' && (
              <div className="mb-4 p-2 bg-[var(--status-success-soft-bg)] border border-[var(--status-success-border)] rounded-md text-[var(--status-success-fg)] flex items-center gap-2 text-xs">
                <Check className="w-3 h-3 flex-shrink-0" />
                <span>파이썬 기반 고급 PDF 파서가 활성화되었습니다. (로컬 LLM 연동 대기 중)</span>
              </div>
            )}

            {activeTab === 'pdf' && (
              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={(e) => { e.preventDefault(); e.stopPropagation(); initiatePdfUpload(); }}
                onClick={initiatePdfUpload}
                className={`flex-1 flex flex-col items-center justify-center p-8 border border-dashed rounded-lg cursor-pointer transition-colors ${isDragging ? 'bg-brand-surface-high border-brand-primary' : 'bg-transparent border-brand-outline hover:border-brand-primary hover:bg-brand-surface-high'}`}
              >
                <input 
                  type="file" 
                  ref={fileInputRef}
                  onChange={handleFileInput}
                  accept=".pdf,application/pdf" 
                  className="hidden" 
                />
                
                <div className={`w-16 h-16 rounded-full flex items-center justify-center mb-4 transition-colors ${isDragging ? 'bg-brand-primary/20' : 'bg-brand-surface-highest'}`}>
                  <Upload className={`w-8 h-8 ${isDragging ? 'text-brand-primary' : 'text-brand-on-surface-variant'}`} />
                </div>
                <h2 className="text-base font-medium mb-1">Drop PDF file</h2>
                <p className="text-brand-on-surface-variant text-xs text-center">Max: 50MB<br/>오프라인 완전 구동 지원</p>
              </div>
            )}
            
            {activeTab === 'drm' && (
              <div className="flex-1 flex flex-col items-center justify-center p-6 border border-brand-outline rounded-lg text-center bg-brand-surface-high">
                <div className="w-16 h-16 rounded-full flex items-center justify-center mb-4 bg-brand-primary/10 border border-brand-primary/20">
                  <Zap className="w-8 h-8 text-brand-primary" />
                </div>
                <h2 className="text-base font-medium mb-2">DRM 문서 AI 자동 분석</h2>
                <p className="text-brand-on-surface-variant text-xs max-w-[400px] mb-6 leading-relaxed">
                  Adobe Acrobat Pro 2020이 실행되어 있어야 합니다. 뷰어를 '단일 페이지 보기'로 설정한 후 아래 버튼을 클릭하면, 화면을 자동 순회 캡처하며 로컬 Vision AI(LM Studio)를 통해 문서를 구조화합니다.
                </p>
                <button
                  onClick={handleDrmCapture}
                  className="px-6 py-2.5 bg-brand-primary hover:bg-brand-primary-container text-accent-on text-sm font-medium rounded-lg transition-colors shadow-sm w-full mb-3"
                  disabled={isProcessing}
                >
                  {isProcessing ? '처리 중...' : 'RPA 자동 캡처 및 AI 분석 시작'}
                </button>
              </div>
            )}

            {activeTab === 'text' && (
              <div className="flex-1 flex flex-col">
                <textarea
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onPaste={(e) => {
                    const html = e.clipboardData.getData("text/html");
                    if (html && html.match(/<table/i)) {
                      try {
                        console.group("🔍 [Excel Paste Debug] PDF Split Textarea");
                        console.log("1. Raw HTML (first 500 chars):", html.substring(0, 500));
                        
                        const parser = new DOMParser();
                        const doc = parser.parseFromString(html, "text/html");
                        
                        const classStyles = new Map<string, number>();
                        const styleTags = doc.querySelectorAll("style");
                        styleTags.forEach(styleTag => {
                           const cssText = styleTag.innerHTML;
                           const rules = cssText.split("}");
                           rules.forEach(rule => {
                              const parts = rule.split("{");
                              if (parts.length === 2) {
                                 const selector = parts[0].trim();
                                 const declarations = parts[1];
                                 if (selector.startsWith(".")) {
                                    const className = selector.substring(1);
                                    let indent = 0;
                                    const indentMatch = declarations.match(/mso-char-indent-count:s*(d+)/i);
                                    if (indentMatch) {
                                       indent = parseInt(indentMatch[1], 10);
                                    } else {
                                       const paddingMatch = declarations.match(/padding-left:s*([d.]+)(px|pt|em|rem)?/i);
                                       if (paddingMatch) {
                                          const val = parseFloat(paddingMatch[1]);
                                          const unit = (paddingMatch[2] || "px").toLowerCase();
                                          if (unit === "px") indent = Math.floor(val / 15);
                                          else if (unit === "pt") indent = Math.floor(val / 11);
                                          else indent = Math.floor(val);
                                       }
                                    }
                                    if (indent > 0) {
                                       classStyles.set(className, indent);
                                    }
                                 }
                              }
                           });
                        });

                        console.log("2. Extracted CSS Class Indents:", Object.fromEntries(classStyles));
                        const trs = doc.querySelectorAll("tr");
                        let processedText = "";
                        if (trs.length > 0) {
                          e.preventDefault();
                          trs.forEach((tr) => {
                            const tds = tr.querySelectorAll("td, th");
                            if (tds.length === 0) return;
                            let rowText = "";
                            tds.forEach((td) => {
                              let plainText = td.textContent || "";
                              plainText = plainText.replace(/[\r\n]+/g, " ").replace(/\u00a0/g, " ");
                              
                              let indent = 0;
                              const styleAttr = td.getAttribute("style") || "";
                              const className = td.className || "";
                              
                              let debugLogs: string[] = [];
                              debugLogs.push(`[Row] className: "${className}", style: "${styleAttr}"`);
                              
                              className.split(/\s+/).forEach(cls => {
                                 if (classStyles.has(cls)) {
                                    indent = Math.max(indent, classStyles.get(cls)!);
                                    debugLogs.push(`  -> Class match '${cls}', indent updated to: ${indent}`);
                                 }
                              });
                              const indentMatch = styleAttr.match(/mso-char-indent-count:s*(d+)/i);
                              if (indentMatch) {
                                indent = Math.max(indent, parseInt(indentMatch[1], 10));
                              } else {
                                const paddingMatch = styleAttr.match(/padding-left:s*([d.]+)(px|pt|em|rem)?/i);
                                if (paddingMatch) {
                                  const val = parseFloat(paddingMatch[1]);
                                  const unit = (paddingMatch[2] || "px").toLowerCase();
                                  let padIndent = 0;
                                  if (unit === "px") padIndent = Math.floor(val / 15);
                                  else if (unit === "pt") padIndent = Math.floor(val / 11);
                                  else padIndent = Math.floor(val);
                                  indent = Math.max(indent, padIndent);
                                  debugLogs.push(`  -> padding-left match (${val}${unit}), indent updated to: ${indent}`);
                                }
                              }
                              
                              if (indent > 0) {
                                debugLogs.push(`  -> Final Cell Indent: ${indent}`);
                                console.log(debugLogs.join("\n"));
                              }
                              
                              if (indent > 0) {
                                rowText += "    ".repeat(indent) + plainText + "\t";
                              } else {
                                rowText += plainText + "\t";
                              }
                            });
                            // If row is mainly empty cells before the text, treat as indent
                            const cells = rowText.split("\t").slice(0, -1);
                            const textIndex = cells.findIndex(c => c.trim() !== "");
                            if (textIndex > 0 && !cells[textIndex].startsWith("    ")) {
                               const text = cells[textIndex];
                               rowText = "    ".repeat(textIndex) + text;
                            } else {
                               rowText = cells.join("\t").replace(/\t+$/, "");
                            }
                            
                            processedText += rowText + "\n";
                          });
                          setInputText(prev => prev + (prev ? "\n" : "") + processedText.replace(/\n$/, ""));
                        }
                        console.groupEnd();
                      } catch (err) {
                        console.error("Failed to parse HTML paste", err);
                      }
                    }
                  }}
                  placeholder="텍스트를 복사하여 여기에 직접 붙여넣으세요..."
                  className="flex-1 w-full p-4 bg-brand-surface-lowest border border-brand-outline rounded-lg resize-none focus:outline-none focus:border-brand-primary text-sm mb-4 min-h-[200px] text-brand-on-surface placeholder-[var(--sys-brand-on-surface-variant)]"
                />
                <div className="flex flex-col gap-4">
                  <div className="flex flex-col gap-2 p-4 bg-brand-surface-highest rounded-lg border border-brand-outline">
                    <div className="text-sm font-medium text-brand-on-surface mb-1">붙여넣기 방식 선택</div>
                    <label className="flex items-start gap-3 cursor-pointer">
                      <input type="radio" checked={isFormattedPaste} onChange={() => setIsFormattedPaste(true)} name="pasteMode" className="mt-1 text-brand-primary focus:ring-brand-primary" />
                      <div>
                        <div className="text-sm font-medium text-brand-on-surface">서식 텍스트 (추천)</div>
                        <div className="text-xs text-brand-on-surface-variant mt-0.5">워드 등에서 복사한 텍스트의 들여쓰기를 인식하여 자동으로 요구사항 계층을 생성합니다.</div>
                      </div>
                    </label>
                    <label className="flex items-start gap-3 cursor-pointer mt-2">
                      <input type="radio" checked={!isFormattedPaste} onChange={() => setIsFormattedPaste(false)} name="pasteMode" className="mt-1 text-brand-primary focus:ring-brand-primary" />
                      <div>
                        <div className="text-sm font-medium text-brand-on-surface">일반 텍스트</div>
                        <div className="text-xs text-brand-on-surface-variant mt-0.5">계층 없이 단순 줄바꿈과 마침표를 기준으로 텍스트를 분리합니다.</div>
                      </div>
                    </label>
                  </div>
                  <label className="flex items-center gap-2 text-sm text-brand-on-surface cursor-pointer self-end mt-1">
                    <input type="checkbox" checked={isAppendMode} onChange={(e) => setIsAppendMode(e.target.checked)} className="rounded border-brand-outline text-brand-primary focus:ring-brand-primary cursor-pointer" />
                    현재 시트에 이어서 추가하기
                  </label>
                  <button
                    onClick={handleTextSubmit}
                    disabled={!inputText.trim()}
                    className="w-full py-2.5 bg-brand-primary text-accent-on font-medium rounded-lg hover:bg-brand-primary-container transition-colors disabled:bg-brand-surface-highest disabled:text-brand-on-surface-variant disabled:cursor-not-allowed"
                  >
                    텍스트 분리하기
                  </button>
                </div>
              </div>
            )}
          </section>
          )}

          {/* Status & Error */}
          {(error || isProcessing) && (
            <section className={`${sentences.length > 0 ? (showInputArea ? 'col-span-12 lg:col-span-8 xl:col-span-9' : 'col-span-12') : 'col-span-12 lg:col-start-4 lg:col-span-6'} flex flex-col gap-6 animate-fade-slide-up`}>
              {error && (
                <div className="p-5 bg-brand-error/10 border border-brand-error/20 rounded-xl flex items-start gap-4">
                  <AlertCircle className="w-6 h-6 flex-shrink-0 text-brand-error mt-0.5" />
                  <div>
                    <h3 className="font-semibold text-sm mb-1 text-brand-error">Error</h3>
                    <p className="text-sm text-brand-error/80">{error}</p>
                  </div>
                </div>
              )}
              
              {isProcessing && (
                <div className="p-8 bg-brand-surface border border-brand-outline-variant rounded-xl flex flex-col space-y-8 animate-fade-slide-up">
                  <div className="flex flex-col md:flex-row justify-between items-center pb-4 border-b border-brand-outline-variant">
                    <div>
                      <h2 className="text-lg font-bold text-brand-on-surface flex items-center gap-2">
                        <Loader2 className="w-5 h-5 text-brand-primary animate-spin" />
                        문서 구조 정합성 검증 및 추출 중
                      </h2>
                      <p className="text-sm text-brand-on-surface-variant mt-1">AI가 문서 구조를 해체하고 검증합니다.</p>
                    </div>
                    <div className="text-right mt-4 md:mt-0">
                      <div className="text-3xl font-mono text-brand-primary font-bold">
                        {Math.floor((processingProgress?.current || 0))} <span className="text-lg text-brand-on-surface-variant">%</span>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                    {/* 정합성 원장 패널 */}
                    <div className="bg-brand-surface-high border border-brand-outline-variant rounded-lg p-5">
                      <h3 className="text-sm font-bold text-brand-on-surface mb-4">정합성 원장 (Ledger)</h3>
                      
                      <div className="space-y-3 font-mono text-sm">
                        <div className="flex justify-between items-center text-brand-on-surface font-semibold bg-brand-surface p-2 rounded">
                          <span>총 원문(Raw) 문자수</span>
                          <span>{pipelineState.ledger.raw.toLocaleString()}</span>
                        </div>
                        
                        <div className="pl-4 space-y-2 text-brand-on-surface-variant border-l-2 border-brand-outline-variant">
                          <div className="flex justify-between items-center">
                            <span><span className="text-brand-success mr-2">(+)</span>본문 (Body)</span>
                            <span>{pipelineState.ledger.body.toLocaleString()}</span>
                          </div>
                          <div className="flex justify-between items-center">
                            <span><span className="text-brand-success mr-2">(+)</span>표 (Table)</span>
                            <span>{pipelineState.ledger.table.toLocaleString()}</span>
                          </div>
                          <div className="flex justify-between items-center">
                            <span><span className="text-brand-success mr-2">(+)</span>캡션 (Caption)</span>
                            <span>{pipelineState.ledger.caption.toLocaleString()}</span>
                          </div>
                          <div className="flex justify-between items-center">
                            <span><span className="text-brand-error mr-2">(-)</span>머리말/꼬리말</span>
                            <span>{pipelineState.ledger.header_footer.toLocaleString()}</span>
                          </div>
                          <div className="flex justify-between items-center">
                            <span><span className="text-brand-error mr-2">(-)</span>페이지 번호</span>
                            <span>{pipelineState.ledger.page_number.toLocaleString()}</span>
                          </div>
                        </div>

                        <div className="flex flex-col pt-3 border-t border-brand-outline-variant font-bold gap-1">
                          <div className="flex justify-between items-center text-sm">
                            <span>구조 누수 (버려진 원문)</span>
                            <span className={pipelineState.ledger.unknown > 0 ? "text-brand-error text-lg" : "text-brand-success text-lg"}>
                              {pipelineState.ledger.unknown.toLocaleString()} <span className="text-xs">자</span>
                            </span>
                          </div>
                          <p className="text-xs text-brand-on-surface-variant font-normal leading-relaxed mt-1">
                            ※ 추출된 본문, 표, 그리고 의도적 제외(머리말 등)를 모두 제외하고 남은 미분류 텍스트입니다. 
                            총 원문 문자수와 연계되어 계산됩니다.
                          </p>
                        </div>
                      </div>
                      
                      {pipelineState.profile && (
                        <AnalysisProfileView profile={pipelineState.profile} aiCount={pipelineState.counters.ai} />
                      )}
                    </div>

                    {/* 전문가용 계측 대시보드 (우측) */}
                    <div className="space-y-6 flex flex-col h-full">
                      {/* 1. 진행 스테퍼 */}
                      <div className="bg-brand-surface-high border border-brand-outline-variant rounded-lg p-5">
                        <h3 className="text-sm font-bold text-brand-on-surface mb-3">파이프라인 진행 상태</h3>
                        <div className="flex items-center justify-between mb-4 w-full">
                          {pipelineState.phases.map((p, i, arr) => {
                            const phaseIndex = pipelineState.phases.findIndex(ph => ph.id === pipelineState.phase);
                            const isPast = i < phaseIndex;
                            const isCurrent = i === phaseIndex;
                            return (
                              <React.Fragment key={p.id}>
                                <div className="flex flex-col items-center flex-1">
                                  <div className={`flex items-center justify-center w-full px-2 py-1.5 rounded-md border text-xs font-bold transition-all shadow-sm ${
                                    isPast ? 'bg-[var(--status-success-soft-bg)] text-[var(--status-success-fg)] border-[var(--status-success-border)]' :
                                    isCurrent ? 'bg-brand-primary/10 text-brand-primary border-brand-primary/30 ring-2 ring-brand-primary/20' :
                                    'bg-brand-surface border-brand-outline-variant text-brand-on-surface-variant'
                                  }`}>
                                    <span className={`mr-1.5 flex items-center justify-center w-4 h-4 rounded-full type-caption ${
                                      isPast ? 'bg-[var(--status-success-fg)] text-[var(--fg-primary)]' :
                                      isCurrent ? 'bg-brand-primary text-accent-on animate-pulse' :
                                      'bg-brand-outline-variant text-brand-surface'
                                    }`}>
                                      {isPast ? '✓' : (i + 1)}
                                    </span>
                                    <span className="truncate">{p.label}</span>
                                  </div>
                                </div>
                                {i < arr.length - 1 && (
                                  <div className="flex items-center justify-center px-1 text-brand-outline-variant">
                                    <ChevronRight className={`w-4 h-4 ${isPast ? 'text-[var(--status-success-fg)]' : isCurrent ? 'text-brand-primary' : 'text-brand-outline-variant'}`} />
                                  </div>
                                )}
                              </React.Fragment>
                            );
                          })}
                        </div>
                        <div className="mt-4 pt-4 border-t border-brand-outline-variant text-sm font-medium text-brand-primary flex items-center justify-between">
                          <span>
                            [{pipelineState.phase}] {pipelineState.title}
                            {pipelineState.phase === 'llm' && pipelineState.tick && pipelineState.tick.total > 0 && (
                              <span className="ml-2 text-brand-on-surface-variant text-xs font-mono">
                                ({pipelineState.tick.done}/{pipelineState.tick.total} 진행 중, 잔여: {pipelineState.tick.total - pipelineState.tick.done})
                              </span>
                            )}
                          </span>
                          <span className="text-brand-on-surface-variant text-xs font-mono tabular-nums">{processingProgress?.current}%</span>
                        </div>
                      </div>

                      {/* 2. 구조 파편 및 누수 집계 */}
                      <div className="bg-brand-surface-high border border-brand-outline-variant rounded-lg p-5">
                        <h3 className="text-sm font-bold text-brand-on-surface mb-3 flex items-center gap-2">
                          <Layers className="w-4 h-4 text-chart-6" />
                          구조 파편 및 누수 집계
                        </h3>
                        
                        <div className="mb-4">
                          <div className="text-xs font-semibold text-brand-on-surface-variant mb-2">추출된 유효 구조체</div>
                          <div className="grid grid-cols-4 gap-2 text-center">
                            <div className="bg-brand-surface p-2 rounded border border-brand-outline-variant">
                              <div className="text-xs text-brand-on-surface-variant mb-1">장/절/항</div>
                              <div className="font-mono text-brand-on-surface font-bold text-sm tabular-nums">{(pipelineState.counters.chapter + pipelineState.counters.section + pipelineState.counters.subsection).toLocaleString()}건</div>
                            </div>
                            <div className="bg-brand-surface p-2 rounded border border-brand-outline-variant">
                              <div className="text-xs text-brand-on-surface-variant mb-1">표 (Table)</div>
                              <div className="font-mono text-brand-on-surface font-bold text-sm tabular-nums">{pipelineState.counters.table.toLocaleString()}건</div>
                            </div>
                            <div className="bg-brand-surface p-2 rounded border border-brand-outline-variant">
                              <div className="text-xs text-brand-on-surface-variant mb-1">그림 (Image)</div>
                              <div className="font-mono text-brand-on-surface font-bold text-sm tabular-nums">{pipelineState.counters.image.toLocaleString()}건</div>
                            </div>
                            <div className="bg-brand-surface p-2 rounded border border-brand-outline-variant ring-1 ring-brand-tertiary/20">
                              <div className="text-xs text-brand-tertiary mb-1 font-semibold">AI 보완</div>
                              <div className="font-mono text-brand-on-surface font-bold text-brand-tertiary text-sm tabular-nums">{pipelineState.counters.ai.toLocaleString()}건</div>
                            </div>
                          </div>
                        </div>

                        <div>
                          <div className="text-xs font-semibold text-brand-on-surface-variant mb-2">구조 누수 (버려진 원문 데이터)</div>
                          <div className="grid grid-cols-4 gap-2 text-center">
                            <div className="bg-brand-surface p-2 rounded border border-brand-error/20">
                              <div className="text-xs text-brand-on-surface-variant mb-1">머리말</div>
                              <div className="font-mono text-brand-on-surface font-bold text-sm tabular-nums">{pipelineState.counters.header.toLocaleString()}건</div>
                            </div>
                            <div className="bg-brand-surface p-2 rounded border border-brand-error/20">
                              <div className="text-xs text-brand-on-surface-variant mb-1">페이지 번호</div>
                              <div className="font-mono text-brand-on-surface font-bold text-sm tabular-nums">{pipelineState.counters.pageno.toLocaleString()}건</div>
                            </div>
                            <div className="bg-brand-surface p-2 rounded border border-brand-error/20">
                              <div className="text-xs text-brand-on-surface-variant mb-1">기타 (Unknown)</div>
                              <div className="font-mono text-brand-error font-bold text-sm tabular-nums">{pipelineState.exclusions.filter((e: any) => e.category !== 'HEADER' && e.category !== 'PAGENO').length.toLocaleString()}건</div>
                            </div>
                            <div className="bg-brand-surface p-2 rounded border border-brand-outline-variant opacity-50">
                              <div className="text-xs text-brand-on-surface-variant mb-1">총 누수 용량</div>
                              <div className="font-mono text-brand-on-surface font-bold text-sm tabular-nums">{(pipelineState.ledger.header_footer + pipelineState.ledger.page_number + pipelineState.ledger.unknown).toLocaleString()}B</div>
                            </div>
                          </div>
                        </div>
                      </div>
                      
                      {/* 3. 실시간 판정 스트림 (JSONL Events) */}
                      <div className="bg-[var(--surface-canvas)] border border-[var(--border-default)] rounded-lg p-0 flex flex-col flex-1 min-h-[300px] overflow-hidden shadow-inner font-mono">
                        <div className="flex items-center justify-between px-4 py-3 bg-[var(--surface-subtle)] border-b border-[var(--border-default)]">
                          <div className="flex items-center gap-2">
                            <Code className="w-4 h-4 text-[var(--status-success-fg)]" />
                            <h3 className="text-xs font-bold text-[var(--fg-primary)] uppercase tracking-wider">실시간 디버그 스트림</h3>
                          </div>
                          <div className="flex gap-1.5">
                            <div className="w-2.5 h-2.5 rounded-full bg-[var(--status-danger-fg)]"></div>
                            <div className="w-2.5 h-2.5 rounded-full bg-[var(--status-warning-fg)]"></div>
                            <div className="w-2.5 h-2.5 rounded-full bg-[var(--status-success-fg)]"></div>
                          </div>
                        </div>
                        
                        <div className="flex items-center gap-4 px-4 py-2 bg-[var(--surface-default)] border-b border-[var(--border-default)] type-caption">
                          <button 
                            onClick={() => setActiveLogTab('terminal')} 
                            className={`transition-colors font-semibold ${activeLogTab === 'terminal' ? 'text-[var(--status-success-fg)]' : 'text-[var(--fg-muted)] hover:text-[var(--fg-primary)]'}`}
                          >
                            Python STDOUT
                          </button>
                          <button 
                            onClick={() => setActiveLogTab('events')} 
                            className={`transition-colors font-semibold flex items-center gap-1.5 ${activeLogTab === 'events' ? 'text-[var(--status-warning-fg)]' : 'text-[var(--fg-muted)] hover:text-[var(--fg-primary)]'}`}
                          >
                            JSONL Events
                            <span className="bg-[var(--surface-subtle)] px-1.5 py-0.5 rounded-full text-[var(--fg-secondary)] tabular-nums">{pipelineState.events.length}</span>
                          </button>
                        </div>
                        
                        {activeLogTab === 'events' && (
                          <div className="flex-1 bg-[var(--surface-canvas)] p-2 relative h-full">
                            {pipelineState.events.length === 0 ? (
                              <div className="absolute inset-0 flex items-center justify-center text-[var(--fg-muted)] text-xs italic">
                                이벤트 로그 대기 중...
                              </div>
                            ) : (
                              <Virtuoso
                                data={pipelineState.events}
                                initialTopMostItemIndex={0}
                                itemContent={(index, ev) => (
                                  <div className={`p-2 mb-1.5 rounded border ${ev.type === 'notice' && ev.level === 'warn' ? 'border-[var(--status-warning-border)] bg-[var(--status-warning-soft-bg)]' : ev.type === 'notice' && ev.level === 'error' ? 'border-[var(--status-danger-border)] bg-[var(--status-danger-soft-bg)]' : 'border-[var(--border-default)] bg-[var(--surface-subtle)]'}`}>
                                    <div className="flex justify-between items-start mb-1">
                                      <span className={`font-bold type-caption ${ev.type === 'notice' && ev.level === 'warn' ? 'text-[var(--status-warning-fg)]' : ev.type === 'notice' && ev.level === 'error' ? 'text-[var(--status-danger-fg)]' : 'text-[var(--fg-primary)]'}`}>
                                        [{ev.type.toUpperCase()}] {ev.action || ev.code}
                                      </span>
                                      {ev.page && <span className="text-[var(--fg-muted)] type-caption">Page {ev.page}</span>}
                                    </div>
                                    {ev.text && <div className="text-[var(--fg-secondary)] truncate mb-1 type-caption" title={ev.text}>{ev.text}</div>}
                                    {ev.message && <div className="text-[var(--accent)] mt-1 whitespace-pre-wrap type-caption">{ev.message}</div>}
                                  </div>
                                )}
                                followOutput={(isAtBottom) => isAtBottom ? 'smooth' : false}
                                className="h-full w-full custom-scrollbar"
                              />
                            )}
                          </div>
                        )}
                        
                        {activeLogTab === 'terminal' && (
                          <div className="flex-1 bg-[var(--surface-canvas)] p-2 relative h-full">
                            {debugLogs.length === 0 ? (
                              <div className="absolute inset-0 flex items-center justify-center text-[var(--fg-muted)] text-xs italic">
                                Python 환경 준비 중...
                              </div>
                            ) : (
                              <Virtuoso
                                data={debugLogs}
                                initialTopMostItemIndex={0}
                                itemContent={(index, log) => (
                                  <div className="mb-1 flex gap-3 hover:bg-[var(--surface-subtle)] p-1 rounded transition-colors type-caption font-mono leading-relaxed">
                                    <span className="text-[var(--accent)] shrink-0 opacity-70">[{log.time}]</span>
                                    <span className="break-all text-[var(--fg-secondary)]">{log.message}</span>
                                  </div>
                                )}
                                followOutput={(isAtBottom) => isAtBottom ? 'smooth' : false}
                                className="h-full w-full custom-scrollbar"
                              />
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Results Table */}
          {!isProcessing && sentences.length > 0 && (
            <section className={`${showInputArea ? 'col-span-12 lg:col-span-8 xl:col-span-9' : 'col-span-12'} bg-brand-surface border border-brand-outline-variant rounded-xl p-5 flex flex-col overflow-hidden min-h-[600px] h-[calc(100vh-160px)] max-h-full animate-fade-slide-up transition-all duration-300`}>
              <div className="flex justify-between items-center mb-5">
                <div>
                  <h3 className="text-xs font-semibold uppercase text-brand-on-surface-variant tracking-wider">Extraction Results</h3>
                  <div className="flex items-center gap-3 mt-1">
                    {pipelineStats && pipelineStats.match_rate !== undefined && (
                      <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${pipelineStats.match_rate >= 95 ? 'bg-[var(--status-success-soft-bg)] text-[var(--status-success-fg)]' : pipelineStats.match_rate >= 80 ? 'bg-[var(--status-warning-soft-bg)] text-[var(--status-warning-fg)]' : 'bg-[var(--status-danger-soft-bg)] text-[var(--status-danger-fg)]'}`} title="문서 정합성(Match Rate): 원본 PDF 텍스트 대비 추출된 텍스트 비율 (90% 이상 권장)">
                        정합성: {pipelineStats.match_rate}%
                      </span>
                    )}
                    <p className="font-medium text-sm text-brand-on-surface truncate max-w-xs" title={fileName || ''}>{fileName}</p>
                    <span className="px-2 py-0.5 bg-brand-primary/10 text-brand-primary text-xs rounded-full font-medium border border-brand-primary/20 tabular-nums">
                      {filteredSentences.length.toLocaleString()} 문장
                    </span>
                  </div>
                </div>
                
                <div className="flex items-center gap-2">
              <button 
                onClick={() => {
                  const selectedRows = sentences.filter(s => 
                    s.text || 
                    s.translatedText || 
                    s.contentType === 'table' || 
                    s.contentType === 'image' || 
                    s.isTableFlattened || 
                    (s.tableData && s.tableData.length > 0)
                  );
                  if (!selectedRows || selectedRows.length === 0) {
                     alert("전송할 데이터가 없습니다.");
                     return;
                  }
                  
                  const dataToExport = selectedRows.map(r => {
                      const isTable = r.contentType === 'table' || (r.tableData && r.tableData.length > 0);
                      const defaultTableTitle = r.serialNumber ? `표 ${r.serialNumber}` : '표(Table)';
                      return {
                        serialNumber: r.serialNumber || "",
                        english: r.text || (isTable ? (r.tableSummary || (r.serialNumber ? `Table ${r.serialNumber}` : 'Table')) : ""),
                        korean: r.translatedText || (isTable ? (r.tableSummary || defaultTableTitle) : ""),
                        title: (r.tableSummary || r.translatedText || r.text || (isTable ? defaultTableTitle : "새 요구조건")),
                        wbsGroup: r.wbsGroup || "",
                        assignee: r.assignee || "",
                        headingLevel: depthMap.has(r.id) ? depthMap.get(r.id)! + 1 : (r.headingLevel || 1),
                        contentType: isTable ? 'table' : r.contentType,
                        tableData: r.tableData,
                        translatedTableData: r.translatedTableData,
                        tableSummary: r.tableSummary,
                        colWidthRatios: r.colWidthRatios,
                        isTableFlattened: r.isTableFlattened,
                        parentTableId: r.parentTableId,
                        tableRowMeta: r.tableRowMeta,
                        assetPath: r.assetPath,
                        debugInfo: r.debugInfo,
                        source: r.pageNumber ? `${r.pageNumber}p` : ''
                      };
                  }).filter(r => r.english || r.korean || r.contentType === 'table' || r.contentType === 'image' || r.isTableFlattened || (r.tableData && r.tableData.length > 0));
                  
                  if (onExportToRequirements) {
                     onExportToRequirements(dataToExport);
                  }
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-surface-highest text-[var(--fg-primary)] text-xs font-medium rounded hover:bg-brand-outline-variant transition-colors"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>
                요구조건 탭으로 연동
              </button>

                  {!showInputArea && (
                    <button 
                      onClick={() => setShowInputArea(true)}
                      className="flex items-center gap-2 bg-brand-surface-highest hover:bg-brand-surface-high text-brand-primary px-4 py-2 rounded-lg font-medium transition-colors border border-brand-outline text-sm"
                    >
                      <FileText className="w-4 h-4 flex-shrink-0" />
                      새 문서 불러오기
                    </button>
                  )}
                  <button 
                    onClick={() => setIsAssigneeModalOpen(true)}
                    className="flex items-center gap-2 bg-brand-surface-highest hover:bg-brand-surface-high text-brand-on-surface px-4 py-2 rounded-lg font-medium transition-colors border border-brand-outline text-sm"
                  >
                    <Users className="w-4 h-4 flex-shrink-0" />
                    담당자 관리
                  </button>

                  <button 
                    onClick={handleDownload}
                    className="flex items-center gap-2 bg-brand-surface-highest hover:bg-brand-primary text-brand-on-surface hover:text-accent-on px-4 py-2 rounded-lg font-medium transition-colors border border-brand-outline text-sm"
                  >
                    <Download className="w-4 h-4 flex-shrink-0" />
                    Excel 내보내기
                  </button>
                </div>
              </div>

              {/* Filters & Bulk Actions */}
              <div className="flex flex-col gap-3 mb-4 p-3 bg-brand-surface-high rounded-lg border border-brand-outline-variant">
                {/* 1st Row: Filtering */}
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="relative">
                    <Search className="w-4 h-4 text-brand-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="검색..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="pl-9 pr-4 py-1.5 text-sm border border-brand-outline rounded bg-brand-surface-lowest focus:outline-none focus:border-brand-primary text-brand-on-surface w-64"
                    />
                  </div>
                  <select
                    value={filterLevel}
                    onChange={(e) => setFilterLevel(e.target.value)}
                    className="text-xs border border-brand-outline rounded bg-brand-surface-lowest focus:outline-none focus:border-brand-primary p-1.5 text-brand-on-surface w-24"
                  >
                    <option value="">레벨 전체</option>
                    {[1, 2, 3, 4, 5, 6].map(l => <option key={l} value={l}>{l}레벨</option>)}
                  </select>
                  <select
                    value={filterType}
                    onChange={(e) => setFilterType(e.target.value)}
                    className="text-xs border border-brand-outline rounded bg-brand-surface-lowest focus:outline-none focus:border-brand-primary p-1.5 text-brand-on-surface w-24"
                  >
                    <option value="">타입 전체</option>
                    <option value="text">텍스트</option>
                    <option value="table">표</option>
                    <option value="image">그림</option>
                  </select>
                  <select
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value)}
                    className="text-xs border border-brand-outline rounded bg-brand-surface-lowest focus:outline-none focus:border-brand-primary p-1.5 text-brand-on-surface w-32"
                  >
                    <option value="">상태 전체</option>
                    {REQ_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <select
                    value={filterWbs}
                    onChange={(e) => setFilterWbs(e.target.value)}
                    className="text-xs border border-brand-outline rounded bg-brand-surface-lowest focus:outline-none focus:border-brand-primary p-1.5 text-brand-on-surface w-32"
                  >
                    <option value="">WBS 전체</option>
                    {WBS_GROUPS.map(g => <option key={g} value={g}>{g}</option>)}
                  </select>
                  <select
                    value={filterAssignee}
                    onChange={(e) => setFilterAssignee(e.target.value)}
                    className="w-32 text-xs border border-brand-outline rounded bg-brand-surface-lowest focus:outline-none focus:border-brand-primary p-1.5 text-brand-on-surface"
                  >
                    <option value="">담당자 전체</option>
                    {assignees.map(a => <option key={a} value={a}>{a}</option>)}
                  </select>
                  <button
                    onClick={() => {
                      setSearchTerm('');
                      setFilterLevel('');
                      setFilterType('');
                      setFilterStatus('');
                      setFilterWbs('');
                      setFilterAssignee('');
                    }}
                    className="text-xs px-3 py-1.5 bg-brand-surface-highest text-brand-on-surface rounded hover:bg-[var(--sys-brand-outline)] transition-colors whitespace-nowrap border border-brand-outline font-medium"
                  >
                    초기화
                  </button>
                </div>
                
                {/* 2nd Row: Bulk Actions (Fixed) */}
                <div className="flex items-center gap-2 flex-wrap bg-brand-surface p-2 rounded border border-brand-outline">
                  <span className="text-xs font-medium text-brand-on-surface-variant px-1 whitespace-nowrap">일괄 작업</span>
                  <div className="w-px h-4 bg-[var(--sys-brand-outline)] mx-1" />
                  
                  <select
                    value={bulkWbs}
                    onChange={(e) => setBulkWbs(e.target.value)}
                    className="text-xs border border-brand-outline rounded bg-brand-surface-lowest focus:outline-none focus:border-brand-primary p-1.5 text-brand-on-surface w-28"
                  >
                    <option value="">그룹 변경</option>
                    {WBS_GROUPS.map(g => <option key={g} value={g}>{g}</option>)}
                  </select>
                  <select
                    value={bulkAssignee}
                    onChange={(e) => setBulkAssignee(e.target.value)}
                    className="w-32 text-xs border border-brand-outline rounded bg-brand-surface-lowest focus:outline-none focus:border-brand-primary p-1.5 text-brand-on-surface"
                  >
                    <option value="">담당자 변경</option>
                    {assignees.map(a => <option key={a} value={a}>{a}</option>)}
                  </select>
                  <select
                    value={bulkParentId}
                    onChange={(e) => setBulkParentId(e.target.value)}
                    className="w-32 text-xs border border-brand-outline rounded bg-brand-surface-lowest focus:outline-none focus:border-brand-primary p-1.5 text-brand-on-surface"
                  >
                    <option value="">상위 속성 변경</option>
                    {sentences.map(s => <option key={s.id} value={s.id}>{s.reqId || s.id}</option>)}
                  </select>
                  <select
                    value={bulkStatus}
                    onChange={(e) => setBulkStatus(e.target.value)}
                    className="w-32 text-xs border border-brand-outline rounded bg-brand-surface-lowest focus:outline-none focus:border-brand-primary p-1.5 text-brand-on-surface"
                  >
                    <option value="">상태 변경</option>
                    {REQ_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <button
                    onClick={applyBulkEdit}
                    disabled={selectedIds.size === 0}
                    className="text-xs px-3 py-1.5 bg-brand-primary text-accent-on rounded hover:bg-brand-primary-container transition-colors whitespace-nowrap font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    적용
                  </button>
                  <div className="w-px h-5 bg-[var(--sys-brand-outline)] mx-1" />
                  <button
                    onClick={runDiagnostics}
                    title="마침표로 끝나지 않고 중간에 비정상적으로 끊어진 문장(단절 블록)을 찾아 분홍색으로 표시합니다."
                    className="text-xs px-3 py-1.5 bg-brand-tertiary-container/50 text-brand-tertiary rounded hover:bg-brand-tertiary-container transition-colors whitespace-nowrap font-medium"
                  >
                    🔍 단절 블록 진단
                  </button>
                  <button
                    onClick={analyzeHierarchyAsync}
                    className="text-xs px-3 py-1.5 bg-accent-soft text-chart-6 rounded hover:bg-accent-soft transition-colors whitespace-nowrap font-medium"
                  >
                    📑 계층 자동 분류
                  </button>
                  <div className="w-px h-5 bg-[var(--sys-brand-outline)] mx-1" />
                  <button
                    onClick={handleMergeSelected}
                    disabled={selectedIds.size === 0}
                    className="text-xs px-3 py-1.5 bg-brand-primary/10 text-brand-primary rounded hover:bg-brand-primary/20 transition-colors whitespace-nowrap font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    병합(줄바꿈)
                  </button>
                  <button
                    onClick={() => {
                      if (window.confirm(`선택한 ${selectedIds.size}개의 행을 일괄 삭제하시겠습니까?`)) {
                        setSentences(prev => {
                          let newSentences = prev.filter(req => !selectedIds.has(req.id));
                          if (newSentences.length === 0) {
                              newSentences = [{ id: 'req-' + Date.now(), text: '', wbsGroup: '', assignee: '' }];
                          }
                          return renumberRequirements(newSentences);
                        });
                        setSelectedIds(new Set());
                      }
                    }}
                    disabled={selectedIds.size === 0}
                    className="text-xs px-3 py-1.5 bg-brand-error/10 text-brand-error rounded hover:bg-brand-error/20 transition-colors whitespace-nowrap font-medium border border-brand-error/20 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    삭제
                  </button>

                  <div className="w-px h-5 bg-[var(--sys-brand-outline)] mx-1" />

                  <button
                    onClick={() => {
                      const reqsToTranslate = sentences.filter(r => selectedIds.has(r.id));
                      translateSentences(reqsToTranslate);
                    }}
                    disabled={isTranslating || selectedIds.size === 0}
                    className="text-xs px-3 py-1.5 bg-brand-tertiary/10 text-brand-tertiary rounded hover:bg-brand-tertiary/20 transition-colors whitespace-nowrap font-medium border border-brand-tertiary/20 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isTranslating ? (translateProgress ? `선택 번역 중... (${translateProgress.current}/${translateProgress.total})` : '번역 중...') : '선택 번역'}
                  </button>
                  <button
                    onClick={() => {
                      const reqsToTranslate = filteredSentences.map(f => f.req);
                      translateSentences(reqsToTranslate);
                    }}
                    disabled={isTranslating || filteredSentences.length === 0}
                    className="text-xs px-3 py-1.5 bg-brand-primary text-accent-on rounded hover:bg-brand-primary-container transition-colors whitespace-nowrap font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isTranslating ? (translateProgress ? `모두 번역 중... (${translateProgress.current}/${translateProgress.total})` : '번역 중...') : '모두 번역'}
                  </button>
                  {isTranslating && (
                    <button
                      onClick={handleCancelTranslation}
                      className="text-xs px-3 py-1.5 bg-brand-error/10 text-brand-error rounded hover:bg-brand-error/20 transition-colors whitespace-nowrap font-medium border border-brand-error/20"
                    >
                      번역 중지
                    </button>
                  )}

                  <div className="w-px h-5 bg-[var(--sys-brand-outline)] mx-1" />
                  <button
                    onClick={() => {
                      setSentences(prev => prev.map(req => 
                        selectedIds.has(req.id) ? { ...req, translationLocked: true } : req
                      ));
                    }}
                    disabled={selectedIds.size === 0}
                    className="text-xs px-3 py-1.5 bg-brand-surface-highest text-brand-on-surface rounded hover:bg-brand-outline-variant transition-colors whitespace-nowrap font-medium border border-brand-outline disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1"
                  >
                    <Lock className="w-3 h-3" /> 번역 잠금
                  </button>
                  <button
                    onClick={() => {
                      setSentences(prev => prev.map(req => 
                        selectedIds.has(req.id) ? { ...req, translationLocked: false } : req
                      ));
                    }}
                    disabled={selectedIds.size === 0}
                    className="text-xs px-3 py-1.5 bg-brand-surface-highest text-brand-on-surface rounded hover:bg-brand-outline-variant transition-colors whitespace-nowrap font-medium border border-brand-outline disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1"
                  >
                    <Unlock className="w-3 h-3" /> 잠금 해제
                  </button>
                  <div className="w-px h-5 bg-[var(--sys-brand-outline)] mx-1" />
                  <div className="flex items-center gap-2">
                    <span className="type-caption text-brand-on-surface-variant font-medium">동시 번역수</span>
                    <input 
                      type="number" 
                      min="1" 
                      max="10" 
                      value={translationBatchSize} 
                      onChange={(e) => setTranslationBatchSize(Math.max(1, Math.min(10, parseInt(e.target.value) || 1)))}
                      className="w-12 text-xs border border-brand-outline rounded bg-brand-surface-lowest p-1 text-brand-on-surface text-center focus:outline-none focus:border-brand-primary"
                      disabled={isTranslating}
                    />
                  </div>

                  <div className="ml-auto">
                     {selectedIds.size > 0 ? (
                       <span className="text-xs font-medium text-brand-primary bg-brand-primary/10 px-2 py-1 rounded whitespace-nowrap">
                         {selectedIds.size}개 선택됨
                       </span>
                     ) : (
                       <span className="text-xs font-medium text-brand-on-surface-variant whitespace-nowrap">
                         항목 선택 시 활성화
                       </span>
                     )}
                  </div>
                </div>
              </div>

              
              
              <div className="flex justify-between items-center mb-2 px-1">
                <div className="text-xs text-brand-on-surface-variant flex items-center gap-3">
                  <span className="flex items-center gap-1"><kbd className="bg-brand-surface-highest px-1.5 rounded type-caption">Ctrl</kbd>+<kbd className="bg-brand-surface-highest px-1.5 rounded type-caption">A</kbd> 전체 선택</span>
                  <span className="flex items-center gap-1"><kbd className="bg-brand-surface-highest px-1.5 rounded type-caption">Shift</kbd>+<kbd className="bg-brand-surface-highest px-1.5 rounded type-caption">Click</kbd> 범위 선택</span>
                  <span className="flex items-center gap-1"><kbd className="bg-brand-surface-highest px-1.5 rounded type-caption">Ctrl</kbd>+<kbd className="bg-brand-surface-highest px-1.5 rounded type-caption">Enter</kbd> 일괄 적용</span>
                  <span className="flex items-center gap-1"><kbd className="bg-brand-surface-highest px-1.5 rounded type-caption">Ctrl</kbd>+<kbd className="bg-brand-surface-highest px-1.5 rounded type-caption">Z/Y</kbd> 되돌리기/복구</span>
                  <span className="flex items-center gap-1"><kbd className="bg-brand-surface-highest px-1.5 rounded type-caption">Tab</kbd>/<kbd className="bg-brand-surface-highest px-1.5 rounded type-caption">Shift+Tab</kbd> 상위/하위 연결</span>
                </div>
              </div>
              <div className="flex-1 overflow-hidden border border-brand-outline-variant rounded-lg bg-brand-surface-lowest">
                <TableVirtuoso
                  ref={virtuosoRef}
                  className="w-full h-full text-left relative"
                  data={filteredSentences}
                  context={virtuosoContext}
                  components={virtuosoComponents}
                  fixedHeaderContent={() => {
                    const renderers: Record<string, React.ReactNode> = {
                      checkbox: (
                        <ResizableHeader key="checkbox" colId="checkbox" onDragStart={handleColDragStart} onDragOver={e=>e.preventDefault()} onDrop={handleColDrop} width={colWidths.checkbox} onResize={(w) => handleColResize('checkbox', w)} className="py-3 px-4 border-r border-brand-outline-variant text-center bg-brand-surface">
                          <input
                            type="checkbox"
                            checked={filteredSentences.length > 0 && selectedIds.size === filteredSentences.length}
                            onChange={() => toggleAllSelection(filteredSentences.map(f => f.req.id))}
                            className="w-4 h-4 rounded border-brand-outline text-brand-primary focus:ring-brand-primary cursor-pointer"
                          />
                        </ResizableHeader>
                      ),
                      number: (
                        <ResizableHeader key="number" colId="number" onDragStart={handleColDragStart} onDragOver={e=>e.preventDefault()} onDrop={handleColDrop} width={colWidths.number} onResize={(w) => handleColResize('number', w)} className="py-3 px-4 text-xs font-semibold uppercase text-brand-on-surface-variant border-r border-brand-outline-variant bg-brand-surface">
                          No.
                        </ResizableHeader>
                      ),
                      reqId: (
                        <ResizableHeader key="reqId" colId="reqId" onDragStart={handleColDragStart} onDragOver={e=>e.preventDefault()} onDrop={handleColDrop} width={colWidths.reqId} onResize={(w) => handleColResize('reqId', w)} className="py-3 px-4 text-xs font-semibold uppercase text-brand-on-surface-variant border-r border-brand-outline-variant bg-brand-surface text-center">
                          계층
                        </ResizableHeader>
                      ),
                      serialNumber: (
                        <ResizableHeader key="serialNumber" colId="serialNumber" onDragStart={handleColDragStart} onDragOver={e=>e.preventDefault()} onDrop={handleColDrop} width={colWidths.serialNumber} onResize={(w) => handleColResize('serialNumber', w)} className="py-3 px-4 text-xs font-semibold uppercase text-brand-on-surface-variant bg-brand-surface border-r border-brand-outline-variant text-center">
                          Serial Number
                        </ResizableHeader>
                      ),
                      sentence: (
                        <ResizableHeader key="sentence" colId="sentence" onDragStart={handleColDragStart} onDragOver={e=>e.preventDefault()} onDrop={handleColDrop} width={colWidths.sentence} onResize={(w) => handleColResize('sentence', w)} className="py-3 px-4 text-xs font-semibold uppercase text-brand-on-surface-variant bg-brand-surface">
                          Sentence
                        </ResizableHeader>
                      ),
                      translation: (
                        <ResizableHeader key="translation" colId="translation" onDragStart={handleColDragStart} onDragOver={e=>e.preventDefault()} onDrop={handleColDrop} width={colWidths.translation} onResize={(w) => handleColResize('translation', w)} className="py-3 px-4 text-xs font-semibold uppercase text-brand-on-surface-variant bg-brand-surface border-l border-brand-outline-variant">
                          번역 (Translation)
                        </ResizableHeader>
                      ),
                      debugReason: (
                        <ResizableHeader key="debugReason" colId="debugReason" onDragStart={handleColDragStart} onDragOver={e=>e.preventDefault()} onDrop={handleColDrop} width={colWidths.debugReason} onResize={(w) => handleColResize('debugReason', w)} className={`py-3 px-4 text-xs font-semibold uppercase text-brand-on-surface-variant bg-brand-surface border-l border-brand-outline-variant ${!(isDebugMode || pdfDebugMode) && 'hidden'}`}>
                          [디버그: 추출 사유]
                        </ResizableHeader>
                      ),
                      debugYGap: (
                        <ResizableHeader key="debugYGap" colId="debugYGap" onDragStart={handleColDragStart} onDragOver={e=>e.preventDefault()} onDrop={handleColDrop} width={colWidths.debugYGap} onResize={(w) => handleColResize('debugYGap', w)} className={`py-3 px-4 text-xs font-semibold uppercase text-brand-on-surface-variant bg-brand-surface border-l border-brand-outline-variant text-center ${!(isDebugMode || pdfDebugMode) && 'hidden'}`}>
                          [Y-Gap]
                        </ResizableHeader>
                      ),
                      debugXIndent: (
                        <ResizableHeader key="debugXIndent" colId="debugXIndent" onDragStart={handleColDragStart} onDragOver={e=>e.preventDefault()} onDrop={handleColDrop} width={colWidths.debugXIndent} onResize={(w) => handleColResize('debugXIndent', w)} className={`py-3 px-4 text-xs font-semibold uppercase text-brand-on-surface-variant bg-brand-surface border-l border-brand-outline-variant text-center ${!(isDebugMode || pdfDebugMode) && 'hidden'}`}>
                          [X-Indent]
                        </ResizableHeader>
                      ),
                      pageNumber: (
                        <ResizableHeader key="pageNumber" colId="pageNumber" onDragStart={handleColDragStart} onDragOver={e=>e.preventDefault()} onDrop={handleColDrop} width={colWidths.pageNumber} onResize={(w) => handleColResize('pageNumber', w)} className="py-3 px-4 text-xs font-semibold uppercase text-brand-on-surface-variant bg-brand-surface border-l border-brand-outline-variant text-center">
                          페이지
                        </ResizableHeader>
                      ),
                      status: (
                        <ResizableHeader key="status" colId="status" onDragStart={handleColDragStart} onDragOver={e=>e.preventDefault()} onDrop={handleColDrop} width={colWidths.status} onResize={(w) => handleColResize('status', w)} className="py-3 px-4 text-xs font-semibold uppercase text-brand-on-surface-variant border-l border-brand-outline-variant bg-brand-surface">
                          Status
                        </ResizableHeader>
                      ),
                      wbsGroup: (
                        <ResizableHeader key="wbsGroup" colId="wbsGroup" onDragStart={handleColDragStart} onDragOver={e=>e.preventDefault()} onDrop={handleColDrop} width={colWidths.wbsGroup} onResize={(w) => handleColResize('wbsGroup', w)} className="py-3 px-4 text-xs font-semibold uppercase text-brand-on-surface-variant border-l border-brand-outline-variant bg-brand-surface">
                          WBS Group
                        </ResizableHeader>
                      ),
                      assignee: (
                        <ResizableHeader key="assignee" colId="assignee" onDragStart={handleColDragStart} onDragOver={e=>e.preventDefault()} onDrop={handleColDrop} width={colWidths.assignee} onResize={(w) => handleColResize('assignee', w)} className="py-3 px-4 text-xs font-semibold uppercase text-brand-on-surface-variant border-l border-brand-outline-variant bg-brand-surface">
                          Assignee
                        </ResizableHeader>
                      ),
                      delete: (
                        <ResizableHeader key="delete" colId="delete" onDragStart={handleColDragStart} onDragOver={e=>e.preventDefault()} onDrop={handleColDrop} width={colWidths.delete} onResize={(w) => handleColResize('delete', w)} className="py-3 px-4 text-xs font-semibold uppercase text-brand-on-surface-variant border-l border-brand-outline-variant text-center bg-brand-surface">
                          삭제
                        </ResizableHeader>
                      )
                    };
                    return (
                      <tr>
                        {columnOrder.filter(c => c !== 'parentId').map(col => renderers[col])}
                      </tr>
                    );
                  }}
                  itemContent={(index, { req, originalIndex }) => {
                    const isAssigned = !!(req.assignee && req.wbsGroup);
                    const isCompleted = req.status === '완료';
                    const textColorClass = isCompleted ? 'text-brand-success font-medium' : isAssigned ? 'text-brand-on-surface opacity-40' : 'text-brand-on-surface/90';
                    
                    const renderers: Record<string, React.ReactNode> = {
                      checkbox: (
                        <td key="checkbox" tabIndex={0} data-col-id="checkbox" className="py-1.5 px-4 align-top border-r border-brand-outline-variant text-center pt-2.5" style={{ width: colWidths.checkbox, minWidth: colWidths.checkbox, maxWidth: colWidths.checkbox }}>
                          <input
                            type="checkbox"
                            checked={selectedIds.has(req.id)}
                            onChange={() => {}}
                            className="w-4 h-4 rounded border-brand-outline text-brand-primary focus:ring-brand-primary cursor-pointer"
                          />
                        </td>
                      ),
                      number: (
                        <td key="number" tabIndex={0} data-col-id="number" className="py-1.5 px-4 align-top border-r border-brand-outline-variant text-center pt-2 font-sans type-body tabular-nums" style={{ width: colWidths.number, minWidth: colWidths.number, maxWidth: colWidths.number }}>
                          <input
                            type="text"
                            value={req.no || ''}
                            placeholder={inheritedNos?.[originalIndex] || ''}
                            onChange={(e) => updateRequirement(originalIndex, 'no', e.target.value)}
                            className={`w-full bg-transparent text-center focus:outline-none focus:border-b focus:border-brand-primary ${isAssigned ? 'text-brand-on-surface opacity-40' : 'text-brand-on-surface/90'} placeholder-[var(--sys-brand-on-surface-variant)] placeholder-opacity-50`}
                          />
                        </td>
                      ),
                      reqId: (
                        <td key="reqId" tabIndex={0} data-col-id="reqId" className={`py-1.5 px-4 font-sans ${textColorClass} align-top border-r border-brand-outline-variant text-center break-all text-xs pt-2.5 transition-colors`} style={{ width: colWidths.reqId, minWidth: colWidths.reqId, maxWidth: colWidths.reqId, wordWrap: 'break-word', whiteSpace: 'normal' }}>
                          Lv{req.headingLevel || 0}
                        </td>
                      ),
                      serialNumber: (
                        <td key="serialNumber" tabIndex={0} data-col-id="serialNumber"
                          onPaste={(e) => handleSerialNumberPaste(e, originalIndex)}
                          className={`py-1.5 px-4 font-sans ${textColorClass} align-top border-r border-brand-outline-variant text-center break-all text-xs pt-2.5 transition-colors`}
                          style={{ width: colWidths.serialNumber, minWidth: colWidths.serialNumber, maxWidth: colWidths.serialNumber, wordWrap: 'break-word', whiteSpace: 'normal' }}
                        >
                          <input
                            type="text"
                            value={req.serialNumber || ''}
                            placeholder="S/N"
                            onChange={(e) => updateRequirement(originalIndex, 'serialNumber', e.target.value)}
                            onPaste={(e) => handleSerialNumberPaste(e, originalIndex)}
                            className={`w-full bg-transparent text-center focus:outline-none focus:border-b focus:border-brand-primary ${isAssigned ? 'text-brand-on-surface opacity-40' : 'text-brand-on-surface/90'} placeholder-[var(--sys-brand-on-surface-variant)] placeholder-opacity-50`}
                          />
                        </td>
                      ),
                      sentence: (
                        <td key="sentence" tabIndex={0} data-col-id="sentence"
                          className={`py-1.5 px-4 ${textColorClass} leading-relaxed transition-colors relative group pt-2 type-body ${req.isBrokenCandidate ? 'bg-[var(--status-danger-soft-bg)]' : ''}`} 
                          style={{ paddingLeft: `${(depthMap.get(req.id) || 0) * 1.5 + 1}rem`, width: colWidths.sentence, minWidth: colWidths.sentence, maxWidth: colWidths.sentence, wordWrap: 'break-word', whiteSpace: 'normal' }}
                          onDoubleClick={(e) => { e.stopPropagation(); startEditing(originalIndex, req.text); }}
                          onPaste={(e) => handleSentencePaste(e, originalIndex)}
                        >
                          {req.parentId && <span className="absolute text-[var(--sys-brand-outline)]" style={{ left: `${(depthMap.get(req.id) || 0) * 1.5 - 0.25}rem` }}>└</span>}
                          {editingIndex === originalIndex ? (
                            <InlineEditor 
                              initialText={req.text}
                              onSave={(newText) => handleEditSave(originalIndex, newText)}
                              onCancel={handleEditCancel}
                            />
                          ) : (
                            <div className="flex justify-between items-start gap-4">
                              {req.isTableFlattened && req.tableRowMeta ? (
                                <div className="w-full flex flex-col py-0.5 gap-0.5 text-xs select-text">
                                  {(() => {
                                    const isFirstChild = originalIndex === 0 || sentences[originalIndex - 1]?.parentTableId !== req.parentTableId || !sentences[originalIndex - 1]?.isTableFlattened;
                                    return isFirstChild ? (
                                      <div
                                        className="grid gap-2 px-2 py-1 bg-brand-surface-highest/80 text-brand-on-surface-variant font-bold rounded type-caption border border-brand-outline/60 shadow-xs mb-0.5"
                                        style={{ gridTemplateColumns: req.tableRowMeta.colWidthRatios.map(r => `${r}fr`).join(' ') }}
                                      >
                                        {req.tableRowMeta.headers.map((h, i) => (
                                          <div key={i} className="truncate tracking-tight">{h}</div>
                                        ))}
                                      </div>
                                    ) : null;
                                  })()}
                                  <div
                                    className="grid gap-2 px-2 py-1 items-start bg-brand-surface/40 hover:bg-brand-surface-high/40 rounded border border-transparent hover:border-brand-outline-variant/40 transition-colors"
                                    style={{ gridTemplateColumns: req.tableRowMeta.colWidthRatios.map(r => `${r}fr`).join(' ') }}
                                  >
                                    {(req.tableRowMeta.rawCells || req.tableRowMeta.cells).map((cell, cIdx) => (
                                      <div key={cIdx} className="break-words leading-relaxed text-brand-on-surface type-grid-cell">
                                        {cell || '-'}
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              ) : (
                                <span className="whitespace-pre-wrap leading-relaxed">
                                  {(req.contentType === 'table' || (req.tableData && req.tableData.length > 0)) && (
                                    <span className="inline-flex items-center gap-1 mr-2 mb-0.5 align-middle">
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          if (req.tableData) {
                                            setPreviewTab(req.translatedTableData ? 'translated' : 'raw');
                                            setPreviewItem({
                                              type: 'table',
                                              data: req.tableData,
                                              translatedData: req.translatedTableData,
                                              summary: req.tableSummary,
                                              title: req.text,
                                              reqItem: req,
                                            });
                                          }
                                        }}
                                        className="bg-brand-primary/10 text-brand-primary hover:bg-brand-primary/20 type-caption font-medium px-1.5 py-0.5 rounded border border-brand-primary/20 cursor-pointer transition-colors"
                                      >
                                        표 보기
                                      </button>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleTranslateSingleTable(req);
                                        }}
                                        className="bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-accent/20 type-caption font-medium px-1.5 py-0.5 rounded border border-accent/25 cursor-pointer transition-colors flex items-center gap-0.5"
                                      >
                                        <Sparkles className="w-2.5 h-2.5" />
                                        {req.translatedTableData ? '표 재번역' : '표 번역'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setFlattenModalItem(req);
                                        }}
                                        className="bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-accent/20 type-caption font-medium px-1.5 py-0.5 rounded border border-accent/25 cursor-pointer transition-colors flex items-center gap-0.5"
                                      >
                                        <Layers className="w-2.5 h-2.5" />
                                        단문화 변환
                                      </button>
                                    </span>
                                  )}
                                  {req.contentType === 'image' && <span onClick={() => { if (req.assetPath) setPreviewItem({ type: 'image', data: req.assetPath, title: req.text }); }} className="inline-block bg-chart-6/10 text-chart-6 hover:bg-chart-6/20 type-caption px-1.5 py-0.5 rounded border border-chart-6/20 mr-1.5 mb-0.5 align-middle cursor-pointer transition-colors">그림 보기</span>}
                                  {req.tableSummary ? (
                                    <span className="font-semibold text-brand-primary">{req.tableSummary}</span>
                                  ) : (
                                    req.text
                                  )}
                                </span>
                              )}
                              <div className="flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0 pt-0.5" onDoubleClick={(e) => e.stopPropagation()}>
                                <div className="flex flex-col gap-0.5">
                                  <button
                                    onClick={(e) => { e.stopPropagation(); handleMergeUp(originalIndex, false); }}
                                    disabled={originalIndex === 0}
                                    title="이전 문장과 합치기"
                                    className="p-0.5 text-brand-on-surface-variant hover:text-brand-primary hover:bg-brand-primary/10 rounded disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-brand-on-surface-variant transition-colors"
                                  >
                                    <ArrowUp className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={(e) => { e.stopPropagation(); handleMergeDown(originalIndex, false); }}
                                    disabled={originalIndex === sentences.length - 1}
                                    title="다음 문장과 합치기"
                                    className="p-0.5 text-brand-on-surface-variant hover:text-brand-primary hover:bg-brand-primary/10 rounded disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-brand-on-surface-variant transition-colors"
                                  >
                                    <ArrowDown className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                                <div className="flex flex-col gap-0.5">
                                  <button
                                    onClick={(e) => { e.stopPropagation(); handleMergeUp(originalIndex, true); }}
                                    disabled={originalIndex === 0}
                                    title="이전 문장과 합치기 (줄바꿈)"
                                    className="p-0.5 text-brand-on-surface-variant hover:text-brand-primary hover:bg-brand-primary/10 rounded disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-brand-on-surface-variant transition-colors"
                                  >
                                    <CornerLeftUp className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={(e) => { e.stopPropagation(); handleMergeDown(originalIndex, true); }}
                                    disabled={originalIndex === sentences.length - 1}
                                    title="다음 문장과 합치기 (줄바꿈)"
                                    className="p-0.5 text-brand-on-surface-variant hover:text-brand-primary hover:bg-brand-primary/10 rounded disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-brand-on-surface-variant transition-colors"
                                  >
                                    <CornerLeftDown className="w-3.5 h-3.5" />
                                  </button>
                                </div>

                              </div>
                            </div>

                          )}
                        </td>
                      ),
                      translation: (
                        <td key="translation" tabIndex={0} data-col-id="translation"
                          className={`py-1.5 px-4 align-top border-l border-brand-outline-variant relative group pt-2 type-body ${req.translatedText ? 'text-brand-success' : textColorClass}`}
                          style={{ paddingLeft: `${(depthMap.get(req.id) || 0) * 1.5 + 1}rem`, width: colWidths.translation, minWidth: colWidths.translation, maxWidth: colWidths.translation, wordWrap: 'break-word', whiteSpace: 'normal' }}
                          onDoubleClick={(e) => { e.stopPropagation(); startTranslationEditing(originalIndex); }}
                        >
                          <div className="leading-relaxed text-brand-on-surface min-h-[2rem]">
                            {req.isTableFlattened && req.tableRowMeta ? (
                              <div className="w-full flex flex-col py-0.5 gap-0.5 text-xs select-text">
                                {(() => {
                                  const isFirstChild = originalIndex === 0 || sentences[originalIndex - 1]?.parentTableId !== req.parentTableId || !sentences[originalIndex - 1]?.isTableFlattened;
                                  return isFirstChild ? (
                                    <div
                                      className="grid gap-2 px-2 py-1 bg-brand-surface-highest/80 text-brand-on-surface-variant font-bold rounded type-caption border border-brand-outline/60 shadow-xs mb-0.5"
                                      style={{ gridTemplateColumns: req.tableRowMeta.colWidthRatios.map(r => `${r}fr`).join(' ') }}
                                    >
                                      {req.tableRowMeta.headers.map((h, i) => (
                                        <div key={i} className="truncate tracking-tight">{h}</div>
                                      ))}
                                    </div>
                                  ) : null;
                                })()}
                                <div
                                  className="grid gap-2 px-2 py-1 items-start bg-brand-surface/40 hover:bg-brand-surface-high/40 rounded border border-transparent hover:border-brand-outline-variant/40 transition-colors"
                                  style={{ gridTemplateColumns: req.tableRowMeta.colWidthRatios.map(r => `${r}fr`).join(' ') }}
                                >
                                  {req.tableRowMeta.cells.map((cell, cIdx) => (
                                    <div key={cIdx} className="break-words leading-relaxed text-brand-success type-grid-cell font-medium">
                                      {cell || '-'}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ) : editingTranslationIndex === originalIndex ? (
                              <InlineEditor 
                                initialText={req.translatedText || ''}
                                onSave={(newText) => handleTranslationEditSave(originalIndex, newText)}
                                onCancel={handleTranslationEditCancel}
                              />
                            ) : req.translatedText ? (
                              <div className="flex justify-between items-start gap-4">
                                <div className="whitespace-pre-wrap flex-1 text-brand-success font-medium">{req.translatedText}</div>
                                <div className="flex items-center gap-1" onDoubleClick={(e) => e.stopPropagation()}>
                                  <button
                                    onClick={(e) => { e.stopPropagation(); updateRequirement(originalIndex, 'translationLocked', !req.translationLocked); }}
                                    className="p-1 text-brand-on-surface-variant hover:text-brand-primary hover:bg-brand-primary/10 rounded transition-colors"
                                    title={req.translationLocked ? "번역 잠금 해제" : "번역 잠금"}
                                  >
                                    {req.translationLocked ? <Lock className="w-3.5 h-3.5 text-brand-primary" /> : <Unlock className="w-3.5 h-3.5" />}
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex justify-between items-start gap-4">
                                <div className="text-brand-on-surface-variant/60 flex-1 whitespace-pre-wrap">{req.tableSummary || req.text}</div>
                          {req.llmDecision && (
                            <div className="mt-2 type-caption bg-brand-tertiary/10 text-brand-tertiary p-1.5 rounded border border-brand-tertiary/20">
                                <strong>[LLM 자동 분류]</strong> {req.llmDecision.chapter} {req.llmDecision.section && `> ${req.llmDecision.section}`}<br/>
                                <span className="opacity-80">근거: {req.llmDecision.rationale} (신뢰도: {(req.llmDecision.confidence! * 100).toFixed(0)}%)</span>
                            </div>
                          )}
                                <div className="flex items-center gap-1" onDoubleClick={(e) => e.stopPropagation()}>
                                  <button
                                    onClick={(e) => { e.stopPropagation(); updateRequirement(originalIndex, 'translationLocked', !req.translationLocked); }}
                                    className="p-1 text-brand-on-surface-variant hover:text-brand-primary hover:bg-brand-primary/10 rounded transition-colors"
                                    title={req.translationLocked ? "번역 잠금 해제" : "번역 잠금"}
                                  >
                                    {req.translationLocked ? <Lock className="w-3.5 h-3.5 text-brand-primary" /> : <Unlock className="w-3.5 h-3.5" />}
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        </td>
                      ),
                      debugReason: (
                        <td key="debugReason" tabIndex={0} data-col-id="debugReason" className={`py-1.5 px-4 align-top border-l border-brand-outline-variant type-caption text-brand-on-surface-variant break-all ${!(isDebugMode || pdfDebugMode) && 'hidden'}`} style={{ width: colWidths.debugReason, minWidth: colWidths.debugReason, maxWidth: colWidths.debugReason, wordWrap: 'break-word', whiteSpace: 'normal' }}>
                          {(req as any).debugInfo?.reason || ''}
                        </td>
                      ),
                      debugYGap: (
                        <td key="debugYGap" tabIndex={0} data-col-id="debugYGap" className={`py-1.5 px-4 align-top border-l border-brand-outline-variant text-center type-caption tabular-nums text-brand-on-surface-variant ${!(isDebugMode || pdfDebugMode) && 'hidden'}`} style={{ width: colWidths.debugYGap, minWidth: colWidths.debugYGap, maxWidth: colWidths.debugYGap }}>
                          {(req as any).debugInfo?.y_gap || ''}
                        </td>
                      ),
                      debugXIndent: (
                        <td key="debugXIndent" tabIndex={0} data-col-id="debugXIndent" className={`py-1.5 px-4 align-top border-l border-brand-outline-variant text-center type-caption tabular-nums text-brand-on-surface-variant ${!(isDebugMode || pdfDebugMode) && 'hidden'}`} style={{ width: colWidths.debugXIndent, minWidth: colWidths.debugXIndent, maxWidth: colWidths.debugXIndent }}>
                          {(req as any).debugInfo?.x_indent || ''}
                        </td>
                      ),
                      pageNumber: (
                        <td key="pageNumber" tabIndex={0} data-col-id="pageNumber" className={`py-1.5 px-4 font-sans ${textColorClass} align-top border-l border-brand-outline-variant text-center break-all text-xs tabular-nums pt-2.5 transition-colors`} style={{ width: colWidths.pageNumber, minWidth: colWidths.pageNumber, maxWidth: colWidths.pageNumber, wordWrap: 'break-word', whiteSpace: 'normal' }}>
                          {req.pageNumber ? `${req.pageNumber}p` : '-'}
                        </td>
                      ),
                      
                      status: (
                        <td key="status" tabIndex={0} data-col-id="status" className="py-1.5 px-4 align-top border-l border-brand-outline-variant pt-2" style={{ width: colWidths.status, minWidth: colWidths.status, maxWidth: colWidths.status }}>
                          <select
                            value={req.status || '대기'}
                            onChange={(e) => updateRequirement(originalIndex, 'status', e.target.value as any)}
                            className={`w-full text-xs border border-brand-outline rounded focus:outline-none focus:border-brand-primary p-1.5 ${req.status === '완료' ? 'bg-brand-success/10 text-brand-success border-brand-success/30' : req.status === '진행중' ? 'bg-brand-primary/10 text-brand-primary border-brand-primary/30' : 'bg-brand-surface-lowest text-brand-on-surface'}`}
                          >
                            {REQ_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                          </select>
                        </td>
                      ),
                      wbsGroup: (
                        <td key="wbsGroup" tabIndex={0} data-col-id="wbsGroup" className="py-1.5 px-4 align-top border-l border-brand-outline-variant pt-2" style={{ width: colWidths.wbsGroup, minWidth: colWidths.wbsGroup, maxWidth: colWidths.wbsGroup }}>
                          <select
                            value={req.wbsGroup}
                            onChange={(e) => updateRequirement(originalIndex, 'wbsGroup', e.target.value)}
                            className={`w-full text-xs border border-brand-outline rounded bg-brand-surface-lowest focus:outline-none focus:border-brand-primary p-1.5 ${isAssigned ? 'text-brand-on-surface opacity-40' : 'text-brand-on-surface'}`}
                          >
                            <option value="">그룹 선택</option>
                            {WBS_GROUPS.map(g => <option key={g} value={g}>{g}</option>)}
                          </select>
                        </td>
                      ),
                      assignee: (
                        <td key="assignee" tabIndex={0} data-col-id="assignee" className="py-1.5 px-4 align-top border-l border-brand-outline-variant pt-2" style={{ width: colWidths.assignee, minWidth: colWidths.assignee, maxWidth: colWidths.assignee }}>
                          <select
                            value={req.assignee}
                            onChange={(e) => updateRequirement(originalIndex, 'assignee', e.target.value)}
                            className={`w-full text-xs border border-brand-outline rounded bg-brand-surface-lowest focus:outline-none focus:border-brand-primary p-1.5 ${isAssigned ? 'text-brand-on-surface opacity-40' : 'text-brand-on-surface'}`}
                          >
                            <option value="">담당자 선택</option>
                            {assignees.map(a => <option key={a} value={a}>{a}</option>)}
                            {req.assignee && !assignees.includes(req.assignee) && (
                              <option value={req.assignee}>{req.assignee} (미등록)</option>
                            )}
                          </select>
                        </td>
                      ),
                      delete: (
                        <td key="delete" tabIndex={0} data-col-id="delete" className="py-1.5 px-4 align-top border-l border-brand-outline-variant pt-2 text-center" style={{ width: colWidths.delete, minWidth: colWidths.delete, maxWidth: colWidths.delete }}>
                          <button 
                            onClick={(e) => { e.stopPropagation(); handleDeleteRow(originalIndex); }}
                            className="p-1.5 text-brand-error/70 hover:text-brand-error hover:bg-brand-error/10 rounded transition-colors"
                            title="행 삭제"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      )
                    };
                    
                    return (
                      <>
                        {columnOrder.filter(c => c !== 'parentId').map(col => renderers[col])}
                      </>
                    );
                  }}
                />
              </div>
            </section>
          )}
        </main>
        </div>

        {/* Footer */}
        <footer className="mt-8 pt-4 border-t border-brand-outline-variant flex justify-between items-center flex-shrink-0">
          <div className="flex items-center gap-4">
            <button 
              onClick={() => {
                if (window.confirm("수정한 데이터를 요구조건 분석 탭으로 보냅니다. 계속하시겠습니까?")) {
                  if (onExportToRequirements) {
                    onExportToRequirements(sentences.map(req => ({
                      korean: req.translatedText,
                      english: req.text,
                      title: req.tableSummary || req.translatedText || req.text,
                      assignee: req.assignee,
                      wbsGroup: req.wbsGroup,
                      headingLevel: req.headingLevel,
                      serialNumber: req.serialNumber || req.no,
                      contentType: req.contentType,
                      tableData: req.tableData,
                      translatedTableData: req.translatedTableData,
                      tableSummary: req.tableSummary,
                      colWidthRatios: req.colWidthRatios,
                      isTableFlattened: req.isTableFlattened,
                      parentTableId: req.parentTableId,
                      tableRowMeta: req.tableRowMeta,
                      assetPath: req.assetPath
                    })));
                    alert("요구조건 분석 탭으로 성공적으로 이관되었습니다.");
                  } else {
                    alert("이관 함수가 연결되지 않았습니다.");
                  }
                }
              }}
              disabled={sentences.length === 0}
              className="flex items-center gap-2 px-4 py-2 bg-brand-success text-[var(--fg-primary)] rounded-lg hover:bg-brand-success-container transition-colors font-medium shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <ArrowRight className="w-4 h-4" /> 요구조건 분석 탭으로 이관
            </button>
            <button 
              onClick={handleSaveJson}
              disabled={sentences.length === 0}
              className="flex items-center gap-2 px-4 py-2 bg-brand-primary/10 text-brand-primary rounded-lg hover:bg-brand-primary/20 transition-colors font-medium border border-brand-primary/20 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Download className="w-4 h-4" /> JSON 저장
            </button>
            <button 
              onClick={handleLoadJson}
              className="flex items-center gap-2 px-4 py-2 bg-brand-surface-highest text-brand-on-surface rounded-lg hover:bg-brand-outline-variant transition-colors font-medium border border-brand-outline"
            >
              <Upload className="w-4 h-4" /> JSON 불러오기
            </button>
            <button 
              onClick={handleDownloadApp}
              disabled={isExporting}
              className="flex items-center gap-2 px-3 py-1.5 bg-brand-surface hover:bg-brand-surface-highest disabled:opacity-50 disabled:cursor-not-allowed text-brand-on-surface text-xs font-medium rounded-md transition-colors border border-brand-outline"
              title="현재 앱을 단일 HTML 파일로 다운로드합니다 (오프라인 구동용)"
            >
              {isExporting ? <Loader2 className="w-3.5 h-3.5 animate-spin text-brand-primary" /> : <Code className="w-3.5 h-3.5 text-brand-on-surface-variant" />}
              {isExporting ? '빌드 중...' : 'HTML로 앱 내보내기'}
            </button>
            <div className="hidden md:flex items-center gap-3 type-caption sm:text-xs font-medium uppercase tracking-wider text-brand-on-surface-variant">
              <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 bg-brand-success rounded-full"></span> System Ready</span>
              <span className="w-1 h-1 bg-[var(--sys-brand-outline)] rounded-full"></span>
              <span>Local Offline Engine</span>
            </div>
          </div>
          <div className="type-caption sm:text-xs font-mono text-brand-on-surface-variant">
            v1.0.0
          </div>
        </footer>
      </div>

      {/* Assignee Modal */}
      {isAssigneeModalOpen && (
        <div className="fixed inset-0 bg-[rgba(15,23,42,0.50)] flex items-center justify-center z-50 p-4">
          <div className="bg-brand-surface-lowest border border-brand-outline rounded-xl w-full max-w-sm shadow-2xl flex flex-col max-h-[80vh]">
            <div className="flex justify-between items-center p-4 border-b border-brand-outline-variant">
              <h3 className="font-semibold text-brand-on-surface flex items-center gap-2">
                <Users className="w-4 h-4" />
                담당자 관리
              </h3>
              <button onClick={() => setIsAssigneeModalOpen(false)} className="p-1 hover:bg-brand-surface-high rounded text-brand-on-surface-variant hover:text-brand-on-surface transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>
            
            <div className="p-4 flex-1 overflow-y-auto">
              <div className="flex gap-2 mb-4">
                <input
                  type="text"
                  value={newAssignee}
                  onChange={(e) => setNewAssignee(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') handleAddAssignee(); }}
                  placeholder="새 담당자 이름"
                  className="flex-1 text-sm border border-brand-outline rounded bg-transparent focus:outline-none focus:border-brand-primary p-2 text-brand-on-surface placeholder-[var(--sys-brand-on-surface-variant)]"
                />
                <button
                  onClick={handleAddAssignee}
                  disabled={!newAssignee.trim() || assignees.includes(newAssignee.trim())}
                  className="flex items-center gap-1 px-3 py-2 bg-brand-primary text-accent-on text-sm rounded hover:bg-brand-primary-container disabled:opacity-50 transition-colors"
                >
                  <UserPlus className="w-4 h-4" />
                  추가
                </button>
              </div>
              
              <ul className="space-y-2">
                {assignees.map(assignee => (
                  <li key={assignee} className="flex justify-between items-center bg-brand-surface-high border border-brand-outline-variant rounded p-2 px-3 text-sm">
                    {editingAssignee === assignee ? (
                      <div className="flex items-center gap-2 flex-1 mr-2">
                        <input
                          type="text"
                          value={editingAssigneeText}
                          onChange={(e) => setEditingAssigneeText(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter') handleEditAssigneeSave(assignee); }}
                          autoFocus
                          className="flex-1 text-sm border border-brand-outline rounded bg-brand-surface-lowest focus:outline-none focus:border-brand-primary p-1 text-brand-on-surface"
                        />
                        <button
                          onClick={() => handleEditAssigneeSave(assignee)}
                          className="p-1 text-brand-primary hover:bg-brand-primary/10 rounded transition-colors"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setEditingAssignee(null)}
                          className="p-1 text-brand-on-surface-variant hover:bg-brand-surface-highest rounded transition-colors"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <span className="text-brand-on-surface font-medium flex-1 cursor-pointer" onDoubleClick={() => handleEditAssigneeStart(assignee)}>{assignee}</span>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => handleEditAssigneeStart(assignee)}
                            className="p-1 text-brand-on-surface-variant hover:text-brand-primary hover:bg-brand-primary/10 rounded transition-colors"
                            title="담당자 수정"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleRemoveAssignee(assignee)}
                            className="p-1 text-brand-on-surface-variant hover:text-[var(--status-danger-fg)] hover:bg-[var(--status-danger-soft-bg)] rounded transition-colors"
                            title="담당자 삭제"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </li>
                ))}
                {assignees.length === 0 && (
                  <div className="text-center py-4 text-xs text-brand-on-surface-variant">
                    등록된 담당자가 없습니다.
                  </div>
                )}
              </ul>
            </div>
          </div>
        </div>
      )}
      </>
      )}

      {drmError && (
        <div className="fixed inset-0 bg-[rgba(15,23,42,0.50)] flex items-center justify-center z-50 p-4">
          <div className="bg-brand-surface-lowest border border-brand-outline rounded-xl w-full max-w-sm shadow-2xl flex flex-col p-6 items-center text-center">
            <div className="w-12 h-12 rounded-full bg-[var(--status-danger-soft-bg)] flex items-center justify-center mb-4 text-[var(--status-danger-fg)]">
              <Lock className="w-6 h-6" />
            </div>
            <h3 className="font-semibold text-lg text-brand-on-surface mb-2">DRM 보호 문서</h3>
            <p className="text-sm text-brand-on-surface-variant mb-6">
              해당 PDF 파일은 DRM이 걸려 있거나 비밀번호로 보호되어 있어 파일을 읽을 수 없습니다.<br/><br/>
              암호화가 해제된 문서를 업로드해주세요.
            </p>
            <button
              onClick={() => setDrmError(false)}
              className="w-full py-2 bg-brand-surface-highest text-brand-on-surface rounded hover:bg-brand-outline transition-colors"
            >
              닫기
            </button>
          </div>
        </div>
      )}

            {/* Progress & Status Modal */}
      {progressModalOpen && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-brand-surface-lowest/80 backdrop-blur-md p-4 transition-all">
          <div className="bg-brand-surface rounded-2xl shadow-2xl w-[1200px] max-w-[95vw] flex flex-col overflow-hidden border border-brand-outline">
            
            {/* Header */}
            <div className="flex flex-col px-8 py-6 border-b border-brand-outline-variant bg-brand-surface-low/30">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="font-bold text-xl text-brand-on-surface flex items-center gap-2">
                    <Zap className={`w-6 h-6 ${isTaskFinished ? 'text-[var(--status-success-fg)]' : 'text-brand-primary animate-pulse'}`} />
                    AI 기반 문서 구조화 분석 (전문가용 계측 대시보드)
                  </h3>
                  <p className="text-sm text-brand-on-surface-variant font-medium mt-1">
                    {isTaskFinished 
                      ? "분석이 성공적으로 완료되었습니다. 추출된 데이터를 확인하세요." 
                      : (pythonEnvMessage || pipelineState.tick?.message || "지정된 파이프라인에 따라 문서를 스캔하고 계층을 분석하고 있습니다...")}
                  </p>
                </div>
                {isTaskFinished && !error && (
                  <button onClick={() => setProgressModalOpen(false)} className="px-4 py-2 bg-brand-primary text-accent-on font-medium rounded-lg hover:bg-accent-hover transition-colors shadow-sm">
                    완료 및 결과 확인
                  </button>
                )}
                {error && (
                  <button onClick={() => setProgressModalOpen(false)} className="px-4 py-2 bg-brand-error text-[var(--fg-primary)] font-medium rounded-lg hover:bg-brand-error/90 transition-colors shadow-sm">
                    에러 확인 (닫기)
                  </button>
                )}
              </div>
              
              {/* Error Banner inside Modal */}
              {error && (
                <div className="mx-8 mt-4 p-4 bg-brand-error/10 border border-brand-error/20 rounded-xl flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 flex-shrink-0 text-brand-error mt-0.5" />
                  <div>
                    <h3 className="font-semibold text-sm mb-1 text-brand-error">분석 중 오류 발생</h3>
                    <p className="text-sm text-brand-error/80 whitespace-pre-wrap">{error}</p>
                  </div>
                </div>
              )}
              
              {/* 6단계 스테퍼 */}
              <div className="flex items-center justify-between w-full mt-4 relative px-4">
                {[
                  { id: 'init', label: '문서열기' },
                  { id: 'layer', label: '레이어검증' },
                  { id: 'profile', label: '프로파일링' },
                  { id: 'pages', label: '페이지분석' },
                  { id: 'llm', label: 'LLM보완' },
                  { id: 'finalize', label: '검증출력' }
                ].map((step, index, arr) => {
                  const phases = arr.map(a => a.id);
                  const currentIndex = phases.indexOf(pipelineState.phase || 'init');
                  const stepIndex = index;
                  
                  const isCompleted = (isTaskFinished && !error) || stepIndex < currentIndex;
                  const isActive = (!isTaskFinished || !!error) && stepIndex === currentIndex;
                  
                  return (
                    <React.Fragment key={step.id}>
                      <div className="flex flex-col items-center flex-1">
                        <div className={`flex items-center justify-center w-full px-2 py-1.5 rounded-md border text-xs font-bold transition-all shadow-sm ${
                          isCompleted ? 'bg-[var(--status-success-soft-bg)] text-[var(--status-success-fg)] border-[var(--status-success-border)]' :
                          isActive ? 'bg-brand-primary/10 text-brand-primary border-brand-primary/30 ring-2 ring-brand-primary/20' :
                          'bg-brand-surface border-brand-outline-variant text-brand-on-surface-variant'
                        }`}>
                          <span className={`mr-1.5 flex items-center justify-center w-4 h-4 rounded-full type-caption tabular-nums ${
                            isCompleted ? 'bg-[var(--status-success-fg)] text-[var(--fg-primary)]' :
                            isActive ? 'bg-brand-primary text-accent-on animate-pulse' :
                            'bg-brand-outline-variant text-brand-surface'
                          }`}>
                            {isCompleted ? '✓' : stepIndex + 1}
                          </span>
                          {step.label}
                        </div>
                      </div>
                      {index < arr.length - 1 && (
                        <div className="flex items-center justify-center px-1 text-brand-outline-variant">
                          <ChevronRight className={`w-4 h-4 ${isCompleted ? 'text-[var(--status-success-fg)]' : isActive ? 'text-brand-primary' : 'text-brand-outline-variant'}`} />
                        </div>
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            </div>
            {/* Content Area */}
            <div className="flex flex-col md:flex-row p-6 gap-6 bg-brand-surface-lowest h-[700px]">
              
              {/* Column 1: Stats & Progress */}
              <div className="w-full md:w-4/12 flex flex-col gap-6">
                <div className="flex flex-col gap-2">
                  <div className="flex items-end justify-between">
                    <span className="text-sm font-bold text-brand-on-surface">전체 진행률</span>
                    <span className="text-2xl font-bold tabular-nums text-brand-primary">{processingProgress?.current || 0}%</span>
                  </div>
                  <div className="w-full h-3 bg-brand-surface border border-brand-outline-variant rounded-full overflow-hidden shadow-inner">
                    <div 
                      className={`h-full rounded-full transition-all duration-300 ease-out ${isTaskFinished ? 'bg-[var(--status-success-fg)]' : 'bg-brand-primary relative overflow-hidden'}`}
                      style={{ width: `${processingProgress?.current || 0}%` }}
                    >
                      {!isTaskFinished && <div className="absolute inset-0 bg-[var(--surface-subtle)] animate-pulse"></div>}
                    </div>
                  </div>
                </div>

                {/* 정합성 원장 (Ledger) */}
                <div className="flex-1 bg-brand-surface rounded-xl border border-brand-outline-variant p-4 shadow-sm flex flex-col overflow-y-auto custom-scrollbar">
                  <h4 className="text-sm font-bold text-brand-on-surface-variant uppercase tracking-wider mb-4 flex items-center gap-2">
                    <BarChartIcon className="w-4 h-4" /> 정합성 원장 (Ledger)
                  </h4>
                  <div className="space-y-4 font-mono type-grid-cell tabular-nums mb-6">
                    <div className="flex justify-between items-center text-brand-on-surface font-semibold bg-brand-surface-highest p-3 rounded-lg text-sm">
                      <span>총 원문(Raw) 문자수</span>
                      <span>{pipelineState.ledger.raw.toLocaleString()}</span>
                    </div>
                    
                    <div className="pl-4 space-y-3 text-brand-on-surface-variant border-l-2 border-brand-outline-variant">
                      <div className="flex justify-between items-center">
                        <span><span className="text-brand-success mr-2">(+)</span>본문 (Body)</span>
                        <span>{pipelineState.ledger.body.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span><span className="text-brand-success mr-2">(+)</span>표 (Table)</span>
                        <span>{pipelineState.ledger.table.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span><span className="text-brand-success mr-2">(+)</span>캡션 (Caption)</span>
                        <span>{pipelineState.ledger.caption.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span><span className="text-brand-tertiary mr-2">(-)</span>머리말/꼬리말</span>
                        <span>{pipelineState.ledger.header_footer.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span><span className="text-brand-tertiary mr-2">(-)</span>페이지 번호</span>
                        <span>{pipelineState.ledger.page_number.toLocaleString()}</span>
                      </div>
                    </div>

                    <div className="flex flex-col pt-4 border-t-2 border-brand-outline-variant font-bold gap-3">
                      <div className="flex justify-between items-center">
                        <span className="text-brand-on-surface type-section-title font-bold tracking-tight">구조 누수 (버려진 원문)</span>
                        <span className={`font-bold tabular-nums text-2xl tracking-tighter ${pipelineState.ledger.unknown > 0 ? "text-brand-error" : "text-brand-success"}`}>
                          {pipelineState.ledger.unknown.toLocaleString()} <span className="text-sm font-bold opacity-80">자</span>
                        </span>
                      </div>
                      <p className="type-caption text-brand-on-surface-variant/80 font-medium leading-relaxed bg-brand-surface-highest p-3 rounded-md">
                        ※ 추출된 본문, 표, 그리고 의도적 제외(머리말 등)를 모두 제외하고 남은 미분류 텍스트입니다.<br/>총 원문 문자수와 연계되어 계산됩니다.
                      </p>
                    </div>
                  </div>
                </div>

                {/* 추출 지표 (독립 모듈) */}
                {pipelineStats && (
                  <div className="bg-brand-surface rounded-xl border border-brand-outline-variant p-4 shadow-sm flex flex-col">
                    <h4 className="text-sm font-bold text-brand-on-surface-variant uppercase tracking-wider mb-4 flex items-center gap-2">
                      <BarChartIcon className="w-4 h-4" /> 추출 지표 (Analytics)
                    </h4>
                    <div className="flex flex-col gap-4 bg-brand-surface-highest p-4 rounded-lg border border-brand-outline-variant/50">
                      <div className="flex flex-col gap-1">
                        <div className="flex justify-between items-center">
                          <span className="type-grid-cell font-semibold text-brand-on-surface flex items-center gap-1">
                            문서 정합성 (Match Rate)
                            <AlertCircle className="w-3.5 h-3.5 text-brand-outline cursor-help" />
                          </span>
                          <span className={`text-lg font-bold tabular-nums px-3 py-1 rounded-full ${pipelineStats.match_rate >= 95 ? 'bg-[var(--status-success-soft-bg)] text-[var(--status-success-fg)] border border-[var(--status-success-border)]' : 'bg-[var(--status-warning-soft-bg)] text-[var(--status-warning-fg)] border border-[var(--status-warning-border)]'}`}>{pipelineStats.match_rate}%</span>
                        </div>
                        {pipelineStats.total_raw_chars > 0 && (
                          <div className="type-caption tabular-nums text-brand-on-surface-variant flex flex-col mt-3 gap-1.5 p-2 bg-[var(--surface-subtle)] rounded-md">
                            <span className="font-medium">• 계산식: (추출: {pipelineStats.total_extracted_chars.toLocaleString()}자 / 원본: {pipelineStats.total_raw_chars.toLocaleString()}자)</span>
                            {pipelineStats.intentionally_removed_chars > 0 && <span className="font-medium">• 의도적 제외: {pipelineStats.intentionally_removed_chars.toLocaleString()}자</span>}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
              
              {/* Column 2: AnalysisProfileView (독립화) */}
              <div className="w-full md:w-4/12 flex flex-col h-full overflow-y-auto custom-scrollbar pr-2">
                {(pipelineStats?.documentProfile || pipelineState.profile) ? (
                  <AnalysisProfileView 
                    profile={pipelineStats?.documentProfile || pipelineState.profile} 
                    aiCount={pipelineStats?.llm_refined_blocks || pipelineState.counters.ai} 
                  />
                ) : (
                  <div className="flex-1 bg-brand-surface rounded-xl border border-brand-outline-variant p-6 flex flex-col items-center justify-center text-center">
                    <Activity className="w-8 h-8 text-brand-outline-variant mb-4 opacity-50" />
                    <p className="text-sm font-semibold text-brand-on-surface-variant">추가 분석 정보 대기 중...</p>
                    <p className="text-xs text-brand-outline-variant mt-2">문서 프로파일링이 완료되면 이 곳에 구조 정보가 독립적으로 표시됩니다.</p>
                  </div>
                )}
              </div>

              {/* Column 3: Terminal Log Stream */}
              <div className="w-full md:w-4/12 flex flex-col h-full overflow-hidden bg-[var(--surface-canvas)] rounded-xl border border-[var(--border-default)] shadow-inner font-mono">
                <div className="flex items-center justify-between px-4 py-3 bg-[var(--surface-subtle)] border-b border-[var(--border-default)]">
                  <div className="flex items-center gap-2">
                    <Code className="w-4 h-4 text-[var(--status-success-fg)]" />
                    <h4 className="text-xs font-bold text-[var(--fg-primary)] uppercase tracking-wider">실시간 디버그 스트림</h4>
                  </div>
                  <div className="flex gap-1.5">
                    <div className="w-2.5 h-2.5 rounded-full bg-[var(--status-danger-fg)]"></div>
                    <div className="w-2.5 h-2.5 rounded-full bg-[var(--status-warning-fg)]"></div>
                    <div className="w-2.5 h-2.5 rounded-full bg-[var(--status-success-fg)]"></div>
                  </div>
                </div>
                
                <div className="flex items-center gap-4 px-4 py-2 bg-[var(--surface-default)] border-b border-[var(--border-default)] type-caption">
                  <button 
                    onClick={() => setActiveLogTab('terminal')} 
                    className={`transition-colors font-semibold ${activeLogTab === 'terminal' ? 'text-[var(--status-success-fg)]' : 'text-[var(--fg-muted)] hover:text-[var(--fg-secondary)]'}`}
                  >
                    Python STDOUT
                  </button>
                  <button 
                    onClick={() => setActiveLogTab('events')} 
                    className={`transition-colors font-semibold flex items-center gap-1.5 ${activeLogTab === 'events' ? 'text-[var(--status-warning-fg)]' : 'text-[var(--fg-muted)] hover:text-[var(--fg-secondary)]'}`}
                  >
                    JSONL Events
                    <span className="bg-[var(--surface-subtle)] type-caption tabular-nums px-1.5 py-0.5 rounded-full text-[var(--fg-secondary)]">{pipelineState.events.length}</span>
                  </button>
                </div>
                
                {activeLogTab === 'events' && (
                  <div className="flex-1 p-2 bg-[var(--surface-canvas)] h-full relative">
                    {pipelineState.events.length === 0 ? (
                      <div className="absolute inset-0 flex items-center justify-center text-[var(--fg-muted)] text-xs italic">
                        이벤트 로그 대기 중...
                      </div>
                    ) : (
                      <Virtuoso
                        data={pipelineState.events}
                        initialTopMostItemIndex={0}
                        itemContent={(index, ev) => (
                          <div className={`p-2 mb-1.5 rounded border ${ev.type === 'notice' && ev.level === 'warn' ? 'border-[var(--status-warning-border)] bg-[var(--status-warning-soft-bg)]' : ev.type === 'notice' && ev.level === 'error' ? 'border-[var(--status-danger-border)] bg-[var(--status-danger-soft-bg)]' : 'border-[var(--border-default)] bg-[var(--surface-subtle)]'}`}>
                            <div className="flex justify-between items-start mb-1">
                              <span className={`font-bold type-caption ${ev.type === 'notice' && ev.level === 'warn' ? 'text-[var(--status-warning-fg)]' : ev.type === 'notice' && ev.level === 'error' ? 'text-[var(--status-danger-fg)]' : 'text-[var(--fg-primary)]'}`}>
                                [{ev.type.toUpperCase()}] {ev.action || ev.code}
                              </span>
                              {ev.page && <span className="text-[var(--fg-muted)] type-caption tabular-nums">Page {ev.page}</span>}
                            </div>
                            {ev.text && <div className="text-[var(--fg-secondary)] truncate mb-1 type-caption" title={ev.text}>{ev.text}</div>}
                            {ev.message && <div className="text-[var(--accent)] mt-1 whitespace-pre-wrap type-caption">{ev.message}</div>}
                          </div>
                        )}
                        followOutput={(isAtBottom) => isAtBottom ? 'smooth' : false}
                        className="h-full w-full custom-scrollbar"
                      />
                    )}
                  </div>
                )}
                
                {activeLogTab === 'terminal' && (
                  <div className="flex-1 p-2 bg-[var(--surface-canvas)] h-full relative">
                    {debugLogs.length === 0 ? (
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-[var(--fg-muted)] text-xs italic gap-2 p-4 text-center">
                        <div className="w-4 h-4 border-2 border-brand-primary border-t-transparent rounded-full animate-spin"></div>
                        <span>{pythonEnvMessage || 'Python 환경 준비 및 분석 대기 중...'}</span>
                      </div>
                    ) : (
                      <Virtuoso
                        data={debugLogs}
                        initialTopMostItemIndex={0}
                        itemContent={(index, log) => (
                          <div className="mb-1 flex gap-3 hover:bg-[var(--surface-subtle)] p-1 rounded transition-colors type-caption font-mono leading-relaxed">
                            <span className="text-[var(--accent)] shrink-0 opacity-70 tabular-nums">[{log.time}]</span>
                            <span className="break-all text-[var(--fg-secondary)]">{log.message}</span>
                          </div>
                        )}
                        followOutput={(isAtBottom) => isAtBottom ? 'smooth' : false}
                        className="h-full w-full custom-scrollbar"
                      />
                    )}
                  </div>
                )}
              </div>
            </div>
            <div className="mt-4 px-4 py-2 bg-[rgba(15,23,42,0.50)] text-[var(--fg-primary)] rounded-full pointer-events-auto flex items-center gap-4">
              <button onClick={(e) => { e.stopPropagation(); setPreviewPageNum(Math.max(1, previewPageNum - 1)); }} className="hover:text-brand-primary"><CornerLeftUp className="w-5 h-5 -rotate-90" /></button>
              <span className="font-medium text-sm">{previewPageNum} / {previewTotalPages}</span>
              <button onClick={(e) => { e.stopPropagation(); setPreviewPageNum(Math.min(previewTotalPages, previewPageNum + 1)); }} className="hover:text-brand-primary"><CornerLeftUp className="w-5 h-5 rotate-90" /></button>
            </div>
          </div>
        </div>
      )}

            {/* Environment Check Modal */}
      {showEnvCheckModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[rgba(15,23,42,0.50)] backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="bg-brand-surface border border-brand-outline-variant rounded-xl shadow-2xl w-full max-w-2xl flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="px-6 py-4 border-b border-brand-outline bg-brand-surface-high flex items-center justify-between">
              <h3 className="text-lg font-bold text-brand-on-surface">분석 환경 점검 및 추출 방식 안내</h3>
              <button 
                onClick={() => setShowEnvCheckModal(false)}
                className="text-brand-on-surface-variant hover:text-brand-on-surface transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 flex flex-col gap-6">
              
              {/* Environment Status */}
              <div className="flex flex-col gap-3">
                <h4 className="text-sm font-bold text-brand-on-surface-variant uppercase tracking-wide">내 PC 분석 환경 상태</h4>
                <div className="grid grid-cols-2 gap-4">
                  {/* Python Status */}
                  <div className={`p-4 rounded-lg border ${pythonEnvStatus === 'ok' ? 'bg-[var(--status-success-soft-bg)] border-[var(--status-success-border)]' : 'bg-[var(--status-danger-soft-bg)] border-[var(--status-danger-border)]'}`}>
                    <div className="flex justify-between items-start mb-2">
                      <div className="flex items-center gap-2">
                        {pythonEnvStatus === 'ok' ? <Check className="w-5 h-5 text-[var(--status-success-fg)]" /> : <AlertCircle className="w-5 h-5 text-[var(--status-danger-fg)]" />}
                        <span className={`font-bold ${pythonEnvStatus === 'ok' ? 'text-[var(--status-success-fg)]' : 'text-[var(--status-danger-fg)]'}`}>파이썬 (Python)</span>
                      </div>
                      <a href="#" onClick={(e) => { e.preventDefault(); alert('파이썬 설치 가이드 웹페이지로 이동합니다. (목업)'); }} className="text-xs font-medium text-brand-primary hover:underline">설치 방법</a>
                    </div>
                    <p className={`text-xs ${pythonEnvStatus === 'ok' ? 'text-success/80' : 'text-danger/80'}`}>
                      {pythonEnvStatus === 'ok' ? '로컬 파이썬 환경이 정상적으로 구성되어 있습니다.' : '파이썬이 감지되지 않았습니다. 서식 유지 및 고급 표 추출이 불가능합니다.'}
                    </p>
                  </div>
                  {/* LLM Status */}
                  <div className="p-4 rounded-lg border bg-[var(--status-success-soft-bg)] border-[var(--status-success-border)]">
                    <div className="flex justify-between items-start mb-2">
                      <div className="flex items-center gap-2">
                        <Check className="w-5 h-5 text-[var(--status-success-fg)]" />
                        <span className="font-bold text-[var(--status-success-fg)]">사용자 LLM 연동</span>
                      </div>
                      <a href="#" onClick={(e) => { e.preventDefault(); alert('LLM API Key 설정 가이드로 이동합니다. (목업)'); }} className="text-xs font-medium text-brand-primary hover:underline">설정 방법</a>
                    </div>
                    <p className="text-xs text-success/80">
                      시스템 LLM(또는 API 키) 환경이 정상 감지되었습니다. AI 보정 기능이 활성화됩니다.
                    </p>
                  </div>
                </div>
              </div>

              {/* Extraction Methods Explanation */}
              <div className="flex flex-col gap-3">
                <h4 className="text-sm font-bold text-brand-on-surface-variant uppercase tracking-wide">사용 가능한 추출 방식 안내</h4>
                <div className="flex flex-col gap-2">
                  <div className={`p-3 border rounded-md transition-all ${pythonEnvStatus !== 'ok' ? 'bg-brand-primary/5 border-brand-primary shadow-sm' : 'bg-brand-surface-lowest border-brand-outline opacity-40'}`}>
                    <div className={`font-bold text-sm mb-1 flex items-center gap-2 ${pythonEnvStatus !== 'ok' ? 'text-brand-primary' : 'text-brand-on-surface'}`}>
                      <FileText className={`w-4 h-4 ${pythonEnvStatus !== 'ok' ? 'text-brand-primary' : 'text-brand-on-surface-variant'}`} /> 일반 추출 (기본)
                      {pythonEnvStatus !== 'ok' && <span className="ml-auto type-caption bg-brand-primary text-accent-on px-2 py-0.5 rounded-full font-medium tracking-wide">활성화됨</span>}
                    </div>
                    <p className={`text-xs ${pythonEnvStatus !== 'ok' ? 'text-brand-primary/80' : 'text-brand-on-surface-variant'}`}>가장 빠르지만 표나 복잡한 서식이 깨질 수 있는 기본적인 텍스트 추출 방식입니다. (파이썬 미설치 시 기본 동작)</p>
                  </div>
                  <div className="p-3 border rounded-md bg-brand-surface-lowest border-brand-outline opacity-40">
                    <div className="font-bold text-brand-on-surface text-sm mb-1 flex items-center gap-2">
                      <Zap className="w-4 h-4 text-brand-on-surface-variant" /> 파이썬 추출 (고급)
                    </div>
                    <p className="text-xs text-brand-on-surface-variant">PyMuPDF 등 전문 라이브러리를 활용하여 표(Table), 폰트 크기, 문단 서식을 분석하고 원본의 구조를 최대한 유지합니다.</p>
                  </div>
                  <div className={`p-3 border rounded-md transition-all ${pythonEnvStatus === 'ok' ? 'bg-brand-primary/5 border-brand-primary shadow-sm' : 'bg-brand-surface-lowest border-brand-outline opacity-40'}`}>
                    <div className={`font-bold text-sm mb-1 flex items-center gap-2 ${pythonEnvStatus === 'ok' ? 'text-brand-primary' : 'text-brand-on-surface'}`}>
                      <Sparkles className={`w-4 h-4 ${pythonEnvStatus === 'ok' ? 'text-brand-primary' : 'text-brand-on-surface-variant'}`} /> 파이썬 + AI 추출 (권장)
                      {pythonEnvStatus === 'ok' && <span className="ml-auto type-caption bg-brand-primary text-accent-on px-2 py-0.5 rounded-full font-medium tracking-wide">최적 환경 적용</span>}
                    </div>
                    <p className={`text-xs ${pythonEnvStatus === 'ok' ? 'text-brand-primary/80' : 'text-brand-on-surface-variant'}`}>고급 파이썬 추출 결과물에 AI(LLM) 문맥 보정을 거쳐, 잘린 문단을 자연스럽게 이어붙이고 완벽한 번역 데이터를 생성합니다.</p>
                  </div>
                </div>
              </div>
            </div>
            
            <div className="px-6 py-4 border-t border-brand-outline bg-brand-surface-high flex justify-end gap-3">
              <button 
                onClick={() => setShowEnvCheckModal(false)}
                className="px-4 py-2 text-sm font-medium text-brand-on-surface hover:bg-brand-surface border border-transparent hover:border-brand-outline rounded-lg transition-colors"
              >
                닫기
              </button>
              <button 
                onClick={proceedWithTauriFileOpen}
                className="px-5 py-2 text-sm font-bold text-accent-on bg-brand-primary hover:bg-brand-primary-container rounded-lg transition-colors shadow-sm"
              >
                파일 선택하여 계속하기
              </button>
            </div>
          </div>
        </div>
      )}

      {isPdfSettingsModalOpen && (
        <div className="fixed inset-0 bg-[rgba(15,23,42,0.40)] flex items-center justify-center p-4 z-[9999] backdrop-blur-sm animate-fade-in">
          <div className="bg-brand-surface rounded-xl shadow-2xl w-[700px] max-w-[95vw] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-brand-outline bg-brand-surface-high flex items-center justify-between">
              <h3 className="text-lg font-bold text-brand-on-surface">PDF 분석 및 추출 설정</h3>
              <button 
                onClick={() => setIsPdfSettingsModalOpen(false)}
                className="text-brand-on-surface-variant hover:text-brand-on-surface p-1 rounded-full hover:bg-brand-surface"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 flex flex-col gap-8 bg-brand-bg/50">
              {/* Manual section */}
              <div className="bg-brand-surface-low border border-brand-outline rounded-lg p-5">
                <h4 className="font-semibold text-brand-on-surface mb-4 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="bg-brand-primary text-accent-on w-6 h-6 rounded-full inline-flex items-center justify-center text-sm">1</span>
                    페이지 범위 설정 (영역별 분석)
                  </div>
                  <button 
                    onClick={() => setShowAdvancedAnalysis(true)}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-surface border border-brand-primary/30 hover:bg-brand-primary/10 rounded-md text-sm text-brand-primary transition-colors font-medium shadow-sm"
                  >
                    <Settings2 className="w-4 h-4" /> 고급분석
                  </button>
                </h4>
                <p className="text-sm text-brand-on-surface-variant mb-4">
                  문서의 역할을 지정해 주시면 파이프라인이 구역에 맞게 문서를 최적화하여 추출합니다.
                  (범위를 0으로 두면 해당 설정은 무시됩니다.)
                </p>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-sm font-medium text-brand-on-surface flex items-center justify-between">
                      샘플링 분석 <span className="type-caption bg-brand-outline-variant px-1.5 rounded">프로파일 학습</span>
                    </label>
                    <div className="flex items-center gap-1">
                      <input type="number" min="1" value={pdfSampleStart} onChange={(e) => setPdfSampleStart(parseInt(e.target.value) || 1)} className="w-full px-2 py-1 border border-brand-outline rounded bg-brand-surface text-sm tabular-nums" placeholder="시작" />
                      <span className="text-brand-on-surface-variant text-sm">~</span>
                      <input type="number" min="1" value={pdfSampleEnd} onChange={(e) => setPdfSampleEnd(parseInt(e.target.value) || 10)} className="w-full px-2 py-1 border border-brand-outline rounded bg-brand-surface text-sm tabular-nums" placeholder="종료" />
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-sm font-medium text-brand-on-surface flex items-center justify-between">
                      제목 영역 <span className="type-caption bg-brand-outline-variant px-1.5 rounded">추출 제외</span>
                    </label>
                    <div className="flex items-center gap-1">
                      <input type="number" min="0" value={pdfTitleStart} onChange={(e) => setPdfTitleStart(parseInt(e.target.value) || 0)} className="w-full px-2 py-1 border border-brand-outline rounded bg-brand-surface text-sm tabular-nums" placeholder="시작" />
                      <span className="text-brand-on-surface-variant text-sm">~</span>
                      <input type="number" min="0" value={pdfTitleEnd} onChange={(e) => setPdfTitleEnd(parseInt(e.target.value) || 0)} className="w-full px-2 py-1 border border-brand-outline rounded bg-brand-surface text-sm tabular-nums" placeholder="종료" />
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-sm font-medium text-brand-on-surface flex items-center justify-between">
                      목차 영역 <span className="type-caption bg-brand-tertiary/10 text-brand-tertiary px-1.5 rounded">목차 유지</span>
                    </label>
                    <div className="flex items-center gap-1">
                      <input type="number" min="0" value={pdfTocStart} onChange={(e) => setPdfTocStart(parseInt(e.target.value) || 0)} className="w-full px-2 py-1 border border-brand-outline rounded bg-brand-surface text-sm tabular-nums" placeholder="시작" />
                      <span className="text-brand-on-surface-variant text-sm">~</span>
                      <input type="number" min="0" value={pdfTocEnd} onChange={(e) => setPdfTocEnd(parseInt(e.target.value) || 0)} className="w-full px-2 py-1 border border-brand-outline rounded bg-brand-surface text-sm tabular-nums" placeholder="종료" />
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-sm font-medium text-brand-on-surface flex items-center justify-between">
                      본문 영역 <span className="type-caption bg-brand-primary/10 text-brand-primary px-1.5 rounded">계층 분석</span>
                    </label>
                    <div className="flex items-center gap-1">
                      <input type="number" min="0" value={pdfMainStart} onChange={(e) => setPdfMainStart(parseInt(e.target.value) || 0)} className="w-full px-2 py-1 border border-brand-outline rounded bg-brand-surface text-sm tabular-nums" placeholder="시작" />
                      <span className="text-brand-on-surface-variant text-sm">~</span>
                      <input type="number" min="0" value={pdfMainEnd} onChange={(e) => setPdfMainEnd(parseInt(e.target.value) || 0)} className="w-full px-2 py-1 border border-brand-outline rounded bg-brand-surface text-sm tabular-nums" placeholder="끝(0)" />
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-brand-surface-low border border-brand-outline rounded-lg p-5">
                <h4 className="font-semibold text-brand-on-surface mb-2 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="bg-accent text-accent-on w-6 h-6 rounded-full inline-flex items-center justify-center text-sm">3</span>
                    고급 분석 설정 및 디버그 모드
                  </div>
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input type="checkbox" checked={pdfDebugMode} onChange={(e) => setPdfDebugMode(e.target.checked)} className="rounded border-brand-outline text-brand-primary focus:ring-brand-primary" />
                    디버그 모드 켜기 (시트 표시)
                  </label>
                </h4>
                <p className="text-sm text-brand-on-surface-variant mb-4">
                  0으로 설정 시 AI가 문서를 스캔하여 자동으로 값을 찾습니다. 값이 입력되면 해당 설정이 강제 적용됩니다.
                </p>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-sm font-medium text-brand-on-surface">대분류 폰트 크기</label>
                    <input type="number" step="0.1" min="0" value={pdfCustomH1} onChange={(e) => setPdfCustomH1(parseFloat(e.target.value) || 0)} className="w-full px-2 py-1 border border-brand-outline rounded bg-brand-surface text-sm" placeholder="자동 (0)" />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-sm font-medium text-brand-on-surface">중분류 폰트 크기</label>
                    <input type="number" step="0.1" min="0" value={pdfCustomH2} onChange={(e) => setPdfCustomH2(parseFloat(e.target.value) || 0)} className="w-full px-2 py-1 border border-brand-outline rounded bg-brand-surface text-sm" placeholder="자동 (0)" />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-sm font-medium text-brand-on-surface">문단분리 행간 (Y)</label>
                    <input type="number" step="0.1" min="0" value={pdfCustomYTolerance} onChange={(e) => setPdfCustomYTolerance(parseFloat(e.target.value) || 0)} className="w-full px-2 py-1 border border-brand-outline rounded bg-brand-surface text-sm" placeholder="자동 (0)" />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-sm font-medium text-brand-on-surface">들여쓰기 임계 (X)</label>
                    <input type="number" step="0.1" min="0" value={pdfCustomXTolerance} onChange={(e) => setPdfCustomXTolerance(parseFloat(e.target.value) || 0)} className="w-full px-2 py-1 border border-brand-outline rounded bg-brand-surface text-sm" placeholder="자동 (0)" />
                  </div>
                </div>
              </div>

              <div className="bg-brand-surface-low border border-brand-outline rounded-lg p-5">
                <h4 className="font-semibold text-brand-on-surface mb-4 flex items-center gap-2">
                  <span className="bg-brand-primary text-accent-on w-6 h-6 rounded-full inline-flex items-center justify-center text-sm">4</span>
                  머리말 / 꼬리말 영역 제거
                </h4>
                
                <div className="flex flex-col md:flex-row gap-6">
                  {/* 시각적 캔버스 미리보기 */}
                  <div className="w-full md:w-48 flex-shrink-0 flex flex-col items-center">
                    <p className="text-xs text-brand-on-surface-variant font-medium mb-3">샘플 페이지 미리보기</p>
                    <div className="flex items-center justify-between w-48 mb-2">
                      <button onClick={() => setPreviewPageNum(Math.max(1, previewPageNum - 1))} className="p-1 hover:bg-brand-outline rounded"><CornerLeftUp className="w-3 h-3 -rotate-90" /></button>
                      <span className="type-caption tabular-nums font-medium">{previewPageNum} / {previewTotalPages}</span>
                      <button onClick={() => setPreviewPageNum(Math.min(previewTotalPages, previewPageNum + 1))} className="p-1 hover:bg-brand-outline rounded"><CornerLeftUp className="w-3 h-3 rotate-90" /></button>
                    </div>
                    <div className="relative w-48 h-64 bg-[var(--surface-default)] border-2 border-brand-outline-variant shadow-md rounded-sm overflow-hidden flex flex-col">
                      
                      {/* Actual PDF Page Background */}
                      {previewError ? (
                        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[var(--status-danger-soft-bg)] p-2 text-center text-[var(--status-danger-fg)] overflow-auto">
                          <AlertTriangle className="w-6 h-6 mb-2" />
                          <span className="type-caption whitespace-pre-wrap">{previewError}</span>
                        </div>
                      ) : previewPageImage ? (
                         <div 
                           className="absolute inset-0 cursor-zoom-in group" 
                           onClick={() => setIsEnlargedPreview(true)}
                         >
                           <img src={previewPageImage} alt="PDF preview" className="w-full h-full object-contain pointer-events-none" />
                           <div className="absolute inset-0 bg-[rgba(15,23,42,0.10)] opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                             <Maximize2 className="w-6 h-6 text-[var(--fg-primary)] drop-shadow-md" />
                           </div>
                         </div>
                      ) : (
                         <div className="absolute inset-0 flex items-center justify-center bg-brand-surface-low">
                            <Loader2 className="w-5 h-5 animate-spin text-brand-outline-variant" />
                         </div>
                      )}
                      
                      {/* Top Margin Overlay */}
                      <div 
                        className="absolute top-0 left-0 right-0 w-full bg-brand-error/40 border-b border-brand-error flex items-center justify-center transition-all overflow-hidden z-10 backdrop-blur-[1px]"
                        style={{ height: `${pdfSettingsMarginTop * 100}%` }}
                      >
                         {pdfSettingsMarginTop > 0 && <span className="type-caption text-[var(--fg-primary)] font-bold bg-brand-error px-1.5 rounded-full shadow-sm">제외 영역</span>}
                      </div>
                      
                      {/* Bottom Margin Overlay */}
                      <div 
                        className="absolute bottom-0 left-0 right-0 w-full bg-brand-error/40 border-t border-brand-error flex items-center justify-center transition-all overflow-hidden z-10 backdrop-blur-[1px]"
                        style={{ height: `${pdfSettingsMarginBottom * 100}%` }}
                      >
                        {pdfSettingsMarginBottom > 0 && <span className="type-caption text-[var(--fg-primary)] font-bold bg-brand-error px-1.5 rounded-full shadow-sm">제외 영역</span>}
                      </div>
                    </div>
                  </div>
                  
                  {/* 슬라이더 영역 */}
                  <div className="flex-1 flex flex-col justify-center">
                    <p className="text-sm text-brand-on-surface-variant mb-6 leading-relaxed">
                      문서의 상/하단에 반복되는 꼬리말, 머리말이 있다면 텍스트 추출에 방해가 될 수 있습니다.<br/>
                      아래 슬라이더를 움직여 문서의 <strong>제외할 여백(%)</strong>을 설정해주세요.
                    </p>
                    
                    <div className="space-y-6">
                      <div className="flex flex-col gap-2">
                        <div className="flex justify-between items-center">
                          <label className="text-sm font-medium text-brand-on-surface flex items-center gap-2">
                            <ArrowUpToLine className="w-4 h-4 text-brand-primary" />
                            상단 여백 (Top Margin)
                          </label>
                          <span className="text-sm font-bold tabular-nums text-brand-primary">{Math.round(pdfSettingsMarginTop * 100)}%</span>
                        </div>
                        <input 
                          type="range" 
                          min="0" 
                          max="0.4" 
                          step="0.01" 
                          value={pdfSettingsMarginTop}
                          onChange={(e) => setPdfSettingsMarginTop(parseFloat(e.target.value))}
                          className="w-full accent-brand-primary cursor-pointer"
                        />
                      </div>

                      <div className="flex flex-col gap-2">
                        <div className="flex justify-between items-center">
                          <label className="text-sm font-medium text-brand-on-surface flex items-center gap-2">
                            <ArrowDownToLine className="w-4 h-4 text-brand-primary" />
                            하단 여백 (Bottom Margin)
                          </label>
                          <span className="text-sm font-bold tabular-nums text-brand-primary">{Math.round(pdfSettingsMarginBottom * 100)}%</span>
                        </div>
                        <input 
                          type="range" 
                          min="0" 
                          max="0.4" 
                          step="0.01" 
                          value={pdfSettingsMarginBottom}
                          onChange={(e) => setPdfSettingsMarginBottom(parseFloat(e.target.value))}
                          className="w-full accent-brand-primary cursor-pointer"
                        />
                      </div>
                      
                      <div className="pt-2">
                        <label className="flex items-start gap-2 cursor-pointer group">
                          <div className="flex items-center h-5">
                            <input type="checkbox" className="w-4 h-4 rounded border-brand-outline text-brand-primary focus:ring-brand-primary" defaultChecked />
                          </div>
                          <div className="flex flex-col">
                            <span className="text-sm font-medium text-brand-on-surface group-hover:text-brand-primary transition-colors">자동 전처리 필터 적용</span>
                            <span className="type-caption text-brand-on-surface-variant mt-0.5">설정된 여백 영역 내의 반복 문구, 페이지 번호, 로고 등을 분석 대상에서 즉시 제외합니다.</span>
                          </div>
                        </label>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              
              {/* LLM 동시 요청 설정 */}
              <div className="bg-brand-surface-low border border-brand-outline rounded-lg p-5">
                <h4 className="font-semibold text-brand-on-surface mb-2 flex items-center gap-2">
                  <span className="bg-brand-primary text-accent-on w-6 h-6 rounded-full inline-flex items-center justify-center text-sm">3</span>
                  로컬 LLM 동시 요청 및 묶음(Chunk) 제어 (OOM 방지)
                </h4>
                <p className="text-sm text-brand-on-surface-variant mb-4">
                  LLM 서버로 한 번에 보내는 동시 요청 수와 1회 분석 당 페이지 수(Chunk Size)를 조절합니다. 
                  메모리 초과(빈 텍스트 반환) 시 이 두 값을 모두 낮추세요.
                </p>
                <div className="flex flex-col gap-6">
                  <div>
                    <label className="text-sm font-semibold mb-2 block">1. 동시 요청 건수 (Concurrency)</label>
                    <div className="flex items-center gap-4">
                      <div className="flex-1">
                        <input 
                          type="range" 
                          min="1" 
                          max="4" 
                          step="1" 
                          value={maxConcurrent}
                          onChange={(e) => setMaxConcurrent(parseInt(e.target.value, 10))}
                          className="w-full accent-brand-primary cursor-pointer"
                        />
                        <div className="flex justify-between text-xs text-brand-on-surface-variant mt-1 px-1">
                          <span>1 (안정적)</span><span>2</span><span>3</span><span>4 (Max)</span>
                        </div>
                      </div>
                      <div className="w-16 h-10 flex items-center justify-center bg-brand-surface border border-brand-outline rounded-lg font-bold text-brand-primary">
                        {maxConcurrent}
                      </div>
                    </div>
                  </div>
                  
                  <div>
                    <label className="text-sm font-semibold mb-2 block">2. 1회 분석 페이지 수 (Chunk Size)</label>
                    <div className="flex items-center gap-4">
                      <div className="flex-1">
                        <input 
                          type="range" 
                          min="1" 
                          max="10" 
                          step="1" 
                          value={maxChunkSize}
                          onChange={(e) => setMaxChunkSize(parseInt(e.target.value, 10))}
                          className="w-full accent-brand-primary cursor-pointer"
                        />
                        <div className="flex justify-between text-xs text-brand-on-surface-variant mt-1 px-1">
                          <span>1p (초안정)</span><span>3p</span><span>5p</span><span>10p (Max)</span>
                        </div>
                      </div>
                      <div className="w-16 h-10 flex items-center justify-center bg-brand-surface border border-brand-outline rounded-lg font-bold text-brand-primary">
                        {maxChunkSize} p
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              
            </div>
            <div className="px-6 py-4 bg-brand-surface-high border-t border-brand-outline flex justify-end gap-3">
              <button
                onClick={() => setIsPdfSettingsModalOpen(false)}
                className="px-5 py-2.5 rounded-lg text-sm font-medium text-brand-on-surface-variant bg-brand-surface hover:bg-brand-outline-variant transition-colors"
              >
                취소
              </button>
              <button
                onClick={() => {
                  if (pendingPdfFilePath) {
                    executeTauriPdfAnalysis(
                      pendingPdfFilePath, pdfSettingsStartPage, pdfSettingsMarginTop, pdfSettingsMarginBottom,
                      pdfTitleStart, pdfTitleEnd, pdfTocStart, pdfTocEnd, pdfMainStart, pdfMainEnd,
                      maxConcurrent, maxChunkSize, pdfSampleStart, pdfSampleEnd,
                      (isDebugMode || pdfDebugMode), pdfCustomH1, pdfCustomH2, pdfCustomLineGap, pdfCustomXTolerance, pdfCustomYTolerance
                    );
                  }
                }}
                className="px-5 py-2.5 rounded-lg text-sm font-medium text-accent-on bg-brand-primary hover:bg-brand-primary-container transition-colors shadow-sm flex items-center gap-2"
              >
                <FileText className="w-4 h-4" />
                설정 적용 및 추출 시작
              </button>
            </div>
          </div>
        </div>
      )}

      <AdvancedAnalysisModal 
        isOpen={showAdvancedAnalysis} 
        onClose={() => setShowAdvancedAnalysis(false)} 
        filePath={pendingPdfFilePath} 
        samplePage={pdfSampleStart} 
        dbPath={dbPath} 
      />

      {showStructureLevelModal && (
        <div className="fixed inset-0 bg-[rgba(15,23,42,0.50)] flex items-center justify-center z-50 p-4">
          <div className="bg-brand-surface-lowest border border-brand-outline rounded-xl w-full max-w-md shadow-2xl flex flex-col p-6">
            <h3 className="font-semibold text-lg text-brand-on-surface mb-2 flex items-center gap-2">
              <List className="w-5 h-5 text-brand-primary" />
              분할 단위 선택
            </h3>
            <div className="flex flex-col gap-4 mb-6">
              {/* 문서 구조 편집기 */}
              <div className="border border-brand-outline rounded-lg overflow-hidden bg-brand-surface">
                <div className="bg-brand-surface-high px-3 py-2 border-b border-brand-outline text-xs font-semibold text-brand-on-surface flex justify-between items-center">
                  <span>문서 구조 편집기 (분리 지점 커스텀)</span>
                  <button onClick={() => setEditableHierarchy([...editableHierarchy, { depth: 1, marker: '', text: '새 분할 지점' }])} className="text-brand-primary hover:underline text-xs flex items-center gap-1">
                    <Plus className="w-3 h-3"/> 추가
                  </button>
                </div>
                <div className="max-h-48 overflow-y-auto p-2">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="text-brand-on-surface-variant border-b border-brand-outline">
                        <th className="py-1 px-1 font-medium w-16">계층</th>
                        <th className="py-1 px-1 font-medium w-24">구분(마커)</th>
                        <th className="py-1 px-1 font-medium">내용</th>
                        <th className="py-1 px-1 font-medium w-10 text-center">관리</th>
                      </tr>
                    </thead>
                    <tbody>
                      {editableHierarchy.map((item, idx) => (
                        <tr key={idx} className="border-b border-brand-outline/50 last:border-0 hover:bg-brand-surface-high transition-colors">
                          <td className="py-1 px-1">
                            <select 
                              value={item.depth} 
                              onChange={(e) => {
                                const newH = [...editableHierarchy];
                                newH[idx].depth = parseInt(e.target.value, 10);
                                setEditableHierarchy(newH);
                              }}
                              className="w-full bg-brand-surface-lowest border border-brand-outline rounded px-1 py-1 focus:border-brand-primary outline-none"
                            >
                              <option value={1}>1 (장)</option>
                              <option value={2}>2 (절)</option>
                              <option value={3}>3 (항)</option>
                              <option value={4}>4 (목)</option>
                            </select>
                          </td>
                          <td className="py-1 px-1">
                            <input 
                              type="text" 
                              value={item.marker} 
                              onChange={(e) => {
                                const newH = [...editableHierarchy];
                                newH[idx].marker = e.target.value;
                                setEditableHierarchy(newH);
                              }}
                              placeholder="예: 제1장"
                              className="w-full bg-brand-surface-lowest border border-brand-outline rounded px-1 py-1 focus:border-brand-primary outline-none"
                            />
                          </td>
                          <td className="py-1 px-1">
                            <input 
                              type="text" 
                              value={item.text} 
                              onChange={(e) => {
                                const newH = [...editableHierarchy];
                                newH[idx].text = e.target.value;
                                setEditableHierarchy(newH);
                              }}
                              placeholder="내용 입력"
                              className="w-full bg-brand-surface-lowest border border-brand-outline rounded px-1 py-1 focus:border-brand-primary outline-none"
                            />
                          </td>
                          <td className="py-1 px-1 text-center">
                            <button 
                              onClick={() => {
                                const newH = [...editableHierarchy];
                                newH.splice(idx, 1);
                                setEditableHierarchy(newH);
                              }}
                              className="text-brand-error hover:text-[var(--status-danger-fg)] p-1 rounded hover:bg-brand-error/10 transition-colors"
                              title="삭제"
                            >
                              <Trash2 className="w-3.5 h-3.5 mx-auto" />
                            </button>
                          </td>
                        </tr>
                      ))}
                      {editableHierarchy.length === 0 && (
                        <tr>
                          <td colSpan={4} className="py-4 text-center text-brand-on-surface-variant">
                            지정된 분리 지점이 없습니다.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 추천 분할 기준 */}
              <div>
                <div className="text-xs font-semibold text-brand-on-surface mb-2">추천 분할 기준 (클릭하여 선택)</div>
                <div className="grid grid-cols-1 gap-2">
                  {structureAnalysisData?.strategies?.map((strategy, idx) => (
                    <div 
                      key={idx} 
                      onClick={() => setCustomInstruction(strategy.instruction)}
                      className={`cursor-pointer p-3 rounded border text-sm transition-colors ${customInstruction === strategy.instruction ? 'bg-brand-primary/10 border-brand-primary text-brand-primary' : 'bg-brand-surface border-brand-outline hover:border-brand-primary/50 text-brand-on-surface'}`}
                    >
                      <div className="font-semibold mb-1">{strategy.name}</div>
                      <div className="text-xs text-brand-on-surface-variant line-clamp-1">{strategy.description}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <p className="text-xs text-brand-on-surface-variant mb-2">
              위의 추천 기준을 선택하거나, 직접 자유롭게 분할 기준(시작/끝 등)을 수정하여 입력할 수 있습니다.
            </p>
            <div className="mb-6">
              <textarea
                value={customInstruction}
                onChange={(e) => setCustomInstruction(e.target.value)}
                className="w-full p-3 border border-brand-outline rounded bg-brand-surface focus:outline-none focus:border-brand-primary min-h-[100px] text-sm resize-y"
                placeholder="예: '1장, 2장 등 대분류를 기준으로 내용을 묶어줘', '표 내용은 무시하고 텍스트만 분할해줘'"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => { setShowStructureLevelModal(false); setShowInputArea(true); }} className="px-4 py-2 text-sm text-brand-on-surface-variant hover:bg-brand-surface-low rounded transition-colors border border-transparent">
                취소
              </button>
              <button onClick={() => {
                let combinedInstruction = customInstruction || '문장 단위로 분할';
                if (editableHierarchy.length > 0) {
                  combinedInstruction += '\n\n[필수 적용: 사용자가 직접 설정한 분할 지점(구조)]\n';
                  combinedInstruction += editableHierarchy.map(h => `Depth ${h.depth}: ${h.marker} ${h.text}`).join('\n');
                  combinedInstruction += '\n위의 구조를 반드시 최우선으로 반영하여 분할하세요.';
                }
                startChunkProcessing(combinedInstruction);
              }} className="px-4 py-2 text-sm bg-brand-primary text-accent-on rounded hover:bg-brand-primary/90 transition-colors">
                이 기준으로 분할 시작
              </button>
            </div>
          </div>
        </div>
      )}

      {isChunkProcessing && processingProgress && (
        <div className="fixed bottom-6 right-6 z-50 w-80 bg-brand-surface-highest border border-brand-outline shadow-xl rounded-lg p-4 transition-all duration-300 ease-in-out">
          <div className="flex justify-between items-center mb-3">
            <h4 className="text-sm font-medium text-brand-on-surface flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-brand-primary" />
              문서 구조 분석 및 분할 중...
            </h4>
            <button 
              onClick={() => { chunkProcessCancelRef.current = true; setIsChunkProcessing(false); }}
              className="text-xs px-2 py-1 bg-brand-surface-low text-brand-error hover:bg-brand-error hover:text-[var(--fg-primary)] border border-brand-outline rounded transition-colors"
            >
              중지
            </button>
          </div>
          
          {pythonEnvMessage && (
            <div className="mb-3 p-2 bg-brand-surface-low rounded text-xs text-brand-on-surface-variant font-mono break-all leading-relaxed border border-brand-outline overflow-hidden">
              <div className="line-clamp-3">
                {pythonEnvMessage.includes('[LLM]') ? (
                  <span className="text-brand-tertiary font-semibold">{pythonEnvMessage}</span>
                ) : pythonEnvMessage.includes('[Python]') ? (
                  <span className="text-brand-primary font-semibold">{pythonEnvMessage}</span>
                ) : (
                  <span>{pythonEnvMessage}</span>
                )}
              </div>
            </div>
          )}
<div className="w-full h-2.5 bg-brand-surface-lowest rounded-full overflow-hidden mb-2">
            <div 
              className="h-full bg-brand-primary transition-all duration-300"
              style={{ width: `${Math.min(100, Math.round((processingProgress.current / processingProgress.total) * 100))}%` }}
            />
          </div>
          <div className="flex justify-between items-center">
            <div className="flex items-center gap-1.5 text-brand-on-surface-variant bg-brand-surface-low px-2 py-0.5 rounded type-caption tabular-nums">
              <Zap className="w-3 h-3 text-[var(--status-warning-fg)]" />
              <span className="font-medium">Tokens: {totalTokensUsed.toLocaleString()}</span>
            </div>
            <p className="text-xs font-medium text-brand-on-surface-variant tabular-nums">
              {Math.min(100, Math.round((processingProgress.current / processingProgress.total) * 100))}% ({processingProgress.current}/{processingProgress.total}p)
            </p>
          </div>
        </div>
      )}


    </div>
  );
}
