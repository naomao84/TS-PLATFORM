import sys

def patch(filename, old, new):
    with open(filename, 'r', encoding='utf8') as f:
        content = f.read()
    if old not in content:
        print(f"Warning: Could not find target block in {filename}")
    content = content.replace(old, new)
    with open(filename, 'w', encoding='utf8') as f:
        f.write(content)

old_vars = """    # Hierarchy tracking
    current_chapter = ""
    current_section = ""
    current_subsection = ""
    hierarchy = ""
    last_confirmed_heading = ""
"""
new_vars = """    # Hierarchy tracking
    hierarchy_stack = []
    hierarchy = "ROOT"
    last_confirmed_heading = ""
"""
patch('src-tauri/src/pdf_extractor.py', old_vars.strip('\n'), new_vars.strip('\n'))

old_loop = r"""            # Hierarchy Update
            if category == "CHAPTER":
                current_chapter = block_text
                current_section = ""
                current_subsection = ""
                hierarchy = current_chapter
            elif category == "SECTION":
                current_section = block_text
                current_subsection = ""
                hierarchy = f"{current_chapter} > {current_section}" if current_chapter else current_section
            elif category == "SUBSECTION":
                current_subsection = block_text
                hierarchy = f"{current_chapter} > {current_section} > {current_subsection}"
            elif category == "TOC":
                hierarchy = "TOC"
                # TOC formatting is already handled above, but just in case:
                block_text = re.sub(r'((?:[.\·_\-]\s*){2,}|\s{3,})\s*(\d+)\s*$', r' ..... (\2)', block_text)
            else:
                parts = []
                if current_chapter: parts.append(current_chapter)
                if current_section: parts.append(current_section)
                if current_subsection: parts.append(current_subsection)
                hierarchy = " > ".join(parts) if parts else "내용"
"""
new_loop = r"""            # Hierarchy Update
            level = 0
            if category == "CHAPTER": level = 1
            elif category == "SECTION": level = 2
            elif category == "SUBSECTION": level = 3
            elif category and category.startswith("HEADING_"):
                try:
                    level = int(category.split("_")[1])
                except:
                    pass
            elif category == "TOC":
                level = 0
                
            if level > 0:
                while hierarchy_stack and hierarchy_stack[-1]["level"] >= level:
                    hierarchy_stack.pop()
                hierarchy_stack.append({"level": level, "text": block_text})
                hierarchy = " > ".join([item["text"] for item in hierarchy_stack])
            elif category == "TOC":
                hierarchy = "TOC"
                # TOC formatting is already handled above, but just in case:
                block_text = re.sub(r'((?:[.\·_\-]\s*){2,}|\s{3,})\s*(\d+)\s*$', r' ..... (\2)', block_text)
            else:
                hierarchy = " > ".join([item["text"] for item in hierarchy_stack]) if hierarchy_stack else "ROOT"
"""
patch('src-tauri/src/pdf_extractor.py', old_loop.strip('\n'), new_loop.strip('\n'))

old_heading = """                if heading_score >= 0.65:
                    if number_depth == 1 or relative_size >= 1.3:
                        category = "CHAPTER"
                    elif number_depth == 2 or relative_size >= 1.15:
                        category = "SECTION"
                    elif number_depth >= 3 or relative_size > 1.05:
                        category = "SUBSECTION"
                    else:
                        if relative_size > 1.15: category = "SECTION"
                        else: category = "SUBSECTION"
"""
new_heading = """                if heading_score >= 0.65:
                    if number_depth == 1 or (number_depth == 0 and relative_size >= 1.3):
                        category = "CHAPTER"
                    elif number_depth == 2 or (number_depth == 0 and relative_size >= 1.15):
                        category = "SECTION"
                    elif number_depth == 3 or (number_depth == 0 and relative_size > 1.05):
                        category = "SUBSECTION"
                    elif number_depth >= 4:
                        category = f"HEADING_{number_depth}"
                    else:
                        if relative_size > 1.15: category = "SECTION"
                        else: category = "SUBSECTION"
"""
patch('src-tauri/src/pdf_extractor.py', old_heading.strip('\n'), new_heading.strip('\n'))

old_ui_prefix = """                    const prefix = b.category === "CHAPTER" ? "# " :
                                   b.category === "SECTION" ? "## " :
                                   b.category === "SUBSECTION" ? "### " :
                                   b.category === "TABLE" ? "[표] " :
                                   b.category === "FIGURE" ? "[그림] " : "- ";
"""
new_ui_prefix = """                    let prefix = "- ";
                    if (b.category === "CHAPTER") prefix = "# ";
                    else if (b.category === "SECTION") prefix = "## ";
                    else if (b.category === "SUBSECTION") prefix = "### ";
                    else if (b.category === "TABLE") prefix = "[표] ";
                    else if (b.category === "FIGURE") prefix = "[그림] ";
                    else if (b.category?.startsWith("HEADING_")) {
                        const level = parseInt(b.category.split("_")[1]);
                        if (!isNaN(level)) {
                            prefix = "#".repeat(level) + " ";
                        }
                    }
"""
patch('src/components/pdfsplit/AdvancedAnalysisModal.tsx', old_ui_prefix.strip('\n'), new_ui_prefix.strip('\n'))

oldValidate = """def validate_hierarchy(rows, rep):
    current_chapter = None
    current_section = None
    last_num_dict = {}
    for r in rows:
        cat = r.get("category")
        struct = r.get("structure", {})
        num = struct.get("number")
        if cat == "CHAPTER":
            current_chapter = r
            current_section = None
            if num:
                last_num_dict[1] = num
                last_num_dict.pop(2, None)
                last_num_dict.pop(3, None)
        elif cat == "SECTION":
            if not current_chapter:
                r["reason"] = "ORPHAN_SECTION"
            current_section = r
            if num:
                if 2 in last_num_dict and last_num_dict[2]:
                    if not is_sibling_or_child(last_num_dict[2], num):
                        r["reason"] = "NUMBER_REGRESSION"
                    elif _gap_in_sequence(last_num_dict[2], num) > 1:
                        rep.notice("warn", "NUMBER_GAP", f'번호 결번 의심: {last_num_dict[2]} → {num}', page=r.get("page", 0))
                        r["status"] = "검토필요"
                last_num_dict[2] = num
                last_num_dict.pop(3, None)
        elif cat == "SUBSECTION":
            if not current_section:
                if current_chapter:
                    r["reason"] = "DEPTH_JUMP"
                else:
                    r["reason"] = "ORPHAN_SUBSECTION"
            if num:
                if 3 in last_num_dict and last_num_dict[3]:
                    if not is_sibling_or_child(last_num_dict[3], num):
                        r["reason"] = "NUMBER_REGRESSION"
                    elif _gap_in_sequence(last_num_dict[3], num) > 1:
                        rep.notice("warn", "NUMBER_GAP", f'번호 결번 의심: {last_num_dict[3]} → {num}', page=r.get("page", 0))
                        r["status"] = "검토필요"
                last_num_dict[3] = num
    return rows
"""

newValidate = """def validate_hierarchy(rows, rep):
    hierarchy_stack = []
    last_num_dict = {}
    for r in rows:
        cat = r.get("category")
        struct = r.get("structure", {})
        num = struct.get("number")
        
        level = 0
        if cat == "CHAPTER": level = 1
        elif cat == "SECTION": level = 2
        elif cat == "SUBSECTION": level = 3
        elif cat and cat.startswith("HEADING_"):
            try:
                level = int(cat.split("_")[1])
            except:
                pass
                
        if level > 0:
            if hierarchy_stack and level > hierarchy_stack[-1]["level"] + 1:
                r["reason"] = f"DEPTH_JUMP_{hierarchy_stack[-1]['level']}_TO_{level}"
            elif level > 1 and not hierarchy_stack:
                r["reason"] = f"ORPHAN_HEADING_{level}"
                
            # stack pop
            while hierarchy_stack and hierarchy_stack[-1]["level"] >= level:
                hierarchy_stack.pop()
            hierarchy_stack.append({"level": level, "row": r})
            
            if num:
                if level in last_num_dict and last_num_dict[level]:
                    if not is_sibling_or_child(last_num_dict[level], num):
                        r["reason"] = "NUMBER_REGRESSION"
                    elif _gap_in_sequence(last_num_dict[level], num) > 1:
                        rep.notice("warn", "NUMBER_GAP", f'번호 결번 의심: {last_num_dict[level]} → {num}', page=r.get("page", 0))
                        r["status"] = "검토필요"
                last_num_dict[level] = num
                # clear deeper levels
                for k in list(last_num_dict.keys()):
                    if k > level:
                        last_num_dict.pop(k, None)
    return rows
"""
patch('src-tauri/src/pdf_extractor.py', oldValidate.strip('\n'), newValidate.strip('\n'))

oldRebuild = """def rebuild_hierarchy(rows):
    ch = sec = sub = ""
    
    # 1. Update Hierarchy
    for r in rows:
        cat = r.get("category")
        if cat == "CHAPTER":
            ch, sec, sub = r["text"], "", ""
        elif cat == "SECTION":
            sec, sub = r["text"], ""
        elif cat == "SUBSECTION":
            sub = r["text"]
        elif cat == "TOC":
            r["hierarchy"] = {"chapter": None, "section": None, "subsection": None, "path": "TOC"}
            continue
            
        parts = [p for p in (ch, sec, sub) if p]
        r["hierarchy"] = {
            "chapter": ch or None,
            "section": sec or None,
            "subsection": sub or None,
            "path": " > ".join(parts) if parts else None,
        }
"""

newRebuild = """def rebuild_hierarchy(rows):
    hierarchy_stack = []
    
    # 1. Update Hierarchy
    for r in rows:
        cat = r.get("category")
        level = 0
        if cat == "CHAPTER": level = 1
        elif cat == "SECTION": level = 2
        elif cat == "SUBSECTION": level = 3
        elif cat and cat.startswith("HEADING_"):
            try:
                level = int(cat.split("_")[1])
            except:
                pass
                
        if cat == "TOC":
            r["hierarchy"] = {"chapter": None, "section": None, "subsection": None, "path": "TOC"}
            continue
            
        if level > 0:
            while hierarchy_stack and hierarchy_stack[-1]["level"] >= level:
                hierarchy_stack.pop()
            hierarchy_stack.append({"level": level, "text": r.get("text", "")})
            
        parts = [item["text"] for item in hierarchy_stack]
        r["hierarchy"] = {
            "chapter": parts[0] if len(parts) > 0 else None,
            "section": parts[1] if len(parts) > 1 else None,
            "subsection": parts[2] if len(parts) > 2 else None,
            "path": " > ".join(parts) if parts else "ROOT",
            "deep_path": parts
        }
"""
patch('src-tauri/src/pdf_extractor.py', oldRebuild.strip('\n'), newRebuild.strip('\n'))

crossPageFunc = """def merge_cross_page_paragraphs(rows):
    if not rows: return rows
    merged_rows = []
    for i in range(len(rows)):
        r = rows[i]
        if not merged_rows:
            merged_rows.append(r)
            continue
        prev_r = merged_rows[-1]
        if prev_r.get("contentType") == "text" and r.get("contentType") == "text":
            if prev_r.get("category") in ("BODY", "AMBIGUOUS") and r.get("category") in ("BODY", "AMBIGUOUS"):
                prev_page = prev_r.get("page")
                if isinstance(prev_page, list): prev_page = prev_page[-1]
                curr_page = r.get("page")
                if isinstance(curr_page, list): curr_page = curr_page[0]
                if prev_page and curr_page and curr_page == prev_page + 1:
                    ptxt = prev_r.get("text", "").strip()
                    ctxt = r.get("text", "").strip()
                    if ptxt and ctxt:
                        ends_with_hyphen = ptxt.endswith("-")
                        ends_with_term = ptxt[-1] in ".!?:;"
                        starts_lower = ctxt[0].islower()
                        if (ends_with_hyphen) or (not ends_with_term and starts_lower):
                            if ends_with_hyphen: new_text = ptxt[:-1] + ctxt
                            else: new_text = ptxt + " " + ctxt
                            prev_r["text"] = new_text
                            prev_bbox = prev_r.get("bbox_list", [prev_r.get("bbox")])
                            prev_bbox.append(r.get("bbox"))
                            prev_r["bbox_list"] = prev_bbox
                            prev_pages = prev_r.get("page_list", [prev_r.get("page")])
                            prev_pages.append(r.get("page"))
                            prev_r["page_list"] = prev_pages
                            prev_r["confidence"] = (prev_r.get("confidence", 0) + r.get("confidence", 0)) / 2.0
                            continue
        merged_rows.append(r)
    for idx, r in enumerate(merged_rows):
        r["seq"] = idx + 1
        r["id"] = f"row_{idx+1}"
    return merged_rows
"""
patch('src-tauri/src/pdf_extractor.py', "def extract_pdf(", crossPageFunc + "\ndef extract_pdf(")

callCrossPage = """    # 2. Link Captions
    # We look for TABLE and IMAGE and link the nearest TABLE_CAPTION and FIGURE_CAPTION on the same page
"""
newCallCrossPage = """    # 2. Merge cross-page paragraphs
    rows = merge_cross_page_paragraphs(rows)
    
    # 3. Link Captions
    # We look for TABLE and IMAGE and link the nearest TABLE_CAPTION and FIGURE_CAPTION on the same page
"""
patch('src-tauri/src/pdf_extractor.py', callCrossPage.strip('\n'), newCallCrossPage.strip('\n'))

oldClassify = r"""        system = (
            f"You are a document structure classifier for {lang_hint} technical PDFs. "
            "Given block metadata, classify into CHAPTER, SECTION, SUBSECTION, BODY, "
            "TABLE_CAPTION, or FIGURE_CAPTION. "
            'Return ONLY a JSON object with "category" (string) and "confidence" (number between 0 and 1). '
            'Do not include any other text or markdown formatting. Example: {"category": "BODY", "confidence": 0.85}'
        )
"""
newClassify = r"""        system = (
            f"You are a document structure classifier for {lang_hint} technical PDFs. "
            "Given block metadata, classify into CHAPTER, SECTION, SUBSECTION, BODY, "
            "TABLE_CAPTION, or FIGURE_CAPTION. "
            'Return ONLY a JSON object with "category" (string), "confidence" (number between 0 and 1), and "reason" (string explaining why). '
            'Do not include any other text or markdown formatting. Example: {"category": "BODY", "confidence": 0.85, "reason": "이전 문맥과 이어지는 일반 문장입니다."}'
        )
"""
patch('src-tauri/src/pdf_extractor.py', oldClassify.strip('\n'), newClassify.strip('\n'))

oldClassifyRet = """            parsed = json.loads(text_result)
            return {"category": parsed.get("category"), "confidence": parsed.get("confidence", 0.5)}
"""
newClassifyRet = """            parsed = json.loads(text_result)
            return {"category": parsed.get("category"), "confidence": parsed.get("confidence", 0.5), "reason": parsed.get("reason", "")}
"""
patch('src-tauri/src/pdf_extractor.py', oldClassifyRet.strip('\n'), newClassifyRet.strip('\n'))

oldRefineSystem = r"""    system_prompt = \"\"\"당신은 RAG(검색 증강 생성) 시스템을 위한 PDF 텍스트 전처리 전문 AI입니다. 
당신의 유일한 임무는 [복원 대상] 텍스트의 물리적으로 끊어진 줄바꿈과 공백을 수정하여 온전한 단락으로 복원하는 것입니다.

<Rules>
1. [보존의 원칙]: 어휘 변경, 임의의 접속사 추가, 내용 요약, 문체 변경을 절대 금지합니다. 원문의 단어들을 100% 유지하세요.
2. [단어 병합]: 단어 중간에 불필요하게 삽입된 줄바꿈(\n)이나 하이픈(-)은 제거하여 하나의 단어로 잇습니다.
3. [표/그림 제외(중요)]: 텍스트에 섞여 있는 표(Table)의 셀 데이터나 그림(Figure)의 캡션, 차트 수치 등은 **절대 억지로 완전한 문장으로 이어붙이지 마십시오.** 표/그림 데이터라고 판단되면 원래의 단어 나열 상태를 그대로 두거나 줄바꿈만 최소화하십시오. 본문 단락의 복원에만 집중합니다.
4. [출력 제한]: [이전/이후 문맥]은 상황 파악용입니다. 오직 교정된 [복원 대상] 텍스트만 출력하며, "결과는 다음과 같습니다" 등의 인사말이나 부연 설명을 절대 포함하지 마십시오.
</Rules>

<Examples>
# 예시 1 (일반 문장 복원)
[이전 문맥]: 인공지능 기술의 발전에 따라
[이후 문맥]: 많은 기업들이 도입을 서두르고 있다.
[복원 대상]: 새 
로운 패러다임이 
등장하였으며, 
-> [출력]: 새로운 패러다임이 등장하였으며, 

# 예시 2 (표 안의 데이터)
[이전 문맥]: 2023년 매출 실적은 아래와 같다.
[이후 문맥]: 위 실적을 바탕으로 내년도 목표를 수립한다.
[복원 대상]: 구분 매출액(억원) 영업이익 1분기 150 20
-> [출력]: 구분 매출액(억원) 영업이익 1분기 150 20
</Examples>\"\"\"
"""
newRefineSystem = r"""    system_prompt = \"\"\"당신은 RAG(검색 증강 생성) 시스템을 위한 PDF 텍스트 전처리 전문 AI입니다. 
당신의 유일한 임무는 [복원 대상] 텍스트의 물리적으로 끊어진 줄바꿈과 공백을 수정하여 온전한 단락으로 복원하는 것입니다.

<Rules>
1. [보존의 원칙]: 어휘 변경, 임의의 접속사 추가, 내용 요약, 문체 변경을 절대 금지합니다. 원문의 단어들을 100% 유지하세요.
2. [단어 병합]: 단어 중간에 불필요하게 삽입된 줄바꿈(\n)이나 하이픈(-)은 제거하여 하나의 단어로 잇습니다.
3. [표/그림 제외(중요)]: 텍스트에 섞여 있는 표(Table)의 셀 데이터나 그림(Figure)의 캡션, 차트 수치 등은 **절대 억지로 완전한 문장으로 이어붙이지 마십시오.** 표/그림 데이터라고 판단되면 원래의 단어 나열 상태를 그대로 두거나 줄바꿈만 최소화하십시오. 본문 단락의 복원에만 집중합니다.
4. [출력 제한]: 반드시 JSON 형식으로만 응답해야 합니다. "text" 필드에는 교정된 텍스트를, "reason" 필드에는 복원 사유를 간략히 적어주세요. 마크다운(`\``)을 포함하지 마십시오.
</Rules>

<Examples>
# 예시 1 (일반 문장 복원)
[이전 문맥]: 인공지능 기술의 발전에 따라
[이후 문맥]: 많은 기업들이 도입을 서두르고 있다.
[복원 대상]: 새 
로운 패러다임이 
등장하였으며, 
-> [출력]: {"text": "새로운 패러다임이 등장하였으며,", "reason": "불필요한 줄바꿈과 공백 제거"}

# 예시 2 (표 안의 데이터)
[이전 문맥]: 2023년 매출 실적은 아래와 같다.
[이후 문맥]: 위 실적을 바탕으로 내년도 목표를 수립한다.
[복원 대상]: 구분 매출액(억원) 영업이익 1분기 150 20
-> [출력]: {"text": "구분 매출액(억원) 영업이익 1분기 150 20", "reason": "표 데이터이므로 원문 보존"}
</Examples>\"\"\"
"""
patch('src-tauri/src/pdf_extractor.py', oldRefineSystem.strip('\n'), newRefineSystem.strip('\n'))

oldRefineRet = """            # Clean up potential output prefixes if the LLM ignores rules
            if text.startswith("-> [출력]: "):
                text = text[len("-> [출력]: "):]
            return {"text": text, "error_detail": None}
"""
newRefineRet = """            if text.startswith("```json"): text = text[7:]
            if text.startswith("```"): text = text[3:]
            if text.endswith("```"): text = text[:-3]
            text = text.strip()
            try:
                import json
                parsed = json.loads(text)
                return {"text": parsed.get("text", ""), "error_detail": None, "reason": parsed.get("reason", "")}
            except json.JSONDecodeError as e:
                return {"text": "", "error_detail": f"JSON Parsing Error: {str(e)}"}
"""
patch('src-tauri/src/pdf_extractor.py', oldRefineRet.strip('\n'), newRefineRet.strip('\n'))

oldColumnLogic = """        def detect_columns_logic(blocks, page_width, page_height):
            tb = [b for b in blocks if b.get("type") == 0]
            if len(tb) < 8:
                return None
            xs = sorted(b.get("bbox", [0,0,0,0])[0] for b in tb)
            gaps = [(xs[i+1]-xs[i], i) for i in range(len(xs)-1)]
            cand = [g for g in gaps if g[0] > page_width * 0.15]
            if not cand:
                return None
            split = xs[max(cand, key=lambda g: g[0])[1] + 1]
            # 조건 1: 분할점이 페이지 중앙 35~65% 구간
            if not (page_width*0.35 <= split <= page_width*0.65):
                return None
            left  = [b for b in tb if b.get("bbox", [0,0,0,0])[0] < split]
            right = [b for b in tb if b.get("bbox", [0,0,0,0])[0] >= split]
            # 조건 2: 양쪽에 최소 3개씩
            if len(left) < 3 or len(right) < 3:
                return None
            # 조건 3: 수직 구간이 실제로 겹쳐야 함 (진짜 병렬 단)
            ly0, ly1 = min(b.get("bbox", [0,0,0,0])[1] for b in left),  max(b.get("bbox", [0,0,0,0])[3] for b in left)
            ry0, ry1 = min(b.get("bbox", [0,0,0,0])[1] for b in right), max(b.get("bbox", [0,0,0,0])[3] for b in right)
            overlap = min(ly1, ry1) - max(ly0, ry0)
            if overlap < page_height * 0.3:
                return None
            return [(0, split), (split, page_width)]
            
        columns_res = detect_columns_logic(blocks, page_width, page_height)
        if columns_res and len(columns_res) > 1:
            split = columns_res[0][1]
            rep.notice("info", "COLUMN_2", f"2단 레이아웃 감지 — 분할점 {split:.1f}pt, 읽기 순서 재정렬", page=i+1)
        columns = columns_res if columns_res else [(0, page_width)]
        
        def get_reading_order(b):
            bbox = b.get("bbox", [0, 0, 0, 0])
            x0, y0 = bbox[0], bbox[1]
            col_idx = 0
            if len(columns) > 1:
                split = columns[0][1]
                col_idx = 0 if x0 < split else 1
            # 5-point granularity for Y to keep same-line items sorted by X
            return (col_idx, round(y0 / 5.0), x0)
            
        blocks = sorted(blocks, key=get_reading_order)
"""
newColumnLogic = """        def detect_dynamic_layout(blocks, page_width, page_height):
            # 1. Wide blocks identification (Tables, Images, or wide text)
            wide_y_bands = []
            for b in blocks:
                bbox = b.get("bbox", [0,0,0,0])
                w = bbox[2] - bbox[0]
                if w > page_width * 0.65:
                    wide_y_bands.append((bbox[1], bbox[3]))
            
            # Sort bands by Y
            wide_y_bands.sort(key=lambda x: x[0])
            
            # Merge overlapping wide bands
            merged_bands = []
            for band in wide_y_bands:
                if not merged_bands:
                    merged_bands.append(band)
                else:
                    last = merged_bands[-1]
                    if band[0] <= last[1]:
                        merged_bands[-1] = (last[0], max(last[1], band[1]))
                    else:
                        merged_bands.append(band)
            
            # 2. Find column splits from non-wide blocks
            tb = [b for b in blocks if b.get("type") == 0 and (b.get("bbox", [0,0,0,0])[2] - b.get("bbox", [0,0,0,0])[0] <= page_width * 0.65)]
            splits = []
            if len(tb) >= 8:
                xs = sorted([b.get("bbox", [0,0,0,0])[0] for b in tb])
                for i in range(len(xs) - 1):
                    if xs[i+1] - xs[i] > page_width * 0.05:
                        splits.append(xs[i+1])
                        
                final_splits = []
                for s in sorted(list(set(splits))):
                    if s > page_width * 0.15 and s < page_width * 0.85:
                        if not final_splits or s - final_splits[-1] > page_width * 0.05:
                            final_splits.append(s)
                            
                if final_splits:
                    cols = []
                    last_x = 0
                    for s in final_splits:
                        cols.append((last_x, s))
                        last_x = s
                    cols.append((last_x, page_width))
                    return merged_bands, cols
                    
            return merged_bands, [(0, page_width)]

        wide_bands, columns = detect_dynamic_layout(blocks, page_width, page_height)
        if len(columns) > 1:
            rep.notice("info", "COLUMN_N", f"다단 레이아웃 감지 — 단수: {len(columns)}, 분할점: {[round(c[1],1) for c in columns[:-1]]}", page=i+1)
            
        def get_reading_order(b):
            bbox = b.get("bbox", [0, 0, 0, 0])
            x0, y0 = bbox[0], bbox[1]
            cy = (y0 + bbox[3]) / 2.0
            
            # Band index
            band_idx = 0
            for idx, band in enumerate(wide_bands):
                if cy > band[1]:
                    band_idx = (idx + 1) * 2
                elif cy >= band[0] and cy <= band[1]:
                    band_idx = idx * 2 + 1
                    break
                    
            # Column index
            col_idx = 0
            width = bbox[2] - bbox[0]
            if width <= page_width * 0.65:
                for idx, c in enumerate(columns):
                    if x0 >= c[0] and x0 < c[1]:
                        col_idx = idx
                        break
                        
            return (band_idx, col_idx, round(y0 / 5.0), x0)
            
        blocks = sorted(blocks, key=get_reading_order)
"""
patch('src-tauri/src/pdf_extractor.py', oldColumnLogic.strip('\n'), newColumnLogic.strip('\n'))

