# 物料填写命名规范速查（物料表 / New Material 工作表）

本文件是 `material_assistant` 工具的规则来源。解析立创商城(szlcsc)链接、组织每一列内容前先读这里。
只填 A、C~R 各列；**B 列"料号"（Part Number / partNumber）一律留空，不要填。**

## 一、列含义（18 列 A~R）

| 列 | 名称 | 含义 / 写法 |
|----|------|-------------|
| A | 物料类型 | 必须是 Material Type 列表里的值（见第二节），它同时是 A 列下拉选项。 |
| B | Part Number | 料号，**留空**。 |
| C | Part Type | 中文器件类型+封装尺寸，如 `0402贴片电阻`、`0603贴片电容`、`功率电感`、`LDO`、`无源晶振`。 |
| D | value | 数值/规格摘要，如 `0Ω  5%`、`10Ω  5%`、`2.49K 1%`、`4.7uH 1.4A`、`22uf/10V`、`100Ω@100MHz-2A`。 |
| E | Description | 由"类型-数值-容差-封装"组成，用 `-` 连接，如 `贴片电阻-0Ω-5%-0402`、`功率电感-4.7uH-1.4A-20%-L1008`、`贴片电容-22uf-10V-±20%-0603-X5R`。 |
| F | Library Ref | 原理图符号名（见第四节约定）。 |
| G | Library Pash | 原理图库，按表格名前缀自动出：`缩写_SCH.SchLib`（如 `CSY_DBLib1.xlsx` → `CSY_SCH.SchLib`）。 |
| H | Footprint Ref | PCB 封装名，按《PCB封装命名规范》（见第三节）。 |
| I | Footprint Path | PCB 库，按表格名前缀自动出：`缩写_PCB.PcbLib`（如 `CSY_DBLib1.xlsx` → `CSY_PCB.PcbLib`）。 |
| J | Manufacturer Part Number | 留空（该表习惯把厂家料号写到 P 列"型号"）。 |
| K | Manufacturer | 厂商英文名(中文)，如 `YAGEO(国巨)`、`muRata(村田)`、`TI(德州仪器)`。 |
| L | Datasheet | 商品/规格链接（立创商城 item 链接）。 |
| M | Temperature | 温度规格，可空。 |
| N | Price | 单价（数字，元），如 `0.01`。 |
| O | 厂商 | 可空。 |
| P | 型号 | 厂家料号 MPN，如 `RC0402JR-070RL`。 |
| Q | 其他字段 | 可空。 |
| R | 添加日期 | `YYYY.MM.DD`，默认当天。 |

## 二、物料类型（A 列，必须取自该列表）

01_Resistor, 02_Capacitor, 03_Inductor, 04_FerriteBead, 05_Fuse, 06_Diode, 07_Transistor,
08_MOSFET, 09_Optocoupler, 10_Amplifier, 11_LogicIC, 12_DriverIC, 13_PowerIC, 14_Communication,
15_MCU, 16_Memory, 17_Crystal, 18_Transformer, 19_Switch, 20_Connector, 21_Relay, 22_Sensor, 23_UNREAL

判断要点：贴片电阻→01_Resistor；贴片/电解电容→02_Capacitor；功率/贴片电感→03_Inductor；
磁珠→04_FerriteBead；保险丝→05_Fuse；LED/二极管→06_Diode；三极管→07_Transistor；MOS→08_MOSFET；
光耦→09_Optocoupler；运放→10_Amplifier；逻辑门→11_LogicIC；驱动IC→12_DriverIC；LDO/DCDC/电源管理→13_PowerIC；
接口/收发/通信IC→14_Communication；处理器/MCU→15_MCU；存储→16_Memory；晶振→17_Crystal；变压器→18_Transformer；
开关/按键→19_Switch；连接器/座子→20_Connector；继电器→21_Relay；传感器→22_Sensor；不贴装/虚拟料→23_UNREAL。

## 三、PCB 封装命名规范（H 列 Footprint Ref）

总格式：`类型 + 管脚数量_尺寸_管脚间距_贴/插装(SM/TM)`。器件实体尺寸按 mil/ mm 直接写，分隔用 `X`、`P` 表示小数点。
- 常规电阻/电容/电感【R/C/L】：`R0402` / `C0402` / `L0402`，实体尺寸 0402=40X20mil。贴片电阻 0402→`R0402`，0603→`R0603`；贴片电容 0603→`C0603`。
- 排阻/排容【RA/CA】：`RA8_0603`、`CA8_0603`（等效 4 个 0603）。
- 铝电解电容【AEC】：贴片 `AEC_10X10_SM`；插件 `AEC_5_C10_TM`（5=管脚中心距 5mm，C10=直径 10mm）。
- 功率电感【PL】：`PL2_4X4_SM`（2 脚，4X4mm）；本库功率电感常用 `L1008`（1008mil≈2.5x2.0mm，如 DFE252010）。
- 常规二极管【D】：`D0603`。
- 发光二极管【LED】：`LED0402`、`LED0603`。
- 整流/稳压二极管：按型号，如 `DO-214AA`、`SMA`、`SMB`。
- 晶体管【SOT】：`SOT23_3`（SOT23 型号，3 脚）。
- 保险丝【FUSE】：`FUSE_20X5P2_SM` 或 `F0805`、`F0603`。
- 开关【SW】：`SW4_6X6P3_SM`（4 脚，6X6.3mm）。
- 晶振【XTAL】：`XTAL4_7X5_SM`（4 脚，7X5mm）；3225 无源晶振常用 `XTAL4_32X25_SM`。
- 电池/座【BAT】：`BAT4_C15_SM`。
- 继电器【RELAY】：`RELAY8_14P8X7P3_SM`。
- 变压器【TRANS】：`TRANS24_17P53X13P97_SM`。
- SOIC/SSOP/TSSOP：`TSSOP8_3X5_0P65_SM`（8 脚，3x5mm，焊盘间距 0.65）。
- SOJ：`SOJ24_7P6X17P55_1P27_SM`。QFP：`QFP44_10X10_0P8_SM`。QFN：`EQFN24_4X4_0P5_SM`。
- BGA：`BGA361_16X16_0P8_SM`（361 脚，16x16mm，0.8mm）。
- DIP：`DIP8_9P6X6P4_2P54_TM`。RJ：`RJ8_16X21P35_TM_LED`。FPC：`FPC10_9P1X4P5_0P5_SM`。
- DC 电源座：`DC3_4P8X10P8_TM`。HDMI：`HDMI19_15X12P15_SM`。SATA：`SATA22-TM-VF`。
- BNC：`BNC5_7X7_2P54_TM_V(R)`。光模块 SFP：`SFP20_48P8X15P05_SM`。卡座：`SD_CARD8_14X15P2_SM`。
- 金手指：`FINGER_36_8P4X83_0P5_SM`。测试点：`TP(S)0P9`；安装孔：`HOLE(-STAR)(-NPT)_7_3P2`。
- 常见 IC 封装名可直接用：`SOT-23-5`、`SOIC8_5*4_1p27_E_SM`、`BGA121_9x9_0P8_SM` 等。

## 四、原理图符号命名（F 列 Library Ref）

规则（来自《原理图符号命名速查表》）：字母代号 + 焊盘(引脚)数 + 类型/型号后缀，有极性加 `_POL`（钽 `_TA`、超级 `_SC`）。
- 电阻→`R2`；热敏 `RT2`；压敏 `RV2`；光敏 `RH2`；电位器 `RP3`；排阻 `RN8`。
- 电容→`C2`；电解/有极性 `C2_POL`；钽 `C2_POL_TA`；超级 `C2_POL_SC`；排容 `C8`。
- 电感→`L2`；共模 `L4`；变压器 `T4`；磁珠沿用 `FB`。
- 二极管→`D2`；肖特基 `D2_SCH`；稳压 `D2_Z`；TVS `D2_TVS`(`_BI`双向)；整流桥 `D4_BR`；LED `D2_LED_<颜色码 R/Y/G/B/W/UV…>`。
- 三极管/MOS→`Q<脚数>_<NPN/PNP/NMOS/PMOS>_<型号>`，如 `Q3_NPN_MMBT3904`。
- IC/光耦→`U<脚数>_<型号>`，如 `U5_LP5907MFX-3.3/NOPB`、`U64_ADS1299IPAGR`。
- 晶振→`Y<脚数>`（有源加 `_OSC`）。连接器 `J<脚数>_<每排*排数>_<M/F>`；继电器 `K<脚数>`；开关 `S<脚数>`；保险丝 `F2`；电池 `G<脚数>_POL[_型号]`。
- 其它字母：B 喇叭/蜂鸣器、M 电机、H 传感器、TP 测试点、W 天线、V 数码管、Z 滤波器、MTG 安装孔。

## 五、已填样本（照此风格组织内容）

- 贴片电阻 0402：A=01_Resistor, C=0402贴片电阻, D=`2.49K 1%`, E=`贴片电阻-2.49K-1%-0402`, F=R2, H=R0402, K=`FOJAN(富捷)`, P=`FRC0402F2491TS`, N=0.01
- 贴片电容 0603：A=02_Capacitor, C=0603贴片电容, D=`22uf/10V`, E=`贴片电容-22uf-10V-±20%-0603-X5R`, F=C2, H=C0603, P=`HGC0603R5226M100NTHJ`
- 功率电感：A=03_Inductor, C=功率电感, D=`4.7uH 1.4A`, E=`功率电感-4.7uH-1.4A-20%-L1008`, F=L2, H=L1008, P=`DFE252010F-4R7M=P2`
- 磁珠 0603：A=04_FerriteBead, C=0603磁珠, D=`100Ω@100MHz-2A`, E=`磁珠-100Ω@100MHz-2A-25%-0603`, F=FB, H=FB0603
- LED 0402：A=06_Diode, C=黄绿单色LED, D=`LED-Y&G-0402`, F=`D2_LED_YG`, H=LED0402
- LDO：A=13_PowerIC, C=LDO, D=`LP5907MFX-3.3/NOPB`, E=`LDO-3.3V-250mA-5.5V-LP5907MFX-3.3/NOPB-SOT-23-5`, F=`U5_LP5907MFX-3.3/NOPB`, H=`SOT23_5`
- MCU：A=15_MCU, C=处理器IC, D=`HPM5E3YIVK1`, E=`32位RISC-V处理器-HPM5E3YIVK1-BGA121-9x9mm`, F=`U121_HPM5E3YIVK1`, H=`BGA121_9x9_0P8_SM`
- 无源晶振：A=17_Crystal, C=无源晶振, D=`24MHz`, E=`无源晶振-24MHz-10ppm-12pf-3225`, F=Y4, H=`XTAL4_32X25_SM`

## 六、查重与写入

- 查重键：型号(P) 相同、或「Part Type+value」相同、或链接(L) 相同，即为重复，向用户提示确认。
- 写入只填一个空白预置行（从第 2 行起第一个空行，通常是 20 行往后），不改动已有行、样式和下拉。
- 先 `preview` 给用户看，确认后 `append`；写错可 `undo`（清空刚写的行）。

## 七、各类型 Description（E 列）写法（依据 AD_DBLib）

基本结构：`中文类型简称-型号-关键参数(按类型)-封装`；**电容用斜杠 `/`**；连接器/部分继电器用自由文本或型号。取得到的参数就填，取不到的可省略该段。

| 类型 | Description 模板 | 示例 |
|---|---|---|
| 电阻 | 贴片电阻-阻值-精度-封装 | 贴片电阻-10K-1%-0204 |
| 电容 | 贴片电容容值/耐压/封装/精度[/介质] | 贴片电容100nF/50V/0603/10%/X7R |
| 电感 | 功率电感-型号-感值-电流-尺寸 | 功率电感-74437324022-2.2uH-3.25A-4.45×4.06mm |
| 磁珠 | 贴片磁珠-型号-电流-阻抗Ω100MHz-封装 | 贴片磁珠-742792641-2A-300Ω100MHz-0603 |
| 保险丝 | 自恢复保险-型号-电流-电压-封装 | 自恢复保险-FSMD020-1206-R-0.2A-30V-1206 |
| 二极管/LED | 类型-型号-电流-电压-封装；LED=发光二极管-颜色-封装 | 双向TVS-SMAJ51CA-4.9A-51V-SMA |
| 三极管 | NPN/PNP三极管-型号-电流-电压-封装 | NPN三极管-MMBT3904LT1G-0.2A-40V-SOT23 |
| MOS | N/P MOS-型号-电流-电压-封装 | NMOS-NCE0103M-3A-100V-SOT89 |
| 光耦 | 单向/双向光耦-型号-通道-SO脚数 | 单向光耦-EL3H7-G-单通道-SO4 |
| 运放/模拟IC | 运放IC-型号-封装 / 模拟IC-型号-封装 | 运放IC-LM2904DT-SO8 |
| 逻辑IC | 寄存器/复位/逻辑IC-型号-封装 | 寄存器IC-74HC165PW-TSSOP16 |
| 驱动/PowerIC | IC-型号-DCDC-封装 / 复位IC-型号-封装 | IC-LMR33630ARNXR-DCDC-TI |
| 通信IC | 协议IC-型号-封装 / 型号 功能 厂家 | 协议IC-CO4012AFL-QFP64 |
| MCU | 系列处理器 型号 封装 / IC-型号-厂家 | STM32处理器 STM32F103RET6 LQFP64 |
| 存储 | IC-型号-EEPROM存储器-厂家 | IC-24LC64T-EEPROM存储器-Microchip |
| 晶振 | 无源晶振-型号-频率-ppm-pF-封装 | 无源晶振-XXDCELNANF-8MHz-12pF-3225 |
| 变压器 | 类型/功能描述-型号-封装 | 电源变压器-VPT87DDF01B-SMD |
| 开关 | 类型-型号-特征-位-尺寸-DIP/SMD | 轻触开关-TS-1088-AR02016-1位-3×4mm-SMD |
| 连接器 | 自由文本/型号 | 1.27mm 间距单排插针 4pin |
| 继电器 | 类型型号 或 类型-型号-电压-电流-触点形式 | 信号继电器-G6K-2F-Y-TR DC5-5V-1A |
| 传感器 | 热敏电阻-型号-精度-封装-功率 | 热敏电阻-PT1000-±0.1%-0805-62.5mW |
| 虚拟物料 | 虚物料-描述 | 虚物料-M12-4P-A扣-针座 |
