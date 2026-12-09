import fs from "fs";
const file = "src/components/Spreadsheet.tsx";
let code = fs.readFileSync(file, "utf8");

const replacement = `            {contextMenuColId === "status" && (`;

const newCode = `
            {contextMenuColId === "priority" && (
              <div className="px-4 py-2 hover:bg-brand-surface flex flex-col gap-1 transition-colors group relative cursor-pointer text-brand-primary">
                <div className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5" />
                  {selectedIds.length > 0 ? \`선택 항목 우선순위 일괄 변경 (\${selectedIds.length}개)\` : "전체 우선순위 일괄 변경"}
                </div>
                <div className="absolute left-full top-0 ml-1 hidden group-hover:flex flex-col bg-[#2e3138] text-white rounded-lg shadow-2xl w-40 z-50 overflow-hidden border border-[#454a54]">
                  <div className="px-3 py-1.5 bg-[#1e2025] text-brand-primary text-[10px] font-bold tracking-wider uppercase border-b border-[#454a54]">우선순위 일괄 적용</div>
                  <button
                    className="px-3 py-2 text-left hover:bg-white/10 text-xs font-semibold flex items-center gap-2 transition-colors"
                    onMouseDown={() => {
                      setRequirements((prev) =>
                        prev.map((req) => (selectedIds.length === 0 || selectedIds.includes(req.id)) ? { ...req, priority: "HIGH" } : req),
                      );
                      setContextMenuColId(null);
                    }}
                  >
                    높음
                  </button>
                  <button
                    className="px-3 py-2 text-left hover:bg-white/10 text-xs font-semibold flex items-center gap-2 transition-colors"
                    onMouseDown={() => {
                      setRequirements((prev) =>
                        prev.map((req) => (selectedIds.length === 0 || selectedIds.includes(req.id)) ? { ...req, priority: "MEDIUM" } : req),
                      );
                      setContextMenuColId(null);
                    }}
                  >
                    중간
                  </button>
                  <button
                    className="px-3 py-2 text-left hover:bg-white/10 text-xs font-semibold flex items-center gap-2 transition-colors"
                    onMouseDown={() => {
                      setRequirements((prev) =>
                        prev.map((req) => (selectedIds.length === 0 || selectedIds.includes(req.id)) ? { ...req, priority: "LOW" } : req),
                      );
                      setContextMenuColId(null);
                    }}
                  >
                    낮음
                  </button>
                </div>
              </div>
            )}
            {columns.find(c => c.id === contextMenuColId)?.type === "select" && (
              <div className="px-4 py-2 hover:bg-brand-surface flex flex-col gap-1 transition-colors group relative cursor-pointer text-brand-primary">
                <div className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5" />
                  {selectedIds.length > 0 ? \`선택 항목 일괄 변경 (\${selectedIds.length}개)\` : "전체 항목 일괄 변경"}
                </div>
                <div className="absolute left-full top-0 ml-1 hidden group-hover:flex flex-col bg-[#2e3138] text-white rounded-lg shadow-2xl w-40 z-50 overflow-hidden border border-[#454a54]">
                  <div className="px-3 py-1.5 bg-[#1e2025] text-brand-primary text-[10px] font-bold tracking-wider uppercase border-b border-[#454a54]">일괄 적용</div>
                  {columns.find(c => c.id === contextMenuColId)?.options?.map(opt => (
                    <button
                      key={opt}
                      className="px-3 py-2 text-left hover:bg-white/10 text-xs font-semibold flex items-center gap-2 transition-colors"
                      onMouseDown={() => {
                        setRequirements((prev) =>
                          prev.map((req) => {
                            if (selectedIds.length === 0 || selectedIds.includes(req.id)) {
                               const customCols = { ...(req.customColumns || {}) };
                               customCols[contextMenuColId] = opt;
                               return { ...req, customColumns: customCols };
                            }
                            return req;
                          }),
                        );
                        setContextMenuColId(null);
                      }}
                    >
                      {opt}
                    </button>
                  ))}
                  <button
                    className="px-3 py-2 text-left hover:bg-white/10 text-xs font-semibold flex items-center gap-2 border-t border-white/10 transition-colors"
                    onMouseDown={() => {
                      setRequirements((prev) =>
                        prev.map((req) => {
                          if (selectedIds.length === 0 || selectedIds.includes(req.id)) {
                             const customCols = { ...(req.customColumns || {}) };
                             customCols[contextMenuColId] = "";
                             return { ...req, customColumns: customCols };
                          }
                          return req;
                        }),
                      );
                      setContextMenuColId(null);
                    }}
                  >
                    <span className="italic opacity-70">비우기</span>
                  </button>
                </div>
              </div>
            )}
            {contextMenuColId === "status" && (`;

code = code.replace(replacement, newCode);
fs.writeFileSync(file, code);
