# Pocket DevTools

移动端元素检查器油猴脚本：在 Android + Via 浏览器里，像 DevTools 的元素选择器一样点选页面元素，高亮它，并把**标签、唯一选择器、尺寸、盒模型、关键计算样式**一键复制成文本或 JSON，直接粘进对话里描述样式问题。

- 单文件成品：`dist/pocket-devtools.user.js`（约 120KB，远低于 Via 4MB 上限）
- 原生 TypeScript + DOM，无运行时依赖，全部离线可用
- 界面与样式内联在脚本里，通过 Shadow DOM + constructed stylesheet 隔离，带严格 CSP 降级路径
- 通过标准油猴 API 编写，**PC 端 Tampermonkey / Violentmonkey 也能直接安装使用**（见下文）

## 安装

### Android + Via

1. 电脑上执行 `npm install && npm run build`，得到 `dist/pocket-devtools.user.js`。
2. 把该文件传到手机（数据线、网盘、聊天工具均可），在 Via 中打开这个 `.user.js` 文件。
3. Via 会弹出脚本安装页，确认安装并启用（`@match *://*/*`，所有 http/https 页面生效）。
4. 打开任意网页，页面右侧默认出现贴边的蓝色圆形准星小把手（悬浮球处于收起状态）；Via 菜单里的脚本菜单（不同版本位置可能略有差异）中也会出现两条命令：
   - `元素选择：开始 / 退出`
   - `显示 / 隐藏悬浮球`

> Via 只能安装单个脚本；如果之前装了其他脚本，需要先移除或停用。本脚本也可像普通 `.user.js` 一样粘贴进 Via 的脚本编辑器保存。

### 通过网络临时服务安装（不方便传文件时）

项目自带一个只读的临时 HTTP 服务，把 `dist/pocket-devtools.user.js` 暴露到局域网：

```bash
npm run build
npm run serve              # 默认监听 0.0.0.0:8787，可加参数：npm run serve -- --port 8787
```

终端会打印手机可访问的地址（如 `http://<IP>:8787/`）。用手机 Via 打开该地址，点页面上的「安装 / 更新油猴脚本」按钮，Via 弹出脚本安装页后确认安装或更新即可。安装完成后在电脑终端按 `Ctrl+C` 关闭服务。

- 脚本地址固定为 `/pocket-devtools.user.js`，响应头带 `Content-Type: text/javascript; charset=utf-8`、`Content-Disposition: inline` 和 `Cache-Control: no-store`；每次 `npm run build` 后无需重启服务，手机刷新即可拿到最新版本。
- 手机与电脑需在同一局域网（`http://localhost` 仅本机可用，不能发给手机）。
- **WSL 网络注意**：
  - Windows 11 镜像网络模式（`.wslconfig` 中 `networkingMode=mirrored`）：通常可直接用服务打印的 WSL IP 访问；不通时检查 Windows 防火墙是否放行该端口。
  - 默认 NAT 模式：手机访问不到 WSL 内部 IP。按服务启动时打印的两条管理员 PowerShell 命令操作——`netsh interface portproxy` 端口转发 + `New-NetFirewallRule` 防火墙放行——然后在手机上打开 `http://<Windows 电脑的局域网 IP>:8787/`。安装完可用 `netsh interface portproxy delete v4tov4 listenaddress=0.0.0.0 listenport=8787` 删除转发。
- **其他网络方案**：手机与电脑不在同一网络时，可把 `dist/pocket-devtools.user.js` 放到任意手机能访问的静态地址（Gist Raw、对象存储、临时隧道等），URL 以 `.user.js` 结尾即可在 Via 中打开安装。
- 若 Via 打开链接后直接显示源码而不是安装页：确认地址以 `.user.js` 结尾（可带查询参数）、响应类型为 `text/javascript`，再回到索引页点按钮重新打开。

### 通过 npm / CDN 安装

npm 包：[@zephyr.m/pocket-devtools](https://www.npmjs.com/package/@zephyr.m/pocket-devtools)（公开作用域包）。

在 Via 中打开以下以 `.user.js` 结尾的地址即可安装或更新（默认跟随最新版本）：

- jsDelivr：`https://cdn.jsdelivr.net/npm/@zephyr.m/pocket-devtools@latest/dist/pocket-devtools.user.js`
- unpkg：`https://unpkg.com/@zephyr.m/pocket-devtools@latest/dist/pocket-devtools.user.js`

也可以写完整版本号地址来安装或更新固定版本：

- jsDelivr：`https://cdn.jsdelivr.net/npm/@zephyr.m/pocket-devtools@1.1.3/dist/pocket-devtools.user.js`
- unpkg：`https://unpkg.com/@zephyr.m/pocket-devtools@1.1.3/dist/pocket-devtools.user.js`

说明：`@latest`（或省略版本号）会解析到最新发布的版本，但 CDN 可能有短暂缓存延迟，刚发版后如果仍是旧版可稍等或临时使用固定版本号。npm 包只包含 `dist/pocket-devtools.user.js`、`README.md`、`LICENSE`、`CHANGELOG.md` 和 `package.json`，不含源码与测试。

### PC 端（仅用于简单测试）

脚本只用了 `GM_setClipboard`、`GM_getValue`、`GM_setValue`、`GM_registerMenuCommand`、`GM_addStyle` 这几个各管理器都支持的标准 API，因此在桌面 Chrome / Edge / Firefox 上装 Tampermonkey 或 Violentmonkey 后，直接新建脚本粘贴 `dist/pocket-devtools.user.js` 即可运行：

- 选择模式下把鼠标悬停在页面元素上，会像 DevTools 一样实时高亮鼠标下的元素并显示标签/尺寸预览，点击即可选中；
- 选择模式下用鼠标滚轮滚动页面或鼠标下的内部滚动容器（顶部提示条显示「点击选择元素」），悬停预览会随滚动更新；
- 悬浮球可以用鼠标拖动；复制走 `GM_setClipboard`；
- 桌面端仅建议用于验证功能，最终以 Via 真机为准。

## 使用方法

1. **进入选择模式**：轻点贴边的小把手，悬浮球会滑出展开为完整圆形；再点一下悬浮球即可进入选择模式（也可用脚本菜单「元素选择：开始 / 退出」）。悬浮球展开后闲置默认约 2.5 秒会自动收回贴边小把手（时长可在设置中调整）；面板关闭或退出选择模式后悬浮球也默认以收起状态回来。
   - 屏幕上出现淡蓝色遮罩和顶部提示条「轻点选择元素」（PC 端为「点击选择元素」）；
   - 选择模式下**滑动 = 滚动页面**（优先滚动手指下的内部滚动容器，带惯性），**轻点/点击 = 选中手指下（鼠标下）的元素**；PC 端鼠标悬停时会实时高亮鼠标下的元素并显示标签/尺寸预览（仅鼠标生效，触摸操作不会触发预览）；
   - 遮罩会拦截所有触摸，不会点到页面按钮、链接、输入框，也不会产生页面点击；点提示条上的「退出」可随时取消。
2. **查看结果**：选中后遮罩退出，元素被高亮（蓝色描边 + 尺寸标签；margin 橙色 / border 黄色 / padding 绿色 / content 蓝色），弹出信息面板（默认停靠底部，可切到顶部）。
   - **调整面板大小**：按住面板的横条把手拖动即可改变抽屉高度（约视口高度的 20%–92%，最小 170px；极矮视口下按屏幕高度的 42.5% 封顶），松手后记住该高度（默认约 55% 屏幕高度）；「展开 / 收起」按钮可在 92% 近全屏与上次高度之间快速切换，展开状态下拖动把手会直接改为自定义高度。
   - 当面板被拖得比内容自然高度还矮时（例如最小 170px），标题栏、标签页、快捷条目和操作栏会变成一个**内部可滚动的整体**，把手固定在面板边缘不随内容滚走，因此所有按钮仍可滚动到并点击，不会出现点不到的控件。
   - **切换面板位置（顶部 / 底部）**：标题栏的 `⇧ / ⇩` 按钮可以把信息面板从底部抽屉移到顶部（或移回底部），位置会记住；查看页脚、底部标签栏时切到顶部即可，不会遮挡下方内容。切到顶部后，横条把手位于面板下边缘（向下拖增大、向上拖到很矮松手关闭）；也可以在设置里的「面板位置」切换。
   - **下拉关闭**：继续向下拖到低于最小高度（把手变红作为提示）后松手，面板会立即关闭并退出选择（等同于关闭按钮，高亮消失、悬浮球恢复），且不会覆盖你之前保存的面板高度。没有“吸附回最小高度”的中间区域：达到/高于最小高度就保持该高度，低于最小高度就是关闭，因此面板不会停在内容被裁掉大半的状态。顶部停靠时方向相反：向上拖到低于最小高度后松手关闭。
   - 面板打开后页面可以正常滚动，高亮跟随元素；滚出屏幕后点「定位」可滚回元素；
   - 顶部显示标签、唯一性徽标、Shadow DOM 徽标、选择器和**可横向滑动的层级面包屑**，点任意祖先可切换选中它；
   - 面包屑右侧有「**父级**」「**子级**」「**后代**」快捷按钮：点「父级」直接选中上一层元素（可跨 open Shadow DOM 边界回到宿主）；点「子级」时，如果只有一个子元素会直接选中它，如果有多个子元素会在面板中展开一排可横向滑动的子元素候选（每个候选附带标签、类名和文本摘要，如 `button.btn “取消”`），点选即可切换；再次点「子级」或切换选中会收起候选栏，没有父级/子级时按钮置灰。`<style>`、`<script>` 等非可视标签不会出现在候选里；如果元素没有普通子元素但有 open shadow root，则列出影子根内的顶层子元素；
   - **深层嵌套时用「后代」**：点「后代」会在面板中展开当前元素的**所有后代元素**列表（最多 400 个，超出会提示），每行按嵌套深度缩进显示，附带标签、id/class 与文本摘要，直接点任意一行就能跳到该元素，不需要逐层点「子级」。再次点「后代」、点列表里的「关闭」或切换标签都会收起列表；没有后代时按钮置灰；
   - 面包屑很长时会自动滚动到最右侧，让**当前元素**始终可见；想选择更上层祖先时向左滑动面包屑即可；
   - 面包屑和子级候选条都支持横向滚动：手机上直接左右滑动；桌面（鼠标）上可以按住拖动，或把鼠标放在条上滚动滚轮，横向滚动不会误触发祖先/子级按钮；
   - 面板每次打开默认停在「**快捷**」标签：把元素信息拆成一行行可单点复制的条目——`tag`（标签名）、**`完整标签`**，以及元素上实际存在的 `id`、`name`、`class`、`data-testid` / `data-test` / `data-cy` / `data-qa` / `data-id`、`aria-label`、`placeholder`、`title`、`alt`、`type`、`role`、`href`、`src`、`for`，最后是 `text`（文本摘要）。点任意一行即复制该字段的完整值（长值在界面上省略显示，复制不受影响），并弹出「已复制 id」之类的提示；底部主按钮显示「复制完整文本」，点它直接复制整段文本快照；
   - 「完整标签」复制的是**当前元素自己的标签**：保留全部属性（包括空值属性，如 `class=""`）、直接文本和闭合标签，不复制任何子元素标签。例如 `<div class="">模型</div>`、`<button id="submit-btn" class="btn">提交订单</button>`；如果元素内部还有子元素，复制结果会在标签对内部插入 `<!-- 含子标签 -->` 标记（行内也会显示「含子标签」小标记），例如 `<div id="card" class="card"><!-- 含子标签 --></div>`、`<div class="mixed">前面的文本 后面的文本<!-- 含子标签 --></div>`，子标签本身不会带出。
   - 「**文本**」「**JSON**」标签保留完整快照作为补充，需要时再切过去复制（「复制文本 / 复制 JSON」复制当前预览）；选择器右侧的「复制」只复制选择器；
   - 「重选」关闭面板并回到选择模式；「关闭」退出所有浮层并恢复悬浮球。
3. **拖拽悬浮球**：按住拖动（拖动时自动展开；收起的小把手也可以直接拖），松手自动吸附到左右边缘，位置和贴边方向会记忆；横竖屏切换、窗口缩放会自动重新贴边，松手后闲置一段时间（默认约 2.5 秒）再收回小把手。
4. **设置**（面板内「设置」标签）：
   - 输出档位：简洁（默认，省略默认值）/ 完整（输出全部白名单字段）
   - 面板位置：底部（默认）/ 顶部，查看页脚或底部标签栏时切到顶部
   - HTML 片段：是否附带 outerHTML 摘要（默认开，200 字符以内，清理 base64 与超长属性）
   - URL 去掉参数：默认隐藏 `?query` 与 `#hash`，避免把 token 粘给模型；关闭后输出完整 URL
   - 盒模型高亮层：是否显示 margin / border / padding / content 色块（默认开）
   - 悬浮球：显示 / 隐藏（隐藏后可用脚本菜单重新显示）
   - 收起透明度：贴边收起时的不透明度滑块，默认 55%，最低 20%
   - 自动收起时间：展开后闲置多久自动收回贴边，默认 2.5 秒，可调范围 0.5–15 秒
   - 当前站点：停用后本站点不再显示悬浮球，可用脚本菜单重新启用
   - 悬浮球位置：恢复默认位置

所有设置保存在脚本存储里（键带 `pocket-devtools:` 前缀，避免与 Via 里其他脚本冲突）；设置修改即时生效并保存，下次打开页面沿用。

## 输出示例

### 文本（简洁档）

```text
[element]
tag: button
selector: #submit-btn  (unique)
text: "提交订单"
size: 96x40  (content 64x24)
rect: x=41, y=223.81  (viewport 390x844, dpr 3, scroll 0,0)
margin: 4px 8px
padding: 8px 16px
border: 0
layout: display=inline-flex, position=static, boxSizing=border-box, justifyContent=center, alignItems=center, gap=8px
paint: color=#ffffff, backgroundColor=#1677ff, borderRadius=8px
typography: fontFamily="PingFang SC", sans-serif, fontSize=16px, fontWeight=600, lineHeight=24px, textAlign=center
html: <button id="submit-btn" class="btn btn-primary" type="button">提交订单</button>
```

### JSON（字段固定）

```json
{
  "url": "https://example.com/path",
  "title": "页面标题",
  "viewport": { "width": 390, "height": 844, "dpr": 3, "scrollX": 0, "scrollY": 420 },
  "element": {
    "tag": "button",
    "selector": "#submit-btn",
    "selectorType": "id",
    "selectorVerified": true,
    "inShadowRoot": false,
    "text": "提交订单",
    "html": "<button id=\"submit-btn\" class=\"btn btn-primary\" type=\"button\">提交订单</button>",
    "childCount": 0,
    "depth": 5,
    "rect": { "x": 41, "y": 223.81, "width": 96.02, "height": 40 },
    "box": {
      "content": { "width": 64.02, "height": 24 },
      "padding": { "top": 8, "right": 16, "bottom": 8, "left": 16 },
      "border": { "top": 0, "right": 0, "bottom": 0, "left": 0 },
      "margin": { "top": 4, "right": 8, "bottom": 4, "left": 8 }
    },
    "styles": {
      "display": "inline-flex",
      "position": "static",
      "color": "#ffffff",
      "backgroundColor": "#1677ff",
      "fontSize": "16px",
      "fontWeight": "600",
      "lineHeight": "24px",
      "textAlign": "center"
    }
  }
}
```

（实际 JSON 包含简洁档约 20 个字段，完整档约 45 个字段。）

### 选择器规则

生成后都会用 `querySelectorAll` 校验唯一性且命中同一元素（`selectorVerified`）：

1. 稳定且唯一的 `id`（排除随机/动态 id，如长数字、UUID、React `:r0:` 等）→ `#id`
2. 稳定属性：`data-testid`、`data-test`、`data-cy`、`data-qa`、`data-test-id`、`data-id`、`name`、`aria-label`、`title`、`alt`、`placeholder`、`for` → `[data-testid="x"]` 或 `tag[attr="x"]`
3. 标签 + 稳定类名（排除 CSS Modules / CSS-in-JS 哈希类名；Tailwind 类名中的 `:`、`/`、`[`、`]` 会正确转义，并尽量缩短为最短唯一组合）→ `tag.class`
4. 最近稳定 id 祖先 + 后代路径 → `#card > button:nth-of-type(3)`
5. 完整结构路径 → `html > body > ...`

**Open Shadow DOM**：支持选入开放影子根，选择器格式为 `宿主选择器 >>> 影子根内选择器`（例如 `#open-host >>> [data-testid="inner-btn"]`），并带 `inShadowRoot: true` 与 `Shadow DOM` 徽标。这是给人和模型看的定位描述，**不是标准 CSS**；程序里定位请先对宿主用 `document.querySelector`，再对 `shadowRoot.querySelector` 用后半段。

### 计算样式白名单

- **layout**：display、position、top/right/bottom/left、zIndex、float、boxSizing、overflowX/Y、flexDirection、flexWrap、justifyContent、alignItems、alignSelf、gap、gridTemplateColumns/Rows、order、verticalAlign、aspectRatio
- **paint**：color、backgroundColor、backgroundImage、opacity、visibility、borderRadius、borderStyle、borderColor、boxShadow、transform、filter、clipPath、mixBlendMode、objectFit、listStyleType
- **typography**：fontFamily、fontSize、fontWeight、fontStyle、lineHeight、letterSpacing、textAlign、textDecoration、textTransform、textIndent、whiteSpace、wordBreak、overflowWrap、textOverflow、lineClamp（-webkit-line-clamp）、webkitTextFillColor、textShadow、writingMode

颜色统一归一化为 `#rrggbb` / `#rrggbbaa` / `transparent`；尺寸为 px 数值；超长值会截断。

## 剪贴板兜底

依次尝试：`GM_setClipboard` → `navigator.clipboard.writeText` → `document.execCommand('copy')`。全部失败时弹出只读文本框并自动全选，长按手动复制即可。

## 已知限制

- **iframe**：脚本带 `@noframes`，不会注入 iframe，选不到 iframe 内元素；可以选中 `<iframe>` 元素本身。
- **closed shadow root**：页面脚本无法读取 closed 影子根，点击其内部时只能选中宿主元素。
- **CSP**：优先使用 Shadow DOM + `CSSStyleSheet` + `adoptedStyleSheets`（不受 `style-src` 限制）；不支持该 API 的旧 WebView 会尝试 `<style>`，被 CSP 拦截时自动降级为 Light DOM + `GM_addStyle`（脚本管理器注入，可绕过页面 CSP）。极少数页面仍可能无法显示样式。
- **top layer**：页面用 `showModal()` 打开的 `<dialog>`、popover 位于浏览器顶层，在较老的 Android System WebView 上可能盖住遮罩/高亮或无法选到其内部。
- **事件隔离**：遮罩和 UI 在冒泡阶段拦截了所有触摸/点击/滚轮事件，页面普通按钮、链接、输入框不会被误触；但页面如果在 `window`/`document` 的**捕获阶段**注册了全局监听，仍可能收到事件（平台限制，无法完全避免）。Via 的返回手势/返回键不会退出选择模式，请用提示条上的「退出」或面板「关闭」。
- **不读取**：伪元素（`::before`/`::after`）、文本节点、光标样式、「样式来自哪个 CSS 文件/规则」（跨域样式表拿不到规则）；不修改页面、不截图、不支持多元素对比、不上传任何数据。
- **rect 是选中时刻的值**：滚动后快照里的 rect/scroll 不会刷新；需要最新位置可重新选择或点「定位」。
- 多行/换行的行内元素（如跨行的 `<a>`）高亮使用整体包围盒。
- Via 不支持注销脚本菜单命令，所以菜单固定只有两条；已停用站点仍会在菜单里看到这两条命令，点击即可重新启用。
- Via 没有存储变更监听，设置修改只在当前页面和之后新开的页面生效，不会实时同步到已打开的其他标签页。
- 通过 CSS `transform` 之外的方式（如 `zoom`、浏览器字体缩放）改变布局时，高亮坐标可能有细微偏差。

## 开发

```bash
npm install          # 安装 esbuild、typescript、playwright（仅测试用）
npm run build        # 生成 dist/pocket-devtools.user.js
npm run build:min    # 压缩版
npm run watch        # 监听源码改动自动重建
npm run serve        # 临时 HTTP 服务，供手机 Via 通过网络下载安装脚本（默认 8787 端口）
npm run typecheck    # TypeScript 严格检查
npx playwright install chromium   # 首次跑端到端测试前执行
npm run test:e2e     # 44 个端到端用例（Chromium 无头 + GM API 模拟）
npm pack --dry-run   # 预览将发布到 npm 的文件（prepack 会自动构建）
```

版本说明：正式发布使用纯 SemVer 版本号（如 `1.1.3`）。本地测试版本使用预发布后缀（如 `1.1.4-test.1`），不要使用 `+xxx` 构建元数据——npm 会忽略或拒绝 `+` 后缀，版本比较时也无法区分不同的 `+xxx`。

端到端测试覆盖：悬浮球默认贴边收起/点击展开/闲置自动收起/拖动保持展开/收起透明度与自动收起时间设置、遮罩/点选不误触页面、PC 端鼠标悬停预览元素（含切换目标与移出清除）、快捷复制条目（tag/完整标签/含子标签标记/id/name/class/data-*/aria-label 等与长值省略）、文本与 JSON 输出、剪贴板、面包屑、元素被移除的即时检测、抽屉高度拖拽与记忆（鼠标 + 触摸、上下限、展开/收起、低于最小高度即关闭且无吸附中间区）、面板顶部/底部停靠切换与顶部停靠时的反向拖拽、父级/子级/后代快捷导航（单选直达、多子级候选、深层后代树、面包屑自动滚到当前、桌面鼠标拖拽/滚轮横向平移、Shadow DOM 跨界、320px 窄屏不截断）、选择器回退（data-testid / 动态类名 / Tailwind 转义类名）、盒模型、设置切换、元素被移除提示、站点停用与菜单恢复、悬浮球拖拽、触摸滑动滚动与内部滚动容器、open/closed Shadow DOM、严格 CSP 下的 constructed stylesheet 与 Light DOM 降级。

> 测试时会在 `<html>` 上设置 `data-pt-open="1"`，让宿主 Shadow DOM 以 open 模式挂载便于自动化断言；正式使用时不设置该属性，默认 closed。需要桌面调试时也可以手动加这个属性再注入脚本。

### 目录结构

```text
LICENSE                   MIT 开源许可证
CHANGELOG.md              版本更新日志
build.mjs                 esbuild 构建脚本（生成 UserScript 头部）
scripts/
  serve.mjs               手机安装用的临时 HTTP 服务（WSL 端口转发提示）
src/
  main.ts                 入口：菜单、生命周期、选择流程、设置联动
  types.ts                Settings / ElementSnapshot 等类型与默认设置
  globals.d.ts            GM API 声明
  core/
    selector.ts           唯一选择器生成与校验、面包屑链、Shadow DOM 穿越
    styles.ts             计算样式白名单提取、盒模型读取、颜色归一化
    serialize.ts          快照构建、文本输出
  shared/
    storage.ts            带命名空间的 GM 存储封装
    clipboard.ts          剪贴板多级兜底
    util.ts               CSS.escape、格式化等工具
  ui/
    host.ts               Shadow DOM / Light DOM 降级宿主与事件屏蔽
    css.ts                全部界面样式
    fab.ts                悬浮球（默认贴边收起、点击展开、闲置自动收起、拖动、贴边位置记忆）
    picker.ts             选择模式遮罩、点选、自定义滚动与惯性、点击吞掉
    highlighter.ts        高亮层与盒模型色块
    panel.ts              信息面板（底部/顶部停靠）、预览、面包屑、设置
    toast.ts / fallback.ts 提示与手动复制弹窗
tests/
  fixtures/               本地测试页（基础、Shadow DOM、CSP、深层嵌套）
  e2e.mjs                 端到端测试
```

## 真机自测清单（Via v7.6.2）

- [ ] Via 安装脚本后打开普通网页，右侧出现贴边悬浮球小把手（默认收起）；Via 脚本菜单里有两条命令
- [ ] 轻点小把手滑出展开为完整圆形悬浮球，再点进入选择模式；展开后闲置默认约 2.5 秒自动收回贴边小把手；退出选择模式/关闭面板后也以收起状态恢复
- [ ] 设置里调「收起透明度」和「自动收起时间」，关闭面板后小把手透明度和自动收起等待时间随之变化，刷新页面后仍保留
- [ ] 点悬浮球进入选择模式，滑动页面能滚动，轻点按钮/链接不会触发页面跳转或点击
- [ ] 点选一个按钮，高亮位置、尺寸标签、margin/padding 色块正确，底部面板弹出
- [ ] 选中后面板首先显示「快捷」页：点 `tag`、`完整标签`、`id`、`name`、`class` 等条目能分别复制对应值；「完整标签」只包含当前元素自己的标签、属性和直接文本，含子元素时显示「含子标签」但不复制子标签；点「复制完整文本」能复制完整文本快照；切到「文本」「JSON」后点复制内容完整
- [ ] 点「复制文本」「复制 JSON」「选择器复制」，能粘贴到对话里且内容完整
- [ ] 面板打开时滚动页面，高亮跟随；滚远后点「定位」滚回并继续高亮
- [ ] 点面包屑祖先切换选中；点「重选」再次进入选择模式
- [ ] 选中深层元素后点「父级」逐层上移；选中容器后点「子级」，单子级直接选中、多子级弹出候选条并可横向滑动点选
- [ ] 面包含多层嵌套时，面包屑自动停在当前元素；点「后代」展开缩进列表，点任意深层节点可直接切换选中
- [ ] 手机上左右滑动面包屑/子级候选条可以横向滚动；桌面上按住拖动或滚轮也能横向平移，拖动后不会误点到按钮
- [ ] 拖动面板横条把手，抽屉高度随手指变化；松手后重新选元素高度保持；点「展开 / 收起」可在近全屏与自定义高度间切换
- [ ] 点标题栏 `⇧` 把面板移到顶部，页脚/底部标签栏不再被遮挡；`⇩` 可移回底部；重启页面后位置保持
- [ ] 把抽屉往下拖：拖到最小高度以上松手会保持该高度且按钮/操作栏完整可见；继续拖到低于最小高度（把手变红）松手则立即关闭、高亮消失、悬浮球回来；再次选中元素时仍保持之前保存的高度
- [ ] 拖动悬浮球到左边，松手吸附；刷新页面后位置保留
- [ ] 设置里切「完整」、关掉「HTML 片段」、关掉「URL 去掉参数」，预览和复制内容随之变化
- [ ] 设置里停用当前站点 → 悬浮球消失；通过脚本菜单重新启用 → 悬浮球回来
- [ ] 打开一个带内部滚动列表的网页，在选择模式里滑动内部列表能滚动列表本身
- [ ] 打开一个使用 Tailwind / CSS Modules 的网页，选择器能唯一命中（或回退到结构路径）
- [ ] 打开一个严格 CSP 站点（如 GitHub），检查悬浮球、面板样式是否正常（若异常请反馈站点地址）
- [ ] 用系统返回键/手势退出选择模式后的页面状态正常（建议用提示条「退出」）

## 更新日志

版本变更记录见 [CHANGELOG.md](CHANGELOG.md)。

## 许可证

本项目基于 [MIT License](LICENSE) 开源。

Copyright (c) 2026 Zephyr.M.

---

项目由 deepseek-v4.1-flash 完成开发。

