import fs from "fs";
const file = "src/components/Spreadsheet.tsx";
let code = fs.readFileSync(file, "utf8");

const replacement = `            {contextMenuColId === "hierarchy_level" && (`;

const newCode = `            {contextMenuColId === "id" && (
              <div className="px-4 py-2 hover:bg-brand-surface flex flex-col gap-1 transition-colors group relative cursor-pointer text-brand-primary">
                <button
                  className="flex items-center gap-2 w-full text-left"
                  onMouseDown={() => {
                    if (confirm("현재 화면에 보이는 순서대로 ID를 재정렬하시겠습니까? (예: REQ-001, REQ-002...)")) {
                      setRequirements((prev) => {
                         // We need to re-number based on filteredAndSortedRequirements order, 
                         // but preserving the state in 'prev'.
                         // Wait, we can't access 'filteredAndSortedRequirements' easily here without closing over it.
                         // But we can! filteredAndSortedRequirements is in scope.
                         const draft = [...prev];
                         
                         // Create a map from old ID to new ID
                         const newIdMap = new Map();
                         filteredAndSortedRequirements.forEach((req, index) => {
                            const prefixMatch = req.id.match(/^([a-zA-Z]+-?)/);
                            const prefix = prefixMatch ? prefixMatch[1] : "REQ-";
                            newIdMap.set(req.id, \`\${prefix}\${String(index + 1).padStart(3, "0")}\`);
                         });
                         
                         // Apply to draft
                         return draft.map(r => {
                            if (newIdMap.has(r.id)) {
                               return { ...r, id: newIdMap.get(r.id) };
                            }
                            return r;
                         });
                      });
                      setContextMenuColId(null);
                    }
                  }}
                >
                  <ListOrdered className="w-3.5 h-3.5" />
                  현재 순서로 ID 재정렬
                </button>
              </div>
            )}
            {contextMenuColId === "hierarchy_level" && (`;

code = code.replace(replacement, newCode);
fs.writeFileSync(file, code);
