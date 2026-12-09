# pdf_extractor-3.py 심층 분석 보고서 (3차 검수)
### 기준: 개발계획서(JSON 전용 / OCR 미적용) + 2차 심층분석보고서 반영 여부

---

## 0. 결론 요약

**설계 측면에서는 이번 회차가 가장 큰 진전**입니다. 2차에서 지적한 구조적 결함 5건 중 4건이 해결되었고, 특히 계획서가 핵심으로 지목한 **§15(LLM 입력 metadata)**와 **§11(가중치 재배분)**이 제대로 반영되어, 계획서 3장의 "문서 C" 시나리오가 시뮬레이션상 정상 동작합니다.

그러나 **코드는 여전히 단 한 줄도 실행되지 않습니다.** 2차에서 지적한 `boldRatio` 미정의가 그대로 남아 있고, 이번에 새로 추가한 로직이 전제하는 변수 3개(`font_family`, `profile_body_x0`, `profile_line_gap`)가 **또다시 정의 없이 참조**되고 있습니다. 제안 코드 조각을 붙여넣으면서 그 조각이 전제한 **계산부를 함께 넣지 않은 것**이 3회 연속 반복되고 있습니다.

| 구분 | v1 | v2 | v3 |
|---|:--:|:--:|:--:|
| 계획서 이행률 (설계 기준) | 30~35% | 55~60% | **70~75%** |
| 계획서 이행률 (**실행 기준**) | 0% | 0% | **0%** |
| 미정의 변수 | 1건 | 2건 | **4건** |
| 이전 회차 지적 반영률 | — | 13/16 | **11/14** |

---

## 1. 2차 지적 사항 반영 확인

| 항목 | 결과 | 확인 |
|---|:--:|---|
| NEW-1 `boldRatio` 미정의 | ❌ **미반영** | 643·721행에 그대로. 게다가 `font_family`(720행)가 추가되어 문제가 확대 |
| NEW-2 `urllib` 전역 import | ✅ 해결 | 5~6행 |
| NEW-2 LLM URL/모델 상수화 | ⚠️ 절반 | 9~10행 상수 추가 ✅ / **`refine_text_with_llm`은 65행에서 `localhost:1234`를 그대로 하드코딩** — 환경변수를 바꾸면 분류기와 복원기가 서로 다른 서버를 봅니다 |
| NEW-2 실패 은폐 제거 | ⚠️ 절반 | `except`를 좁혔으나 오히려 새 위험 발생 (2장 CRIT-5) |
| STR-1 LLM 결과가 hierarchy에 미반영 | ✅ **해결** | `rebuild_hierarchy()` 신설 + 1009행에서 LLM 배치 직후 호출. §35 구조형 hierarchy도 동시 해결 |
| STR-2 가중치 재배분 | ✅ **해결** | Font 0.25 / Bold 0.15×비율 / Number 0.25+0.05 / Indent 0.10 / Spacing 0.10 / Context 0.15 — 계획서 §11과 일치 |
| STR-3 문장 종결 정규식 | ✅ 해결 | 662행. `2.4 소음`·`3. 결함` 오탐 제거 확인 |
| STR-4 컬럼 경계 비교 | ✅ 해결 | 557행 `0 if x0 < split else 1` |
| STR-5 `detect_columns` 3중 조건 | ✅ 해결 | 531~544행 (중앙 35~65% / 양쪽 3개 / 수직 겹침 30%) |
| §15 LLM metadata 전달 | ✅ **해결** | 828~842행. 계획서 예시와 거의 일치 |
| LLM 응답 whitelist 검증 | ✅ 해결 | 969~979행 + `llm_classify_rejected` 집계 |
| `match_rate` 분모 보정 | ✅ 해결 | 1014행 |
| Caption 검사 / `is_toc` 순서 | ✅ 해결 | 692행에서 TOC 우선 |
| §22·23 caption 실제 연결 | ✅ 해결 | `rebuild_hierarchy()` 내 225~249행에서 표/그림 row에 `caption` 부착 |
| §36 deterministic ID | ✅ 해결 | 1037행 `{doc}-p{page:03d}-s{seq:05d}` |
| §40 processing 블록 | ⚠️ 절반 | `completedAt`만. **`startedAt`·`status` 없음** |
| §44-6순위 `validate_hierarchy()` | ⚠️ 절반 | 호출은 되지만 ORPHAN 탐지만. depth 건너뜀·번호 역행 미구현 |
| §33·34·38 Production/Debug 분리 | ❌ **형식만** | 3장 CRIT-6 |
| `doc.close()` | ✅ 해결 | 1023행 (단 275행 조기 return 경로는 누락) |
| prompt Rule 4 머리말 삭제 지시 | ❌ 미반영 | 74행 그대로 |
| 진행률 `start_page` 오류 | ❌ 미반영 | 378행 그대로 |
| `before_context`가 표/그림 row일 수 있음 | ❌ 미반영 | 861행 그대로 |
| 죽은 코드 (`seen_xrefs` 293행, `current_merged_block` 566행) | ❌ 미반영 | |

---

## 2. 치명적 버그 (실행 즉시 실패)

AST 정적 분석으로 `extract_pdf()` 내부에서 **대입 없이 참조되는 이름 4개**를 확인했습니다.

```
=== extract_pdf 내 정의되지 않은 이름 ===
  boldRatio          참조 줄: [643, 721]
  font_family        참조 줄: [720]
  profile_body_x0    참조 줄: [652, 654]
  profile_line_gap   참조 줄: [671, 675]
```

### 🔴 CRIT-1. `boldRatio` / `font_family` — 3회 연속 미반영

583~605행 span 루프는 여전히 `max_size`와 `is_bold`만 계산합니다. 2차 보고서에서 드린 대체 코드가 반영되지 않았습니다. 첫 텍스트 블록에서 `NameError`가 발생하며, `is_bold`는 계산해 놓고 어디에서도 쓰지 않는 죽은 변수가 되었습니다.

**수정안 — 583~605행을 아래로 교체하십시오.**

```python
max_size = 0
bold_chars = 0
total_chars = 0
font_family = None

physical_lines = []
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
```

`row["font"]`에 `"family": mb["font_family"]`도 함께 넣으면 계획서 §32의 Row 구조가 완성됩니다.

---

### 🔴 CRIT-2. `profile_body_x0` / `profile_line_gap` — 프로파일링 단계 자체가 없습니다

652·654·671·675행이 이 두 값을 참조하지만, 287~327행 프로파일링 구간에서는 **폰트 크기 빈도와 머리말/꼬리말만** 수집합니다. 계획서 §5가 요구한 **Indent Profile / Spacing Profile이 구현되지 않은 채 소비만 하고 있는 상태**입니다.

**수정안 — 프로파일링 루프(300~315행)에 수집을 추가하고, 321행 뒤에서 확정하십시오.**

```python
# 루프 밖 초기화
x0_counts = {}
line_gaps = []

# 블록 루프 안 (type == 0 인 블록에 대해)
bbox = b.get("bbox", [0,0,0,0])
# 본문으로 보이는 블록만 표본에 넣는다 (짧은 제목·캡션 제외)
btext_len = sum(len(s.get("text","")) for l in b.get("lines",[]) for s in l.get("spans",[]))
if btext_len >= 40:
    x0_counts[round(bbox[0])] = x0_counts.get(round(bbox[0]), 0) + 1

# 같은 블록 내 인접 line 사이 간격 = 본문 행간
lines = b.get("lines", [])
for k in range(len(lines) - 1):
    gap = lines[k+1]["bbox"][1] - lines[k]["bbox"][3]
    if 0 < gap < 40:
        line_gaps.append(gap)

# 루프 종료 후
profile_body_x0 = (
    max(x0_counts.items(), key=lambda kv: kv[1])[0] if x0_counts else 0.0
)
line_gaps.sort()
profile_line_gap = line_gaps[len(line_gaps)//2] if line_gaps else body_font_size * 0.35
```

`profile_line_gap`은 평균보다 **중앙값**이 안전합니다. 표·캡션의 이상값이 평균을 크게 흔들기 때문입니다.

같은 위치에서 `bodyFontConfidence`(계획서 §6)도 함께 산출할 수 있습니다.

```python
total_font_chars = sum(font_counts.values())
body_font_confidence = round(font_counts[body_font_size] / total_font_chars, 2) if total_font_chars else 0.0
```

---

### 🔴 CRIT-3. 이미지 bbox가 JSON 직렬화 불가 (`fitz.Rect`)

**위치:** 510행 저장 → 775·932행 row 적재 → 1139행 `json.dumps`

```python
images.append({"bbox": image_rects[0], ...})   # 510행: fitz.Rect 객체
...
"bbox": img["bbox"],                           # 775행: Rect가 그대로 row에 들어감
```

`page.get_image_rects()`는 `fitz.Rect` **객체 리스트**를 반환합니다. 실측:

```
TypeError: Object of type Rect is not JSON serializable
```

765행에서 `img["bbox"].y0 if hasattr(img["bbox"], 'y0')`로 Rect 가능성을 이미 인지하고 계신데, 정작 row에는 변환 없이 넣고 있습니다. **이미지가 있는 PDF는 마지막 `json.dumps`에서 전부 실패**합니다.

**수정안 — 저장 시점에 리스트로 변환하십시오.**

```python
r_img = image_rects[0]
images.append({
    "bbox": [round(r_img.x0, 2), round(r_img.y0, 2), round(r_img.x1, 2), round(r_img.y1, 2)],
    "asset_path": asset_path,
})
```

그러면 765행의 `hasattr` 분기도 필요 없어집니다. 표의 `t.bbox`도 안전하게 `list(t.bbox)`로 감싸 두십시오.

---

### 🟠 CRIT-4. LLM 타임아웃 하나가 전체 작업을 중단시킵니다

**위치:** 55~58행 (좁힌 except) + 967행 (`executor.map`)

`classify_text_with_llm`은 이제 `URLError`와 `JSONDecodeError`만 잡습니다. 그런데 실측 결과:

```
socket.timeout is TimeoutError: True
TimeoutError is subclass of URLError: False
```

`urlopen(timeout=120)`이 만료되면 `TimeoutError`가 발생하는데 **이 예외는 잡히지 않습니다.** 응답이 오더라도 `result['choices'][0]`가 없으면 `KeyError`가 납니다.

그리고 `executor.map`은 지연 평가이므로, 예외가 난 태스크에 도달하는 순간 **for 루프 전체가 중단**됩니다. 실측:

```
받은 결과: 0
받은 결과: 1
>>> 전체 루프 중단: TimeoutError LLM timeout
```

즉 **500개 블록 중 3번째에서 타임아웃 한 번만 나도 나머지 497개가 통째로 유실**되고, `extract_pdf`에 try가 없으므로 `{"status":"error"}`만 남습니다. 로컬 LLM 환경에서 타임아웃은 드문 일이 아닙니다.

**수정안 두 가지를 함께 적용하십시오.**

```python
# 1) 광범위하게 잡되, 은폐하지 말고 사유를 남긴다
except Exception as e:
    return {"category": None, "confidence": 0.0, "error": f"{type(e).__name__}: {e}"}

# 2) map 대신 submit + as_completed 로 태스크별 격리
futures = {executor.submit(process_task, t): t for t in tasks}
for fut in concurrent.futures.as_completed(futures):
    try:
        r_idx, req, refined, is_valid = fut.result()
    except Exception as e:
        r_idx, req = futures[fut]
        refined, is_valid = {"category": None, "confidence": 0.0, "error": str(e)}, False
        stats["llm_task_failed"] = stats.get("llm_task_failed", 0) + 1
    ...
```

---

## 3. 구조적 결함

### 🟠 CRIT-5. Production / Debug JSON 분리가 실질적으로 작동하지 않습니다

**위치:** 1041~1050행

```python
prod_r = r.copy()
prod_r.pop("max_size", None)
prod_r.pop("font_family", None)
prod_r.pop("boldRatio", None)
prod_r.pop("relative_size", None)
prod_r.pop("heading_score", None)
prod_r.pop("space_before", None)
prod_r.pop("lines", None)
```

**이 7개 키는 row에 top-level로 존재하지 않습니다.** `merged_blocks`의 내부 키 이름이지, `rows`에 들어가는 키가 아닙니다. row의 실제 개발용 필드는 `bbox`, `font`, `structure`, `confidenceDetail`이며 **하나도 제거되지 않습니다.** 실측:

```
prod == debug ? True | 제거된 키 수: 0
prod에 남은 개발용 키: ['font', 'structure', 'bbox', 'confidenceDetail']
```

계획서 §39가 Debug로 보내라고 명시한 항목(bbox / font / fontSize / boldRatio / headingScore / numberPattern)이 그대로 Production JSON에 남습니다.

**수정안 — 제거가 아니라 화이트리스트 방식으로 만드십시오.** 필드가 추가돼도 Production이 오염되지 않습니다.

```python
PROD_KEYS = ("id", "seq", "page", "category", "hierarchy", "text",
             "contentType", "assetPath", "tableData", "caption",
             "confidence", "status", "reason")

prod_rows  = [{k: r[k] for k in PROD_KEYS if k in r} for r in rows]
debug_rows = [dict(r) for r in rows]
```

또한 `prod_r = r.copy()`는 얕은 복사라 `font`/`structure` 중첩 dict를 debug와 공유합니다. 위 방식으로 바꾸면 이 문제도 사라집니다.

---

### 🟠 CRIT-6. Debug JSON 저장 위치가 이미지 폴더입니다

**위치:** 1084~1090행

```python
assets_dir = os.path.join(workspace_path, ".assets", "images", pdf_basename)
debug_json_path = os.path.join(assets_dir, f"{pdf_basename}.debug.json")
```

계획서 §38의 폴더 구조는 다음과 같습니다.

```
documents/sample/
 ├─ output/
 │   ├─ sample.json
 │   └─ sample.debug.json
 └─ assets/images/
```

현재는 debug JSON이 **이미지 asset 폴더 안에** 저장되고, **Production JSON은 파일로 저장되지 않습니다**(stdout 전용). 자체 앱이 파일을 읽는 구조라면 지금 상태로는 연동이 불가합니다.

**수정안:**

```python
out_dir = os.path.join(workspace_path, "documents", pdf_basename, "output")
os.makedirs(out_dir, exist_ok=True)
with open(os.path.join(out_dir, f"{pdf_basename}.json"), "w", encoding="utf-8") as f:
    json.dump(output, f, ensure_ascii=False, indent=2)
with open(os.path.join(out_dir, f"{pdf_basename}.debug.json"), "w", encoding="utf-8") as f:
    json.dump(debug_output, f, ensure_ascii=False, indent=2)
```

---

### 🟠 CRIT-7. Spacing 점수가 매 페이지 첫 블록에 무상 가산됩니다

**위치:** 666~676행

```python
space_before = 0
if len(merged_blocks) > 0:
    prev_b = merged_blocks[-1]
    space_before = bbox[1] - prev_b["bbox"][3]
    if space_before > profile_line_gap * 1.5:
        heading_score += 0.10
elif i > 0:
    space_before = profile_line_gap * 2
    heading_score += 0.10          # ← 페이지 첫 블록은 무조건 +0.10
```

`merged_blocks`는 페이지마다 초기화되므로, **2페이지부터 모든 페이지의 첫 콘텐츠 블록이 조건 없이 +0.10**을 받습니다. 120페이지 문서라면 119개 블록에 편향이 걸립니다. 임계값 0.35(AMBIGUOUS) 근처의 본문이 불필요하게 LLM으로 넘어가 GPU 비용이 늘고, 0.65 근처에서는 오탐이 됩니다.

또한 다단 페이지에서는 `merged_blocks[-1]`이 **다른 단의 마지막 블록**일 수 있어 `space_before`가 음수나 페이지 높이만큼 커집니다.

**수정안:**

```python
space_before = None
if merged_blocks:
    prev_b = merged_blocks[-1]
    same_column = (len(columns) == 1) or \
                  ((bbox[0] < columns[0][1]) == (prev_b["bbox"][0] < columns[0][1]))
    if same_column:
        space_before = bbox[1] - prev_b["bbox"][3]

if space_before is not None and space_before > profile_line_gap * 1.5:
    heading_score += 0.10
# 페이지 첫 블록·단 전환 블록은 가산도 감산도 하지 않는다 (정보 없음)
```

---

### 🟠 CRIT-8. Indent 점수가 본문에도 가산됩니다

**위치:** 651~655행

```python
if bbox[0] <= profile_body_x0 + 2:
    heading_score += 0.10
```

`profile_body_x0`는 정의상 **본문의 좌측 기준선**이므로, 본문 블록도 이 조건을 만족해 +0.10을 받습니다. 제목과 본문을 구분하는 신호가 되어야 하는데 양쪽에 똑같이 주는 구조입니다.

계획서 §8의 Indent는 **제목이 본문보다 더 왼쪽에서 시작하거나, 들여쓰기 깊이가 계층과 대응**한다는 점을 보는 feature입니다.

**수정안 — 기준선 대비 상대 위치로 3분할하십시오.**

```python
dx = bbox[0] - profile_body_x0
if dx < -2:
    heading_score += 0.10          # 본문보다 왼쪽 → 상위 제목 가능성
elif dx <= 2:
    heading_score += 0.0           # 본문과 동일 → 중립
elif dx > page_width * 0.05:
    heading_score -= 0.10          # 깊이 들여쓴 목록/인용
```

---

### 🟡 CRIT-9. `previousHeading`에 제목이 아니라 번호가 들어갑니다

**위치:** 710행 / 840행

```python
last_confirmed_heading = number_str      # 710행: "2.1" 같은 번호 문자열
...
"previousHeading": last_confirmed_heading,   # 840행
```

계획서 §15의 예시는 `"previousHeading": "2. 전력계통"` — **제목 전문**입니다. LLM이 문서 흐름을 파악하려면 번호만으로는 부족합니다. 또한 폰트만으로 확정된 제목은 `number_str`이 `None`이라 이후 Context 점수가 계속 0이 됩니다.

**수정안 — 번호와 텍스트를 함께 보관하십시오.**

```python
last_confirmed_heading = {"number": number_str, "text": block_text[:80]}
...
# 점수 계산
if number_str and is_sibling_or_child(last_confirmed_heading.get("number"), number_str):
    heading_score += 0.15
# meta
"previousHeading": last_confirmed_heading.get("text", ""),
"previousHeadingNumber": last_confirmed_heading.get("number"),
```

덧붙여 `is_sibling_or_child()`가 **첫 자리 숫자만 비교**(685행)하므로 `2.1 → 3.` 같은 정상적인 장 전환에서는 가산이 없습니다. 계층 관계를 제대로 보려면 다음이 낫습니다.

```python
def is_sibling_or_child(prev_num, curr_num):
    if not prev_num or not curr_num: return False
    p = [int(x) for x in re.findall(r'\d+', prev_num)]
    c = [int(x) for x in re.findall(r'\d+', curr_num)]
    if not p or not c: return False
    if len(c) == len(p) + 1 and c[:len(p)] == p:      # 자식: 2 → 2.1
        return True
    if len(c) == len(p) and c[:-1] == p[:-1] and c[-1] == p[-1] + 1:  # 형제: 2.1 → 2.2
        return True
    if len(c) < len(p) and c[-1] == p[len(c)-1] + 1:  # 상위 복귀: 2.1.3 → 2.2
        return True
    return False
```

---

## 4. 새 가중치 검증 — 설계는 정확합니다

미정의 변수를 정상 구현했다고 가정하고 계획서 3장의 "문서 C"(장 12 / 절 12 / 항 10 / 본문 10pt)를 시뮬레이션한 결과입니다.

| 블록 | score | 판정 |
|---|---:|---|
| 절 `2.1 MVDC` 10pt 비bold, 여백O, 번호연속O | 0.65 | **확정 SECTION** ✅ |
| 절 `2.1 MVDC` 10pt 비bold, 여백X, 연속X | 0.40 | AMBIGUOUS → LLM ✅ |
| 항 `2.1.1 발전기` 10pt 비bold, 여백O, 연속O | 0.65 | **확정 SUBSECTION** ✅ |
| 본문 `2. 다음과 같이 구성한다.` | 0.30 | **BODY** ✅ |
| 본문 일반 단락(번호 없음) | 0.10 | BODY ✅ |

v2에서 진짜 제목과 본문 오탐이 **똑같이 0.40**이었던 문제가 해소되었습니다. 폰트 정보가 전혀 도움이 되지 않는 문서에서도 번호 연속성·여백·들여쓰기만으로 0.65를 넘기고, 본문 오탐은 문장 종결 감점으로 0.30까지 내려갑니다. **계획서 §11이 의도한 설계가 정확히 구현되었습니다.**

다만 이 결과는 CRIT-7·CRIT-8을 함께 고쳐야 실제로 재현됩니다. 지금 구조로는 본문에도 indent +0.10, 페이지 첫 블록에 spacing +0.10이 붙어 임계값 근처가 뭉개집니다.

---

## 5. 계획서 항목별 재점검

| 계획서 | 요구사항 | v2 | v3 | 비고 |
|---|---|:--:|:--:|---|
| §5 | Document Profile (indent / spacing / numbering) | ⚠️ | ⚠️ | **소비만 하고 수집이 없음** (CRIT-2) |
| §6 | `bodyFontConfidence` | ⚠️ | ⚠️ | 1057행 `1.0 # placeholder` |
| §7 | Relative Font Size | ✅ | ✅ | |
| §8 | 11개 Feature | ⚠️ | ⚠️ | 9개 도달 / SpaceAfter·Position 미구현. boldRatio는 참조만 |
| §9·10 | 번호 패턴·Depth | ✅ | ✅ | |
| §11 | HeadingScore 가중치 | ⚠️ | ✅ | 계획서와 일치 |
| §12 | Heading Candidate만 LLM | ✅ | ✅ | |
| §13 | LLM 역할 5종 | ⚠️ | ⚠️ | 역할1·3 ✅ / **역할2(문단경계)·역할4(구조검증) 미구현** |
| §14 | LLM = 판정기 | ✅ | ✅ | |
| §15 | LLM 입력 metadata | ❌ | ✅ | `previousHeading`이 번호인 점만 보정 필요 (CRIT-9) |
| §16 | LLM 출력 JSON | ⚠️ | ⚠️ | classify ✅ / repair는 평문. `reasonCodes` 미수집 |
| §17·18·19 | Header/Footer·페이지번호 | ✅ | ✅ | |
| §20 | Column Detection | ⚠️ | ✅ | 3중 조건 + 경계 비교 정상 |
| §21 | 표 별도 유지 | ✅ | ✅ | bbox는 `list()` 변환 필요 |
| §22·23 | Caption 연결 | ❌ | ✅ | `rebuild_hierarchy()`에서 처리 |
| §24·41 | 텍스트 레이어 검사 | ⚠️ | ⚠️ | 여전히 앞 10페이지 샘플 |
| §42 | Hybrid PDF | ⚠️ | ✅ | `raw_chars < 30` + `status: unsupported` + `reason` |
| §26 | 문단 복원 다중 신호 | ⚠️ | ⚠️ | 연쇄 병합 ✅ / 판정은 종결문자 단독 |
| §27·28·29 | 원문 보존 검증 | ✅ | ✅ | |
| §30 | Confidence 구조 | ⚠️ | ⚠️ | heading류 산출 ✅ / **BODY·TABLE·IMAGE는 여전히 1.0** / `confidenceDetail`이 계획서의 layout·font·numbering·llm 4분할이 아님 |
| §31 | `profile` 블록 | ⚠️ | ⚠️ | `fontClusters`는 원본 dict 그대로, `numberingPatterns`는 **문서와 무관한 하드코딩 리스트**(1056행) |
| §32 | Row 구조 | ✅ | ✅ | `font.family`만 누락 |
| §33·34·38 | Production/Debug 분리 | ❌ | ❌ | **형식만 존재, 실제 분리 안 됨** (CRIT-5·6) |
| §35 | Hierarchy 구조형 | ❌ | ✅ | |
| §36 | Deterministic ID | ⚠️ | ✅ | |
| §40 | processing 메타 | ❌ | ⚠️ | `startedAt`·`status` 누락 |
| §44-6순위 | `validate_hierarchy()` | ❌ | ⚠️ | ORPHAN만. depth 건너뜀(1→3)·번호 역행 미구현 |
| §46 | LLM 3파일 분리 | ⚠️ | ⚠️ | 함수 2개 분리 ✅ / 파일 분리·구조검증기 없음 |
| §49 | Quality Metrics | ⚠️ | ⚠️ | `match_rate` + `llm_classify_rejected`. headingAccuracy 등 없음 |
| §50·51 | 벤치마크 | ❌ | ❌ | |

---

## 6. 그 밖의 확인 사항

| # | 위치 | 내용 |
|---|---|---|
| 1 | 65행 | `refine_text_with_llm`이 `LLM_BASE_URL`을 쓰지 않고 URL을 하드코딩합니다. 환경변수 변경 시 분류기와 복원기가 갈라집니다 |
| 2 | 662행 | `SENTENCE_END`가 **블록 루프 안에서 매번 `re.compile`** 됩니다. 모듈 최상단 상수로 올리십시오 (블록 2만 개면 2만 번 컴파일) |
| 3 | 662행 | 정규식 두 번째 대안 `(?:이다\|한다\|…\|음\|함)\s*\.`이 첫 대안 `[.!?]`에 완전히 포섭됩니다. 실효 규칙은 "마침표·느낌표·물음표로 끝남" 하나뿐입니다. 마침표를 쓰지 않는 문서에서는 종결 판정이 전혀 작동하지 않으니, `(?:이다\|한다\|된다\|하였다\|같다)$`를 **마침표 없이도** 인정하는 대안으로 추가하십시오 |
| 4 | 845행 | 위 3번의 영향으로, 마침표 없이 `…한다`로 끝나는 문단이 "미완성"으로 판정되어 다음 블록과 계속 병합됩니다 |
| 5 | 1056행 | `numberingPatterns`가 문서 분석 결과가 아니라 고정 문자열 리스트입니다. `parse_numbering` 결과의 `style`을 집계하면 실제 값이 됩니다 |
| 6 | 1055행 | `fontClusters: list(font_counts.items())` — 클러스터가 아니라 원본 빈도표입니다. 계획서 §5의 "Heading Font Cluster"는 본문 대비 상대 크기별 그룹을 의미합니다 |
| 7 | 275행 | `TEXT_LAYER_NOT_FOUND` 조기 return 경로에 `doc.close()`가 없습니다 |
| 8 | 861행 | `before_context = rows[-1]["text"]` — 직전 row가 TABLE/IMAGE면 `"표 (Page 5)"`가 문맥으로 전달됩니다 (2차 미반영) |
| 9 | 378행 | 진행률 계산이 구간 지정(`main_start`) 시 어긋납니다 (2차 미반영) |
| 10 | 74행 | prompt Rule 4의 머리말/꼬리말 삭제 지시가 남아 있습니다 (2차 미반영) |
| 11 | 293·566행 | 죽은 코드 (`seen_xrefs` 중복 선언, `current_merged_block`) |
| 12 | 231~249행 | TABLE_CAPTION row가 표에 `caption`으로 복사되면서 **본문 row로도 그대로 남습니다.** 앱에서 캡션이 두 번 노출되므로 `linkedTo: <table_id>` 표시를 넣거나 Production에서 제외할지 정하셔야 합니다 |
| 13 | 815~818행 | BODY·TABLE·IMAGE의 confidence가 `1.0` 고정입니다. 계획서 §30 취지상 LLM 병합 여부·검증 통과 여부에 따라 차등해야 합니다 |

---

## 7. 권장 작업 순서

### 1단계 — 실행 가능하게 만들기 (2~3시간)
1. **CRIT-1** span 루프 교체 → `boldRatio`·`font_family` 계산
2. **CRIT-2** 프로파일링에 `profile_body_x0`·`profile_line_gap`·`bodyFontConfidence` 수집 추가
3. **CRIT-3** 이미지 bbox를 `[x0,y0,x1,y1]` 리스트로 변환
4. **CRIT-4** `except Exception` + `submit`/`as_completed`로 태스크 격리

> **이 4건을 고친 직후, 반드시 실제 PDF 1개로 끝까지 실행해 보십시오.** 3회 연속 미실행 상태로 제출되고 있습니다. `python pdf_extractor.py analyze sample.pdf ./workspace` 한 번이면 CRIT-1~3은 즉시 드러납니다.

### 2단계 — 점수 정확도 (반나절)
5. **CRIT-7** 페이지 첫 블록 무상 가산 제거 + 단 전환 시 spacing 미적용
6. **CRIT-8** Indent를 상대 위치 3분할로 변경
7. **CRIT-9** `previousHeading`에 제목 전문 저장 + `is_sibling_or_child` 계층 판정 강화
8. `SENTENCE_END`를 모듈 상수로 이동 + 마침표 없는 종결 어미 대안 추가

### 3단계 — 산출물 구조 (반나절)
9. **CRIT-5** Production row를 화이트리스트 방식으로 재작성
10. **CRIT-6** 계획서 §38 폴더 구조로 Production/Debug JSON 파일 저장
11. `processing.startedAt` / `status` 추가
12. `profile.numberingPatterns`·`fontClusters`를 실제 집계값으로 교체

### 4단계 — 남은 계획서 항목
13. §13 역할2(문단 경계 판정)·역할4(구조 검증) LLM 기능 추가
14. §44-6순위 `validate_hierarchy()`에 depth 건너뜀·번호 역행 탐지 추가
15. §30 confidence를 layout/font/numbering/llm 4분할로 확장
16. §46 `llm_heading_classifier.py` / `llm_paragraph_repair.py` / `llm_structure_validator.py` 파일 분리
17. §50 Text PDF 20종 벤치마크

---

## 8. 총평

**설계 판단은 계속 좋아지고 있습니다.** 특히 이번 회차에서 `rebuild_hierarchy()`를 LLM 배치 이후에 배치해 계획서 §53의 처리 순서를 바로잡은 점, LLM metadata를 계획서 §15 예시대로 채운 점, 가중치를 §11대로 재배분한 점은 계획서의 의도를 정확히 구현한 결과입니다. 시뮬레이션상 **계획서가 해결 대상으로 지목한 "문서 C" 시나리오가 실제로 풀립니다.**

문제는 **검증 절차가 없다는 점 하나로 수렴합니다.** 세 회차 연속으로 미정의 변수가 남았고, 이번에는 오히려 1개에서 4개로 늘었습니다. 제안 코드 조각(`heading_score += 0.15 * boldRatio`, `if space_before > profile_line_gap * 1.5`)만 반영하고, 그 조각이 전제한 **계산부를 함께 넣지 않은 것**이 공통 원인입니다. CRIT-5의 `prod_r.pop()` 7줄도 같은 유형입니다. 존재하지 않는 키를 지우고 있어 코드는 정상 동작하는 것처럼 보이지만 실제로는 아무 일도 하지 않습니다.

**코드 수정 후 실제 PDF 1개를 끝까지 돌려보는 절차를 개발 루프에 고정**하시면 이 유형의 문제는 다음 회차에 사라집니다. 지금 남은 항목 대부분은 설계가 아니라 배선(wiring) 문제이므로, 1단계 4건만 처리하면 계획서 이행률이 실행 기준으로도 70%대에 도달합니다.
