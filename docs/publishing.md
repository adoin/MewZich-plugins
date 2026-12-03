# 市场发行协议与恢复

## 目录与兼容

只发现一级子目录的 plugin.json；隐藏目录（含 .sdk）不参与插件发现。SDK schema 是 JSON 校验依据，Rust 宿主解析须保持相同限制。稳定 ID 不随目录、显示名或版本变化。当前 API 为1；schema/宿主破坏性变化需提高 API 版本，普通插件更新提高数值三段 SemVer。更新 sdk-ref.txt 时同时确认 API 兼容，固定已审核的真实40位 SHA。

面板与 DSP 为声明式协议，不提供任意脚本、网络、原生代码或凭据访问。原生解码器属于独立 decoder SDK，不走此市场协议。不得在清单、artifact、发行备注或日志加入用户 Key；测试用占位符，不用真实令牌。第三方/foobar 相关实现先审核逐仓许可证及 SDK 条款；缺失 LICENSE 时仅参考架构并独立实现，不复制实现或二进制。

## 两阶段快照

1. validate：按 sdk-api-version.txt 和 SDK schema 检查全部一级清单，不编译 Rust。
2. package：输出原始 JSON 资产、sha256、单包 catalog、schema2 全目录 plugin-market.json；无 commit 时 SHA 是 null，只用于本地检查。
3. publish：检查本仓 GitHub repository ID=1478676940，要求插件及 SDK checkout 都有真实 commit；读取上一 latest 市场并逐 ID/版本比较。同版本复用旧资产，下载核对 catalog、资产ID、大小和 SHA256；降级拒绝；新版本创建不可变单包。最后创建完整 market/<commit> 快照并标记 latest。

单包记录 id、version、api_version、platform、size、sha256、asset_name、release_tag、source_revision、sdk_revision；正式市场条目再加 asset_id、download_url。旧版本条目的源码/SDK SHA 保持其原发布值，整库 revision 与 sdk_revision 表示本次快照，不能把旧包伪称为新编译。

## 中断与重跑

同源 revision 的 draft 可补传缺失资产，已存在字节必须一致，不使用 clobber。其他 revision 的 draft 一律失败，应维护者核查。同名已发布单包只读取并验证旧 catalog/资产，不覆盖。已发布整库快照必须与重跑生成内容逐字节一致，才可恢复 latest 标记；不一致就失败，尤其应避免 bootstrap main 漂移。

同版本源码变更不会更新用户得到的包，提升版本再发布。移除目录只会在新完整快照移除条目，不删旧 Release。失败可能留下已发布单包而未推进市场；重跑可复用单包并继续生成市场。GitHub latest 必须指向 market/；如果被人工改为别的 Release，发布脚本拒绝继续，由维护者先检查并恢复正确指针。

GitHub Actions 只在本仓用 GITHUB_TOKEN contents:write 发布，无 Pages/跨仓通知/额外 PAT。并发组不取消发布；GitHub 自身可能合并等待中的运行，后续完整快照仍应覆盖当前目录。验证 job 以 artifact 固定 SDK resolved SHA，发布 job 使用该 SHA checkout，artifact 记录实际版本来源。

## 上线前

先建立并推送经审核的初始提交；主仓 SDK main 可获取后固定 sdk-ref.txt。由维护者手动确认 schema、权限、同版本复用、失败恢复、客户端摘要验证及平台运行。当前工作流只在本地做静态/轻量检查，未实际发布或触发远端任务。
