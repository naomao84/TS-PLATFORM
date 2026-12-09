# pdf_extractor-1.py 검수 보고서
### 기준 문서: PDF 추출기 고도화 개발계획서 (JSON 전용 / OCR 미적용)

---

## 0. 총평

계획서 **44장 "1순위"인 고정 폰트 임계값 제거**는 정상적으로 반영되었습니다. 상대 폰트 크기, 번호 체계 파서, 통계 기반 머리말/꼬리말 탐지, 원문 보존 검증(fallback), 텍스트 레이어 사전 검사까지 골격은 계획서 방향과 일치합니다.

다만 **실행 즉시 예외로 죽거나 데이터가 오염되는 치명적 버그가 3건** 있고, 계획서의 후반부(LLM 판정기 확대, Production/Debug JSON 분리, Row 스키마, Confidence 구조)는 대부분 미착수 상태입니다.

| 구분 | 상태 |
|---|---|
| 계획서 전체 이행률 (추정) | **약 30~35%** |
| Phase 1~3 (Schema / Profiler / Heading) | 부분 완료 |
| Phase 4~9 (LLM 분류기 이후) | 대부분 미착수 |
| 현재 코드 실행 안정성 | **불가 — 치명 버그 수정 필요** |

---

## 1. 치명적 버그 (배포 전 반드시 수정)

### 🔴 BUG-1. `llm_future` 미정의 참조 → NameError로 전체 실패

**위치:** 495행, 514행, 586행, 599행

```python
# 487행: while 루프 시작
while idx < len(merged_blocks):
    ...
    for t in list(tables):
        if t_y0 < mb["bbox"][1]:
            rows.append({
                "llm_future": llm_future,   # ← 이 시점에 llm_future는 존재하지 않음
```

`llm_future`는 **557행**에서 처음 대입됩니다. 그런데 495·514행은 그보다 위에서 실행됩니다.

- **첫 페이지의 첫 텍스트 블록보다 위에 표/그림이 있으면 → `NameError` → `extract_pdf` 전체 실패**
- 실패해도 `__main__`의 `except`가 삼켜서 `{"status":"error"}`만 반환되므로 원인 추적이 어렵습니다.
- 죽지 않고 넘어간 경우에도 **직전 블록의 stale 값**이 표/그림 row에 붙습니다. 그러면 614행 이후 LLM 처리 단계에서 **표 row의 `text`가 본문 단락 텍스트로 덮어써집니다.** (640행 / 644행) → 데이터 오염.

**수정안:** 표/그림 row에는 `llm_future`를 넣지 마십시오.

```python
# 495, 514, 586, 599행의 "llm_future": llm_future, 를 모두 삭제
rows.append({
    "seq": seq,
    "hierarchy": hierarchy,
    ...
})
```

그리고 653~656행의 정리 루프는 `r.pop("llm_future", None)` 방식이므로 그대로 두어도 안전합니다.

---

### 🔴 BUG-2. `current_section` 변수 충돌 → 계층(hierarchy) 붕괴

**위치:** 191행(계층 변수) vs **347행**(다단 섹션 카운터)

```python
current_section = ""      # 191행: "절 제목" 텍스트를 담는 변수

...
# 347행 (페이지 루프 안, 다단 분석부)
current_section = 0       # ← 같은 이름을 정수 카운터로 재사용
```

**증상:**

1. 매 페이지 시작마다 이전 페이지에서 추적하던 **절 제목이 `0`으로 초기화**됩니다.
2. 544행에서 항 제목의 계층 문자열이 이렇게 생성됩니다.
   ```
   "3. 전력계통 > 0 > 3.1.1 발전기"
   ```
3. 550~554행 else 분기에서는 `0`이 falsy라 절이 **통째로 누락**되어, 페이지가 넘어간 본문은 소속 절을 잃습니다.

**수정안:** 다단 분석용 변수명을 분리하십시오.

```python
# 347행
column_section_id = 0
for b in blocks:
    ...
    if is_full_width:
        column_section_id += 1
        b["section"] = column_section_id
        column_section_id += 1
    else:
        b["section"] = column_section_id
```

---

### 🔴 BUG-3. 머리말/꼬리말 탐지 — span 단위 수집 vs block 단위 비교

**위치:** 수집 161~174행 / 제거 429행

- 수집: `s.get("text")` → **span 단위 문자열**이 `header_footer_candidates`의 key
- 제거: `block_text = " ".join(physical_lines)` → **block 전체 문자열**로 `in repeated_hf` 비교

머리말이 `["대한민국 해군", "  ", "보고서 XXX"]`처럼 여러 span으로 나뉘면 block_text는 `"대한민국 해군 보고서 XXX"`가 되고, 이 문자열은 후보 사전에 **존재하지 않으므로 절대 제거되지 않습니다.** 실제 문서 대부분이 여기에 해당합니다.

추가로 임계값도 문제입니다.

```python
hf_threshold = min(total_pages * 0.2, 5) if total_pages > 5 else 2
```

120페이지 문서에서 임계값이 **5페이지**입니다. 계획서 17장의 예시(110/120페이지)와 비교하면 지나치게 느슨하여, 5개 페이지 상단에 반복된 장 제목까지 삭제될 수 있습니다.

**수정안:** 수집을 block 단위로 통일하고 비율 임계값을 쓰십시오.

```python
# 프로파일링 루프를 block 단위로 변경
for b in blocks:
    if b.get("type") != 0: continue
    bbox = b.get("bbox", [0,0,0,0])
    y_center = (bbox[1] + bbox[3]) / 2
    if not (y_center < page_height*0.1 or y_center > page_height*0.9):
        continue
    btext = " ".join(
        "".join(s["text"] for s in l["spans"]).strip()
        for l in b.get("lines", [])
    ).strip()
    if not btext or re.match(r'^[\d\s\-\/]+$', btext):
        continue
    # 숫자를 정규화하여 "- 25 -" 류의 변동 부분 흡수
    key = re.sub(r'\d+', '#', btext)
    header_footer_candidates[key] = header_footer_candidates.get(key, 0) + 1

# 임계값: 전체 페이지의 60% 이상 반복
hf_threshold = max(3, total_pages * 0.6)
```

제거 시에도 동일하게 `re.sub(r'\d+','#',block_text)`로 정규화 후 비교하십시오.

---

## 2. 계획서 항목별 이행 점검표

| 계획서 | 요구사항 | 이행 | 비고 |
|---|---|:--:|---|
| §5 | Document Profile (font family / bold·italic 비율 / indent / spacing / numbering 프로파일) | ⚠️ | 폰트 **크기 빈도**만 수집. family·italic·indent·spacing·numbering 프로파일 전부 없음 |
| §6 | Body Font 자동 추정 + `bodyFontConfidence` | ⚠️ | 문자 수 최대값 단일 기준. 긴 블록 비율·문장형 비율·bold 비율 미반영, confidence 없음 |
| §7 | Relative Font Size | ✅ | 438행 정상 |
| §8 | 11개 Feature | ⚠️ | 구현: relativeSize, bold, number, depth, textLength (5개) / **미구현: Indent, SpaceBefore, SpaceAfter, SentenceEnding, Position, Prev·NextBlock (6개)** |
| §9 | 번호 패턴 10종 | ⚠️ | 로마숫자 `Ⅰ.` 미지원, 순수 숫자 `1` 미지원 (아래 3장 참고) |
| §10 | Number Depth 4단계 | ⚠️ | `min(..., 3)`으로 depth 4가 3으로 눌림 |
| §11 | HeadingScore 가중치 (Font25/Bold15/Num25/Indent10/Spacing10/Context15) | ⚠️ | Font 0.25 ✅ Bold 0.15 ✅ **Number 0.4 (계획 0.25 초과)** / Indent·Spacing·Context 35% 전부 미구현 |
| §12 | Heading Candidate → LLM 전달 | ❌ | 미구현 |
| §13 | LLM 역할 5종 | ❌ | 역할3(문장복원)만 구현. 분류·문단경계·구조검증·애매판정 전부 없음 |
| §14 | LLM = 판정기 원칙 | ✅ | prompt에 보존 원칙 유지 |
| §15 | LLM 입력에 metadata 동봉 | ❌ | before/after조차 **빈 문자열로 전달** (562행) — 기존 기능 대비 후퇴 |
| §16 | LLM 출력 JSON 구조화 | ❌ | 평문 텍스트 |
| §17·18 | 통계 기반 Header/Footer 제거 | ⚠️ | 위치 조건은 반영(본문 동일 문장 보존 ✅). 단 **BUG-3**으로 실사용 시 거의 미작동 |
| §19 | Page Number 패턴 | ✅ | 434행, `- 25 -` / `Page 25 of 120` / `25 / 120` 모두 커버 |
| §20 | Column Detection | ⚠️ | 휴리스틱만. x-클러스터링 없음 (아래 4장) |
| §21 | 표 별도 유지 | ✅ | 표 내부 블록 필터링 정상 |
| §22 | 표 Caption 연결 | ❌ | `caption` 필드 없음, text는 `"표 (Page 25)"` 뿐 |
| §23 | 그림 Caption 연결 | ❌ | assetPath만 있고 caption 없음 |
| §24·41 | 텍스트 레이어 검사 | ⚠️ | 앞 10페이지 샘플만 검사. 표지만 텍스트인 문서가 통과 |
| §42 | Hybrid PDF 페이지별 `unsupported` | ❌ | 페이지 단위 검사 자체가 없음 |
| §26 | 문단 복원 로직 개선 (font/x/spacing/column 종합) | ❌ | **여전히 종결문자만 판정** (558행). 계획서가 직접 지적한 항목 |
| §27 | 원문 비교 후 fallback | ✅ | 636~646행 정상 |
| §28·29 | Text Conservation 검증 | ⚠️ | **삭제만 검사, 추가는 통과** (아래 5장) |
| §30 | Confidence 구조 | ❌ | 전부 `1.0` 하드코딩. `confidenceDetail` 없음. headingScore는 계산만 하고 버려짐 |
| §31 | 최상위 스키마 | ⚠️ | `rows` 대신 **`data`** 키 사용. `profile` 블록 없음 |
| §32 | Row 데이터 구조 | ❌ | 누락: `id`, `bbox`, `font{family,size,relativeSize,boldRatio}`, `structure{number,numberDepth,headingScore}` |
| §32 | category 값 | ❌ | 한글(`장 제목`/`내용`) 사용. 계획서는 `CHAPTER`/`SECTION`/`SUBSECTION`/`BODY`/`TABLE_CAPTION`/`FIGURE_CAPTION` |
| §33·34 | Production / Debug JSON 분리 | ❌ | 단일 JSON. `debug` 키에 bodyFontSize만 존재 |
| §35 | Hierarchy 구조형 저장 | ❌ | 문자열 `"A > B > C"`만 |
| §36 | Row 고유 ID | ❌ | 미구현 |
| §38 | `sample.json` + `sample.debug.json` 분리 저장 | ❌ | stdout 단일 출력 |
| §40 | processing status / startedAt / completedAt | ❌ | 타임스탬프 없음 |
| §46 | LLM 호출 3개 파일 분리 | ❌ | 단일 함수 |
| §49 | Quality Metrics 객체 | ⚠️ | `match_rate` 하나뿐 (그마저 부정확 — 6장 참고) |
| §44-6순위 | `validate_hierarchy()` | ❌ | 미구현 |
| §44-7순위 | `validate_llm_output()` | ✅ | 구현됨 |

---

## 3. `parse_numbering()` 실측 결과

실제로 돌려본 결과입니다.

| 입력 | 결과 | 판정 |
|---|---|:--:|
| `2. 전력계통` | `('2', 1)` | ✅ |
| `2.1 MVDC` | `('2.1', 2)` | ✅ |
| `2.1.1 발전기` | `('2.1.1', 3)` | ✅ |
| `2.1.1.1 상세` | `('2.1.1.1', 3)` | ⚠️ depth 4 → 3으로 눌림 |
| `1-1 개요` | `('1-1', 2)` | ✅ |
| `가. 개요` | `('가', 1)` | ✅ |
| `A. Overview` | `('A', 1)` | ✅ |
| **`Ⅰ. 서론`** | **`(None, 0)`** | ❌ 계획서 §9 필수 패턴 미지원 |
| `(1) 항목` | `('(1)', 3)` | ✅ |
| `① 항목` | `('①', 3)` | ✅ |
| **`1 개요`** | **`(None, 0)`** | ❌ 계획서 §9 첫 번째 패턴(순수 숫자) 미지원 |
| **`2.1`** (번호만 있는 블록) | **`(None, 0)`** | ❌ 뒤 공백 필수 조건 때문 |
| **`2.3전력`** (공백 없음) | **`(None, 0)`** | ❌ |
| **`다. 그러므로 이 값은 크다`** | **`('다', 1)`** | ❌ 오탐 — 본문 조각이 장 제목이 됨 |
| **`2. 다음 표와 같이 계통을 구성한다.`** | **`('2', 1)`** | ❌ 오탐 |

마지막 두 건이 특히 위험합니다. 465행에서 `heading_score >= 0.4`가 기준인데 **번호만으로 0.4가 채워지므로**, 폰트가 본문 크기이고 bold가 아니어도 곧바로 "장 제목"으로 승격됩니다. 100자 초과 감점(-0.3)만이 유일한 방어선입니다.

**수정안:**

```python
NUM_STYLES = [
    (r'^(제\s*\d+\s*[장절조항])(?=[\s.]|$)', 'korean_chapter', lambda m: 1),
    (r'^(\d+(?:[.-]\d+)+)(?=[\s.]|$)',       'decimal',        lambda m: len(re.findall(r'[.-]', m.group(1))) + 1),
    (r'^(\d+)[.)](?=\s|$)',                  'decimal',        lambda m: 1),
    (r'^([ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]+|[IVX]{1,4})\.(?=\s|$)', 'roman',    lambda m: 1),
    (r'^([가나다라마바사아자차카타파하])\.(?=\s|$)',  'hangul',   lambda m: 2),
    (r'^([A-Z])\.(?=\s|$)',                  'alpha',          lambda m: 2),
    (r'^(\(\d+\))',                          'paren',          lambda m: 3),
    (r'^([①-⑳])',                            'circled',        lambda m: 4),
]

def parse_numbering(text):
    text = text.strip()
    for pattern, style, depth_fn in NUM_STYLES:
        m = re.match(pattern, text)
        if m:
            return {"number": m.group(1), "depth": depth_fn(m), "style": style}
    return {"number": None, "depth": 0, "style": None}
```

세 가지가 개선됩니다.

1. `가-힣` 전체가 아닌 **순서 글자 14개만** 허용 → `다. 그러므로…` 오탐 제거
2. 로마숫자 지원, depth 상한 제거
3. 계획서 §44 2순위가 요구한 **`style` 필드 반환**

그리고 본문 오탐을 막기 위해 점수 로직에 문장 종결 감점을 추가하십시오.

```python
if number_depth > 0:
    heading_score += 0.25          # 계획서 §11 가중치에 맞춤
if re.search(r'[.!?]$|다\.$|이다$|한다$', block_text):
    heading_score -= 0.25          # 문장형이면 제목이 아님
if len(block_text) > 60:
    heading_score -= 0.3
```

---

## 4. 다단(Column) 처리 검토

```python
is_full_width = (width > page_width * 0.45)   # 353행
col_bucket = int(x0 / (page_width * 0.25))    # 370행
```

**문제 1 — 45% 임계값이 너무 낮습니다.** 일반적인 2단 레이아웃에서 각 단의 폭은 페이지 폭의 42~47%입니다. 즉 **단 블록 자체가 full-width로 오판**되어 매 블록마다 section이 증가하고, 결과적으로 다단 정렬이 무력화되어 단순 Y 정렬로 되돌아갑니다.

**문제 2 — 25% 고정 버킷.** 단일 단 문서에서 들여쓰기가 깊은 목록(x0가 페이지 폭의 25% 초과)이 다른 버킷으로 분류되어 **정상 문서의 읽기 순서를 오히려 망가뜨립니다.**

**수정안:** 계획서 §20이 지시한 대로 x0 클러스터링을 먼저 수행하고, 단이 실제로 탐지된 페이지에만 적용하십시오.

```python
def detect_columns(blocks, page_width):
    xs = sorted(b["bbox"][0] for b in blocks if b.get("type") == 0)
    if len(xs) < 6:
        return [(0, page_width)]
    # 페이지 폭 5% 이상 벌어지는 지점을 단 경계로 간주
    gaps = [(xs[i+1]-xs[i], i) for i in range(len(xs)-1)]
    big = [g for g in gaps if g[0] > page_width * 0.15]
    if not big:
        return [(0, page_width)]           # 단일 단 → 다단 로직 미적용
    split = xs[max(big)[1]+1]
    return [(0, split), (split, page_width)]
```

단이 1개면 기존처럼 `(y0, x0)` 정렬만 하고, 2개 이상일 때만 `(column_index, y0, x0)`를 적용하는 것이 안전합니다.

---

## 5. `validate_llm_output()` — 계획서 §28 예시가 그대로 통과합니다

실측 결과입니다.

```
원문:  본 시스템은 전력 공급 장치이다.
LLM :  본 시스템은 안정적인 전력 공급 장치이다.
→ validate_llm_output() = True   ❌ (계획서 §28이 막으라고 명시한 바로 그 사례)

원문:  MQ-9B는 10 ton 이다.
LLM :  MQ-9B는 10 ton 이며 매우 우수하다.
→ True   ❌
```

현재 검증기는 **원문 토큰의 "삭제"만** 확인하고 **"추가"는 확인하지 않습니다.** 계획서 §28의 검증 대상 목록(추가 token / 삭제 token / 단어 순서)에서 2/3이 빠져 있습니다.

**수정안:** 이 LLM의 임무는 줄바꿈·공백 복원뿐이므로, **공백과 하이픈을 제거한 문자열이 완전히 일치해야 한다**는 훨씬 강한 조건을 쓸 수 있습니다.

```python
def validate_llm_output(original, ref_text):
    if not ref_text:
        return False

    def norm(s):
        return re.sub(r'[\s\-\u00ad]', '', s)

    o, r = norm(original), norm(ref_text)

    # 1) 완전 일치 (이상적)
    if o == r:
        return True

    # 2) 길이 편차 2% 초과 시 즉시 reject (추가/삭제 모두 차단)
    if abs(len(r) - len(o)) > max(3, len(o) * 0.02):
        return False

    # 3) 숫자/약어/단위 보존 검사 (기존 로직 유지)
    for num in re.findall(r'\d+(?:[.-]\d+)*', original):
        if num not in ref_text:
            return False
    for acr in set(a for a in re.findall(r'[A-Za-z0-9-]*[A-Z][A-Za-z0-9-]*', original) if len(a) >= 2):
        if acr not in ref_text:
            return False

    # 4) 문자 다중집합 비교 — 순서 변경/치환 탐지
    from collections import Counter
    diff = Counter(r) - Counter(o)
    return sum(diff.values()) <= max(2, len(o) * 0.01)
```

2번 조건 하나만 추가해도 위의 두 오탐 사례가 모두 차단됩니다.

---

## 6. `match_rate` 지표가 구조적으로 과소 측정됩니다

```python
raw_chars = len(re.sub(r'\s', '', page.get_text("text")))   # 239행: 페이지 전체
stats["total_raw_chars"] += raw_chars
```

분모(raw)에는 **머리말·꼬리말·페이지번호·표 내부 텍스트**가 전부 포함됩니다. 반면 분자(extracted)에는

- 머리말/꼬리말: 의도적으로 제외
- 페이지 번호: 의도적으로 제외
- **표 텍스트: `tableData`에는 담기지만 `total_extracted_chars`에는 전혀 더해지지 않음**
- 이미지 row: `"그림 (Page N)"` placeholder만

이 빠집니다. 표가 많은 문서에서는 정합성이 60~70%로 떨어져도 실제로는 정상 추출인 상황이 발생합니다. 계획서 §51의 목표치(Text extraction ≥ 99%)를 이 지표로는 **측정 자체가 불가능**합니다.

**수정안:**

```python
# 표 데이터도 추출 문자에 포함
for t in tables:
    for row_cells in (t["data"] or []):
        for cell in row_cells:
            if cell:
                stats["total_extracted_chars"] += len(re.sub(r'\s', '', str(cell)))

# 의도적 제외분을 별도 집계하여 분모에서 차감
stats["intentionally_removed_chars"] += len(re.sub(r'\s', '', removed_text))

denom = stats["total_raw_chars"] - stats["intentionally_removed_chars"]
match_rate = (stats["total_extracted_chars"] / denom * 100) if denom > 0 else 100.0
```

---

## 7. 그 밖의 개선 사항

| # | 위치 | 내용 |
|---|---|---|
| 1 | 306~336행 | `page.get_images(full=True)`는 페이지 리소스 전체를 반환합니다. **매 페이지 반복되는 로고가 페이지 수만큼 저장**됩니다. `xref` 기준 전역 dedup + 최소 크기 필터(예: `w<40 or h<40`이면 skip)를 넣으십시오. 구분선·워터마크도 함께 걸러집니다. |
| 2 | 409~411행 | `is_bold`는 **더 큰 size를 만났을 때만** 갱신됩니다. 동일 크기의 bold span은 무시되어 제목 판정이 누락됩니다. 계획서 §8은 boolean이 아니라 **`boldRatio`(문자 수 가중 비율)**를 요구합니다. |
| 3 | 562행 | `{"before": "", ..., "after": ""}` — **문맥이 빈 문자열**입니다. system prompt는 `[이전 문맥]`/`[이후 문맥]`을 전제하는데 실제로는 항상 비어 있어, 프롬프트 설계와 호출부가 어긋납니다. 앞뒤 block의 마지막/첫 60자를 넣으십시오. |
| 4 | 559행 | 파편 병합이 **바로 다음 1개 블록**까지만 가능합니다. 3개 이상으로 쪼개진 단락은 복원되지 않습니다. `while`로 연쇄 병합하도록 바꾸십시오. |
| 5 | 23행 (prompt) | 머리말/꼬리말 삭제 지시가 prompt에 남아 있습니다. 계획서 §17이 "Python에서 먼저 처리"로 옮기라고 한 항목이므로, **prompt에서는 제거**하는 편이 원문 훼손 위험을 줄입니다. |
| 6 | 234행 | `progress = 0.05 + 0.90 * ((i - start_page + 2) / (total_pages - start_page + 2))` — 구간 지정(`main_start` 등)을 쓰면 `start_page`가 1로 남아 진행률이 실제와 어긋납니다. |
| 7 | 686행 | `doc.close()`가 없습니다. 대용량 문서 연속 처리 시 파일 핸들이 누적됩니다. |
| 8 | 463 / 548행 | 목차 정규식이 중복 실행됩니다(무해하나 정리 권장). |
| 9 | 128~133행 | 텍스트 레이어 검사가 **앞 10페이지 평균**입니다. 계획서 §42의 Hybrid PDF 대응을 위해 **페이지별로 검사**하고, 텍스트 없는 페이지는 `{"page": n, "status": "unsupported", "reason": "NO_TEXT_LAYER"}` row로 남기십시오. |
| 10 | 전역 | `parserVersion: "2.0"`이 하드코딩입니다. 상수로 분리하고 `processing.startedAt/completedAt`(계획서 §40)을 함께 채우십시오. |

---

## 8. 권장 작업 순서

### 1단계 — 즉시 (반나절)
1. **BUG-1** `llm_future` 참조 4곳 제거
2. **BUG-2** `current_section` → `column_section_id` 변수명 분리
3. **BUG-3** 머리말/꼬리말 수집을 block 단위로 통일 + 임계값 60%

이 세 건만 고쳐도 코드가 정상 실행되고 계층 데이터가 살아납니다.

### 2단계 — 단기 (1~2일)
4. `parse_numbering()` 전면 교체 (`style` 반환, 로마숫자, 오탐 방지)
5. `validate_llm_output()` 길이 편차 조건 추가
6. Row에 `bbox` / `font` / `structure{number, numberDepth, headingScore}` 저장 — **Debug JSON 분리의 전제 조건**
7. `data` → `rows` 키 변경 및 category를 `CHAPTER`/`SECTION`/`SUBSECTION`/`BODY`로 통일

### 3단계 — 중기 (Phase 3~4 완성)
8. Indent / Spacing / Context 점수 추가 → HeadingScore를 계획서 §11 가중치대로 맞춤
9. `heading_score`가 **0.35~0.65 구간인 블록만** LLM에 넘기는 `classify_heading_with_llm()` 신설 (계획서 §12)
10. LLM 호출을 `llm_heading_classifier` / `llm_paragraph_repair` / `llm_structure_validator` 3개로 분리 (§46)
11. `confidence`를 headingScore·LLM confidence 기반 실제 값으로 산출 (§30)
12. Production JSON / Debug JSON 파일 분리 저장 (§33·38)

### 4단계
13. 표·그림 caption 연결 (§22·23)
14. `validate_hierarchy()` — depth 건너뜀(1 → 3), 번호 역행 탐지 (§44 6순위)
15. Text PDF 20종으로 벤치마크 (§50)

---

## 9. 결론

계획서의 **가장 중요한 1순위(고정 폰트 임계값 제거)는 달성**했습니다. 방향은 맞습니다.

다만 현재 코드는 계획서의 골격 중 **앞부분(Phase 1~3)만 부분 구현**된 상태이며, 핵심 차별점인 **"Local LLM을 구조 판정기로 사용"(Phase 4)은 전혀 착수되지 않았습니다.** LLM은 여전히 문장 복원 용도로만 쓰이고 있어, 계획서 §54 비교표의 "장/절/항: Multi-feature + LLM" 항목은 "Multi-feature"까지만 도달했습니다.

또한 최종 산출물이 JSON인 프로젝트임에도 **Row 스키마(§32)와 Production/Debug 분리(§33)가 미구현**이라, 자체 앱 연동 단계에서 스키마를 다시 갈아엎어야 할 위험이 있습니다. 계획서 스스로 "Phase 1 — JSON Schema 확정"을 첫 단계로 둔 이유이므로, **2단계 작업 6·7번을 다른 기능보다 먼저 처리**하실 것을 권합니다.

무엇보다 1단계 세 건은 지금 상태로는 **표나 그림이 있는 PDF에서 즉시 예외가 발생**하므로 최우선 처리 대상입니다.
