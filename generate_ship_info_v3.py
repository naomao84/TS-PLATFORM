import os

code = """import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { Requirement, Column } from '../types';
import { 
  Plus, Trash2, GripVertical, GripHorizontal, Image as ImageIcon,
  Maximize2, Download, Search, RefreshCw, X, Filter, Calculator,
  ChevronDown, ChevronRight, Upload, FileJson, FileDown, Layers
} from 'lucide-react';
import * as ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';

interface ShipInfoDashboardProps {
  tabId: string;
  data: { requirements: Requirement[]; columns: Column[] };
  onUpdateData: (tabId: string, newData: { requirements: Requirement[]; columns: Column[] }) => void;
  dbPath?: string;
}

const AutoResizeTextarea = ({ value, onChange, className, placeholder, readOnly, onContextMenu, onClick }: any) => {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (ref.current) {
      ref.current.style.height = 'auto';
      ref.current.style.height = ref.current.scrollHeight + 'px';
    }
  }, [value]);
  return (
    <textarea
      ref={ref}
      value={value}
      onChange={onChange}
      onContextMenu={onContextMenu}
      onClick={onClick}
      className={`resize-none overflow-hidden block ${className}`}
      rows={1}
      placeholder={placeholder}
      readOnly={readOnly}
    />
  );
};

export default function ShipInfoDashboard({ tabId, data, onUpdateData, dbPath }: ShipInfoDashboardProps) {
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const [expandedImage, setExpandedImage] = useState<string | null>(null);
  
  const projects = data.requirements;
  const specs = data.columns;

  // Auto-inject 'type' column at the first row and set samples (FFX, KDX, OPV)
  const typeSpecInjected = useRef(false);
  useEffect(() => {
    const hasType = specs.some(s => s.label.toLowerCase() === 'type' || s.label === '함종');
    if (!hasType && !typeSpecInjected.current) {
      typeSpecInjected.current = true;
      const typeSpecId = `SPEC-TYPE-${Date.now()}`;
      const newSpecs = [{ id: typeSpecId, label: 'type', description: '' }, ...specs];
      const types = ['FFX', 'KDX', 'OPV'];
      
      let newProjects = projects;
      if (projects.length === 0) {
        newProjects = Array.from({ length: 4 }).map((_, i) => ({
          id: `PROJ-${Date.now()}-${i}`,
          title: `새 프로젝트 ${i + 1}`,
          status: 'TODO' as any,
          priority: 'MEDIUM' as any,
          assignees: [],
          dueDate: '',
          customColumns: { [typeSpecId]: types[i % types.length] }
        }));
      } else {
        newProjects = projects.map((p, i) => ({
          ...p,
          customColumns: { ...p.customColumns, [typeSpecId]: p.customColumns?.[typeSpecId] || types[i % types.length] }
        }));
      }
      setTimeout(() => {
        onUpdateData(tabId, { requirements: newProjects, columns: newSpecs });
      }, 0);
    }
  }, [specs, projects, tabId, onUpdateData]);

  // Comparison & View Mode State
  const [isCompareMode, setIsCompareMode] = useState(false);
  const [selectedProjectIds, setSelectedProjectIds] = useState<Set<string>>(new Set());
  const [baselineProjectId, setBaselineProjectId] = useState<string | null>(null);
  const [showDiffOnly, setShowDiffOnly] = useState(false);

  // Type Filter State (Independent)
  const [selectedTypeFilter, setSelectedTypeFilter] = useState<string>('ALL');
  const typeSpec = specs.find(s => s.label.toLowerCase() === 'type' || s.label === '함종');
  const availableTypes = useMemo(() => {
    if (!typeSpec) return [];
    const types = projects.map(p => p.customColumns?.[typeSpec.id]).filter(t => t && t.trim() !== '');
    return Array.from(new Set(types));
  }, [projects, typeSpec]);

  // Generic Filter State
  const [filterSpecId, setFilterSpecId] = useState<string | null>(null);
  const [filterValue, setFilterValue] = useState<string>('');

  // Group Collapse State
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());

  // Formula Modal State
  const [formulaModal, setFormulaModal] = useState<{ isOpen: boolean, specId: string | null }>({ isOpen: false, specId: null });
  const [formulaTokens, setFormulaTokens] = useState<string[]>(Array(7).fill(''));

  const toggleGroup = (groupId: string) => {
    const newSet = new Set(collapsedGroups);
    if (newSet.has(groupId)) newSet.delete(groupId);
    else newSet.add(groupId);
    setCollapsedGroups(newSet);
  };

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
    let projs = projects;
    
    // Apply Independent Type Filter
    if (typeSpec && selectedTypeFilter !== 'ALL') {
      projs = projs.filter(p => p.customColumns?.[typeSpec.id] === selectedTypeFilter);
    }

    // Apply Generic Filter
    if (filterSpecId && filterValue.trim() !== '') {
      projs = projs.filter(p => (p.customColumns?.[filterSpecId] || '').includes(filterValue.trim()));
    }
    
    // Apply Comparison Filter
    return isCompareMode ? projs.filter(p => selectedProjectIds.has(p.id)) : projs;
  }, [isCompareMode, projects, selectedProjectIds, filterSpecId, filterValue, typeSpec, selectedTypeFilter]);

  useEffect(() => {
    if (isCompareMode && displayProjects.length > 0 && !baselineProjectId) {
      setBaselineProjectId(displayProjects[0].id);
    }
  }, [isCompareMode, displayProjects, baselineProjectId]);

  const computeValue = useCallback((proj: Requirement, spec: Column) => {
    if (spec.formula) {
      try {
        const tokens = JSON.parse(spec.formula);
        let expr = '';
        for (let i = 0; i < tokens.length; i++) {
          const t = tokens[i];
          if (!t) continue;
          if (i % 2 === 0) {
            const v = parseFloat(proj.customColumns?.[t] || '0');
            expr += isNaN(v) ? '0' : v;
          } else {
            expr += t;
          }
        }
        if (!expr) return '';
        const result = new Function('return ' + expr)();
        return isFinite(result) ? result.toString() : 'ERROR';
      } catch {
        return 'ERROR';
      }
    }
    return proj.customColumns?.[spec.id] || '';
  }, []);

  const displaySpecs = useMemo(() => {
    let result: Column[] = [];
    let currentGroupId: string | null = null;
    let skipUntilNextGroup = false;

    for (let i = 0; i < specs.length; i++) {
      const spec = specs[i];
      if (spec.isGroup) {
        currentGroupId = spec.id;
        skipUntilNextGroup = collapsedGroups.has(currentGroupId);
        result.push(spec);
      } else {
        if (!skipUntilNextGroup) {
          result.push(spec);
        }
      }
    }

    if (!isCompareMode || !showDiffOnly) return result;
    
    const specHasDiff = (specId: string) => {
      if (displayProjects.length <= 1) return false;
      const firstVal = computeValue(displayProjects[0], specs.find(s => s.id === specId) || {} as Column);
      return displayProjects.some(p => computeValue(p, specs.find(s => s.id === specId) || {} as Column) !== firstVal);
    };

    const diffResult: Column[] = [];
    for (let i = 0; i < result.length; i++) {
      const spec = result[i];
      if (spec.isGroup) {
        let hasDiffChild = false;
        let j = i + 1;
        while (j < result.length && !result[j].isGroup) {
          if (specHasDiff(result[j].id)) {
            hasDiffChild = true;
            break;
          }
          j++;
        }
        if (hasDiffChild) diffResult.push(spec);
      } else {
        if (specHasDiff(spec.id)) diffResult.push(spec);
      }
    }
    return diffResult;
  }, [specs, isCompareMode, showDiffOnly, displayProjects, collapsedGroups, computeValue]);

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

  // Load images
  useEffect(() => {
    let active = true;
    const loadImages = async () => {
      // @ts-ignore
      const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
      if (!isTauri) return;
      try {
        // @ts-ignore
        const { invoke } = await import('@tauri-apps/api/core');
        const newUrls: Record<string, string> = {};
        for (const proj of projects) {
          const path = proj.customColumns?.image_path;
          if (path && !imageUrls[path]) {
            try {
              const bytes = await invoke('read_file_direct', { path });
              if (active) {
                const blob = new Blob([new Uint8Array(bytes as any)]);
                newUrls[path] = URL.createObjectURL(blob);
              }
            } catch (e) {
              console.warn("Failed to load image", path, e);
            }
          }
        }
        if (active && Object.keys(newUrls).length > 0) {
          setImageUrls(prev => ({ ...prev, ...newUrls }));
        }
      } catch (e) {
        console.error("Image loading error", e);
      }
    };
    loadImages();
    return () => { active = false; };
  }, [projects]);

  const handleAddProject = () => {
    const newId = `PROJ-${Date.now()}`;
    const newProject: Requirement = {
      id: newId,
      title: '새 프로젝트',
      status: 'TODO',
      priority: 'MEDIUM',
      assignees: [],
      dueDate: '',
      customColumns: {}
    };
    onUpdateData(tabId, { requirements: [...projects, newProject], columns: specs });
  };

  const handleDeleteProject = (projId: string) => {
    if (!confirm('해당 프로젝트 열을 삭제하시겠습니까?')) return;
    onUpdateData(tabId, { 
      requirements: projects.filter(p => p.id !== projId),
      columns: specs
    });
  };

  const handleUpdateProjectName = (projId: string, newName: string) => {
    const newReqs = projects.map(p => p.id === projId ? { ...p, title: newName } : p);
    onUpdateData(tabId, { requirements: newReqs, columns: specs });
  };

  const handleUpdateSpecData = (projId: string, specId: string, value: string) => {
    const spec = specs.find(s => s.id === specId);
    if (spec?.formula) return; 
    
    const newReqs = projects.map(p => {
      if (p.id === projId) {
        return {
          ...p,
          customColumns: { ...(p.customColumns || {}), [specId]: value }
        };
      }
      return p;
    });
    onUpdateData(tabId, { requirements: newReqs, columns: specs });
  };

  const handleAddGroupHeader = () => {
    const newId = `GRP-${Date.now()}`;
    const newGroup: Column = {
      id: newId,
      label: '새 그룹 제목',
      isGroup: true
    };
    onUpdateData(tabId, { requirements: projects, columns: [...specs, newGroup] });
  };

  const handleAddSpecRow = () => {
    const newId = `SPEC-${Date.now()}`;
    const newSpec: Column = {
      id: newId,
      label: '새 사양 항목',
      description: ''
    };
    onUpdateData(tabId, { requirements: projects, columns: [...specs, newSpec] });
  };

  const handleDeleteSpecRow = (specId: string) => {
    if (!confirm('해당 사양 행을 삭제하시겠습니까?')) return;
    onUpdateData(tabId, { 
      requirements: projects, 
      columns: specs.filter(c => c.id !== specId)
    });
  };

  const handleAddSpecRowBelow = (specId: string) => {
    const newId = `SPEC-${Date.now()}`;
    const newSpec: Column = { id: newId, label: '새 사양 항목', description: '' };
    const idx = specs.findIndex(s => s.id === specId);
    if (idx === -1) return;
    const newSpecs = [...specs];
    newSpecs.splice(idx + 1, 0, newSpec);
    onUpdateData(tabId, { requirements: projects, columns: newSpecs });
  };

  const handleUpdateSpecLabel = (specId: string, label: string) => {
    const newSpecs = specs.map(s => s.id === specId ? { ...s, label } : s);
    onUpdateData(tabId, { requirements: projects, columns: newSpecs });
  };

  const handleUpdateSpecUnit = (specId: string, unit: string) => {
    const newSpecs = specs.map(s => s.id === specId ? { ...s, description: unit } : s);
    onUpdateData(tabId, { requirements: projects, columns: newSpecs });
  };

  // JSON Import / Export
  const jsonInputRef = useRef<HTMLInputElement>(null);
  const onJsonImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (data.requirements && data.columns) {
        onUpdateData(tabId, { requirements: data.requirements, columns: data.columns });
      } else {
        alert('올바른 호선기본정보 JSON 파일이 아닙니다.');
      }
    } catch (err) {
      alert('JSON 파일을 읽는 중 오류가 발생했습니다.');
    }
  };
  const exportToJson = () => {
    const payload = JSON.stringify({ requirements: projects, columns: specs }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    saveAs(blob, `호선기본정보_${Date.now()}.json`);
  };

  // Image Upload
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadTargetProjId, setUploadTargetProjId] = useState<string | null>(null);
  const triggerUpload = (projId: string) => {
    setUploadTargetProjId(projId);
    fileInputRef.current?.click();
  };
  const onFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!uploadTargetProjId || !e.target.files || e.target.files.length === 0) return;
    const file = e.target.files[0];
    e.target.value = ''; 
    // @ts-ignore
    const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
    if (!isTauri || !dbPath) {
      alert("웹 브라우저 모드에서는 이미지 업로드가 지원되지 않습니다.");
      return;
    }
    try {
      // @ts-ignore
      const { invoke } = await import('@tauri-apps/api/core');
      const arrayBuffer = await file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuffer);
      
      const separator = dbPath.includes('\\\\') ? '\\\\' : '/';
      const parts = dbPath.split(separator);
      parts.pop(); 
      const parentPath = parts.join(separator);
      
      const ext = file.name.split('.').pop() || 'png';
      const newFileName = `proj_${uploadTargetProjId}_${Date.now()}.${ext}`;
      const imagePath = `${parentPath}${separator}images${separator}${newFileName}`;
      
      await invoke("save_binary_file", { path: imagePath, contents: Array.from(bytes) });
      
      const newReqs = projects.map(p => {
        if (p.id === uploadTargetProjId) {
          return {
            ...p,
            customColumns: { ...(p.customColumns || {}), image_path: imagePath }
          };
        }
        return p;
      });
      onUpdateData(tabId, { requirements: newReqs, columns: specs });
    } catch (err) {
      console.error(err);
      alert("이미지 업로드에 실패했습니다.");
    }
  };

  // Drag and Drop for Rows
  const [draggedSpecId, setDraggedSpecId] = useState<string | null>(null);
  const handleDragStart = (e: React.DragEvent, specId: string) => {
    setDraggedSpecId(specId);
    e.dataTransfer.effectAllowed = 'move';
  };
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };
  const handleDrop = (e: React.DragEvent, targetSpecId: string) => {
    e.preventDefault();
    if (!draggedSpecId || draggedSpecId === targetSpecId) return;

    const sourceIndex = specs.findIndex(s => s.id === draggedSpecId);
    const targetIndex = specs.findIndex(s => s.id === targetSpecId);
    if (sourceIndex === -1 || targetIndex === -1) return;

    const sourceSpec = specs[sourceIndex];
    let newSpecs = [...specs];

    if (sourceSpec.isGroup) {
      const children: Column[] = [];
      let i = sourceIndex + 1;
      while (i < specs.length && !specs[i].isGroup) {
        children.push(specs[i]);
        i++;
      }
      const itemsToMove = [sourceSpec, ...children];
      newSpecs.splice(sourceIndex, itemsToMove.length);
      
      let adjustedTargetIndex = newSpecs.findIndex(s => s.id === targetSpecId);
      if (adjustedTargetIndex === -1) adjustedTargetIndex = newSpecs.length;
      newSpecs.splice(adjustedTargetIndex, 0, ...itemsToMove);
    } else {
      newSpecs.splice(sourceIndex, 1);
      let adjustedTargetIndex = newSpecs.findIndex(s => s.id === targetSpecId);
      newSpecs.splice(adjustedTargetIndex, 0, sourceSpec);
    }
    onUpdateData(tabId, { requirements: projects, columns: newSpecs });
    setDraggedSpecId(null);
  };

  const exportToExcel = async () => {
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('호선기본정보');
    const headerRow = ['항목', '단위', ...projects.map(p => p.title)];
    worksheet.addRow(headerRow);
    worksheet.getRow(1).font = { bold: true };

    specs.forEach(spec => {
      if (spec.isGroup) {
        const groupRow = worksheet.addRow([spec.label, '', ...projects.map(() => '')]);
        groupRow.font = { bold: true };
        groupRow.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFE2E8F0' }
        };
      } else {
        const rowData = [
          spec.label,
          spec.description || '',
          ...projects.map(p => computeValue(p, spec))
        ];
        worksheet.addRow(rowData);
      }
    });

    const buffer = await workbook.xlsx.writeBuffer();
    saveAs(new Blob([buffer]), `호선기본정보_${Date.now()}.xlsx`);
  };

  const handleContextMenu = (e: React.MouseEvent, spec: Column) => {
    if (spec.isGroup) return;
    e.preventDefault();
    setFormulaModal({ isOpen: true, specId: spec.id });
    
    const tokens = Array(7).fill('');
    if (spec.formula) {
      try {
        const parsed = JSON.parse(spec.formula);
        parsed.forEach((val: string, i: number) => { tokens[i] = val; });
      } catch {}
    }
    setFormulaTokens(tokens);
  };

  const handleTokenChange = (index: number, val: string) => {
    const newTokens = [...formulaTokens];
    newTokens[index] = val;
    setFormulaTokens(newTokens);
  };

  const saveFormula = () => {
    const newSpecs = specs.map(s => {
      if (s.id === formulaModal.specId) {
        const hasContent = formulaTokens.some(t => t !== '');
        return { ...s, formula: hasContent ? JSON.stringify(formulaTokens) : undefined };
      }
      return s;
    });
    onUpdateData(tabId, { requirements: projects, columns: newSpecs });
    setFormulaModal({ isOpen: false, specId: null });
  };

  return (
    <div className="h-full flex flex-col relative">
      <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={onFileChange} />
      <input type="file" ref={jsonInputRef} className="hidden" accept=".json" onChange={onJsonImport} />
      
      {/* Header Controls */}
      <div className="flex items-center justify-between p-4 bg-brand-surface border-b border-brand-outline shrink-0">
        <h2 className="text-xl font-bold flex items-center gap-2">
          <ImageIcon className="w-5 h-5 text-brand-primary" />
          호선기본정보 (비교)
        </h2>
        
        <div className="flex items-center gap-2">
          
          {/* Independent Type Filter */}
          {typeSpec && availableTypes.length > 0 && (
            <div className="flex items-center gap-2 mr-2 bg-brand-surface-low p-1.5 rounded-md border border-brand-outline shadow-sm">
              <Layers className="w-4 h-4 text-brand-on-surface-variant ml-1" />
              <span className="text-xs font-bold text-brand-on-surface-variant">함종:</span>
              <select 
                value={selectedTypeFilter} 
                onChange={(e) => setSelectedTypeFilter(e.target.value)}
                className="bg-brand-surface border border-brand-outline text-xs rounded outline-none p-1 font-bold text-brand-primary cursor-pointer hover:border-brand-primary transition-colors"
              >
                <option value="ALL">전체보기</option>
                {availableTypes.map(t => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
          )}

          {/* Generic Filter UI */}
          <div className="flex items-center gap-2 mr-2 bg-brand-surface-low p-1.5 rounded-md border border-brand-outline">
            <Filter className="w-4 h-4 text-brand-on-surface-variant ml-1" />
            <select 
              value={filterSpecId || ''} 
              onChange={(e) => setFilterSpecId(e.target.value)}
              className="bg-brand-surface border border-brand-outline text-xs rounded outline-none p-1 font-bold text-brand-on-surface"
            >
              <option value="" className="bg-brand-surface text-brand-on-surface">필터 항목 선택...</option>
              {specs.filter(s => !s.isGroup && s.id !== typeSpec?.id).map(s => (
                <option key={s.id} value={s.id} className="bg-brand-surface text-brand-on-surface">{s.label}</option>
              ))}
            </select>
            {filterSpecId && (
              <input 
                type="text" 
                value={filterValue}
                onChange={(e) => setFilterValue(e.target.value)}
                placeholder="검색어 입력..."
                className="bg-brand-surface border border-brand-outline text-xs rounded outline-none px-2 py-1 w-24 focus:border-brand-primary"
              />
            )}
          </div>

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

          <button onClick={() => jsonInputRef.current?.click()} className="px-3 py-1.5 bg-brand-surface-high hover:bg-brand-surface-highest text-sm rounded-md flex items-center gap-1 transition-colors">
            <Upload className="w-4 h-4" /> JSON 불러오기
          </button>
          <button onClick={exportToJson} className="px-3 py-1.5 bg-brand-surface-high hover:bg-brand-surface-highest text-sm rounded-md flex items-center gap-1 transition-colors">
            <FileJson className="w-4 h-4" /> JSON 저장
          </button>

          <button onClick={handleAddGroupHeader} className="px-3 py-1.5 bg-brand-surface-high hover:bg-brand-surface-highest text-sm rounded-md flex items-center gap-1 transition-colors">
            <Plus className="w-4 h-4" /> 그룹 추가
          </button>
          <button onClick={handleAddSpecRow} className="px-3 py-1.5 bg-brand-surface-high hover:bg-brand-surface-highest text-sm rounded-md flex items-center gap-1 transition-colors">
            <Plus className="w-4 h-4" /> 사양 추가
          </button>
          <button onClick={handleAddProject} className="px-3 py-1.5 bg-brand-primary hover:bg-brand-primary/90 text-white text-sm rounded-md flex items-center gap-1 transition-colors">
            <Plus className="w-4 h-4" /> 프로젝트 추가
          </button>
          <button onClick={exportToExcel} className="px-3 py-1.5 bg-brand-success hover:bg-brand-success-container text-white text-sm rounded-md flex items-center gap-1 transition-colors">
            <FileDown className="w-4 h-4" /> 엑셀 내보내기
          </button>
        </div>
      </div>

      {/* Grid Area */}
      <div className="flex-1 overflow-x-auto overflow-y-auto bg-brand-bg relative">
        <table className="table-fixed w-max text-sm border-collapse">
          <thead className="sticky top-0 z-20 shadow-[0_1px_0_theme(colors.brand.outline)] before:absolute before:inset-0 before:-z-10 before:bg-brand-surface">
            {/* Row 1: Project Names */}
            <tr className="bg-brand-surface">
              <th className="sticky left-0 z-30 bg-brand-surface border-b-2 border-b-brand-on-surface/20 border-r border-brand-outline p-2 w-[250px] min-w-[250px] max-w-[250px] text-center font-bold">
                항목
              </th>
              <th className="sticky left-[250px] z-30 bg-brand-surface border-b-2 border-b-brand-on-surface/20 border-r border-brand-outline p-2 w-[80px] min-w-[80px] max-w-[80px] text-center font-bold">
                단위
              </th>
              {displayProjects.map((proj) => (
                <th 
                  key={proj.id} 
                  draggable={!isCompareMode}
                  onDragStart={(e) => handleProjDragStart(e, proj.id)}
                  onDragOver={handleProjDragOver}
                  onDrop={(e) => handleProjDrop(e, proj.id)}
                  className={`border-b-2 border-b-brand-on-surface/20 border-r border-brand-outline p-2 w-[300px] min-w-[300px] max-w-[300px] relative bg-brand-surface ${draggedProjId === proj.id ? 'opacity-50' : ''}`}
                >
                  <div className="flex items-center gap-2 w-full group/proj">
                    {!isCompareMode && (
                      <div 
                        onClick={() => toggleProjectSelection(proj.id)} 
                        className={`shrink-0 w-4 h-4 cursor-pointer rounded border flex items-center justify-center transition-colors ${selectedProjectIds.has(proj.id) ? 'bg-brand-primary border-brand-primary text-brand-on-primary' : 'bg-brand-surface border-brand-outline text-transparent hover:border-brand-primary'}`} 
                        title="비교 선택"
                      >
                        <svg viewBox="0 0 14 14" fill="none" className="w-3 h-3 stroke-current" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="2.75 7 5.75 10 11.25 3.5"></polyline>
                        </svg>
                      </div>
                    )}
                    {isCompareMode && (
                      <div 
                        onClick={() => setBaselineProjectId(proj.id)} 
                        className={`shrink-0 w-4 h-4 cursor-pointer rounded-full border flex items-center justify-center transition-colors ${baselineProjectId === proj.id ? 'bg-brand-primary border-brand-primary text-brand-on-primary' : 'bg-brand-surface border-brand-outline text-transparent hover:border-brand-primary'}`} 
                        title="기준 호선"
                      >
                        <div className={`w-1.5 h-1.5 rounded-full ${baselineProjectId === proj.id ? 'bg-brand-on-primary' : 'bg-transparent'}`} />
                      </div>
                    )}
                    <AutoResizeTextarea 
                      value={proj.title} 
                      onChange={(e: any) => handleUpdateProjectName(proj.id, e.target.value)}
                      className="bg-transparent border-none outline-none font-bold text-center w-full focus:ring-1 focus:ring-brand-primary rounded"
                      placeholder="프로젝트 명"
                    />
                    {!isCompareMode && (
                      <div className="flex items-center gap-0.5 opacity-0 group-hover/proj:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
                        <div className="cursor-grab text-brand-on-surface-variant hover:text-brand-primary">
                          <GripHorizontal className="w-3.5 h-3.5" />
                        </div>
                        <button onClick={() => handleDeleteProject(proj.id)} className="text-brand-error hover:text-brand-error">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </th>
              ))}
            </tr>
            {/* Row 2: Images */}
            <tr className="bg-brand-surface">
              <th className="sticky left-0 z-30 bg-brand-surface border-b border-r border-brand-outline p-2 text-center text-brand-on-surface-variant font-medium">
                형상
              </th>
              <th className="sticky left-[250px] z-30 bg-brand-surface border-b border-r border-brand-outline p-2"></th>
              {displayProjects.map((proj) => {
                const imgPath = proj.customColumns?.image_path;
                const url = imgPath ? imageUrls[imgPath] : null;
                return (
                  <th key={`img-${proj.id}`} className="border-b border-r border-brand-outline p-2 bg-brand-surface align-top h-[160px]">
                    {url ? (
                      <div className="relative w-full h-[140px] group rounded-md overflow-hidden bg-black/5 flex items-center justify-center">
                        <img src={url} alt={proj.title} className="w-full h-full object-cover" />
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
              })}
            </tr>
          </thead>
          
          <tbody>
            {displaySpecs.map((spec) => {
              if (spec.isGroup) {
                const isCollapsed = collapsedGroups.has(spec.id);
                return (
                  <tr 
                    key={spec.id}
                    draggable
                    onDragStart={(e) => handleDragStart(e, spec.id)}
                    onDragOver={handleDragOver}
                    onDrop={(e) => handleDrop(e, spec.id)}
                    className={`bg-brand-surface-highest font-bold text-brand-on-surface ${draggedSpecId === spec.id ? 'opacity-50' : ''}`}
                  >
                    <td className="sticky left-0 z-10 bg-brand-surface-highest border-b border-r border-brand-outline p-0">
                      <div className="flex items-center gap-1 w-full px-2 py-2 group/grp">
                        <div className="cursor-grab text-brand-on-surface-variant shrink-0 mr-1 opacity-0 group-hover/grp:opacity-100 transition-opacity">
                          <GripVertical className="w-4 h-4" />
                        </div>
                        <AutoResizeTextarea 
                          value={spec.label} 
                          onChange={(e: any) => handleUpdateSpecLabel(spec.id, e.target.value)}
                          onClick={() => toggleGroup(spec.id)}
                          className="bg-transparent border-none outline-none font-bold w-full text-brand-on-surface cursor-pointer"
                        />
                        <div className="opacity-0 group-hover/grp:opacity-100 shrink-0 ml-auto flex items-center gap-1 transition-opacity">
                          <button onClick={() => handleAddSpecRowBelow(spec.id)} className="text-brand-primary hover:text-brand-primary/80" title="아래에 행 추가">
                            <Plus className="w-3 h-3" />
                          </button>
                          <button onClick={() => handleDeleteSpecRow(spec.id)} className="text-brand-error hover:text-brand-error/80" title="삭제">
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </td>
                    <td className="sticky left-[250px] z-10 bg-brand-surface-highest border-b border-r border-brand-outline"></td>
                    {displayProjects.map(p => {
                      const isBaseline = isCompareMode && baselineProjectId === p.id;
                      return (
                        <td key={`${spec.id}-${p.id}`} className={`border-b border-r border-brand-outline p-0 ${isBaseline ? 'bg-brand-primary/5' : ''}`}></td>
                      );
                    })}
                  </tr>
                );
              }
              
              return (
                <tr 
                  key={spec.id}
                  draggable
                  onDragStart={(e) => handleDragStart(e, spec.id)}
                  onDragOver={handleDragOver}
                  onDrop={(e) => handleDrop(e, spec.id)}
                  className={`hover:bg-brand-surface-high transition-colors ${draggedSpecId === spec.id ? 'opacity-50' : ''}`}
                >
                  <td className="sticky left-0 z-10 bg-brand-surface border-b border-r border-brand-outline p-0 group">
                    <div className="flex items-center gap-2 w-full px-2 py-1.5 h-full pl-6">
                      <div className="cursor-grab text-brand-on-surface-variant opacity-0 group-hover:opacity-100 shrink-0">
                        <GripVertical className="w-4 h-4" />
                      </div>
                      <AutoResizeTextarea 
                        value={spec.label} 
                        onChange={(e: any) => handleUpdateSpecLabel(spec.id, e.target.value)}
                        onContextMenu={(e: any) => handleContextMenu(e, spec)}
                        className={`bg-transparent border-none outline-none w-full text-brand-on-surface ${spec.formula ? 'text-brand-primary underline decoration-dashed' : ''}`}
                        placeholder={spec.formula ? "계산 항목" : "항목 명"}
                        title={spec.formula ? "우클릭하여 수식 수정" : "우클릭하여 수식(사칙연산) 추가"}
                      />
                      <div className="opacity-0 group-hover:opacity-100 shrink-0 ml-auto flex items-center gap-1 transition-opacity">
                        <button onClick={() => handleAddSpecRowBelow(spec.id)} className="text-brand-primary hover:text-brand-primary/80" title="아래에 행 추가">
                          <Plus className="w-3 h-3" />
                        </button>
                        <button onClick={() => handleDeleteSpecRow(spec.id)} className="text-brand-error hover:text-brand-error/80" title="삭제">
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </td>
                  <td className="sticky left-[250px] z-10 bg-brand-surface border-b border-r border-brand-outline p-0">
                     <AutoResizeTextarea 
                        value={spec.description || ''} 
                        onChange={(e: any) => handleUpdateSpecUnit(spec.id, e.target.value)}
                        className="bg-transparent border-none outline-none w-full text-center px-2 py-1.5 text-brand-on-surface-variant"
                        placeholder="단위"
                      />
                  </td>
                  {displayProjects.map(p => {
                    const isBaseline = isCompareMode && baselineProjectId === p.id;
                    const val = computeValue(p, spec);
                    const baselineVal = baselineProjectId ? computeValue(displayProjects.find(bp => bp.id === baselineProjectId) || p, spec) : '';
                    const isDiff = isCompareMode && baselineProjectId && !isBaseline && val !== baselineVal;
                    
                    return (
                      <td key={`${spec.id}-${p.id}`} className={`border-b border-r border-brand-outline p-0 ${isBaseline ? 'bg-brand-primary/5' : ''}`}>
                        <AutoResizeTextarea 
                          value={val} 
                          onChange={(e: any) => handleUpdateSpecData(p.id, spec.id, e.target.value)}
                          readOnly={!!spec.formula}
                          className={`bg-transparent border-none outline-none w-full px-3 py-1.5 text-right font-normal transition-colors ${isDiff ? 'text-brand-error font-bold' : 'text-brand-on-surface'} ${spec.formula ? 'bg-black/5 cursor-not-allowed' : ''}`}
                          placeholder={spec.formula ? "자동 계산됨" : "-"}
                        />
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Expanded Image Modal */}
      {expandedImage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4" onClick={() => setExpandedImage(null)}>
          <div className="relative max-w-full max-h-full">
            <button 
              onClick={() => setExpandedImage(null)}
              className="absolute -top-12 right-0 p-2 text-white hover:text-brand-primary bg-black/50 rounded-full"
            >
              <X className="w-6 h-6" />
            </button>
            <img src={expandedImage} alt="확대 이미지" className="max-w-[90vw] max-h-[90vh] object-contain rounded shadow-2xl" />
          </div>
        </div>
      )}

      {/* Formula Modal */}
      {formulaModal.isOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-brand-surface p-6 rounded-lg w-[600px] shadow-2xl border border-brand-outline">
            <h3 className="text-lg font-bold mb-2 flex items-center gap-2 text-brand-on-surface">
              <Calculator className="w-5 h-5 text-brand-primary" /> 행 간 사칙연산 설정
            </h3>
            <p className="text-sm text-brand-on-surface-variant mb-6">
              최대 4개의 항목과 사칙연산(+, -, *, /)을 조합하여 자동 계산 셀을 만들 수 있습니다.<br/>비워두면 해당 항목은 무시됩니다.
            </p>
            
            <div className="flex items-center gap-2 mb-8 bg-brand-surface-high p-4 rounded-lg">
              {/* Op 1 */}
              <select value={formulaTokens[0]} onChange={(e) => handleTokenChange(0, e.target.value)} className="flex-1 bg-brand-surface border border-brand-outline rounded p-2 text-sm outline-none text-brand-on-surface">
                <option value="">(항목 A)</option>
                {specs.filter(s => !s.isGroup && s.id !== formulaModal.specId).map(s => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>

              {/* Opr 1 */}
              <select value={formulaTokens[1]} onChange={(e) => handleTokenChange(1, e.target.value)} className="w-14 bg-brand-surface border border-brand-outline rounded p-2 text-sm outline-none text-center font-bold text-brand-on-surface">
                <option value=""></option>
                <option value="+">+</option>
                <option value="-">-</option>
                <option value="*">×</option>
                <option value="/">÷</option>
              </select>

              {/* Op 2 */}
              <select value={formulaTokens[2]} onChange={(e) => handleTokenChange(2, e.target.value)} className="flex-1 bg-brand-surface border border-brand-outline rounded p-2 text-sm outline-none text-brand-on-surface">
                <option value="">(항목 B)</option>
                {specs.filter(s => !s.isGroup && s.id !== formulaModal.specId).map(s => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            </div>
            
            <div className="flex items-center gap-2 mb-6 bg-brand-surface-high p-4 rounded-lg">
              {/* Opr 2 */}
              <select value={formulaTokens[3]} onChange={(e) => handleTokenChange(3, e.target.value)} className="w-14 bg-brand-surface border border-brand-outline rounded p-2 text-sm outline-none text-center font-bold text-brand-on-surface">
                <option value=""></option>
                <option value="+">+</option>
                <option value="-">-</option>
                <option value="*">×</option>
                <option value="/">÷</option>
              </select>

              {/* Op 3 */}
              <select value={formulaTokens[4]} onChange={(e) => handleTokenChange(4, e.target.value)} className="flex-1 bg-brand-surface border border-brand-outline rounded p-2 text-sm outline-none text-brand-on-surface">
                <option value="">(항목 C)</option>
                {specs.filter(s => !s.isGroup && s.id !== formulaModal.specId).map(s => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
              
              {/* Opr 3 */}
              <select value={formulaTokens[5]} onChange={(e) => handleTokenChange(5, e.target.value)} className="w-14 bg-brand-surface border border-brand-outline rounded p-2 text-sm outline-none text-center font-bold text-brand-on-surface">
                <option value=""></option>
                <option value="+">+</option>
                <option value="-">-</option>
                <option value="*">×</option>
                <option value="/">÷</option>
              </select>

              {/* Op 4 */}
              <select value={formulaTokens[6]} onChange={(e) => handleTokenChange(6, e.target.value)} className="flex-1 bg-brand-surface border border-brand-outline rounded p-2 text-sm outline-none text-brand-on-surface">
                <option value="">(항목 D)</option>
                {specs.filter(s => !s.isGroup && s.id !== formulaModal.specId).map(s => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            </div>

            <div className="flex justify-end gap-3 mt-6">
              <button 
                onClick={() => {
                  setFormulaTokens(Array(7).fill(''));
                  const newSpecs = specs.map(s => s.id === formulaModal.specId ? { ...s, formula: undefined } : s);
                  onUpdateData(tabId, { requirements: projects, columns: newSpecs });
                  setFormulaModal({ isOpen: false, specId: null });
                }} 
                className="px-4 py-2 border border-brand-error text-brand-error rounded hover:bg-brand-error/10 mr-auto"
              >
                수식 초기화
              </button>
              <button onClick={() => setFormulaModal({isOpen: false, specId: null})} className="px-4 py-2 border border-brand-outline text-brand-on-surface rounded hover:bg-brand-surface-high">
                취소
              </button>
              <button onClick={saveFormula} className="px-4 py-2 bg-brand-primary text-white rounded hover:bg-brand-primary/90 font-bold">
                저장 및 적용
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
"""

with open('src/components/ShipInfoDashboard.tsx', 'w') as f:
    f.write(code)

