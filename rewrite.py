import re

with open('src/components/ShipInfoDashboard.tsx', 'r') as f:
    content = f.read()

# 1. Imports
content = content.replace(
    "import { \n  Plus, Trash2, GripVertical, Image as ImageIcon,\n  Maximize2, Download, Search, RefreshCw, X\n} from 'lucide-react';",
    "import { \n  Plus, Trash2, GripVertical, GripHorizontal, Image as ImageIcon,\n  Maximize2, Download, Search, RefreshCw, X\n} from 'lucide-react';"
)

# 2. State setup
state_inject = """  const projects = data.requirements; // Projects are mapped to Requirements
  const specs = data.columns;         // Specs are mapped to Columns

  // Comparison & View Mode State
  const [isCompareMode, setIsCompareMode] = useState(false);
  const [selectedProjectIds, setSelectedProjectIds] = useState<Set<string>>(new Set());
  const [baselineProjectId, setBaselineProjectId] = useState<string | null>(null);
  const [showDiffOnly, setShowDiffOnly] = useState(false);

  const toggleProjectSelection = (id: string) => {
    const newSet = new Set(selectedProjectIds);
    if (newSet.has(id)) newSet.delete(id);
    else newSet.add(id);
    setSelectedProjectIds(newSet);
    if (baselineProjectId === id && !newSet.has(id)) {
      setBaselineProjectId(null);
    }
  };

  const displayProjects = useMemo(() => {
    return isCompareMode ? projects.filter(p => selectedProjectIds.has(p.id)) : projects;
  }, [isCompareMode, projects, selectedProjectIds]);

  useEffect(() => {
    if (isCompareMode && displayProjects.length > 0 && !baselineProjectId) {
      setBaselineProjectId(displayProjects[0].id);
    }
  }, [isCompareMode, displayProjects, baselineProjectId]);

  const displaySpecs = useMemo(() => {
    if (!isCompareMode || !showDiffOnly) return specs;
    
    const specHasDiff = (specId: string) => {
      if (displayProjects.length <= 1) return false;
      const firstVal = displayProjects[0].customColumns?.[specId] || '';
      return displayProjects.some(p => (p.customColumns?.[specId] || '') !== firstVal);
    };

    const result: Column[] = [];
    for (let i = 0; i < specs.length; i++) {
      const spec = specs[i];
      if (spec.isGroup) {
        let hasDiffChild = false;
        let j = i + 1;
        while (j < specs.length && !specs[j].isGroup) {
          if (specHasDiff(specs[j].id)) {
            hasDiffChild = true;
            break;
          }
          j++;
        }
        if (hasDiffChild) result.push(spec);
      } else {
        if (specHasDiff(spec.id)) result.push(spec);
      }
    }
    return result;
  }, [specs, isCompareMode, showDiffOnly, displayProjects]);

  // Project Column Drag and Drop
  const [draggedProjId, setDraggedProjId] = useState<string | null>(null);
  const handleProjDragStart = (e: React.DragEvent, projId: string) => {
    if (isCompareMode) return;
    setDraggedProjId(projId);
    e.dataTransfer.effectAllowed = 'move';
  };
  const handleProjDragOver = (e: React.DragEvent) => {
    if (isCompareMode) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };
  const handleProjDrop = (e: React.DragEvent, targetProjId: string) => {
    if (isCompareMode) return;
    e.preventDefault();
    if (!draggedProjId || draggedProjId === targetProjId) return;

    const sourceIndex = projects.findIndex(p => p.id === draggedProjId);
    const targetIndex = projects.findIndex(p => p.id === targetProjId);
    if (sourceIndex === -1 || targetIndex === -1) return;

    const newProjects = [...projects];
    const [removed] = newProjects.splice(sourceIndex, 1);
    newProjects.splice(targetIndex, 0, removed);

    onUpdateData(tabId, { requirements: newProjects, columns: specs });
    setDraggedProjId(null);
  };
"""
content = content.replace(
    "  const projects = data.requirements; // Projects are mapped to Requirements\n  const specs = data.columns;         // Specs are mapped to Columns",
    state_inject
)

# 3. Toolbar Additions
toolbar_inject = """<div className="flex items-center gap-2">
          <div className="flex items-center gap-4 mr-4">
            <label className="flex items-center gap-2 cursor-pointer">
              <div className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${isCompareMode ? 'bg-brand-primary' : 'bg-brand-surface-highest'}`}>
                <input type="checkbox" className="hidden" checked={isCompareMode} onChange={(e) => setIsCompareMode(e.target.checked)} />
                <span className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${isCompareMode ? 'translate-x-5' : 'translate-x-1'}`} />
              </div>
              <span className={`text-sm font-bold ${isCompareMode ? 'text-brand-primary' : 'text-brand-on-surface-variant'}`}>비교 모드 ({selectedProjectIds.size}개)</span>
            </label>

            {isCompareMode && (
              <label className="flex items-center gap-1.5 cursor-pointer bg-brand-surface-low px-2 py-1 rounded">
                <input type="checkbox" checked={showDiffOnly} onChange={(e) => setShowDiffOnly(e.target.checked)} className="rounded border-brand-outline text-brand-primary focus:ring-brand-primary/50" />
                <span className="text-sm text-brand-on-surface">차이점만 보기</span>
              </label>
            )}
          </div>
"""
content = content.replace(
    '<div className="flex items-center gap-2">',
    toolbar_inject
)


# 4. Table Header modifications
th_replace = """{displayProjects.map((proj) => (
                  <th 
                    key={proj.id} 
                    draggable={!isCompareMode}
                    onDragStart={(e) => handleProjDragStart(e, proj.id)}
                    onDragOver={handleProjDragOver}
                    onDrop={(e) => handleProjDrop(e, proj.id)}
                    className={`border-b border-r border-brand-outline p-2 min-w-[200px] w-[200px] relative bg-brand-surface ${draggedProjId === proj.id ? 'opacity-50' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2 h-5">
                      {!isCompareMode && (
                        <label className="flex items-center gap-1 cursor-pointer text-xs font-normal text-brand-on-surface-variant hover:text-brand-primary">
                          <input type="checkbox" checked={selectedProjectIds.has(proj.id)} onChange={() => toggleProjectSelection(proj.id)} className="rounded border-brand-outline" />
                          <span>비교 선택</span>
                        </label>
                      )}
                      {isCompareMode && (
                        <label className="flex items-center gap-1 cursor-pointer text-xs font-bold text-brand-primary">
                          <input type="radio" checked={baselineProjectId === proj.id} onChange={() => setBaselineProjectId(proj.id)} name="baseline" className="text-brand-primary" />
                          <span>기준 호선</span>
                        </label>
                      )}
                      {!isCompareMode && (
                        <div className="cursor-grab text-brand-on-surface-variant hover:text-brand-primary ml-auto">
                          <GripHorizontal className="w-4 h-4" />
                        </div>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <input 
                        type="text" 
                        value={proj.title} 
                        onChange={(e) => handleUpdateProjectName(proj.id, e.target.value)}
                        className="bg-transparent border-none outline-none font-bold text-center w-full focus:ring-1 focus:ring-brand-primary rounded"
                        placeholder="프로젝트 명"
                      />
                      {!isCompareMode && (
                        <button onClick={() => handleDeleteProject(proj.id)} className="text-brand-error opacity-50 hover:opacity-100 shrink-0">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </th>
                ))}"""

# Need to find the exact existing map for projects in the thead
old_th_pattern = r"\{projects\.map\(\(proj\) => \(\s*<th key=\{proj\.id\}.*?</th>\s*\)\)\}"
content = re.sub(old_th_pattern, th_replace, content, flags=re.DOTALL)


# 5. Image row modifications
img_replace = """{displayProjects.map((proj) => {
                  const imgPath = proj.customColumns?.image_path;
                  const url = imgPath ? imageUrls[imgPath] : null;

                  return (
                    <th key={`img-${proj.id}`} className="border-b border-r border-brand-outline p-2 bg-brand-surface-low align-top h-[160px]">
                      {url ? (
                        <div className="relative w-full h-[140px] group rounded-md overflow-hidden bg-black/5 flex items-center justify-center">
                          <img src={url} alt={proj.title} className="max-w-full max-h-full object-contain" />
                          <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center gap-2 transition-opacity">
                            <button onClick={() => setExpandedImage(url)} className="p-1.5 bg-white/20 hover:bg-white/40 rounded text-white" title="확대">
                              <Maximize2 className="w-4 h-4" />
                            </button>
                            <button onClick={() => triggerUpload(proj.id)} className="p-1.5 bg-white/20 hover:bg-white/40 rounded text-white" title="변경">
                              <RefreshCw className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button 
                          onClick={() => triggerUpload(proj.id)}
                          className="w-full h-[140px] border-2 border-dashed border-brand-outline hover:border-brand-primary rounded-md flex flex-col items-center justify-center text-brand-on-surface-variant hover:text-brand-primary transition-colors bg-brand-surface"
                        >
                          <ImageIcon className="w-6 h-6 mb-1" />
                          <span className="text-xs">이미지 등록</span>
                        </button>
                      )}
                    </th>
                  );
                })}"""
old_img_pattern = r"\{projects\.map\(\(proj\) => \{\s*const imgPath = proj\.customColumns\?\.image_path;.*?</th>\s*\);\s*\}\)\}"
content = re.sub(old_img_pattern, img_replace, content, flags=re.DOTALL)


# 6. Body rendering modifications
# Replace {specs.map((spec) => { with {displaySpecs.map((spec) => {
content = content.replace("{specs.map((spec) => {", "{displaySpecs.map((spec) => {")

# Replace empty group td: {projects.map(p => ...
content = content.replace("{projects.map(p => (", "{displayProjects.map(p => (")

# Data row tds
td_replace = """{displayProjects.map(p => {
                      const isBaseline = isCompareMode && baselineProjectId === p.id;
                      const val = p.customColumns?.[spec.id] || '';
                      const baselineVal = baselineProjectId ? (displayProjects.find(bp => bp.id === baselineProjectId)?.customColumns?.[spec.id] || '') : '';
                      const isDiff = isCompareMode && baselineProjectId && !isBaseline && val !== baselineVal;

                      return (
                        <td key={`${spec.id}-${p.id}`} className={`border-b border-r border-brand-outline p-0 ${isBaseline ? 'bg-brand-primary-container/10' : ''}`}>
                          <input 
                            type="text"
                            value={val} 
                            onChange={(e) => handleUpdateSpecData(p.id, spec.id, e.target.value)}
                            className={`bg-transparent border-none outline-none w-full px-3 py-1.5 text-right font-mono transition-colors ${isDiff ? 'text-brand-error font-bold bg-brand-error/5' : ''}`}
                            placeholder="-"
                          />
                        </td>
                      );
                    })}"""
old_td_pattern = r"\{displayProjects\.map\(p => \(\s*<td key=\{\`\$\{spec\.id\}-\$\{p\.id\}\`\}.*?</td>\s*\)\)\}"
content = re.sub(old_td_pattern, td_replace, content, flags=re.DOTALL)


with open('src/components/ShipInfoDashboard.tsx', 'w') as f:
    f.write(content)
