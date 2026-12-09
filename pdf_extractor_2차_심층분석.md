# pdf_extractor-2.py 심층 분석 보고서 (2차 검수)
### 기준: 개발계획서(JSON 전용 / OCR 미적용) + 1차 검수보고서 반영 여부

---

## 0. 결론 요약

1차 검수에서 지적한 **치명 버그 3건은 모두 정확히 수정**되었고, 스키마·번호 파서·검증기 등 다수 항목이 계획서 방향으로 개선되었습니다. 이행률은 **약 30~35% → 55~60%** 로 올랐습니다.

그러나 **새로 유입된 치명 버그 2건 때문에 코드는 여전히 실행 즉시 실패**하며, 그중 하나는 이번 개정의 핵심인 **Phase 4 LLM 분류기를 통째로 무력화**시킵니다. 그 결과 계획서 3장이 해결 대상으로 명시한 "문서 C(장·절 폰트가 같은 문서)" 시나리오에서 **모든 절·항 제목이 BODY로 떨어지는 회귀**가 발생합니다.

| 구분 | v1 | v2 |
|---|:--:|:--:|
| 계획서 이행률 | 30~35% | **55~60%** |
| 1차 지적 치명 버그 | 3건 | **0건 (모두 해결)** |
| 신규 치명 버그 | — | **2건** |
| 구조적 결함 | — | **5건** |
| 실행 가능 여부 | 불가 | **여전히 불가** |

---

## 1. 1차 지적 사항 반영 확인

| 항목 | 결과 | 확인 |
|---|:--:|---|
| BUG-1 `llm_future` 미정의 참조 | ✅ 해결 | 표/그림 row에서 제거하고, 768~769행에서 조건부(`if llm_future:`)로만 부착 — 설계가 더 안전해졌습니다 |
| BUG-2 `current_section` 변수 충돌 | ✅ 해결 | 다단 로직을 `detect_columns()` 함수로 분리하여 계층 변수와 완전히 격리 |
| BUG-3 머리말/꼬리말 span/block 불일치 | ✅ 해결 | 244행 block 단위 수집 + `re.sub(r'\d+','#')` 정규화 + 임계값 60%(256행). 제거 시에도 동일 정규화 적용(533행) |
| `parse_numbering()` 전면 교체 | ✅ 해결 | `style` 반환, 로마숫자 지원, 한글 순서 14자로 제한 → `다. 그러므로…` 오탐 제거 |
| `validate_llm_output()` 길이 편차 조건 | ✅ 해결 | 122행. 계획서 §28의 "안정적인" 추가 사례가 이제 차단됩니다 |
| Row에 bbox/font/structure 저장 | ✅ 해결 | 748~759행 |
| `data` → `rows` 키 변경 | ✅ 해결 | 884행 |
| category 영문 상수화 | ✅ 해결 | CHAPTER/SECTION/SUBSECTION/BODY/TOC/TABLE/IMAGE/TABLE_CAPTION/FIGURE_CAPTION |
| Row `id` 부여 | ⚠️ 부분 | `f"row_{seq}"` — 계획서 §36의 deterministic ID(`documentId+page+seq`)가 아니라 재파싱 시 추적 불가 |
| 이미지 dedup + 최소크기 필터 | ✅ 해결 | 406~414행 |
| 표 문자 수 집계 | ✅ 해결 | 376~379행 |
| `intentionally_removed_chars` 집계 | ⚠️ **집계만 하고 미사용** (5장 참고) |
| 문단 연쇄 병합 | ✅ 해결 | 718~722행 while 루프. 실측 결과 5개 조각이 1개로 정상 병합됨 |
| LLM before/after 문맥 실제 전달 | ✅ 해결 | 725~731행 |
| Hybrid PDF 페이지 처리 | ⚠️ 부분 (4장 참고) |
| `doc.close()` | ❌ 미반영 |
| prompt의 머리말 삭제 지시 제거 | ❌ 미반영 | 56행 Rule 4 그대로 |

---

## 2. 신규 치명 버그 (실행 즉시 실패)

### 🔴 NEW-1. `boldRatio` 미정의 → 첫 텍스트 블록에서 NameError

**위치:** 609행

```python
merged_blocks.append({
    "bbox": bbox,
    "text": block_text,
    "category": category,
    "max_size": max_size,
    "boldRatio": boldRatio,      # ← 이 이름은 파일 어디에도 정의되어 있지 않습니다
    ...
})
```

500행에 `is_bold = False`, 515행에 `is_bold = bool(s["flags"] & 2**4)`가 있을 뿐 **`boldRatio`라는 변수는 존재하지 않습니다.** 실측:

```
NameError: name 'boldRatio' is not defined
```

`extract_pdf()` 내부에 try가 없으므로 `__main__`의 except가 삼켜서 `{"status":"error"}`만 남습니다. **모든 PDF에서 100% 실패합니다.**

**수정안 —** 계획서 §8이 요구하는 것은 boolean이 아니라 **문자 수 가중 비율**이므로, 이 기회에 제대로 계산하십시오.

```python
max_size = 0
bold_chars = 0
total_chars = 0
font_family = None

for l in b["lines"]:
    line_text = ""
    for s in l["spans"]:
        text = s["text"]
        if not text.strip():
            line_text += text
            continue
        n = len(text.strip())
        total_chars += n
        if s["flags"] & 2**4:
            bold_chars += n
        if s["size"] > max_size:
            max_size = s["size"]
            font_family = s.get("font")
        line_text += text
    line_text = line_text.strip()
    if line_text:
        physical_lines.append(line_text)

boldRatio = round(bold_chars / total_chars, 2) if total_chars else 0.0
is_bold = boldRatio >= 0.6
```

그리고 `font` 필드에 `family`도 함께 담으십시오(계획서 §32).

---

### 🔴 NEW-2. `urllib` 전역 미import → LLM 분류기가 항상 조용히 실패

**위치:** 25행

```python
def classify_text_with_llm(text):
    try:
        ...
        req = urllib.request.Request(url, ...)   # ← urllib이 전역에 없음
```

파일 상단 import는 `sys, os, json, re` 뿐입니다. `import urllib.request`는 **43행 `refine_text_with_llm()` 함수 내부**에만 있으므로 그 함수의 지역 이름으로만 바인딩됩니다. 실측:

```
classify 내부 예외 -> NameError: name 'urllib' is not defined
반환값 -> {'category': 'BODY', 'confidence': 0.0}
```

39~40행의 광범위한 `except Exception`이 이 NameError를 삼키기 때문에 **오류 로그조차 남지 않습니다.**

**영향이 매우 큽니다.** AMBIGUOUS로 분류된 모든 블록이 예외 없이 `BODY`, `confidence 0.0`으로 확정됩니다. 즉 이번 개정의 핵심인 Phase 4가 **존재하지 않는 것과 동일**하며, 심지어 실패했다는 사실도 드러나지 않습니다.

**수정안:**

```python
# 파일 상단
import urllib.request
import urllib.error
```

그리고 실패를 은폐하지 마십시오.

```python
except Exception as e:
    return {"category": None, "confidence": 0.0, "error": str(e)}
```

호출부(835행)에서 `category`가 `None`이면 규칙 기반 결과를 유지하고 `stats["llm_classify_failed"] += 1`로 집계해야, 로컬 LLM 서버가 꺼져 있을 때 즉시 인지할 수 있습니다.

---

### ⚠️ 부수 문제 — LLM 엔드포인트가 두 개로 갈라져 있습니다

| 함수 | URL | 모델 |
|---|---|---|
| `classify_text_with_llm` | `127.0.0.1:11434` (Ollama) | `llama3.1` |
| `refine_text_with_llm` | `localhost:1234` (LM Studio) | `local-model` |

서로 다른 런타임을 가리키고 있어 한쪽은 반드시 죽습니다. 폐쇄망 환경에서 운용하시는 구성(Gemma 기반)에 맞춰 **상단 상수로 통일**하십시오.

```python
LLM_BASE_URL = os.environ.get("LOCAL_LLM_URL", "http://localhost:1234/v1/chat/completions")
LLM_MODEL    = os.environ.get("LOCAL_LLM_MODEL", "local-model")
```

또한 `classify`의 `timeout=10`은 로컬 GPU 추론에 짧습니다. `refine`과 동일하게 60~120초 수준으로 올리십시오.

---

## 3. 구조적 결함 (버그를 고쳐도 결과가 틀리는 문제)

### 🟠 STR-1. LLM 분류 결과가 hierarchy에 전혀 반영되지 않습니다 — 가장 중요

현재 처리 순서입니다.

```
페이지 루프
  └─ 규칙 분류 → hierarchy 문자열 생성 → rows.append()
        (AMBIGUOUS는 category="AMBIGUOUS" 상태로 hierarchy 계산)
   ↓ (문서 전체 완료 후)
LLM 배치 실행
  └─ rows[i]["category"] = "SECTION"    ← category만 바뀜
```

835행에서 category만 덮어쓸 뿐 **`current_chapter/section/subsection` 추적은 이미 끝났습니다.** 따라서

- LLM이 "SECTION"으로 판정한 블록 자신의 `hierarchy`는 여전히 이전 BODY 계층
- 그 뒤에 오는 모든 본문 row가 이 절에 소속되지 못함

즉 **LLM 분류를 성공시켜도 계층이 반영되지 않습니다.** 계획서 §53의 흐름(`Local LLM Classification → Hierarchy Builder`)과 순서가 뒤집혀 있습니다.

**수정안 — LLM 배치 이후 계층을 재구축하는 패스를 반드시 추가하십시오.**

```python
def rebuild_hierarchy(rows):
    ch = sec = sub = ""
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
            "chapter":    ch or None,
            "section":    sec or None,
            "subsection": sub or None,
            "path":       " > ".join(parts) if parts else None,
        }
    return rows

# LLM 배치 종료 직후 호출
rows = rebuild_hierarchy(rows)
rows = validate_hierarchy(rows)
```

이 함수 하나로 **계획서 §35(구조형 hierarchy) 미이행 항목도 동시에 해결**됩니다.

---

### 🟠 STR-2. 임계값 0.65 상향 + 죽은 LLM = 계획서가 풀려던 문제가 되레 악화

점수 상한은 `Font 0.25 + Bold 0.15 + Number 0.40 = 0.80`입니다. 여기에 확정 임계값이 **0.65**로 올라갔습니다. 계획서 3장 "문서 C"(장 12pt / 절 12pt / 항 10pt / 본문 10pt)를 시뮬레이션한 결과입니다.

| 블록 | score | 판정 |
|---|---:|---|
| 장 `2. 전력계통` 12pt bold | 0.70 | 확정 CHAPTER ✅ |
| 절 `2.1 MVDC` 12pt bold | 0.70 | 확정 SECTION ✅ |
| **절 `2.1 MVDC` 10pt 비bold** | **0.40** | **AMBIGUOUS → LLM** |
| **항 `2.1.1 발전기` 10pt 비bold** | **0.40** | **AMBIGUOUS → LLM** |
| 본문 `2. 다음과 같이 구성한다.` | 0.40 | AMBIGUOUS → LLM |

**본문 오탐과 진짜 제목이 정확히 같은 0.40 점수**를 받습니다. 즉 규칙 단계에서는 이 둘을 전혀 구분하지 못하고 전적으로 LLM에 의존하는 구조인데, 그 LLM이 NEW-2로 죽어 있어 **셋 다 BODY로 확정**됩니다. 계획서가 지목한 최악의 시나리오에서 v1보다 결과가 나빠졌습니다.

**수정안 두 가지를 함께 적용하십시오.**

1. **NumberScore를 계획서 §11의 25%로 되돌리고, 비어 있는 35%(Indent·Spacing·Context)를 실제로 채웁니다.** 지금은 Number가 40%를 독식해 다른 신호가 묻힙니다.

```python
# Font 25 / Bold 15 / Number 25 / Indent 10 / Spacing 10 / Context 15
if relative_size >= 1.3:    s += 0.25
elif relative_size >= 1.15: s += 0.15
elif relative_size > 1.0:   s += 0.08

s += 0.15 * boldRatio                      # 비율 그대로 반영

if number_depth > 0:        s += 0.25
if number_style in ("decimal", "korean_chapter"): s += 0.05

# Indent: 본문 기준 x0보다 왼쪽이면 제목 가능성 ↑
if bbox[0] <= profile_body_x0 + 2:  s += 0.10
elif bbox[0] > profile_body_x0 + page_width*0.05: s -= 0.10

# Spacing: 위 여백이 본문 행간의 1.5배 이상이면 제목 가능성 ↑
if space_before > profile_line_gap * 1.5:  s += 0.10

# Context: 직전 확정 heading의 번호와 연속되는가
if number_str and is_sibling_or_child(prev_heading_number, number_str):
    s += 0.15
```

`space_before`(직전 블록 y1과의 거리)와 `profile_body_x0`(본문 블록 x0의 최빈값)는 프로파일링 단계에서 한 번만 계산하면 됩니다. 계획서 §5가 요구한 Indent/Spacing Profile이 바로 이것입니다.

2. **번호 연속성 검사(ContextScore)가 본문 오탐을 가장 확실하게 걸러냅니다.** 직전 제목이 `2.` 였다면 `2.1`은 자식, `3.`은 형제로 강하게 지지되지만, 본문 문장의 `2. 다음과 같이…`는 이미 소비된 번호이므로 지지받지 못합니다. 폰트 정보가 무력한 문서 C에서 유일하게 작동하는 신호입니다.

---

### 🟠 STR-3. 문장 종결 감점이 제목을 오탐합니다

**위치:** 575행

```python
if block_text.endswith(("다.", "함.", "음.", "다", "함", "음", "다 ", "함 ", "음 ")):
    heading_score -= 0.25
```

**단일 음절 `"다"`, `"음"`, `"함"`을 종결로 간주**하는 것이 문제입니다. 실측:

| 제목 | 감점 여부 |
|---|:--:|
| `2.4 소음` | **-0.25** ❌ |
| `3. 결함` | **-0.25** ❌ |
| `1.2 방음` | **-0.25** ❌ |
| `2.1 다음` | **-0.25** ❌ |
| `3. 진동 및 소음` | **-0.25** ❌ |
| `4.1 시험 포함` | **-0.25** ❌ |

기술문서에서 흔한 명사(소음·방음·결함·포함·다음)가 전부 걸립니다. 0.65 임계값과 겹치면 확정 제목이 AMBIGUOUS로 강등되고, 그다음 죽은 LLM을 만나 BODY가 됩니다.

**수정안 — 종결 어미는 마침표 또는 서술형 어간과 함께 판정해야 합니다.**

```python
SENTENCE_END = re.compile(
    r'(?:[.!?]|(?:이다|한다|된다|있다|없다|하였다|였다|한다\.|음|함)\s*\.)\s*$'
)
if SENTENCE_END.search(block_text):
    heading_score -= 0.25
```

`"2.4 소음"`은 마침표가 없어 통과하고, `"…소음이 발생한다."`는 정상 감점됩니다.

711행·721행의 병합 종료 조건도 같은 튜플을 쓰므로 함께 교체하십시오.

---

### 🟠 STR-4. 다단 경계 판정 로직이 뒤집혀 있습니다

**위치:** 471행

```python
for idx, (c_start, c_end) in enumerate(columns):
    if c_start - (page_width*0.05) <= x0 <= c_end + (page_width*0.05):
        col_idx = idx
        break
```

`columns = [(0, split), (split, page_width)]`인데 **왼쪽 단 범위에 +5% 여유를 주고 먼저 검사**하므로, 오른쪽 단 시작 부근의 블록이 왼쪽 단으로 흡수됩니다. `page_width=595, split=300` 실측:

| x0 | 배정된 col | 정답 |
|---:|:--:|:--:|
| 299 | 0 | 0 ✅ |
| 300 | 0 | **1** ❌ |
| 310 | 0 | **1** ❌ |
| 325 | 0 | **1** ❌ |
| 330 | 1 | 1 ✅ |

오른쪽 단 첫 문단들이 왼쪽 단 중간에 끼어들어 **읽기 순서가 뒤섞입니다.**

**수정안:** 경계는 여유 없이 단순 비교로 처리하십시오.

```python
def get_reading_order(b):
    x0, y0 = b["bbox"][0], b["bbox"][1]
    if len(columns) > 1:
        col_idx = 0 if x0 < split else 1
        return (col_idx, y0, x0)
    return (0, y0, x0)
```

### 🟠 STR-5. `detect_columns()`가 단일 단 문서를 2단으로 오판합니다

```python
big = [g for g in gaps if g[0] > page_width * 0.15]
if not big: return [(0, page_width)]
split = xs[max(big, key=lambda x: x[0])[1]+1]
```

정렬된 x0 목록에서 **간격이 한 번이라도 페이지 폭의 15%를 넘으면 즉시 2단으로 확정**합니다. 595pt 문서에서 89pt입니다. 본문이 x0=72인 단일 단 문서에 중앙 정렬된 그림 캡션(x0=250) 하나만 있어도 조건이 충족되어 2단으로 오판하고, 그 캡션이 페이지 맨 뒤로 밀립니다.

**수정안 — 다단은 "양쪽 모두에 블록이 충분하고 수직으로 겹칠 때"만 성립합니다.**

```python
def detect_columns(blocks, page_width, page_height):
    tb = [b for b in blocks if b.get("type") == 0]
    if len(tb) < 8:
        return None
    xs = sorted(b["bbox"][0] for b in tb)
    gaps = [(xs[i+1]-xs[i], i) for i in range(len(xs)-1)]
    cand = [g for g in gaps if g[0] > page_width * 0.15]
    if not cand:
        return None
    split = xs[max(cand, key=lambda g: g[0])[1] + 1]

    # 조건 1: 분할점이 페이지 중앙 35~65% 구간
    if not (page_width*0.35 <= split <= page_width*0.65):
        return None
    left  = [b for b in tb if b["bbox"][0] <  split]
    right = [b for b in tb if b["bbox"][0] >= split]
    # 조건 2: 양쪽에 최소 3개씩
    if len(left) < 3 or len(right) < 3:
        return None
    # 조건 3: 수직 구간이 실제로 겹쳐야 함 (진짜 병렬 단)
    ly0, ly1 = min(b["bbox"][1] for b in left),  max(b["bbox"][3] for b in left)
    ry0, ry1 = min(b["bbox"][1] for b in right), max(b["bbox"][3] for b in right)
    overlap = min(ly1, ry1) - max(ly0, ry0)
    if overlap < page_height * 0.3:
        return None
    return split
```

`None`이면 단순 `(y0, x0)` 정렬로 되돌리는 것이 안전합니다. 또한 `detect_columns`가 지금은 페이지 루프 **안쪽에서 매 페이지 재정의**되고 있으니 모듈 최상단으로 빼십시오.

---

## 4. 계획서 항목별 재점검

| 계획서 | 요구사항 | v1 | v2 | 비고 |
|---|---|:--:|:--:|---|
| §5 | Document Profile (font family/bold·italic 비율/indent/spacing/numbering) | ⚠️ | ⚠️ | 여전히 **폰트 크기 빈도만**. indent·spacing 프로파일 없음 → STR-2의 전제 조건 |
| §6 | Body Font 추정 + `bodyFontConfidence` | ⚠️ | ⚠️ | 최빈값 단일 기준 유지, confidence 없음 |
| §7 | Relative Font Size | ✅ | ✅ | |
| §8 | 11개 Feature | ⚠️ | ⚠️ | 추가됨: Indent(571행, 단순 감점), SentenceEnding(575행, 오탐), Context(622~629행, AMBIGUOUS에만) / **여전히 없음: SpaceBefore·SpaceAfter·Position·boldRatio(변수 자체가 미정의)** |
| §9 | 번호 패턴 10종 | ⚠️ | ✅ | 로마숫자 포함 전 패턴 대응 |
| §10 | Number Depth 4단계 | ⚠️ | ✅ | depth 상한 제거 |
| §11 | HeadingScore 가중치 | ⚠️ | ⚠️ | Number가 여전히 0.40(계획 0.25). Spacing 0% |
| §12 | Heading Candidate만 LLM 전달 | ❌ | ✅ | AMBIGUOUS 구간(0.35~0.65) 도입 — 설계는 정확 |
| §13 | LLM 역할 5종 | ❌ | ⚠️ | 역할1 분류 ✅(단 NEW-2로 무력) / 역할3 복원 ✅ / **역할2 문단경계·역할4 구조검증 미구현** |
| §14 | LLM = 판정기 | ✅ | ✅ | |
| §15 | **LLM 입력에 metadata 동봉** | ❌ | ❌ | `classify_text_with_llm(text)` — **텍스트 한 줄만 전달.** 계획서가 명시한 fontSize·relativeFontSize·boldRatio·x0/y0·spaceBefore/After·number·numberDepth·previousHeading·nextHeadingCandidate 전부 누락 (5장 참고) |
| §16 | LLM 출력 JSON | ❌ | ⚠️ | classify는 JSON ✅ / repair는 평문 |
| §17·18 | Header/Footer 통계 제거 | ⚠️ | ✅ | 실사용 가능 수준 |
| §19 | Page Number 패턴 | ✅ | ✅ | |
| §20 | Column Detection | ⚠️ | ⚠️ | 클러스터링 도입은 ✅이나 STR-4·STR-5로 실사용 불가 |
| §21 | 표 별도 유지 | ✅ | ✅ | bbox 추가됨 |
| §22 | **표 Caption 연결** | ❌ | ❌ | `TABLE_CAPTION` 카테고리는 생겼지만 **표 row에 `caption` 필드가 없습니다.** 검출만 하고 연결이 없어 계획서 §22 미이행 |
| §23 | 그림 Caption 연결 | ❌ | ❌ | 동일 |
| §24·41 | 텍스트 레이어 검사 | ⚠️ | ⚠️ | 여전히 앞 10페이지 샘플 |
| §42 | Hybrid PDF 페이지별 처리 | ❌ | ⚠️ | 318행 추가 ✅. 단 조건이 `raw_chars == 0`이라 페이지 번호 하나만 있어도 통과하고, `status`가 `"미검토"`로 계획서의 `"unsupported"`/`reason` 형식과 불일치 |
| §26 | 문단 복원 다중 신호 | ❌ | ⚠️ | 연쇄 병합 ✅ / 판정은 여전히 종결문자 단독(font·x·spacing 미반영) |
| §27 | 원문 비교 fallback | ✅ | ✅ | |
| §28·29 | Text Conservation | ⚠️ | ✅ | 추가·삭제·치환 모두 차단 |
| §30 | Confidence 구조 | ❌ | ⚠️ | heading류는 headingScore 기반 산출 ✅ / **BODY·TABLE·IMAGE는 여전히 하드코딩 1.0**. `confidenceDetail`도 계획서의 layout/font/numbering/llm 4분할이 아니라 2개뿐 |
| §31 | 최상위 `profile` 블록 | ⚠️ | ⚠️ | `debug.documentProfile`에 bodyFontSize만. **fontClusters·numberingPatterns 없음** |
| §32 | Row 구조 | ❌ | ✅ | id·bbox·font·structure 모두 반영 (단 `font.family` 누락) |
| §33·34·38 | **Production / Debug JSON 분리 + 파일 저장** | ❌ | ❌ | 단일 JSON을 stdout으로만 출력. bbox·font·headingScore가 Production에 그대로 섞여 있음 |
| §35 | Hierarchy 구조형 | ❌ | ❌ | 여전히 `"A > B > C"` 문자열 |
| §36 | Deterministic ID | ❌ | ⚠️ | `row_{seq}` — 문서 식별자·페이지 미포함이라 재파싱 추적 불가 |
| §40 | processing status / 타임스탬프 | ❌ | ❌ | `startedAt`/`completedAt` 없음 |
| §44-6순위 | `validate_hierarchy()` | ❌ | ❌ | **함수는 만들었으나 본문이 `pass`뿐이고, 어디서도 호출되지 않습니다** (163~183행) |
| §44-7순위 | `validate_llm_output()` | ✅ | ✅ | |
| §46 | LLM 3파일 분리 | ❌ | ⚠️ | 함수는 2개로 분리 ✅ / 파일 분리·구조 검증기 미구현 |
| §49 | Quality Metrics | ⚠️ | ⚠️ | 여전히 `match_rate` 단일. headingAccuracy 등 없음 |

---

## 5. 계획서 §15 — 가장 큰 미이행 항목

계획서 15장은 **"LLM에 단순 text만 전달하지 않는다"**를 명시하고, 다음 metadata를 함께 넘기라고 요구합니다.

```json
{ "text": "2.3 전력 변환 장치", "page": 15,
  "fontSize": 12.0, "bodyFontSize": 10.0, "relativeFontSize": 1.2,
  "boldRatio": 1.0, "x0": 72, "spaceBefore": 18, "spaceAfter": 12,
  "number": "2.3", "numberDepth": 2,
  "previousHeading": "2. 전력계통", "nextHeadingCandidate": "2.4 전력 저장장치" }
```

현재 구현은 `classify_text_with_llm(block_text)` — **문자열 하나뿐**입니다.

이것이 왜 치명적이냐면, AMBIGUOUS로 넘어오는 블록은 정의상 **텍스트만으로는 판단이 불가능해서** 넘어온 것들이기 때문입니다. `"2.1 MVDC"`라는 문자열만 보고 LLM이 절인지 본문 시작인지 알 방법이 없습니다. 판단 근거를 제거한 채 판단을 위임하는 구조라, NEW-2를 고쳐 LLM이 살아나도 **정확도가 기대에 크게 못 미칠 것입니다.**

**수정안:**

```python
def classify_block_with_llm(meta):
    system = (
        "You are a document structure classifier for Korean technical PDFs. "
        "Given block metadata, classify into CHAPTER, SECTION, SUBSECTION, BODY, "
        "TABLE_CAPTION, or FIGURE_CAPTION. "
        'Return ONLY JSON: {"category": str, "confidence": float, "reasonCodes": [str]}'
    )
    payload = {
        "model": LLM_MODEL,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": json.dumps(meta, ensure_ascii=False)},
        ],
        "temperature": 0.0,
        "max_tokens": 200,
    }
    ...

# 호출부 — AMBIGUOUS 판정 시점에 metadata를 함께 적재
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
        "spaceBefore": round(space_before, 1),
        "spaceAfter": round(space_after, 1),
        "number": mb["number_info"]["number"],
        "numberDepth": mb["number_info"]["depth"],
        "numberStyle": mb["number_info"]["style"],
        "previousHeading": last_confirmed_heading,
        "nextHeadingCandidate": next_candidate_text,
    },
}
```

아울러 LLM 응답을 무조건 신뢰하지 마십시오(835행).

```python
VALID = {"CHAPTER","SECTION","SUBSECTION","BODY","TABLE_CAPTION","FIGURE_CAPTION"}
cat = res.get("category")
if cat in VALID and res.get("confidence", 0) >= 0.6:
    rows[r_idx]["category"] = cat
else:
    rows[r_idx]["category"] = "BODY"       # 규칙 기반 fallback
    stats["llm_classify_rejected"] += 1
```

---

## 6. 그 밖의 확인 사항

| # | 위치 | 내용 |
|---|---|---|
| 1 | 866~870행 | `intentionally_removed_chars`를 집계하지만 **match_rate 계산에서 쓰지 않습니다.** `denom = total_raw_chars - intentionally_removed_chars`로 바꿔야 1차 검수의 지적이 실제로 해소됩니다 |
| 2 | 584~589행 | Caption 검사가 **`is_toc`보다 먼저** 실행됩니다. 목차 페이지의 `"표 3-1 …"` 항목이 TOC가 아니라 TABLE_CAPTION이 됩니다. `is_toc` 분기를 앞으로 옮기십시오 |
| 3 | 163~183행 | `validate_hierarchy()`가 `pass`와 주석만 있는 빈 껍데기이며 호출되지도 않습니다. 계획서 §44 6순위는 **depth 건너뜀(1→3), 번호 역행, 고아 SUBSECTION** 탐지를 요구합니다 |
| 4 | 225행 | `seen_xrefs = set()`가 프로파일링 구간에 하나, 282행에 또 하나 있습니다. 225행은 사용되지 않는 죽은 코드입니다 |
| 5 | 482행 | `current_merged_block = None` — 어디에서도 쓰이지 않습니다 |
| 6 | 726~727행 | `before_context = rows[-1]["text"][-60:]` — 직전 row가 TABLE/IMAGE면 `"표 (Page 5)"`가 문맥으로 전달됩니다. `contentType == "text"`인 마지막 row를 찾아 쓰십시오 |
| 7 | 703~706행 | BODY·TABLE·IMAGE row의 confidence가 여전히 `1.0` 하드코딩입니다. 계획서 §30 취지상 BODY도 병합 여부·LLM 사용 여부에 따라 차등해야 합니다 |
| 8 | 318행 | Hybrid 판정이 `raw_chars == 0`입니다. 스캔 페이지에도 페이지 번호가 찍히는 경우가 많으므로 `raw_chars < 30` 정도가 적절하고, row에 `"status": "unsupported"`, `"reason": "NO_TEXT_LAYER"`를 계획서 §42 형식대로 넣으십시오 |
| 9 | 56행 | LLM prompt Rule 4의 머리말/꼬리말 삭제 지시가 남아 있습니다. Python이 이미 처리하므로(§17) 제거해야 원문 훼손 위험이 줄어듭니다 |
| 10 | 893행 | `doc.close()` 없음 (1차 지적 미반영) |
| 11 | 309행 | 진행률 계산이 `start_page` 기준이라 구간 지정(`main_start`) 사용 시 어긋납니다 (1차 지적 미반영) |
| 12 | 39·104행 | `except Exception`이 너무 광범위해 NEW-2 같은 코드 오류를 네트워크 오류로 위장합니다. `urllib.error.URLError`/`json.JSONDecodeError`만 잡고 나머지는 올리십시오 |

---

## 7. 권장 작업 순서

### 1단계 — 즉시 (2시간)
1. **NEW-1** `boldRatio` 실제 계산 추가 (문자 수 가중 비율)
2. **NEW-2** 파일 상단에 `import urllib.request` + LLM URL/모델 상수 통일 + 실패 은폐 제거
3. **STR-4** 컬럼 경계 비교를 `x0 < split` 단순 비교로 교체

이 3건으로 코드가 처음으로 정상 실행됩니다.

### 2단계 — 정확도 회복 (1일)
4. **STR-3** 문장 종결 정규식 교체 (`소음/결함/방음` 오탐 제거)
5. **STR-1** `rebuild_hierarchy()` 추가 + LLM 배치 직후 호출 → **§35 구조형 hierarchy 동시 해결**
6. **STR-5** `detect_columns()` 3중 조건 추가
7. `match_rate` 분모에 `intentionally_removed_chars` 반영
8. Caption 검사와 `is_toc` 분기 순서 교체

### 3단계 — 계획서 핵심 미이행 (2~3일)
9. **§15 LLM 입력 metadata 전면 적용** + 응답 whitelist 검증 — 이것 없이는 Phase 4가 형식만 갖춘 상태입니다
10. **§5 Indent/Spacing Profile 구현** → **§11 가중치를 계획서대로 재배분** (Number 0.40 → 0.25)
11. Context 점수에 **번호 연속성 검사** 도입 (문서 C 대응의 핵심 신호)
12. **§22·23 caption을 표/그림 row의 `caption` 필드로 실제 연결**

### 4단계 — 산출물 구조 (1~2일)
13. **§33·34·38 Production JSON / Debug JSON 분리 및 파일 저장** — 앱 연동 전에 반드시 확정
14. §36 deterministic ID (`{documentId}-p{page:03d}-s{seq:05d}`)
15. §40 `processing.startedAt/completedAt/parserVersion`
16. §31 `profile` 블록에 fontClusters·numberingPatterns·bodyFontConfidence
17. §44-6순위 `validate_hierarchy()` 실제 구현 및 호출

---

## 8. 총평

1차 지적 사항의 **반영 정확도는 높습니다.** 특히 `llm_future` 처리를 조건부 부착 방식으로 재설계한 점, 머리말/꼬리말에 숫자 정규화를 넣은 점, AMBIGUOUS 구간을 도입해 계획서 §12의 "모든 block을 LLM에 보내지 않는다" 원칙을 구현한 점은 계획서 의도를 정확히 읽은 결과입니다.

다만 이번 회차의 문제는 **새로 추가한 코드가 한 번도 실행되지 않은 채 제출되었다**는 점입니다. `boldRatio` 미정의와 `urllib` 미import는 PDF 한 개만 돌려봤어도 즉시 드러났을 오류입니다. 특히 두 번째는 `except Exception`에 삼켜져 **아무 증상 없이 기능만 사라지는** 형태라 더 위험합니다.

내용 면에서 가장 큰 공백은 **계획서 §15(LLM 입력 metadata)** 입니다. AMBIGUOUS 구간을 만들어 LLM에 넘기는 파이프라인은 완성했지만, 정작 판단 근거는 빼고 텍스트만 보내고 있어 Phase 4가 형식만 갖춘 상태입니다. 1단계 3건을 고친 뒤에는 §15를 다른 무엇보다 먼저 처리하시길 권합니다.

마지막으로, 실제 PDF 1~2개로 **각 단계 출력을 눈으로 확인하는 절차**를 개발 루프에 넣으시면 이번 같은 유형의 오류는 사라집니다. 계획서 §50이 20개 데이터셋을 요구한 이유이기도 합니다.
