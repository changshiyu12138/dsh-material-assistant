#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
material-assistant xlsx I/O helper.

Reads the workbook with openpyxl (read-only), but WRITES by surgical XML edit
inside the .xlsx zip so that existing styling, the column-A dropdown data
validation (stored in an x14 extLst that openpyxl would drop), hyperlinks and
every other part are preserved byte-for-byte.

Invoked as:  python xlsx_io.py <base64-encoded-json-command>
Prints a JSON result to stdout.
"""
import sys, os, json, base64, zipfile, shutil, re, datetime, time

for _s in (sys.stdout, sys.stderr):
    try:
        _s.reconfigure(encoding="utf-8")
    except Exception:
        pass

COL_KEY = [
    "type", "partNumber", "partType", "value", "description",
    "libraryRef", "libraryPath", "footprintRef", "footprintPath",
    "manufacturerPartNumber", "manufacturer", "datasheet", "temperature",
    "price", "vendor", "model", "other", "date",
]
COLS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O", "P", "Q", "R"]
# 料号(B 列)由用户自己填写；为空时拒绝写入
REQUIRED_KEYS = {"partNumber"}


def xml_escape(s):
    return (str(s).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
            .replace('"', "&quot;"))


def clean_url(u):
    """Keep only scheme://host/path: drop ?query and #fragment (product links need only the prefix)."""
    if not u:
        return u
    return re.split(r"[?#]", str(u).strip(), 1)[0]


def find_sheet_xml(zf, sheet_name):
    wb = zf.read("xl/workbook.xml").decode("utf-8", "replace")
    rels = zf.read("xl/_rels/workbook.xml.rels").decode("utf-8", "replace")
    rid = None
    for m in re.finditer(r'<sheet\b[^>]*>', wb):
        tag = m.group(0)
        if re.search(r'name="%s"' % re.escape(sheet_name), tag):
            rm = re.search(r'r:id="([^"]+)"', tag)
            if rm:
                rid = rm.group(1)
                break
    if rid is None:
        raise RuntimeError("sheet not found: %s" % sheet_name)
    for m in re.finditer(r'<Relationship\b[^>]*>', rels):
        tag = m.group(0)
        if re.search(r'Id="%s"' % re.escape(rid), tag):
            tm = re.search(r'Target="([^"]+)"', tag)
            if tm:
                target = tm.group(1).lstrip("/")
                if not target.startswith("xl/"):
                    target = "xl/" + target
                return target
    raise RuntimeError("relationship not found for %s" % rid)


def cell_style(block, col, row):
    for pat in (r'<c r="%s%d"([^>]*?)/>' % (col, row),
                r'<c r="%s%d"([^>]*)>' % (col, row)):
        m = re.search(pat, block)
        if m:
            sm = re.search(r's="(\d+)"', m.group(1))
            return sm.group(1) if sm else None
    return None


def row_is_empty(block):
    for col in ["A", "B", "C", "D", "E", "F", "G", "H", "I"]:
        cm = re.search(r'<c r="%s\d+"([^>]*)>(.*?)</c>' % col, block, re.S)
        if cm:
            inner = cm.group(2)
            if "<v>" in inner or "<is>" in inner:
                return False
    return True


def _is_number(v):
    try:
        float(v)
        return True
    except Exception:
        return False


def make_cell(col, row, style, value, numeric):
    attrs = ' r="%s%d"' % (col, row)
    if style is not None:
        attrs += ' s="%s"' % style
    if numeric:
        try:
            num = float(value)
            text = str(int(num)) if num == int(num) else repr(num)
            return '<c%s><v>%s</v></c>' % (attrs, text)
        except Exception:
            pass
    return '<c%s t="inlineStr"><is><t xml:space="preserve">%s</t></is></c>' % (attrs, xml_escape(value))


def replace_cell(block, col, row, value):
    numeric = col == "N" and _is_number(value)
    style = cell_style(block, col, row)
    new = make_cell(col, row, style, value, numeric)
    m = re.search(r'<c r="%s%d"[^>]*?/>' % (col, row), block)
    if m:
        return block[:m.start()] + new + block[m.end():]
    m = re.search(r'<c r="%s%d"[^>]*>.*?</c>' % (col, row), block, re.S)
    if m:
        return block[:m.start()] + new + block[m.end():]
    return (block, col + str(row))  # signal missing


def clear_cell(block, col, row):
    style = cell_style(block, col, row)
    attrs = ' r="%s%d"' % (col, row)
    if style is not None:
        attrs += ' s="%s"' % style
    new = '<c%s/>' % attrs
    m = re.search(r'<c r="%s%d"[^>]*>.*?</c>' % (col, row), block, re.S)
    if m:
        return block[:m.start()] + new + block[m.end():]
    return block


def list_workbooks(folder, recursive=False):
    """List candidate .xlsx/.xlsm workbooks in a folder, with their sheet names."""
    import glob, warnings
    warnings.filterwarnings("ignore")
    import openpyxl
    folder = folder or os.path.dirname(os.path.abspath(__file__))
    if not os.path.isdir(folder):
        return {"ok": False, "error": "不是文件夹: %s" % folder}
    if recursive:
        paths = glob.glob(os.path.join(folder, "**", "*.xlsx"), recursive=True) + \
                glob.glob(os.path.join(folder, "**", "*.xlsm"), recursive=True)
    else:
        paths = glob.glob(os.path.join(folder, "*.xlsx")) + glob.glob(os.path.join(folder, "*.xlsm"))
    paths.sort(key=lambda p: os.path.getmtime(p), reverse=True)
    out = []
    for p in paths:
        base = os.path.basename(p)
        if base.startswith("~$"):
            continue
        item = {"path": p, "name": base, "size": os.path.getsize(p),
                "mtime": datetime.datetime.fromtimestamp(os.path.getmtime(p)).strftime("%Y.%m.%d %H:%M")}
        try:
            wb = openpyxl.load_workbook(p, read_only=True)
            item["sheets"] = list(wb.sheetnames)
            wb.close()
        except Exception as e:
            item["sheets"] = []
            item["error"] = str(e)
        out.append(item)
    return {"ok": True, "dir": folder, "files": out}


def get_sheets(path):
    return list_workbooks(os.path.dirname(path)) if os.path.isdir(os.path.dirname(path)) else {"ok": False}


def read_workbook(path, sheet_name):
    import warnings
    warnings.filterwarnings("ignore")
    import openpyxl
    wb = openpyxl.load_workbook(path, data_only=True)
    ws = wb[sheet_name]
    headers = [ws.cell(row=1, column=c).value for c in range(1, len(COLS) + 1)]
    rows = []
    max_used = 1
    first_empty = None
    for r in range(2, ws.max_row + 1):
        vals = [ws.cell(row=r, column=c).value for c in range(1, len(COLS) + 1)]
        if all(v in (None, "") for v in vals):
            if first_empty is None:
                first_empty = r
            continue
        max_used = r
        obj = {"row": r}
        for i, k in enumerate(COL_KEY):
            obj[k] = vals[i]
        rows.append(obj)
    wb.close()
    if first_empty is None:
        first_empty = max_used + 1
    return {"headers": headers, "rows": rows, "firstEmptyRow": first_empty,
            "maxUsedRow": max_used, "sheetName": sheet_name}


def derive_lib_names(target_path, lib_override="", fp_override=""):
    """库文件名 = 人名缩写 + _SCH / _PCB，缩写取表格文件名 `_` 前的字母。

    CSY_DBLib1.xlsx -> CSY_SCH.SchLib / CSY_PCB.PcbLib
    AD_DBLib.xlsx   -> AD_SCH.SchLib  / AD_PCB.PcbLib
    显式给的 lib_override / fp_override 优先（配置项，一般用不到）。
    """
    lib = str(lib_override or "").strip()
    fp = str(fp_override or "").strip()
    if lib and fp:
        return lib, fp, ""
    stem = os.path.splitext(os.path.basename(str(target_path or "")))[0]
    head = stem.split("_")[0] if "_" in stem else ""
    prefix = head.upper()
    if not re.fullmatch(r"[A-Z]{2,8}", prefix or ""):
        return lib, fp, ("无法从表格文件名推出库名前缀（人名缩写）：“%s” 里没有 字母_ 这样的开头；"
                         "请在插件配置里填 libraryPath / footprintPath" % (os.path.basename(str(target_path or "")) or "(未选表格)"))
    return (lib or prefix + "_SCH.SchLib"), (fp or prefix + "_PCB.PcbLib"), ""


def normalize_rows(raw_rows, lib_path="", fp_path="", target_path=""):
    """库文件名按表格名前缀自动推出（也可由参数覆盖），不再要求用户选库文件。"""
    lib_path, fp_path, lib_note = derive_lib_names(target_path, lib_path, fp_path)
    clean, errors = [], []
    for idx, row in enumerate(raw_rows):
        c = {}
        for k in COL_KEY:
            v = row.get(k)
            if v is None:
                c[k] = None
            elif isinstance(v, (int, float)):
                c[k] = v
            else:
                c[k] = str(v).strip()
        if not c.get("date"):
            c["date"] = datetime.date.today().strftime("%Y.%m.%d")
        if c.get("datasheet"):
            c["datasheet"] = clean_url(c["datasheet"])
        # 库文件名不写死：行里有就用行的，否则用用户当前选的；都没选就报错。
        if not c.get("libraryPath"):
            c["libraryPath"] = lib_path
        if not c.get("footprintPath"):
            c["footprintPath"] = fp_path
        if not c.get("type"):
            errors.append({"index": idx, "error": "缺少 物料类型(A)"})
        if not c.get("partType"):
            errors.append({"index": idx, "error": "缺少 Part Type(C)"})
        if not c.get("partNumber"):
            errors.append({"index": idx, "error": "缺少 料号(B)：必须手填后才能写入"})
        if not c.get("libraryPath"):
            errors.append({"index": idx, "error": "缺少 原理图库(Library Pash)" + ("：" + lib_note if lib_note else "：先选目标表格")})
        if not c.get("footprintPath"):
            errors.append({"index": idx, "error": "缺少 PCB 库(Footprint Path)" + ("：" + lib_note if lib_note else "：先选目标表格")})
        clean.append(c)
    return clean, errors


def duplicate_report(existing_rows, new_rows):
    def norm(v):
        return (str(v).strip().lower() if v not in (None, "") else "")
    idx_model, idx_tv, idx_url = {}, {}, {}
    for er in existing_rows:
        m = norm(er.get("model"))
        tv = (norm(er.get("partType")), norm(er.get("value")))
        u = norm(er.get("datasheet"))
        if m:
            idx_model.setdefault(m, er["row"])
        if tv != ("", ""):
            idx_tv.setdefault(tv, er["row"])
        if u:
            idx_url.setdefault(u, er["row"])
    out = []
    for nr in new_rows:
        hits = []
        m = norm(nr.get("model"))
        tv = (norm(nr.get("partType")), norm(nr.get("value")))
        u = norm(nr.get("datasheet"))
        if m and m in idx_model:
            hits.append({"row": idx_model[m], "why": "型号相同"})
        if tv in idx_tv:
            hits.append({"row": idx_tv[tv], "why": "Part Type+value 相同"})
        if u and u in idx_url:
            hits.append({"row": idx_url[u], "why": "同一链接"})
        out.append(hits)
    return out


def backup(path, data_dir):
    bdir = os.path.join(data_dir, "backups")
    os.makedirs(bdir, exist_ok=True)
    ts = datetime.datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    dst = os.path.join(bdir, "%s.%s.bak.xlsx" % (os.path.splitext(os.path.basename(path))[0], ts))
    shutil.copy2(path, dst)
    return dst


def _safe_replace(tmp, path):
    """Atomic replace with retries; the workbook may be briefly locked by Excel/AV."""
    last = None
    for _ in range(20):
        try:
            os.replace(tmp, path)
            return
        except PermissionError as e:
            last = e
            time.sleep(0.15)
    try:
        os.remove(tmp)
    except Exception:
        pass
    raise PermissionError(
        "无法写入 %s（如果该表格正在 Excel 中打开，请先关闭再重试）: %s" % (path, last))


def append_rows(path, sheet_name, clean_rows, data_dir):
    zf = zipfile.ZipFile(path)
    sheet_xml = find_sheet_xml(zf, sheet_name)
    infos = zf.infolist()
    data = {i.filename: zf.read(i.filename) for i in infos}
    zf.close()
    xml = data[sheet_xml].decode("utf-8")

    sd_open = xml.index("<sheetData>") + len("<sheetData>")
    sd_close = xml.index("</sheetData>")
    body = xml[sd_open:sd_close]

    row_spans = []
    for m in re.finditer(r'<row r="(\d+)"[^>]*>.*?</row>', body, re.S):
        row_spans.append((int(m.group(1)), m.start(), m.end()))
    max_row = max(r for r, _, _ in row_spans)
    span_by_r = {r: (s, e) for r, s, e in row_spans}

    first_empty = None
    for r, s, e in sorted(row_spans):
        if r < 2:
            continue
        if row_is_empty(body[s:e]):
            first_empty = r
            break
    if first_empty is None:
        first_empty = max_row + 1

    last_block = body[span_by_r[max_row][0]:span_by_r[max_row][1]]
    style_from_last = {c: cell_style(last_block, c, max_row) for c in COLS}

    n = len(clean_rows)
    needed = list(range(first_empty, first_empty + n))
    created_new = needed[-1] > max_row

    mutations = []
    written = []
    for i, row in enumerate(clean_rows):
        r = needed[i]
        rec = {"row": r, "cells": {}}
        for k in COL_KEY:
            if k in REQUIRED_KEYS:
                v = row.get(k)
                if v not in (None, ""):
                    col = COLS[COL_KEY.index(k)]
                    mutations.append((r, col, v))
                    rec["cells"][col] = v
                continue
            v = row.get(k)
            if v in (None, ""):
                continue
            col = COLS[COL_KEY.index(k)]
            mutations.append((r, col, v))
            rec["cells"][col] = v
        written.append(rec)

    new_body = body
    missing = []
    for (r, col, v) in mutations:
        m = re.search(r'<row r="%d"[^>]*>.*?</row>' % r, new_body, re.S)
        if not m:
            missing.append(col + str(r))
            continue
        res = replace_cell(m.group(0), col, r, v)
        if isinstance(res, tuple):
            missing.append(col + str(r))
            continue
        new_body = new_body[:m.start()] + res + new_body[m.end():]

    if created_new:
        extra = []
        for i, row in enumerate(clean_rows):
            r = needed[i]
            if r <= max_row:
                continue
            cellstr = []
            for col in COLS:
                style = style_from_last.get(col)
                attrs = ' r="%s%d"' % (col, r)
                if style is not None:
                    attrs += ' s="%s"' % style
                cellstr.append('<c%s/>' % attrs)
            extra.append('<row r="%d" spans="1:18">%s</row>' % (r, "".join(cellstr)))
        new_body = new_body + "".join(extra)

    new_xml = xml[:sd_open] + new_body + xml[sd_close:]
    if created_new:
        new_max = max(max_row, needed[-1])
        new_xml = re.sub(r'<dimension ref="[^"]+"/>', '<dimension ref="A1:R%d"/>' % new_max, new_xml, count=1)

    bak = backup(path, data_dir)
    tmp = path + ".tmp-%d" % os.getpid()
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as zo:
        for info in infos:
            payload = new_xml.encode("utf-8") if info.filename == sheet_xml else data[info.filename]
            zo.writestr(info, payload)
    _safe_replace(tmp, path)
    return {"written": written, "missing": missing, "backup": bak,
            "firstRow": needed[0], "lastRow": needed[-1]}


def update_rows(path, sheet_name, updates, data_dir):
    """改已有行：就地替换指定行的单元格（空值=清空该格，样式保留）。"""
    zf = zipfile.ZipFile(path)
    sheet_xml = find_sheet_xml(zf, sheet_name)
    infos = zf.infolist()
    data = {i.filename: zf.read(i.filename) for i in infos}
    zf.close()
    xml = data[sheet_xml].decode("utf-8")

    changed, missing = [], []
    for upd in updates:
        try:
            r = int(upd.get("row"))
        except Exception:
            missing.append({"row": upd.get("row"), "why": "行号非法"})
            continue
        m = re.search(r'<row r="%d"[^>]*>.*?</row>' % r, xml, re.S)
        if not m:
            missing.append({"row": r, "why": "该行不存在"})
            continue
        block = m.group(0)
        cells = {}
        values = upd.get("values") or {}
        for k in COL_KEY:
            v = values.get(k)
            col = COLS[COL_KEY.index(k)]
            if v is None or str(v).strip() == "":
                block = clear_cell(block, col, r)
                continue
            res = replace_cell(block, col, r, v)
            if isinstance(res, tuple):
                # 这一行里没有该单元格：补一个（沿用同列样式）
                style = cell_style(block, col, r)
                new_cell = make_cell(col, r, style, v, col == "N" and _is_number(v))
                block = block.replace("</row>", new_cell + "</row>", 1)
            else:
                block = res
            cells[col] = v
        xml = xml[:m.start()] + block + xml[m.end():]
        changed.append({"row": r, "cells": cells})

    bak = backup(path, data_dir)
    tmp = path + ".tmp-%d" % os.getpid()
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as zo:
        for info in infos:
            payload = xml.encode("utf-8") if info.filename == sheet_xml else data[info.filename]
            zo.writestr(info, payload)
    _safe_replace(tmp, path)
    return {"updated": changed, "missing": missing, "backup": bak}


def clear_rows(path, sheet_name, rows):
    zf = zipfile.ZipFile(path)
    sheet_xml = find_sheet_xml(zf, sheet_name)
    infos = zf.infolist()
    data = {i.filename: zf.read(i.filename) for i in infos}
    zf.close()
    xml = data[sheet_xml].decode("utf-8")
    for r in rows:
        m = re.search(r'<row r="%d"[^>]*>.*?</row>' % r, xml, re.S)
        if not m:
            continue
        block = m.group(0)
        for col in COLS:
            block = clear_cell(block, col, r)
        xml = xml[:m.start()] + block + xml[m.end():]
    tmp = path + ".tmp-%d" % os.getpid()
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as zo:
        for info in infos:
            payload = xml.encode("utf-8") if info.filename == sheet_xml else data[info.filename]
            zo.writestr(info, payload)
    _safe_replace(tmp, path)
    return {"cleared": rows}


import urllib.request
import html as _htmlmod

_UA = ('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
       '(KHTML, like Gecko) Chrome/124.0 Safari/537.36')


def _clean(s):
    return _htmlmod.unescape(re.sub(r'<[^>]+>', '', s or '')).replace('\u200b', '').strip()


def _fetch_html(url):
    req = urllib.request.Request(url, headers={'User-Agent': _UA, 'Accept-Encoding': 'identity'})
    with urllib.request.urlopen(req, timeout=25) as r:
        return r.read().decode('utf-8', 'replace')


def _jfield(html, key):
    m = re.search(r'"' + key + r'"\s*:\s*"([^"]*)"', html)
    return _htmlmod.unescape(m.group(1)) if m else None


def _jbrand(html):
    m = re.search(r'"brand"\s*:\s*\{[^}]*?"name"\s*:\s*"([^"]*)"', html)
    return _htmlmod.unescape(m.group(1)) if m else None


def _param(html, *labels):
    for label in labels:
        m = re.search(r'>' + re.escape(label) + r'</td>\s*<td[^>]*>(.*?)</td>', html, re.S)
        if m:
            v = _clean(m.group(1))
            if v and v != '-':
                return v
    return None


def _dd(html, *labels):
    for label in labels:
        m = re.search(r'<dt[^>]*>\s*' + re.escape(label) + r'\s*</dt>\s*<dd[^>]*>(.*?)</dd>', html, re.S)
        if m:
            v = _clean(m.group(1))
            if v:
                return v
    return None


def _is_fake_pkg(pkg):
    """Page 'package' cells that describe a pitch/size rather than a footprint name."""
    p = (pkg or '').replace('\u200b', '').strip()
    if not p:
        return True
    if re.fullmatch(r'\d{3,6}', p):
        return False
    # P=1.25mm / P1.25 / 1.25mm 间距 之类
    if re.fullmatch(r'[Pp]?\s*[=＝:：]?\s*\d+(\.\d+)?\s*mm', p):
        return True
    if re.search(r'(mm|间距)', p, re.I) and not re.search(r'[A-Za-z]{3,}', p.replace('mm', '')):
        return True
    return False


def _pins_from_fp(fp):
    """Best-effort pin count from a package/footprint name."""
    if not fp:
        return None
    m = re.search(r'SOT-23-(\d+)', fp)
    if m:
        return m.group(1)
    if re.search(r'SOT-23(\D|$)', fp):
        return '3'
    m = re.search(r'[A-Za-z]+-?(\d{2,4})', fp)
    if m:
        return m.group(1)
    return None


def _type_of(category):
    c = category or ''
    table = [
        (['电压基准', '基准源', '基准芯片', '基准'], '13_PowerIC', 'U'),
        (['模拟前端', 'AFE', 'ADC', 'DAC', '数据转换', '数据采集'], '15_MCU', 'U'),
        (['电阻'], '01_Resistor', 'RES'),
        (['电容'], '02_Capacitor', 'CAP'),
        (['磁珠'], '04_FerriteBead', 'FB'),
        (['电感', '线圈'], '03_Inductor', 'INDUCTOR'),
        (['保险丝', '熔断'], '05_Fuse', 'FUSE'),
        (['发光二极管', 'LED', '二极管'], '06_Diode', 'D2'),
        (['三极管', '晶体管'], '07_Transistor', 'Q3'),
        (['MOS', '场效应'], '08_MOSFET', 'Q3'),
        (['光耦'], '09_Optocoupler', 'U4'),
        (['放大器', '运放'], '10_Amplifier', 'U8'),
        (['逻辑'], '11_LogicIC', 'U'),
        (['驱动'], '12_DriverIC', 'U'),
        (['LDO', 'DCDC', 'DC-DC', '稳压', '电源管理', '电源'], '13_PowerIC', 'U'),
        (['接口', '收发', '通信', 'CAN', 'RS485', 'RS232', '以太网'], '14_Communication', 'U'),
        (['MCU', '单片机', '处理器', '微控制'], '15_MCU', 'U'),
        (['存储', 'Flash', 'EEPROM', 'SDRAM', 'SRAM', 'DDR'], '16_Memory', 'U'),
        (['晶振', '谐振', '晶体'], '17_Crystal', 'Y4'),
        (['变压器'], '18_Transformer', 'TRANS'),
        (['按键', '开关'], '19_Switch', 'S'),
        (['连接器', '插座', '端子', '排针', '排母', '胶壳', '插头', '卡座', 'FPC', 'FPC/FFC'], '20_Connector', 'J'),
        (['继电器'], '21_Relay', 'K'),
        (['传感器'], '22_Sensor', 'U'),
    ]
    for keys, typ, ref in table:
        for k in keys:
            if k in c:
                return typ, ref
    return None, ''


def _norm_tol(t):
    if not t:
        return ''
    return t.replace('±', '').replace(' ', '')


def classify_type(info):
    """Best-effort type suggestion from category/partType/value/model text."""
    text = ' '.join(str(info.get(k) or '') for k in ('category', 'partType', 'value', 'model'))
    typ, _ = _type_of(text)
    reason = '按商品分类/名称匹配' if typ else ''
    if not typ:
        m = (info.get('model') or '').upper()
        if re.search(r'(LM|LP|TPS|MP|AMS|TL|SGM|SY|RT|XL|MT)\d', m):
            typ, reason = '13_PowerIC', '电源类型号前缀'
        elif re.search(r'(ADS|ADC|DAC|MCP)\d', m):
            typ, reason = '15_MCU', 'ADC/采集类型号前缀'
        elif re.search(r'(MAX|SP|SN|ISO|CAN|TJA|ST)\d', m):
            typ, reason = '14_Communication', '接口类型号前缀'
        elif 'LED' in text.upper() or '发光' in text:
            typ, reason = '06_Diode', '含 LED'
    return {'ok': True, 'type': typ, 'reason': reason}


def _led_color(text):
    if '紫外' in text:
        return 'UV'
    if '红外' in text:
        return 'IR'
    for k, v in [('红', 'R'), ('黄', 'Y'), ('绿', 'G'), ('蓝', 'B'), ('白', 'W'), ('橙', 'O'), ('紫', 'V')]:
        if k in text:
            return v
    return ''


def _size_token(pkg):
    return pkg if re.fullmatch(r'\d{3,5}', pkg or '') else None


def _norm_ic_fp(pkg):
    """Normalize a standard IC package string toward 类型+脚数_尺寸_SM per the footprint spec."""
    p = (pkg or '').replace('\u200b', '').strip()
    if not p:
        return ''
    up = p.upper()
    fams = ['TQFP', 'LQFP', 'QFP', 'QFN', 'DFN', 'SOIC', 'TSSOP', 'SSOP', 'MSOP', 'SOP', 'BGA', 'DIP', 'SOT', 'SOD', 'SMA', 'SMB', 'SMC']
    fam = next((f for f in fams if up.startswith(f)), None)
    if fam is None:
        return p
    pins = _pins_from_fp(p)
    m = re.search(r'(\d+(?:\.\d+)?)[xX*](\d+(?:\.\d+)?)', p)
    size = None
    if m:
        size = m.group(1).replace('.', '') + 'X' + m.group(2).replace('.', '')
    if pins and size:
        return '%s%s_%s_SM' % (fam, pins, size)
    if pins:
        return '%s%s' % (fam, pins)
    return p


def _fp_parts(pkg):
    """Decompose an IC package string into footprint parts (family/pins/size/pitch/mount)."""
    p = (pkg or '').replace('\u200b', '').strip()
    if not p:
        return None
    up = p.upper()
    fam = re.match(r'[A-Za-z]+', up)
    if not fam:
        return None
    family = fam.group(0)
    fams = ['TQFP', 'LQFP', 'QFP', 'QFN', 'DFN', 'SOIC', 'TSSOP', 'SSOP', 'MSOP', 'SOP', 'BGA', 'DIP', 'SOT', 'SOD', 'SMA', 'SMB', 'SMC']
    if family not in fams:
        return None
    pins = _pins_from_fp(p) or ''
    size = ''
    m = re.search(r'(\d+(?:\.\d+)?)[xX*](\d+(?:\.\d+)?)', p)
    if m:
        size = m.group(1).replace('.', '') + 'X' + m.group(2).replace('.', '')
    pitch = ''
    mp = re.search(r'0[Pp](\d+)', p)
    if mp:
        pitch = '0P' + mp.group(1)
    else:
        mp = re.search(r'0\.(\d+)', p)
        if mp:
            pitch = '0P' + mp.group(1)
        else:
            mp = re.search(r'(\d+)[pP](\d+)', p)
            if mp and mp.group(1) != '0':
                pitch = mp.group(1) + 'P' + mp.group(2)
    if family == 'SOT':
        m2 = re.match(r'SOT-?23', up)
        fam2 = 'SOT23' if m2 else family
        return {'mode': 'sot', 'family': fam2, 'pins': pins, 'size': '', 'pitch': '', 'mount': ''}
    mount = 'TM' if '_TM' in up else 'SM'
    return {'mode': 'ic', 'family': family, 'pins': pins, 'size': size, 'pitch': pitch, 'mount': mount}


def _assemble_fp(parts):
    if not parts:
        return ''
    fam = str(parts.get('family') or '')
    mode = parts.get('mode')
    if mode == 'sot':
        return (fam + '_' + str(parts['pins'])) if parts.get('pins') else fam
    if mode == 'conn':
        return fam
    # ic: 类型+脚数_尺寸_焊盘间距_贴/插
    s = fam + str(parts.get('pins') or '')
    if parts.get('size'):
        s += '_' + str(parts['size'])
    if parts.get('pitch'):
        s += '_' + str(parts['pitch'])
    if parts.get('mount'):
        s += '_' + str(parts['mount'])
    return s


def _F(key, label, hint, value, prefix):
    # ex: 输入框内的灰色示例（去掉"如 "前缀）; label: 输入框上方的字段名
    ex = re.sub(r'^如\s*', '', hint or '')
    return {'key': key, 'label': label, 'hint': hint, 'ex': ex,
            'value': value or '', 'prefix': prefix or ''}


def compose_fields(fields):
    if not fields:
        return ''
    if not str(fields[0].get('value') or '').strip():
        return ''  # 首段（类型/族）未填时，不输出残缺名
    out = ''
    first = True
    for f in fields:
        v = str(f.get('value') or '').strip()
        if not v:
            continue
        pre = '' if first else str(f.get('prefix') or '')
        out += pre + v
        first = False
    return out


def norm_pitch_text(s):
    """2.54 / 2p54 / 2.54mm -> 2P54"""
    s = str(s or '').strip().lower().replace('mm', '').replace(' ', '')
    s = s.replace('p', '.')
    s = re.sub(r'[^0-9.]', '', s)
    parts = s.split('.')
    s = parts[0] + (('.' + ''.join(parts[1:])) if len(parts) > 1 else '')
    return s.replace('.', 'P')


def fp_fields(typ, c, pkg, mpn, params):
    """Type-driven footprint template: every type follows its own PCB naming rule."""
    up = (c or '').upper()
    params = params or {}
    p = (pkg or '').replace('\u200b', '').strip()
    real = '' if _is_fake_pkg(p) else p
    pins = _pins_from_fp(real) or ''
    size = _size_token(real) or ''
    m = re.search(r'(\d+(?:\.\d+)?)[xX*](\d+(?:\.\d+)?)', real)
    dims = (m.group(1).replace('.', '') + 'X' + m.group(2).replace('.', '')) if m else ''
    pitch = ''
    mp = re.search(r'0[Pp](\d+)', real)
    if mp:
        pitch = '0P' + mp.group(1)
    else:
        mp = re.search(r'0\.(\d+)', real)
        if mp:
            pitch = '0P' + mp.group(1)
    mount = 'TM' if '_TM' in real.upper() else ('SM' if real else '')
    spacing = str(params.get('间距') or '')

    # 已含完整封装名的整流/稳压二极管（按型号命名）
    if typ == '06_Diode' and real and re.match(r'(SMA|SMB|SMC|SOD|DO-214)', real, re.I):
        return [_F('family', '封装', '如 SMA / DO-214AA', real.upper(), '')]

    # 无源贴片（R/C/L/FB/D/LED）
    if typ in ('01_Resistor', '02_Capacitor', '03_Inductor', '04_FerriteBead') or (typ == '06_Diode' and size):
        if typ == '02_Capacitor' and ('电解' in c or '铝' in c):
            return [_F('family', '类型', 'AEC', 'AEC', ''),
                    _F('size', '尺寸', '如 10X10', dims or size, '_'),
                    _F('mount', '贴/插', 'SM/TM', mount or 'SM', '_')]
        fam = {'01_Resistor': 'R', '02_Capacitor': 'C', '03_Inductor': 'L',
               '04_FerriteBead': 'L', '06_Diode': ('LED' if ('发光' in c or 'LED' in up) else 'D')}[typ]
        return [_F('family', '类型', '如 ' + fam, fam, ''), _F('size', '尺寸', '如 0402', size, '')]

    if typ == '17_Crystal':
        return [_F('family', '类型', 'XTAL', 'XTAL', ''), _F('pins', '脚数', '如 4', pins or '4', ''),
                _F('size', '尺寸', '如 7X5', dims or size, '_'), _F('mount', '贴/插', 'SM/TM', mount or 'SM', '_')]

    if typ == '05_Fuse':
        fam = 'F' if (size and not pins) else 'FUSE'
        return [_F('family', '类型', 'FUSE/F', fam, ''), _F('pins', '脚数', '如 2', pins, ''),
                _F('size', '尺寸', '如 20X5P2', dims or size, '_'), _F('mount', '贴/插', 'SM/TM', mount or 'SM', '_')]

    if typ == '19_Switch':
        return [_F('family', '类型', 'SW', 'SW', ''), _F('pins', '脚数', '如 4', pins, ''),
                _F('size', '尺寸', '如 6X6P3', dims or size, '_'), _F('mount', '贴/插', 'SM/TM', mount or 'SM', '_')]

    if typ == '21_Relay':
        return [_F('family', '类型', 'RELAY', 'RELAY', ''), _F('pins', '脚数', '如 8', pins, ''),
                _F('size', '尺寸', '如 14P8X7P3', dims or size, '_'), _F('mount', '贴/插', 'SM/TM', mount or 'SM', '_')]

    if typ == '18_Transformer':
        return [_F('family', '类型', 'TRANS', 'TRANS', ''), _F('pins', '脚数', '如 24', pins, ''),
                _F('size', '尺寸', '如 17P53X13P97', dims, '_'), _F('mount', '贴/插', 'SM/TM', mount or 'SM', '_')]

    # 连接器：族 + 脚数_尺寸_间距_贴插
    if typ == '20_Connector' or any(k in c for k in ('胶壳', '排针', '排母', '插座', '端子', '插头', '卡座')):
        fam = ''
        for key, val in [('FPC', 'FPC'), ('FFC', 'FPC'), ('RJ', 'RJ'), ('HDMI', 'HDMI'), ('SATA', 'SATA'),
                         ('BNC', 'BNC'), ('SFP', 'SFP'), ('SD_CARD', 'SD_CARD'), ('SD', 'SD_CARD'),
                         ('FINGER', 'FINGER'), ('DC', 'DC')]:
            if key in up or key in (mpn or '').upper() or key in real.upper():
                fam = val
                break
        return [_F('family', '类型', '如 FPC/RJ/DC', fam, ''), _F('pins', '脚数', '如 10', pins, ''),
                _F('size', '尺寸', '如 9P1X4P5', dims, '_'), _F('pitch', '间距', '如 0P5', pitch or norm_pitch_text(spacing), '_'),
                _F('mount', '贴/插', 'SM/TM', mount or 'SM', '_')]

    # IC / 其它芯片族
    parts = _fp_parts(real)
    if parts:
        pin_prefix = '_' if parts.get('mode') == 'sot' else ''
        return [_F('family', '类型', '如 TQFP', parts['family'], ''),
                _F('pins', '脚数', '如 64', parts['pins'], pin_prefix),
                _F('size', '尺寸', '如 10X10', parts['size'], '_'),
                _F('pitch', '间距', '如 0P8', parts['pitch'], '_'),
                _F('mount', '贴/插', 'SM/TM', parts['mount'], '_')]

    # 晶体管/MOS 的 SOT 封装（未在 IC 族识别时）
    if typ in ('07_Transistor', '08_MOSFET'):
        return [_F('family', '类型', '如 SOT23', 'SOT23', ''), _F('pins', '脚数', '如 3', pins or '3', '_'),
                _F('size', '尺寸', '如 6X6P3', dims, '_'), _F('mount', '贴/插', 'SM/TM', mount or 'SM', '_')]
    return None


def derive_names(typ, category, pkg, mpn, params):
    """Derive (Library Ref symbol, Footprint Ref) from the two naming spec docs."""
    c = category or ''
    up = c.upper()
    pkg = (pkg or '').replace('\u200b', '').strip()
    params = params or {}
    size = _size_token(pkg)
    pins = _pins_from_fp(pkg)
    pins_i = int(re.sub(r'\D', '', pins)) if pins else None
    warn = []
    sym = None

    # ---- Library Ref (symbol) per 原理图符号命名速查表 ----
    if '排阻' in c:
        sym = 'RN8'
    elif '热敏' in c and '电阻' in c:
        sym = 'RT2'
    elif '压敏' in c and '电阻' in c:
        sym = 'RV2'
    elif '光敏' in c and '电阻' in c:
        sym = 'RH2'
    elif '电位器' in c or '可调电阻' in c:
        sym = 'RP3'
    elif '电阻' in c:
        sym = 'R2'
    elif '排容' in c:
        sym = 'C8'
    elif '钽' in c and '电容' in c:
        sym = 'C2_POL_TA'
    elif '超级电容' in c:
        sym = 'C2_POL_SC'
    elif '电解' in c and '电容' in c:
        sym = 'C2_POL'
    elif '电容' in c:
        sym = 'C2'
    elif '共模' in c and ('电感' in c or '扼流' in c):
        sym = 'L4'
    elif '变压器' in c:
        sym = 'T4'
    elif '磁珠' in c:
        sym = 'FB'
    elif '电感' in c:
        sym = 'L2'
    elif ('发光' in c) or ('LED' in up):
        col = _led_color(c)
        sym = 'D2_LED' + ('_' + col if col else '')
    elif '肖特基' in c:
        sym = 'D2_SCH'
    elif '稳压' in c and '二极管' in c:
        sym = 'D2_Z'
    elif 'TVS' in up or '瞬态抑制' in c:
        sym = 'D2_TVS' + ('_BI' if '双向' in c else '')
    elif '整流桥' in c:
        sym = 'D4_BR'
    elif '二极管' in c:
        sym = 'D2'
    elif 'IGBT' in up:
        sym = 'Q3_IGBT' + (('_' + mpn) if mpn else '')
    elif ('MOS' in up) or ('场效应' in c):
        if 'P沟道' in c or 'P-MOS' in up:
            ch = 'PMOS'
        elif 'N沟道' in c or 'N-MOS' in up:
            ch = 'NMOS'
        else:
            ch = 'NMOS'
        sym = 'Q%d_%s%s' % (pins_i or 3, ch, ('_' + mpn) if mpn else '')
    elif '三极管' in c or '晶体管' in c:
        tt = 'NPN' if 'NPN' in up else ('PNP' if 'PNP' in up else 'NPN')
        sym = 'Q%d_%s%s' % (pins_i or 3, tt, ('_' + mpn) if mpn else '')
    elif '晶振' in c or '晶体' in c or '谐振' in c:
        sym = 'Y%d%s' % (pins_i or 4, '_OSC' if '有源' in c else '')
    elif '保险丝' in c or '熔断' in c:
        sym = 'F2'
    elif '继电器' in c:
        sym = 'K%d' % (pins_i or 5)
    elif '按键' in c or '开关' in c:
        sym = 'S%d' % (pins_i or 4)
    elif any(k in c for k in ('连接器', '插座', '端子', '排针', '排母', '卡座', '胶壳', '插头')):
        n = re.search(r'-(\d{2})[VP]-', mpn or '')
        pins_c = n.group(1).lstrip('0') if n else ''
        sym = ('J%s' % pins_c) if pins_c else ('J%d' % pins_i if pins_i else 'J')
    elif '传感器' in c:
        sym = 'H%d' % (pins_i or 3)
    elif '电池' in c:
        sym = 'G%d_POL%s' % (pins_i or 2, ('_' + mpn) if mpn else '')
    elif '喇叭' in c or '扬声器' in c:
        sym = 'B2'
    elif '蜂鸣器' in c or '麦克风' in c:
        sym = 'B2_POL'
    elif '电机' in c or '风扇' in c:
        sym = 'M2_POL'
    elif '天线' in c:
        sym = 'W1'
    elif '安装孔' in c:
        sym = 'MTG1'
    elif '测试点' in c:
        sym = 'TP1'
    elif '数码管' in c:
        sym = 'V10_CC'
    elif '液晶' in c:
        sym = 'V16'
    elif '滤波器' in c:
        sym = 'Z%d' % (pins_i or 4)
    else:
        if pins_i and mpn:
            sym = 'U%d_%s' % (pins_i, mpn)
        elif mpn:
            sym = 'U_' + mpn
            warn.append('符号未取到引脚数（用 U_型号），请核对')
        else:
            sym = 'U'

    # ---- Footprint Ref (H): type-driven template, never copy the page cell verbatim ----
    fp = ''
    fp_parts = None
    fields = fp_fields(typ, c, pkg, mpn, params)
    if fields:
        fp = compose_fields(fields)
        fp_parts = {'mode': 'tpl', 'fields': fields}
        if not fp:
            warn.append('封装需按规范填写：把下方各段填好即可自动生成')
        elif typ == '20_Connector':
            warn.append('连接器封装已按族+脚数+尺寸+间距+贴插生成，请核对')
    else:
        warn.append('未能判定该类型的封装规则，请手工填写 Footprint Ref')
    return sym, fp, fp_parts, warn


def build_description(typ, category, part_type, value, mpn, params, pkg):
    """Compose the Description (E 列) per the AD_DBLib per-type conventions."""
    def g(*keys):
        for k in keys:
            v = params.get(k)
            if v and str(v).strip() and str(v).strip() != '-':
                return str(v).strip()
        return ''
    def j(parts, sep='-'):
        return sep.join(str(x) for x in parts if x not in (None, ''))

    cat = category or part_type or ''
    upc = cat.upper()
    tol = _norm_tol(g('精度') or g('容差'))
    first_val = (value or '').split(' ')[0] if value else ''

    if typ == '01_Resistor':
        if '压敏' in cat:
            return j(['压敏电阻', mpn or '1210', g('压敏电压', '工作电压'), 'DIP' if 'DIP' in (pkg or '').upper() else pkg])
        if '热敏' in cat:
            return j(['热敏电阻', mpn or '', ('±' + tol if tol else ''), pkg, g('功率')])
        return j(['贴片电阻', g('阻值') or first_val, tol, pkg])
    if typ == '02_Capacitor':
        segs = [g('容值') or (value.split('/')[0] if value else ''), g('耐压', '额定电压'), pkg, tol, g('温度系数', '介质')]
        return '贴片电容' + '/'.join([s for s in segs if s])
    if typ == '03_Inductor':
        name = '共模电感' if '共模' in cat else '功率电感'
        return j([name, mpn or '', g('感值'), g('额定电流', '饱和电流'), g('尺寸')])
    if typ == '04_FerriteBead':
        imp = g('阻抗', '标称阻抗')
        return j(['贴片磁珠', mpn or '', g('额定电流'), (imp + 'Ω100MHz' if imp else ''), pkg])
    if typ == '05_Fuse':
        if '座' in cat:
            return j(['保险座', mpn or ''])
        if '一次性' in cat or '慢断' in cat:
            return j(['一次性保险-延时慢断保险' + (mpn or ''), g('额定电流'), g('额定电压')])
        return j(['自恢复保险', mpn or '', g('额定电流'), g('额定电压'), pkg])
    if typ == '06_Diode':
        upc = cat.upper()
        if '发光' in cat or 'LED' in upc:
            colmap = [('翠绿', '翠绿色'), ('紫外', '紫外'), ('红', '红色'), ('黄', '黄色'), ('绿', '绿色'), ('蓝', '蓝色'), ('白', '白色'), ('橙', '橙色')]
            col = next((v for k, v in colmap if k in cat), cat)
            return j(['发光二极管', col, pkg])
        if '稳压' in cat:
            return j(['稳压二极管', mpn or '', g('额定电流', '正向电流'), g('齐纳电压', '击穿电压', '工作电压'), pkg])
        if 'TVS' in upc or '瞬态' in cat:
            return j([cat or 'TVS', mpn or '', g('峰值电流', '额定电流'), g('反向关断电压', '工作电压', '击穿电压'), pkg])
        if '整流桥' in cat:
            return j(['整流桥', mpn or '', g('额定电流', '正向电流'), g('反向电压', '工作电压'), pkg])
        return j([cat or '二极管', mpn or '', g('额定电流', '正向电流'), g('反向电压', '工作电压'), pkg])
    if typ == '07_Transistor':
        return j([cat or '三极管', mpn or '', g('集电极电流', '额定电流'), g('集电极-发射极电压', '击穿电压', '工作电压'), pkg])
    if typ == '08_MOSFET':
        return j([cat or 'MOS', mpn or '', g('漏源电流', '额定电流'), g('漏源电压', '击穿电压'), pkg])
    if typ == '09_Optocoupler':
        return j([cat or '光耦', mpn or '', (g('通道数') + '通道' if g('通道数') else ''), pkg])
    if typ == '10_Amplifier':
        name = '运放IC' if ('运放' in cat or '放大' in cat) else ('模拟IC' if '模拟' in cat else (cat or 'IC'))
        return j([name, mpn or '', pkg])
    if typ == '11_LogicIC':
        if '寄存器' in cat:
            name = '寄存器IC'
        elif '复位' in cat:
            name = '复位IC'
        elif '逻辑' in cat or '时钟' in cat or '门' in cat:
            name = '逻辑IC'
        else:
            name = (cat + 'IC') if cat else '逻辑IC'
        return j([name, mpn or '', pkg])
    if typ == '12_DriverIC':
        return j(['IC ' + (mpn or ''), cat, pkg])
    if typ == '13_PowerIC':
        if '复位' in cat or '检测' in cat:
            return j(['复位IC', mpn or '', pkg])
        if 'DCDC' in cat.upper() or 'DC-DC' in cat.upper():
            return j(['IC', mpn or '', 'DCDC', pkg])
        return j(['IC', mpn or '', pkg])
    if typ == '14_Communication':
        if '协议' in cat:
            return j(['协议IC', mpn or '', pkg])
        return j(['IC-' + (mpn or ''), cat, pkg])
    if typ == '15_MCU':
        if '处理器' in cat or 'STM' in (cat.upper()):
            return j([cat or '处理器', mpn or '', pkg], ' ')
        return j(['IC-' + (mpn or ''), pkg])
    if typ == '16_Memory':
        return j(['IC-' + (mpn or ''), 'EEPROM存储器', pkg])
    if typ == '17_Crystal':
        name = '有源晶振' if '有源' in cat else '无源晶振'
        return j([name, mpn or '', g('频率'), g('频率精度', '精度'), g('负载电容', '容值'), pkg])
    if typ == '18_Transformer':
        return j([cat or '变压器', mpn or '', pkg])
    if typ == '19_Switch':
        return j([cat or '开关', mpn or '', g('位数'), pkg])
    if typ == '20_Connector':
        return j([cat, mpn or ''])
    if typ == '21_Relay':
        return j([cat, mpn or ''])
    if typ == '22_Sensor':
        return j(['热敏电阻', mpn or '', ('±' + tol if tol else ''), pkg, g('功率')])
    if typ == '23_UNREAL':
        return j(['虚物料', mpn or value or ''])
    return j([cat, mpn or value, pkg])


def generate_row(url, html, target_path="", lib_path="", fp_path=""):
    """库文件名按目标表格名前缀自动推出（CSY_DBLib1.xlsx -> CSY_SCH.SchLib / CSY_PCB.PcbLib），不写死任何库名。"""
    lib_path, fp_path, _lib_note = derive_lib_names(target_path, lib_path, fp_path)
    category = _jfield(html, 'category') or _param(html, '商品目录') or ''
    mpn = _jfield(html, 'mpn') or _param(html, '商品型号')
    sku = _jfield(html, 'sku') or _param(html, '商品编号')
    brand = _jbrand(html)
    pkg = _dd(html, '商品封装', '封装') or _param(html, '商品封装', '封装') or ''
    desc = _jfield(html, 'description') or ''
    price = None
    pm = re.search(r'价格\s*[:：￥¥]?\s*([0-9]+(?:\.[0-9]+)?)\s*元', desc)
    if pm:
        price = pm.group(1)

    params = {}
    for label in ['阻值', '精度', '容值', '耐压', '额定电压', '感值', '额定电流', '阻抗', '标称阻抗',
                  '功率', '额定功率', '工作电压', '容差', '温度系数', '工作温度', '通道数',
                  '频率', '频率精度', '负载电容', '齐纳电压', '击穿电压', '反向关断电压', '反向电压',
                  '峰值电流', '正向电流', '正向压降', '集电极电流', '集电极-发射极电压',
                  '漏源电流', '漏源电压', '尺寸', '位数', '间距', '触点形式', '线圈电压',
                  '负载电压', '负载电流', '压敏电压']:
        v = _param(html, label)
        if v:
            params[label] = v

    typ, ref = _type_of(category)
    warnings = []
    if not typ:
        warnings.append('未能判定物料类型，请手工指定 A 列')
    if not mpn:
        warnings.append('未取到型号(MPN)')

    # value
    tolv = _norm_tol(params.get('精度') or params.get('容差'))
    if typ == '01_Resistor':
        base = params.get('阻值') or ''
        value = (base + (' ' + tolv if tolv else '')).strip()
    elif typ == '02_Capacitor':
        base = params.get('容值') or ''
        volt = params.get('耐压') or params.get('额定电压') or ''
        value = base + ('/' + volt if volt else '')
    elif typ == '03_Inductor':
        base = params.get('感值') or ''
        cur = params.get('额定电流') or ''
        value = (base + (' ' + cur if cur else '')).strip()
    elif typ == '04_FerriteBead':
        imp = params.get('阻抗') or params.get('标称阻抗') or ''
        cur = params.get('额定电流') or ''
        value = imp + ('-' + cur if cur else '')
    else:
        value = mpn or ''

    # partType (C)
    if typ in ('01_Resistor', '02_Capacitor', '03_Inductor', '04_FerriteBead') and re.fullmatch(r'\d{3,5}', pkg or ''):
        kind = {'01_Resistor': '贴片电阻', '02_Capacitor': '贴片电容', '03_Inductor': '贴片电感', '04_FerriteBead': '磁珠'}[typ]
        part_type = pkg + kind
    else:
        part_type = category or ''

    # Library Ref (F) + Footprint Ref (H) per the two naming-spec docs
    library_ref, footprint, fp_parts, name_warn = derive_names(typ, category, pkg, mpn, params)
    warnings.extend(name_warn)
    if price is None:
        warnings.append('未取到价格，N 列留空或手工填写')

    description = build_description(typ, category, part_type, value, mpn, params, pkg)

    row = {
        'type': typ, 'partType': part_type, 'value': value, 'description': description,
        'libraryRef': library_ref, 'libraryPath': str(lib_path or '').strip(),
        'footprintRef': footprint, 'footprintPath': str(fp_path or '').strip(), 'fpParts': fp_parts,
        'manufacturer': brand, 'datasheet': clean_url(url), 'temperature': params.get('工作温度'),
        'price': price, 'model': mpn, 'date': datetime.date.today().strftime('%Y.%m.%d'),
    }
    raw = {'category': category, 'mpn': mpn, 'sku': sku, 'brand': brand, '封装': pkg,
           'price': price, 'params': params}
    return row, raw, warnings


def main():
    raw = sys.argv[1]
    cmd = json.loads(base64.b64decode(raw).decode("utf-8"))
    op = cmd["op"]
    path = cmd.get("targetPath", "")
    sheet = cmd.get("sheetName", "New Material")
    data_dir = cmd.get("dataDir") or os.path.join(os.path.expanduser("~"), ".dsh", "material-assistant")
    # 用户本机选的库文件（原理图库 / PCB 库），任何库名都不写死。
    lib_path = str(cmd.get("libPath") or "").strip()
    fp_path = str(cmd.get("fpPath") or "").strip()

    if op == "list":
        print(json.dumps({"ok": True, **list_workbooks(cmd.get("dir") or os.path.dirname(path), cmd.get("recursive", False))}, ensure_ascii=False))
        return
    if op == "sheets":
        p = cmd.get("targetPath") or path
        try:
            import warnings
            warnings.filterwarnings("ignore")
            import openpyxl
            wb = openpyxl.load_workbook(p, read_only=True)
            names = list(wb.sheetnames)
            wb.close()
            print(json.dumps({"ok": True, "path": p, "sheets": names}, ensure_ascii=False))
        except Exception as e:
            print(json.dumps({"ok": False, "error": str(e)}, ensure_ascii=False))
        return

    if op == "parse_link":
        url = cmd.get("url")
        try:
            html_doc = _fetch_html(url)
            row, rawinfo, warnings = generate_row(url, html_doc, path, lib_path, fp_path)
            print(json.dumps({"ok": True, "url": url, "row": row, "raw": rawinfo, "warnings": warnings}, ensure_ascii=False))
        except Exception as e:
            print(json.dumps({"ok": False, "url": url, "error": str(e)}, ensure_ascii=False))
        return

    if op == "classify":
        print(json.dumps(classify_type(cmd), ensure_ascii=False))
        return

    if op == "libnames":
        lib, fp, note = derive_lib_names(path, lib_path, fp_path)
        print(json.dumps({"ok": True, "libraryPath": lib, "footprintPath": fp, "note": note}, ensure_ascii=False))
        return

    if not os.path.isfile(path):
        print(json.dumps({"ok": False, "error": "找不到表格文件: %s" % path}, ensure_ascii=False))
        return

    if op == "read":
        print(json.dumps({"ok": True, **read_workbook(path, sheet)}, ensure_ascii=False))
    elif op == "preview":
        info = read_workbook(path, sheet)
        clean, errors = normalize_rows(cmd.get("rows", []), lib_path, fp_path, path)
        dups = duplicate_report(info["rows"], clean)
        start = info["firstEmptyRow"]
        for i in range(len(clean)):
            clean[i]["_row"] = start + i
        print(json.dumps({"ok": True, "rows": clean, "errors": errors, "duplicates": dups,
                          "startRow": start}, ensure_ascii=False))
    elif op == "append":
        clean, errors = normalize_rows(cmd.get("rows", []), lib_path, fp_path, path)
        if errors:
            print(json.dumps({"ok": False, "error": "数据不完整", "errors": errors}, ensure_ascii=False))
            return
        print(json.dumps({"ok": True, **append_rows(path, sheet, clean, data_dir)}, ensure_ascii=False))
    elif op == "update":
        ups = cmd.get("updates") or []
        if not ups:
            print(json.dumps({"ok": False, "error": "updates 为空"}, ensure_ascii=False))
            return
        clean_all, errs_all = [], []
        for i, u in enumerate(ups):
            vals = u.get("values") or {}
            clean, errs = normalize_rows([vals], lib_path, fp_path, path)
            if errs:
                for e in errs:
                    errs_all.append({"index": i, "row": u.get("row"), "error": e["error"]})
            clean_all.append({"row": u.get("row"), "values": clean[0] if clean else vals})
        if errs_all:
            print(json.dumps({"ok": False, "error": "数据不完整", "errors": errs_all}, ensure_ascii=False))
            return
        print(json.dumps({"ok": True, **update_rows(path, sheet, clean_all, data_dir)}, ensure_ascii=False))
    elif op == "undo":
        print(json.dumps({"ok": True, **clear_rows(path, sheet, cmd.get("rows", []))}, ensure_ascii=False))
    else:
        print(json.dumps({"ok": False, "error": "unknown op: %s" % op}, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        import traceback
        print(json.dumps({"ok": False, "error": str(e), "trace": traceback.format_exc()}, ensure_ascii=False))
