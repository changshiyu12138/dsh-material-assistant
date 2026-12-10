# Material assistant

Adds a **物料助手** entry to the left sidebar and a `material_assistant` agent tool.

## What it does

1. Just pick the target workbook in the panel: the schematic library (column G) and PCB library (column I) are derived from the workbook filename prefix — nothing to choose or type.
2. The panel lists the parts already in the workbook; click any row to open it as an editable card and use "保存修改" to write the changes back to that same row.
3. In the sidebar panel, paste one or more SZLCSC (`item.szlcsc.com`) product links (one per line) and copy the send template.
4. Send it in the chat to the assistant.
5. The assistant parses each link into a full row — 物料类型 / Part Type / value / Description / Library Ref / Footprint Ref / Manufacturer / Datasheet / Price / 型号 — following the PCB footprint naming spec and the schematic symbol naming sheet. The 料号 (Part Number) column is intentionally left blank.
6. It shows a **preview** first; only after you confirm does it append the row(s) to `New Material` in the workbook you picked in the panel.

## How it writes

Writing is a surgical edit inside the `.xlsx` zip: existing rows, styles and the column-A dropdown data validation are preserved. Every write backs the workbook up first. A wrong write can be undone.

## Limitations

- Parsing quality depends on the product page; always check the preview before confirming.
- The workbook should be closed in Excel while writing (a file lock is retried, then reported).
- Target path, sheet and the Python runtime path are configurable in the plugin row.
