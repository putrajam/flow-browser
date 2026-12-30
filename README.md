<p align="center"><img src="gambar/icon.png" width="112" alt="Flow Browser logo, a four-blade fan"></p>

<h1 align="center">Flow Browser</h1>

<p align="center">A small browser for Windows that does a lot. Written in Rust, with an installer under 1 MB.</p>

<p align="center">
  <a href="https://github.com/putrajam/flow-browser/releases/latest"><img src="https://img.shields.io/github/v/release/putrajam/flow-browser?color=0a0a0a&label=version" alt="Latest version"></a>
  <a href="https://github.com/putrajam/flow-browser/actions/workflows/build.yml"><img src="https://github.com/putrajam/flow-browser/actions/workflows/build.yml/badge.svg" alt="Build status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-0a0a0a" alt="MIT license"></a>
</p>

<p align="center">
  <a href="https://github.com/putrajam/flow-browser/releases/latest/download/Flow-Browser-Setup.exe"><b>Download for Windows 10 and 11</b></a>,
  visit the <a href="https://flowbrowser.web.app">website</a>, or read this in <a href="README.id.md">Bahasa Indonesia</a>
</p>

![Flow's new tab page](gambar/beranda.webp)

## What it does

**Tools for the page you are on.** `Alt+A` opens twelve of them, including page translation, reading mode, screenshots, split view, video download, QR codes, and links without trackers.

![A Wikipedia page with the tools panel open](gambar/alat.webp)

**Lets AI apps use the browser.** Flow has a built-in [MCP](https://modelcontextprotocol.io) server, so an AI app that supports MCP can open pages, read them, click, and type. It is off until you turn it on. The AI only gets tabs it opened itself, and password and card fields are refused.

**Locks.** Put a password on a profile or on a single site. Saved passwords live in a vault encrypted with AES-256-GCM; its master password is never written to disk.

**Tabs, your way.** Tabs on top or on the side, groups, split view, and a side panel. Idle tabs go to sleep, and you can set a memory limit.

![Tabs on the left side](gambar/samping.webp)

Also included:

- Ad and tracker blocking with EasyList and EasyPrivacy
- Chrome extensions, from the Web Store, a `.crx` file, or a folder, and user scripts
- Downloads over several connections, with pause and resume
- Wind tabs: private tabs that close themselves
- Encrypted DNS, with your own server if you like
- Profiles, a guest mode, and private windows
- Bookmark folders, with HTML import and export, and password import from CSV
- Menus and page translation in 22 languages. Languages other than Indonesian and English are machine translated, so corrections are welcome
- Shortcuts you can change

## Install

1. Download **Flow-Browser-Setup.exe** from the [latest release](https://github.com/putrajam/flow-browser/releases/latest).
2. Open it. It installs without administrator rights, then starts Flow.

Flow is not code-signed yet, so Windows may show a SmartScreen warning. Compare the file with the SHA-256 on the release page before you choose **More info**, then **Run anyway**:

```powershell
Get-FileHash .\Flow-Browser-Setup.exe
```

**Portable:** unzip **Flow-Portable.zip** and run `Flow.exe`. Your data stays in the `Data` folder next to it.

Flow needs 64-bit Windows and the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/), which Windows 11 already has.

## Shortcuts

| Keys | Action |
| --- | --- |
| `Alt+A` | Tools for this site |
| `Alt+T` | Translate the page, or show the original |
| `Ctrl+Shift+A` | Find a tab or a command |
| `Ctrl+Shift+K` | Wind tab |
| `Ctrl+Shift+N` | Private window |
| `Ctrl+Shift+D` | Split view |
| `Ctrl+Shift+E` | Reading mode |
| `Ctrl+Shift+S` | Screenshot |
| `Ctrl+Shift+L` | Lock now |
| `Ctrl+/` | All shortcuts, and where to change them |

## Privacy

Flow sends no usage data. Bookmarks, history, and passwords stay on your computer.

Flow does contact these services on its own:

| Service | When |
| --- | --- |
| putraazzamelfathin.pages.dev | Checks for updates, and downloads the language you choose |
| easylist.to | Refreshes the ad blocking lists |
| google.com | Fetches site icons for bookmarks, history, and suggestions, which sends the names of those sites to Google |
| Your search engine | Suggests searches while you type. You can turn this off |
| Google Translate | Only when you translate, with the text of the page |
| GitHub | Fetches yt-dlp the first time you download a video |

Web pages are drawn by Microsoft WebView2, which follows Microsoft's own privacy terms. The website counts visits and downloads as daily totals, without identifying anyone.

## Build

You need [Rust](https://rustup.rs) with the MSVC toolchain and the Visual Studio Build Tools (C++).

```powershell
cargo test
cargo build --release
```

The result is `target\release\Pufutara.exe`. Pufutara is Flow's old name. It stays in file and folder names so that updates and existing data keep working.

| Path | What it is |
| --- | --- |
| `src/` | The browser in Rust: windows, tabs, downloads, ad blocker, vault, MCP |
| `ui/` | The interface in plain HTML, CSS, and JavaScript, embedded into the exe |
| `bahasa/` | Translations |
| `alat/uji/` | Interface tests, run with Node.js, such as `node alat/uji/tab.js` |
| `installer.nsi` | The installer |

Comments in the code are in Indonesian.

## Not there yet

Code signing, website notifications that arrive while a site is closed, saving HLS streams without yt-dlp, and direct import from other browsers. Flow runs on Windows only.

## Help out

[Report a problem or suggest an idea](https://github.com/putrajam/flow-browser/issues/new/choose), or see [how to contribute](CONTRIBUTING.md). Security problems go through a [private report](SECURITY.md).

[MIT license](LICENSE). The Inter and Caveat fonts use the SIL Open Font License; their texts are in `ui/assets/fonts/`.
