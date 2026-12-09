# -*- coding: utf-8 -*-
"""
DRM-Protected Excel Memory Direct Extractor via Windows COM / OLE Automation (pywin32 + PowerShell Fallback)
Connects to the running MS Excel process (Excel.Application / Running Object Table) in user RAM,
extracting decrypted cell values and hidden _APP_META snapshots in < 20ms using single bulk
SafeArray (.Value) marshaling per sheet (zero cell-by-cell COM loops that freeze Excel UI).
"""

import sys
import os
import re
import gc
import time
import json
import datetime
import subprocess


def serialize_cell_value(val):
    """
    Normalizes COM cell value (datetime, float, int, None, str) into JSON-safe string or number.
    """
    if val is None:
        return ""
    if isinstance(val, (datetime.datetime, datetime.date)):
        return val.strftime("%Y-%m-%d")
    if isinstance(val, bool):
        return "O" if val else ""
    if isinstance(val, float):
        if val.is_integer():
            return int(val)
        return round(val, 6)
    if isinstance(val, int):
        return val
    return str(val)


def commit_pending_excel_cell_edit():
    """
    If the user typed a value into a cell in MS Excel and switched to our app without pressing Enter,
    Excel remains in 'Cell Edit Mode' (window class 'EXCEL6' visible inside 'XLMAIN').
    While in Cell Edit Mode, Excel rejects COM calls (0x80010001 Call was rejected by callee)
    and does not flush the edited text to UsedRange.Value.
    This helper detects if 'EXCEL6' is visible and sends a non-intrusive VK_RETURN key message
    to commit the active cell edit immediately.
    """
    if os.name != "nt":
        return
    try:
        import ctypes
        from ctypes import wintypes

        user32 = ctypes.windll.user32
        WM_KEYDOWN = 0x0100
        WM_KEYUP = 0x0101
        VK_RETURN = 0x0D

        WNDENUMPROC = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
        committed_any = []

        def enum_child_proc(hwnd, lparam):
            try:
                if user32.IsWindowVisible(hwnd):
                    buf = ctypes.create_unicode_buffer(64)
                    user32.GetClassNameW(hwnd, buf, 64)
                    if buf.value == "EXCEL6":
                        user32.PostMessageW(hwnd, WM_KEYDOWN, VK_RETURN, 0)
                        user32.PostMessageW(hwnd, WM_KEYUP, VK_RETURN, 0)
                        committed_any.append(hwnd)
            except Exception:
                pass
            return True

        def enum_top_proc(hwnd, lparam):
            try:
                if user32.IsWindowVisible(hwnd):
                    buf = ctypes.create_unicode_buffer(64)
                    user32.GetClassNameW(hwnd, buf, 64)
                    if buf.value == "XLMAIN":
                        user32.EnumChildWindows(hwnd, WNDENUMPROC(enum_child_proc), 0)
            except Exception:
                pass
            return True

        user32.EnumWindows(WNDENUMPROC(enum_top_proc), 0)
        if committed_any:
            time.sleep(0.06)
    except Exception:
        pass


def restore_excel_interactivity(excel_app):
    """
    Ensures MS Excel is never left with Interactive=False or ScreenUpdating=False,
    which would make the Excel window appear frozen/unclickable to the user.
    """
    if excel_app is None:
        return
    try:
        if not excel_app.ScreenUpdating:
            excel_app.ScreenUpdating = True
    except Exception:
        pass
    try:
        if not excel_app.Interactive:
            excel_app.Interactive = True
    except Exception:
        pass
    try:
        if not excel_app.EnableEvents:
            excel_app.EnableEvents = True
    except Exception:
        pass


def read_meta_sheet_preview_fast(wb):
    """
    Reads ONLY the first cell (B2) of _APP_META to extract snapshotId, tabId, exportedAt
    via regex in < 1ms without parsing the entire multi-megabyte JSON snapshot.
    """
    try:
        meta_sheet = None
        for i in range(1, wb.Sheets.Count + 1):
            sh = wb.Sheets(i)
            if str(sh.Name).strip() == "_APP_META":
                meta_sheet = sh
                break
        if meta_sheet is None:
            return False, None

        first_chunk = str(meta_sheet.Cells(2, 2).Value or "")[:600]
        if not first_chunk:
            return True, None

        snap_m = re.search(r'"snapshotId"\s*:\s*"([^"]+)"', first_chunk)
        tab_m = re.search(r'"tabId"\s*:\s*"([^"]+)"', first_chunk)
        exp_m = re.search(r'"exportedAt"\s*:\s*"([^"]+)"', first_chunk)
        return True, {
            "snapshotId": snap_m.group(1) if snap_m else None,
            "tabId": tab_m.group(1) if tab_m else None,
            "exportedAt": exp_m.group(1) if exp_m else None,
        }
    except Exception:
        return False, None


def read_meta_sheet_json(wb):
    """
    Reads the hidden _APP_META worksheet if present in the open workbook
    and reconstructs the exported Base Snapshot JSON using a single bulk UsedRange.Value read.
    """
    try:
        meta_sheet = None
        for i in range(1, wb.Sheets.Count + 1):
            sh = wb.Sheets(i)
            if str(sh.Name).strip() == "_APP_META":
                meta_sheet = sh
                break
        if meta_sheet is None:
            return None

        used = meta_sheet.UsedRange
        raw_vals = used.Value
        del used
        if not raw_vals:
            return None

        chunks = []
        if isinstance(raw_vals, (tuple, list)):
            for row_idx, row in enumerate(raw_vals):
                if row_idx == 0:
                    continue
                if isinstance(row, (tuple, list)) and len(row) >= 2 and row[1]:
                    chunks.append(str(row[1]))
                elif isinstance(row, (tuple, list)) and len(row) == 1 and row[0]:
                    chunks.append(str(row[0]))
        if not chunks:
            return None

        full_json_str = "".join(chunks)
        return json.loads(full_json_str)
    except Exception:
        return None


def collect_all_open_workbooks_com(target_hint=""):
    """
    Discovers open Excel Workbook objects via GetActiveObject("Excel.Application") first (< 10ms).
    Only falls back to scanning the Windows Running Object Table (ROT) if GetActiveObject
    found no workbooks or if target_hint was not found in the primary Excel instance.
    Returns (excel_apps_list, workbooks_list).
    """
    import pythoncom
    import win32com.client

    excel_apps = []
    workbooks = []
    seen_keys = set()
    target_lower = str(target_hint or "").strip().lower()

    # 1. Fast Path: Standard GetActiveObject("Excel.Application")
    try:
        app = win32com.client.GetActiveObject("Excel.Application")
        if app is not None:
            excel_apps.append(app)
            restore_excel_interactivity(app)
            cnt = app.Workbooks.Count
            for i in range(1, cnt + 1):
                try:
                    wb = app.Workbooks(i)
                    key = str(wb.FullName or wb.Name).lower()
                    if key not in seen_keys:
                        seen_keys.add(key)
                        workbooks.append(wb)
                except Exception:
                    continue
    except Exception:
        pass

    # Check if we already found the requested workbook (or any non-personal workbook when listing)
    need_rot_scan = len(workbooks) == 0
    if not need_rot_scan and target_lower:
        matched_in_fast = False
        for wb in workbooks:
            try:
                w_name = str(wb.Name or "").strip().lower()
                w_full = str(wb.FullName or "").strip().lower()
                if target_lower in w_name or target_lower in w_full or w_name in target_lower:
                    matched_in_fast = True
                    break
            except Exception:
                continue
        if not matched_in_fast:
            need_rot_scan = True

    # 2. Running Object Table (ROT) fallback ONLY when needed (multi-instance Excel or DRM wrapper)
    if need_rot_scan:
        try:
            rot = pythoncom.GetRunningObjectTable()
            enum_moniker = rot.EnumRunning()
            while True:
                monikers = enum_moniker.Next(1)
                if not monikers:
                    break
                moniker = monikers[0]
                try:
                    # Filter by moniker display name first to avoid slow QueryInterface on non-Excel objects
                    try:
                        bind_ctx = pythoncom.CreateBindCtx(0)
                        disp_name = str(moniker.GetDisplayName(bind_ctx, None) or "").lower()
                        if (
                            ".xls" not in disp_name
                            and "book" not in disp_name
                            and "통합 문서" not in disp_name
                            and "excel" not in disp_name
                        ):
                            continue
                    except Exception:
                        pass

                    unk = rot.GetObject(moniker)
                    disp = win32com.client.Dispatch(
                        unk.QueryInterface(pythoncom.IID_IDispatch)
                    )
                    wb_name = getattr(disp, "Name", None)
                    wb_full = getattr(disp, "FullName", None)
                    wb_sheets = getattr(disp, "Sheets", None)
                    if wb_name and wb_sheets is not None:
                        try:
                            parent_app = getattr(disp, "Application", None)
                            if parent_app is not None:
                                restore_excel_interactivity(parent_app)
                                excel_apps.append(parent_app)
                        except Exception:
                            pass
                        key = str(wb_full or wb_name).lower()
                        if key not in seen_keys:
                            seen_keys.add(key)
                            workbooks.append(disp)
                except Exception:
                    continue
        except Exception:
            pass

    return excel_apps, workbooks


def run_powershell_com_fallback(mode, target_wb_name=""):
    """
    Built-in Windows PowerShell COM fallback for environments where Python 'pywin32' is not installed.
    Uses .NET [Runtime.InteropServices.Marshal]::GetActiveObject('Excel.Application') natively.
    """
    if os.name != "nt":
        return None
    ps_script = r"""
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$mode = $args[0]
$targetWb = if ($args.Count -gt 1) { $args[1] } else { "" }

try {
    $excel = [Runtime.InteropServices.Marshal]::GetActiveObject("Excel.Application")
} catch {
    if ($mode -eq "list") {
        Write-Output (@{
            status = "success"
            comAvailable = $true
            excelRunning = $false
            workbooks = @()
            message = "현재 실행 중인 MS Excel 프로그램이 감지되지 않았습니다."
        } | ConvertTo-Json -Compress -Depth 6)
        exit 0
    } else {
        Write-Output (@{
            status = "error"
            message = "열려 있는 MS Excel 프로그램을 찾을 수 없습니다."
        } | ConvertTo-Json -Compress)
        exit 0
    }
}

try {
    $excel.ScreenUpdating = $true
    $excel.Interactive = $true
} catch {}

if ($mode -eq "list") {
    $wbList = @()
    $count = $excel.Workbooks.Count
    for ($i = 1; $i -le $count; $i++) {
        try {
            $wb = $excel.Workbooks.Item($i)
            $sNames = @()
            $hasMeta = $false
            $sCount = $wb.Sheets.Count
            for ($s = 1; $s -le $sCount; $s++) {
                $sn = [string]$wb.Sheets.Item($s).Name
                if ($sn -eq "_APP_META") { $hasMeta = $true }
                else { $sNames += $sn }
            }
            $wbList += @{
                name = [string]$wb.Name
                fullName = [string]$wb.FullName
                sheetNames = $sNames
                hasMetaSheet = $hasMeta
                metaPreview = $null
            }
        } catch {}
    }
    Write-Output (@{
        status = "success"
        comAvailable = $true
        excelRunning = $true
        workbooks = $wbList
    } | ConvertTo-Json -Compress -Depth 6)
    exit 0
}

$wb = $null
$count = $excel.Workbooks.Count
if ($targetWb -ne "") {
    $tLower = $targetWb.ToLower()
    $tBase = [System.IO.Path]::GetFileNameWithoutExtension($tLower)
    for ($i = 1; $i -le $count; $i++) {
        $cand = $excel.Workbooks.Item($i)
        $cName = ([string]$cand.Name).ToLower()
        $cFull = ([string]$cand.FullName).ToLower()
        $cBase = [System.IO.Path]::GetFileNameWithoutExtension($cName)
        if ($cName -eq $tLower -or $cFull -eq $tLower -or $cBase -eq $tBase -or $cName.Contains($tBase)) {
            $wb = $cand
            break
        }
    }
}
if ($null -eq $wb -and $count -gt 0) {
    $wb = $excel.ActiveWorkbook
    if ($null -eq $wb) { $wb = $excel.Workbooks.Item(1) }
}
if ($null -eq $wb) {
    Write-Output (@{ status = "error"; message = "열려 있는 Excel 워크북을 찾을 수 없습니다." } | ConvertTo-Json -Compress)
    exit 0
}

$sheetsPayload = @()
$sCount = $wb.Sheets.Count
for ($s = 1; $s -le $sCount; $s++) {
    $sh = $wb.Sheets.Item($s)
    $sName = [string]$sh.Name
    if ($sName -eq "_APP_META" -or $sName.Contains("노트")) { continue }
    $used = $sh.UsedRange
    $rCount = [Math]::Min([int]$used.Rows.Count, 2500)
    $cCount = [Math]::Min([int]$used.Columns.Count, 60)
    if ($rCount -le 0 -or $cCount -le 0) { continue }
    $rng = $sh.Range($sh.Cells(1, 1), $sh.Cells($rCount, $cCount))
    $vals = $rng.Value2
    $rowsList = New-Object System.Collections.Generic.List[object]
    for ($r = 1; $r -le $rCount; $r++) {
        $rowArr = New-Object object[] $cCount
        for ($c = 1; $c -le $cCount; $c++) {
            $v = if ($rCount -eq 1 -and $cCount -eq 1) { $vals } else { $vals[$r, $c] }
            if ($null -eq $v) { $rowArr[$c - 1] = "" }
            else { $rowArr[$c - 1] = $v }
        }
        $rowsList.Add($rowArr)
    }
    $sheetsPayload += @{
        sheetName = $sName
        startRow = 1
        startCol = 1
        rows = $rowsList
        cellStyles = @{}
    }
}

Write-Output (@{
    status = "success"
    workbookName = [string]$wb.Name
    fullName = [string]$wb.FullName
    metaSnapshot = $null
    sheets = $sheetsPayload
} | ConvertTo-Json -Compress -Depth 8)
"""
    try:
        creation_flags = 0x08000000 if os.name == "nt" else 0
        proc = subprocess.run(
            [
                "powershell",
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                ps_script,
                mode,
                target_wb_name,
            ],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=6,
            creationflags=creation_flags,
        )
        out = (proc.stdout or "").strip()
        if out.startswith("{"):
            return out
    except Exception:
        pass
    return None


def list_open_workbooks():
    """
    Enumerates all currently open workbooks in the active MS Excel instance(s) via COM in < 10ms.
    """
    commit_pending_excel_cell_edit()
    try:
        import pythoncom
        import win32com.client

        pythoncom.CoInitialize()
        excel_apps = []
        workbooks = []
        try:
            excel_apps, workbooks = collect_all_open_workbooks_com()
            if not workbooks and not excel_apps:
                print(
                    json.dumps(
                        {
                            "status": "success",
                            "comAvailable": True,
                            "excelRunning": False,
                            "workbooks": [],
                            "message": "현재 실행 중인 MS Excel 프로그램이 감지되지 않았습니다. 작업할 엑셀 파일을 열거나 [엑셀 파일 직접 선택]을 이용해주세요.",
                        },
                        ensure_ascii=False,
                    )
                )
                return

            workbooks_info = []
            for wb in workbooks:
                try:
                    wb_name = str(wb.Name)
                    if wb_name.upper().startswith("PERSONAL.XLS"):
                        continue
                    wb_full = str(wb.FullName)
                    sheet_names = []
                    for s_idx in range(1, wb.Sheets.Count + 1):
                        s_name = str(wb.Sheets(s_idx).Name)
                        if s_name != "_APP_META":
                            sheet_names.append(s_name)

                    has_meta, meta_preview = read_meta_sheet_preview_fast(wb)

                    workbooks_info.append(
                        {
                            "name": wb_name,
                            "fullName": wb_full,
                            "sheetNames": sheet_names,
                            "hasMetaSheet": has_meta,
                            "metaPreview": meta_preview,
                        }
                    )
                except Exception:
                    continue

            print(
                json.dumps(
                    {
                        "status": "success",
                        "comAvailable": True,
                        "excelRunning": len(workbooks_info) > 0 or len(excel_apps) > 0,
                        "workbooks": workbooks_info,
                    },
                    ensure_ascii=False,
                )
            )
        finally:
            for app in excel_apps:
                restore_excel_interactivity(app)
            del workbooks
            del excel_apps
            gc.collect()
            try:
                pythoncom.CoUninitialize()
            except Exception:
                pass
    except ImportError:
        ps_out = run_powershell_com_fallback("list", "")
        if ps_out:
            print(ps_out)
            return
        print(
            json.dumps(
                {
                    "status": "error",
                    "comAvailable": False,
                    "excelRunning": False,
                    "workbooks": [],
                    "message": "pywin32 모듈이 설치되어 있지 않습니다.",
                },
                ensure_ascii=False,
            )
        )
    except Exception as e:
        ps_out = run_powershell_com_fallback("list", "")
        if ps_out:
            print(ps_out)
            return
        print(
            json.dumps(
                {
                    "status": "error",
                    "comAvailable": False,
                    "excelRunning": False,
                    "workbooks": [],
                    "message": f"Excel COM 연결 오류: {str(e)}",
                },
                ensure_ascii=False,
            )
        )


def strip_excel_ext(name_str):
    s = str(name_str or "").strip().lower()
    for suffix in (".xlsx", ".xlsm", ".xlsb", ".xls"):
        if s.endswith(suffix):
            return s[: -len(suffix)].strip()
    return s


def extract_workbook_com(target_wb_name=""):
    """
    Extracts all visible sheets' values from the specified open MS Excel workbook in memory via COM.
    Uses ONLY 1 bulk Range.Value call per sheet (< 20ms total) with ZERO cell-by-cell COM calls,
    preventing any UI freeze or slowdown in MS Excel.
    """
    commit_pending_excel_cell_edit()
    try:
        import pythoncom
        import win32com.client

        pythoncom.CoInitialize()
        excel_apps = []
        workbooks = []
        try:
            # Retry up to 3 times if Excel temporarily rejects call during cell edit commit
            for attempt in range(3):
                try:
                    excel_apps, workbooks = collect_all_open_workbooks_com(target_wb_name)
                    if workbooks:
                        break
                except Exception:
                    pass
                commit_pending_excel_cell_edit()
                time.sleep(0.05 * (attempt + 1))

            wb = None
            target_clean = str(target_wb_name or "").strip().lower()
            target_base = strip_excel_ext(os.path.basename(target_clean))

            if target_clean and workbooks:
                # Pass 1: Exact name or full path match
                for candidate in workbooks:
                    try:
                        c_name = str(candidate.Name).strip().lower()
                        c_full = str(candidate.FullName).strip().lower()
                        if c_name == target_clean or c_full == target_clean:
                            wb = candidate
                            break
                    except Exception:
                        continue

                # Pass 2: Base name match without .xlsx extension or substring match
                if wb is None and target_base:
                    for candidate in workbooks:
                        try:
                            c_name = str(candidate.Name).strip().lower()
                            c_base = strip_excel_ext(c_name)
                            if (
                                c_base == target_base
                                or target_base in c_base
                                or c_base in target_base
                            ):
                                wb = candidate
                                break
                        except Exception:
                            continue

            # Pass 3: Fallback to first non-personal open workbook
            if wb is None and workbooks:
                for candidate in workbooks:
                    try:
                        if not str(candidate.Name).upper().startswith("PERSONAL.XLS"):
                            wb = candidate
                            break
                    except Exception:
                        continue

            if wb is None:
                print(
                    json.dumps(
                        {
                            "status": "error",
                            "message": "열려 있는 Excel 워크북을 찾을 수 없습니다. MS Excel에서 파일이 열려 있는지 확인하거나 [엑셀 파일 직접 선택] 버튼을 사용해주세요.",
                        },
                        ensure_ascii=False,
                    )
                )
                return

            meta_snapshot = read_meta_sheet_json(wb)
            sheets_payload = []

            sheet_count = wb.Sheets.Count
            for s_idx in range(1, sheet_count + 1):
                sh = wb.Sheets(s_idx)
                s_name = str(sh.Name)
                if s_name == "_APP_META" or "노트" in s_name:
                    del sh
                    continue

                used = sh.UsedRange
                start_row = int(used.Row)
                start_col = int(used.Column)
                used_rows = int(used.Rows.Count)
                used_cols = int(used.Columns.Count)

                # Cap dimensions to prevent reading empty formatted rows/columns up to 1,048,576
                max_row = min(start_row + used_rows - 1, 2500)
                max_col = min(start_col + used_cols - 1, 60)

                if max_row < 1 or max_col < 1:
                    del used
                    del sh
                    continue

                # Always read from (1, 1) to (max_row, max_col) in ONE single COM call
                # so row and column indices are strictly 0-based from A1!
                if start_row == 1 and start_col == 1 and used_rows <= 2500 and used_cols <= 60:
                    raw_values = used.Value
                else:
                    bounded_range = sh.Range(sh.Cells(1, 1), sh.Cells(max_row, max_col))
                    raw_values = bounded_range.Value
                    del bounded_range

                del used
                del sh

                if raw_values is None:
                    continue

                # Normalize 1D/scalar Range into 2D list
                if not isinstance(raw_values, (tuple, list)):
                    raw_values = [[raw_values]]
                elif len(raw_values) > 0 and not isinstance(raw_values[0], (tuple, list)):
                    raw_values = [list(raw_values)]

                row_count = len(raw_values)
                col_count = len(raw_values[0]) if row_count > 0 else 0

                grid_rows = []
                last_non_empty_row_idx = -1

                for r_idx in range(row_count):
                    row_tuple = raw_values[r_idx]
                    row_vals = []
                    has_val = False
                    for c_idx in range(col_count):
                        v = serialize_cell_value(row_tuple[c_idx])
                        if v != "" and not has_val:
                            has_val = True
                        row_vals.append(v)
                    if has_val:
                        last_non_empty_row_idx = r_idx
                    grid_rows.append(row_vals)

                # Trim trailing completely blank rows at the bottom of UsedRange
                if last_non_empty_row_idx >= 0:
                    grid_rows = grid_rows[: last_non_empty_row_idx + 1]
                else:
                    grid_rows = []

                sheets_payload.append(
                    {
                        "sheetName": s_name,
                        "startRow": 1,
                        "startCol": 1,
                        "rows": grid_rows,
                        "cellStyles": {},
                    }
                )

            wb_name_str = str(wb.Name)
            wb_full_str = str(wb.FullName)
            del wb

            print(
                json.dumps(
                    {
                        "status": "success",
                        "workbookName": wb_name_str,
                        "fullName": wb_full_str,
                        "metaSnapshot": meta_snapshot,
                        "sheets": sheets_payload,
                    },
                    ensure_ascii=False,
                )
            )
        finally:
            for app in excel_apps:
                restore_excel_interactivity(app)
            del workbooks
            del excel_apps
            gc.collect()
            try:
                pythoncom.CoUninitialize()
            except Exception:
                pass
    except ImportError:
        ps_out = run_powershell_com_fallback("extract", target_wb_name)
        if ps_out:
            print(ps_out)
            return
        print(
            json.dumps(
                {
                    "status": "error",
                    "message": "pywin32 모듈이 설치되어 있지 않으며 PowerShell COM 추출에 실패했습니다.",
                },
                ensure_ascii=False,
            )
        )
    except Exception as e:
        ps_out = run_powershell_com_fallback("extract", target_wb_name)
        if ps_out:
            print(ps_out)
            return
        err_str = str(e)
        if "-2147418111" in err_str or "80010001" in err_str.lower():
            msg = "현재 MS Excel에서 셀 편집 중(커서 깜빡임)이거나 대화상자가 열려 있어 접근이 거부되었습니다. 엑셀에서 Enter 또는 Esc 키를 눌러 편집 상태를 종료한 후 [열린 엑셀 재스캔]을 눌러주세요."
        else:
            msg = f"Excel COM 데이터 추출 실패: {err_str}"
        print(
            json.dumps(
                {
                    "status": "error",
                    "message": msg,
                },
                ensure_ascii=False,
            )
        )


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    mode = sys.argv[1] if len(sys.argv) > 1 else "list"
    if mode == "list":
        list_open_workbooks()
    elif mode == "extract":
        wb_arg = sys.argv[2] if len(sys.argv) > 2 else ""
        extract_workbook_com(wb_arg)
    else:
        print(json.dumps({"status": "error", "message": f"Unknown mode: {mode}"}))
