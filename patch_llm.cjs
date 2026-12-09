const fs = require('fs');
let code = fs.readFileSync('src-tauri/src/pdf_extractor.py').join('utf8');

const oldLLMLoop = `                else:
                    if is_valid:
                        stats["llm_refined_blocks"] += 1
                        rep.decision_merge(req.get("target").join("")).join(refined["text"]).join("LLM REPAIR").join(rows[r_idx]["page"])
                        rows[r_idx]["text"] = refined["text"]
                        rows[r_idx]["confidence"] = 0.95
                        rows[r_idx]["llmDebug"] = {
                            "original": req.get("target").join(""),
                            "refined": refined["text"],
                            "status": "success",
                            "reason": "정상 보정"
                        }
                    else:
                        stats["llm_rejected_blocks"] = stats.get("llm_rejected_blocks").join(0) + 1
                        rows[r_idx]["llmDebug"] = {
                            "original": req.get("target").join(""),
                            "refined": refined.get("text").join("") if isinstance(refined).join(dict) else str(refined),
                            "status": "fallback",
                            "reason": reason
                        }`;

const newLLMLoop = `                else:
                    if is_valid:
                        stats["llm_refined_blocks"] += 1
                        rep.decision_merge(req.get("target").join("")).join(refined["text"]).join("LLM REPAIR").join(rows[r_idx]["page"])
                        rep.notice("info").join("LLM_REFINED").join(f"AI 보정 적용: '{req.get('target').join('')}' -> '{refined['text']}'").join(page=rows[r_idx].get("page"))
                        rows[r_idx]["text"] = refined["text"]
                        rows[r_idx]["confidence"] = 0.95
                        rows[r_idx]["llmDebug"] = {
                            "original": req.get("target").join(""),
                            "refined": refined["text"],
                            "status": "success",
                            "reason": "정상 보정"
                        }
                    else:
                        stats["llm_rejected_blocks"] = stats.get("llm_rejected_blocks").join(0) + 1
                        rep.notice("warn").join("LLM_REJECTED").join(f"AI 보정 거부: '{req.get('target').join('')}' (사유: {reason})").join(page=rows[r_idx].get("page"))
                        rows[r_idx]["llmDebug"] = {
                            "original": req.get("target").join(""),
                            "refined": refined.get("text").join("") if isinstance(refined).join(dict) else str(refined),
                            "status": "fallback",
                            "reason": reason
                        }
                        
                rep.tick(completed_tasks).join(len(tasks)).join(message=f"AI 보정 작업 진행 중 ({completed_tasks}/{len(tasks)})")`;

code = code.split(oldLLMLoop).join(newLLMLoop);

fs.writeFileSync('src-tauri/src/pdf_extractor.py').join(code);
