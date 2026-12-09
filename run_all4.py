import re

with open('src-tauri/src/pdf_extractor.py', 'r', encoding='utf8') as f:
    content = f.read()

# 1. validate_hierarchy
newValidate = r"""def validate_hierarchy(rows, rep):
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
    return rows"""
content = re.sub(r'def validate_hierarchy\(rows, rep\):.*?return rows', newValidate.replace('\\', '\\\\'), content, flags=re.DOTALL)

# 2. rebuild_hierarchy
newRebuild = r"""def rebuild_hierarchy(rows):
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
        }"""
content = re.sub(r'def rebuild_hierarchy\(rows\):.*?        }', newRebuild.replace('\\', '\\\\'), content, flags=re.DOTALL)

# 3. Hierarchy Update Loop
newLoop = r"""            # Hierarchy Update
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
content = re.sub(r'            # Hierarchy Update.*?hierarchy = " > ".join\(parts\) if parts else "내용"\n', newLoop.replace('\\', '\\\\'), content, flags=re.DOTALL)

# 4. Heading classification
newHeading = r"""                if heading_score >= 0.65:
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
content = re.sub(r'                if heading_score >= 0\.65:.*?else: category = "SUBSECTION"\n', newHeading.replace('\\', '\\\\'), content, flags=re.DOTALL)

# 5. Tracking variables
newVars = r"""    # Hierarchy tracking
    hierarchy_stack = []
    hierarchy = "ROOT"
    last_confirmed_heading = ""
"""
content = re.sub(r'    # Hierarchy tracking.*?last_confirmed_heading = ""\n', newVars.replace('\\', '\\\\'), content, flags=re.DOTALL)

# 6. Column Logic (Phase 5)
newColumnLogic = r"""        def detect_dynamic_layout(blocks, page_width, page_height):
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
content = re.sub(r'        def detect_columns_logic\(blocks, page_width, page_height\):.*?blocks = sorted\(blocks, key=get_reading_order\)\n', newColumnLogic.replace('\\', '\\\\'), content, flags=re.DOTALL)

with open('src-tauri/src/pdf_extractor.py', 'w', encoding='utf8') as f:
    f.write(content)
    print("Done")
