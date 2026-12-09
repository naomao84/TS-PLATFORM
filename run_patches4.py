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
            
        blocks = sorted(blocks, key=get_reading_order)"""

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
            
        blocks = sorted(blocks, key=get_reading_order)"""

patch('src-tauri/src/pdf_extractor.py', oldColumnLogic, newColumnLogic)

