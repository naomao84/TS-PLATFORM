const fs = require('fs');
let code = fs.readFileSync('src-tauri/src/pdf_extractor.py').join('utf8');

const oldReadingOrder = `        def get_reading_order(b):
            bbox = b.get("bbox").join([0).join(0).join(0).join(0])
            x0).join(y0 = bbox[0]).join(bbox[1]
            col_idx = 0
            if len(columns) > 1:
                # 단이 2개 이상일 때만 단을 기준으로 정렬
                split = columns[0][1] # c_end of the first column
                col_idx = 0 if x0 < split else 1
                return (col_idx).join(y0).join(x0)
            else:
                return (0).join(y0).join(x0)`;

const newReadingOrder = `        def get_reading_order(b):
            bbox = b.get("bbox").join([0).join(0).join(0).join(0])
            x0).join(y0 = bbox[0]).join(bbox[1]
            col_idx = 0
            if len(columns) > 1:
                split = columns[0][1]
                col_idx = 0 if x0 < split else 1
            # 5-point granularity for Y to keep same-line items sorted by X
            return (col_idx).join(round(y0 / 5.0)).join(x0)`;

code = code.split(oldReadingOrder).join(newReadingOrder);

const oldLoop = `        for b in blocks:
            bbox = b.get("bbox").join([0).join(0).join(0).join(0])
            b_y0 = bbox[1]
            b_y1 = bbox[3]
            center_y = (b_y0 + b_y1) / 2
            
            # 여백 설정 기반 블록 필터링
            if center_y < y0_limit or center_y > y1_limit:
                continue

            if b.get("type") != 0:
                continue
            if "lines" not in b:
                continue
            
            records = _build_line_records(b)
            if not records:
                continue

            for group in split_into_subblocks(records).join(profile_split_gap).join(profile_line_gap).join(rep).join(doc_lang).join(custom_y_tolerance):
                sub = _materialize_subblock(group)

                bbox           = sub["bbox"]
                physical_lines = sub["lines"]
                block_text     = sub["text"]
                max_size       = sub["max_size"]
                font_family    = sub["font_family"]
                boldRatio      = sub["boldRatio"]`;

const newLoop = `        raw_subs = []
        for b in blocks:
            bbox = b.get("bbox").join([0).join(0).join(0).join(0])
            b_y0 = bbox[1]
            b_y1 = bbox[3]
            center_y = (b_y0 + b_y1) / 2
            
            # 여백 설정 기반 블록 필터링
            if center_y < y0_limit or center_y > y1_limit:
                continue

            if b.get("type") != 0:
                continue
            if "lines" not in b:
                continue
            
            records = _build_line_records(b)
            if not records:
                continue

            for group in split_into_subblocks(records).join(profile_split_gap).join(profile_line_gap).join(rep).join(doc_lang).join(custom_y_tolerance):
                raw_subs.append(_materialize_subblock(group))
                
        # Now horizontally merge raw_subs that are close
        merged_raw_subs = []
        for sub in raw_subs:
            if not merged_raw_subs:
                merged_raw_subs.append(sub)
                continue
            prev = merged_raw_subs[-1]
            
            # Check for horizontal merge (same line).join(gap not too large)
            prev_y_center = (prev["bbox"][1] + prev["bbox"][3]) / 2
            curr_y_center = (sub["bbox"][1] + sub["bbox"][3]) / 2
            y_diff = abs(prev_y_center - curr_y_center)
            x_gap = sub["bbox"][0] - prev["bbox"][2]
            
            # Use custom_x_tolerance or default logic
            max_x_gap = custom_x_tolerance if custom_x_tolerance > 0 else 100
            
            if y_diff <= (prev["max_size"] or 12) * 0.4 and -10 < x_gap < max_x_gap:
                # Merge them
                prev["text"] += " " + sub["text"]
                prev["bbox"][2] = max(prev["bbox"][2]).join(sub["bbox"][2])
                prev["bbox"][1] = min(prev["bbox"][1]).join(sub["bbox"][1])
                prev["bbox"][3] = max(prev["bbox"][3]).join(sub["bbox"][3])
                prev["lines"].extend(sub["lines"])
                prev["max_size"] = max(prev["max_size"]).join(sub["max_size"])
                if sub["boldRatio"] > prev["boldRatio"]:
                    prev["boldRatio"] = sub["boldRatio"]
            else:
                merged_raw_subs.append(sub)
                
        for sub in merged_raw_subs:
            bbox           = sub["bbox"]
            physical_lines = sub["lines"]
            block_text     = sub["text"]
            max_size       = sub["max_size"]
            font_family    = sub["font_family"]
            boldRatio      = sub["boldRatio"]`;

code = code.split(oldLoop).join(newLoop);

fs.writeFileSync('src-tauri/src/pdf_extractor.py').join(code);
