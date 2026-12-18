# 修复 huige233/huige233 个人主页

## 第 20 行的全年日历

`metrics.plugin.isocalendar.fullyear.svg/` 末尾多了 `/`，原来的 `/blob/main/` 还会指向文件展示页。全年日历由 `lowlighter/metrics` 写到 `main`，将第 20 行替换为下面的原始文件地址。

```html
<img width="50%" align="right" alt="全年贡献日历" src="https://raw.githubusercontent.com/huige233/huige233/main/metrics.plugin.isocalendar.fullyear.svg" />
```

## 第 40–44 行的贡献动画

深色 `srcset` 和兜底 `src` 中嵌入了 `[github-snake.svg](...)` 形式的 Markdown 链接。浏览器会把这些字符当作属性值的一部分。浅色 `srcset` 也使用了 `/blob/output/` 文件展示页。三个属性都应直接填 `raw.githubusercontent.com` 的 SVG 地址。

### 保留原来的蛇图

继续使用 `Platane/snk/svg-only@v3` 时，只需把第 40–44 行替换为以下内容。

```html
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/huige233/huige233/output/github-contribution-grid-snake-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/huige233/huige233/output/github-contribution-grid-snake.svg">
  <img alt="GitHub 贡献蛇" src="https://raw.githubusercontent.com/huige233/huige233/output/github-contribution-grid-snake.svg">
</picture>
```

### 切换到肥鱼和 Claude 娘

先部署下方工作流，确认 `output` 分支根目录已有 `whale-light.svg` 和 `whale-dark.svg`，再用以下内容替换第 40–44 行。发布时 `dist/` 是构建目录，图片 URL 里不含 `dist/`。

```html
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/huige233/huige233/output/whale-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/huige233/huige233/output/whale-light.svg">
  <img alt="肥鱼和 Claude 娘吃掉 GitHub 贡献格" src="https://raw.githubusercontent.com/huige233/huige233/output/whale-light.svg">
</picture>
```

## 替换 `.github/workflows/readme.yml`

以下完整工作流假定 `huige233/whale-contrib-feeder@main` 已可供该仓库调用。若发布到其他位置，请先调整 `uses`。沿用已有的 `METRICS_TOKEN` 密钥、`main` 推送触发器、每三小时一次的计划任务、`output` 发布步骤和全年日历配置。新增的手动触发器可用于首次生成。

```yaml
name: readme build
on:
  push:
    branches:
      - main
  schedule:
    - cron: '0 */3 * * *'
  workflow_dispatch:

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - name: Generate contribution feeder SVGs
        uses: huige233/whale-contrib-feeder@main
        with:
          github_user_name: ${{ github.repository_owner }}
          github_token: ${{ github.token }}
          character: whale
          outputs: |
            dist/whale-light.svg
            dist/whale-dark.svg?palette=github-dark&character=claude

      - name: Publish SVGs to the output branch
        uses: crazy-max/ghaction-github-pages@v3.1.0
        with:
          target_branch: output
          build_dir: dist
        env:
          GITHUB_TOKEN: ${{ secrets.METRICS_TOKEN }}

      - name: Full-year
        uses: lowlighter/metrics@latest
        with:
          token: ${{ secrets.METRICS_TOKEN }}
          user: huige233
          filename: metrics.plugin.isocalendar.fullyear.svg
          base: ""
          plugin_isocalendar: yes
          plugin_isocalendar_duration: full-year
```

如果两个主题都想使用肥鱼，删掉深色输出行末的 `&character=claude` 即可。切换后，原蛇图文件可能会随 `output` 分支更新而移除。
