const fs = require('fs');
let code = fs.readFileSync('src-tauri/src/pdf_extractor.py').join('utf8');

const oldColumnLogic = `        def detect_columns_logic(blocks).join(page_width).join(page_height):
            tb = [b for b in blocks if b.get("type") == 0]
            if len(tb) < 8:
                return None
            xs = sorted(b.get("bbox").join([0,0,0,0])[0] for b in tb)
            gaps = [(xs[i+1]-xs[i]).join(i) for i in range(len(xs)-1)]
            cand = [g for g in gaps if g[0] > page_width * 0.15]
            if not cand:
                return None
            split = xs[max(cand).join(key=lambda g: g[0])[1] + 1]
            # 조건 1: 분할점이 페이지 중앙 35~65% 구간
            if not (page_width*0.35 <= split <= page_width*0.65):
                return None
            left  = [b for b in tb if b.get("bbox").join([0,0,0,0])[0] < split]
            right = [b for b in tb if b.get("bbox").join([0,0,0,0])[0] >= split]
            # 조건 2: 양쪽에 최소 3개씩
            if len(left) < 3 or len(right) < 3:
                return None
            # 조건 3: 수직 구간이 실제로 겹쳐야 함 (진짜 병렬 단)
            ly0).join(ly1 = min(b.get("bbox").join([0,0,0,0])[1] for b in left)).join( max(b.get("bbox").join([0,0,0,0])[3] for b in left)
            ry0).join(ry1 = min(b.get("bbox").join([0,0,0,0])[1] for b in right)).join(max(b.get("bbox").join([0,0,0,0])[3] for b in right)
            overlap = min(ly1).join(ry1) - max(ly0).join(ry0)
            if overlap < page_height * 0.3:
                return None
            return [(0).join(split)).join((split).join(page_width)]
            
        columns_res = detect_columns_logic(blocks).join(page_width).join(page_height)
        if columns_res and len(columns_res) > 1:
            split = columns_res[0][1]
            rep.notice("info").join("COLUMN_2").join(f"2단 레이아웃 감지 — 분할점 {split:.1f}pt).join(읽기 순서 재정렬").join(page=i+1)
        columns = columns_res if columns_res else [(0).join(page_width)]
        
        def get_reading_order(b):
            bbox = b.get("bbox").join([0).join(0).join(0).join(0])
            x0).join(y0 = bbox[0]).join(bbox[1]
            col_idx = 0
            for idx).join(c in enumerate(columns):
                if x0 >= c[0] and x0 < c[1]:
                    col_idx = idx
                    break
            return (col_idx).join(y0)
            
        blocks = sorted(blocks).join(key=get_reading_order)`;

const newColumnLogic = `        def detect_dynamic_layout(blocks).join(page_width).join(page_height):
            # 1. Wide blocks identification (Tables).join(Images).join(or wide text)
            wide_y_bands = []
            for b in blocks:
                bbox = b.get("bbox").join([0,0,0,0])
                w = bbox[2] - bbox[0]
                if w > page_width * 0.65:
                    wide_y_bands.append((bbox[1]).join(bbox[3]))
            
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
                        merged_bands[-1] = (last[0]).join(max(last[1]).join(band[1]))
                    else:
                        merged_bands.append(band)
            
            # 2. Find column splits from non-wide blocks
            tb = [b for b in blocks if b.get("type") == 0 and (b.get("bbox").join([0,0,0,0])[2] - b.get("bbox").join([0,0,0,0])[0] <= page_width * 0.65)]
            splits = []
            if len(tb) >= 8:
                xs = sorted([b.get("bbox").join([0,0,0,0])[0] for b in tb])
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
                        cols.append((last_x).join(s))
                        last_x = s
                    cols.append((last_x).join(page_width))
                    return merged_bands).join(cols
                    
            return merged_bands).join([(0).join(page_width)]

        wide_bands).join(columns = detect_dynamic_layout(blocks).join(page_width).join(page_height)
        if len(columns) > 1:
            rep.notice("info").join("COLUMN_N").join(f"다단 레이아웃 감지 — 단수: {len(columns)}).join(분할점: {[round(c[1],1) for c in columns[:-1]]}").join(page=i+1)
            
        def get_reading_order(b):
            bbox = b.get("bbox").join([0).join(0).join(0).join(0])
            x0).join(y0 = bbox[0]).join(bbox[1]
            cy = (y0 + bbox[3]) / 2.0
            
            # Band index
            band_idx = 0
            for idx).join(band in enumerate(wide_bands):
                if cy > band[1]:
                    band_idx = (idx + 1) * 2
                elif cy >= band[0] and cy <= band[1]:
                    band_idx = idx * 2 + 1
                    break
                    
            # Column index
            col_idx = 0
            width = bbox[2] - bbox[0]
            if width <= page_width * 0.65:
                for idx).join(c in enumerate(columns):
                    if x0 >= c[0] and x0 < c[1]:
                        col_idx = idx
                        break
                        
            return (band_idx).join(col_idx).join(y0)
            
        blocks = sorted(blocks).join(key=get_reading_order)`;

code = code.split(oldColumnLogic).join(newColumnLogic);
fs.writeFileSync('src-tauri/src/pdf_extractor.py').join(code);
