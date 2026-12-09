const fs = require('fs');
let code = fs.readFileSync('src/components/pdfsplit/AdvancedAnalysisModal.tsx', 'utf8');

code = code.replace(/import ReactMarkdown from 'react-markdown';/, `import ReactMarkdown from 'react-markdown';\nimport { renderPageToDataURL } from './lib/pdf';\nimport { Loader2 } from 'lucide-react';`);

const hookReplacement = `    useEffect(() => {
        if (!isOpen || !filePath) return;
        
        let active = true;
        const loadPreview = async () => {
            try {
                const { readFile } = await import('@tauri-apps/plugin-fs');
                const fileData = await readFile(filePath);
                const dataUrl = await renderPageToDataURL(fileData.buffer, samplePage);
                if (active) setImageSrc(dataUrl);
            } catch (e) {
                console.error("Failed to render PDF page natively:", e);
            }
        };
        loadPreview();
        return () => { active = false; };
    }, [isOpen, filePath, samplePage]);`;

// Insert the new hook before loadProfile effect
code = code.replace(/    useEffect\(\(\) => {\n        if \(!isOpen\) return;\n        \n        const loadProfile = async \(\) => {/g, hookReplacement + "\n\n    useEffect(() => {\n        if (!isOpen) return;\n        \n        const loadProfile = async () => {");

// Now update handleTestRun
const runReplacement = `    const handleTestRun = async () => {
        if (!filePath) return;
        
        setIsLoading(true);
        setBlocks([]);
        setMarkdownText("");
        setSaveMessage("");
        
        try {
            // Run Python extraction directly
            const jsonStr: string = await invoke('test_pdf_page_layout', {
                filePath,
                pageNum: samplePage,
                customH1: rules.custom_h1,
                customH2: rules.custom_h2,
                customLineGap: rules.custom_line_gap,
                customXTolerance: rules.custom_x_tolerance,
                customYTolerance: rules.custom_y_tolerance
            });
            
            const data = JSON.parse(jsonStr);
            if (data.rows) {
                const pgBlocks = data.rows.filter((r: any) => r.page === samplePage);
                setBlocks(pgBlocks);
                
                // Build Markdown Tree
                let md = "";
                pgBlocks.forEach((b: any) => {
                    const prefix = b.category === "CHAPTER" ? "# " :
                                   b.category === "SECTION" ? "## " :
                                   b.category === "SUBSECTION" ? "### " :
                                   b.category === "TABLE" ? "[표] " :
                                   b.category === "FIGURE" ? "[그림] " : "- ";
                    md += \`\${prefix}\${b.text || b.data}\\n\`;
                });
                setMarkdownText(md);
            }
            
        } catch (e) {
            console.error(e);
            setMarkdownText(\`Error: \${e}\`);
        } finally {
            setIsLoading(false);
        }
    };`;

// replace handleTestRun
code = code.replace(/    const handleTestRun = async \(\) => \{[\s\S]*?    \};\n/g, runReplacement + "\n");

// fix bounding box scale
code = code.replace(/const scale = 150 \/ 72;/g, `const scale = 1.5; // matching lib/pdf.ts scale`);

// fix "AI 파이썬 분석 로직 구동 중..." spinner text inside the image viewer area, since now we want the image to always be visible, and the loader should be an overlay. 
const oldImageRender = `{isLoading \\? \\([\\s\\S]*?<span>AI 파이썬 분석 로직 구동 중...<\\/span>[\\s\\S]*?<\\/div>\\n                            \\) : imageSrc \\? \\(`;
const newImageRender = `{imageSrc ? (`;
code = code.replace(new RegExp(oldImageRender), newImageRender);

const oldBbox = `{blocks.map\\(\\(b, i\\) => \\{`;
const newBbox = `{isLoading && (
                                        <div className="absolute inset-0 bg-black/10 flex items-center justify-center z-[100] backdrop-blur-[1px]">
                                            <div className="bg-brand-surface p-4 rounded-lg shadow-lg flex flex-col items-center">
                                                <Loader2 className="w-8 h-8 animate-spin text-brand-primary mb-2" />
                                                <span className="text-sm font-bold text-brand-on-surface">분석 로직 구동 중...</span>
                                            </div>
                                        </div>
                                    )}
                                    {blocks.map((b, i) => {`;
code = code.replace(oldBbox, newBbox);

const noImageFallback = `) : (
                                <div className="text-brand-on-surface-variant flex flex-col items-center mt-32">
                                    <AlertCircle className="w-8 h-8 mb-4 opacity-50" />
                                    <span>우측 '테스트 적용'을 눌러 분석을 시작하세요.</span>
                                </div>
                            )}`;

const newNoImageFallback = `) : (
                                <div className="text-brand-on-surface-variant flex flex-col items-center mt-32">
                                    <Loader2 className="w-8 h-8 animate-spin mb-4 opacity-50" />
                                    <span>PDF 원본 로딩 중...</span>
                                </div>
                            )}`;
                            
code = code.replace(noImageFallback, newNoImageFallback);

// Also remove "우측 '테스트 적용'을 눌러 분석을 시작하세요." text entirely if it's there
fs.writeFileSync('src/components/pdfsplit/AdvancedAnalysisModal.tsx', code);
