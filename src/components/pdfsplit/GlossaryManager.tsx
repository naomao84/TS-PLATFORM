import React, { useState, useEffect, useRef, useMemo } from 'react';
import { X, Save, Upload, Download, Search, AlertTriangle, ArrowUpDown, Plus } from 'lucide-react';

import { GlossaryEntry, WBS_GROUPS } from './types';
import { saveAs } from 'file-saver';

interface Props {
  onClose: () => void;
  glossary: GlossaryEntry[];
  saveGlossary: (g: GlossaryEntry[]) => void;
}

export default function GlossaryManager({ onClose, glossary, saveGlossary }: Props) {
  const [entries, setEntries] = useState<GlossaryEntry[]>([]);
  const [sortConfig, setSortConfig] = useState<{ key: 'term' | 'wbsGroup', direction: 'asc' | 'desc' } | null>(null);
  const [filterTerm, setFilterTerm] = useState('');
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);
  const [newTerm, setNewTerm] = useState('');
  const [newTranslation, setNewTranslation] = useState('');
  const [newWbs, setNewWbs] = useState('');

  useEffect(() => {
    setEntries(glossary);
  }, [glossary]);

  useEffect(() => {
    const handleGlobalPaste = (e: ClipboardEvent) => {
      // Allow default paste if user is typing in an input
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
        return;
      }

      e.preventDefault();
      const clipboardData = e.clipboardData;
      if (!clipboardData) return;
      const pastedData = clipboardData.getData('Text');
      if (!pastedData) return;

    const rows = pastedData.split(/\r\n|\n|\r/).filter(r => r.trim());
    const newEntries: GlossaryEntry[] = [];
    const termSet = new Set(entries.map(e => e.term));
    const duplicates: string[] = [];

    rows.forEach(row => {
      const cols = row.split('\t');
      if (cols.length >= 2) {
        const term = cols[0].trim();
        const translation = cols[1].trim();
        const wbsGroup = cols.length >= 3 ? cols[2].trim() : '';

        if (term && translation) {
          if (termSet.has(term)) {
            duplicates.push(term);
          } else {
            newEntries.push({ id: crypto.randomUUID(), term, translation, wbsGroup });
            termSet.add(term);
          }
        }
      }
    });

    if (newEntries.length > 0) {
      setEntries(prev => [...prev, ...newEntries]);
    }
    if (duplicates.length > 0) {
      setDuplicateWarning(`다음 단어들은 이미 존재하여 건너뛰었습니다: ${duplicates.slice(0, 5).join(', ')}${duplicates.length > 5 ? ' 등' : ''}`);
      setTimeout(() => setDuplicateWarning(null), 5000);
    }
    };
    
    window.addEventListener('paste', handleGlobalPaste);
    return () => window.removeEventListener('paste', handleGlobalPaste);
  }, [entries]);

  const handleUpdate = (id: string, field: keyof GlossaryEntry, value: string) => {
    setEntries(prev => prev.map(e => {
      if (e.id === id) {
        const updated = { ...e, [field]: value };
        // Check duplicate if term changed
        if (field === 'term') {
          const isDup = prev.some(other => other.id !== id && other.term === value);
          if (isDup) {
            setDuplicateWarning(`'${value}'는(은) 이미 사전에 존재합니다.`);
            setTimeout(() => setDuplicateWarning(null), 3000);
          }
        }
        return updated;
      }
      return e;
    }));
  };

  const handleAddNew = () => {
    if (!newTerm.trim() || !newTranslation.trim()) return;
    const term = newTerm.trim();
    if (entries.some(e => e.term === term)) {
      setDuplicateWarning(`'${term}'는(은) 이미 사전에 존재합니다.`);
      setTimeout(() => setDuplicateWarning(null), 3000);
      return;
    }
    setEntries(prev => [...prev, { id: crypto.randomUUID(), term, translation: newTranslation.trim(), wbsGroup: newWbs }]);
    setNewTerm('');
    setNewTranslation('');
    setNewWbs('');
  };

  const handleDeleteRow = (id: string) => {
    setEntries(prev => prev.filter(e => e.id !== id));
  };

  const handleSort = (key: 'term' | 'wbsGroup') => {
    setSortConfig(prev => {
      if (prev && prev.key === key) {
        if (prev.direction === 'asc') return { key, direction: 'desc' };
        return null; // toggle off
      }
      return { key, direction: 'asc' };
    });
  };

  const groupedEntries = useMemo(() => {
    let result = [...entries];
    if (filterTerm) {
      const lower = filterTerm.toLowerCase();
      result = result.filter(e => e.term.toLowerCase().includes(lower) || e.translation.toLowerCase().includes(lower));
    }

    // Sort alphabetically, but put empty terms (placeholders) at the bottom
    result.sort((a, b) => {
      if (!a.term && b.term) return 1;
      if (a.term && !b.term) return -1;
      return a.term.localeCompare(b.term);
    });

    const groups: { letter: string; items: GlossaryEntry[] }[] = [];
    const alphabets = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
    
    alphabets.forEach(letter => {
      groups.push({ letter, items: [] });
    });
    groups.push({ letter: '기타', items: [] });

    result.forEach(entry => {
      let firstChar = '기타';
      if (entry.term) {
        const char = entry.term.charAt(0).toUpperCase();
        if (alphabets.includes(char)) firstChar = char;
      } else if (entry.assignedLetter && alphabets.includes(entry.assignedLetter)) {
        firstChar = entry.assignedLetter;
      }
      
      const group = groups.find(g => g.letter === firstChar);
      if (group) {
        group.items.push(entry);
      } else {
        groups.find(g => g.letter === '기타')!.items.push(entry);
      }
    });

    return groups;
  }, [entries, filterTerm]);

  const handleSave = () => {
    // Only save valid entries
    const valid = entries.filter(e => e.term.trim() && e.translation.trim());
    
    // Check for exact duplicates in the saving list
    const seen = new Set();
    const uniqueValid = valid.filter(e => {
      if (seen.has(e.term)) return false;
      seen.add(e.term);
      return true;
    });

    if (valid.length !== uniqueValid.length) {
      setDuplicateWarning('중복된 단어가 자동으로 제거되었습니다.');
      setTimeout(() => setDuplicateWarning(null), 3000);
    }

    saveGlossary(uniqueValid);
    onClose();
  };

  const handleExportJson = async () => {
    const valid = entries.filter(e => e.term.trim() && e.translation.trim());
    const jsonStr = JSON.stringify(valid, null, 2);
    const isTauri = typeof window !== 'undefined' && ('__TAURI_INTERNALS__' in window || '__TAURI__' in window);
    
    if (isTauri) {
      try {
        const { save } = await import('@tauri-apps/plugin-dialog');
        const { invoke } = await import('@tauri-apps/api/core');
        const filePath = await save({
          defaultPath: 'glossary.json',
          filters: [{ name: 'JSON', extensions: ['json'] }]
        });
        if (filePath) {
          await invoke('save_text_file_direct', { path: filePath, data: jsonStr });
        }
      } catch (err) {
        alert('저장 중 오류 발생: ' + err);
      }
    } else {
      const blob = new Blob([jsonStr], { type: 'application/json' });
      saveAs(blob, 'glossary.json');
    }
  };

  const handleImportTauri = async () => {
    try {
      const { open } = await import('@tauri-apps/plugin-dialog');
      const { invoke } = await import('@tauri-apps/api/core');
      const selected = await open({
        multiple: false,
        filters: [{ name: 'JSON', extensions: ['json'] }]
      });
      if (selected) {
        const filePath = Array.isArray(selected) ? selected[0] : selected;
        const content = await invoke('read_text_file_direct', { path: filePath }) as string;
        const parsed = JSON.parse(content) as GlossaryEntry[];
        if (Array.isArray(parsed)) {
          const valid = parsed.filter(i => i.id && i.term && i.translation);
          setEntries(valid);
        }
      }
    } catch (err) {
      alert('불러오기 중 오류 발생: ' + err);
    }
  };

  const fileInputRef = useRef<HTMLInputElement>(null);
  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const content = evt.target?.result as string;
        const parsed = JSON.parse(content) as GlossaryEntry[];
        if (Array.isArray(parsed)) {
          // simple validation
          const valid = parsed.filter(i => i.id && i.term && i.translation);
          setEntries(valid);
        }
      } catch (err) {
        alert('잘못된 JSON 파일입니다.');
      }
    };
    reader.readAsText(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="flex flex-col w-full h-full bg-brand-surface-lowest rounded-lg border border-brand-outline-variant overflow-hidden">
      <div className="flex justify-between items-center p-4 border-b border-brand-outline-variant bg-brand-surface">
        <h2 className="text-lg font-semibold flex items-center gap-2">
          용어사전 관리
          <span className="text-xs font-normal text-brand-on-surface-variant bg-brand-surface-high px-2 py-1 rounded">
            Excel 복사/붙여넣기 지원 (Term - Translation - WBS)
          </span>
        </h2>
        <div className="flex items-center gap-3">
          <input type="file" accept=".json" className="hidden" ref={fileInputRef} onChange={handleImportJson} />
          <button 
            onClick={() => {
              const isTauri = typeof window !== 'undefined' && ('__TAURI_INTERNALS__' in window || '__TAURI__' in window);
              if (isTauri) {
                handleImportTauri();
              } else {
                fileInputRef.current?.click();
              }
            }} 
            className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-surface-highest text-sm rounded hover:bg-brand-outline-variant transition-colors"
          >
            <Upload className="w-4 h-4" /> JSON 불러오기
          </button>
          <button onClick={handleExportJson} className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-surface-highest text-sm rounded hover:bg-brand-outline-variant transition-colors">
            <Download className="w-4 h-4" /> JSON 내보내기
          </button>
          <button onClick={handleSave} className="flex items-center gap-1.5 px-4 py-1.5 bg-brand-primary text-accent-on text-sm rounded hover:bg-brand-primary-container transition-colors ml-2">
            <Save className="w-4 h-4" /> 저장 후 닫기
          </button>
          <button onClick={onClose} className="p-1.5 text-brand-on-surface-variant hover:bg-brand-surface-high rounded">
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {duplicateWarning && (
        <div className="bg-brand-error/20 text-brand-error px-4 py-2 flex items-center gap-2 text-sm border-b border-brand-error/30 animate-fade-slide-up">
          <AlertTriangle className="w-4 h-4" />
          {duplicateWarning}
        </div>
      )}

      <div className="p-4 bg-brand-surface border-b border-brand-outline-variant flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row gap-2 items-start sm:items-center bg-brand-surface-lowest p-3 rounded-lg border border-brand-outline shadow-sm">
          <span className="text-sm font-semibold text-brand-primary whitespace-nowrap px-1">새 용어 추가</span>
          <div className="w-px h-4 bg-brand-outline hidden sm:block mx-1"></div>
          <input
            type="text"
            placeholder="영문 (Term)"
            value={newTerm}
            onChange={(e) => setNewTerm(e.target.value)}
            className="flex-1 min-w-[120px] text-sm border border-brand-outline rounded bg-transparent focus:outline-none focus:border-brand-primary p-1.5"
            onKeyDown={(e) => { if (e.key === 'Enter') handleAddNew(); }}
          />
          <input
            type="text"
            placeholder="번역 (Translation)"
            value={newTranslation}
            onChange={(e) => setNewTranslation(e.target.value)}
            className="flex-1 min-w-[120px] text-sm border border-brand-outline rounded bg-transparent focus:outline-none focus:border-brand-primary p-1.5"
            onKeyDown={(e) => { if (e.key === 'Enter') handleAddNew(); }}
          />
          <select
            value={newWbs}
            onChange={(e) => setNewWbs(e.target.value)}
            className="w-32 text-sm border border-brand-outline rounded bg-transparent focus:outline-none focus:border-brand-primary p-1.5"
          >
            <option value="">WBS 그룹</option>
            {WBS_GROUPS.map(g => <option key={g} value={g}>{g}</option>)}
          </select>
          <button 
            onClick={handleAddNew}
            disabled={!newTerm.trim() || !newTranslation.trim()}
            className="flex items-center gap-1 px-4 py-1.5 bg-brand-primary text-accent-on text-sm rounded hover:bg-brand-primary-container transition-colors disabled:opacity-50 disabled:cursor-not-allowed font-medium w-full sm:w-auto justify-center"
          >
            <Plus className="w-4 h-4" /> 추가
          </button>
        </div>

        <div className="relative w-full">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-brand-on-surface-variant" />
          <input
            type="text"
            placeholder="단어 또는 번역 검색..."
            value={filterTerm}
            onChange={(e) => setFilterTerm(e.target.value)}
            className="w-full pl-9 pr-4 py-1.5 text-sm border border-brand-outline rounded bg-brand-surface-lowest focus:outline-none focus:border-brand-primary"
          />
        </div>
      </div>

      <div className="flex-1 overflow-auto p-4 bg-brand-surface-lowest">
        <div className="columns-1 md:columns-2 xl:columns-4 gap-4 space-y-4 pb-12">
          {groupedEntries.map(group => (
            <div key={group.letter} className="break-inside-avoid bg-brand-surface border border-brand-outline-variant rounded shadow-sm overflow-hidden flex flex-col">
              <div className="bg-brand-surface-high py-1.5 px-3 font-bold text-sm text-brand-primary border-b border-brand-outline-variant sticky top-0 z-10 flex items-center justify-between">
                <span>{group.letter}</span>
                <span className="type-caption tabular-nums font-normal text-brand-on-surface-variant bg-brand-surface-lowest px-1.5 py-0.5 rounded border border-brand-outline">
                  {group.items.filter(e => e.term || e.translation).length} 항목
                </span>
              </div>
              <div className="flex flex-col">
                {group.items.map((entry, index) => (
                  <div key={entry.id} className="flex items-center gap-1 p-1.5 border-b border-brand-outline-variant last:border-b-0 hover:bg-brand-surface-high focus-within:bg-brand-surface-high transition-colors">
                    <input
                      type="text"
                      value={entry.term}
                      onChange={(e) => handleUpdate(entry.id, 'term', e.target.value)}
                      className="w-[35%] min-w-0 bg-transparent border border-transparent focus:border-brand-primary focus:bg-brand-surface-lowest focus:outline-none p-1 text-xs rounded"
                      placeholder="Term"
                    />
                    <input
                      type="text"
                      value={entry.translation}
                      onChange={(e) => handleUpdate(entry.id, 'translation', e.target.value)}
                      className="w-[40%] min-w-0 bg-transparent border border-transparent focus:border-brand-primary focus:bg-brand-surface-lowest focus:outline-none p-1 text-xs rounded"
                      placeholder="Translation"
                    />
                    <select
                      value={entry.wbsGroup || ''}
                      onChange={(e) => handleUpdate(entry.id, 'wbsGroup', e.target.value)}
                      className="w-[25%] min-w-0 bg-transparent border border-transparent focus:border-brand-primary focus:bg-brand-surface-lowest focus:outline-none p-1 type-caption sm:text-xs rounded text-brand-on-surface"
                    >
                      <option value="">WBS</option>
                      {WBS_GROUPS.map(g => (
                        <option key={g} value={g}>{g}</option>
                      ))}
                    </select>
                    <button 
                      onClick={() => handleDeleteRow(entry.id)}
                      className="p-1 flex-shrink-0 text-brand-error/50 hover:text-brand-error hover:bg-brand-error/10 rounded transition-colors"
                      title="삭제"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}