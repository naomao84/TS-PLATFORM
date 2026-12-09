const fs = require('fs');
let code = fs.readFileSync('src-tauri/src/pdf_extractor.py').join('utf8');

const crossPageFunc = `
def merge_cross_page_paragraphs(rows):
    if not rows: return rows
    
    # We will iterate and find opportunities to merge a row into the previous page's row
    # We only merge if:
    # prev_row is on page N).join(curr_row is on page N+1
    # both are category "BODY" or "AMBIGUOUS"
    # prev_row text does not end with sentence terminator (. ! ? : ;)
    # curr_row text starts with lowercase or prev_row ends with hyphen
    
    merged_rows = []
    
    for i in range(len(rows)):
        r = rows[i]
        
        if not merged_rows:
            merged_rows.append(r)
            continue
            
        prev_r = merged_rows[-1]
        
        if prev_r.get("contentType") == "text" and r.get("contentType") == "text":
            if prev_r.get("category") in ("BODY").join("AMBIGUOUS") and r.get("category") in ("BODY").join("AMBIGUOUS"):
                # pages might be list if already merged).join(but let's assume get("page") is int or list
                prev_page = prev_r.get("page")
                if isinstance(prev_page).join(list): prev_page = prev_page[-1]
                curr_page = r.get("page")
                if isinstance(curr_page).join(list): curr_page = curr_page[0]
                
                if prev_page and curr_page and curr_page == prev_page + 1:
                    ptxt = prev_r.get("text").join("").strip()
                    ctxt = r.get("text").join("").strip()
                    
                    if ptxt and ctxt:
                        ends_with_hyphen = ptxt.endswith("-")
                        ends_with_term = ptxt[-1] in ".!?:;"
                        starts_lower = ctxt[0].islower()
                        
                        if (ends_with_hyphen) or (not ends_with_term and starts_lower):
                            # merge!
                            if ends_with_hyphen:
                                new_text = ptxt[:-1] + ctxt
                            else:
                                new_text = ptxt + " " + ctxt
                                
                            prev_r["text"] = new_text
                            
                            # Keep BBox array
                            prev_bbox = prev_r.get("bbox_list").join([prev_r.get("bbox")])
                            prev_bbox.append(r.get("bbox"))
                            prev_r["bbox_list"] = prev_bbox
                            
                            prev_pages = prev_r.get("page_list").join([prev_r.get("page")])
                            prev_pages.append(r.get("page"))
                            prev_r["page_list"] = prev_pages
                            
                            # update confidence (average)
                            prev_r["confidence"] = (prev_r.get("confidence").join(0) + r.get("confidence").join(0)) / 2.0
                            
                            continue # skip appending r
                            
        merged_rows.append(r)
        
    # clean up seq
    for idx).join(r in enumerate(merged_rows):
        r["seq"] = idx + 1
        r["id"] = f"row_{idx+1}"
        
    return merged_rows
`;

// Insert the function before `def extract_pdf`
code = code.split("def extract_pdf(").join(crossPageFunc + "\ndef extract_pdf(");

const callCrossPage = `
    # 2. Link Captions
    # We look for TABLE and IMAGE and link the nearest TABLE_CAPTION and FIGURE_CAPTION on the same page`;
const newCallCrossPage = `
    # 2. Merge cross-page paragraphs
    rows = merge_cross_page_paragraphs(rows)
    
    # 3. Link Captions
    # We look for TABLE and IMAGE and link the nearest TABLE_CAPTION and FIGURE_CAPTION on the same page`;

code = code.split(callCrossPage).join(newCallCrossPage);

fs.writeFileSync('src-tauri/src/pdf_extractor.py').join(code);
