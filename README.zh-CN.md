# 板序 · Banxu Nest

**[在线试用](https://reiakai1216-oss.github.io/banxu-nest/?lang=zh)** · [下载离线版 HTML · v0.1.1](https://github.com/reiakai1216-oss/banxu-nest/releases/download/v0.1.1/Banxu-Nest-0.1.1.html) · [反馈问题](https://github.com/reiakai1216-oss/banxu-nest/issues/new/choose) · [English](README.md)

板序是一款钣金排版工具。导入二维 DXF，设置板幅、间距和留边，就能查看每张板放了哪些零件、用了多少材料，再按板导出图纸。图纸在本机处理。

[试试两块 L 形件怎样省下一张板](https://reiakai1216-oss.github.io/banxu-nest/?lang=zh&demo=interlock)。无需注册，也不用准备图纸。

**[用自己的 CAD 复核 5 块安装板](https://reiakai1216-oss.github.io/banxu-nest/examples/cad-check/?lang=zh)** · [下载离线试用包 ZIP](https://reiakai1216-oss.github.io/banxu-nest/examples/cad-check/Banxu-Nest-CAD-Check-0.1.1.zip)

同一块安装板有毫米和英寸两份单件图，可以检查尺寸换算，也可以直接核对排版图中的 5 个外轮廓和 25 个孔。试用包附带板序 v0.1.1、可编辑项目和离线反馈表。完整解压后，打开 `START.html` 即可。

![内置示例的 17 个零件排在一张板上，橙色角板交错放置，底部四块座板带有圆孔。](examples/sheet-01.svg)

*图中使用 5 种自行绘制的示例零件，共 17 件。板材为 1200 × 660 毫米，零件间距 6 毫米，板边留量 14 毫米。扣除孔面积后，材料利用率为 66.64%。*

## 第一次使用

1. 用电脑上的新版 Edge 或 Chrome [打开 17 件示例](https://reiakai1216-oss.github.io/banxu-nest/?lang=zh)。需要断网使用时，[下载单文件离线版](https://github.com/reiakai1216-oss/banxu-nest/releases/download/v0.1.1/Banxu-Nest-0.1.1.html)，双击文件即可。
2. 先试内置示例。选中橙色角板，拖动它或按 **R** 旋转。若新位置越过留边或间距不足，零件会回到原位。
3. 点 **新建** 清空示例，拖入[连接片 DXF](examples/parts/03-link.dxf)，或者点 **添加形状** 画一个简单零件。设置件数、板长、板宽、间距、留边和允许的角度。
4. 点 **自动排版**，核对已排件数和校验状态。如果有零件放不下，点状态查看详情，调整设置后重新排版。
5. 点 **导出结果 → 整单打包 → 下载 ZIP**。压缩包包含可编辑项目、零件清单，以及每张板的 DXF 和 SVG 预览。

**保存** 会生成 `.banxu.json` 项目文件，下次点 **打开** 即可继续。程序只记住语言偏好，不会自动保存图纸。若下载的是源码压缩包，请完整解压，保留 `src` 和 `web` 文件夹，再打开 `index.html`。

[反馈问题](https://github.com/reiakai1216-oss/banxu-nest/issues/new/choose)时，请写明使用的浏览器版本、操作步骤和预期结果。可以用[示例工程](examples/kit.banxu.json)或自绘的简化图形复现。反馈内容公开可见，请去掉真实项目名、客户资料和生产图纸。

| 想做什么 | 操作 |
| --- | --- |
| 微调位置 | 选中零件后按方向键移动 1 毫米，按住 Shift 移动 10 毫米 |
| 旋转零件 | 按 R 切换到下一个允许的角度 |
| 恢复整个板面 | 按 F，或点画布右下角的适合窗口按钮 |
| 撤销或重做位置调整 | Ctrl+Z 或 Ctrl+Y |
| 保存项目 | Ctrl+S |

## 两块角板能不能放在一张板上

[在线打开角板交错示例](https://reiakai1216-oss.github.io/banxu-nest/?lang=zh&demo=interlock)，或在离线版中打开[示例项目](examples/interlock.banxu.json)。每块 L 形件的外接矩形为 80 × 80 毫米，两条边的厚度都是 30 毫米。平排两个外接矩形并留出 1 毫米间距，需要 161 毫米的板长。将其中一块旋转 180°，两个 L 形件可以交错放进一张 **111 × 80 毫米** 的板。

把「允许旋转」改为 **0°**，点 **自动排版**，会用 **2 张板**。改回 **0° / 180°** 再排，就只用 **1 张板**。这里的零留边只用于演示几何关系。

## 图纸要求与导出格式

- 支持 XY 平面的文本 DXF，包括直线、圆、圆弧、带圆弧凸度的轻量多段线和普通二维多段线。先分解块，将样条转成多段线，删除辅助线和重复线。孔必须完全落在外轮廓内。
- 无单位的图纸需确认原图单位。图纸单位不一致且没有声明时，请分批导入。排版和导出统一用毫米。
- 每批导入最多 50 个 DXF 文件，单文件最多 8 MiB，浏览器每批合计最多 24 MiB。一个项目最多排 300 件，复杂图形另有[轮廓与顶点限制](docs/validation.md)。
- DXF 中的 `BX_OUTER` 表示外轮廓，`BX_HOLE` 表示孔，`BX_STOCK` 是可选参考板框。默认不导出板框。SVG 仅供查看。CSV 列出板号、零件编号、坐标、旋转角度、尺寸和净面积。

程序会比较多种放置顺序，支持多张板、凹形交错和指定角度旋转。它不会镜像零件，也不会在孔内套放。算法无法保证全局最优。导出前会重新校验件数、角度、板边和零件间距。

排版图不包含刀缝补偿、刀路或机床指令。请在自己的 CAD/CAM 环境中独立复核单位、尺寸、孔、图层和工艺余量。

## 命令行与测试

使用 Node.js 20 或更高版本，在解压目录运行。无需安装 npm 依赖。

```sh
node cli.cjs --demo --out run-demo
node cli.cjs --project run-demo/project.banxu.json --check
node cli.cjs --stock 111x80 --edge 0 --gap 1 --rotation half --qty 2 --check examples/angle.dxf
```

- `--out` 只能指向尚不存在的目录。`--check` 只输出校验报告。
- `--rotation` 可选 `fixed`、`half`、`quarter`，依次对应不旋转、允许 180°、每 90° 一个方向。
- `--unit mm|cm|m|in` 只补充缺失的图纸单位。`--qty` 对每种导入的零件生效。
- `--project` 保留已保存的位置。加 `--repack` 重新排版。`--stock-layer` 在 DXF 中增加参考板框。

```sh
node --test
node scripts/build.cjs
```

构建后的 `dist/Banxu-Nest-0.1.1.html` 可与[版本说明](https://github.com/reiakai1216-oss/banxu-nest/releases/tag/v0.1.1)中的 SHA-256 校验值比对。仓库提供 [C++17 源码](src/predicates.cpp) 和编译好的 WebAssembly 模块。[独立校验说明](docs/validation.md) 介绍如何用另一套 DXF 读取器和几何库复核结果。

欢迎用中文或英文[参与开发](CONTRIBUTING.md)。

本项目采用 [MIT 许可证](LICENSE)。
