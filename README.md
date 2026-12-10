# 物料助手 · DSH 插件

给 [DeepSeek Harness](https://github.com/deepseek-ai)（DSH）做一个左侧栏插件：粘一条立创商城（`item.szlcsc.com`）的商品链接，插件抓页面、判定物料类型、按你自己的命名规范生成一整行器件信息，核对后一键写进 Excel 物料表。

料号（Part Number）一列故意不自动填 —— 那是人定的，插件只校验「没填就不许写入」。

## 它能做什么

- **左侧栏面板**：选目标表格 → 看/改库里已有的器件 → 粘贴链接 → 「解析」→ 逐项核对 → 「确认写入表格」。
- **能管已有器件**：表格里的每一行都在面板里列出来（可筛选），点一行就在下面打开成可编辑的卡片，改完「保存修改」写回**原来那一行**；老行的库文件名、原有日期等保留不动。
- **自动判定物料类型**：电阻/电容/电感/磁珠/保险丝/二极管/三极管/MOS/光耦/运放/逻辑/驱动/电源 IC/通信/MCU/存储/晶振/变压器/开关/连接器/继电器/传感器。
- **符号名 + 封装名按规范生成**，不同器件类型走不同规则，绝不照搬页面上的“封装”原文：
  - 电阻/电容/电感：`R0402` / `C0603`
  - SOT 小管：`SOT23_3`、`SOT23_5`
  - IC：`TQFP64_10X10_0P8_SM`（族+脚数_尺寸_焊盘间距_贴插）
  - 晶振：`XTAL4_7X5_SM`；铝电解：`AEC_10X10_SM`；连接器：`FPC10_9P1X4P5_0P5_SM`
- **复杂封装用分段填空**：每段一个框，框上方灰字写清「这段填什么」，框内灰字是示例；页面能对上就自动填，对不上就留空并标红，右边 `=` 实时拼出最终名、只读。
- **焊盘间距自动规范化**：`2.54` / `2p54` / `2.54mm` 都写成 `2P54`。
- **Description 按器件类型套模板**（`贴片电阻-4.7K-1%-0402`、`LDO-LP5907-3.3V-SOT23-5` 之类）。
- **写入是外科手术式的**：直接在 `.xlsx` 压缩包里改 XML，不动已有行、样式和 A 列下拉；写入前自动备份，写错能撤销。
- **跟随 DSH 主题**：只用 DSH 的 `--dsw-*` 设计 token，浅色/深色主题自动切换，没有自己的主题开关。
- **记得上次的状态**：链接、解析结果、目标表格都存在本机，关掉面板再打开还在，只有点「清除全部」才清空。

## 安装

前提：DSH 桌面版（Web GUI），Windows；插件需要一个 Python 3.10+ 解释器（默认用 DSH 自带运行时里的那个）。

```bash
git clone https://github.com/changshiyu12138/dsh-material-assistant.git
```

然后二选一：

**A. 让 DSH 自己装（推荐）**

在 DSH 里对助手说「把 `<克隆下来的目录>` 装成插件」，它会用 `plugin_manager install_bundle` 装到当前 profile。
或手动在 `%USERPROFILE%\.dsh\profiles\desktop\package.json` 里加：

```json
"dependencies": { "@local/dsh-material-assistant": "link:C:/path/to/dsh-material-assistant" },
"dsh": { "profile": { "bundles": ["@local/dsh-material-assistant", "..."] } }
```

**B. 拷进 profile**

把整个目录拷到 `%USERPROFILE%\.dsh\profiles\desktop\node_modules\@local\dsh-material-assistant`，再按上面 `bundles` 数组登记。

装完**重启 DSH**（或刷新窗口），左侧栏出现「物料助手」图标。首次安装后可把 `package.json` 里的 `name` 从 `@local/...` 改成你自己的 scope，免得和别人撞名。

## 用起来

1. 打开面板，点「选择文件…」选你的物料表，点「设为当前表格」（会记住）。
2. 面板会把表格里已有的器件列出来（② 区，可按型号/料号/类型/描述筛选）。**点任意一行**，这一行的 18 列会出现在下面的预览卡里，改细节 → 点「保存修改」写回原行（写前自动备份）。
3. 粘贴链接，一行一条，点「解析」。
4. 每条解析结果也是一张卡片：18 列按 A→R 顺序全部列出（料号 B 列显示但为空）。
5. 核对/补全：料号必填；出现分段封装框时，把没识别出的那几段填上（比如封装族、焊盘间距）。
6. 缺料号或缺关键封装段时，「确认写入表格」是灰的，提示缺哪一项。
7. 点「确认写入表格」→ 写入表格第一个预格式化的空行。

> 已有行和新行可以同时在预览区：编辑中的行显示「第 N 行 · 表格已有」，用「保存修改（n 行）」写回；新行勾选「写入」后点「确认写入表格」追加。

> 原理图库（G 列）和 PCB 库（I 列）**不用选**：按表格文件名 `_` 前的缩写自动推出——
> `CSY_DBLib1.xlsx` → `CSY_SCH.SchLib` / `CSY_PCB.PcbLib`，`AD_DBLib.xlsx` → `AD_SCH.SchLib` / `AD_PCB.PcbLib`。
> 表格名不是 `缩写_...` 这种结构时，面板会提示你在 `cordis.patch.yml` 里显式填 `libraryPath` / `footprintPath`。

也可以在对话里直接发链接给助手，用 `material_assistant` 工具批量预览 / 写入（`action: preview | append | update | undo | read | rules | target`）。

## 目标表格要求

插件假定表是**列顺序固定**的 18 列（A~R）：

```
物料类型 | Part Number | Part Type | value | Description | Library Ref | Library Pash |
Footprint Ref | Footprint Path | Manufacturer Part Number | Manufacturer | Datasheet |
Temperature | Price | 厂商 | 型号 | 其他字段 | 添加日期
```

- `物料类型`（A）建议做成下拉，值见 `data/naming-rules.md` 第二节（`01_Resistor` … `23_UNREAL`）。
- 写入位置是「第一个有格式但没内容的行」，所以表格里空行最好预先设好格式（边框/字体），插件会沿用。
- 备份在 `%USERPROFILE%\.dsh\material-assistant\backups\`。

## 想改的地方

| 想改什么 | 改哪里 |
|---|---|
| 命名规范、各列写法、Description 模板 | `data/naming-rules.md`（助手工具会先读它） |
| 各类型的分段封装规则 | `scripts/xlsx_io.py` 的 `fp_fields()` |
| Description 生成逻辑 | `scripts/xlsx_io.py` 的 `build_description()` |
| 原理图库 / PCB 库文件名 | 一般不用改：按表格名前缀自动推出（`CSY_DBLib1.xlsx` → `CSY_SCH.SchLib`）。表格名不含 `缩写_` 时，才在 `cordis.patch.yml` 填 `libraryPath` / `footprintPath` |
| 默认目标表格、工作表、Python 路径 | `cordis.patch.yml` 的 `config`，或直接在面板里设（面板优先） |

## 已知限制

- 只支持立创商城商品页；解析质量取决于页面信息，写入前请核对预览。
- 价格取**页面公开价**。立创的阶梯价（1+ / 10+ …）需要登录，接口对匿名请求返回 403，所以拿不到。
- 写入时表格最好先在 Excel 里关掉；被占用会重试，仍失败会明确报错。
- 这是给个人物料表用的工具，不是通用 ERP 导入器；列名/顺序写死在 `scripts/xlsx_io.py` 的 `COL_KEY`。

## 目录结构

```
index.js              宿主侧：material_assistant 工具 + /api/material-assistant/* 路由
client.js             浏览器侧：左侧栏面板（React，无构建步骤）
cordis.patch.yml      插件行与默认配置
scripts/xlsx_io.py    抓页面、判类型、生成命名、读写 xlsx（唯一改表的地方）
data/naming-rules.md  命名规范速查（规则来源）
docs/DETAIL*.md       插件详情页
locale/*.json         面板文案
icon.svg              侧栏图标
```

## License

MIT