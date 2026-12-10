/**
 * 物料助手 (Material Assistant) — Host half.
 *
 * Registers one agent tool, `material_assistant`, that previews and safely
 * appends new electronic parts into a chosen "New Material"-style sheet of a
 * workbook. The user can list candidate workbooks and set/memorise the current
 * target (file + sheet); the choice persists in the plugin data dir. The actual
 * file write goes through scripts/xlsx_io.py, which edits the .xlsx zip
 * surgically so styling and the column-A dropdown data validation are preserved.
 *
 * Imports only Node built-ins: a workspace-linked bundle cannot resolve
 * `@deepseek-ai/*` from its own location, so the tool definition is a plain
 * ToolDefinition object (raw JSON Schema) instead of defineTool.
 */
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { homedir } from 'node:os'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'

const execFileP = promisify(execFile)
const __dirname = dirname(fileURLToPath(import.meta.url))
const SCRIPT = join(__dirname, 'scripts', 'xlsx_io.py')
const RULES_PATH = join(__dirname, 'data', 'naming-rules.md')

const DEFAULT_TARGET = ''

export const inject = ['tools']

function statePath(dataDir) { return join(dataDir, 'state.json') }
function readState(dataDir) {
  try { return JSON.parse(readFileSync(statePath(dataDir), 'utf8')) } catch { return {} }
}
function writeState(dataDir, patch) {
  try {
    mkdirSync(dataDir, { recursive: true })
    const next = { ...readState(dataDir), ...patch }
    writeFileSync(statePath(dataDir), JSON.stringify(next, null, 2), 'utf8')
  } catch { /* best effort */ }
}

function resolveConfig(config) {
  const home = process.env.USERPROFILE || homedir()
  const c = config || {}
  const dataDir = c.dataDir || join(home, '.dsh', 'material-assistant')
  const st = readState(dataDir)
  return {
    targetPath: st.targetPath || c.targetPath || DEFAULT_TARGET,
    sheetName: st.sheetName || c.sheetName || 'New Material',
    // 原理图库 / PCB 库：每个人自己的库文件名不同，默认空，由用户在面板里选。
    libraryPath: st.libraryPath ?? c.libraryPath ?? '',
    footprintPath: st.footprintPath ?? c.footprintPath ?? '',
    pythonPath: c.pythonPath || join(home, '.dsh', 'dsh-runtimes', 'dsh-primary-runtime', 'dependencies', 'python', 'python.exe'),
    dataDir,
  }
}

async function runPy(cfg, cmd) {
  // 每个调用都带上用户当前选的库文件；调用方显式传的优先。
  const full = { libPath: cfg.libraryPath || '', fpPath: cfg.footprintPath || '', ...cmd }
  const payload = Buffer.from(JSON.stringify(full), 'utf8').toString('base64')
  const env = { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' }
  let stdout
  try {
    ;({ stdout } = await execFileP(cfg.pythonPath, [SCRIPT, payload], {
      encoding: 'utf8', env, maxBuffer: 32 * 1024 * 1024, windowsHide: true,
    }))
  } catch (e) {
    const out = (e && e.stdout) || ''
    const err = (e && e.stderr) || ''
    throw new Error('python helper failed: ' + (err || e.message || String(e)) + (out ? ' | out=' + out.slice(0, 800) : ''))
  }
  const text = (stdout || '').trim()
  const nl = text.lastIndexOf('\n')
  const jsonText = nl >= 0 ? text.slice(nl + 1) : text
  try { return JSON.parse(jsonText) } catch { return JSON.parse(text.slice(text.indexOf('{'))) }
}

async function doList(cfg, dir) {
  return runPy(cfg, { op: 'list', dir: dir || dirname(cfg.targetPath), targetPath: cfg.targetPath, dataDir: cfg.dataDir })
}
async function doGetTarget(cfg) {
  const s = await runPy(cfg, { op: 'sheets', targetPath: cfg.targetPath, dataDir: cfg.dataDir })
  // 库文件名不是让用户选的：按表格名前缀推（CSY_DBLib1.xlsx -> CSY_SCH.SchLib / CSY_PCB.PcbLib）
  const ln = await runPy(cfg, { op: 'libnames', targetPath: cfg.targetPath, dataDir: cfg.dataDir })
  return {
    ok: true, targetPath: cfg.targetPath, sheetName: cfg.sheetName, sheets: s.ok ? s.sheets : [],
    libraryPath: (ln && ln.libraryPath) || '', footprintPath: (ln && ln.footprintPath) || '',
    libNote: (ln && ln.note) || '',
  }
}
async function doSetTarget(cfg, targetPath, sheetName) {
  const s = await runPy(cfg, { op: 'sheets', targetPath, dataDir: cfg.dataDir })
  if (!s.ok) return { ok: false, error: '无法读取该表格: ' + (s.error || ''), targetPath }
  const sheets = s.sheets || []
  let sheet = sheetName
  if (!sheet) sheet = sheets.includes('New Material') ? 'New Material' : (sheets[0] || 'New Material')
  if (sheets.length && !sheets.includes(sheet)) return { ok: false, error: '该表格没有工作表: ' + sheet, targetPath, sheets }
  writeState(cfg.dataDir, { targetPath, sheetName: sheet })
  return { ok: true, targetPath, sheetName: sheet, sheets, saved: true }
}
async function doRead(cfg) {
  return runPy(cfg, { op: 'read', targetPath: cfg.targetPath, sheetName: cfg.sheetName, dataDir: cfg.dataDir })
}
async function doUpdate(cfg, updates) {
  const clean = (Array.isArray(updates) ? updates : [])
    .map(u => ({ row: u && u.row, values: (u && u.values) || {} }))
  if (!clean.length) return { ok: false, error: 'updates 为空' }
  const out = await runPy(cfg, {
    op: 'update', targetPath: cfg.targetPath, sheetName: cfg.sheetName, dataDir: cfg.dataDir, updates: clean,
  })
  return { ...out, targetPath: cfg.targetPath, sheetName: cfg.sheetName }
}
async function doParse(cfg, urls) {
  const results = []
  for (const url of urls) {
    try { results.push(await runPy(cfg, { op: 'parse_link', url, targetPath: cfg.targetPath, dataDir: cfg.dataDir })) }
    catch (e) { results.push({ ok: false, url, error: String(e && e.message || e) }) }
  }
  return { ok: true, items: results }
}

function jsonResponse(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200, headers: { 'content-type': 'application/json; charset=utf-8' },
  })
}
async function readJson(request) {
  try { const t = await request.text(); return t ? JSON.parse(t) : {} } catch { return {} }
}

const ROW_FIELDS = [
  'type(物料类型,须为 Material Type 列表值,如 01_Resistor)',
  'partType(Part Type,C列,如 0402贴片电阻)',
  'value(value,D列,如 4.7K 1%)',
  'description(Description,E列,如 贴片电阻-4.7K-1%-0402)',
  'libraryRef(Library Ref,F列,如 RES)',
  'libraryPath(Library Pash,G列,用户自己选的 .SchLib 文件名)',
  'footprintRef(Footprint Ref,H列,如 R0402)',
  'footprintPath(Footprint Path,I列,用户自己选的 .PcbLib 文件名)',
  'manufacturer(Manufacturer,K列,如 YAGEO(国巨))',
  'datasheet(Datasheet,L列,商品链接)',
  'temperature(Temperature,M列,可空)',
  'price(Price,N列,数字,如 0.01)',
  'vendor(厂商,O列,可空)',
  'model(型号,P列,厂家料号)',
  'other(其他字段,Q列,可空)',
  'date(添加日期,R列,可空,默认今天)',
].join('; ')

const DESCRIPTION = [
  '物料表助手：把新电子器件写入指定 Excel 的物料表（默认 New Material 表，B列"料号"留空不填）。',
  '目标表格可以改：action=list_tables 列出某文件夹下的候选表格及各自工作表；action=target 传入 targetPath(/sheetName) 设定并记住当前表格；action=target 不带参数则返回当前表格。',
  '原理图库/PCB 库文件名不用传也不用问：按目标表格名的前缀自动推出（CSY_DBLib1.xlsx → CSY_SCH.SchLib / CSY_PCB.PcbLib），除非配置里显式覆盖。',
  '流程：先 action=target 确认要写的表格（库文件名会随之推出）→ action=preview（rows 传 JSON 字符串）预览并查重 → 用户确认 → action=append 落盘；写错用 action=undo 撤销。',
  'action=rules 返回命名规范速查（物料类型/符号/封装/描述/value 规则），解析链接前先取一次。',
  'rows 为行对象数组的 JSON 字符串，字段：' + ROW_FIELDS + '。',
].join(' ')

const TOOL = {
  name: 'material_assistant',
  description: DESCRIPTION,
  parameters: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['rules', 'target', 'list_tables', 'parse_link', 'read', 'preview', 'append', 'update', 'undo'],
        description: 'rules=规范速查; target=查看/设定当前表格; list_tables=列出候选表格; parse_link=抓取解析商品链接; read=读取现有行; preview=预览并查重; append=新增行; update=改已有行; undo=撤销行',
      },
      url: { type: 'string', description: 'parse_link 要解析的商品链接（立创商城 item 链接）。' },
      rows: {
        type: 'string',
        description: '行对象数组的 JSON 字符串，如 [{"type":"01_Resistor",...}]。preview/append 使用。料号 partNumber 无需提供。',
      },
      undoRows: {
        type: 'array', items: { type: 'number' },
        description: 'undo 时要清空的行号数组。',
      },
      updates: {
        type: 'string',
        description: 'update 用：行对象数组的 JSON 字符串，如 [{"row":2,"values":{"value":"0Ω 1%",...}}]。row 是表格里的实际行号；values 只给要改的字段（空字符串=清空该格）。',
      },
      targetPath: { type: 'string', description: '要写入的表格绝对路径（.xlsx）。target 动作用于设定；其它动作可临时覆盖。' },
      sheetName: { type: 'string', description: '工作表名；target 设定表格时可一并指定，缺省优先 New Material，否则用第一个工作表。' },
      dir: { type: 'string', description: 'list_tables 要扫描的文件夹；缺省为当前表格所在文件夹。' },
      libraryPath: { type: 'string', description: '一般不用传：原理图库文件名（G列）由表格名前缀自动推出。仅在表格名不带 字母_ 前缀时用来显式覆盖，如 MYLIB_SCH.SchLib。' },
      footprintPath: { type: 'string', description: '一般不用传：PCB 库文件名（I列）由表格名前缀自动推出；仅在需要显式覆盖时传，如 MYLIB_PCB.PcbLib。' },
    },
    required: ['action'],
    additionalProperties: false,
  },
  output: {
    schema: { type: 'string' },
    render: (_args, value) => [{ type: 'text', text: value }],
  },
  async execute(args) {
    const cfg = resolveConfig(TOOL_CONFIG)
    const action = args && args.action
    // 调用时显式给的库文件名，本次生效（不落盘，除非用 action=libs）。
    if (args && args.libraryPath !== undefined) cfg.libraryPath = String(args.libraryPath || '').trim()
    if (args && args.footprintPath !== undefined) cfg.footprintPath = String(args.footprintPath || '').trim()

    const rowsArr = () => {
      const raw = args ? args.rows : undefined
      if (raw === undefined || raw === null || raw === '') return []
      if (Array.isArray(raw)) return raw
      try { return JSON.parse(raw) } catch (e) { throw new Error('rows 不是合法 JSON: ' + e.message) }
    }

    if (action === 'rules') {
      let rules = ''
      try { rules = readFileSync(RULES_PATH, 'utf8') } catch { rules = '(rules file missing)' }
      return JSON.stringify({ ok: true, targetPath: cfg.targetPath, sheetName: cfg.sheetName, rules })
    }

    if (action === 'list_tables') {
      return JSON.stringify(await doList(cfg, args.dir))
    }

    if (action === 'parse_link') {
      if (!args.url) return JSON.stringify({ ok: false, error: 'url 为空' })
      const res = await runPy(cfg, { op: 'parse_link', url: args.url, targetPath: cfg.targetPath, dataDir: cfg.dataDir })
      return JSON.stringify(res)
    }

    if (action === 'target') {
      if (args.targetPath) return JSON.stringify(await doSetTarget(cfg, args.targetPath, args.sheetName))
      return JSON.stringify(await doGetTarget(cfg))
    }

    if (action === 'read') {
      if (args && args.targetPath) cfg.targetPath = args.targetPath
      const info = await runPy(cfg, { op: 'read', targetPath: cfg.targetPath, sheetName: cfg.sheetName, dataDir: cfg.dataDir })
      return JSON.stringify(info)
    }

    if (action === 'preview') {
      if (args && args.targetPath) cfg.targetPath = args.targetPath
      const res = await runPy(cfg, { op: 'preview', targetPath: cfg.targetPath, sheetName: cfg.sheetName, dataDir: cfg.dataDir, rows: rowsArr() })
      return JSON.stringify(res)
    }

    if (action === 'append') {
      if (args && args.targetPath) cfg.targetPath = args.targetPath
      const rows = rowsArr()
      if (!Array.isArray(rows) || rows.length === 0) {
        return JSON.stringify({ ok: false, error: 'rows 为空，无可写入内容' })
      }
      const res = await runPy(cfg, { op: 'append', targetPath: cfg.targetPath, sheetName: cfg.sheetName, dataDir: cfg.dataDir, rows })
      return JSON.stringify(res)
    }

    if (action === 'update') {
      if (args && args.targetPath) cfg.targetPath = args.targetPath
      let ups = args && args.updates
      if (typeof ups === 'string') { try { ups = JSON.parse(ups) } catch (e) { return JSON.stringify({ ok: false, error: 'updates 不是合法 JSON: ' + e.message }) } }
      return JSON.stringify(await doUpdate(cfg, ups))
    }

    if (action === 'undo') {
      if (args && args.targetPath) cfg.targetPath = args.targetPath
      if (!Array.isArray(args.undoRows) || args.undoRows.length === 0) {
        return JSON.stringify({ ok: false, error: 'undoRows 为空' })
      }
      const res = await runPy(cfg, { op: 'undo', targetPath: cfg.targetPath, sheetName: cfg.sheetName, dataDir: cfg.dataDir, rows: args.undoRows })
      return JSON.stringify(res)
    }

    return JSON.stringify({ ok: false, error: 'unknown action: ' + String(action) })
  },
}

let TOOL_CONFIG = undefined

export function apply(ctx, config) {
  TOOL_CONFIG = config
  ctx.tools.register(TOOL)

  // Plain HTTP routes under /api so the sidebar panel can call the Host directly
  // (browser same-origin fetch) without a generated Typert Remote.
  ctx.inject(['connection'], (scope) => {
    const reg = (path, methods, handler) => scope.connection.fetch.register({
      path, methods, requestBody: 'buffered',
      fetch: async (request) => {
        try { return await handler(request) }
        catch (e) { return jsonResponse({ ok: false, error: String((e && e.message) || e) }, 500) }
      },
    })
    scope.effect(() => {
      const offs = [
        reg('/api/material-assistant/state', ['GET'], async () => jsonResponse(await doGetTarget(resolveConfig(TOOL_CONFIG)))),
        reg('/api/material-assistant/list', ['POST'], async (req) => {
          const body = await readJson(req)
          return jsonResponse(await doList(resolveConfig(TOOL_CONFIG), body.dir))
        }),
        reg('/api/material-assistant/target', ['POST'], async (req) => {
          const body = await readJson(req)
          return jsonResponse(await doSetTarget(resolveConfig(TOOL_CONFIG), body.targetPath, body.sheetName))
        }),
        reg('/api/material-assistant/libs', ['POST'], async () => jsonResponse(await doGetTarget(resolveConfig(TOOL_CONFIG)))),
        reg('/api/material-assistant/parse', ['POST'], async (req) => {
          const body = await readJson(req)
          const urls = Array.isArray(body.urls) ? body.urls : (body.url ? [body.url] : [])
          return jsonResponse(await doParse(resolveConfig(TOOL_CONFIG), urls))
        }),
        reg('/api/material-assistant/read', ['POST'], async (req) => {
          const body = await readJson(req)
          const cfg = resolveConfig(TOOL_CONFIG)
          if (body.targetPath) cfg.targetPath = body.targetPath
          if (body.sheetName) cfg.sheetName = body.sheetName
          return jsonResponse(await doRead(cfg))
        }),
        reg('/api/material-assistant/update', ['POST'], async (req) => {
          const body = await readJson(req)
          const cfg = resolveConfig(TOOL_CONFIG)
          if (body.targetPath) cfg.targetPath = body.targetPath
          if (body.sheetName) cfg.sheetName = body.sheetName
          return jsonResponse(await doUpdate(cfg, body.updates))
        }),
        reg('/api/material-assistant/append', ['POST'], async (req) => {
          const body = await readJson(req)
          const cfg = resolveConfig(TOOL_CONFIG)
          const rows = Array.isArray(body.rows) ? body.rows : []
          if (!rows.length) return jsonResponse({ ok: false, error: 'rows 为空' })
          if (body.targetPath) cfg.targetPath = body.targetPath
          if (body.sheetName) cfg.sheetName = body.sheetName
          const out = await runPy(cfg, { op: 'append', targetPath: cfg.targetPath, sheetName: cfg.sheetName, dataDir: cfg.dataDir, rows })
          return jsonResponse({ ...out, targetPath: cfg.targetPath, sheetName: cfg.sheetName })
        }),
        reg('/api/material-assistant/classify', ['POST'], async (req) => {
          const b = await readJson(req)
          const cfg = resolveConfig(TOOL_CONFIG)
          return jsonResponse(await runPy(cfg, {
            op: 'classify', category: b.category, partType: b.partType, value: b.value, model: b.model,
            targetPath: cfg.targetPath, dataDir: cfg.dataDir,
          }))
        }),
        reg('/api/material-assistant/undo', ['POST'], async (req) => {
          const body = await readJson(req)
          const cfg = resolveConfig(TOOL_CONFIG)
          return jsonResponse(await runPy(cfg, { op: 'undo', targetPath: cfg.targetPath, sheetName: cfg.sheetName, dataDir: cfg.dataDir, rows: Array.isArray(body.rows) ? body.rows : [] }))
        }),
      ]
      return () => { for (const off of offs) { try { if (typeof off === 'function') off() } catch { /* ignore */ } } }
    }, 'material-assistant: http routes')
  })
}
