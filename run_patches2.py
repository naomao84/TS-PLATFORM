import os
import sys

def patch(filename, old, new):
    with open(filename, 'r', encoding='utf8') as f:
        content = f.read()
    if old not in content:
        print(f"Warning: Could not find target block in {filename} (maybe already patched?)")
    content = content.replace(old, new)
    with open(filename, 'w', encoding='utf8') as f:
        f.write(content)

# patch 4: cross page paragraphs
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
    # We look for TABLE and IMAGE and link the nearest TABLE_CAPTION and FIGURE_CAPTION on the same page"""
newCallCrossPage = """    # 2. Merge cross-page paragraphs
    rows = merge_cross_page_paragraphs(rows)
    
    # 3. Link Captions
    # We look for TABLE and IMAGE and link the nearest TABLE_CAPTION and FIGURE_CAPTION on the same page"""
patch('src-tauri/src/pdf_extractor.py', callCrossPage, newCallCrossPage)


