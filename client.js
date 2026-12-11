window.__ModuleLoader__.load({
  id: '@local/dsh-material-assistant',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const PANEL_ID = 'material-assistant'
    // 目标表格由用户自己选，本机上次的选择存在 state.json / localStorage 里。
    const DEFAULT_TARGET = ''

    const TYPES = ['01_Resistor', '02_Capacitor', '03_Inductor', '04_FerriteBead', '05_Fuse', '06_Diode',
      '07_Transistor', '08_MOSFET', '09_Optocoupler', '10_Amplifier', '11_LogicIC', '12_DriverIC',
      '13_PowerIC', '14_Communication', '15_MCU', '16_Memory', '17_Crystal', '18_Transformer',
      '19_Switch', '20_Connector', '21_Relay', '22_Sensor', '23_UNREAL']

    function MaterialIcon({ size }) {
      const s = size || 20
      return h('svg', {
        width: s, height: s, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true, style: { display: 'block' },
      },
        h('rect', { x: 4, y: 4, width: 16, height: 16, rx: 2 }),
        h('path', { d: 'M8 8h8M8 12h8M8 16h5' }),
        h('circle', { cx: 17.5, cy: 17.5, r: 2.6, fill: 'currentColor', stroke: 'none' })
      )
    }

    function MaSelect(props) {
      // Fully custom dropdown so the closed control AND the open option list both
      // follow the plugin theme (a native <select> popup cannot be styled).
      const [open, setOpen] = React.useState(false)
      const ref = React.useRef(null)
      React.useEffect(() => {
        if (!open) return undefined
        const onDoc = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
        document.addEventListener('mousedown', onDoc)
        return () => document.removeEventListener('mousedown', onDoc)
      }, [open])
      const opts = props.options || []
      const cur = opts.find(o => o.value === (props.value || ''))
      const label = cur ? cur.label : (props.placeholder || '')
      const style = props.width ? { width: props.width } : undefined
      return h('div', { className: 'ma-drop', ref: ref, style },
        h('button', { type: 'button', className: 'ma-drop-btn', onClick: () => setOpen(o => !o) },
          h('span', { className: 'ma-drop-label' + (props.value ? '' : ' ph') }, label),
          h('svg', { className: 'ma-drop-arrow', width: 12, height: 12, viewBox: '0 0 12 12', 'aria-hidden': true },
            h('path', { d: 'M2.5 4.5L6 8l3.5-3.5', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' })
          )
        ),
        open && h('div', { className: 'ma-drop-menu' },
          opts.map(o => h('button', {
            type: 'button', key: o.value, className: 'ma-drop-item' + (o.value === (props.value || '') ? ' on' : ''),
            onClick: () => { props.onChange(o.value); setOpen(false) },
          }, o.label))
        )
      )
    }

    function normPitch(raw) {
      if (raw == null) return ''
      let s = String(raw).trim().toLowerCase()
      s = s.replace(/mm/g, '').replace(/[\s]/g, '')
      s = s.replace(/p/g, '.')          // unify lower p to decimal point
      s = s.replace(/[^0-9.]/g, '')     // keep only digits and dots
      const parts = s.split('.')
      s = parts.shift() + (parts.length ? '.' + parts.join('') : '')
      return s.replace(/\./g, 'P')       // decimal point -> uppercase P
    }
    function normSize(raw) {
      if (raw == null) return ''
      let s = String(raw).trim().toLowerCase().replace(/mm/g, '').replace(/\s/g, '')
      s = s.replace(/[x*×＊]/g, 'X')
      return s.replace(/[^0-9X.]/g, '')
    }
    function normPins(raw) {
      return String(raw == null ? '' : raw).replace(/[^0-9]/g, '')
    }
    function normMount(raw) {
      const s = String(raw == null ? '' : raw).toLowerCase()
      if (/tm|插|通孔|直插/.test(s)) return 'TM'
      if (/sm|贴|smd|surface/.test(s)) return 'SM'
      return String(raw || '').toUpperCase()
    }
    function normField(key, v) {
      if (key === 'family') return String(v == null ? '' : v).toUpperCase().replace(/\s/g, '')
      if (key === 'pins') return normPins(v)
      if (key === 'size') return normSize(v)
      if (key === 'pitch') return normPitch(v)
      if (key === 'mount') return normMount(v)
      return v
    }

    function assembleFp(p) {
      if (!p) return ''
      // Template form: server sends ordered fields with their own separators.
      if (Array.isArray(p.fields) && p.fields.length) {
        const vals = p.fields.map(f => normField(f.key, f.value || ''))
        if (!vals[0]) return ''      // 首段（类型/族）未填 -> 不给残缺名
        let out = '', first = true
        p.fields.forEach((f, i) => {
          const v = vals[i]
          if (!v) return
          out += (first ? '' : (f.prefix || '')) + v
          first = false
        })
        return out
      }
      // Legacy shape (ic/sot)
      const fam = String(p.family || '').toUpperCase()
      if (p.mode === 'sot') return p.pins ? (fam + '_' + normPins(p.pins)) : fam
      let s = fam + normPins(p.pins)
      const size = normSize(p.size || '')
      const pitch = normPitch(p.pitch || '')
      if (size) s += '_' + size
      if (pitch) s += '_' + pitch
      if (p.mount) s += '_' + normMount(p.mount)
      return s
    }

    function FpBuilder(props) {
      const parts = props.parts
      const fields = Array.isArray(parts.fields) && parts.fields.length
        ? parts.fields
        : [
          { key: 'family', label: '类型', value: parts.family },
          { key: 'pins', label: '脚数', value: parts.pins },
          { key: 'size', label: '尺寸', value: parts.size },
          { key: 'pitch', label: '焊盘间距(2.54→2P54)', value: parts.pitch },
          { key: 'mount', label: '贴/插', value: parts.mount },
        ].filter(f => !(parts.mode === 'sot' && (f.key === 'size' || f.key === 'pitch' || f.key === 'mount')))
      const update = (idx, raw) => {
        const next = fields.map((f, i) => i === idx ? { ...f, value: normField(f.key, raw) } : f)
        props.onChange({ ...parts, fields: next })
      }
      const CAP = { family: '类型/族', pins: '脚数', size: '尺寸', pitch: '焊盘间距', mount: '贴装/插件' }
      const TIP = {
        family: '封装族/类型，如 TQFP、FPC、SOT23、XTAL',
        pins: '脚位数量，只写数字，如 64',
        size: '本体尺寸或长宽，如 10X10、6X6P3（小数点写 P）',
        pitch: '焊盘中心间距，2.54 / 2p54 / 2.54mm 都写成 2P54',
        mount: '贴片写 SM，插件写 TM',
      }
      const nodes = []
      fields.forEach((f, idx) => {
        if (idx > 0) nodes.push(h('span', { key: 'op' + idx, className: 'ma-op' }, '+'))
        const ex = String(f.ex || f.hint || '').replace(/^如\s*/, '')
        nodes.push(h('div', { key: 'col-' + f.key, className: 'ma-fpcol' },
          h('span', { key: 'cap', className: 'ma-cap', title: TIP[f.key] || f.label }, CAP[f.key] || f.label || f.key),
          h('input', {
            key: 'in-' + f.key, className: 'ma-inp ma-part', value: f.value || '',
            placeholder: ex, title: (CAP[f.key] || f.label || '') + '：' + (TIP[f.key] || ex),
            onChange: e => update(idx, e.target.value),
          })
        ))
      })
      nodes.push(h('span', { key: 'eq', className: 'ma-op' }, '='))
      nodes.push(h('div', { key: 'col-final', className: 'ma-fpcol ma-fpcol-final' },
        h('span', { className: 'ma-cap' }, '最终封装名'),
        h('input', {
          className: 'ma-inp ma-final', value: assembleFp(parts), readOnly: true, title: '按规范自动拼出的最终封装名，只读',
        })
      ))
      return h('div', { className: 'ma-fp' }, nodes)
    }

    const CSS = `
/* 颜色全部取自 DSH 设计 token（见 dsh-client-ui-theme 的 design-platform.css）：
         - 主按钮 = --dsw-alias-button-primary-fill（浅色主题近黑 / 深色主题近白）
                       配 --dsw-alias-label-primary-foreground（浅色白字 / 深色黑字）
           ——这正是 DSH 自己 chipActive 的成对用法；不能再配 label-on-color（两个主题都是白色）。
         - 面板底色透明，直接继承所在侧栏/页面的底色，深浅主题都不会出现色块接缝。 */
      .ma-root{height:100%;overflow:auto;padding:20px 22px;box-sizing:border-box;color:var(--dsw-alias-label-primary,#1f2329);font-size:13px;line-height:1.6;background:transparent}
      .ma-head{display:flex;align-items:center;gap:10px;margin-bottom:12px}
      .ma-title{font-size:16px;font-weight:650;color:var(--dsw-alias-label-primary,inherit)}
      .ma-sec{margin:16px 0 8px;font-weight:600;display:flex;align-items:center;gap:8px;color:var(--dsw-alias-label-primary,inherit)}
      .ma-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
      .ma-inp{box-sizing:border-box;border:1px solid var(--dsw-alias-border-l3,rgba(0,0,0,.12));border-radius:var(--dsw-radius-sm,8px);padding:7px 9px;font-family:var(--ds-font-family-code,ui-monospace,Menlo,Consolas,monospace);font-size:12px;color:var(--dsw-alias-label-primary,#1f2329);background:var(--dsw-alias-bg-l2,var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base,transparent)));outline:none}
      .ma-inp::placeholder{color:var(--dsw-alias-label-caption,#9aa0a8);opacity:1}
      .ma-inp:focus{border-color:var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#4176e6))}
      .ma-inp.grow{flex:1 1 240px;min-width:180px}
      .ma-inp.sm{width:130px}
      .ma-drop{position:relative;display:inline-block;min-width:180px;max-width:100%}
      .ma-drop-btn{width:100%;box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:8px;border:1px solid var(--dsw-alias-border-l3,rgba(0,0,0,.12));border-radius:var(--dsw-radius-sm,8px);padding:7px 10px;font-size:12px;background:var(--dsw-alias-bg-l2,var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base,transparent)));color:var(--dsw-alias-label-primary,#1f2329);cursor:pointer;outline:none}
      .ma-drop-btn:hover,.ma-drop-btn:focus{border-color:var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#4176e6))}
      .ma-drop-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .ma-drop-label.ph{color:var(--dsw-alias-label-caption,#9aa0a8)}
      .ma-drop-arrow{color:var(--dsw-alias-label-tertiary,#8a8f99);flex:0 0 auto}
      .ma-drop-menu{position:absolute;z-index:60;left:0;right:0;margin-top:4px;max-height:240px;overflow:auto;background:var(--dsw-specific-menu,var(--dsw-alias-bg-l2,#fff));-webkit-backdrop-filter:var(--dsw-menu-backdrop-filter,none);backdrop-filter:var(--dsw-menu-backdrop-filter,none);border:1px solid var(--dsw-alias-border-l3,rgba(0,0,0,.12));border-radius:var(--dsw-radius-md,8px);box-shadow:var(--dsw-elevation-panel,0 6px 20px rgba(0,0,0,.18));padding:4px}
      .ma-drop-item{display:block;width:100%;text-align:left;border:0;background:transparent;color:var(--dsw-alias-label-primary,#1f2329);font-size:12px;padding:6px 9px;border-radius:var(--dsw-radius-sm,6px);cursor:pointer}
      .ma-drop-item:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
      .ma-drop-item.on{background:var(--dsw-alias-button-primary-fill,#1f2329);color:var(--dsw-alias-label-primary-foreground,#fff)}
      .ma-fp{display:flex;flex-wrap:wrap;gap:5px 4px;align-items:flex-start}
      .ma-fpcol{display:flex;flex-direction:column;gap:3px;min-width:0}
      .ma-fpcol-final{flex:1 1 140px}
      .ma-cap{font-family:inherit;font-size:10px;line-height:12px;color:var(--dsw-alias-label-tertiary,#9aa0a8);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;letter-spacing:.2px}
      .ma-fp .ma-part{width:80px;flex:0 0 auto;padding:6px 7px}
      .ma-fp .ma-part::placeholder{color:var(--dsw-alias-label-caption,#c3c8cf);font-size:11px;opacity:1}
      .ma-fp .ma-final{width:100%;box-sizing:border-box;min-width:110px;background:var(--dsw-alias-button-ghost-active-fill,var(--dsw-alias-bg-layer-2));font-weight:600}
      .ma-op{margin-top:15px;color:var(--dsw-alias-label-tertiary,#8a8f99);font-weight:700;padding:0 1px}
      .ma-list{margin-top:8px;max-height:230px;overflow:auto;border:1px solid var(--dsw-alias-border-l3,rgba(0,0,0,.12));border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-card-fill,var(--dsw-alias-bg-layer-1))}
      .ma-list .ma-hint{margin:8px 10px}
      .ma-lrow{display:grid;grid-template-columns:38px 92px 1fr;gap:2px 8px;align-items:center;width:100%;text-align:left;border:0;border-bottom:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.1));background:transparent;color:var(--dsw-alias-label-primary,#1f2329);padding:6px 9px;cursor:pointer;font:inherit;font-size:12px}
      .ma-lrow:last-child{border-bottom:0}
      .ma-lrow:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.1))}
      .ma-lrow.on{background:var(--dsw-alias-interactive-bg-hover-accent,rgba(65,118,230,.14));box-shadow:inset 2px 0 0 var(--dsw-alias-state-business-primary,#4176e6)}
      .ma-lrow.on .ma-lno,.ma-lrow.on .ma-ltype{color:var(--dsw-alias-state-business-primary,#4176e6)}
      .ma-lno{color:var(--dsw-alias-label-caption,#9aa0a8);font-family:var(--ds-font-family-code,monospace);font-size:11px}
      .ma-ltype{color:var(--dsw-alias-label-tertiary,#8a8f99);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .ma-lmain{font-weight:550;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .ma-lsub{grid-column:2 / 4;color:var(--dsw-alias-label-tertiary,#8a8f99);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px}
      .ma-card-edit{border-color:var(--dsw-alias-state-business-primary,#4176e6)}
      .ma-tag-edit{color:var(--dsw-alias-state-business-primary,#4176e6);font-weight:600}
      .ma-ask{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:10px;padding:9px 11px;border:1px solid var(--dsw-alias-state-warn-secondary,#f7ad31);border-radius:var(--dsw-radius-sm,8px);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#f59e0b) 12%,transparent)}
      .ma-ask-t{flex:1 1 180px;font-size:12px;color:var(--dsw-alias-label-primary,#1f2329)}
      .ma-req{border-color:var(--dsw-alias-state-error-primary,#ff7875);background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#ff7875) 12%,transparent)}
      .ma-ta{width:100%;box-sizing:border-box;min-height:76px;resize:vertical;border:1px solid var(--dsw-alias-border-l3,rgba(0,0,0,.12));border-radius:var(--dsw-radius-sm,8px);padding:9px 11px;font-family:var(--ds-font-family-code,ui-monospace,Menlo,Consolas,monospace);font-size:12px;line-height:1.5;color:var(--dsw-alias-label-primary,#1f2329);background:var(--dsw-alias-bg-l2,var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base,transparent)));outline:none}
      .ma-ta::placeholder{color:var(--dsw-alias-label-caption,#9aa0a8);opacity:1}
      .ma-ta:focus{border-color:var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#4176e6))}
      .ma-btns{display:flex;gap:8px;margin-top:9px;flex-wrap:wrap;align-items:center}
      .ma-btn{cursor:pointer;border:1px solid var(--dsw-alias-border-l3,rgba(0,0,0,.12));background:var(--dsw-alias-button-elevated-fill,#fff);color:var(--dsw-alias-label-primary,#1f2329);border-radius:var(--dsw-radius-sm,8px);padding:7px 14px;font-size:12.5px;font-weight:550}
      .ma-btn:hover{background:var(--dsw-alias-interactive-bg-hover-solid,var(--dsw-alias-interactive-bg-hover))}
      .ma-btn.primary{background:var(--dsw-alias-button-primary-fill,#1f2329);border-color:transparent;color:var(--dsw-alias-label-primary-foreground,#fff);font-weight:600}
      .ma-btn.primary:hover{background:var(--dsw-alias-button-primary-hover,#43454a)}
      .ma-btn:disabled{cursor:not-allowed}
      .ma-btn.primary:disabled{background:var(--dsw-alias-button-primary-dimmed,#e6e8eb);color:var(--dsw-alias-label-tertiary,#8a8f99)}
      .ma-hint{color:var(--dsw-alias-label-tertiary,#8a8f99);font-size:12px;margin-top:8px}
      .ma-hint.err{color:var(--dsw-alias-state-error-primary,#d4380d)}
      /* 成功绿在浅色主题里偏亮、在深色里偏暗：向当前主题的正文色混一档，两个主题都能读清 */
      .ma-hint.ok{color:color-mix(in srgb,var(--dsw-alias-state-success-primary,#22c55e) 70%,var(--dsw-alias-label-primary,#1f2329))}
      .ma-card{border:1px solid var(--dsw-alias-border-l3,rgba(0,0,0,.12));border-radius:var(--dsw-radius-md,10px);padding:10px 12px;margin-top:10px;background:var(--dsw-alias-card-fill,var(--dsw-alias-bg-layer-1))}
      .ma-card-h{display:flex;justify-content:space-between;gap:8px;align-items:center;font-size:12px;color:var(--dsw-alias-label-tertiary,#8a8f99);margin-bottom:6px}
      .ma-grid{display:flex;flex-direction:column;gap:6px}
      .ma-frow{display:grid;grid-template-columns:104px minmax(0,1fr) 104px minmax(0,1fr);gap:6px 8px;align-items:center}
      .ma-frow.wide{grid-template-columns:104px minmax(0,1fr)}
      .ma-frow .ma-inp{width:100%;min-width:0}
      /* 卡片够宽才双列；窄侧栏自动退回单列（卡片是容器，跟面板宽度走） */
      .ma-card{container-type:inline-size}
      @container (max-width:560px){
        .ma-frow,.ma-frow.wide{grid-template-columns:100px minmax(0,1fr)}
      }
      .ma-pvgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(420px,1fr));gap:10px;align-items:start}
      .ma-pvgrid .ma-card{margin-top:0}
      /* ② 器件列表 和 ③ 商品链接 左右并列；面板窄时自动上下堆叠 */
      .ma-tops{display:grid;grid-template-columns:repeat(auto-fit,minmax(360px,1fr));gap:4px 24px;align-items:start}
      .ma-col{min-width:0}
      .ma-col .ma-sec{margin-top:10px}
      .ma-col-link .ma-ta{height:100%;min-height:150px}
      .ma-tops{container-type:inline-size}
      @container (max-width:760px){
        .ma-tops{grid-template-columns:minmax(0,1fr)}
        .ma-col-list{border-bottom:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.1));padding-bottom:4px}
      }
      .ma-lab{font-size:12px;color:var(--dsw-alias-label-secondary,#4b5563);text-align:right}
      .ma-warn{color:color-mix(in srgb,var(--dsw-alias-state-warn-label,#dd8629) 72%,var(--dsw-alias-label-primary,#1f2329));font-size:11.5px;margin-top:6px}
      .ma-link{color:var(--dsw-alias-link,#4176e6);text-decoration:none;word-break:break-all}
      .ma-details{margin-top:18px;border-top:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.1));padding-top:12px}
      .ma-details summary{cursor:pointer;font-weight:600;color:var(--dsw-alias-label-secondary,#4b5563)}
      .ma-table{width:100%;border-collapse:collapse;margin-top:10px;font-size:12px}
      .ma-table th,.ma-table td{border:1px solid var(--dsw-alias-border-l3,rgba(0,0,0,.12));padding:5px 8px;text-align:left;vertical-align:top}
      .ma-table th{background:var(--dsw-alias-card-fill,var(--dsw-alias-bg-layer-1));font-weight:600;white-space:nowrap}
      .ma-table code{font-family:var(--ds-font-family-code,ui-monospace,Menlo,Consolas,monospace);color:var(--dsw-alias-link,#4176e6)}
    `

    async function api(path, body) {
      const opt = { credentials: 'same-origin', method: body === undefined ? 'GET' : 'POST' }
      if (body !== undefined) { opt.headers = { 'Content-Type': 'application/json' }; opt.body = JSON.stringify(body) }
      const r = await fetch(path, opt)
      const t = await r.text()
      try { return JSON.parse(t) } catch { return { ok: false, error: t || ('HTTP ' + r.status) } }
    }

    const COLS_ALL = [
      ['A', 'type', '物料类型', 'select'],
      ['B', 'partNumber', 'Part Number(料号)', 'text'],
      ['C', 'partType', 'Part Type', 'text'],
      ['D', 'value', 'value', 'text'],
      ['E', 'description', 'Description', 'text'],
      ['F', 'libraryRef', 'Library Ref', 'text'],
      ['G', 'libraryPath', 'Library Pash', 'text'],
      ['H', 'footprintRef', 'Footprint Ref', 'text'],
      ['I', 'footprintPath', 'Footprint Path', 'text'],
      ['J', 'manufacturerPartNumber', 'Manufacturer Part Number', 'text'],
      ['K', 'manufacturer', 'Manufacturer', 'text'],
      ['L', 'datasheet', 'Datasheet', 'text'],
      ['M', 'temperature', 'Temperature', 'text'],
      ['N', 'price', 'Price', 'text'],
      ['O', 'vendor', '厂商', 'text'],
      ['P', 'model', '型号', 'text'],
      ['Q', 'other', '其他字段', 'text'],
      ['R', 'date', '添加日期', 'text'],
    ]

    const COLS = [
      ['A', '物料类型', '取自 Material Type 列表'],
      ['C', 'Part Type', '器件类型+尺寸'],
      ['D', 'value', '规格摘要，如 2.49K 1%'],
      ['E', 'Description', '类型-数值-容差-封装'],
      ['F', 'Library Ref', '原理图符号'],
      ['H', 'Footprint Ref', 'PCB 封装'],
      ['K', 'Manufacturer', '厂商'],
      ['L', 'Datasheet', '链接'],
      ['N', 'Price', '单价'],
      ['P', '型号', '厂家料号 MPN'],
    ]

    const LS_TEXT = 'ma.linkText'
    const LS_ITEMS = 'ma.items'
    const LS_TS = 'ma.savedAt'

    function loadItems() {
      try {
        const raw = window.localStorage.getItem(LS_ITEMS)
        if (!raw) return []
        const v = JSON.parse(raw)
        return Array.isArray(v) ? v : []
      } catch { return [] }
    }
    function loadText() {
      try { return window.localStorage.getItem(LS_TEXT) || '' } catch { return '' }
    }
    function loadSavedAt() {
      try { return window.localStorage.getItem(LS_TS) || '' } catch { return '' }
    }

    function Panel() {
      const [target, setTarget] = React.useState(DEFAULT_TARGET)
      const [sheet, setSheet] = React.useState('New Material')
      const [sheets, setSheets] = React.useState([])
      // 表格里已有的器件：列表 + 点一行进来改
      const [existing, setExisting] = React.useState([])
      const [rowsBusy, setRowsBusy] = React.useState(false)
      const [q, setQ] = React.useState('')
      // 未保存改动的确认条：{msg, yes, onYes}
      const [ask, setAsk] = React.useState(null)
      // 库文件名不选：按表格名前缀自动推出（CSY_DBLib1.xlsx -> CSY_SCH.SchLib / CSY_PCB.PcbLib）
      const [libs, setLibs] = React.useState({ libraryPath: '', footprintPath: '', note: '' })
      const [text, setText] = React.useState(loadText)
      const [items, setItems] = React.useState(loadItems)
      const [savedAt, setSavedAt] = React.useState(loadSavedAt)
      const [busy, setBusy] = React.useState('')
      const [msg, setMsg] = React.useState('')
      const [msgKind, setMsgKind] = React.useState('')
      const fileRef = React.useRef(null)

      const say = (m, kind) => { setMsg(m); setMsgKind(kind || '') }

      // Persist the working draft (links + parsed rows) so reopening the panel
      // restores it; only an explicit clear drops it.
      React.useEffect(() => {
        try {
          window.localStorage.setItem(LS_TEXT, text)
          window.localStorage.setItem(LS_ITEMS, JSON.stringify(items))
          const ts = new Date().toLocaleString()
          window.localStorage.setItem(LS_TS, ts)
          setSavedAt(ts)
        } catch { /* storage may be unavailable */ }
      }, [text, items])

      // 弹出“放弃改动？”确认时，把它滚到视野里，免得提示在屏幕外看不见
      React.useEffect(() => {
        if (!ask) return
        const el = document.getElementById('ma-ask')
        if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }, [ask])

      React.useEffect(() => {
        let alive = true
        api('/api/material-assistant/state').then((s) => {
          if (!alive || !s || !s.ok) return
          setTarget(s.targetPath || DEFAULT_TARGET)
          setSheet(s.sheetName || 'New Material')
          setSheets(s.sheets || [])
          setLibs({ libraryPath: s.libraryPath || '', footprintPath: s.footprintPath || '', note: s.libNote || '' })
          loadRowsFor(s.targetPath, s.sheetName)
        }).catch(() => {})
        return () => { alive = false }
      }, [])

      const chooseFile = () => fileRef.current && fileRef.current.click()
      const onPick = async (e) => {
        const f = e.target.files && e.target.files[0]
        if (!f) return
        let p = f.path
        if (!p && window.webUtils && window.webUtils.getPathForFile) { try { p = window.webUtils.getPathForFile(f) } catch {} }
        if (!p) { say('浏览器没有提供文件路径，请把完整路径粘贴到上面的输入框', 'err'); return }
        setBusy('target')
        const res = await api('/api/material-assistant/target', { targetPath: p, sheetName: '' })
        setBusy('')
        if (res && res.ok) {
          setTarget(res.targetPath); setSheet(res.sheetName); setSheets(res.sheets || [])
          // 换了表格/工作表，编辑卡里的行号不再属于当前表，直接关掉，避免写错表
          setItems(prev => prev.filter(x => x.kind !== 'edit')); setAsk(null)
          say('已设为当前表格：' + res.sheetName, 'ok')
          refreshLibs(); loadRowsFor(res.targetPath, res.sheetName)
        } else say('设定失败：' + (res && res.error || ''), 'err')
      }
      const applyTarget = async () => {
        setBusy('target')
        const res = await api('/api/material-assistant/target', { targetPath: target, sheetName: sheet })
        setBusy('')
        if (res && res.ok) { setSheet(res.sheetName); setSheets(res.sheets || []); say('已设为当前表格', 'ok'); refreshLibs(); loadRowsFor(target, res.sheetName)
          setItems(prev => prev.filter(x => x.kind !== 'edit')); setAsk(null) }
        else say('设定失败：' + (res && res.error || ''), 'err')
      }

      // 目标表格一换，库名前缀跟着变：重新问一次宿主推出的库文件名，并同步到已解析的行
      const refreshLibs = async () => {
        const s = await api('/api/material-assistant/state')
        if (!s || !s.ok) return
        const next = { libraryPath: s.libraryPath || '', footprintPath: s.footprintPath || '', note: s.libNote || '' }
        setLibs(next)
        setItems(prev => prev.map(x => ({ ...x, row: { ...x.row, libraryPath: next.libraryPath, footprintPath: next.footprintPath } })))
      }

      // 读出表格里已有的行，供列表展示 / 点选编辑
      const loadRowsFor = async (tp, sh) => {
        const path = tp || target
        if (!path) { setExisting([]); return }
        setRowsBusy(true)
        const res = await api('/api/material-assistant/read', { targetPath: path, sheetName: sh || sheet })
        setRowsBusy(false)
        if (res && res.ok) setExisting(res.rows || [])
        else say('读取表格内容失败：' + (res && res.error || ''), 'err')
      }

      // 点列表里的一行 -> 在预览区打开这张卡（同一时间只开一张，换行会替换掉上一张）
      // 打开前如果上一张有未保存改动，先问一句再换。
      const snapOf = (row) => COLS_ALL.map(c => String(row[c[1]] == null ? '' : row[c[1]])).join('\u0001')
      const isDirty = (it) => !it || !it.snap || snapOf(it.row) !== it.snap
      const openEdit = (r) => {
        const row = {}
        COLS_ALL.forEach(c => { row[c[1]] = r[c[1]] })
        setItems(prev => [{ kind: 'edit', rowNum: r.row, url: '', ok: true, include: false, row, snap: snapOf(row) },
          ...prev.filter(x => x.kind !== 'edit')])
        setAsk(null)
        setTimeout(() => {
          const el = document.getElementById('ma-preview')
          if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }, 60)
      }
      const editRow = (r) => {
        const cur = items.find(x => x.kind === 'edit')
        if (cur && cur.rowNum !== r.row && isDirty(cur)) {
          setAsk({
            msg: '第 ' + cur.rowNum + ' 行还有没保存的改动，切到第 ' + r.row + ' 行会丢掉这些改动。',
            yes: '放弃并切换', onYes: () => openEdit(r),
          })
          return
        }
        openEdit(r)
      }
      // 取消/移除编辑卡：有改动时也要确认
      const closeEdit = (i) => {
        const it = items[i]
        if (it && it.kind === 'edit' && isDirty(it)) {
          setAsk({
            msg: '第 ' + it.rowNum + ' 行的改动还没保存，关掉就没了。',
            yes: '放弃改动', onYes: () => { setItems(prev => prev.filter((_, idx) => idx !== i)); setAsk(null) },
          })
          return
        }
        removeItem(i)
      }

      const doSaveEdits = async () => {
        const edits = items.filter(x => x.kind === 'edit')
        if (!edits.length) return
        setBusy('edit'); say('保存修改中…', '')
        const updates = edits.map(x => ({
          row: x.rowNum,
          // 已有行保留它自己原来的库文件名（老行可能不是当前前缀），空的才用推断值补
          values: {
            ...x.row,
            libraryPath: String(x.row.libraryPath || '').trim() || libs.libraryPath,
            footprintPath: String(x.row.footprintPath || '').trim() || libs.footprintPath,
          },
        }))
        const res = await api('/api/material-assistant/update', { updates })
        setBusy('')
        if (res && res.ok) {
          const rows = (res.updated || []).map(u => u.row).join(', ')
          say('已改第 ' + rows + ' 行（已备份）', 'ok')
          const done = new Set(updates.map(u => u.row))
          setItems(prev => prev.filter(x => !(x.kind === 'edit' && done.has(x.rowNum))))
          loadRowsFor()
        } else say('保存失败：' + (res && (res.error || (res.errors && JSON.stringify(res.errors))) || ''), 'err')
      }

      const doParse = async () => {
        const urls = text.split(/\s+/).map(s => s.trim()).filter(Boolean)
        if (!urls.length) { say('请先粘贴至少一个链接', 'err'); return }
        setBusy('parse'); say('解析中…（抓取商品页）', '')
        const res = await api('/api/material-assistant/parse', { urls })
        setBusy('')
        if (!res || !res.ok) { say('解析失败：' + (res && res.error || ''), 'err'); return }
        const list = (res.items || []).map(it => ({ url: it.url, ok: !!(it && it.ok && it.row), row: it.row || {}, raw: (it && it.raw) || {}, warnings: it.warnings || [], error: it.error, include: !!(it && it.ok) }))
        setItems(list)
        const good = list.filter(x => x.ok).length
        say('解析完成：' + good + ' / ' + list.length, good ? 'ok' : 'err')
      }
      const setField = (i, k, v) => setItems(prev => prev.map((it, idx) => idx === i ? { ...it, row: { ...it.row, [k]: v } } : it))
      const removeItem = (i) => setItems(prev => prev.filter((_, idx) => idx !== i))
      const toggle = (i) => setItems(prev => prev.map((it, idx) => idx === i ? { ...it, include: !it.include } : it))

      const doWrite = async () => {
        const picked = items.filter(x => x.kind !== 'edit' && x.ok && x.include)
        const rows = picked.map(x => ({
          ...x.row,
          // 库文件名始终跟当前表格名前缀一致（表格换过就跟着换）
          libraryPath: libs.libraryPath || String(x.row.libraryPath || '').trim(),
          footprintPath: libs.footprintPath || String(x.row.footprintPath || '').trim(),
        }))
        if (!rows.length) { say('没有可写入的行', 'err'); return }
        const noPn = picked.filter(x => !String(x.row.partNumber || '').trim())
        if (noPn.length) {
          say('有 ' + noPn.length + ' 条缺料号(B)，填好才能写入', 'err')
          return
        }
        setBusy('write'); say('写入中…', '')
        const res = await api('/api/material-assistant/append', { rows })
        setBusy('')
        if (res && res.ok) {
          const rowsW = (res.written || []).map(w => w.row).join(', ')
          const tp = res.targetPath || target
          const sh = res.sheetName || sheet
          say('已写入第 ' + rowsW + ' 行（已备份）', 'ok')
          // 只移除已写入的行，未写入的（如取消勾选）继续保留
          const done = new Set(picked)
          setItems(prev => prev.filter(x => !done.has(x)))
          setText('')
          // 写入后重新读一遍表格，② 区的列表立刻能看到新行
          loadRowsFor(tp, sh)
        } else say('写入失败：' + (res && (res.error || (res.errors && JSON.stringify(res.errors))) || ''), 'err')
      }

      const clearAll = () => {
        setItems([]); setText('')
        try {
          window.localStorage.removeItem(LS_ITEMS)
          window.localStorage.removeItem(LS_TEXT)
          window.localStorage.removeItem(LS_TS)
        } catch { /* ignore */ }
        setSavedAt('')
        say('已清除上次的解析结果与链接', 'ok')
      }

      // Block writing until every row has 料号(B) and, for IC/SOT rows whose
      // footprint is assembled from parts, the pad pitch.
      const rowChecks = (arr, tagged, needLibs) => {
        const out = []
        arr.forEach((x, idx) => {
          const tag = tagged && arr.length > 1 ? ('第' + (idx + 1) + '条 ') : ''
          if (!String(x.row.partNumber || '').trim()) out.push(tag + '料号')
          const fp = x.row.fpParts
          if (fp && Array.isArray(fp.fields)) {
            const lacksPitch = fp.fields.some(f => f.key === 'pitch' && !String(f.value || '').trim())
            if (lacksPitch) out.push(tag + '焊盘间距')
            const lacksFamily = fp.fields.some(f => f.key === 'family') && !String((fp.fields.find(f => f.key === 'family') || {}).value || '').trim()
            if (lacksFamily) out.push(tag + '封装类型')
          } else if (!String(x.row.footprintRef || '').trim()) {
            out.push(tag + '封装')
          }
        })
        if (needLibs && arr.length && !String(libs.libraryPath || '').trim()) out.unshift('表格名里的库名前缀（先选表格）')
        return out
      }
      const editItems = items.filter(x => x.kind === 'edit')
      const editingRow = editItems.length ? editItems[0].rowNum : null
      const newItems = items.filter(x => x.kind !== 'edit' && x.ok && x.include)
      // 新增行：必须先勾选；编辑行：不用勾选，库文件名用行里原有的
      const missing = (newItems.length ? rowChecks(newItems, true, true) : ['勾选要写入的行'])
      const missingEdit = editItems.length ? rowChecks(editItems, false, false) : []

      return h('div', { className: 'ma-root' },
        h('style', null, CSS),
        h('div', { className: 'ma-head' }, h(MaterialIcon, { size: 22 }), h('div', { className: 'ma-title' }, '物料助手')),

        h('div', { className: 'ma-sec' }, '① 目标表格'),
        h('div', { className: 'ma-row' },
          h('input', { className: 'ma-inp grow', value: target, spellCheck: false,
            placeholder: '表格绝对路径，如 D:\\parts\\library.xlsx', onChange: e => setTarget(e.target.value) }),
          sheets.length > 0 && h(MaSelect, { value: sheet, width: 150,
            options: sheets.map(s => ({ value: s, label: s })), onChange: v => setSheet(v) }),
          !sheets.length && h('input', { className: 'ma-inp sm', value: sheet, spellCheck: false, placeholder: '工作表', onChange: e => setSheet(e.target.value) })
        ),
        h('div', { className: 'ma-btns' },
          h('button', { className: 'ma-btn', onClick: chooseFile, disabled: busy === 'target' }, '选择文件…'),
          h('button', { className: 'ma-btn', onClick: applyTarget, disabled: busy === 'target' }, '设为当前表格'),
          h('input', { type: 'file', accept: '.xlsx,.xlsm', ref: fileRef, style: { display: 'none' }, onChange: onPick })
        ),
        libs.note
          ? h('div', { className: 'ma-hint err' }, libs.note)
          : h('div', { className: 'ma-hint' }, libs.libraryPath
            ? '库：' + libs.libraryPath + ' · ' + libs.footprintPath
            : '库：选表格后自动补'),

        h('div', { className: 'ma-tops' },
          h('div', { className: 'ma-col ma-col-list' },
            h('div', { className: 'ma-sec' }, '② 表格里的器件'),
            h('div', { className: 'ma-row' },
              h('input', { className: 'ma-inp grow', value: q, spellCheck: false,
                placeholder: '筛选：型号 / 料号 / 类型 / 描述', onChange: e => setQ(e.target.value) }),
              h('button', { className: 'ma-btn', onClick: () => loadRowsFor(), disabled: rowsBusy }, rowsBusy ? '读取中…' : '刷新列表')
            ),
            h('div', { className: 'ma-list' },
              (function () {
                const kw = q.trim().toLowerCase()
                const list = kw ? existing.filter(r => [r.model, r.partNumber, r.type, r.partType, r.description, r.value, r.manufacturer]
                  .some(v => String(v || '').toLowerCase().includes(kw))) : existing
                if (!list.length) {
                  return h('div', { className: 'ma-hint' }, rowsBusy ? '读取中…'
                    : (target ? (kw ? '没有匹配的行' : '工作表里还没有器件') : '先选目标表格'))
                }
                return list.map(r => h('button', {
                  key: r.row, className: 'ma-lrow' + (editingRow === r.row ? ' on' : ''), title: '点这一行在下面修改',
                  onClick: () => editRow(r),
                },
                  h('span', { className: 'ma-lno' }, '#' + r.row),
                  h('span', { className: 'ma-ltype' }, r.type || '—'),
                  h('span', { className: 'ma-lmain' }, (r.model || '(无型号)') + (r.value ? ' · ' + r.value : '')),
                  h('span', { className: 'ma-lsub' }, [r.partType, r.description].filter(Boolean).join(' · '))
                ))
              })()
            ),
            h('div', { className: 'ma-hint' }, '共 ' + existing.length + ' 行')
          ),
          h('div', { className: 'ma-col ma-col-link' },
            h('div', { className: 'ma-sec' }, '③ 商品链接'),
            h('textarea', { className: 'ma-ta', placeholder: '每行一个链接，例如：\nhttps://item.szlcsc.com/61537.html',
              value: text, onChange: e => setText(e.target.value) }),
            h('div', { className: 'ma-btns' },
              h('button', { className: 'ma-btn primary', onClick: doParse, disabled: busy === 'parse' }, busy === 'parse' ? '解析中…' : '解析'),
              h('button', { className: 'ma-btn', onClick: clearAll, title: '清除上次的解析结果与链接' }, '清除全部')
            ),
            savedAt && h('div', { className: 'ma-hint' }, '已恢复 ' + savedAt + ' 的内容'),
            msg && h('div', { className: 'ma-hint ' + msgKind }, msg)
          )
        ),

        ask && h('div', { id: 'ma-ask', className: 'ma-ask' },
          h('span', { className: 'ma-ask-t' }, ask.msg),
          // 丢弃改动是破坏性操作，不做主按钮；「继续编辑」才是默认动作
          h('button', { className: 'ma-btn', onClick: () => { const f = ask.onYes; setAsk(null); if (f) f() } }, ask.yes || '确定'),
          h('button', { className: 'ma-btn primary', onClick: () => setAsk(null) }, '继续编辑')
        ),

        items.length > 0 && h('div', { id: 'ma-preview' },
          h('div', { className: 'ma-sec' }, '④ 预览'),
          h('div', { className: 'ma-pvgrid' },
          items.map((it, i) => h('div', { key: i, className: 'ma-card' + (it.kind === 'edit' ? ' ma-card-edit' : '') },
            h('div', { className: 'ma-card-h' },
              it.kind === 'edit'
                ? h('span', { className: 'ma-tag-edit' }, '第 ' + it.rowNum + ' 行 · 表格已有')
                : h('label', null, h('input', { type: 'checkbox', checked: !!it.include, onChange: () => toggle(i), style: { marginRight: 6 } }), '写入'),
              it.kind === 'edit'
                ? h('span', { className: 'ma-link' }, (it.row.model || '') + (it.row.value ? ' · ' + it.row.value : ''))
                : h('a', { className: 'ma-link', href: it.url, target: '_blank', rel: 'noreferrer' }, it.url.split('/').pop() || it.url),
              h('button', { className: 'ma-btn', style: { padding: '2px 8px', fontSize: 11 }, onClick: () => (it.kind === 'edit' ? closeEdit(i) : removeItem(i)) }, it.kind === 'edit' ? '取消' : '移除')
            ),
            it.error ? h('div', { className: 'ma-warn' }, '解析失败：' + it.error) :
              h('div', { className: 'ma-grid' }, (function () {
                // 一格里放一个字段；宽字段（Description / Datasheet / 分段封装）独占一整行，
                // 其余两两成对，宽屏时就是双列，窄侧栏自动退回单列。
                const isWide = (c) => c[1] === 'description' || c[1] === 'datasheet' ||
                  (c[1] === 'footprintRef' && it.row.fpParts && Array.isArray(it.row.fpParts.fields))
                const fieldNode = (c) => {
                  const col = c[0], key = c[1], label = c[2], kind = c[3]
                  const holder = (node) => h(React.Fragment, { key: 'p-' + col },
                    h('div', { className: 'ma-lab' }, label), node)
                  if (kind === 'select') {
                    return holder(h(MaSelect, {
                      value: it.row[key] || '', placeholder: '(未定)',
                      options: [{ value: '', label: '(未定)' }].concat(TYPES.map(t => ({ value: t, label: t }))),
                      onChange: v => setField(i, key, v),
                    }))
                  }
                  if (key === 'partNumber') {
                    return holder(h('input', {
                      className: 'ma-inp' + (String(it.row[key] || '').trim() ? '' : ' ma-req'),
                      value: it.row[key] == null ? '' : String(it.row[key]),
                      placeholder: '必填：手工填写料号',
                      title: '料号必填，未填写不能写入',
                      onChange: e => setField(i, key, e.target.value),
                    }))
                  }
                  if (key === 'footprintRef' && it.row.fpParts && Array.isArray(it.row.fpParts.fields)) {
                    return holder(h(FpBuilder, {
                      parts: it.row.fpParts,
                      onChange: np => setItems(prev => prev.map((x, idx) => idx === i
                        ? { ...x, row: { ...x.row, fpParts: np, footprintRef: assembleFp(np) } } : x)),
                    }))
                  }
                  return holder(h('input', {
                    className: 'ma-inp',
                    value: it.row[key] == null ? '' : String(it.row[key]), onChange: e => setField(i, key, e.target.value),
                  }))
                }
                const rows = []
                for (let k = 0; k < COLS_ALL.length; k++) {
                  const c = COLS_ALL[k]
                  const nxt = COLS_ALL[k + 1]
                  if (!isWide(c) && nxt && !isWide(nxt)) { rows.push([c, nxt]); k++ } else rows.push([c])
                }
                return rows.map((row, ri) => h('div', {
                  key: 'r' + ri,
                  // 只有真正的宽字段独占整行；落单的普通字段占左半边，不撑成一条长条
                  className: 'ma-frow' + (row.length === 1 && isWide(row[0]) ? ' wide' : ''),
                }, row.map(fieldNode)))
              })()),
            it.warnings && it.warnings.length > 0 && h('div', { className: 'ma-warn' }, '提示：' + it.warnings.join('；'))
          ))),
          h('div', { className: 'ma-btns' },
            editItems.length > 0 && h('button', { className: 'ma-btn primary', onClick: doSaveEdits, disabled: busy === 'edit' || missingEdit.length > 0 },
              busy === 'edit' ? '保存中…' : ('保存修改（' + editItems.length + ' 行）')),
            newItems.length > 0 && h('button', { className: 'ma-btn primary', onClick: doWrite, disabled: busy === 'write' || missing.length > 0 },
              busy === 'write' ? '写入中…' : '确认写入表格'),
            editItems.length > 0 && missingEdit.length > 0 && h('span', { className: 'ma-warn' }, '缺：' + missingEdit.join('、')),
            newItems.length > 0 && missing.length > 0 && h('span', { className: 'ma-warn' }, '缺：' + missing.join('、'))
          )
        ),

        h('details', { className: 'ma-details' },
          h('summary', null, '18 列说明'),
          h('table', { className: 'ma-table' },
            h('thead', null, h('tr', null, h('th', null, '列'), h('th', null, '名称'), h('th', null, '说明'))),
            h('tbody', null, COLS.map(([c, n, d]) => h('tr', { key: c }, h('td', null, h('code', null, c)), h('td', null, n), h('td', null, d))))
          )
        )
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: PANEL_ID, order: 40, label: () => '物料助手',
        }, MaterialIcon))
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main', key: PANEL_ID,
        }, Panel))
      },
    }
  },
})
