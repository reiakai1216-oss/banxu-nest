# Contributing to Banxu Nest

Reports and pull requests in English or Chinese are welcome. Please start with a small synthetic example. Public issues, attachments and commit history are visible to everyone.

## Reproduce a problem

1. Test the [built-in job](examples/kit.banxu.json) or [two-angle example](examples/interlock.banxu.json).
2. Record the app version, browser or Node version, input units, stock, gap, margin, rotation rule and quantities.
3. Describe what happened and what you expected, including a dimension or a missing part ID when possible. Mention whether the issue appears in the editor, CLI, exported drawing or an external viewer.
4. Replace private drawings with invented shapes. Remove customer names, order references, local paths and proprietary geometry. Only attach material you are authorized to share.

## Work on a change

Use Node.js 20 or newer. The runtime and core tests have no npm dependencies.

```sh
node --test
node scripts/build.cjs
node cli.cjs --demo --check
```

- The browser entry point is `index.html`. UI behavior and styles are in `web/`. Keep visible text available in Chinese and English.
- `index.cjs` exposes the same modules to the CLI. DXF import, geometry, layout and export live in separate files under `src/`. All coordinates in these modules use millimetres and Y up.
- To change geometry predicates, edit `src/predicates.cpp` and run `node scripts/kernel.cjs` with WebAssembly-capable Clang and `wasm-ld` on the executable search path. Set `CXX` to the full path of `clang++` if needed. Include the regenerated `src/kernel.generated.js` with the source change. The build checks its source fingerprint.
- `node scripts/examples.cjs` regenerates the synthetic examples. Review any change to the layout, part count and DXF geometry. Include a minimal regression test for a fix.
- Follow the [validation notes](docs/validation.md) for optional external geometry checks. For UI changes, also check a narrow window, switching languages, invalid edits, and saving and reopening a project.

Please explain any changes to units, allowances or file compatibility in your pull request. The project uses the [MIT License](LICENSE).

## 中文说明

欢迎中文反馈。请写清版本、复现步骤、图纸单位、板材尺寸、数量、间距、留边和旋转选项。尽量用示例工程或自绘小图复现。请勿公开客户图纸、订单信息、账号凭证或无权分享的代码。

修改后运行 `node --test` 和 `node scripts/build.cjs`。几何问题请附最小测试，用明确的尺寸与预期结果说明修复内容。涉及界面的改动请同时检查中英文显示、窄屏布局和项目保存。
