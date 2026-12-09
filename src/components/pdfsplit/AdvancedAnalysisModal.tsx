import React, { useState, useEffect, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { convertFileSrc } from '@tauri-apps/api/core';
import { X, Settings2, CornerLeftUp, Play, Save, ZoomIn, ZoomOut, Check, Layers, AlertCircle, RefreshCw, Loader2 } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { renderPageToDataURL, getPdfInfo } from './lib/pdf';

interface AnalysisRule {
  custom_h1: number;
  custom_h2: number;
  custom_line_gap: number;
  custom_x_tolerance: number;
  custom_y_tolerance: number;
}

export default function AdvancedAnalysisModal({ 
    isOpen, 
    onClose, 
    filePath, 
    samplePage, 
    dbPath 
}: { 
    isOpen: boolean, 
    onClose: () => void, 
    filePath: string | null, 
    samplePage: number,
    dbPath?: string
}) {
    const [isLoading, setIsLoading] = useState(false);
    const [imageSrc, setImageSrc] = useState<string | null>(null);
    const [zoom, setZoom] = useState(1);
    const [saveMessage, setSaveMessage] = useState("");

    const [currentPage, setCurrentPage] = useState(samplePage);
    const [totalPages, setTotalPages] = useState(1);
    
    useEffect(() => {
        setCurrentPage(samplePage);
    }, [samplePage]);
    
    const [rules, setRules] = useState<AnalysisRule>({
        custom_h1: 16.0,
        custom_h2: 14.0,
        custom_line_gap: 15.0,
        custom_x_tolerance: 5.0,
        custom_y_tolerance: 3.0,
    });
    
    const [blocks, setBlocks] = useState<any[]>([]);
    const [markdownText, setMarkdownText] = useState("");
    const [hoveredBlockId, setHoveredBlockId] = useState<number | null>(null);

    useEffect(() => {
        if (!isOpen || !filePath) return;
        
        let active = true;
        const loadPreview = async () => {
            try {
                const { readFile } = await import('@tauri-apps/plugin-fs');
                const fileData = await readFile(filePath);
                
                if (totalPages === 1) {
                    const info = await getPdfInfo(fileData.buffer);
                    if (active) setTotalPages(info.numPages);
                }
                
                const dataUrl = await renderPageToDataURL(fileData.buffer, currentPage);
                if (active) {
                    setImageSrc(dataUrl);
                    // clear old blocks if page changed
                    setBlocks([]);
                    setMarkdownText("");
                }
            } catch (e) {
                console.error("Failed to render PDF page natively:", e);
            }
        };
        loadPreview();
        return () => { active = false; };
    }, [isOpen, filePath, currentPage]);

    useEffect(() => {
        if (!isOpen) return;
        
        const loadProfile = async () => {
            if (!dbPath) return;
            try {
                const lastSlash = Math.max(dbPath.lastIndexOf('/'), dbPath.lastIndexOf('\\'));
                const dirPath = dbPath.substring(0, lastSlash);
                const profilePath = `${dirPath}/pdf_profile.json`;
                
                const exists: boolean = await invoke('check_file_exists_native', { path: profilePath });
                if (exists) {
                    const content: string = await invoke('read_text_file_direct', { path: profilePath });
                    const parsed = JSON.parse(content);
                    if (parsed && typeof parsed === 'object') {
                        setRules({
                            custom_h1: parsed.custom_h1 ?? 16.0,
                            custom_h2: parsed.custom_h2 ?? 14.0,
                            custom_line_gap: parsed.custom_line_gap ?? 15.0,
                            custom_x_tolerance: parsed.custom_x_tolerance ?? 5.0,
                            custom_y_tolerance: parsed.custom_y_tolerance ?? 3.0,
                        });
                    }
                }
            } catch (e) {
                console.error("Failed to load profile", e);
            }
        };
        
        loadProfile();
    }, [isOpen, dbPath]);

    const handleTestRun = async () => {
        if (!filePath) return;
        
        setIsLoading(true);
        setBlocks([]);
        setMarkdownText("");
        setSaveMessage("");
        
        try {
            // Run Python extraction
            const jsonStr: string = await invoke('test_pdf_page_layout', {
                filePath,
                pageNum: currentPage,
                customH1: rules.custom_h1,
                customH2: rules.custom_h2,
                customLineGap: rules.custom_line_gap,
                customXTolerance: rules.custom_x_tolerance,
                customYTolerance: rules.custom_y_tolerance
            });
            
            const data = JSON.parse(jsonStr);
            if (data.rows) {
                const pgBlocks = data.rows.filter((r: any) => r.page === currentPage);
                setBlocks(pgBlocks);
                
                // Build Markdown Tree
                let md = "";
                pgBlocks.forEach((b: any) => {
                    let prefix = "- ";
                    if (b.category === "CHAPTER") prefix = "# ";
                    else if (b.category === "SECTION") prefix = "## ";
                    else if (b.category === "SUBSECTION") prefix = "### ";
                    else if (b.category === "TABLE") prefix = "[표] ";
                    else if (b.category === "FIGURE") prefix = "[그림] ";
                    else if (b.category?.startsWith("HEADING_")) {
                        const level = parseInt(b.category.split("_")[1]);
                        if (!isNaN(level)) {
                            prefix = "#".repeat(level) + " ";
                        }
                    }
                    md += `${prefix}${b.text || b.data}\n`;
                });
                setMarkdownText(md);
            }
            
        } catch (e) {
            console.error(e);
            setMarkdownText(`Error: ${e}`);
        } finally {
            setIsLoading(false);
        }
    };

    const handleSaveProfile = async () => {
        if (!dbPath) return;
        try {
            const lastSlash = Math.max(dbPath.lastIndexOf('/'), dbPath.lastIndexOf('\\'));
            const dirPath = dbPath.substring(0, lastSlash);
            const profilePath = `${dirPath}/pdf_profile.json`;
            
            await invoke('save_text_file_direct', { 
                path: profilePath, 
                data: JSON.stringify(rules, null, 2) 
            });
            setSaveMessage("저장되었습니다.");
            setTimeout(() => setSaveMessage(""), 3000);
        } catch (e) {
            console.error("Save failed", e);
            setSaveMessage("저장 실패");
        }
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 bg-[rgba(15,23,42,0.40)] flex items-center justify-center p-4 z-[99999] backdrop-blur-sm animate-fade-in">
           <div className="bg-brand-surface rounded-xl shadow-2xl w-[95vw] h-[95vh] flex flex-col overflow-hidden">
                <div className="px-6 py-4 border-b border-brand-outline bg-brand-surface-high flex items-center justify-between">
                    <h3 className="text-lg font-bold text-brand-on-surface flex items-center gap-2">
                        <Settings2 className="w-5 h-5 text-brand-primary" />
                        전문가용 고급 샘플링 스튜디오 (Page {currentPage})
                    </h3>
                    <button onClick={onClose} className="text-brand-on-surface-variant hover:text-brand-on-surface p-1 rounded-full hover:bg-brand-surface">
                        <X className="w-5 h-5" />
                    </button>
                </div>
                
                <div className="flex-1 overflow-hidden grid grid-cols-2">
                    {/* LEFT PANEL: Image & Bbox Overlay */}
                    <div className="border-r border-brand-outline bg-brand-bg relative flex flex-col">
                         <div className="p-2 border-b border-brand-outline bg-brand-surface flex items-center justify-between">
                             <div className="text-sm font-medium flex items-center gap-2">
                                <span className="mr-2">원본 뷰어</span>
                                <div className="flex items-center gap-1 bg-brand-surface-high rounded px-1 py-0.5">
                                    <button onClick={() => setCurrentPage(Math.max(1, currentPage - 1))} className="p-1 hover:bg-brand-outline rounded"><CornerLeftUp className="w-3 h-3 -rotate-90" /></button>
                                    <span className="text-xs font-medium w-10 text-center">{currentPage} / {totalPages}</span>
                                    <button onClick={() => setCurrentPage(Math.min(totalPages, currentPage + 1))} className="p-1 hover:bg-brand-outline rounded"><CornerLeftUp className="w-3 h-3 rotate-90" /></button>
                                </div>
                             </div>
                             <div className="flex gap-1">
                                 <button onClick={() => setZoom(z => Math.max(0.5, z - 0.2))} className="p-1 hover:bg-brand-surface-high rounded"><ZoomOut className="w-4 h-4" /></button>
                                 <span className="text-xs flex items-center px-2 w-12 justify-center">{Math.round(zoom * 100)}%</span>
                                 <button onClick={() => setZoom(z => Math.min(3, z + 0.2))} className="p-1 hover:bg-brand-surface-high rounded"><ZoomIn className="w-4 h-4" /></button>
                             </div>
                         </div>
                         <div className="flex-1 overflow-auto p-4 relative" style={{ display: 'flex', justifyContent: 'center', alignItems: 'flex-start' }}>
                            {imageSrc ? (
                                <div className="relative shadow-lg" style={{ transform: `scale(${zoom})`, transformOrigin: 'top center' }}>
                                    <img src={imageSrc} alt="Preview" className="max-w-none block" />
                                    
                                    {isLoading && (
                                        <div className="absolute inset-0 bg-[rgba(15,23,42,0.10)] flex items-center justify-center z-[100] backdrop-blur-[1px]">
                                            <div className="bg-brand-surface p-4 rounded-lg shadow-lg flex flex-col items-center">
                                                <Loader2 className="w-8 h-8 animate-spin text-brand-primary mb-2" />
                                                <span className="text-sm font-bold text-brand-on-surface">분석 로직 구동 중...</span>
                                            </div>
                                        </div>
                                    )}

                                    {/* Bbox Overlays */}
                                    {blocks.map((b, i) => {
                                        if (!b.debugInfo || !b.debugInfo.bbox) return null;
                                        const bbox = b.debugInfo.bbox;
                                        const scale = 1.5; // Matches renderPageToDataURL viewport scale
                                        const left = bbox[0] * scale;
                                        const top = bbox[1] * scale;
                                        const width = (bbox[2] - bbox[0]) * scale;
                                        const height = (bbox[3] - bbox[1]) * scale;
                                        
                                        const isHovered = hoveredBlockId === i;
                                        const isHeading = ['CHAPTER', 'SECTION', 'SUBSECTION'].includes(b.category);
                                        
                                        return (
                                            <div
                                                key={i}
                                                onMouseEnter={() => setHoveredBlockId(i)}
                                                onMouseLeave={() => setHoveredBlockId(null)}
                                                className={`absolute border-2 transition-all cursor-pointer ${isHeading ? 'border-brand-error bg-brand-error/10' : 'border-brand-primary/50 bg-brand-primary/10'}`}
                                                style={{
                                                    left: `${left}px`,
                                                    top: `${top}px`,
                                                    width: `${width}px`,
                                                    height: `${height}px`,
                                                    zIndex: isHovered ? 50 : 10
                                                }}
                                            >
                                                {isHovered && (
                                                    <div className="absolute -top-10 left-0 bg-brand-surface-highest text-[var(--fg-primary)] type-caption tabular-nums p-2 rounded shadow-xl whitespace-nowrap z-50 flex flex-col gap-1 border border-[var(--border-default)]">
                                                        <span className="font-bold text-brand-primary">{b.category}</span>
                                                        <span>폰트: {b.debugInfo.font_size?.toFixed(1)}pt {b.debugInfo.is_bold ? '(Bold)' : ''}</span>
                                                        <span>상단여백: {b.debugInfo.y_gap?.toFixed(1)}pt</span>
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                <div className="text-brand-on-surface-variant flex flex-col items-center mt-32">
                                    <Loader2 className="w-8 h-8 animate-spin mb-4 opacity-50" />
                                    <span>PDF 원본 로딩 중...</span>
                                </div>
                            )}
                         </div>
                    </div>
                    
                    {/* RIGHT PANEL: Controls & Results */}
                    <div className="flex flex-col bg-brand-surface">
                        <div className="p-5 border-b border-brand-outline bg-brand-surface-low">
                            <h4 className="font-semibold text-brand-on-surface mb-4 flex items-center gap-2">
                                <Layers className="w-4 h-4 text-brand-primary" /> 물리적 파라미터 튜닝
                            </h4>
                            <div className="grid grid-cols-2 gap-4">
                                <label className="flex flex-col gap-1.5 text-xs text-brand-on-surface-variant font-medium">
                                    대분류(H1) 기준 폰트 크기 (pt)
                                    <input type="number" step="0.5" className="p-2 bg-brand-surface border border-brand-outline focus:border-brand-primary rounded text-brand-on-surface text-sm transition-colors" value={rules.custom_h1} onChange={e => setRules({...rules, custom_h1: parseFloat(e.target.value) || 0})} />
                                </label>
                                <label className="flex flex-col gap-1.5 text-xs text-brand-on-surface-variant font-medium">
                                    중분류(H2) 기준 폰트 크기 (pt)
                                    <input type="number" step="0.5" className="p-2 bg-brand-surface border border-brand-outline focus:border-brand-primary rounded text-brand-on-surface text-sm transition-colors" value={rules.custom_h2} onChange={e => setRules({...rules, custom_h2: parseFloat(e.target.value) || 0})} />
                                </label>
                                <label className="flex flex-col gap-1.5 text-xs text-brand-on-surface-variant font-medium">
                                    문단 분리 행간(Gap) 임계값 (pt)
                                    <input type="number" step="0.5" className="p-2 bg-brand-surface border border-brand-outline focus:border-brand-primary rounded text-brand-on-surface text-sm transition-colors" value={rules.custom_line_gap} onChange={e => setRules({...rules, custom_line_gap: parseFloat(e.target.value) || 0})} />
                                </label>
                                <label className="flex flex-col gap-1.5 text-xs text-brand-on-surface-variant font-medium">
                                    수직 오차 허용 (Y-Tolerance)
                                    <input type="number" step="0.5" className="p-2 bg-brand-surface border border-brand-outline focus:border-brand-primary rounded text-brand-on-surface text-sm transition-colors" value={rules.custom_y_tolerance} onChange={e => setRules({...rules, custom_y_tolerance: parseFloat(e.target.value) || 0})} />
                                </label>
                            </div>
                            <div className="flex gap-3 mt-6 items-center">
                                <button onClick={handleTestRun} disabled={isLoading} className="flex-1 flex items-center justify-center gap-2 bg-brand-primary hover:bg-brand-primary-container text-accent-on py-2.5 rounded-md font-bold text-sm transition-colors shadow-sm">
                                    {isLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />} 테스트 적용
                                </button>
                                <button onClick={handleSaveProfile} className="flex-1 flex items-center justify-center gap-2 bg-brand-surface-high hover:bg-brand-surface-highest border border-brand-outline text-brand-on-surface py-2.5 rounded-md font-bold text-sm transition-colors shadow-sm">
                                    <Save className="w-4 h-4" /> 프로파일 저장
                                </button>
                                {saveMessage && <span className="text-xs text-brand-success font-medium animate-fade-in">{saveMessage}</span>}
                            </div>
                        </div>
                        <div className="flex-1 flex flex-col overflow-hidden bg-brand-surface">
                            <h4 className="font-semibold text-brand-on-surface p-4 pb-2 flex items-center gap-2 border-b border-brand-outline">
                                <Check className="w-4 h-4 text-brand-success" /> 계층 구조 분석 결과 (Markdown)
                            </h4>
                            <div className="flex-1 overflow-auto p-4 bg-brand-surface-low">
                                <div className="bg-brand-surface border border-brand-outline p-5 rounded-lg text-sm font-mono whitespace-pre-wrap leading-relaxed text-brand-on-surface-variant h-full overflow-auto">
                                    {markdownText ? (
                                        <div className="markdown-body text-sm prose prose-invert max-w-none">
                                            <ReactMarkdown>
                                                {markdownText}
                                            </ReactMarkdown>
                                        </div>
                                    ) : (
                                        <div className="flex items-center justify-center h-full opacity-50 italic">
                                            테스트를 실행하면 결과가 계층 구조로 표시됩니다.
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
           </div>
        </div>
    );
}
