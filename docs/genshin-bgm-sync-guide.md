# 原神本体音乐（`genshin-music-meta.js`）确定性补齐与同步指南

> 本文档供项目维护者与未来的 AI 协作使用。目标是在**严格零错配**的前提下，利用本地 Wwise 数据结构与 Chromaprint 声学指纹，为 `AudioAssets/Music0..31.pck` 持续补齐官方中文歌名、所属地区、专辑、作曲/编曲/乐队与网易云在线链接，并输出到 `data/genshin-music-meta.js`。

## 核心原则

1. **宁缺毋滥，严禁靠“时长接近”硬猜**：战斗多轨 stem 同长度、游戏内循环尾音与专辑版淡出时长差异极大，纯时长匹配一定会制造错配。只允许使用**程序引用链（100% 确定）**或**严格声学指纹（物理级验证）**建立映射。
2. **线上保持纯前端零依赖**：所有解包、转码、指纹提取与比对均在本机离线脚本（临时 scratch 目录）中执行，最终只提交静态产物 `data/genshin-music-meta.js`。
3. **临时大文件与密钥保密**：
   - `TextMapCHS.json`（约 50 MB）查完哈希后**必须当场删除**。
   - 不要在 `README.md` 或 `ACKNOWLEDGMENTS.md` 中提及配置表仓库名。
   - 不要把任何 `.pck` / `.wem` / `.ogg` / `.mp3` 或大型指纹缓存 JSON 提交到 Git。

---

## 环境与本地路径

| 项目 | 路径 / 说明 |
| :--- | :--- |
| 游戏音频根目录 | `<YuanShen>/YuanShen_Data/StreamingAssets/AudioAssets/` |
| 本体背景音乐包 | `Music0.pck` ～ `Music31.pck`（包含 `0xFFFF` Wwise Vorbis 与 `0x8311` PTADPCM） |
| 本体 SoundBank | `Banks0.pck` ～ `Banks31.pck`、`Minimum.pck` |
| 千星音乐包（高置信锚点） | `BeyondUGC/BeydMusic0.pck` ～ `BeydMusic7.pck`（全部 `0x8311`） |
| 千音雅集音乐包 | `MusicGame/MusicGame0.pck` ～ `MusicGame12.pck`（全部 `0x8311`） |
| 便携音频工具 | `D:\Software Green\chromaprint\fpcalc.exe`、`D:\Software Green\ffmpeg\bin\ffmpeg.exe` |
| 运行时 | Node.js（用于调用 `ww2ogg.js`、解码 PTADPCM、解析 `.pck` / `HIRC`、计算滑动 BER） |

---

## 外部数据源分层

1. **官方配置表与简体中文文本**：
   - `HomeWorldBgmExcelConfigData.json`（尘歌壶旋曜玉帛，直接映射 `StateGroup` → `wemId` → `TextMapCHS` 中文歌名）
   - `MusicGameBookSongExcelConfigData.json`（千音雅集曲目表，`MGIPFFGJGAE` 为官方中文歌名 hash）
   - `TextMap/TextMapCHS.json`（查完即删）
2. **官方 OST 元数据与制作人员**：
   - `https://music-api.amarea.cn`（`hoyomix-web` 后端）：
     - 专辑/曲目列表：含 `songId`、`name`（中英双语拼接）、`albumId`、`albumName`、`ncmId`（网易云 ID）、`maps`、`description`
     - 专辑制作人员：**注意接口是复数 `/credits/albums/:id`**（不是单数 `/credits/album/:id`），包含完整 `composer` / `arranger` / `orchestra`
3. **内部名称映射参考**：
   - `Escartem/AnimeWwise` 的 `hk4e.map`（`ESFM` v32），提供部分 `wemId → internalName`（如 `Music_Explore_...`、`Music_Combat_...`）
4. **网易云公开外链试听片段**（仅用于闭集声学指纹匹配）：
   - `https://music.163.com/song/media/outer/url?id=<ncmId>.mp3`
   - 支持 HTTP `Range: bytes=0-1100000`（仅拉取前 ~65 秒 MP3 用于提取指纹，提取完立即删除临时 MP3）

---

## 五阶段确定性补齐流水线

按优先级从高到低依次执行（高优先级已确认的字段不被低优先级覆盖）：

### 阶段 1：扫描本地 `.pck` 并构建基线 + 提取本地 Chromaprint 指纹
- 扫描 `Music0..31.pck` 所有唯一 `.wem`，解析 `fmt `（必须读 `Math.min(1024, size)` 字节，防 `cue ` / `LIST` 块偏移超 128B）和 `data` 时长。
- 提取前 60 秒 **Chromaprint 原始 32-bit 子指纹**（`-length 60 -raw -json`），缓存为 `local_music_fp.json`：
  - `0xFFFF` Wwise Vorbis：通过仓库自带 `ww2ogg.js` + `data/ww2ogg-codebooks.js` 在内存中无损转为标准 Ogg Vorbis，通过 stdin 喂给 `fpcalc.exe`。
  - `0x8311` PTADPCM：解码前 60 秒为 16-bit LE mono PCM 喂给 `fpcalc.exe -format s16le -rate <sr> -channels 1 -length 60 -raw -json -`。
- **关键避坑**：`PTADPCM` 的 `fmt.blockAlign`（通常 `72`）是**双声道总字节数**！单声道帧长必须是 `frameSize = Math.floor(fmt.align / fmt.ch)`（即 `36` 字节），步长才是 `frameSize * ch`。切勿漏除 `ch`（否则相当于 2 倍速跳帧，指纹完全失真！）。

### 阶段 2：尘歌壶旋曜玉帛（100% 程序引用链）
- 从 `Banks31.pck` 的核心 Bank（如 `4212704209`）解析 `AkDecisionTree`：
  - `HomeWorldBgmExcelConfigData.json` → `State` 决策树 → `wemId` → `TextMapCHS` 中文歌名 → `hoyomix-web` 中文前缀精确匹配（去除结尾英文部分和标点）。
- **校准验证**：用地区字段做交叉校验（如蒙德曲目应对应 `winery`/`mengde`/`mondstadt`，而非稻妻/须弥），确认 `treeBase` 偏移准确无误后再批量写入。

### 阶段 3：千星 `BeydMusic` ↔ 本体音频互比（100% 物理级）
- 仓库 `data/meta.js`（`window.BEYD_META`）包含经过完整核验的千星音乐元数据（中文歌名、分类、专辑、网易云 `songId`、作曲/编曲/乐队）。
- 对 `BeyondUGC/BeydMusic0..7.pck` 同样提取前 60 秒 Chromaprint 指纹。
- 在 `BeydMusic` 与本体 `local_music_fp.json` 之间做滑动窗口 **BER（位错误率）** 互比：
  - 严格参数：`maxShift = 60`（±7.5s）、**`overlap >= 200`（≥25s 有效重叠）**、**`ber <= 0.20`**、**`margin = secondBer - top1Ber >= 0.08`**。
  - **禁止不设 `overlap` 下限**：极短静音/氛围 `.wem`（只有 20～40 帧）会拉低 BER 产生假阳性。
- 每次改动解码或阈值后，**必须**先用已有同 `songId` 的已知曲目对照集做 sanity check（真命中 `BER` 通常在 `0.0007～0.12`，冲突数必须为 `0`）。

### 阶段 4：核心音乐 Bank `MusicSwitchCntr` 聚类（补齐地区与分类）
- 扫描 `Banks0..31.pck` 中 `MusicSwitchCntr`（HIRC type `12`）与 `MusicSegment`（type `10`）最集中的核心音乐 Bank（历史版本为 `Banks15:2087051407`、`Banks1:207114398`、`Banks31:4212704209`、`Banks30:4029113052`，并集覆盖 92%+ 曲目）。
- 沿 `MusicSwitchCntr → Playlist/Segment → Track → wemId` 建立容器归属关系。
- 仅对**纯度 ≥90% 且已标注样本数 ≥2** 的容器，向同一容器内原本为 `其他地区` 或 `未归类` 的曲目传播 `region` / `category`。

### 阶段 5：闭集声学指纹（剩余本体 `.wem` ↔ `hoyomix-web` 官方 OST）
- 过滤掉 `data/genshin-music-meta.js` 中已匹配的 `songId`，对剩余带 `ncmId` 的官方 OST：
  - 使用 `curl.exe -sL -r 0-1100000` 拉取前 ~65 秒 MP3 到临时文件，调用 `fpcalc.exe -length 60 -raw -json` 提取指纹后**立即删除临时 MP3**，指纹缓存到 `hoyomix_ncm_fp.json`（支持断点续传）。
- 仅针对**尚未拥有 `songId` 的本地本体 `.wem`**（且指纹长度 `>= 180`）做闭集滑动窗口 BER 互比：
  - 黄金分级阈值（滑动偏移建议先扫 `maxShift = 60`，再对剩余未匹配项扩宽至 **`maxShift = 220`（±27s）**，`overlap >= 180`）：
    - **超低 BER 铁证**：`ber <= 0.18` **免除 `margin` 限制**（游戏内同曲常同时存在无鼓点/循环/前奏双版本，两者 BER 均低至 `0.002～0.12`，会互相把 `margin` 压成 `0.00x` 而导致误杀）；部分游戏内前奏比专辑多出 `8～24s` 的曲目（如《安宁的天光》`shift = -67`、`music_deadzone_*` `shift = -103`）只有扩宽 `maxShift` 才能捞回；
    - **中低 BER 高区分度**：`0.18 < ber <= 0.30 && margin >= 0.10`（部分真命中因混响/动态编排略高于 `0.20`，但 `margin >= 0.10` 在闭集中几乎零误报；`> 0.30` 开始出现双版本竞争，禁止合入）。
  - 去重规则：同时按 `mainWemId` 和 `ncmId` 做 1-to-1 最佳匹配（冲突时保留 BER 最低者）。
- 从 `hoyomix_credits.json` 补齐 `composer`、`arranger`、`orchestra`，并按统一中文清洗规则处理（去除英文拼音、`(HOYO-MiX)` 等后缀，外国乐团映射标准中文译名，多条用 ` / ` 分隔）。
- 从 `hoyomix` 的 `maps` 字段及**单地区专属官方专辑**补填地区归属（仅在原 `region` 为 `其他地区` 或空时补填；跳过 `珍珠之歌*`、`闪耀的群星*`、`风与异乡人` 等跨地区合集以及 `限时地图`）：
  - **至冬**：`悯宥慈怜之垠`
  - **挪德卡莱**：`朔望凝待之庭`、`幽暮衬映之月`
  - **纳塔**：`竟夜有辉之燎`、`炽炎交逐之原`、`遥古喁望之阳`
  - **枫丹**：`金律永谐`、`白露澈明之泉`、`万流始源之海`
  - **须弥**：`啁哳流变之砂`、`智妙明论之林`
  - **稻妻**：`寂远无妄之国`、`佚落迁忘之岛`
  - **璃月**：`皎月云间之梦`、`沉玉沐芳`、`青灯玉砚`、`霄灯映明月`
  - **蒙德**：`风与牧歌之城`、`漩涡、落星与冰山`

### 阶段 6：分类校准（合并完 `description` / `maps` 后必跑）
- 声学指纹补齐 `description` 和 `maps` 后，必须重新校准 `category`，并严格校验**四大互斥不变量（0 违反）**：
  1. **重复音频**（未挂 `songId` 但与某首已匹配母曲满足 `overlap >= 200 && (ber <= 0.20 || (ber <= 0.25 && margin >= 0.08))`）→ 归入 **`重复音频`**，歌名追加 `（重复音频）` 并继承母曲专辑/地区/制作人员；
  2. **未命名曲目**（`!name || name.startsWith('未命名曲目')`）→ 必须归入 **`未归类`**（即使 `MusicSwitchCntr` 聚类给了地区或分类，也不得把未命名曲目放进 `探索音乐` 等大类）；
  3. **有名字但无专辑**（`!album.trim()`）→ 必须归入 **`无专辑`**；
  4. **有名字且有专辑** → 必须落在五大正式分类之一（`探索音乐`、`战斗音乐`、`秘境音乐`、`剧情与过场`、`其他音乐`），不得留在 `未归类` 或 `无专辑`。
- 统一标签体系：仅保留 10 个并列互斥大类：`探索音乐`、`战斗音乐`、`秘境音乐`、`剧情与过场`、`其他音乐`、`角色PV与演示`、`EP与单曲`、`重复音频`、`无专辑`、`未归类`（将千星带来的 `任务音乐` 归入 `剧情与过场`、`其他需求` 归入 `其他音乐`；`闪耀的群星*` 归入 `角色PV与演示`；`轻涟`/`经过`/`灼火之心`/`烬火`/`未行之路`/`飞彩镌流年`/`尘间星旅`/`回家的路`/`风的来信` 等独立 EP/周年单曲归入 `EP与单曲`）。
- 优先级：`description` 关键词（战斗/BOSS/首领/强敌/一~三阶段 → `战斗音乐`；秘境/副本/地宫/试炼 → `秘境音乐`；启动界面/自鸣音乐盒/活动/千星奇域/海灯节/七圣召唤 → `其他音乐`；角色演示/PV/过场动画/任务/章节/主题剧情 → `剧情与过场`；探索/背景音乐/昼夜 → `探索音乐`） → `maps` 非空 → `探索音乐` → `internalName` 关键词兜底（含 `weather` 归入 `探索音乐`，如龙脊雪山 `music_weather_SM_*`）。
- 歌名清洗：去除中文歌名后残留的外文副标题（如 `终天的闭幕曲 Caelestinum Finale Termini` → `终天的闭幕曲`），仅保留合理中英混排原名（如 `直面 Say My Name`）；**已绑定 `songId` 的曲目不得保留 `旋曜玉帛·其XXX` / `奇域旋律·XXX` / `internalName` 等占位名，必须替换为官方中文歌名**。

### 阶段 7：纯云端曲目（`cloudOnly`）与版本删曲保留策略
- 所有拥有网易云 `songId` 但未匹配到本地 `.wem` 的官方专辑曲目（如角色 PV/演示、独立 EP/单曲、已下线的限时地图曲目），统一以 `cloudOnly: true`、`wemId: "cloud_<ncmId>"`、`codec: "cloud"` 写入 `data/genshin-music-meta.js`。
- 前端 `genshin-bgm.js` 的 `getVisiblePool()` 自动按模式分流：
  - **本地模式**：自动隐藏 `cloudOnly: true`，只展示本地真实存在的曲目；
  - **云端模式**：展示所有带 `songId` 的曲目（含 `cloudOnly: true`），并在界面中将 `WEM ID` 优雅显示为 `仅云端`；任何大类在当前模式下计数为 0 时自动隐藏。
- **未来版本删曲规范**：当原神新版本移除了某些旧 `.wem` 时，**严禁直接删除已有 `songId` 的旧记录**；必须将其保留并转为 `cloudOnly: true`（`wemId: "cloud_<ncmId>"`、`codec: "cloud"`、`internalName: ""`），确保云端曲库只增不减。

---

## 地区筛选列表维护

- `genshin-bgm.js` 中的 `REGION_ORDER` 定义了地区筛选展示顺序：
  ```js
  const REGION_ORDER = ['蒙德', '璃月', '稻妻', '须弥', '枫丹', '纳塔', '挪德卡莱', '至冬', '其他地区'];
  ```
- 未来若游戏开放新国度/大区，同步更新 `REGION_ORDER` 以及 `maps` / `internalName` 地区识别规则即可。

---

## 交付前校验清单

1. 确认临时 `TextMapCHS.json`、临时 `.mp3` 等大文件已全部删除。
2. 抽检至少 10 条新命中的曲目（核对 `name`、`album`、`internalName`、`region`、`songId` 是否逻辑一致）。
3. 运行语法校验：
   ```bash
   node --check data/genshin-music-meta.js && node --check genshin-bgm.js && node --check app.js && node --check mashup.js && node --check sfx.js
   ```
4. 检查 `git status`，确保仅提交目标代码与 `data/genshin-music-meta.js`（以及必要的文档更新），不含任何本地缓存或音频文件。
