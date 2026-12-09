import sys
import os
import json
import re
import urllib.request
import urllib.error

_END_PUNCT = re.compile(r'[.!?;:]\s*$')
_END_SUFFIX = re.compile(r'(?:이다|한다|된다|있다|없다|하였다|였다|같다|입니다|아니다)\s*$')

def is_sentence_end(text: str) -> bool:
    t = text.rstrip()
    return bool(_END_PUNCT.search(t) or _END_SUFFIX.search(t))

_HYPHEN_BREAK = re.compile(r'([A-Za-z0-9])-\s+([a-z0-9])')
_HANGUL = re.compile(r'[가-힣]')
_SAFE_TAIL = '.!?,:;)]}"\'』」”’·…'

def _boundary_is_safe(prev_frag: str, next_frag: str) -> bool:
    """두 파편 사이를 공백 하나로 이어도 안전한 경계인지."""
    if not prev_frag or not next_frag:
        return True
    a, b = prev_frag[-1], next_frag[0]
    if a in _SAFE_TAIL:
        return True
    if _HANGUL.match(a) and _HANGUL.match(b):
        return False
    if a.isalpha() and b.isalpha():
        return False
    return True

def rule_merge(fragments):
    """모든 경계가 안전할 때만 병합 결과를 반환. 하나라도 위험하면 None."""
    frags = [f.strip() for f in fragments if f and f.strip()]
    if not frags:
        return None
    if len(frags) == 1:
        return frags[0]
    for a, b in zip(frags, frags[1:]):
        if not _boundary_is_safe(a, b):
            return None
    text = " ".join(frags)
    text = _HYPHEN_BREAK.sub(r'\1\2', text)
    return re.sub(r'\s{2,}', ' ', text).strip()

def detect_columns_logic(blocks, page_width, page_height):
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
    if ly1 < ry0 or ry1 < ly0:
        return None
    
    return split

def calculate_col_width_ratios(table_data):
    """
    표의 열별 최대 글자 수를 측정하여 인라인 그리드용 백분율 비율(%) 계산
    """
    if not table_data or len(table_data) == 0:
        return []
    num_cols = len(table_data[0])
    if num_cols == 0:
        return []
    col_lens = [0] * num_cols
    for row in table_data:
        if not isinstance(row, (list, tuple)):
            continue
        for idx, cell in enumerate(row):
            if idx < num_cols:
                col_lens[idx] = max(col_lens[idx], len(str(cell or "").strip()))
    
    total = sum(col_lens) or 1
    # 최소 15% 보장하며 합이 100이 되도록 정규화
    ratios = [max(15, int((l / total) * 100)) for l in col_lens]
    # 합계 오차 보정
    diff = 100 - sum(ratios)
    if ratios:
        ratios[0] += diff
    return ratios

from datetime import datetime, timezone

LLM_BASE_URL = os.environ.get("LOCAL_LLM_URL", "http://localhost:1234/v1/chat/completions")
LLM_MODEL = os.environ.get("LOCAL_LLM_MODEL", "")

def get_active_lmstudio_model():
    """
    LM Studio (/v1/models)에서 현재 로드되어 사용 가능한 모델 ID를 실시간으로 감지합니다.
    환경변수 LOCAL_LLM_MODEL이 유효한 모델명으로 지정된 경우 우선하며,
    그렇지 않으면 LM Studio API를 조회하여 실제 로드된 첫 번째 모델 ID를 반환합니다.
    """
    env_model = os.environ.get("LOCAL_LLM_MODEL", "").strip()
    if env_model and env_model != "local-model":
        return env_model
    try:
        req = urllib.request.Request("http://localhost:1234/v1/models", headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=1.5) as response:
            data = json.loads(response.read().decode('utf-8'))
            models = data.get("data", [])
            if models and isinstance(models, list):
                model_id = models[0].get("id")
                if model_id:
                    return model_id
    except Exception:
        pass
    return env_model if env_model else "local-model"

original_stdout = sys.stdout
sys.stdout = open(os.devnull, 'w')

def classify_text_with_llm(target, meta=None):
    try:
        url = LLM_BASE_URL
        headers = {"Content-Type": "application/json"}
        active_model = get_active_lmstudio_model()
        
        system = (
            "You are a document structure classifier for Korean technical PDFs. "
            "Given block metadata, classify into CHAPTER, SECTION, SUBSECTION, BODY, "
            "TABLE_CAPTION, or FIGURE_CAPTION. "
            'Return ONLY a JSON object with "category" (string), "confidence" (number between 0 and 1), and "reason" (string explaining why). '
            'Do not include any other text or markdown formatting. Example: {"category": "BODY", "confidence": 0.85, "reason": "이전 문맥과 이어지는 일반 문장입니다."}'
        )
        content_payload = json.dumps(meta, ensure_ascii=False) if meta else target
        
        payload = {
            "model": active_model,
            "messages": [
                {
                    "role": "system",
                    "content": system
                },
                {"role": "user", "content": content_payload}
            ],
            "temperature": 0.0
        }
        
        req = urllib.request.Request(url, data=json.dumps(payload).encode('utf-8'), headers=headers)
        with urllib.request.urlopen(req, timeout=120) as response:
            result = json.loads(response.read().decode('utf-8'))
            text_result = result['choices'][0]['message']['content'].strip()
            
            # Clean up potential output prefixes
            if text_result.startswith("```json"):
                text_result = text_result[7:]
            if text_result.endswith("```"):
                text_result = text_result[:-3]
            text_result = text_result.strip()
            
            parsed = json.loads(text_result)
            return {"category": parsed.get("category"), "confidence": parsed.get("confidence", 0.5)}
    except Exception as e:
        return {"category": None, "confidence": 0.0, "error": f"{type(e).__name__}: {e}"}

def refine_text_with_llm(before, target, after):
    import urllib.request
    import os
    import json

    url = LLM_BASE_URL

    system_prompt = """당신은 RAG(검색 증강 생성) 시스템을 위한 PDF 텍스트 전처리 전문 AI입니다. 
당신의 유일한 임무는 [복원 대상] 텍스트의 물리적으로 끊어진 줄바꿈과 공백을 수정하여 온전한 단락으로 복원하는 것입니다.

<Rules>
1. [보존의 원칙]: 어휘 변경, 임의의 접속사 추가, 내용 요약, 문체 변경을 절대 금지합니다. 원문의 단어들을 100% 유지하세요.
2. [단어 병합]: 단어 중간에 불필요하게 삽입된 줄바꿈(\n)이나 하이픈(-)은 제거하여 하나의 단어로 잇습니다.
3. [표/그림 제외(중요)]: 텍스트에 섞여 있는 표(Table)의 셀 데이터나 그림(Figure)의 캡션, 차트 수치 등은 **절대 억지로 완전한 문장으로 이어붙이지 마십시오.** 표/그림 데이터라고 판단되면 원래의 단어 나열 상태를 그대로 두거나 줄바꿈만 최소화하십시오. 본문 단락의 복원에만 집중합니다.
4. [출력 제한]: 반드시 JSON 형식으로만 응답해야 합니다. "text" 필드에는 교정된 텍스트를, "reason" 필드에는 복원 사유를 간략히 적어주세요. 마크다운(` ``` `)을 포함하지 마십시오.
</Rules>

<Examples>
# 예시 1 (일반 문장 복원)
[이전 문맥]: 인공지능 기술의 발전에 따라
[이후 문맥]: 많은 기업들이 도입을 서두르고 있다.
[복원 대상]: 다양한 산
업 분야에서 활용도가 높아지고 있
으며,
-> [출력]: 다양한 산업 분야에서 활용도가 높아지고 있으며,

# 예시 2 (표/그림 데이터 포함 시 - 억지로 문장화하지 않음)
[이전 문맥]: 2023년 매출 실적은 아래와 같다.
[이후 문맥]: 위 실적을 바탕으로 내년도 목표를 수립한다.
[복원 대상]: 구분 매출액(억원) 영업이익 
1분기 150 
20
-> [출력]: {"text": "구분 매출액(억원) 영업이익 1분기 150 20", "reason": "표 데이터이므로 원문 보존"}
</Examples>
"""

    user_prompt = f"""[이전 문맥]: {before}
[이후 문맥]: {after}

[복원 대상]: {target}
"""

    active_model = get_active_lmstudio_model()
    data = {
        "model": active_model,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt}
        ],
        "temperature": 0.1,
        "max_tokens": 8096
    }

    try:
        req = urllib.request.Request(url, data=json.dumps(data).encode('utf-8'), headers={'Content-Type': 'application/json'})
        with urllib.request.urlopen(req, timeout=300) as response:
            result = json.loads(response.read().decode('utf-8'))
            choice = result['choices'][0]
            text = choice['message'].get('content', '').strip()
            reasoning = choice['message'].get('reasoning_content', choice['message'].get('reasoning', '')).strip()
            
            finish_reason = choice.get('finish_reason', 'unknown')
            usage = result.get('usage', {})
            prompt_tokens = usage.get('prompt_tokens', 0)
            completion_tokens = usage.get('completion_tokens', 0)
            
            if not text:
                if reasoning:
                    text = reasoning
                else:
                    debug_msg = f"[빈 응답 (Empty Response)] LLM이 빈 텍스트를 반환했습니다. (Finish: {finish_reason}, Prompt: {prompt_tokens}, Completion: {completion_tokens})"
                    if completion_tokens == 0 and prompt_tokens > 0:
                        debug_msg += "\n\n[VRAM 초과 원인]: 문맥 길이 24k를 지원하더라도, 4개 동시 요청 등으로 인해 물리적 VRAM(KV Cache)이 부족하여 llama.cpp 백그라운드 엔진이 생성을 강제 취소(Abort)했습니다. (OOM 방지를 위해 MAX_CONCURRENT를 1~2로 낮추세요)"
                    elif finish_reason == 'stop':
                        debug_msg += "\n\n[생성 조기종료]: 모델이 입력 구조를 이해하지 못하고 스스로 텍스트 생성을 즉시 포기했습니다. (더 높은 성능의 모델 권장)"
                    elif finish_reason in ('length', 'max_tokens'):
                        debug_msg += "\n\n[출력 길이 초과]: max_tokens 한도에 도달했습니다."
                    return {"text": "", "error_detail": debug_msg}

            # Clean up potential output prefixes if the LLM ignores rules
            if text.startswith("-> [출력]: "):
                text = text[len("-> [출력]: "):]
            return {"text": text, "error_detail": None}
    except Exception as e:
        import traceback
        err_msg = str(e).lower()
        if "timeout" in err_msg or "timed out" in err_msg:
            return {"error": "[응답 시간 초과 (Timeout)] LLM 서버 응답이 지연되었습니다.", "trace": traceback.format_exc()}
        elif "connection refused" in err_msg or "연결 거부" in err_msg:
            return {"error": "[서버 연결 거부 (Connection Refused)] LLM 서버에 접속할 수 없습니다.", "trace": traceback.format_exc()}
        elif "json" in err_msg or "decode" in err_msg:
            return {"error": "[API 응답 형식 오류 (Format Error)] JSON 파싱에 실패했습니다.", "trace": traceback.format_exc()}
        elif "token" in err_msg or "context length" in err_msg:
            return {"error": "[토큰 한도 초과 (Token Limit)] 입력 텍스트가 모델 허용량을 초과했습니다.", "trace": traceback.format_exc()}
        elif "http error 5" in err_msg or "500" in err_msg:
            return {"error": "[모델 내부 오류 (500 Server Error)] LLM 서버 내부 프로세스에서 충돌이 발생했습니다.", "trace": traceback.format_exc()}
        else:
            return {"error": f"[알 수 없는 에러 (Unknown Error)] {str(e)}", "trace": traceback.format_exc()}

def validate_llm_output(original, ref_text, error_detail=None):
    if not ref_text:
        return False, error_detail if error_detail else "[빈 응답 (Empty Response)] LLM이 빈 텍스트를 반환했습니다."
        
    def norm(s):
        return re.sub(r'[\s\-\u00ad]', '', s)
        
    o, r = norm(original), norm(ref_text)
    
    if o == r:
        return True, "검증 통과 (완전 일치)"
        
    if abs(len(r) - len(o)) > max(3, len(o) * 0.02):
        return False, f"[길이 편차 초과 (Hallucination 의심)] 원본({len(original)}자) 대비 교정문({len(ref_text)}자)의 길이가 비정상적으로 변경되었습니다."
        
    for num in re.findall(r'\d+(?:[.-]\d+)*', original):
        if num not in ref_text:
            return False, f"[주요 숫자 누락 (Number Missing)] 원문의 주요 숫자 데이터({num})가 유실되었습니다."
            
    for acr in set(a for a in re.findall(r'[A-Za-z0-9-]*[A-Z][A-Za-z0-9-]*', original) if len(a) >= 2):
        if acr not in ref_text:
            return False, f"[영단어/약어 누락 (Word Missing)] 원문의 주요 단어({acr})가 유실되었습니다."
            
    return True, "검증 통과 (오탈자 및 공백 보정 완료)"

NUM_STYLES = [
    (r'^(제\s*\d+\s*[장절조항])(?=[\s.]|$)', 'korean_chapter', lambda m: 1),
    (r'^(\d+(?:\.\d+)+)[.)\]]?(?=\s|$)',      'decimal',        lambda m: len(re.findall(r'\.', m.group(1))) + 1),
    (r'^(\d+)[.)\]]?(?=\s|$)',                 'decimal',        lambda m: 1),
    (r'^([ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]+|[IVX]{1,4})[.)](?=\s|$)', 'roman',    lambda m: 1),
    (r'^([가나다라마바사아자차카타파하])[.)](?=\s|$)',  'hangul',   lambda m: 2),
    (r'^([A-Z])[.)](?=\s|$)',                 'alpha',          lambda m: 2),
    (r'^(\(\d+\))(?=\s|$)',                   'paren',          lambda m: 3),
    (r'^([①-⑳])(?=\s|$)',                     'circled',        lambda m: 4),
]

def parse_numbering(text):
    text = text.strip()
    for pattern, style, depth_fn in NUM_STYLES:
        m = re.match(pattern, text)
        if m:
            return {"number": m.group(1), "depth": depth_fn(m), "style": style}
    return {"number": None, "depth": 0, "style": None}

BULLET_PREFIX_REGEX = re.compile(
    r'^\s*([-•*○◎◆◇□■△▲▽▼·∙▪▫–—―]|(?:[①-⑳]))(?:\s+|$)'
)

HEADING_PREFIX_REGEX = re.compile(
    r'^\s*(?:제\s*\d+\s*[장절조항]|\d+(?:\.\d+)*[.)\]]?|\([0-9a-zA-Z가-힣]+\)|[A-Za-z가-힣][.)]|[IVXivx]+[.)])(?:\s+|$)'
)

# Inline heading + bullet: e.g. "6.     Fuel Transfer Rate and Pressure control - The vessel's..."
INLINE_HEADING_BULLET_REGEX = re.compile(
    r'^(\s*(?:제\s*\d+\s*[장절조항]|\d+(?:\.\d+)*[.)\]]?|\([0-9a-zA-Z가-힣]+\)|[A-Za-z가-힣][.)]|[IVXivx]+[.)])\s+[^\n\r-]+?)\s+([-•*–—―]\s+.+)$'
)

# Column-separated heading with multi-space/tab: e.g. "1.       TONNAGE AND HULL DESIGN" or "1.1\t\tPrincipal Particulars"
INDEX_HEADING_REGEX = re.compile(
    r'^\s*(?P<num>(?:제\s*\d+\s*[장절조항]|\d+(?:\.\d+)*|[A-Z]|[IVXivx]+|\([0-9a-zA-Z가-힣]+\))[.)\]]?)(?:\s{2,}|\t+)(?P<title>[^\n\r]+)$'
)

# Standalone index/number: e.g. "1.", "1.1", "A.", "SECTION 1."
STANDALONE_INDEX_REGEX = re.compile(
    r'^\s*(?:제\s*\d+\s*[장절조항]|\d+(?:\.\d+)*|[A-Z]|[IVXivx]+|\([0-9a-zA-Z가-힣]+\))[.)\]]?\s*$'
)

def merge_index_column_blocks(blocks, page_width, max_gap_y=4.0):
    """
    좌측 열의 순번(예: "1.", "1.1", "A.")과 우측 열의 제목/내용(예: "TONNAGE AND HULL DESIGN")이
    서로 분리된 블록으로 추출된 경우, 동일한 Y축 수평 밴드(수직 오차 4pt 이내 또는 수직 겹침 50% 이상)를 기준으로
    하나의 통합된 제목 블록으로 사전 병합(Pre-merge)합니다.
    """
    if not blocks or len(blocks) < 2:
        return blocks

    text_blocks = []
    other_blocks = []
    for b in blocks:
        if b.get("type") == 0 and "lines" in b:
            text_blocks.append(b)
        else:
            other_blocks.append(b)

    merged = []
    used_indices = set()

    for i, b1 in enumerate(text_blocks):
        if i in used_indices:
            continue

        bbox1 = b1.get("bbox", [0, 0, 0, 0])
        t1 = "".join(s.get("text", "") for l in b1.get("lines", []) for s in l.get("spans", [])).strip()

        # 좌측 마진(페이지 폭의 35% 이내)에 위치하고 단독 순번 형태인지 확인
        is_num = bool(STANDALONE_INDEX_REGEX.match(t1))
        is_left = bbox1[0] <= page_width * 0.35

        if is_num and is_left:
            best_j = None
            min_dist_x = float('inf')

            for j, b2 in enumerate(text_blocks):
                if i == j or j in used_indices:
                    continue
                bbox2 = b2.get("bbox", [0, 0, 0, 0])
                if bbox2[0] < bbox1[0]:
                    continue

                overlap_y = max(0.0, min(bbox1[3], bbox2[3]) - max(bbox1[1], bbox2[1]))
                height1 = max(1.0, bbox1[3] - bbox1[1])
                diff_top_y = abs(bbox1[1] - bbox2[1])

                is_same_band = (diff_top_y <= max_gap_y) or (overlap_y / height1 >= 0.5)

                if is_same_band:
                    dist_x = bbox2[0] - bbox1[2]
                    # 가장 인접한 우측 블록 탐색 (페이지 폭의 50% 이내 거리)
                    if 0 <= dist_x < min_dist_x and dist_x <= page_width * 0.5:
                        min_dist_x = dist_x
                        best_j = j

            if best_j is not None:
                b2 = text_blocks[best_j]
                merged_bbox = [
                    min(bbox1[0], b2["bbox"][0]),
                    min(bbox1[1], b2["bbox"][1]),
                    max(bbox1[2], b2["bbox"][2]),
                    max(bbox1[3], b2["bbox"][3])
                ]
                
                # 순번 span과 우측 텍스트의 첫 번째 라인(span)을 수평 결합 (물리적 텍스트 결합 효과)
                b1_lines = b1.get("lines", [])
                b2_lines = b2.get("lines", [])
                new_lines = []
                
                if b1_lines and b2_lines:
                    # b1의 마지막 라인과 b2의 첫번째 라인을 하나로 합침
                    fused_line = dict(b1_lines[-1])
                    fused_spans = list(fused_line.get("spans", []))
                    
                    # 정규식(INDEX_HEADING_REGEX)이 단 분리를 인식할 수 있도록 인위적으로 3칸 이상의 공백 삽입
                    dummy_span = {
                        "text": "   ", 
                        "size": fused_spans[-1]["size"] if fused_spans else 10.0,
                        "flags": fused_spans[-1]["flags"] if fused_spans else 0,
                        "font": fused_spans[-1]["font"] if fused_spans else ""
                    }
                    fused_spans.append(dummy_span)
                    fused_spans.extend(b2_lines[0].get("spans", []))
                    
                    fused_line["spans"] = fused_spans
                    fused_line["bbox"] = [
                        min(fused_line.get("bbox", [0,0,0,0])[0], b2_lines[0].get("bbox", [0,0,0,0])[0]),
                        min(fused_line.get("bbox", [0,0,0,0])[1], b2_lines[0].get("bbox", [0,0,0,0])[1]),
                        max(fused_line.get("bbox", [0,0,0,0])[2], b2_lines[0].get("bbox", [0,0,0,0])[2]),
                        max(fused_line.get("bbox", [0,0,0,0])[3], b2_lines[0].get("bbox", [0,0,0,0])[3])
                    ]
                    
                    new_lines = b1_lines[:-1] + [fused_line] + b2_lines[1:]
                else:
                    new_lines = list(b1_lines) + list(b2_lines)
                
                new_block = dict(b1)
                new_block["bbox"] = merged_bbox
                new_block["lines"] = new_lines
                new_block["is_index_column_merged"] = True
                
                merged.append(new_block)
                used_indices.add(i)
                used_indices.add(best_j)
                continue

        merged.append(b1)
        used_indices.add(i)

    return merged + other_blocks

def split_inline_bullets(text: str):
    """
    Splits a single line containing multiple bullet items into individual lines
    without relying on variable-width look-behinds (avoids Python re look-behind error).
    e.g. "- First sub-paragraph. - Second sub-paragraph." ->
         ["- First sub-paragraph.", "- Second sub-paragraph."]
    """
    text_s = text.strip()
    if not text_s.startswith(('-', '•', '*', '–', '—', '―')):
        return [text]

    matches = list(re.finditer(r'\s+([-•*–—―]\s+[A-Za-z가-힣0-9\(\"\'\[])', text_s))
    if not matches:
        return [text]

    parts = []
    last_idx = 0
    for m in matches:
        part = text_s[last_idx:m.start()].strip()
        if part:
            parts.append(part)
        last_idx = m.start(1)

    last_part = text_s[last_idx:].strip()
    if last_part:
        parts.append(last_part)

    return parts

def segment_block_lines(b, page_width, profile_body_x0, profile_line_gap, body_font_size):
    """
    Splits a PyMuPDF text block into fine-grained logical segments based on:
    1. Bullet markers ('-', '•', etc.) - ensures sub-paragraphs are separated into independent rows.
    2. Heading numbering ('6.', '6.1', etc.) - keeps headings distinct from subsequent bullet sentences.
    3. Bold font lines vs normal font lines - isolates bold titles/subheadings.
    4. Font size transitions and line gaps.
    5. Inline combinations (heading followed by '-' on the same line).
    """
    raw_lines = b.get("lines", [])
    if not raw_lines:
        return []

    line_units = []
    for l in raw_lines:
        spans = l.get("spans", [])
        if not spans:
            continue

        line_text = ""
        line_chars = 0
        bold_chars = 0
        max_size = 0.0
        font_family = None
        has_bold_span = False

        for s in spans:
            stext = s.get("text", "")
            line_text += stext
            if not stext.strip():
                continue
            n = len(stext.strip())
            line_chars += n
            is_s_bold = bool(
                (s.get("flags", 0) & 16) or 
                ('bold' in s.get("font", "").lower()) or 
                ('black' in s.get("font", "").lower()) or
                ('heavy' in s.get("font", "").lower())
            )
            if is_s_bold:
                bold_chars += n
                has_bold_span = True
            if s.get("size", 0.0) > max_size:
                max_size = s.get("size", 0.0)
                font_family = s.get("font")

        line_text = line_text.strip()
        if not line_text:
            continue

        bold_ratio = round(bold_chars / max(1, line_chars), 2)
        is_bold_line = (bold_ratio >= 0.4) or (has_bold_span and bold_chars >= 4 and bold_chars / max(1, line_chars) >= 0.25)

        # Check 1: Inline heading + bullet (e.g. "6.   Fuel Transfer Rate and Pressure control - The vessel's...")
        hb_match = INLINE_HEADING_BULLET_REGEX.match(line_text)
        if hb_match:
            heading_part = hb_match.group(1).strip()
            bullet_part = hb_match.group(2).strip()

            line_units.append({
                "text": heading_part,
                "bbox": l.get("bbox", [0, 0, 0, 0]),
                "max_size": max_size,
                "font_family": font_family,
                "bold_ratio": bold_ratio,
                "is_bold": is_bold_line,
                "is_bullet": False,
                "is_heading": True,
                "spans": spans
            })

            line_units.append({
                "text": bullet_part,
                "bbox": l.get("bbox", [0, 0, 0, 0]),
                "max_size": body_font_size,
                "font_family": font_family,
                "bold_ratio": 0.0,
                "is_bold": False,
                "is_bullet": True,
                "is_heading": False,
                "spans": spans
            })
            continue

        # Check 2: Column-separated heading (e.g. "1.       TONNAGE AND HULL DESIGN")
        idx_match = INDEX_HEADING_REGEX.match(line_text)
        if idx_match:
            num_part = idx_match.group("num").strip()
            title_part = idx_match.group("title").strip()
            normalized_line = f"{num_part} {title_part}"
            line_units.append({
                "text": normalized_line,
                "raw_text": line_text,
                "bbox": l.get("bbox", [0, 0, 0, 0]),
                "max_size": max_size,
                "font_family": font_family,
                "bold_ratio": bold_ratio,
                "is_bold": is_bold_line,
                "is_bullet": False,
                "is_heading": True,
                "is_index_column_heading": True,
                "spans": spans
            })
            continue

        # Check 3: Inline multiple bullets on one line (e.g. "- First sub-paragraph. - Second sub-paragraph.")
        split_parts = split_inline_bullets(line_text)
        if len(split_parts) > 1:
            for p in split_parts:
                if not p:
                    continue
                p_is_bullet = bool(BULLET_PREFIX_REGEX.match(p))
                line_units.append({
                    "text": p,
                    "bbox": l.get("bbox", [0, 0, 0, 0]),
                    "max_size": max_size,
                    "font_family": font_family,
                    "bold_ratio": bold_ratio,
                    "is_bold": is_bold_line,
                    "is_bullet": p_is_bullet,
                    "is_heading": False,
                    "is_index_column_heading": False,
                    "spans": spans
                })
            continue

        # Check 4: Standard line classification
        is_bullet = bool(BULLET_PREFIX_REGEX.match(line_text))
        is_heading = bool(HEADING_PREFIX_REGEX.match(line_text)) and len(line_text) < 120 and not is_bullet

        line_units.append({
            "text": line_text,
            "bbox": l.get("bbox", [0, 0, 0, 0]),
            "max_size": max_size,
            "font_family": font_family,
            "bold_ratio": bold_ratio,
            "is_bold": is_bold_line,
            "is_bullet": is_bullet,
            "is_heading": is_heading,
            "is_index_column_heading": False,
            "spans": spans
        })

    if not line_units:
        return []

    # Group units into logical segments
    segments = []
    current_segment = []

    def should_start_new_segment(curr_u, prev_u):
        is_visual_diff = (
            (curr_u["is_bold"] != prev_u["is_bold"]) or 
            (abs(curr_u["max_size"] - prev_u["max_size"]) >= 1.0) or 
            ((curr_u["bbox"][1] - prev_u["bbox"][3]) > profile_line_gap * 1.4)
        )

        # 0. Column-separated headings are isolated, but can merge with subsequent identical lines (multi-line title)
        if curr_u.get("is_index_column_heading"):
            return True
        if prev_u.get("is_index_column_heading"):
            return is_visual_diff

        # 1. Any bullet item starts an independent segment
        if curr_u["is_bullet"]:
            return True

        # 2. Heading numbering always starts a new segment
        if curr_u["is_heading"]:
            return True

        # 3. If previous line was a heading, allow merge ONLY IF visually identical (multi-line heading)
        if prev_u["is_heading"]:
            return is_visual_diff

        # 4. Standard visual differences (font size, bold, gap)
        return is_visual_diff

    for u in line_units:
        if not current_segment:
            current_segment.append(u)
        else:
            prev_u = current_segment[-1]
            if should_start_new_segment(u, prev_u):
                segments.append(current_segment)
                current_segment = [u]
            else:
                current_segment.append(u)

    if current_segment:
        segments.append(current_segment)

    sub_blocks = []
    for seg in segments:
        seg_text = " ".join(u["text"] for u in seg)
        seg_bbox = [
            min(u["bbox"][0] for u in seg),
            min(u["bbox"][1] for u in seg),
            max(u["bbox"][2] for u in seg),
            max(u["bbox"][3] for u in seg)
        ]
        seg_max_size = max(u["max_size"] for u in seg)
        seg_font_family = seg[0]["font_family"]
        seg_bold_ratio = max(u["bold_ratio"] for u in seg)
        seg_is_bold = any(u["is_bold"] for u in seg)
        seg_is_bullet = seg[0]["is_bullet"]
        seg_is_heading = seg[0]["is_heading"]
        seg_is_index_heading = any(u.get("is_index_column_heading", False) for u in seg)

        sub_blocks.append({
            "text": seg_text,
            "bbox": seg_bbox,
            "max_size": seg_max_size,
            "font_family": seg_font_family,
            "boldRatio": seg_bold_ratio,
            "is_bold": seg_is_bold,
            "is_bullet": seg_is_bullet,
            "is_heading": seg_is_heading,
            "is_index_column_heading": seg_is_index_heading,
            "lines": [u["text"] for u in seg]
        })

    return sub_blocks

def can_merge_body_blocks(curr_mb, next_mb):
    """
    Prevents body blocks from being merged if:
    - Next block is a bullet item (must be separate row).
    - Current block is a bullet item that completed.
    - Next block is a heading or has bold font or different font size.
    """
    curr_t = curr_mb.get("text", "").strip()
    next_t = next_mb.get("text", "").strip()

    # Never merge if next block starts with bullet
    if BULLET_PREFIX_REGEX.match(next_t):
        return False

    # Never merge if current block is a bullet item and ends with sentence punctuation
    if BULLET_PREFIX_REGEX.match(curr_t):
        if curr_t.endswith(('.', '!', '?', ';', ':')):
            return False

    # Never merge if next block is a heading
    if parse_numbering(next_t)["depth"] > 0 or HEADING_PREFIX_REGEX.match(next_t):
        return False

    # Never merge if next block is bold or has different font size
    if next_mb.get("is_bold", False) or next_mb.get("boldRatio", 0) >= 0.4:
        return False

    if abs(next_mb.get("max_size", 0) - curr_mb.get("max_size", 0)) >= 1.0:
        return False

    return True



import time

class Reporter:
    PHASE_ORDER = ["init", "layer", "profile", "pages", "llm", "finalize"]

    def __init__(self, total_pages, file_name, parser_version="2.0"):
        self.total_pages = total_pages
        self.file_name = file_name
        self.parser_version = parser_version
        self.exclusions_map = {}
        self.last_progress = 0.0
        self.ledger = {
            "raw": 0,
            "body": 0,
            "table": 0,
            "header_footer": 0,
            "page_number": 0,
            "caption": 0,
            "unknown": 0
        }
        self.counters = {
            "chapter": 0, "section": 0, "subsection": 0,
            "table": 0, "image": 0, "ai": 0,
            "header": 0, "footer": 0, "pageno": 0, "unknown": 0
        }
        
        self.phase_weights = {
            "init": 0.05,
            "layer": 0.05,
            "profile": 0.10,
            "pages": 0.40,
            "llm": 0.35,
            "finalize": 0.05
        }
        self.current_phase = "init"
        self.phase_progress_base = 0.0
        self.last_tick_time = 0
        
        self._emit({"type": "run.start", "file_name": file_name, "total_pages": total_pages, "parser_version": parser_version})

    def _emit(self, data):
        if 'progress' in data:
            self.last_progress = max(self.last_progress, float(data['progress']))
        data['progress'] = round(self.last_progress, 4)
        if 'message' not in data:
            data['message'] = ""
        print(json.dumps(data, ensure_ascii=False), file=sys.stderr, flush=True)

    def _base_of(self, phase_id):
        if phase_id not in self.PHASE_ORDER:
            return self.phase_progress_base
        idx = self.PHASE_ORDER.index(phase_id)
        return sum(self.phase_weights.get(k, 0) for k in self.PHASE_ORDER[:idx])
        
    def phase_start(self, phase_id, title):
        self.current_phase = phase_id
        base = self._base_of(phase_id)
        self.phase_progress_base = base
        self._emit({"type": "phase.start", "phase": phase_id, "title": title, "progress": base, "message": f"[{title}] 시작..."})

    def phase_end(self, phase_id, summary=""):
        base = self.phase_progress_base + self.phase_weights.get(phase_id, 0.0)
        self._emit({"type": "phase.end", "phase": phase_id, "summary": summary, "progress": base, "message": f"[{phase_id}] 완료 ({summary})" if summary else f"[{phase_id}] 완료"})
        
    def profile_emit(self, body_font, body_conf, x0, line_gap, **kwargs):
        data = {
            "type": "profile_stats",
            "body_font": body_font,
            "bodyFontSize": body_font,
            "body_conf": body_conf,
            "bodyFontConfidence": body_conf,
            "x0": x0,
            "line_gap": line_gap,
            "lineGap": line_gap,
            "sampleRange": kwargs.get("sample_range", f"1~{min(self.total_pages, 10)}p"),
            "avgChapterFont": kwargs.get("avg_chapter_font", str(round(body_font * 1.4, 1))),
            "avgSectionFont": kwargs.get("avg_section_font", str(round(body_font * 1.2, 1))),
            "avgSubsectionFont": kwargs.get("avg_subsection_font", str(round(body_font * 1.1, 1))),
            "message": f"문서 프로파일링 완료 (본문 표준 폰트: {body_font}pt, 기준 X0: {x0}pt, 행간: {line_gap}pt)"
        }
        data.update(kwargs)
        self._emit(data)

    def tick(self, done, total=None, message="", force=False):
        now = time.time()
        # throttle to ~8Hz unless force
        if not force and now - self.last_tick_time < 0.125:
            return
        self.last_tick_time = now
        
        if total is None or total == 0:
            ratio = done
        else:
            ratio = done / total
            
        w = self.phase_weights.get(self.current_phase, 0.1)
        p = self.phase_progress_base + (ratio * w)
        self._emit({"type": "tick", "phase": self.current_phase, "done": done, "total": total, "progress": p, "message": message})
        
    def reweight(self, **kwargs):
        for k, v in kwargs.items():
            if k in self.phase_weights:
                delta = self.phase_weights[k] - v
                self.phase_weights[k] = v
                self.phase_weights["finalize"] = max(0.01, round(self.phase_weights["finalize"] + delta, 4))
                
    def ledger_add(self, **kwargs):
        for k, v in kwargs.items():
            if k in self.ledger:
                self.ledger[k] += v
                
    def ledger_emit(self):
        extracted = self.ledger["body"] + self.ledger["table"] + self.ledger["caption"]
        excluded  = self.ledger["header_footer"] + self.ledger["page_number"]
        unaccounted = self.ledger["raw"] - extracted - excluded
        self.ledger["unknown"] = unaccounted
        denom = self.ledger["raw"] - excluded
        self._emit({
            "type": "ledger", 
            "data": dict(self.ledger),
            "raw": self.ledger["raw"],
            "extracted": extracted,
            "excluded": excluded,
            "unaccounted": unaccounted,
            "denominator": denom,
            "matchRate": round(extracted / denom * 100, 2) if denom > 0 else 100.0,
            "balanced": unaccounted == 0
        })
        
    def counters_emit(self):
        self._emit({"type": "counter", "data": dict(self.counters)})
        
    def exclusion(self, category, text, chars, zone, page):
        key = f"{category}::{text}"
        e = self.exclusions_map.get(key)
        if e is None:
            e = {"category": category, "text": text, "zone": zone,
                 "count": 0, "chars": 0, "firstPage": page, "lastPage": page}
            self.exclusions_map[key] = e
        e["count"] += 1
        e["chars"] += chars
        e["lastPage"] = page
        
    def exclusions_emit(self):
        items = sorted(self.exclusions_map.values(), key=lambda x: -x["chars"])
        self._emit({"type": "exclusion.list", "exclusions": items})
        
    def decision_heading(self, text, category, score, why, page, source="rule"):
        key = category.lower()
        if key in self.counters:
            self.counters[key] += 1
        self._emit({"type": "decision", "action": "heading", "text": text, "category": category, "score": score, "why": why, "page": page, "source": source})
        
    def decision_merge(self, before_text, after_text, by, page):
        self._emit({"type": "decision", "action": "merge", "before": before_text, "after": after_text, "by": by, "page": page})
        
    def decision_table(self, page, before_shape, after_shape, removed_cols, reason):
        self._emit({"type": "decision", "action": "table", "page": page, "before_shape": before_shape, "after_shape": after_shape, "removed_cols": removed_cols, "reason": reason})
        
    def notice(self, level, code, message, page=None):
        self._emit({"type": "notice", "level": level, "code": code, "message": message, "page": page})
        
    def run_end(self, summary=""):
        self.ledger_emit()
        self.exclusions_emit()
        
        if isinstance(summary, str):
            # 문자열 요약을 객체로
            summary_obj = {
                "text": summary,
                "matchRate": round((self.ledger["body"] + self.ledger["table"] + self.ledger["caption"]) / max(1, self.ledger["raw"] - self.ledger["header_footer"] - self.ledger["page_number"]) * 100, 2),
                "unaccounted": self.ledger["unknown"]
            }
        else:
            summary_obj = summary
            
        self._emit({"type": "run.end", "summary": summary_obj, "progress": 1.0, "message": summary_obj.get("text", "")})

class NullReporter:
    def __getattr__(self, _):
        return lambda *a, **k: None

def emit_progress(progress, message):
    print(json.dumps({"progress": progress, "message": message}, ensure_ascii=False), file=sys.stderr)
    sys.stderr.flush()




def is_sibling_or_child(prev_num, curr_num):
    if not prev_num or not curr_num: return False
    p = [int(x) for x in re.findall(r'\d+', prev_num)]
    c = [int(x) for x in re.findall(r'\d+', curr_num)]
    if not p or not c: return False
    if len(c) == len(p) + 1 and c[:len(p)] == p:
        return True
    if len(c) == len(p) and c[:-1] == p[:-1] and c[-1] == p[-1] + 1:
        return True
    if len(c) < len(p) and c[-1] == p[len(c)-1] + 1:
        return True
    return False

def _gap_in_sequence(prev_num, curr_num):
    def to_nums(s):
        return [int(x) for x in re.findall(r'\d+', str(s))]
    p = to_nums(prev_num)
    c = to_nums(curr_num)
    if not p or not c:
        return 1
    if len(c) == len(p) and c[:-1] == p[:-1]:
        return max(1, c[-1] - p[-1])
    if len(c) < len(p) and len(c) > 0:
        return max(1, c[-1] - p[len(c)-1])
    return 1

def validate_hierarchy(rows, rep):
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

def rebuild_hierarchy(rows):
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
        
    # 2. Merge cross-page paragraphs
    rows = merge_cross_page_paragraphs(rows)
    
    # 3. Link Captions
    # We look for TABLE and IMAGE and link the nearest TABLE_CAPTION and FIGURE_CAPTION on the same page
    tables = [r for r in rows if r["category"] == "TABLE"]
    images = [r for r in rows if r["category"] == "IMAGE"]
    
    for r in rows:
        if r["category"] == "TABLE_CAPTION":
            # find closest table on same page
            page = r["page"]
            cands = [t for t in tables if t["page"] == page and "caption" not in t]
            if cands:
                def dist(t):
                    d = t["bbox"][1] - r["bbox"][3]  # Table top - caption bottom
                    return d if d >= 0 else abs(d) * 3
                closest = min(cands, key=dist)
                closest["caption"] = r["text"]
                if closest.get("text", "").startswith("표 (Page"):
                    closest["text"] = f"표: {r['text']}"
        elif r["category"] == "FIGURE_CAPTION":
            page = r["page"]
            cands = [t for t in images if t["page"] == page and "caption" not in t]
            if cands:
                def dist(t):
                    d = r["bbox"][1] - t["bbox"][3]  # Caption top - image bottom
                    return d if d >= 0 else abs(d) * 3
                closest = min(cands, key=dist)
                closest["caption"] = r["text"]

    return rows

def merge_cross_page_paragraphs(rows):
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

def extract_pdf(pdf_path, workspace_path=None, start_page=1, margin_top=0.0, margin_bottom=0.0,
                title_start=0, title_end=0, toc_start=0, toc_end=0, main_start=0, main_end=0, report=True, max_concurrent=4, max_chunk_size=0):
    started_at = datetime.now(timezone.utc).isoformat()
    try:
        import fitz  # PyMuPDF
    except ImportError:
        return {"status": "error", "message": "PyMuPDF 라이브러리가 설치되지 않았습니다. 'pip install PyMuPDF'를 실행해주세요."}

    doc = fitz.open(pdf_path)
    total_pages = len(doc)
    
    rep = Reporter(total_pages=total_pages, file_name=os.path.basename(pdf_path), parser_version="2.0") if report else NullReporter()
    
    
    
    # [Step 1] Text Layer Check / OCR Exemption
    rep.phase_start("layer", "텍스트 레이어 검증")
    total_text_len = 0
    sample_pages = min(total_pages, 10)
    for i in range(sample_pages):
        total_text_len += len(doc[i].get_text("text").strip())
        
    avg_text_len = total_text_len / sample_pages if sample_pages > 0 else 0
    if avg_text_len < 30:  # Threshold for image-only/scanned PDF (adjusted to 30 to be safe)
        doc.close()
        return {
            "schemaVersion": "2.0",
            "document": {
                "fileName": os.path.basename(pdf_path),
                "pageCount": total_pages,
                "ocr": True
            },
            "status": "error",
            "errorCode": "TEXT_LAYER_NOT_FOUND",
            "message": f"문서의 텍스트가 거의 없습니다 (페이지당 평균 {avg_text_len:.1f}자). 이 파일은 스캔본(OCR 필요)이거나 이미지만 포함된 PDF일 가능성이 높습니다. 현재 버전에서는 처리할 수 없습니다."
        }

    # [Step 2] 통계 기반 프로파일링 (Font & Header/Footer)
    rep.phase_end("layer", "검증 완료")
    rep.phase_start("profile", "문서 프로파일링")
    
    font_counts = {}
    header_footer_candidates = {}
    x0_counts = {}
    line_gaps = []
    
    seen_xrefs = set()
    for i in range(total_pages):
        try:
            page = doc[i]
            page_height = page.rect.height
        
            blocks = page.get_text("dict").get("blocks", [])
            for b in blocks:
                if b.get("type") == 0:  # Text block
                    for l in b.get("lines", []):
                        for s in l.get("spans", []):
                            text = s.get("text", "").strip()
                            if not text: continue
                            size = round(s.get("size", 0.0), 1)
                            font_counts[size] = font_counts.get(size, 0) + len(text)
                    
                    # Block 단위 Header/Footer 탐지 (BUG-3 수정)
                    bbox = b.get("bbox", [0,0,0,0])
                    y_center = (bbox[1] + bbox[3]) / 2
                    if y_center < page_height * 0.1 or y_center > page_height * 0.9:
                        btext = " ".join("".join(s.get("text", "") for s in l.get("spans", [])).strip() for l in b.get("lines", [])).strip()
                        if btext and not re.match(r'^[\d\s\-\/]+$', btext):
                            key = re.sub(r'\d+', '#', btext)
                            header_footer_candidates[key] = header_footer_candidates.get(key, 0) + 1
                    else:
                        btext_len = sum(len(s.get("text","")) for l in b.get("lines",[]) for s in l.get("spans",[]))
                        if btext_len >= 40:
                            x0 = round(bbox[0])
                            x0_counts[x0] = x0_counts.get(x0, 0) + 1

                        lines = b.get("lines", [])
                        for k in range(len(lines) - 1):
                            gap = lines[k+1]["bbox"][1] - lines[k]["bbox"][3]
                            if 0 < gap < 40:
                                line_gaps.append(gap)
                                
        except Exception as e:
            import traceback
            rep.notice('error', 'PAGE_ERROR', f'Page {i+1} failed: {str(e)}\n{traceback.format_exc()}', page=i+1)
            continue
    # Determine Body Font Size
    body_font_size = 10.0
    if font_counts:
        # Sort by character count to find the most used font size
        body_font_size = max(font_counts.items(), key=lambda x: x[1])[0]

    profile_body_x0 = (
        max(x0_counts.items(), key=lambda kv: kv[1])[0] if x0_counts else 0.0
    )
    
    line_gaps.sort()
    profile_line_gap = line_gaps[len(line_gaps)//2] if line_gaps else body_font_size * 0.35

    total_font_chars = sum(font_counts.values())
    body_font_confidence = round(font_counts[body_font_size] / total_font_chars, 2) if total_font_chars else 0.0
    
    rep.notice("info", "FONT_BODY", f"본문 폰트 {body_font_size}pt 확정 (전체 문자의 {body_font_confidence*100:.0f}%)")
    rep.notice("info", "LAYOUT_PROFILE", f"본문 좌측 기준선 {profile_body_x0:.1f}pt · 행간 중앙값 {profile_line_gap:.1f}pt")

    # Repeated Header/Footer threshold (> 20% of pages, max 5)
    hf_threshold = max(3, int(total_pages * 0.6))
    repeated_hf = set()
    for text, count in header_footer_candidates.items():
        if count >= hf_threshold:
            repeated_hf.add(text)
            rep.notice("info", "HF_DETECTED", f'반복 머리말 확정 - "{text}" {count}/{total_pages}p ({count/total_pages*100:.1f}%)')
        else:
            rep.notice("info", "HF_KEPT", f'"{text}" 상단 {count}회 - 임계값 {hf_threshold} 미달, 본문으로 유지')
    
    rep.phase_end("profile", f"본문 {body_font_size}pt, 머리말/꼬리말 {len(repeated_hf)}종")
    rep.profile_emit(body_font_size, body_font_confidence, profile_body_x0, profile_line_gap, sample_range=f"1~{sample_pages}p")
    rep.phase_start("pages", "페이지 단위 분석")

    rows = []
    
    # Hierarchy tracking
    hierarchy_stack = []
    hierarchy = "ROOT"
    last_confirmed_heading = ""
    
    seq = 1
    stats = {
        "rule_parsed_blocks": 0, 
        "llm_refined_blocks": 0, 
        "tables_found": 0, 
        "images_found": 0,
        "total_raw_chars": 0,
        "total_extracted_chars": 0,
        "intentionally_removed_chars": 0
    }
    
    # Calculate limits for each page
    
    for i in range(total_pages):
        try:
            current_p = i + 1
            rep.tick(current_p, total_pages, f"페이지 {current_p}/{total_pages} 분석 중")
            if current_p % 20 == 0:
                rep.ledger_emit()
                rep.counters_emit()
        
            is_title = (title_start > 0 and title_start <= current_p and (title_end == 0 or current_p <= title_end))
            is_toc = (toc_start > 0 and toc_start <= current_p and (toc_end == 0 or current_p <= toc_end))
            is_main = (main_start > 0 and main_start <= current_p and (main_end == 0 or current_p <= main_end))

            # Backward compatibility with start_page
            if main_start == 0 and toc_start == 0 and title_start == 0:
                if current_p < start_page:
                    continue
                if max_chunk_size > 0 and current_p >= start_page + max_chunk_size:
                    break
                is_main = True
            
            if is_title:
                progress = 0.05 + 0.90 * ((current_p) / total_pages)
            
                continue
            
            if not is_main and not is_toc:
                continue
            
            page = doc[i]
            page_height = page.rect.height
            y0_limit = page_height * float(margin_top)
            y1_limit = page_height * (1.0 - float(margin_bottom))
        
            _done = sum(1 for p in range(i + 1) if p >= start_page - 1)
            progress = 0.05 + 0.90 * (_done / max(1, total_pages - start_page + 1))
        
        
            # 원본 텍스트 추출 (정합성 비교용)
            raw_text = page.get_text("text")
            raw_chars = len(re.sub(r'\s', '', raw_text))
            stats["total_raw_chars"] += raw_chars
            rep.ledger_add(raw=raw_chars)
        
            # [Phase 4] Hybrid PDF / Scanned Page Detection
            if raw_chars < 30:
                rows.append({
                    "id": f"row_{seq}",
                    "seq": seq,
                    "hierarchy": hierarchy,
                    "category": "NO_TEXT_LAYER",
                    "text": f"텍스트 레이어가 없습니다 (스캔본 의심) - Page {i+1}",
                    "contentType": "text",
                    "bbox": [0,0,0,0],
                    "confidence": 0.0,
                    "status": "unsupported",
                    "reason": "NO_TEXT_LAYER",
                    "page": i + 1
                })
                seq += 1
                # We can still extract images for this page, but there's no text blocks
                # But let's let the rest of the loop run to extract images
        
            # 1. 텍스트 및 레이아웃 블록 추출
        
            blocks = page.get_text("dict")["blocks"]
        
            # 2. 페이지 내 표(Table) 찾기
            tables = []
            try:
                if hasattr(page, 'find_tables'):
                    tabs = page.find_tables()
                    if tabs and tabs.tables:
                        for t in tabs.tables:
                            center_y = (t.bbox[1] + t.bbox[3]) / 2
                            if center_y >= y0_limit and center_y <= y1_limit:
                                stats["tables_found"] += 1
                                extracted_data = t.extract()
                                if extracted_data and len(extracted_data) > 0:
                                    # Remove completely empty columns
                                    try:
                                        # Ensure all rows have same length
                                        max_cols = max(len(row) for row in extracted_data)
                                        normalized_data = [row + [None]*(max_cols - len(row)) for row in extracted_data]
                                    
                                        cols = list(map(list, zip(*normalized_data)))
                                        valid_cols = []
                                        for col in cols:
                                            if any(cell is not None and str(cell).strip() != '' for cell in col):
                                                valid_cols.append(col)
                                    
                                        if valid_cols:
                                            cleaned_data = list(map(list, zip(*valid_cols)))
                                            if len(valid_cols) < len(cols):
                                                rep.decision_table(
                                                    page=i+1, 
                                                    before_shape=f"{len(normalized_data)}x{len(cols)}",
                                                    after_shape=f"{len(cleaned_data)}x{len(valid_cols)}",
                                                    removed_cols=len(cols) - len(valid_cols),
                                                    reason="유령 열(Empty Column) 제거"
                                                )
                                        else:
                                            cleaned_data = extracted_data
                                    except Exception as e:
                                        cleaned_data = extracted_data
                                else:
                                    cleaned_data = extracted_data

                                tables.append({
                                    "bbox": t.bbox,
                                    "data": cleaned_data
                                })
                                for row_cells in (cleaned_data or []):
                                    for cell in row_cells:
                                        if cell:
                                            cell_len = len(re.sub(r'\s', '', str(cell)))
                                            stats["total_extracted_chars"] += cell_len
                                            rep.ledger_add(table=cell_len)
            except Exception as e:
                stats["table_extract_errors"] = stats.get("table_extract_errors", 0) + 1
                rep.notice("warn", "TABLE_EXTRACT_ERR", f"표 추출 실패(p{i+1})", i+1) # ignore table extraction error if old version of pymupdf
            
            # Filter out text blocks that are inside any table
            filtered_blocks = []
            for b in blocks:
                bbox = b.get("bbox", [0, 0, 0, 0])
                center_x = (bbox[0] + bbox[2]) / 2
                center_y = (bbox[1] + bbox[3]) / 2
            
                in_table = False
                for t in tables:
                    t_bbox = t["bbox"]
                    if t_bbox[0] <= center_x <= t_bbox[2] and t_bbox[1] <= center_y <= t_bbox[3]:
                        in_table = True
                        break
                if not in_table:
                    filtered_blocks.append(b)
            blocks = filtered_blocks

            # 3. 페이지 내 이미지(Image) 찾기
            images = []
            try:
                img_list = page.get_images(full=True)
                for img_index, img in enumerate(img_list):
                    xref = img[0]
                    if xref in seen_xrefs:
                        continue
                    seen_xrefs.add(xref)
                
                    base_image = doc.extract_image(xref)
                
                    # [Phase 4] Min-size Filter
                    if base_image.get("width", 0) < 40 or base_image.get("height", 0) < 40:
                        continue
                    
                    image_bytes = base_image["image"]
                    image_ext = base_image["ext"]
                
                    # 이미지 Bbox 찾기 (대략적)
                    image_rects = page.get_image_rects(xref)
                    if image_rects:
                        center_y = (image_rects[0][1] + image_rects[0][3]) / 2
                        if center_y < y0_limit or center_y > y1_limit:
                            continue
                        stats["images_found"] += 1
                        # Save image if workspace_path is provided
                        asset_path = None
                        if workspace_path:
                            pdf_basename = os.path.splitext(os.path.basename(pdf_path))[0]
                            # PDF 파일별로 별도의 폴더 생성 (예: .assets/images/문서제목)
                            assets_dir = os.path.join(workspace_path, ".assets", "images", pdf_basename)
                            os.makedirs(assets_dir, exist_ok=True)
                            filename = f"img_p{i+1}_{img_index+1}.{image_ext}"
                            full_path = os.path.join(assets_dir, filename)
                            with open(full_path, "wb") as f:
                                f.write(image_bytes)
                            asset_path = f".assets/images/{pdf_basename}/{filename}"
                    
                        r_img = image_rects[0]
                        images.append({
                            "bbox": [round(r_img.x0, 2), round(r_img.y0, 2), round(r_img.x1, 2), round(r_img.y1, 2)],
                            "asset_path": asset_path
                        })
            except Exception as e:
                stats["image_extract_errors"] = stats.get("image_extract_errors", 0) + 1
                rep.notice("warn", "IMAGE_EXTRACT_ERR", f"이미지 추출 실패(p{i+1})", page=i+1)

            # [Phase 2] Column Detection Optimization (X-클러스터링)
            page_width = page.rect.width
            blocks = sorted(blocks, key=lambda b: b.get("bbox", [0,0,0,0])[1])
        
            def detect_dynamic_layout(blocks, page_width, page_height):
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

            # 열 구분형 순번과 제목 사전 병합 (Horizontal Y-Band Pre-merge)
            blocks = merge_index_column_blocks(blocks, page_width)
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

            # Buffer for logical lines to handle missing 1-2 lines between blocks
            merged_blocks = []

            for b in blocks:
                bbox = b.get("bbox", [0, 0, 0, 0])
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
            
                sub_blocks = segment_block_lines(b, page_width, profile_body_x0, profile_line_gap, body_font_size)
                if not sub_blocks:
                    continue

                for sub_b in sub_blocks:
                    block_text = sub_b["text"].strip()
                    if not block_text:
                        continue

                    bbox = sub_b["bbox"]
                    y_center_block = (bbox[1] + bbox[3]) / 2

                    # [Step 2] Header/Footer & Page Number filtering
                    block_text_normalized = re.sub(r'\d+', '#', block_text)
                    if block_text_normalized in repeated_hf and (y_center_block < page_height * 0.1 or y_center_block > page_height * 0.9):
                        n_removed = len(re.sub(r'\s', '', block_text))
                        stats["intentionally_removed_chars"] += n_removed
                        rep.ledger_add(header_footer=n_removed)
                        rep.counters["header"] += 1
                        rep.exclusion("HEADER", block_text[:40], chars=n_removed, zone="상/하단 10%", page=i+1)
                        continue

                    if (y_center_block < page_height * 0.1 or y_center_block > page_height * 0.9):
                        if re.match(r'^(?:-?\s*\d+\s*-?|Page\s*\d+(?:\s*of\s*\d+)?|\d+\s*\/\s*\d+)$', block_text, re.IGNORECASE):
                            n_removed = len(re.sub(r'\s', '', block_text))
                            stats["intentionally_removed_chars"] += n_removed
                            rep.ledger_add(page_number=n_removed)
                            rep.counters["pageno"] += 1
                            rep.exclusion("PAGENO", block_text[:20], chars=n_removed, zone="상/하단 10%", page=i+1)
                            continue

                    max_size = sub_b["max_size"]
                    font_family = sub_b["font_family"]
                    boldRatio = sub_b["boldRatio"]
                    is_bold = sub_b["is_bold"]
                    is_bullet = sub_b["is_bullet"]
                    is_heading_cand = sub_b["is_heading"]
                    physical_lines = sub_b["lines"]

                    relative_size = round(max_size / body_font_size, 2) if body_font_size > 0 else 1.0

                    # [Step 3] Numbering Parsing & Scoring
                    number_info = parse_numbering(block_text)
                    number_str = number_info["number"]
                    number_depth = number_info["depth"]

                    heading_score = 0.0
                    why = []

                    if is_bullet:
                        category = "BODY"
                        heading_score = 0.0
                    else:
                        # Font Score
                        if relative_size >= 1.3:
                            heading_score += 0.25; why.append({"f": "큰 폰트", "w": 0.25})
                        elif relative_size >= 1.15:
                            heading_score += 0.18; why.append({"f": "약간 큰 폰트", "w": 0.18})
                        elif relative_size > 1.0:
                            heading_score += 0.08; why.append({"f": "미세 큰 폰트", "w": 0.08})

                        # Bold Score - give strong weight to bold lines (subheadings/titles)
                        if is_bold or boldRatio >= 0.4:
                            heading_score += 0.30; why.append({"f": "굵기", "w": 0.30})
                        elif boldRatio > 0.0:
                            v = round(0.15 * boldRatio, 2)
                            heading_score += v; why.append({"f": "굵기", "w": v})

                        # Numbering Score
                        if number_depth > 0:
                            heading_score += 0.35; why.append({"f": "번호", "w": 0.35})
                        if number_info["style"] in ("decimal", "korean_chapter"):
                            heading_score += 0.05; why.append({"f": "번호형식", "w": 0.05})

                        # Index Column Heading check (e.g. "1.       TONNAGE AND HULL DESIGN")
                        is_index_heading = sub_b.get("is_index_column_heading", False) or bool(INDEX_HEADING_REGEX.match(block_text))
                        is_all_caps = False
                        if is_index_heading:
                            m_idx = INDEX_HEADING_REGEX.match(block_text)
                            if m_idx:
                                block_text = f"{m_idx.group('num').strip()} {m_idx.group('title').strip()}"
                                number_info = parse_numbering(block_text)
                                number_str = number_info["number"]
                                number_depth = number_info["depth"]

                            title_clean = block_text.split(" ", 1)[1] if " " in block_text else block_text
                            is_all_caps = title_clean.isupper() and len(title_clean) > 2
                            heading_score += 0.35
                            why.append({"f": "열구분순번제목", "w": 0.35})
                            if is_all_caps:
                                heading_score += 0.20
                                why.append({"f": "대문자제목", "w": 0.20})

                        # Indent
                        dx = bbox[0] - profile_body_x0
                        if dx < -2:
                            heading_score += 0.10; why.append({"f": "내어쓰기", "w": 0.10})
                        elif dx > page_width * 0.05:
                            heading_score -= 0.10; why.append({"f": "깊은 들여쓰기", "w": -0.10})

                        # Formatting deductions
                        if len(block_text) > 120:
                            heading_score -= 0.30; why.append({"f": "긴 텍스트", "w": -0.30})

                        if is_sentence_end(block_text) and len(block_text) > 60:
                            heading_score -= 0.25; why.append({"f": "문장 종결", "w": -0.25})

                        # Spacing
                        space_before = None
                        if merged_blocks:
                            prev_b = merged_blocks[-1]
                            same_column = (len(columns) == 1) or \
                                          ((bbox[0] < columns[0][1]) == (prev_b["bbox"][0] < columns[0][1]))
                            if same_column:
                                space_before = bbox[1] - prev_b["bbox"][3]

                        if space_before is not None and space_before > profile_line_gap * 1.5:
                            heading_score += 0.10; why.append({"f": "상단 여백", "w": 0.10})

                        if number_str and is_sibling_or_child(last_confirmed_heading.get("number") if isinstance(last_confirmed_heading, dict) else None, number_str):
                            heading_score += 0.15; why.append({"f": "번호 연속성", "w": 0.15})

                        category = "BODY"

                        if is_toc:
                            category = "TOC"
                            block_text = re.sub(r'((?:[.\·_\-]\s*){2,}|\s{3,})\s*(\d+)\s*$', r' ..... (\2)', block_text)
                        elif re.match(r'^(표|그림)\s*\d+([.-]\d+)?\s*', block_text):
                            if block_text.startswith("표"): category = "TABLE_CAPTION"
                            else: category = "FIGURE_CAPTION"
                        else:
                            is_strong_heading = (
                                heading_score >= 0.60 or
                                (is_index_heading and (is_bold or is_all_caps or not is_sentence_end(block_text))) or
                                (number_depth > 0 and len(block_text) < 100) or
                                (is_bold and len(block_text) < 80 and not is_sentence_end(block_text))
                            )
                            if is_strong_heading:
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
                                last_confirmed_heading = {"number": number_str, "text": block_text[:80]}
                                rep.decision_heading(block_text[:80], category, round(heading_score, 2), why, page=i+1, source="rule")
                            elif heading_score >= 0.35:
                                category = "AMBIGUOUS"

                    space_before = None
                    if merged_blocks:
                        prev_b = merged_blocks[-1]
                        same_column = (len(columns) == 1) or \
                                      ((bbox[0] < columns[0][1]) == (prev_b["bbox"][0] < columns[0][1]))
                        if same_column:
                            space_before = bbox[1] - prev_b["bbox"][3]

                    merged_blocks.append({
                        "space_before": space_before,
                        "bbox": bbox,
                        "text": block_text,
                        "category": category,
                        "max_size": max_size,
                        "font_family": font_family,
                        "boldRatio": boldRatio,
                        "is_bold": is_bold,
                        "is_bullet": is_bullet,
                        "relative_size": relative_size,
                        "number_info": number_info,
                        "heading_score": heading_score,
                        "lines": physical_lines
                    })

            # Process merged blocks
            idx = 0
            while idx < len(merged_blocks):
                mb = merged_blocks[idx]
            
                # [Phase 3] Context & Spacing Check
                if idx > 0 and mb["category"] == "AMBIGUOUS":
                    prev_mb = merged_blocks[idx - 1]
                    # If they are vertically very close, it's likely part of the same text body
                    dist = mb["bbox"][1] - prev_mb["bbox"][3]
                    if 0 <= dist < mb["max_size"] * 0.5:
                        mb["heading_score"] -= 0.2
                        if mb["heading_score"] < 0.35:
                            mb["category"] = "BODY" 
            
                # 이 블록 이전에 표가 있으면 먼저 삽입
                for t in list(tables):
                    t_y0 = t["bbox"][1]
                    if t_y0 < mb["bbox"][1]:
                        rep.counters["table"] += 1
                        rows.append({
                            "id": f"row_{seq}",
                            "seq": seq,
                            "hierarchy": hierarchy,
                            "category": "TABLE",
                            "text": f"표 (Page {i+1})",
                            "contentType": "table",
                            "tableData": t["data"],
                            "colWidthRatios": calculate_col_width_ratios(t["data"]),
                            "bbox": list(t["bbox"]) if hasattr(t["bbox"], "__iter__") else t["bbox"],
                            "confidence": 1.0,
                            "status": "미검토",
                            "page": i + 1
                        })
                        seq += 1
                        tables.remove(t)
            
                # 이 블록 이전에 이미지가 있으면 먼저 삽입
                for img in list(images):
                    img_y0 = img["bbox"].y0 if hasattr(img["bbox"], 'y0') else img["bbox"][1]
                    if img_y0 < mb["bbox"][1]:
                        rep.counters["image"] += 1
                        rows.append({
                            "id": f"row_{seq}",
                            "seq": seq,
                            "hierarchy": hierarchy,
                            "category": "IMAGE",
                            "text": f"그림 (Page {i+1})",
                            "contentType": "image",
                            "assetPath": img["asset_path"],
                            "bbox": img["bbox"],
                            "confidence": 1.0,
                            "status": "미검토",
                            "page": i + 1
                        })
                        seq += 1
                        images.remove(img)

                block_text = mb["text"]
                category = mb["category"]
                stats["rule_parsed_blocks"] += 1
            
                # Hierarchy Update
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

                # Phase 2: Apply LLM refinement
                llm_future = None
            
                # Calculate baseline confidence
                confidence = 1.0
                if category in ["CHAPTER", "SECTION", "SUBSECTION"]:
                    # The closer it is to the threshold, the lower the confidence
                    confidence = min(1.0, max(0.5, mb["heading_score"]))
            
                if category == "AMBIGUOUS":
                    next_cand = ""
                    if idx + 1 < len(merged_blocks):
                        next_cand = merged_blocks[idx+1]["text"][:60]
                
                    llm_future = {
                        "type": "CLASSIFY", 
                        "target": block_text,
                        "meta": {
                            "text": block_text[:200],
                            "page": i + 1,
                            "fontSize": mb["max_size"],
                            "bodyFontSize": body_font_size,
                            "relativeFontSize": mb["relative_size"],
                            "boldRatio": mb["boldRatio"],
                            "x0": round(mb["bbox"][0], 1),
                            "spaceBefore": round(mb.get("space_before"), 1) if mb.get("space_before") is not None else None,
                            "number": mb["number_info"]["number"],
                            "numberDepth": mb["number_info"]["depth"],
                            "numberStyle": mb["number_info"]["style"],
                            "previousHeading": last_confirmed_heading.get("text", "") if isinstance(last_confirmed_heading, dict) else "",
                            "previousHeadingNumber": last_confirmed_heading.get("number") if isinstance(last_confirmed_heading, dict) else None,
                            "nextHeadingCandidate": next_cand
                        }
                    }
                    confidence = 0.5
                elif category == "BODY" and not is_sentence_end(block_text):
                    if idx + 1 < len(merged_blocks) and merged_blocks[idx+1]["category"] == "BODY":
                    
                        # [Phase 4] LLM Context & Fragment Merge Loop
                        target_text = block_text
                    
                        # 1. Merge trailing fragmented blocks ONLY if safe
                        fragments = [block_text]
                        last_mb = mb
                        while idx + 1 < len(merged_blocks) and merged_blocks[idx+1]["category"] == "BODY":
                            next_mb = merged_blocks[idx+1]
                            if not can_merge_body_blocks(last_mb, next_mb):
                                break
                            next_t = next_mb["text"]
                            fragments.append(next_t)
                            target_text += " " + next_t
                            last_mb = next_mb
                            idx += 1
                            if is_sentence_end(target_text):
                                break
                    
                        # 2. Rule Merge vs LLM Merge
                        rule_merged_text = rule_merge(fragments)
                        if rule_merged_text:
                            rep.decision_merge(fragments, rule_merged_text, "rule", i+1)
                            block_text = rule_merged_text
                            confidence = 0.85
                        else:
                            before_context = ""
                            for r_prev in reversed(rows):
                                if r_prev["category"] not in ("TABLE", "IMAGE"):
                                    before_context = r_prev["text"][-60:]
                                    break
                            
                            after_context = ""
                            if idx + 1 < len(merged_blocks):
                                after_context = merged_blocks[idx+1]["text"][:60]
                            
                            llm_future = {"type": "REPAIR", "before": before_context, "target": target_text, "after": after_context, "fragments": fragments}
                            confidence = 0.7
                            block_text = target_text
                    
                if not llm_future:
                    extracted_chars = len(re.sub(r'\s', '', block_text))
                    stats["total_extracted_chars"] += extracted_chars
                    if category in ("TABLE_CAPTION", "FIGURE_CAPTION"):
                        rep.ledger_add(caption=extracted_chars)
                    else:
                        rep.ledger_add(body=extracted_chars)

                rows.append({
                    "id": f"row_{seq}",
                    "seq": seq,
                    "hierarchy": hierarchy,
                    "category": category,
                    "text": block_text,
                    "contentType": "text",
                    "font": {
                        "size": mb["max_size"],
                        "relativeSize": mb["relative_size"],
                        "boldRatio": mb["boldRatio"]
                    },
                    "structure": {
                        "number": mb["number_info"]["number"],
                        "numberDepth": mb["number_info"]["depth"],
                        "headingScore": mb["heading_score"],
                        "style": mb["number_info"]["style"]
                    },
                    "bbox": mb["bbox"],
                    "confidence": confidence,
                    "confidenceDetail": {
                        "layout": round(min(1.0, max(0.5, 0.6 + (mb.get("space_before") / profile_line_gap) * 0.15)), 2) if mb.get("space_before") is not None else 0.6,
                        "font": round(max(0.5, 1.0 - min(abs(mb.get("relative_size", 1.0) - c) for c in (1.0, 1.15, 1.3, 1.5)) * 2), 2),
                        "numbering": 1.0 if mb.get("number_info", {}).get("number") else 0.5,
                        "llm": 0.0
                    },
                    "status": "미검토",
                    "page": i + 1
                })
                if llm_future:
                    rows[-1]["llm_future"] = llm_future
                seq += 1
                idx += 1
            
            # 남은 테이블과 이미지가 있다면 페이지 마지막에 추가
            for t in tables:
                rows.append({
                    "id": f"row_{seq}",
                    "seq": seq,
                    "hierarchy": hierarchy,
                    "category": "TABLE",
                    "text": f"표 (Page {i+1})",
                    "contentType": "table",
                    "tableData": t["data"],
                    "colWidthRatios": calculate_col_width_ratios(t["data"]),
                    "bbox": list(t["bbox"]) if hasattr(t["bbox"], "__iter__") else t["bbox"],
                    "confidence": 1.0,
                    "status": "미검토",
                    "page": i + 1
                })
                seq += 1
            for img in images:
                rep.counters["image"] += 1
                rows.append({
                    "id": f"row_{seq}",
                    "seq": seq,
                    "hierarchy": hierarchy,
                    "category": "IMAGE",
                    "text": f"그림 (Page {i+1})",
                    "contentType": "image",
                    "assetPath": img["asset_path"],
                    "bbox": img["bbox"],
                    "confidence": 1.0,
                    "status": "미검토",
                    "page": i + 1
                })
                seq += 1
            

        except Exception as e:
            import traceback
            rep.notice('error', 'PAGE_ERROR', f'Page {i+1} failed: {str(e)}\n{traceback.format_exc()}', page=i+1)
            continue
    # Process all LLM refinement tasks concurrently (max 4 workers)
    
    # Calculate chapter/section/subsection for the final pages report
    ch = sum(1 for r in rows if r["category"] == "CHAPTER")
    sec = sum(1 for r in rows if r["category"] == "SECTION")
    sub = sum(1 for r in rows if r["category"] == "SUBSECTION")
    rep.phase_end("pages", f"{total_pages}p · 장 {ch} 절 {sec} 항 {sub}")
    
    tasks = []
    for r_idx, r in enumerate(rows):
        if r.get("llm_future"):
            tasks.append((r_idx, r["llm_future"]))
            
    if tasks:
        est_ratio = min(0.35, max(0.08, len(tasks) / max(1, total_pages * 2)))
        rep.reweight(llm=est_ratio)
        rep.phase_start("llm", "AI 보완 판정")
        import concurrent.futures
        
        rep.tick(0, len(tasks), f"LM Studio AI 분석 시작 (총 {len(tasks)}개 항목 대기 중)", force=True)
        rep.notice("info", "LLM_START", f"로컬 LM Studio(포트 1234)에 연결하여 {len(tasks)}개 블록의 계층 구조 분석/보완을 진행합니다.")

        def process_task(task):
            r_idx, req = task
            if req.get("type") == "CLASSIFY":
                res = classify_text_with_llm(req['target'], req.get("meta"))
                return r_idx, req, res, True, "통과"
            else:
                refined = refine_text_with_llm(req.get('before', ''), req['target'], req.get('after', ''))
                is_valid = False
                reason = "알 수 없는 오류"
                if refined and "text" in refined:
                    is_valid, reason = validate_llm_output(req['target'], refined['text'])
                elif refined and "error" in refined:
                    reason = refined["error"]
                return r_idx, req, refined, is_valid, reason

        with concurrent.futures.ThreadPoolExecutor(max_workers=max_concurrent) as executor:
            futures_map = {executor.submit(process_task, t): t for t in tasks}
            completed_tasks = 0
            for fut in concurrent.futures.as_completed(futures_map):
                completed_tasks += 1
                try:
                    r_idx, req, refined, is_valid, reason = fut.result()
                except Exception as e:
                    r_idx, req = futures_map[fut]
                    refined, is_valid, reason = {"category": None, "confidence": 0.0, "error": str(e)}, False, f"예외 발생: {str(e)}"
                    stats["llm_task_failed"] = stats.get("llm_task_failed", 0) + 1
                    
                if req.get("type") == "CLASSIFY":
                    VALID_CAT = {"CHAPTER","SECTION","SUBSECTION","BODY","TABLE_CAPTION","FIGURE_CAPTION"}
                    cat = refined.get("category")
                    conf = refined.get("confidence", 0)
                    
                    is_success = False
                    if cat in VALID_CAT and conf >= 0.5:
                        rows[r_idx]["category"] = cat
                        rows[r_idx]["confidence"] = conf
                        is_success = True
                        if cat in ("CHAPTER", "SECTION", "SUBSECTION"):
                            rep.decision_heading(req.get("target", "")[:80], cat, round(conf, 2), [{"f": "AI 판정", "w": round(conf, 2)}], page=rows[r_idx].get("page", 0), source="llm")
                    else:
                        rows[r_idx]["category"] = "BODY"
                        rows[r_idx]["confidence"] = 0.5
                        if "llm_classify_rejected" not in stats: stats["llm_classify_rejected"] = 0
                        stats["llm_classify_rejected"] += 1
                        
                    rows[r_idx]["llmDebug"] = {
                        "original": req.get("target", ""),
                        "refined": f"분류: {cat}, 신뢰도: {conf}",
                        "status": "success" if is_success else "fallback",
                        "reason": "정상 분류" if is_success else "유효하지 않은 카테고리거나 신뢰도 0.5 미만"
                    }
                        
                    if "confidenceDetail" not in rows[r_idx]:
                        rows[r_idx]["confidenceDetail"] = {}
                    rows[r_idx]["confidenceDetail"]["llm"] = rows[r_idx]["confidence"]
                    
                    extracted_chars = len(re.sub(r'\s', '', rows[r_idx]["text"]))
                    stats["total_extracted_chars"] += extracted_chars
                    if rows[r_idx]["category"] in ("TABLE_CAPTION", "FIGURE_CAPTION"):
                        rep.ledger_add(caption=extracted_chars)
                    else:
                        rep.ledger_add(body=extracted_chars)

                    rep.counters["ai"] += 1
                    target_snip = req.get("target", "").strip().replace("\n", " ")[:25]
                    cat_ko = "장" if cat == "CHAPTER" else ("절" if cat == "SECTION" else ("항" if cat == "SUBSECTION" else ("본문" if cat == "BODY" else str(cat))))
                    rep.tick(completed_tasks, len(tasks), f"[AI 구조화] LM Studio 분석 ({completed_tasks}/{len(tasks)}) '{target_snip}' → {cat_ko}(신뢰도: {conf:.2f})", force=True)
                else:
                    if is_valid:
                        stats["llm_refined_blocks"] += 1
                        rep.decision_merge(req.get("target", ""), refined["text"], "LLM REPAIR", rows[r_idx]["page"])
                        rows[r_idx]["text"] = refined["text"]
                        
                        rows[r_idx]["llmDebug"] = {
                            "original": req.get("target", ""),
                            "refined": refined["text"],
                            "status": "success",
                            "reason": reason
                        }
                        
                        rep.counters["ai"] += 1
                        rep.tick(completed_tasks, len(tasks), f"[AI 보완] LM Studio 복원 성공 ({completed_tasks}/{len(tasks)})", force=True)
                    else:
                        rows[r_idx]["text"] = req.get("target", "")
                        fallback_reason = reason if refined and "text" in refined else "응답 오류"
                        
                        rows[r_idx]["llmDebug"] = {
                            "original": req.get("target", ""),
                            "refined": refined.get("text", "") if refined else "",
                            "status": "fallback",
                            "reason": fallback_reason
                        }
                        
                        rep.tick(completed_tasks, len(tasks), f"[AI 보완] LM Studio 복원 ({completed_tasks}/{len(tasks)}) - 원본 유지 ({fallback_reason})", force=True)
                        
                    extracted_chars = len(re.sub(r'\s', '', rows[r_idx]["text"]))
                    stats["total_extracted_chars"] += extracted_chars
                    if rows[r_idx]["category"] in ("TABLE_CAPTION", "FIGURE_CAPTION"):
                        rep.ledger_add(caption=extracted_chars)
                    else:
                        rep.ledger_add(body=extracted_chars)
                
                if "llm_future" in rows[r_idx]:
                    del rows[r_idx]["llm_future"]

        rep.phase_end("llm", f"AI 보완 및 구조화 판정 완료 (총 {len(tasks)}건 처리)")
    
    # Cleanup any remaining llm_future keys and calculate chars for non-LLM rows
    for r in rows:
        if "llm_future" in r:
            del r["llm_future"]
            
    rows = rebuild_hierarchy(rows)
    rows = validate_hierarchy(rows, rep)
            
    # Calculate Data Consistency Match Rate (정합성 비교)
    match_rate = 100.0
    denom = stats["total_raw_chars"] - stats.get("intentionally_removed_chars", 0)
    if denom > 0:
        match_rate = (stats["total_extracted_chars"] / denom) * 100
        # cap at 100% just in case
        match_rate = min(100.0, match_rate)
        
    stats["match_rate"] = round(match_rate, 2)
    
    try:
        doc.close()
    except:
        pass
    
    completed_at = datetime.now(timezone.utc).isoformat()
    
    doc_id = os.path.splitext(os.path.basename(pdf_path))[0]
    for idx_row, r in enumerate(rows):
        page = r.get("page", 0)
        seq_num = r.get("seq", idx_row)
        r["id"] = f"{doc_id}-p{page:03d}-s{seq_num:05d}"

    PROD_KEYS = ("id", "seq", "page", "category", "hierarchy", "text",
                 "contentType", "assetPath", "tableData", "colWidthRatios",
                 "translatedTableData", "tableSummary", "isTableFlattened",
                 "parentTableId", "tableRowMeta", "caption",
                 "confidence", "status", "reason", "llmDebug")

    prod_rows = [{k: r[k] for k in PROD_KEYS if k in r} for r in rows if r["category"] not in ("TABLE_CAPTION", "FIGURE_CAPTION")]
    debug_rows = [dict(r) for r in rows]
        
    used_numbering = {}
    font_clusters = {}
    ch_fonts, sec_fonts, sub_fonts = [], [], []
    for r in rows:
        st = (r.get("structure") or {}).get("style")
        if st:
            used_numbering[st] = used_numbering.get(st, 0) + 1
        
        fs = (r.get("font") or {}).get("size")
        if fs is None:
            continue
            
        cat_val = r.get("category", "")
        if cat_val == "CHAPTER": ch_fonts.append(fs)
        elif cat_val == "SECTION": sec_fonts.append(fs)
        elif cat_val == "SUBSECTION": sub_fonts.append(fs)

        if fs > body_font_size * 1.5:
            cat = "Huge"
        elif fs > body_font_size * 1.1:
            cat = "Large"
        elif fs < body_font_size * 0.9:
            cat = "Small"
        else:
            cat = "Body"
        font_clusters[cat] = font_clusters.get(cat, 0) + 1

    debug_profile = {
        "bodyFontSize": body_font_size,
        "lineGap": profile_line_gap,
        "x0": profile_body_x0,
        "avgChapterFont": round(sum(ch_fonts)/len(ch_fonts), 1) if ch_fonts else "-",
        "avgSectionFont": round(sum(sec_fonts)/len(sec_fonts), 1) if sec_fonts else "-",
        "avgSubsectionFont": round(sum(sub_fonts)/len(sub_fonts), 1) if sub_fonts else "-",
        "repeatedHeaderFooters": list(repeated_hf),
        "fontClusters": font_clusters,
        "numberingPatterns": list(used_numbering.keys()),
        "bodyFontConfidence": body_font_confidence
    }
        
    stats["documentProfile"] = debug_profile
    
    output = {
        "schemaVersion": "2.0",
        "document": {
            "fileName": os.path.basename(pdf_path),
            "pageCount": total_pages,
            "parserVersion": "2.0",
            "ocr": False,
        },
        "processing": {
            "startedAt": started_at,
            "completedAt": completed_at,
            "parserVersion": "2.0",
            "status": "success"
        },
        "status": "success", 
        "rows": prod_rows,
        "stats": stats
    }
    
    debug_output = output.copy()
    debug_output["rows"] = debug_rows
    debug_output["debug"] = {
        "processingCompleted": True,
        "documentProfile": debug_profile
    }
    
    if workspace_path:
        pdf_basename = os.path.splitext(os.path.basename(pdf_path))[0]
        out_dir = os.path.join(workspace_path, "documents", pdf_basename, "output")
        os.makedirs(out_dir, exist_ok=True)
        with open(os.path.join(out_dir, f"{pdf_basename}.json"), "w", encoding="utf-8") as f:
            json.dump(output, f, ensure_ascii=False, indent=2)
        with open(os.path.join(out_dir, f"{pdf_basename}.debug.json"), "w", encoding="utf-8") as f:
            json.dump(debug_output, f, ensure_ascii=False, indent=2)
    
    rep.phase_start("finalize", "검증 및 출력")
    rep.phase_end("finalize", f"텍스트 정합성 {stats['match_rate']}%")
    rep.run_end(f"분석 완료 (정합성 {stats['match_rate']}%)")
    return output

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(json.dumps({"status": "error", "message": "인자가 부족합니다."}, ensure_ascii=False), file=original_stdout)
        sys.exit(1)
        
    command = sys.argv[1]
    
    if command == "test":
        print(json.dumps({"status": "success", "message": "Python PDF Extractor is working correctly!"}, ensure_ascii=False), file=original_stdout)
        sys.exit(0)
        
    if command == "analyze":
        if len(sys.argv) < 3:
            print(json.dumps({"status": "error", "message": "PDF 경로가 제공되지 않았습니다."}, ensure_ascii=False), file=original_stdout)
            sys.exit(1)
        pdf_path = sys.argv[2]
        
        workspace_path = None
        start_page = 1
        margin_top = 0.0
        margin_bottom = 0.0
        title_start, title_end = 0, 0
        toc_start, toc_end = 0, 0
        main_start, main_end = 0, 0
        max_concurrent = 4
        max_chunk_size = 0

        try:
            if len(sys.argv) > 3:
                arg3 = sys.argv[3]
                if arg3.startswith("{"):
                    import json
                    try:
                        config = json.loads(arg3)
                        workspace_path = config.get("workspace_path")
                        start_page = config.get("start_page", 1)
                        margin_top = config.get("margin_top", 0.0)
                        margin_bottom = config.get("margin_bottom", 0.0)
                        title_start = config.get("title_start", 0)
                        title_end = config.get("title_end", 0)
                        toc_start = config.get("toc_start", 0)
                        toc_end = config.get("toc_end", 0)
                        main_start = config.get("main_start", 0)
                        main_end = config.get("main_end", 0)
                        max_concurrent = config.get("max_concurrent", 4)
                        max_chunk_size = config.get("max_chunk_size", 0)
                    except json.JSONDecodeError:
                        workspace_path = arg3
                else:
                    workspace_path = arg3
                    if len(sys.argv) > 4: start_page = int(sys.argv[4])
                    if len(sys.argv) > 5: margin_top = float(sys.argv[5])
                    if len(sys.argv) > 6: margin_bottom = float(sys.argv[6])
                    if len(sys.argv) > 12:
                        title_start = int(sys.argv[7])
                        title_end = int(sys.argv[8])
                        toc_start = int(sys.argv[9])
                        toc_end = int(sys.argv[10])
                        main_start = int(sys.argv[11])
                        main_end = int(sys.argv[12])
                    if len(sys.argv) > 14:
                        max_concurrent = int(sys.argv[13])
                        max_chunk_size = int(sys.argv[14])

            result = extract_pdf(pdf_path, workspace_path, start_page, margin_top, margin_bottom,
                                 title_start, title_end, toc_start, toc_end, main_start, main_end, True, max_concurrent, max_chunk_size)
            print(json.dumps(result, ensure_ascii=False), file=original_stdout)
        except Exception as e:
            print(json.dumps({"status": "error", "message": str(e)}, ensure_ascii=False), file=original_stdout)
            sys.exit(1)
    else:
        # Backward compatibility
        pdf_path = sys.argv[1]
        try:
            import fitz
            doc = fitz.open(pdf_path)
            full_text = ""
            for i in range(len(doc)):
                try:
                    text = doc[i].get_text("layout")
                except:
                    text = doc[i].get_text("text")
                full_text += text + "\n\n"
            print(json.dumps({"status": "success", "text": full_text}, ensure_ascii=False), file=original_stdout)
        except Exception as e:
            print(json.dumps({"status": "error", "message": str(e)}, ensure_ascii=False), file=original_stdout)
            sys.exit(1)
