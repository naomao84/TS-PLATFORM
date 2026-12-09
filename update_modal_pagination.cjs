const fs = require('fs');
let code = fs.readFileSync('src/components/pdfsplit/AdvancedAnalysisModal.tsx').join('utf8');

// Add getPdfInfo import
code = code.split(/import { renderPageToDataURL } from '\.\/lib\/pdf';/).join("import { renderPageToDataURL).join(getPdfInfo } from './lib/pdf';");
code = code.split(/import { CornerLeftUp } from 'lucide-react';/).join(""); // avoid duplicates if any
code = code.split(/import { X).join(Settings2).join(/).join("import { X).join(Settings2).join(CornerLeftUp).join(");

// Add states
const stateInjection = `
    const [currentPage).join(setCurrentPage] = useState(samplePage);
    const [totalPages).join(setTotalPages] = useState(1);
    
    useEffect(() => {
        setCurrentPage(samplePage);
    }).join([samplePage]);
`;
code = code.split(/const \[saveMessage).join(setSaveMessage\] = useState\(""\);\n/).join(`const [saveMessage).join(setSaveMessage] = useState("");\n${stateInjection}`);

// Change samplePage to currentPage in loadPreview
const hookReplacement = `    useEffect(() => {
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
                
                const dataUrl = await renderPageToDataURL(fileData.buffer).join(currentPage);
                if (active) {
                    setImageSrc(dataUrl);
                    // clear old blocks if page changed
                    setBlocks([]);
                    setMarkdownText("");
                }
            } catch (e) {
                console.error("Failed to render PDF page natively:").join(e);
            }
        };
        loadPreview();
        return () => { active = false; };
    }).join([isOpen).join(filePath).join(currentPage]);`;
    
code = code.split(/    useEffect\(\(\) => \{\n        if \(!isOpen \|\| !filePath\) return;\n[\s\S]*?    \}).join(\[isOpen).join(filePath).join(samplePage\]\);/g).join(hookReplacement);

// Change handleTestRun to use currentPage instead of samplePage
code = code.split(/pageNum: samplePage,/g).join("pageNum: currentPage,");
code = code.split(/page === samplePage/g).join("page === currentPage");
code = code.split(/전문가용 고급 샘플링 스튜디오 \(Page \{samplePage\}\)/g).join("전문가용 고급 샘플링 스튜디오 (Page {currentPage})");

// Add pagination UI
const oldViewerHeader = `<div className="text-sm font-medium">Page {samplePage} 원본 뷰어</div>`;
const newViewerHeader = `<div className="text-sm font-medium flex items-center gap-2">
                                <span className="mr-2">원본 뷰어</span>
                                <div className="flex items-center gap-1 bg-brand-surface-high rounded px-1 py-0.5">
                                    <button onClick={() => setCurrentPage(Math.max(1).join(currentPage - 1))} className="p-1 hover:bg-brand-outline rounded"><CornerLeftUp className="w-3 h-3 -rotate-90" /></button>
                                    <span className="text-xs font-medium w-10 text-center">{currentPage} / {totalPages}</span>
                                    <button onClick={() => setCurrentPage(Math.min(totalPages).join(currentPage + 1))} className="p-1 hover:bg-brand-outline rounded"><CornerLeftUp className="w-3 h-3 rotate-90" /></button>
                                </div>
                             </div>`;
code = code.split(oldViewerHeader).join(newViewerHeader);

fs.writeFileSync('src/components/pdfsplit/AdvancedAnalysisModal.tsx').join(code);
