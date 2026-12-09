import React from 'react';
import { Plus, Trash2, Check } from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import { Button } from '../shared/ui/Button';

export interface BoardItem {
  id: string;
  num: number;
  author: string;
  createdAt: string;
  content: string;
  appVersion: string;
  actionTaken: string;
  isCompleted: boolean;
  remarks: string;
}

export interface TipItem {
  id: string;
  num: number;
  problem: string;
  tip: string;
}

interface BoardPageProps {
  boardItems: BoardItem[];
  setBoardItems: React.Dispatch<React.SetStateAction<BoardItem[]>>;
  tipsItems: TipItem[];
  setTipsItems: React.Dispatch<React.SetStateAction<TipItem[]>>;
}


function AutoResizeTextarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = React.useRef<HTMLTextAreaElement>(null);
  React.useEffect(() => {
    if (ref.current) {
      ref.current.style.height = 'auto';
      ref.current.style.height = `${ref.current.scrollHeight}px`;
    }
  }, [props.value]);

  return (
    <textarea
      {...props}
      ref={ref}
      className={`resize-none overflow-hidden ${props.className || ''}`}
      onInput={(e) => {
        const target = e.target as HTMLTextAreaElement;
        target.style.height = 'auto';
        target.style.height = `${target.scrollHeight}px`;
        if (props.onInput) props.onInput(e);
      }}
    />
  );
}

export default function BoardPage({ boardItems, setBoardItems, tipsItems, setTipsItems }: BoardPageProps) {

  const handleAutoResize = (e: React.ChangeEvent<HTMLTextAreaElement> | React.FormEvent<HTMLTextAreaElement>) => {
    const target = e.target as HTMLTextAreaElement;
    target.style.height = 'auto';
    target.style.height = `${target.scrollHeight}px`;
  };

  const handleAddBoard = () => {
    const newItem: BoardItem = {
      id: uuidv4(),
      num: boardItems.length > 0 ? Math.max(...boardItems.map(b => b.num)) + 1 : 1,
      author: '',
      createdAt: new Date().toISOString().slice(0, 10), // YYYY-MM-DD
      content: '',
      appVersion: '',
      actionTaken: '',
      isCompleted: false,
      remarks: '',
    };
    setBoardItems([newItem, ...boardItems]);
  };

  const handleBoardChange = (id: string, field: keyof BoardItem, value: any) => {
    setBoardItems(prev => prev.map(item => item.id === id ? { ...item, [field]: value } : item));
  };

  const handleBoardDelete = (id: string) => {
    if (confirm('이 게시물을 삭제하시겠습니까?')) {
      setBoardItems(prev => prev.filter(item => item.id !== id));
    }
  };

  const handleAddTip = () => {
    const newItem: TipItem = {
      id: uuidv4(),
      num: tipsItems.length > 0 ? Math.max(...tipsItems.map(b => b.num)) + 1 : 1,
      problem: '',
      tip: '',
    };
    setTipsItems([newItem, ...tipsItems]);
  };

  const handleTipChange = (id: string, field: keyof TipItem, value: any) => {
    setTipsItems(prev => prev.map(item => item.id === id ? { ...item, [field]: value } : item));
  };

  const handleTipDelete = (id: string) => {
    if (confirm('이 사용팁을 삭제하시겠습니까?')) {
      setTipsItems(prev => prev.filter(item => item.id !== id));
    }
  };

  return (
    <div
      data-ui-v2="board-page"
      className="flex flex-col flex-1 h-full animate-fade-slide-up space-y-6"
    >
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-[var(--border-default)] pb-5 shrink-0">
        <div>
          <h2 className="type-page-title text-[var(--fg-primary)] tracking-tight">게시판 및 사용팁</h2>
          <p className="text-[var(--fg-secondary)] type-caption mt-1">기능 개선 의견과 사용 팁을 관리합니다.</p>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row gap-6 min-h-0 flex-1 w-full overflow-hidden">
        
        {/* Left Side: Board */}
        <div className="flex flex-col flex-1 min-w-0 border border-[var(--border-default)] rounded-xl bg-[var(--surface-default)] shadow-sm overflow-hidden">
          <div className="flex justify-between items-center p-4 bg-[var(--surface-subtle)] border-b border-[var(--border-default)]">
            <h3 className="type-section-title text-[var(--fg-primary)]">게시판 (요청)</h3>
            <Button
              variant="primary"
              size="sm"
              onClick={handleAddBoard}
              leftIcon={<Plus className="w-3.5 h-3.5" />}
            >
              추가
            </Button>
          </div>
          <div className="flex-1 overflow-auto">
            <table className="w-full text-left border-collapse type-grid-cell min-w-[800px]">
              <thead className="bg-[var(--surface-subtle)] border-b border-[var(--border-default)] sticky top-0 z-10">
                <tr>
                  <th className="px-3 py-2 font-semibold text-[var(--fg-secondary)] w-12 text-center type-caption">순번</th>
                  <th className="px-3 py-2 font-semibold text-[var(--fg-secondary)] w-24 type-caption">작성자</th>
                  <th className="px-3 py-2 font-semibold text-[var(--fg-secondary)] w-28 type-caption">작성일</th>
                  <th className="px-3 py-2 font-semibold text-[var(--fg-secondary)] min-w-[150px] type-caption">작성내용</th>
                  <th className="px-3 py-2 font-semibold text-[var(--fg-secondary)] w-20 type-caption">앱버전</th>
                  <th className="px-3 py-2 font-semibold text-[var(--fg-secondary)] min-w-[150px] type-caption">수정내용</th>
                  <th className="px-3 py-2 font-semibold text-[var(--fg-secondary)] w-20 text-center type-caption">완료여부</th>
                  <th className="px-3 py-2 font-semibold text-[var(--fg-secondary)] w-24 type-caption">비고</th>
                  <th className="px-3 py-2 font-semibold text-[var(--fg-secondary)] w-12"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)]">
                {boardItems.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-[var(--fg-muted)] type-caption">등록된 의견이 없습니다.</td>
                  </tr>
                ) : (
                  boardItems.map(item => (
                    <tr key={item.id} className="hover:bg-[var(--surface-subtle)] transition-colors">
                      <td className="px-3 py-2 text-center text-[var(--fg-muted)] type-caption tabular-nums font-mono">{item.num}</td>
                      <td className="px-3 py-2">
                        <input type="text" value={item.author || ''} onChange={e => handleBoardChange(item.id, 'author', e.target.value)} className="w-full bg-transparent border-none outline-none focus:ring-1 focus:ring-accent/50 px-1 py-1 rounded type-caption text-[var(--fg-primary)]" placeholder="이름" />
                      </td>
                      <td className="px-3 py-2">
                        <input type="text" value={item.createdAt || ''} onChange={e => handleBoardChange(item.id, 'createdAt', e.target.value)} className="w-full bg-transparent border-none outline-none focus:ring-1 focus:ring-accent/50 px-1 py-1 rounded type-caption tabular-nums font-mono text-[var(--fg-primary)]" placeholder="YYYY-MM-DD" />
                      </td>
                      <td className="px-3 py-2">
                        <AutoResizeTextarea value={item.content || ''} onChange={e => handleBoardChange(item.id, 'content', e.target.value)} className="w-full bg-transparent border-none outline-none focus:ring-1 focus:ring-accent/50 px-1 py-1 rounded resize-none overflow-hidden min-h-[40px] type-caption text-[var(--fg-primary)]" placeholder="요청 내용" />
                      </td>
                      <td className="px-3 py-2">
                        <input type="text" value={item.appVersion || ''} onChange={e => handleBoardChange(item.id, 'appVersion', e.target.value)} className="w-full bg-transparent border-none outline-none focus:ring-1 focus:ring-accent/50 px-1 py-1 rounded type-caption tabular-nums font-mono text-[var(--fg-primary)]" placeholder="1.0" />
                      </td>
                      <td className="px-3 py-2">
                        <AutoResizeTextarea value={item.actionTaken || ''} onChange={e => handleBoardChange(item.id, 'actionTaken', e.target.value)} className="w-full bg-transparent border-none outline-none focus:ring-1 focus:ring-accent/50 px-1 py-1 rounded resize-none overflow-hidden min-h-[40px] type-caption text-[var(--fg-primary)]" placeholder="수정 내용" />
                      </td>
                      <td className="px-3 py-2 text-center">
                        <button onClick={() => handleBoardChange(item.id, 'isCompleted', !item.isCompleted)} className={`w-5 h-5 mx-auto rounded flex items-center justify-center cursor-pointer transition-colors ${item.isCompleted ? 'bg-success-soft text-success border border-success/30' : 'border border-[var(--border-strong)] bg-[var(--surface-default)] text-transparent opacity-60 hover:bg-[var(--surface-subtle)]'}`}>
                          <Check className="w-3 h-3" />
                        </button>
                      </td>
                      <td className="px-3 py-2">
                        <input type="text" value={item.remarks || ''} onChange={e => handleBoardChange(item.id, 'remarks', e.target.value)} className="w-full bg-transparent border-none outline-none focus:ring-1 focus:ring-accent/50 px-1 py-1 rounded type-caption text-[var(--fg-primary)]" placeholder="비고" />
                      </td>
                      <td className="px-3 py-2 text-center">
                        <button onClick={() => handleBoardDelete(item.id)} className="p-1 text-[var(--fg-muted)] hover:text-danger hover:bg-danger/10 rounded cursor-pointer transition-colors">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Side: Tips */}
        <div className="flex flex-col w-full lg:w-1/3 min-w-0 border border-[var(--border-default)] rounded-xl bg-[var(--surface-default)] shadow-sm overflow-hidden shrink-0">
          <div className="flex justify-between items-center p-4 bg-[var(--surface-subtle)] border-b border-[var(--border-default)]">
            <h3 className="type-section-title text-[var(--fg-primary)]">사용팁 (TIP)</h3>
            <Button
              variant="primary"
              size="sm"
              onClick={handleAddTip}
              leftIcon={<Plus className="w-3.5 h-3.5" />}
            >
              추가
            </Button>
          </div>
          <div className="flex-1 overflow-auto">
            <table className="w-full text-left border-collapse type-grid-cell">
              <thead className="bg-[var(--surface-subtle)] border-b border-[var(--border-default)] sticky top-0 z-10">
                <tr>
                  <th className="px-3 py-2 font-semibold text-[var(--fg-secondary)] w-12 text-center type-caption">순번</th>
                  <th className="px-3 py-2 font-semibold text-[var(--fg-secondary)] w-1/3 type-caption">문제점</th>
                  <th className="px-3 py-2 font-semibold text-[var(--fg-secondary)] w-auto type-caption">사용팁(TIP)</th>
                  <th className="px-3 py-2 font-semibold text-[var(--fg-secondary)] w-12"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)]">
                {tipsItems.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-[var(--fg-muted)] type-caption">등록된 팁이 없습니다.</td>
                  </tr>
                ) : (
                  tipsItems.map(item => (
                    <tr key={item.id} className="hover:bg-[var(--surface-subtle)] transition-colors">
                      <td className="px-3 py-2 text-center text-[var(--fg-muted)] type-caption tabular-nums font-mono">{item.num}</td>
                      <td className="px-3 py-2 align-top">
                        <AutoResizeTextarea value={item.problem || ''} onChange={e => handleTipChange(item.id, 'problem', e.target.value)} className="w-full bg-transparent border-none outline-none focus:ring-1 focus:ring-accent/50 px-1 py-1 rounded resize-none overflow-hidden min-h-[60px] type-caption text-[var(--fg-primary)]" placeholder="발생하는 문제점" />
                      </td>
                      <td className="px-3 py-2 align-top">
                        <AutoResizeTextarea value={item.tip || ''} onChange={e => handleTipChange(item.id, 'tip', e.target.value)} className="w-full bg-transparent border-none outline-none focus:ring-1 focus:ring-accent/50 px-1 py-1 rounded resize-none overflow-hidden min-h-[60px] type-caption text-[var(--fg-primary)]" placeholder="해결 팁" />
                      </td>
                      <td className="px-3 py-2 text-center align-top">
                        <button onClick={() => handleTipDelete(item.id)} className="p-1 mt-1 text-[var(--fg-muted)] hover:text-danger hover:bg-danger/10 rounded cursor-pointer transition-colors">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

      </div>
    </div>
  );
}
