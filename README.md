# MewZich declarative plugins

自有面板 / DSP 插件仓 `adoin/MewZich-plugins`，GitHub repository ID `1478676940`。宿主为独立仓 `adoin/MewZich`（ID `1478646208`）。此仓不构建播放器，不触发主仓 CI，不提供移动平台安装包。

每个一级目录一个 `plugin.json`。保持稳定反向域名 ID；当前支持数值三段 SemVer `X.Y.Z`，有内容更新必须提升版本。插件是宿主限制下的声明式 JSON，不能执行 JS/Rust/原生库，也不能读取用户 Key。三个现有清单分别为 focus、bilingual、warm，维护工具不重写它们。

## 本地校验与离线打包

相邻目录为 MewZich 时，先在 SDK 仓安装其仅五个 JS 依赖包组成的工具依赖树：`npm ci --ignore-scripts`。也可设置 `MEWZICH_SDK_ROOT` 指向经过审核的主仓 checkout。

```powershell
node scripts/market.mjs validate
$env:MEWZICH_PACKAGE_DIR = Join-Path $env:PI_SCRATCH_DIR 'mewzich-plugin-packages'
node scripts/market.mjs package
```

未提供 PI_SCRATCH_DIR 时可使用系统 temp 并自行清理。package 不访问 GitHub、不发布，未有初始 commit 时 revision 为 null，不能把离线包当正式市场快照。publish 需要两仓真实40位 commit 和本仓 GITHUB_TOKEN；不要在本机维护验证中运行 publish。

## 自动市场

工作流 `.github/workflows/publish-market.yml` 在 push main / 手动 main 运行；PR 只校验。SDK checkout 位于 `.sdk/MewZich`，按 `sdk-ref.txt` 获取，校验 job 记录真实 resolved SHA 并传给发布 job，避免两 job 使用漂移的 main。`sdk-api-version.txt` 为 `1`。

`sdk-ref.txt=main` 仅用于两仓尚无初始 commit 的 bootstrap。首次有可用 SDK 提交后，改为经过验证的真实40位 SHA，不能编造或填零；main 浮动时旧快照重跑遇到 SDK 差异会拒绝覆盖，固定 SHA 可避免此问题。

市场单包 Release 为 `<id>/v<version>`、latest=false；完整 `market/<commit>` Release 的 `plugin-market.json` 使用 schema2、latest=true，并包含摘要、资产ID和源码/SDK SHA。每次按当前目录生成完整快照；同版本复用旧不可变资产，源码变化只警告，不覆写。新版本才发布单包，版本倒退失败。详见 [发行协议](docs/publishing.md)。

仅发布 job 在本仓获得 contents:write；SDK checkout 只读，不需要额外 token、跨仓派发或 Pages。发布 concurrency 不取消在途任务。未在远端执行本工作流；两仓缺少初始 commit 时无法 checkout SDK main 或发布真实快照。
