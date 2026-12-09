import React from 'react';
import { Plus, Trash2, Check } from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';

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
    <div className="flex flex-col flex-1 h-full animate-fade-slide-up space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-brand-outline-variant/40 pb-5 shrink-0">
        <div>
          <h2 className="text-2xl font-extrabold text-brand-on-surface tracking-tight font-title-md">게시판 및 사용팁</h2>
          <p className="text-brand-on-surface-variant text-[11px] mt-1">기능 개선 의견과 사용 팁을 관리합니다.</p>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row gap-6 min-h-0 flex-1 w-full overflow-hidden">
        
        {/* Left Side: Board */}
        <div className="flex flex-col flex-1 min-w-0 border border-brand-outline-variant rounded-xl bg-brand-surface shadow-sm overflow-hidden">
          <div className="flex justify-between items-center p-4 bg-brand-surface-high border-b border-brand-outline-variant">
            <h3 className="font-bold text-brand-on-surface">게시판 (요청)</h3>
            <button 
              onClick={handleAddBoard}
              className="px-3 py-1.5 bg-brand-primary text-brand-on-primary text-[11px] font-semibold rounded hover:opacity-95 active:scale-95 transition-all flex items-center gap-1 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              추가
            </button>
          </div>
          <div className="flex-1 overflow-auto">
            <table className="w-full text-left border-collapse text-[11px] min-w-[800px]">
              <thead className="bg-brand-surface-high border-b border-brand-outline-variant sticky top-0 z-10">
                <tr>
                  <th className="px-3 py-2 font-semibold text-brand-on-surface-variant w-12 text-center text-[11px]">순번</th>
                  <th className="px-3 py-2 font-semibold text-brand-on-surface-variant w-24 text-[11px]">작성자</th>
                  <th className="px-3 py-2 font-semibold text-brand-on-surface-variant w-28 text-[11px]">작성일</th>
                  <th className="px-3 py-2 font-semibold text-brand-on-surface-variant min-w-[150px] text-[11px]">작성내용</th>
                  <th className="px-3 py-2 font-semibold text-brand-on-surface-variant w-20 text-[11px]">앱버전</th>
                  <th className="px-3 py-2 font-semibold text-brand-on-surface-variant min-w-[150px] text-[11px]">수정내용</th>
                  <th className="px-3 py-2 font-semibold text-brand-on-surface-variant w-20 text-center text-[11px]">완료여부</th>
                  <th className="px-3 py-2 font-semibold text-brand-on-surface-variant w-24 text-[11px]">비고</th>
                  <th className="px-3 py-2 font-semibold text-brand-on-surface-variant w-12"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-outline-variant/60">
                {boardItems.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-brand-on-surface-variant text-[11px]">등록된 의견이 없습니다.</td>
                  </tr>
                ) : (
                  boardItems.map(item => (
                    <tr key={item.id} className="hover:bg-brand-surface-lowest/50 transition-colors">
                      <td className="px-3 py-2 text-center text-brand-on-surface-variant text-[11px]">{item.num}</td>
                      <td className="px-3 py-2">
                        <input type="text" value={item.author || ''} onChange={e => handleBoardChange(item.id, 'author', e.target.value)} className="w-full bg-transparent border-none outline-none focus:ring-1 focus:ring-brand-primary/50 px-1 py-1 rounded text-[11px]" placeholder="이름" />
                      </td>
                      <td className="px-3 py-2">
                        <input type="text" value={item.createdAt || ''} onChange={e => handleBoardChange(item.id, 'createdAt', e.target.value)} className="w-full bg-transparent border-none outline-none focus:ring-1 focus:ring-brand-primary/50 px-1 py-1 rounded text-[11px]" placeholder="YYYY-MM-DD" />
                      </td>
                      <td className="px-3 py-2">
                        <AutoResizeTextarea value={item.content || ''} onChange={e => handleBoardChange(item.id, 'content', e.target.value)} className="w-full bg-transparent border-none outline-none focus:ring-1 focus:ring-brand-primary/50 px-1 py-1 rounded resize-none overflow-hidden min-h-[40px] text-[11px]" placeholder="요청 내용" />
                      </td>
                      <td className="px-3 py-2">
                        <input type="text" value={item.appVersion || ''} onChange={e => handleBoardChange(item.id, 'appVersion', e.target.value)} className="w-full bg-transparent border-none outline-none focus:ring-1 focus:ring-brand-primary/50 px-1 py-1 rounded text-[11px]" placeholder="1.0" />
                      </td>
                      <td className="px-3 py-2">
                        <AutoResizeTextarea value={item.actionTaken || ''} onChange={e => handleBoardChange(item.id, 'actionTaken', e.target.value)} className="w-full bg-transparent border-none outline-none focus:ring-1 focus:ring-brand-primary/50 px-1 py-1 rounded resize-none overflow-hidden min-h-[40px] text-[11px]" placeholder="수정 내용" />
                      </td>
                      <td className="px-3 py-2 text-center">
                        <button onClick={() => handleBoardChange(item.id, 'isCompleted', !item.isCompleted)} className={`w-5 h-5 mx-auto rounded flex items-center justify-center cursor-pointer transition-colors ${item.isCompleted ? 'bg-brand-success text-brand-on-success' : 'border border-brand-outline-variant bg-brand-surface text-transparent opacity-50 hover:bg-brand-surface-high'}`}>
                          <Check className="w-3 h-3" />
                        </button>
                      </td>
                      <td className="px-3 py-2">
                        <input type="text" value={item.remarks || ''} onChange={e => handleBoardChange(item.id, 'remarks', e.target.value)} className="w-full bg-transparent border-none outline-none focus:ring-1 focus:ring-brand-primary/50 px-1 py-1 rounded text-[11px]" placeholder="비고" />
                      </td>
                      <td className="px-3 py-2 text-center">
                        <button onClick={() => handleBoardDelete(item.id)} className="p-1 text-brand-on-surface-variant hover:text-brand-error hover:bg-brand-error/10 rounded cursor-pointer transition-colors">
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
        <div className="flex flex-col w-full lg:w-1/3 min-w-0 border border-brand-outline-variant rounded-xl bg-brand-surface shadow-sm overflow-hidden shrink-0">
          <div className="flex justify-between items-center p-4 bg-brand-surface-high border-b border-brand-outline-variant">
            <h3 className="font-bold text-brand-on-surface">사용팁 (TIP)</h3>
            <button 
              onClick={handleAddTip}
              className="px-3 py-1.5 bg-brand-primary text-brand-on-primary text-[11px] font-semibold rounded hover:opacity-95 active:scale-95 transition-all flex items-center gap-1 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              추가
            </button>
          </div>
          <div className="flex-1 overflow-auto">
            <table className="w-full text-left border-collapse text-[11px]">
              <thead className="bg-brand-surface-high border-b border-brand-outline-variant sticky top-0 z-10">
                <tr>
                  <th className="px-3 py-2 font-semibold text-brand-on-surface-variant w-12 text-center text-[11px]">순번</th>
                  <th className="px-3 py-2 font-semibold text-brand-on-surface-variant w-1/3 text-[11px]">문제점</th>
                  <th className="px-3 py-2 font-semibold text-brand-on-surface-variant w-auto text-[11px]">사용팁(TIP)</th>
                  <th className="px-3 py-2 font-semibold text-brand-on-surface-variant w-12"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-outline-variant/60">
                {tipsItems.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-brand-on-surface-variant text-[11px]">등록된 팁이 없습니다.</td>
                  </tr>
                ) : (
                  tipsItems.map(item => (
                    <tr key={item.id} className="hover:bg-brand-surface-lowest/50 transition-colors">
                      <td className="px-3 py-2 text-center text-brand-on-surface-variant text-[11px]">{item.num}</td>
                      <td className="px-3 py-2 align-top">
                        <AutoResizeTextarea value={item.problem || ''} onChange={e => handleTipChange(item.id, 'problem', e.target.value)} className="w-full bg-transparent border-none outline-none focus:ring-1 focus:ring-brand-primary/50 px-1 py-1 rounded resize-none overflow-hidden min-h-[60px] text-[11px]" placeholder="발생하는 문제점" />
                      </td>
                      <td className="px-3 py-2 align-top">
                        <AutoResizeTextarea value={item.tip || ''} onChange={e => handleTipChange(item.id, 'tip', e.target.value)} className="w-full bg-transparent border-none outline-none focus:ring-1 focus:ring-brand-primary/50 px-1 py-1 rounded resize-none overflow-hidden min-h-[60px] text-[11px]" placeholder="해결 팁" />
                      </td>
                      <td className="px-3 py-2 text-center align-top">
                        <button onClick={() => handleTipDelete(item.id)} className="p-1 mt-1 text-brand-on-surface-variant hover:text-brand-error hover:bg-brand-error/10 rounded cursor-pointer transition-colors">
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
