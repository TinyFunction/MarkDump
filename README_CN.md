# MarkDump

![logo](./images/icon.png)

[English](./README.md) | [中文](./README_CN.md)

**MarkDump** 是一款方便实用的 VS Code 插件，用于自动检测 Markdown 文档中的图片链接，下载图片并存储在文档目录下的 `img` 文件夹中，同时按顺序编号重命名，并将文档中的图片链接替换为本地路径。

## 功能特色
- 自动检测 Markdown 文档中的图片链接（支持 HTTP/HTTPS 链接）。
- 复用 VS Code 的 `markdown.copyFiles.destination` 规则，默认下载到文档旁的 `img` 文件夹。
- 图片文件按 `01.png`, `02.png`, `03.png` 的顺序编号命名。
- 自动替换 Markdown 文档中的图片链接为本地路径。

---

## 安装
1. 打开 VS Code。
2. 前往扩展市场，搜索 **MarkDump**，点击安装。
3. 安装完成后，即可在 Markdown 文件中使用该插件。

---

## 使用方法

### 前提条件
- 确保你的项目中已经打开了一个文件夹（即工作区）。
- 当前 Markdown 文件已保存到磁盘。

### 操作步骤
1. 打开一个 Markdown 文件。
2. 确保文件中包含图片链接，例如：
   ```markdown
   ![Example Image](https://example.com/image1.png)
   ![Another Image](https://example.com/image2.jpg)
   ```
3. 按下 `Ctrl+Shift+P`（Windows/Linux）或 `Cmd+Shift+P`（macOS），打开命令面板。
4. 输入并选择 `MarkDump: Download Images and Update Links`。
5. 插件将自动执行以下操作：
   - 下载图片到文件目录下的 `img` 文件夹中。
   - 按顺序重命名图片，例如：`img/01.png`, `img/02.jpg`。
   - 替换 Markdown 文档中的图片链接为本地路径，例如：
     ```markdown
     ![Example Image](img/01.png)
     ![Another Image](img/02.jpg)
     ```
6. 保存文件，完成操作。

---

## 复用 VS Code 的图片保存规则

MarkDump 自动读取 `settings.json` 中的 `markdown.copyFiles.destination`。例如：

```json
{
  "markdown.copyFiles.destination": {
    "/docs/**/*.md": "/assets/${documentBaseName}/",
    "**/*.md": "./images/${fileName}"
  }
}
```

按顺序匹配 Markdown 文档路径，第一条命中的规则生效。使用默认序号命名时，`docs/guide.md` 的首张 PNG 保存为 `assets/guide/01.png`，文档中写入 `../assets/guide/01.png`。其他目录下的 `.md` 文件会使用各自旁边的 `images` 文件夹。

- 开头的 `/` 指向当前工作区文件夹，其他相对路径从文档目录算起。结尾的 `/` 自动补上 `${fileName}`。
- `${fileName}` 使用 `markdump.image.rename` 生成的序号或哈希文件名。可用 `${documentBaseName}-${unixTime}.${fileExtName}` 自定义名称，最终扩展名由图片内容决定。
- 匹配时直接使用规则。未匹配时使用 `markdump.download.defaultDir`，并由 `markdump.download.silent` 控制是否询问目录。

---

## 示例效果
### 原始 Markdown 文档
```markdown
![Example Image](https://example.com/image1.png)
![Another Image](https://example.com/image2.jpg)
```

### 操作后
- 文件目录：
  ```
  my-folder/
  ├── my-markdown-file.md
  ├── img/
      ├── 01.png
      ├── 02.jpg
  ```
- 修改后的 Markdown 文档：
  ```markdown
  ![Example Image](img/01.png)
  ![Another Image](img/02.jpg)
  ```

---

## 注意事项
1. 请在受信任的工作区中打开本地 Markdown 文件。图片目录须位于该工作区文件夹内，路径中请避免使用符号链接。遇到同名文件时，插件会另选文件名。
2. 插件仅下载公网 HTTP/HTTPS 图片，支持 PNG、JPEG、GIF、WebP、AVIF 和 BMP。每次最多处理 100 个不同的图片链接，每张图片上限为 10 MiB、20 秒和 5 次重定向。
3. 下载失败的链接会保留原文。链接替换可在编辑器中撤销，保存文档后生效。若下载期间文档发生变化，插件会停止替换，已写入的图片会保留。

---

## 开发者信息
如果你有任何问题或建议，欢迎在 [GitHub 项目主页](https://github.com/TinyFunction/MarkDump) 提交 Issue 或 Pull Request。

**MarkDump**，让 Markdown 图片处理更高效！🎉
