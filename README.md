<h1 align="center">千星奇域背景音乐播放站</h1>

<table>
  <tr>
    <td width="136" align="center" valign="middle">
      <img src="./assets/logo.svg" width="112" height="112" alt="千星奇域背景音乐播放站 Logo">
    </td>
    <td valign="middle">
      <p>专为《原神》「千星奇域」打造的 <strong>背景音乐浏览、试听与裁剪拼接工具</strong>：无需解包、不占硬盘，打开网页即可畅听全部 <strong>207 首</strong>背景音乐。</p>
      <p>支持本地读取游戏音频包零写盘实时解码、云端一键试听，以及多片段独立调音调速的<strong>拼好歌工作台</strong>。</p>
    </td>
  </tr>
</table>

<p align="center">
  <a href="https://fengzhou0w0.github.io/miliastra-beydmusic-player/"><strong>👉 点击立即打开在线播放站</strong></a> |
  <a href="#本地播放">本地播放</a> |
  <a href="#拼好歌工作台">拼好歌工作台</a> |
  <a href="./ACKNOWLEDGMENTS.md">致谢名单</a>
</p>

<p align="center">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-GPLv3-blue.svg" alt="License: GPL v3" height="20"></a>
  <a href="https://fengzhou0w0.github.io/miliastra-beydmusic-player/"><img src="https://img.shields.io/badge/%E5%9C%A8%E7%BA%BF%E4%BD%93%E9%AA%8C-GitHub%20Pages-d9b56c.svg" alt="在线体验: GitHub Pages" height="20"></a>
  <img src="https://img.shields.io/badge/%E6%9B%B2%E5%BA%93%E6%94%B6%E5%BD%95-207%20%E9%A6%96-5eb8a6.svg" alt="曲库收录 207 首" height="20">
  <img src="https://img.shields.io/badge/%E7%BA%AF%E5%89%8D%E7%AB%AF-%E9%9B%B6%E4%BE%9D%E8%B5%96%E9%9B%B6%E6%9E%84%E5%BB%BA-4F46E5.svg" alt="纯前端 零依赖零构建" height="20">
</p>

> 打开即用，建议在电脑端使用新版 **Chrome** 或 **Edge** 访问；音频仅在浏览器内存内解码，零写盘、零上传。遵循 **GNU GPL v3.0** 协议开源。

---

## 本地播放

点击右上角 **「选择原神目录」**，选中电脑里的 `Genshin Impact Game` 文件夹（或者直接选它的下级 `YuanShen_Data` / `BeyondUGC`），允许浏览器读取权限后即可播放全部音频。音频只在浏览器内存里读取解码，**不会往硬盘写入任何文件，也不会上传**。

## 云端播放

手头没有安装原神？点击顶栏 **「切换云端播放」**，页面会自动切换为网易云红色主题，直接在线试听每首曲目的原曲音源。再点一次即可切回本地模式。

## 分类、搜索与筛选

- **分类标签**：支持在「全部音乐」「探索音乐」「战斗音乐」「任务音乐」「其他需求」「音乐收藏」之间一键切换。
- **实时搜索**：输入歌名、曲库 ID 或简码即可实时过滤，按回车直接跳到第一首并播放。
- **多维筛选**：点击 **「筛选」** 按钮，可按 **专辑、作曲、编曲、乐队** 自由组合筛选，并支持一键重置。

## 收藏与歌曲信息

点击每首歌左侧的 **☆** 即可收藏或取消收藏，收藏内容会在「音乐收藏」标签页中集中展示。右侧 **「歌曲信息」** 面板可以一键跳转网易云发布页，并查看和一键复制歌曲名称、曲库 ID、分类、时长、排序号、专辑、作曲、编曲、乐队、音频格式和音乐包文件名。

## 拼好歌工作台

专为需要剪辑、拼接背景音乐的奇匠设计（本地模式下可用）：

- 点击顶栏 **「拼好歌」**，右侧信息区会原地切换为翠绿色主题的拼好歌工作台（再点 **「返回主界面」** 即可回去）。
- 可通过标题栏下拉框新建、切换、删除多个拼好歌方案，并在输入框里直接改名。
- 点击左侧歌曲前的 **+** 即可把它添加为当前拼好歌的新片段，同一首歌可以重复添加。
- 每个片段都可以独立拖动滑条或输入时间来设定 **起止位置**、调节 **音量（0%～100%）** 与 **倍速（0.50×～2.00×，支持一键切换）**，并可调整顺序或随时删除。
- 点击片段或拼好歌的 **▶** 按钮即可通过下方播放器试听，试听时固定列表循环，点 **上一首 / 下一首** 可快速切换相邻片段或拼好歌，进度条可随意拖动。

## 播放控制与本地记忆

支持播放/暂停、停止、上一首/下一首、拖动进度条、调节音量与倍速（`0.50×`～`2.00×`），提供 **列表循环、乱序循环、单曲循环、播完停止** 四种模式。你的收藏、拼好歌方案、音量、倍速、播放模式以及上次选中的游戏目录都会自动保存在当前浏览器里；如果想清空重来，点右上角 **「使用教程 → 初始化网页」** 即可。

## 开源协议

本项目基于 **GNU General Public License v3.0 (GPL-3.0)** 开源，详见 [LICENSE](LICENSE)。

致谢信息见 [ACKNOWLEDGMENTS.md](ACKNOWLEDGMENTS.md)。
