import re

with open('src/components/ShipInfoDashboard.tsx', 'r') as f:
    content = f.read()

# 1. Update Project Column Width
content = content.replace("w-[400px] min-w-[400px] max-w-[400px]", "w-[300px] min-w-[300px] max-w-[300px]")

# 2. Text Update
content = content.replace("외관/이미지", "형상")

# 3. Add `handleAddSpecRowBelow`
add_row_fn = """  const handleDeleteSpecRow = (specId: string) => {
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
  };"""
content = re.sub(r"  const handleDeleteSpecRow = \(specId: string\) => \{.*?  \};", add_row_fn, content, flags=re.DOTALL)

# 4. Filter dropdown contrast
content = content.replace(
    'className="bg-transparent border-none text-xs rounded outline-none p-1 font-bold text-brand-on-surface"',
    'className="bg-brand-surface border border-brand-outline text-xs rounded outline-none p-1 font-bold text-brand-on-surface"'
)
content = content.replace('<option value="">필터 항목 선택...</option>', '<option value="" className="bg-brand-surface text-brand-on-surface">필터 항목 선택...</option>')
content = content.replace('<option key={s.id} value={s.id}>{s.label}</option>', '<option key={s.id} value={s.id} className="bg-brand-surface text-brand-on-surface">{s.label}</option>')


# 5. Project title 1 row & checkbox style
proj_th_replace = """<th 
                  key={proj.id} 
                  draggable={!isCompareMode}
                  onDragStart={(e) => handleProjDragStart(e, proj.id)}
                  onDragOver={handleProjDragOver}
                  onDrop={(e) => handleProjDrop(e, proj.id)}
                  className={`border-b border-r border-brand-outline p-2 w-[300px] min-w-[300px] max-w-[300px] relative bg-brand-surface ${draggedProjId === proj.id ? 'opacity-50' : ''}`}
                >
                  <div className="flex items-center gap-2 w-full group/proj">
                    {!isCompareMode && (
                      <input 
                        type="checkbox" 
                        checked={selectedProjectIds.has(proj.id)} 
                        onChange={() => toggleProjectSelection(proj.id)} 
                        className="rounded border-brand-outline bg-brand-surface-high border-brand-on-surface/20 checked:bg-brand-primary/50 shrink-0 w-3.5 h-3.5 cursor-pointer transition-colors" 
                        title="비교 선택"
                      />
                    )}
                    {isCompareMode && (
                      <input 
                        type="radio" 
                        checked={baselineProjectId === proj.id} 
                        onChange={() => setBaselineProjectId(proj.id)} 
                        name="baseline" 
                        className="text-brand-primary shrink-0 w-3.5 h-3.5 cursor-pointer" 
                        title="기준 호선"
                      />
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
                          <GripVertical className="w-3.5 h-3.5" />
                        </div>
                        <button onClick={() => handleDeleteProject(proj.id)} className="text-brand-error hover:text-brand-error">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </th>"""
old_th_pattern = r"<th \s*key=\{proj\.id\} \s*draggable=\{!isCompareMode\}.*?</th>"
content = re.sub(old_th_pattern, proj_th_replace, content, flags=re.DOTALL, count=1)


# 6. Group Row fold/unfold & add row
group_td_replace = """<td className="sticky left-0 z-10 bg-brand-surface-highest border-b border-r border-brand-outline p-0">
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
                    </td>"""
old_group_td_pattern = r"<td className=\"sticky left-0 z-10 bg-brand-surface-highest border-b border-r border-brand-outline p-0\">\s*<div className=\"flex items-center gap-1 w-full px-2 py-2\">\s*<div className=\"cursor-grab text-brand-on-surface-variant shrink-0 mr-1\">\s*<GripVertical className=\"w-4 h-4\" />\s*</div>\s*<button onClick=\{\(\) => toggleGroup\(spec\.id\)\} className=\"text-brand-on-surface-variant hover:text-brand-primary shrink-0 mr-1\">\s*\{isCollapsed \? <ChevronRight className=\"w-4 h-4\" /> : <ChevronDown className=\"w-4 h-4\" />\}\s*</button>\s*<AutoResizeTextarea \s*value=\{spec\.label\} \s*onChange=\{\(e: any\) => handleUpdateSpecLabel\(spec\.id, e\.target\.value\)\}\s*className=\"bg-transparent border-none outline-none font-bold w-full text-brand-on-surface\"\s*/>\s*<button onClick=\{\(\) => handleDeleteSpecRow\(spec\.id\)\} className=\"text-brand-error opacity-50 hover:opacity-100 shrink-0 ml-auto\">\s*<Trash2 className=\"w-3 h-3\" />\s*</button>\s*</div>\s*</td>"
content = re.sub(old_group_td_pattern, group_td_replace, content, flags=re.DOTALL)


# 7. Normal Row add row
normal_td_replace = """<td className="sticky left-0 z-10 bg-brand-surface border-b border-r border-brand-outline p-0 group">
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
                  </td>"""
old_normal_td_pattern = r"<td className=\"sticky left-0 z-10 bg-brand-surface border-b border-r border-brand-outline p-0 group\">\s*<div className=\"flex items-center gap-2 w-full px-2 py-1\.5 h-full pl-6\">\s*<div className=\"cursor-grab text-brand-on-surface-variant opacity-0 group-hover:opacity-100 shrink-0\">\s*<GripVertical className=\"w-4 h-4\" />\s*</div>\s*<AutoResizeTextarea \s*value=\{spec\.label\} \s*onChange=\{\(e: any\) => handleUpdateSpecLabel\(spec\.id, e\.target\.value\)\}\s*onContextMenu=\{\(e: any\) => handleContextMenu\(e, spec\)\}\s*className=\{`bg-transparent border-none outline-none w-full text-brand-on-surface \$\{spec\.formula \? 'text-brand-primary underline decoration-dashed' : ''\}`\}\s*placeholder=\{spec\.formula \? \"계산 항목\" : \"항목 명\"\}\s*title=\{spec\.formula \? \"우클릭하여 수식 수정\" : \"우클릭하여 수식\(사칙연산\) 추가\"\}\s*/>\s*<button onClick=\{\(\) => handleDeleteSpecRow\(spec\.id\)\} className=\"text-brand-error opacity-0 group-hover:opacity-100 shrink-0 ml-auto\">\s*<Trash2 className=\"w-3 h-3\" />\s*</button>\s*</div>\s*</td>"
content = re.sub(old_normal_td_pattern, normal_td_replace, content, flags=re.DOTALL)


with open('src/components/ShipInfoDashboard.tsx', 'w') as f:
    f.write(content)

