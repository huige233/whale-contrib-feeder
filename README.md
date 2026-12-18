# whale-contrib-feeder

肥鱼和七位原创 AI 娘像贪吃蛇一样在 GitHub 贡献日历里游动，先吃浅绿，再吃深绿（level 1 → 2 → 3 → 4）。每一档吃完才进入下一档。角色用广度优先搜索（BFS）寻找当前档最近的绿格，沿行列逐格前进，绕开更深的绿格。只有在无路可绕时才会穿过深绿格，留到对应阶段再吃。每次转弯，角色都会朝向下一格，肥鱼摆尾吐出一串气泡，AI 娘则留下一串星光。被吃掉的瞬间，绿格会轻轻弹起、变暗。第二档及以上的格子会送出一碗饭，角色头顶的铁盆也会越摞越高。

**English** · A zero-dependency Node.js 20+ CLI and GitHub Action. Render a self-contained animated SVG from GitHub contributions or an offline calendar. The mascot clears one shade of green at a time, from light to dark (level 1 → 2 → 3 → 4). It uses four-way breadth-first search (BFS) to find the nearest tile in the current wave, avoiding darker tiles whenever possible. If it must cross a darker tile, it comes back to eat it in its own wave. The mascot turns to face each new direction and leaves a trail of bubbles or sparkles. Each tile pops when eaten. Run `npm run demo` for two SVGs and a standalone preview. Each output line can override the palette, character, speed and rice effects.

## 本地运行

在项目根目录使用 Node.js 20 或更高版本，无需安装依赖。`npm test` 运行离线测试。`npm run demo` 生成浅色肥鱼、深色 Claude 娘和 `dist/preview.html`，预览页展示同一角色的两套主题。

```sh
node src/cli.mjs --input fixtures/sample-calendar.json --out dist/whale.svg
node src/cli.mjs --input fixtures/sample-calendar.json --out dist/gemini.svg --theme dark --character gemini --speed fast --no-rice --preview-html dist/preview.html
node src/cli.mjs --help
```

`fixtures/sample-calendar.json` 是 53 周的合成数据。`--input` 也接受 GitHub GraphQL 原始响应，或含 `username`、`weeks[].contributionDays[]` 的日历对象。每天包含 `date`、`contributionCount` 和可选的 `contributionLevel`、`weekday`。缺少等级时，按 0、1–2、3–5、6–9、10 及以上五档着色。

读取真实贡献时，在环境中设置 `GITHUB_TOKEN`，再运行下面的命令。也支持 `--token`，但直接传值可能留在命令历史里。`--outputs` 可重复使用或传入多行文本。请给含 `&` 的参数加引号。

```sh
node src/cli.mjs --user huige233 --outputs "dist/whale-light.svg" --outputs "dist/whale-dark.svg?palette=github-dark&character=claude"
```

`--out` 指定单个输出路径。`--theme`、`--character`、`--speed` 和 `--no-rice` 设置默认值。`--preview-html` 根据第一个输出的角色、速度和米饭选项生成双主题预览。父目录会自动创建。

## 角色

| ID | 名称 | 识别特征 |
| --- | --- | --- |
| `whale` | 肥鱼 | 蓝色鲸尾和小水柱 |
| `claude` | Claude娘 | 橘发、太阳发夹 |
| `gpt` | GPT娘 | 薄荷色双丸子头 |
| `gemini` | Gemini娘 | 紫色双马尾、双星 |
| `kimi` | Kimi娘 | 深蓝长发、月牙 |
| `qwen` | Qwen娘 | 紫色双辫、蝴蝶结 |
| `grok` | Grok娘 | 黑色短发、闪电 |
| `glm` | GLM娘 | 青色头戴耳机 |

## GitHub Action

以下示例假定本项目已发布到 `huige233/whale-contrib-feeder` 的 `main` 分支。若发布位置不同，请替换 `uses`。在本项目中测试时，可先检出仓库，再用 `uses: ./` 和 `fixture_json: fixtures/sample-calendar.json` 离线生成。

```yaml
name: Contribution feeder
on:
  workflow_dispatch:
  schedule:
    - cron: "0 0 * * *"
permissions:
  contents: write
jobs:
  render:
    runs-on: ubuntu-latest
    steps:
      - uses: huige233/whale-contrib-feeder@main
        with:
          github_user_name: ${{ github.repository_owner }}
          character: whale
          speed: normal
          rice_mode: "true"
          outputs: |
            dist/whale-light.svg
            dist/whale-dark.svg?palette=github-dark&character=claude
      - uses: crazy-max/ghaction-github-pages@v3.1.0
        with:
          target_branch: output
          build_dir: dist
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

`github_user_name` 和 `outputs` 必填。`github_token` 默认使用 `${{ github.token }}`。`fixture_json` 指向工作目录内的本地文件，设置后跳过 API 请求。生成步骤只写文件，发布步骤将 `dist/` 里的文件放到 `output` 分支根目录。

### 每行输出参数

每行使用 `路径.svg?参数=值&参数=值`，行内选项优先于全局默认值。

| 参数 | 取值 | 默认值 |
| --- | --- | --- |
| `palette` | `light`、`github-light`、`dark`、`github-dark` | `light` |
| `character` | 上表中的任一 ID，忽略大小写 | `whale` |
| `speed` | `slow` 32 秒、`normal` 20 秒、`fast` 12 秒 | `normal` |
| `rice` | `true` 或 `false` | `true` |

标题栏统计整轮米饭数量，动画最多抽取 24 个米饭标记。首个活跃日获得一个铁盆，之后每累计 15 个活跃日增加一个，最多 8 个。关闭米饭仍保留铁盆。SVG 使用内联矢量图形和 CSS 动画，不加载外部资源，支持系统的减少动态效果设置。

个人主页的浅色与深色 `<picture>`、旧蛇图修复和完整工作流见 [huige233/huige233 修复指南](docs/huige233-readme-fix.md)。
