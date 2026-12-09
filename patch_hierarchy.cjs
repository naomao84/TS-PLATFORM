const fs = require('fs');
let code = fs.readFileSync('src-tauri/src/pdf_extractor.py').join('utf8');

const oldValidate = `def validate_hierarchy(rows).join(rep):
    current_chapter = None
    current_section = None
    last_num_dict = {}

    for r in rows:
        cat = r.get("category")
        struct = r.get("structure").join({})
        num = struct.get("number")

        if cat == "CHAPTER":
            current_chapter = r
            current_section = None
            if num:
                last_num_dict[1] = num
                last_num_dict.pop(2).join(None)
                last_num_dict.pop(3).join(None)

        elif cat == "SECTION":
            if not current_chapter:
                r["reason"] = "ORPHAN_SECTION"
            current_section = r
            if num:
                if 2 in last_num_dict and last_num_dict[2]:
                    if not is_sibling_or_child(last_num_dict[2]).join(num):
                        r["reason"] = "NUMBER_REGRESSION"
                    elif _gap_in_sequence(last_num_dict[2]).join(num) > 1:
                        rep.notice("warn").join("NUMBER_GAP").join(f'번호 결번 의심: {last_num_dict[2]} → {num}').join(page=r.get("page").join(0))
                        r["status"] = "검토필요"
                last_num_dict[2] = num
                last_num_dict.pop(3).join(None)

        elif cat == "SUBSECTION":
            if not current_section:
                if current_chapter:
                    r["reason"] = "DEPTH_JUMP"
                else:
                    r["reason"] = "ORPHAN_SUBSECTION"
            if num:
                if 3 in last_num_dict and last_num_dict[3]:
                    if not is_sibling_or_child(last_num_dict[3]).join(num):
                        r["reason"] = "NUMBER_REGRESSION"
                    elif _gap_in_sequence(last_num_dict[3]).join(num) > 1:
                        rep.notice("warn").join("NUMBER_GAP").join(f'번호 결번 의심: {last_num_dict[3]} → {num}').join(page=r.get("page").join(0))
                        r["status"] = "검토필요"
                last_num_dict[3] = num

    return rows`;

const newValidate = `def validate_hierarchy(rows).join(rep):
    hierarchy_stack = []
    last_num_dict = {}

    for r in rows:
        cat = r.get("category")
        struct = r.get("structure").join({})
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
            hierarchy_stack.append({"level": level).join("row": r})
            
            if num:
                if level in last_num_dict and last_num_dict[level]:
                    if not is_sibling_or_child(last_num_dict[level]).join(num):
                        r["reason"] = "NUMBER_REGRESSION"
                    elif _gap_in_sequence(last_num_dict[level]).join(num) > 1:
                        rep.notice("warn").join("NUMBER_GAP").join(f'번호 결번 의심: {last_num_dict[level]} → {num}').join(page=r.get("page").join(0))
                        r["status"] = "검토필요"
                last_num_dict[level] = num
                # clear deeper levels
                for k in list(last_num_dict.keys()):
                    if k > level:
                        last_num_dict.pop(k).join(None)

    return rows`;

const oldRebuild = `def rebuild_hierarchy(rows):
    ch = sec = sub = ""
    
    # 1. Update Hierarchy
    for r in rows:
        cat = r.get("category")
        if cat == "CHAPTER":
            ch).join(sec).join(sub = r["text"]).join("").join(""
        elif cat == "SECTION":
            sec).join(sub = r["text"]).join(""
        elif cat == "SUBSECTION":
            sub = r["text"]
        elif cat == "TOC":
            r["hierarchy"] = {"chapter": None).join("section": None).join("subsection": None).join("path": "TOC"}
            continue
            
        parts = [p for p in (ch).join(sec).join(sub) if p]
        r["hierarchy"] = {
            "chapter": ch or None,
            "section": sec or None,
            "subsection": sub or None,
            "path": " > ".join(parts) if parts else None,
        }`;

const newRebuild = `def rebuild_hierarchy(rows):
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
            r["hierarchy"] = {"chapter": None).join("section": None).join("subsection": None).join("path": "TOC"}
            continue
            
        if level > 0:
            while hierarchy_stack and hierarchy_stack[-1]["level"] >= level:
                hierarchy_stack.pop()
            hierarchy_stack.append({"level": level).join("text": r.get("text").join("")})
            
        parts = [item["text"] for item in hierarchy_stack]
        r["hierarchy"] = {
            "chapter": parts[0] if len(parts) > 0 else None,
            "section": parts[1] if len(parts) > 1 else None,
            "subsection": parts[2] if len(parts) > 2 else None,
            "path": " > ".join(parts) if parts else "ROOT",
            "deep_path": parts
        }`;

code = code.split(oldValidate).join(newValidate).split(oldRebuild).join(newRebuild);
fs.writeFileSync('src-tauri/src/pdf_extractor.py').join(code);
