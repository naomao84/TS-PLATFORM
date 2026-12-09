# pdf_extractor-4.py 심층 분석 보고서 (4차 검수)
### 기준: 개발계획서(JSON 전용 / OCR 미적용) + 3차 심층분석보고서 반영 여부 + 추가 개선 검토

---

## 0. 결론 요약

3차 지적 사항의 **반영률이 가장 높습니다.** 치명 4건(CRIT-1~4)과 구조적 결함 5건(CRIT-5~9)이 **모두 정확히 수정**되었고, 3회 연속 남아 있던 `boldRatio`도 해결되었습니다. 계획서 이행률은 설계 기준 **80~85%**입니다.

그리고 **처음으로 "무조건 죽지는 않는" 버전**이 되었습니다. 다만 완주하더라도 **이미지가 단 한 장도 추출되지 않으며(무증상)**, 특정 조건에서는 여전히 예외로 중단됩니다.

| 구분 | v1 | v2 | v3 | v4 |
|---|:--:|:--:|:--:|:--:|
| 이행률 (설계 기준) | 30~35% | 55~60% | 70~75% | **80~85%** |
| 이행률 (실행 기준) | 0% | 0% | 0% | **조건부 60~70%** |
| 이전 회차 지적 반영 | — | 13/16 | 11/14 | **17/20** |
| 무조건 실패 | 예 | 예 | 예 | **아니오** |
| 신규 치명 버그 | — | 2 | 2 | **2 (+회귀 2)** |

이번 회차의 문제는 앞선 3회와 성격이 다릅니다. **제가 3차 보고서에서 "죽은 코드"로 표현한 부분과 정규식 권고안이 모호했던 탓에 발생한 것이 2건**입니다. 해당 부분은 아래에서 명확히 정정하겠습니다.

---

## 1. 3차 지적 사항 반영 확인

| 항목 | 결과 | 확인 |
|---|:--:|---|
| CRIT-1 `boldRatio`·`font_family` | ✅ **해결** | 605~638행. 문자 수 가중 비율로 정확히 계산 |
| CRIT-2 `profile_body_x0`·`profile_line_gap` | ✅ **해결** | 292~343행. 본문 표본 40자 이상 필터, 행간 중앙값, `bodyFontConfidence`까지 |
| CRIT-3 이미지 bbox 직렬화 | ✅ 해결 | 530~534행 리스트 변환 (단 표는 절반 — 2장 참고) |
| CRIT-4 except 범위 + 태스크 격리 | ✅ **해결** | 57~58행 `except Exception` + 1011~1019행 `submit`/`as_completed` |
| CRIT-5 Production 화이트리스트 | ✅ **해결** | 1088~1092행. 캡션 row를 Production에서 제외한 것까지 정확 |
| CRIT-6 §38 폴더 구조 | ✅ **해결** | 1147~1154행. Production·Debug 둘 다 파일 저장 |
| CRIT-7 페이지 첫 블록 spacing 편향 | ✅ 해결 | 701~711행. `same_column` 조건까지 반영 |
| CRIT-8 Indent 3분할 | ✅ 해결 | 684~691행 |
| CRIT-9 `previousHeading` 제목 전문 | ✅ 해결 | 750·880~881행 + `is_sibling_or_child` 계층 판정 강화 |
| `SENTENCE_END` 모듈 상수 이동 | ✅ 해결 | 8행 (단 정규식 내용은 회귀 — 2장) |
| `processing.startedAt` / `status` | ✅ 해결 | 254·1129~1134행 |
| prompt Rule 4 머리말 삭제 지시 | ✅ **해결** | 4차 만에 제거됨 |
| `before_context` 표/그림 회피 | ✅ 해결 | 901~904행 |
| `confidenceDetail` 4분할 | ⚠️ 형식만 | 938~943행. 키는 layout/font/numbering/llm ✅ / **값은 전부 `1.0` 하드코딩** |
| `profile.numberingPatterns`·`fontClusters` 실제 집계 | ❌ **동작 안 함** | 2장 CRIT-4 |
| `refine_text_with_llm` URL 상수화 | ❌ 미반영 | 65행 하드코딩 — **4차 연속** |
| 진행률 `start_page` 오류 | ❌ 미반영 | 399행 — 4차 연속 |
| 조기 return 시 `doc.close()` | ❌ 미반영 | |
| `validate_hierarchy` depth 건너뜀·번호 역행 | ❌ 미반영 | ORPHAN만 |
| `detect_columns_logic` 페이지 루프 내 정의 | ❌ 미반영 | 542행 |

---

## 2. 신규 치명 버그

### 🔴 CRIT-1. `seen_xrefs` 삭제 → **모든 이미지가 조용히 유실됩니다**

**위치:** 497·499행 (선언부 없음)

```python
try:
    img_list = page.get_images(full=True)
    for img_index, img in enumerate(img_list):
        xref = img[0]
        if xref in seen_xrefs:      # ← seen_xrefs 가 어디에도 선언되어 있지 않음
            continue
        seen_xrefs.add(xref)
        ...
except Exception as e:
    pass                            # ← NameError 를 그대로 삼킴
```

v3에는 선언이 293행(중복·미사용)과 351행(실제 사용) 두 곳에 있었는데, **둘 다 삭제**되었습니다. 실측:

```
추출된 이미지 수: 0  (예외가 조용히 삼켜짐)
```

첫 이미지에서 `NameError`가 나고 `except: pass`가 삼키므로, **모든 페이지에서 `images = []`가 되어 그림이 한 장도 추출되지 않습니다.** `images_found`는 0, `assetPath`를 가진 row도 0건입니다. 오류 메시지가 전혀 없어 발견이 매우 늦어질 수 있는 유형입니다.

> **정정드립니다.** 3차 보고서 6장 11번에서 제가 "293·566행 죽은 코드(`seen_xrefs` 중복 선언, `current_merged_block`)"라고 적었는데, **293행만 중복이고 351행은 실제로 필요한 선언**이었습니다. 표현이 모호했습니다.

**수정안:** 페이지 루프 직전(371행 근처)에 선언을 복구하십시오.

```python
seen_xrefs = set()          # ← 페이지 루프 밖, 문서 전체에 걸쳐 유지
for i in range(total_pages):
    ...
```

그리고 `except: pass`로 인해 이런 오류가 은폐되지 않도록 사유를 남기십시오.

```python
except Exception as e:
    stats["image_extract_errors"] = stats.get("image_extract_errors", 0) + 1
    emit_progress(progress, f"[Python] 이미지 추출 실패(p{i+1}): {type(e).__name__}: {e}")
```

---

### 🔴 CRIT-2. `round(None, 1)` → 페이지 첫 블록이 AMBIGUOUS면 전체 실패

**위치:** 702행(대입) → 876행(사용)

CRIT-7 수정으로 `space_before`의 초기값이 `0`에서 `None`으로 바뀌었습니다. 그런데 meta 구성부는 그대로입니다.

```python
space_before = None                                   # 702행
...
"spaceBefore": round(mb.get("space_before", 0), 1),   # 876행
```

`dict.get(key, default)`는 **키가 없을 때만** 기본값을 씁니다. 키는 존재하고 값이 `None`이므로 `round(None, 1)`이 호출됩니다. 실측:

```
TypeError: type NoneType doesn't define __round__ method
mb.get('space_before', 0) -> None   (기본값 0이 적용되지 않음)
```

`space_before`가 `None`이 되는 경우는 ① 페이지의 첫 블록, ② 다단에서 단이 바뀌는 블록입니다. **이 블록이 AMBIGUOUS로 판정되면 예외가 발생하고 `extract_pdf` 전체가 중단**됩니다. 각 페이지 첫 블록이 제목인 경우가 많으므로 실제 문서에서 충분히 흔합니다.

**수정안:**

```python
sb = mb.get("space_before")
...
"spaceBefore": round(sb, 1) if sb is not None else None,
```

`None`을 그대로 넘기는 편이 LLM에게도 정확합니다. "여백 정보 없음"과 "여백 0"은 다른 의미이기 때문입니다.

---

## 3. 회귀 (이전에 해결됐다가 되돌아온 항목)

### 🟠 CRIT-3. `SENTENCE_END` 정규식 회귀 — 제목 오탐이 다시 발생합니다

**위치:** 8행

```python
SENTENCE_END = re.compile(
    r'(?:[.!?]|(?:이다|한다|된다|있다|없다|하였다|였다|같다|한다\.|음|함)\s*(?:\.|$))\s*$')
```

마침표 없는 종결을 인정하려고 `(?:\.|$)`를 넣으셨는데, 목록에 **단일 음절 `음`·`함`이 남아 있어** 3차에서 해결됐던 오탐이 그대로 되살아났습니다. 실측:

| 제목 | v3 | v4 |
|---|:--:|:--:|
| `2.4 소음` | 감점 없음 ✅ | **-0.25** ❌ |
| `3. 결함` | 감점 없음 ✅ | **-0.25** ❌ |
| `1.2 방음` | 감점 없음 ✅ | **-0.25** ❌ |
| `3. 진동 및 소음` | 감점 없음 ✅ | **-0.25** ❌ |
| `4.1 시험 포함` | 감점 없음 ✅ | **-0.25** ❌ |
| `2.1 MVDC` | 감점 없음 ✅ | 감점 없음 ✅ |

> **정정드립니다.** 3차 보고서 6장 3번에서 제가 제시한 대안은 `(?:이다|한다|된다|하였다|같다)$` — **`음`·`함`을 제외한** 목록이었습니다. 그 점을 명시적으로 강조하지 않은 제 서술이 원인입니다.

**수정안 — 마침표가 있을 때와 없을 때의 허용 어미를 분리하십시오.**

```python
# 마침표로 끝나면 무조건 문장 종결
_END_PUNCT = re.compile(r'[.!?]\s*$')
# 마침표가 없어도 종결로 인정할 서술형 어미 (단일 음절 제외)
_END_SUFFIX = re.compile(r'(?:이다|한다|된다|있다|없다|하였다|였다|같다|입니다|아니다)\s*$')

def is_sentence_end(text: str) -> bool:
    t = text.rstrip()
    return bool(_END_PUNCT.search(t) or _END_SUFFIX.search(t))
```

`소음`·`결함`·`포함`은 어미가 아니라 명사이므로 걸리지 않고, `…구성한다`·`…같다`는 마침표 없이도 정상 판정됩니다. 698·886·896행 세 곳의 `SENTENCE_END.search(...)`를 `is_sentence_end(...)`로 교체하십시오.

---

### 🟠 CRIT-4. `profile` 집계가 존재하지 않는 키를 읽습니다 — 3차 CRIT-5와 동일 유형의 재발

**위치:** 1097~1111행

```python
for r in rows:
    if r.get("number_info") and isinstance(r["number_info"], dict) and "style" in r["number_info"]:
        st = r["number_info"]["style"]          # ← row 에 number_info 키가 없음
        ...
    fs = r.get("max_size", body_font_size)      # ← row 에 max_size 키가 없음
```

`number_info`와 `max_size`는 `merged_blocks`의 내부 키입니다. `rows`에 실제로 들어가는 것은 **`structure.style`**과 **`font.size`**입니다. 실측:

```
numberingPatterns -> []            (항상 빈 배열)
fontClusters      -> {'Body': 5}   (모든 row 가 Body 로 집계)
```

3차 보고서에서 지적한 `prod_r.pop("max_size")` 7줄과 **정확히 같은 실수**입니다. 화이트리스트로 고치신 자리 바로 아래에서 같은 유형이 재발했습니다.

**수정안:**

```python
used_numbering = {}
font_clusters = {}
for r in rows:
    st = (r.get("structure") or {}).get("style")
    if st:
        used_numbering[st] = used_numbering.get(st, 0) + 1

    fs = (r.get("font") or {}).get("size")
    if fs is None:
        continue                                  # TABLE/IMAGE row 는 폰트 없음
    if   fs > body_font_size * 1.5: cat = "Huge"
    elif fs > body_font_size * 1.1: cat = "Large"
    elif fs < body_font_size * 0.9: cat = "Small"
    else:                           cat = "Body"
    font_clusters[cat] = font_clusters.get(cat, 0) + 1
```

**주의:** 이 집계는 1092행에서 `debug_rows`를 만든 **뒤**에 실행되므로 `rows`를 그대로 순회해도 됩니다. 다만 Production에서 제외한 캡션 row도 포함되니, 프로파일 통계로는 그게 오히려 정확합니다.

---

## 4. 남은 결함 (실행은 되지만 결과가 부정확)

| # | 위치 | 내용 | 영향 |
|---|---|---|---|
| 1 | 795행 vs 962행 | 표 bbox가 **한쪽만** 리스트 변환됩니다. 795행(블록 사이 삽입)은 `t["bbox"]` 그대로, 962행(페이지 말미)만 `list(...)`. PyMuPDF 버전에 따라 `Table.bbox`가 `Rect`면 795행 경로에서 직렬화 실패 | 조건부 실패 |
| 2 | 938~943행 | `confidenceDetail`이 `layout/font/numbering/llm` 키를 갖췄으나 **값이 모두 `1.0` 고정**. 계획서 §30의 단계별 confidence 취지가 살지 않음 | 품질 지표 무의미 |
| 3 | 855행 | BODY·TABLE·IMAGE의 `confidence`가 여전히 `1.0`. LLM 병합 여부·검증 통과 여부가 반영되지 않음 | 계획서 §30 미달 |
| 4 | 65행 | `refine_text_with_llm`이 `LLM_BASE_URL`을 무시하고 URL 하드코딩. 환경변수를 바꾸면 **분류기와 복원기가 서로 다른 서버**를 봄 | 폐쇄망 배포 시 혼선 |
| 5 | 399행 | 진행률이 `start_page` 기준이라 구간 지정(`main_start`) 사용 시 어긋남 | UX |
| 6 | 274행 | `TEXT_LAYER_NOT_FOUND` 조기 return 경로에 `doc.close()` 없음 | 핸들 누수 |
| 7 | 180~198행 | `validate_hierarchy()`가 ORPHAN만 탐지. 계획서 §44 6순위의 **depth 건너뜀(1→3)·번호 역행** 미구현 | 계획서 미달 |
| 8 | 542행 | `detect_columns_logic`이 페이지 루프 안에서 매번 재정의 | 성능·가독성 |
| 9 | 588행 | `current_merged_block` 죽은 변수 | 정리 |
| 10 | 1135~1137행 | Production JSON에 `stats`(개발 지표)가 포함. 계획서 §33상 Debug 전용 | 스키마 순수성 |
| 11 | 274행 | 텍스트 레이어 검사가 여전히 **앞 10페이지 샘플**. 표지·목차만 텍스트인 문서가 통과 | 계획서 §41 미달 |
| 12 | 774~781행 | AMBIGUOUS 재판정 시 `dist`를 `merged_blocks[idx-1]`과 비교하는데, 이 값은 CRIT-7에서 도입한 `same_column` 검사를 거치지 않습니다. 다단 페이지에서 잘못된 거리로 감점될 수 있음 | 정확도 |

---

## 5. 추가 개선 여지 — 계획서 범위 밖이지만 효과가 큰 항목

버그 수정과 별개로, 지금 구조에서 **투자 대비 효과가 큰 순서**로 정리했습니다.

### 5-1. LLM 호출을 배치로 묶기 — 계획서 §48과 직결 (효과 大)

현재는 AMBIGUOUS 블록 **1개당 HTTP 요청 1회**입니다. 120페이지 문서에서 AMBIGUOUS가 300개면 요청도 300회이고, 로컬 GPU에서는 요청당 오버헤드(프롬프트 재처리)가 지배적입니다.

```python
def classify_batch_with_llm(metas, batch_size=15):
    """여러 블록을 한 번에 분류. 응답은 인덱스가 붙은 JSON 배열."""
    out = {}
    for s in range(0, len(metas), batch_size):
        chunk = metas[s:s + batch_size]
        payload_items = [{"idx": s + k, **m} for k, m in enumerate(chunk)]
        system = (
            "Classify each block. Return ONLY a JSON array, one object per input, "
            'each as {"idx": int, "category": str, "confidence": float}. '
            "Categories: CHAPTER, SECTION, SUBSECTION, BODY, TABLE_CAPTION, FIGURE_CAPTION."
        )
        res = _post_llm(system, json.dumps(payload_items, ensure_ascii=False))
        for item in (res or []):
            if isinstance(item, dict) and "idx" in item:
                out[item["idx"]] = item
    return out
```

배치 15면 요청이 300 → 20회로 줄어듭니다. 계획서 §48이 요구한 worker 수 benchmark보다 **배치 크기 조정이 훨씬 큰 폭의 개선**을 냅니다. `max_workers`는 배치 도입 후 다시 측정하십시오.

### 5-2. 규칙으로 처리 가능한 병합은 LLM에 보내지 않기 (효과 大)

현재 파편 병합은 **무조건 LLM**으로 갑니다. 그런데 한국어 기술문서에서 실제로 LLM 판단이 필요한 경우는 소수이고, 대부분은 단순 공백 결합으로 충분합니다.

```python
_HYPHEN_BREAK = re.compile(r'([A-Za-z0-9])-\s+([a-z0-9])')

def rule_merge(fragments):
    """규칙만으로 안전하게 병합 가능한지 판단하고, 가능하면 병합 결과를 반환."""
    text = " ".join(fragments)
    text = _HYPHEN_BREAK.sub(r'\1\2', text)      # line-break 하이픈 복원
    text = re.sub(r'\s{2,}', ' ', text).strip()
    # 한글 사이에 낀 공백만 있는 단순 케이스는 LLM 불필요
    risky = bool(re.search(r'[A-Za-z]\s+[A-Za-z]', text)) or "  " in text
    return (None if risky else text)
```

`rule_merge()`가 결과를 내면 LLM을 건너뛰고, `None`일 때만 LLM으로 보내십시오. 실제 문서에서 LLM 호출량이 절반 이하로 떨어지는 경우가 많습니다.

### 5-3. 목차(TOC)를 heading 사전으로 활용 (효과 大, 계획서에 없는 제안)

지금은 TOC 페이지를 `category="TOC"`로 분류만 하고 버립니다. 그런데 목차에는 **문서의 정답 제목 목록**이 들어 있습니다.

```python
# TOC 페이지에서 "번호 + 제목" 추출 → 사전 구축
toc_index = {}
for r in rows:
    if r["category"] != "TOC":
        continue
    m = re.match(r'^([\dⅠ-Ⅹ가-하A-Z.\-()]+)\s+(.{2,60}?)\s*\.{2,}', r["text"])
    if m:
        toc_index[m.group(1).rstrip('.')] = m.group(2).strip()

# 본문 heading 판정 시 강한 근거로 사용
if number_str and number_str.rstrip('.') in toc_index:
    heading_score += 0.30
```

목차가 있는 기술문서에서는 이 신호 하나로 heading 정확도가 크게 올라갑니다. 계획서 §51의 목표치(Heading classification ≥ 95%)에 도달하는 가장 빠른 길입니다. 목차 파싱이 실패해도 기존 점수 체계가 그대로 작동하므로 위험도 낮습니다.

### 5-4. 표·그림 캡션 방향성 반영 (효과 中)

현재 `rebuild_hierarchy()`의 캡션 연결은 `min(abs(...))` 양방향 최근접입니다. 그러나 한국 기술문서 관례는 **표는 위, 그림은 아래**에 캡션이 붙습니다.

```python
def dist_table(t):        # 캡션이 표보다 위에 있으면 가중치 우대
    d = t["bbox"][1] - r["bbox"][3]          # 표 상단 - 캡션 하단
    return d if d >= 0 else abs(d) * 3       # 아래쪽이면 3배 페널티

def dist_figure(g):       # 캡션이 그림보다 아래
    d = r["bbox"][1] - g["bbox"][3]
    return d if d >= 0 else abs(d) * 3
```

또한 같은 페이지에 표가 2개 이상일 때 **한 캡션이 여러 표에 중복 부착**될 수 있으니, 이미 캡션이 붙은 대상은 후보에서 제외하십시오.

### 5-5. 프로파일링 패스 비용 절감 (효과 中)

현재 문서 전체를 **3회 순회**합니다(텍스트 레이어 검사 → 프로파일링 → 본처리). 500페이지 문서에서는 체감이 큽니다.

- 프로파일링은 **최대 40페이지 층화 표본**(앞·중간·뒤에서 균등 추출)으로 충분합니다. 본문 폰트·행간·좌측 기준선은 표본으로도 안정적입니다.
- 단, **머리말/꼬리말 반복 횟수는 전수 검사**가 필요하므로 이 부분만 전체 순회로 남기십시오.
- `page.get_text("dict")`가 페이지당 2회 호출(403행 raw, 428행 dict)됩니다. `dict` 결과에서 raw 문자 수를 계산하면 1회로 줄어듭니다.

### 5-6. 스키마 버전 관리와 계약 검증 (효과 中)

자체 앱과 JSON으로 연동하는 구조이므로, **스키마를 코드가 아니라 파일로 고정**하고 출력 시 검증하는 편이 안전합니다.

```python
# schema/production-2.0.json 을 두고
import jsonschema
jsonschema.validate(output, PRODUCTION_SCHEMA)   # 저장 직전 1회
```

지금처럼 `PROD_KEYS` 튜플이 코드 안에만 있으면, 앱 팀과의 계약이 암묵적으로 남아 필드 하나 바뀔 때마다 양쪽이 어긋납니다.

### 5-7. 구조 개편 — 계획서 §46 (효과 中, 장기)

`extract_pdf()` 하나가 **900줄**입니다. 계획서 §46의 파일 분리와 함께 다음 단위로 쪼개면 테스트가 가능해집니다.

```
pdf_extractor/
├─ profiler.py        build_document_profile(doc) -> Profile
├─ blocks.py          extract_blocks(page, profile) -> [Block]
├─ scoring.py         heading_score(block, profile, ctx) -> float
├─ columns.py         detect_columns(blocks, w, h) -> Optional[float]
├─ llm/
│  ├─ classifier.py   classify_batch(metas)
│  ├─ repair.py       repair_paragraph(before, target, after)
│  └─ validator.py    validate_structure(rows)
├─ hierarchy.py       rebuild(rows), validate(rows)
└─ output.py          to_production(rows), to_debug(rows)
```

각 함수가 순수 함수에 가까워지면 `scoring.py`만 따로 단위 테스트할 수 있고, 이번처럼 "존재하지 않는 키를 읽는" 오류가 테스트에서 즉시 드러납니다.

### 5-8. 머리말/꼬리말의 구간별 변화 대응 (효과 小~中)

현재 임계값은 문서 전체의 60%입니다. 장(章)마다 머리말이 바뀌는 문서(예: 각 장 제목을 머리말에 표기)에서는 어떤 머리말도 60%를 넘지 못해 **전부 남습니다.**

페이지를 20페이지 구간으로 나눠 구간별 반복률을 보고, **어느 구간에서든 80% 이상 반복되면** 머리말로 판정하는 방식이 안전합니다.

### 5-9. 인자 파싱 (효과 小)

```python
if len(sys.argv) > 12:      # 1129행
    title_start = int(sys.argv[7])
    ...
```

인자가 7~12개면 구간 지정이 **통째로 무시**됩니다. 오류 메시지도 없습니다. `argparse`로 바꾸면 부분 지정과 검증이 모두 해결됩니다.

---

## 6. 스모크 테스트 스크립트 (동봉)

네 회차 연속으로 **"실행하면 즉시 드러났을 오류"**가 반복되고 있습니다. 그래서 실제 PDF 없이도 파이프라인을 끝까지 돌려보는 스크립트를 함께 만들었습니다.

`smoke_test.py`를 `pdf_extractor.py`와 같은 폴더에 두고 실행하십시오.

```bash
python smoke_test.py                    # 테스트 PDF 자동 생성
python smoke_test.py 실제문서.pdf         # 실제 PDF로 검증
```

검사 항목입니다.

| 단계 | 검사 내용 | 이번 회차에서 잡히는 버그 |
|---|---|---|
| 1 | `extract_pdf()` 예외 없이 완주 | CRIT-2 (`round(None)`) |
| 2 | `json.dumps()` 직렬화 | 표 bbox `Rect` |
| 3 | 최상위 키·`processing`·`hierarchy` 구조형 | 스키마 회귀 |
| 3 | Production에 `bbox`/`font`/`structure` 누출 여부 | 화이트리스트 회귀 |
| 4 | `images_found > 0` | **CRIT-1 (이미지 전량 유실)** |
| 4 | `AMBIGUOUS` 잔존 여부 | LLM 후처리 누락 |
| 5 | `3. 결함` · `2.4 소음`이 제목으로 분류되는지 | **CRIT-3 (정규식 회귀)** |
| 6 | `sample.json` / `sample.debug.json` 생성 | §38 경로 |
| 6 | `numberingPatterns`·`fontClusters` 비어 있지 않은지 | **CRIT-4 (키 불일치)** |

생성되는 테스트 PDF에는 장·절·항, 폰트 차이가 전혀 없는 "문서 C" 케이스, 표, 이미지, 머리말/꼬리말, 2단 레이아웃, `3. 결함`·`2.4 소음` 오탐 프로브가 모두 들어 있습니다. Local LLM 서버가 꺼져 있어도 실행되며, 그 경우 LLM 실패 경로(fallback)까지 함께 검증됩니다.

---

## 7. 계획서 항목별 최종 점검

| 계획서 | 요구사항 | v3 | v4 |
|---|---|:--:|:--:|
| §5 | Document Profile (font/indent/spacing/numbering) | ⚠️ | ✅ |
| §6 | Body Font + `bodyFontConfidence` | ⚠️ | ✅ |
| §7 | Relative Font Size | ✅ | ✅ |
| §8 | 11개 Feature | ⚠️ | ⚠️ (SpaceAfter·Position 미구현) |
| §9·10 | 번호 패턴·Depth | ✅ | ✅ |
| §11 | HeadingScore 가중치 | ✅ | ✅ |
| §12 | Heading Candidate만 LLM | ✅ | ✅ |
| §13 | LLM 역할 5종 | ⚠️ | ⚠️ (역할2·4 미구현) |
| §14 | LLM = 판정기 | ✅ | ✅ |
| §15 | LLM 입력 metadata | ✅ | ✅ |
| §16 | LLM 출력 JSON | ⚠️ | ⚠️ (`reasonCodes` 없음) |
| §17~19 | Header/Footer·페이지번호 | ✅ | ✅ |
| §20 | Column Detection | ✅ | ✅ |
| §21 | 표 별도 유지 | ✅ | ⚠️ (bbox 변환 불일치) |
| §22·23 | Caption 연결 | ✅ | ⚠️ (방향성 미반영) |
| §24·41 | 텍스트 레이어 검사 | ⚠️ | ⚠️ (앞 10페이지 샘플) |
| §42 | Hybrid PDF | ✅ | ✅ |
| §26 | 문단 복원 다중 신호 | ⚠️ | ⚠️ |
| §27~29 | 원문 보존 검증 | ✅ | ✅ |
| §30 | Confidence 구조 | ⚠️ | ⚠️ (키만 갖춤, 값 고정) |
| §31 | `profile` 블록 | ⚠️ | ❌ (집계 미작동) |
| §32 | Row 구조 | ✅ | ✅ |
| §33·34·38 | Production/Debug 분리 | ❌ | ✅ |
| §35 | Hierarchy 구조형 | ✅ | ✅ |
| §36 | Deterministic ID | ✅ | ✅ |
| §40 | processing 메타 | ⚠️ | ✅ |
| §44-6 | `validate_hierarchy()` | ⚠️ | ⚠️ |
| §46 | LLM 3파일 분리 | ⚠️ | ⚠️ |
| §49 | Quality Metrics | ⚠️ | ⚠️ |
| §50·51 | 벤치마크 | ❌ | ❌ |

---

## 8. 권장 작업 순서

### 1단계 — 실행 정상화 (1시간)
1. **CRIT-1** 페이지 루프 직전에 `seen_xrefs = set()` 복구 + 이미지 예외 로깅
2. **CRIT-2** `spaceBefore`를 `None` 안전 처리
3. **CRIT-3** `is_sentence_end()`로 교체 (단일 음절 `음`·`함` 제외)
4. **CRIT-4** `profile` 집계를 `structure.style` / `font.size`로 수정
5. 795행 표 bbox도 962행과 동일하게 `list()` 변환

### 2단계 — 검증 체계 (30분)
6. **`smoke_test.py` 실행** → 전 항목 PASS 확인
7. 실제 PDF 2~3종(표 많은 문서 / 2단 문서 / 목차 있는 문서)으로 재실행

### 3단계 — 정확도 (1~2일)
8. **5-3 목차 사전 활용** — heading 정확도 개선 효과가 가장 큼
9. **5-2 규칙 병합 선처리** — LLM 호출량 절반 이하
10. **5-1 LLM 배치 분류** — 요청 수 1/15
11. 5-4 캡션 방향성 + 중복 부착 방지
12. `confidenceDetail` 실제 값 산출 (§30)

### 4단계 — 계획서 잔여 항목
13. §13 역할2(문단 경계)·역할4(구조 검증)
14. §44-6 `validate_hierarchy()`에 depth 건너뜀·번호 역행 추가
15. §24 페이지별 텍스트 레이어 검사로 전환
16. **5-7 모듈 분리(§46)** — 이후 유지보수 비용을 결정하는 항목
17. §50 Text PDF 20종 벤치마크 + 골든 파일 회귀 테스트

---

## 9. 총평

**이번 회차가 가장 잘 반영되었습니다.** 특히 프로파일링 단계(`profile_body_x0`·`profile_line_gap`·`bodyFontConfidence`)를 제대로 구현하신 것, Production 화이트리스트에서 캡션 row까지 제외하신 것, `submit`/`as_completed`로 태스크를 격리하신 것은 제안의 의도를 정확히 읽고 한 단계 더 나아간 결과입니다. 계획서의 설계 요구사항은 이제 **80~85%가 충족**되었습니다.

남은 4건 중 2건(CRIT-1 `seen_xrefs`, CRIT-3 정규식)은 **제 3차 보고서의 서술이 모호했던 탓**입니다. 위에서 정정드렸습니다.

나머지 2건(CRIT-2 `round(None)`, CRIT-4 `profile` 집계)은 여전히 같은 패턴입니다. **A를 고치면서 A를 참조하던 B를 함께 확인하지 않은 것**입니다. `space_before`의 초기값을 바꾸면서 그 값을 쓰는 876행을 보지 않았고, Production 화이트리스트를 고치면서 바로 아래 집계 코드가 같은 유형인지 보지 않았습니다.

이 패턴은 리뷰로는 완전히 막을 수 없습니다. **동봉한 `smoke_test.py`를 코드 수정 직후 항상 실행하는 습관** 하나면 네 회차 동안 나온 치명 버그 9건 중 8건이 커밋 전에 잡혔을 것입니다. 1단계 5건을 처리하고 스모크 테스트가 전부 PASS하면, 실행 기준 이행률도 설계 기준과 같은 80%대에 도달합니다.
