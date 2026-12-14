<p align="center">
  <img src="assets/icon.png" width="96" alt="TakeNote logo">
</p>

<h1 align="center">TakeNote</h1>

<p align="center">
  A modern Windows 11-style notepad with full Arabic/RTL and mixed Arabic-English text support.<br>
  Folders, grid/list views, images, a quick sketch pad and auto-saved sessions.
</p>

<p align="center">
  <a href="https://github.com/OMC13/take-note/releases/latest"><b>⬇ Download for Windows</b></a>
  &nbsp;·&nbsp;
  <a href="https://ba9chich.com/en/omarcherifx33">♥ Support the project</a>
</p>

![TakeNote](docs/screenshot-note.png)

## Why TakeNote?

The built-in Windows Notepad struggles with Arabic: the whole document has one direction, and mixing Arabic and English on the same line scrambles punctuation and word order. TakeNote fixes that and adds the organization features of a modern notes app.

## Features

**Writing**
- Per-paragraph automatic direction: each paragraph becomes RTL or LTR from its first letter, so Arabic and English lines live side by side correctly
- Force a paragraph RTL / LTR from the toolbar or with **Ctrl + Right Shift** / **Ctrl + Left Shift** (the standard Windows shortcuts)
- Font, weight (Thin → Black) and size; a built-in Arabic font (IBM Plex Sans Arabic) with 7 weights
- Bold, italic, underline, strikethrough, text color, highlight, headings, quotes
- Bulleted, numbered and checklist lists
- Find & replace, zoom, word / character count

**Notes**
- Insert images (button, paste or drag & drop)
- Quick sketch pad: pen with pressure, highlighter, eraser, colors, undo/redo, transparent / white / grid background — double-click a sketch to edit it again
- Library with **grid** or **list** view, search, sort, pinned notes and colors
- **Folders** (drag a note onto a folder to move it) and a recycle bin
- Choose your own notes folder in Settings — notes are plain `.tnote` files you can back up or sync

**Like Notepad, but better**
- Tabs, plus opening and saving plain `.txt` files (UTF-8 / UTF-16, CRLF / LF)
- Everything is saved automatically. Close the app and your tabs — even unsaved text files — come back exactly as you left them
- Light / dark theme with Mica, English and Arabic interface

![Library](docs/screenshot-library.png)

## Keyboard shortcuts

| Action | Shortcut |
| --- | --- |
| New note | Ctrl + N |
| New text file | Ctrl + Shift + N |
| Open file | Ctrl + O |
| Save / Save as | Ctrl + S / Ctrl + Shift + S |
| Close tab | Ctrl + W |
| Next / previous tab | Ctrl + Tab / Ctrl + Shift + Tab |
| Find / Replace | Ctrl + F / Ctrl + H |
| Right-to-left paragraph | Ctrl + Right Shift |
| Left-to-right paragraph | Ctrl + Left Shift |
| Checklist | Ctrl + Shift + 9 |
| Paste as plain text | Ctrl + Shift + V |
| Insert time/date | F5 |
| Zoom | Ctrl + + / Ctrl + − / Ctrl + 0 |

## Build from source

```bash
git clone https://github.com/OMC13/take-note.git
cd take-note
npm install
npm start          # run in development
npm run dist       # build installer + portable exe into dist/
```

Requires Node.js 20+. Releases are built automatically by GitHub Actions when a `v*` tag is pushed.

## Credits

Created by **Omar Chereef**. Icons: [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons) (MIT). Arabic font: [IBM Plex Sans Arabic](https://github.com/IBM/plex) (SIL OFL 1.1).

## License

[MIT](LICENSE)
