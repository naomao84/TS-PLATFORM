import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { Requirement, Column } from '../types';
import { 
  Plus, Trash2, GripVertical, GripHorizontal, Image as ImageIcon,
  Maximize2, Download, Search, RefreshCw, X
} from 'lucide-react';
import * as ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';

interface ShipInfoDashboardProps {
  tabId: string;
  data: { requirements: Requirement[]; columns: Column[] };
  onUpdateData: (tabId: string, newData: { requirements: Requirement[]; columns: Column[] }) => void;
  dbPath?: string;
}

export default function ShipInfoDashboard({ tabId, data, onUpdateData, dbPath }: ShipInfoDashboardProps) {
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const [expandedImage, setExpandedImage] = useState<string | null>(null);
  
  const projects = data.requirements; // Projects are mapped to Requirements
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

  const handleUpdateSpecLabel = (specId: string, label: string) => {
    const newSpecs = specs.map(s => s.id === specId ? { ...s, label } : s);
    onUpdateData(tabId, { requirements: projects, columns: newSpecs });
  };

  const handleUpdateSpecUnit = (specId: string, unit: string) => {
    const newSpecs = specs.map(s => s.id === specId ? { ...s, description: unit } : s);
    onUpdateData(tabId, { requirements: projects, columns: newSpecs });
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
    e.target.value = ''; // reset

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
      
      const separator = dbPath.includes('\\') ? '\\' : '/';
      const parts = dbPath.split(separator);
      parts.pop(); // remove file.json
      const parentPath = parts.join(separator);
      
      const ext = file.name.split('.').pop() || 'png';
      const newFileName = `proj_${uploadTargetProjId}_${Date.now()}.${ext}`;
      const imagePath = `${parentPath}${separator}images${separator}${newFileName}`;
      
      await invoke("save_binary_file", { path: imagePath, contents: Array.from(bytes) });
      
      // Update Project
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

  // --- Drag and Drop for Rows (Specs & Groups) ---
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
      // Find all children belonging to this group
      const children: Column[] = [];
      let i = sourceIndex + 1;
      while (i < specs.length && !specs[i].isGroup) {
        children.push(specs[i]);
        i++;
      }
      
      // Remove group and its children
      const itemsToMove = [sourceSpec, ...children];
      newSpecs.splice(sourceIndex, itemsToMove.length);

      // Recalculate target index after removal
      let adjustedTargetIndex = newSpecs.findIndex(s => s.id === targetSpecId);
      if (adjustedTargetIndex === -1) {
        adjustedTargetIndex = newSpecs.length; // If dropped at the end
      }
      
      // Insert items at target index
      newSpecs.splice(adjustedTargetIndex, 0, ...itemsToMove);
    } else {
      // Single row move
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

    // Headers
    const headerRow = ['항목', '단위', ...projects.map(p => p.title)];
    worksheet.addRow(headerRow);
    worksheet.getRow(1).font = { bold: true };

    // Data rows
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
          spec.description || '', // unit
          ...projects.map(p => p.customColumns?.[spec.id] || '')
        ];
        worksheet.addRow(rowData);
      }
    });

    const buffer = await workbook.xlsx.writeBuffer();
    saveAs(new Blob([buffer]), `호선기본정보_${Date.now()}.xlsx`);
  };

  return (
    <div className="h-full flex flex-col relative">
      {/* Hidden file input for image upload */}
      <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={onFileChange} />

      {/* Header Controls */}
      <div className="flex items-center justify-between p-4 bg-brand-surface border-b border-brand-outline shrink-0">
        <h2 className="text-xl font-bold flex items-center gap-2">
          <ImageIcon className="w-5 h-5 text-brand-primary" />
          호선기본정보 (비교)
        </h2>
        <div className="flex items-center gap-2">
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

          <button onClick={handleAddGroupHeader} className="px-3 py-1.5 bg-brand-surface-high hover:bg-brand-surface-highest text-sm rounded-md flex items-center gap-1 transition-colors">
            <Plus className="w-4 h-4" /> 그룹 제목 추가
          </button>
          <button onClick={handleAddSpecRow} className="px-3 py-1.5 bg-brand-surface-high hover:bg-brand-surface-highest text-sm rounded-md flex items-center gap-1 transition-colors">
            <Plus className="w-4 h-4" /> 사양 항목 추가
          </button>
          <button onClick={handleAddProject} className="px-3 py-1.5 bg-brand-primary hover:bg-brand-primary-container text-white text-sm rounded-md flex items-center gap-1 transition-colors">
            <Plus className="w-4 h-4" /> 프로젝트(열) 추가
          </button>
          <button onClick={exportToExcel} className="px-3 py-1.5 bg-brand-success hover:bg-brand-success-container text-white text-sm rounded-md flex items-center gap-1 transition-colors">
            <Download className="w-4 h-4" /> 엑셀 내보내기
          </button>
        </div>
      </div>

      {/* Transposed Grid Area */}
      <div className="flex-1 overflow-auto bg-brand-bg relative">
        <div className="inline-block min-w-full">
          <table className="w-full text-sm border-collapse">
            <thead className="sticky top-0 z-20 bg-brand-surface shadow-sm">
              {/* Row 1: Project Names */}
              <tr>
                <th className="sticky left-0 z-30 bg-brand-surface border-b border-r border-brand-outline p-2 w-[250px] min-w-[250px] text-center font-bold">
                  항목
                </th>
                <th className="sticky left-[250px] z-30 bg-brand-surface border-b border-r border-brand-outline p-2 w-[80px] min-w-[80px] text-center font-bold">
                  단위
                </th>
                {displayProjects.map((proj) => (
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
                ))}
              </tr>

              {/* Row 2: Images */}
              <tr>
                <th className="sticky left-0 z-30 bg-brand-surface border-b border-r border-brand-outline p-2 text-center text-brand-on-surface-variant font-medium">
                  외관/이미지
                </th>
                <th className="sticky left-[250px] z-30 bg-brand-surface border-b border-r border-brand-outline p-2"></th>
                {displayProjects.map((proj) => {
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
                })}
              </tr>
            </thead>
            
            <tbody>
              {displaySpecs.map((spec) => {
                if (spec.isGroup) {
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
                        <div className="flex items-center gap-2 w-full px-2 py-2">
                          <div className="cursor-grab text-brand-on-surface-variant shrink-0">
                            <GripVertical className="w-4 h-4" />
                          </div>
                          <input 
                            type="text" 
                            value={spec.label} 
                            onChange={(e) => handleUpdateSpecLabel(spec.id, e.target.value)}
                            className="bg-transparent border-none outline-none font-bold w-full"
                          />
                          <button onClick={() => handleDeleteSpecRow(spec.id)} className="text-brand-error opacity-50 hover:opacity-100 shrink-0 ml-auto">
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                      <td className="sticky left-[250px] z-10 bg-brand-surface-highest border-b border-r border-brand-outline"></td>
                      {displayProjects.map(p => {
                      const isBaseline = isCompareMode && baselineProjectId === p.id;
                      const val = p.customColumns?.[spec.id] || '';
                      const baselineVal = baselineProjectId ? (displayProjects.find(bp => bp.id === baselineProjectId)?.customColumns?.[spec.id] || '') : '';
                      const isDiff = isCompareMode && baselineProjectId && !isBaseline && val !== baselineVal;

                      return (
                        <td key={`${spec.id}-${p.id}`} className={`border-b border-r border-brand-outline p-0 ${isBaseline ? 'bg-brand-primary/5' : ''}`}>
                          <input 
                            type="text"
                            value={val} 
                            onChange={(e) => handleUpdateSpecData(p.id, spec.id, e.target.value)}
                            className={`bg-transparent border-none outline-none w-full px-3 py-1.5 text-right font-mono transition-colors ${isDiff ? 'text-brand-error font-bold ' : ''}`}
                            placeholder="-"
                          />
                        </td>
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
                    {/* Item Name */}
                    <td className="sticky left-0 z-10 bg-brand-surface border-b border-r border-brand-outline p-0 group">
                      <div className="flex items-center gap-2 w-full px-2 py-1.5 h-full">
                        <div className="cursor-grab text-brand-on-surface-variant opacity-0 group-hover:opacity-100 shrink-0">
                          <GripVertical className="w-4 h-4" />
                        </div>
                        <input 
                          type="text" 
                          value={spec.label} 
                          onChange={(e) => handleUpdateSpecLabel(spec.id, e.target.value)}
                          className="bg-transparent border-none outline-none w-full"
                        />
                        <button onClick={() => handleDeleteSpecRow(spec.id)} className="text-brand-error opacity-0 group-hover:opacity-100 shrink-0 ml-auto">
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </td>

                    {/* Unit */}
                    <td className="sticky left-[250px] z-10 bg-brand-surface border-b border-r border-brand-outline p-0">
                       <input 
                          type="text" 
                          value={spec.description || ''} 
                          onChange={(e) => handleUpdateSpecUnit(spec.id, e.target.value)}
                          className="bg-transparent border-none outline-none w-full text-center px-2 py-1.5 text-brand-on-surface-variant"
                          placeholder="단위"
                        />
                    </td>

                    {/* Data Cells */}
                    {displayProjects.map(p => {
                      const isBaseline = isCompareMode && baselineProjectId === p.id;
                      const val = p.customColumns?.[spec.id] || '';
                      const baselineVal = baselineProjectId ? (displayProjects.find(bp => bp.id === baselineProjectId)?.customColumns?.[spec.id] || '') : '';
                      const isDiff = isCompareMode && baselineProjectId && !isBaseline && val !== baselineVal;

                      return (
                        <td key={`${spec.id}-${p.id}`} className={`border-b border-r border-brand-outline p-0 ${isBaseline ? 'bg-brand-primary/5' : ''}`}>
                          <input 
                            type="text"
                            value={val} 
                            onChange={(e) => handleUpdateSpecData(p.id, spec.id, e.target.value)}
                            className={`bg-transparent border-none outline-none w-full px-3 py-1.5 text-right font-mono transition-colors ${isDiff ? 'text-brand-error font-bold ' : ''}`}
                            placeholder="-"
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
    </div>
  );
}
