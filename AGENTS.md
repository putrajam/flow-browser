# Flow Browser: guide for AI agents

Small Windows 10/11 browser. Rust (tao + wry + webview2-com) hosts Edge WebView2; the UI is plain HTML/JS embedded in the exe. No framework, no npm, no UI build step. One exe; installer must stay under 1,000,000 bytes.

**Read only this file first.** Then open what the table below points at. Everything in `docs/` is reference: grep it, don't read it whole.

- Where is X? `grep "ui/tools.js" docs/peta.md` lists every function in a file as `name:line`. Then read that range, not the file. `src/main.rs`, `ui/script.js`, and `ui/style.css` are long.
- Before touching an area: `grep -n -i "<file, function, or topic>" docs/jebakan.md` (known traps, and ideas already measured and rejected).
- If `CATATAN-PEMILIK.md` exists, you are on the owner's machine. Read it before a release, website work, or a design decision.

## How it fits together

```
Window (tao)
 ├─ shell: one WebView2 → ui/index.html (tab bar, toolbar, menus, settings pages)
 └─ tabs: one native WebView2 each, placed ON TOP of the shell
UI → Rust:  pufu.group.method(...) in ui/shim.js → App::call (instant) | App::later (waits for the engine) | thread + Ev::Reply
Rust → UI:  self.emit(win, "channel", data) → pufu.on.channel
Threads:    std::thread + proxy.send_event(Ev::…); all state lives in App on the main thread
```

One profile = one process and one data folder (`src/profiles.rs`). Page code, extensions, and user scripts are untrusted.

## Where to change what

| Task | Files | Test in `alat/uji/` |
|---|---|---|
| Setting | `defaults()` store.rs, `settingSections()` settings.js, `ROW_GLYPHS` | flow, performa |
| Toolbar button | index.html, `show…` in `defaults()`, `applyLook` look.js, `TOOLBAR_SWITCHES` panels.js | menu, tombol-alat |
| Three-dot menu | index.html `#menu-main`, `toggleToolbarMenu` panels.js | menu, akun-tab |
| Command or shortcut | `command()` tab.rs, `commandFromEvent` shortcuts.js, `COMMANDS` screens.js, `handleCommand` script.js (all four) | tab |
| Tabs, groups, session | script.js, tabs.js, `save_session` store.rs | tab, tab-banyak |
| Split screen, side panel | split.js | layar-terbagi, panel-samping |
| Side tabs | `applyLook` look.js, style.css, `sendLayout` shim.js | samping, tulang |
| Several logins, another account's logins | `openLogin` script.js, profiles.js, `borrow_login` main.rs, `create` tab.rs | login-ganda, akun-tab |
| New tab page | home.html, tegel.js; also `BONES` shim.js, `.tulang` CSS, kerangka.rs (they copy its shape) | flow, tulang |
| Address bar, suggestions, AI choices | script.js, suggest.js, address.js | saran, ikon-ai |
| Site icons | ikon.rs, `siteIcon`/`showIcon` suggest.js | ikon, ikon-ai |
| Internal page | `INTERNAL_PAGES` script.js, `PAGE_TITLES` + `pageRenderers` pages.js, `PAGE_WORDS` suggest.js | alamat-halaman |
| MCP server for AI apps | agen.rs (`tools()`), agen.js (`AGENT_TOOLS`) | agen, agen-lanjut |
| Downloads, video | cepat.rs, clip.rs, panels.js | unduhan, unduhan-cadangan |
| Ad blocker | adblock.rs, saringan.rs | bookmark |
| Extensions, user scripts | extensions.rs, scripts.rs, extensions.js | popup-ekstensi |
| Locks, focus mode | guard.rs, guard.js | kunci-profil, kunci-situs |
| Passwords | vault.rs, passwords.js, page.js | `cargo test` |
| Page translation | tools.js | terjemah |
| Update, startup | update.rs, main.rs, kerangka.rs | perbarui, muat-awal, buka-lagi |

More detail: `docs/arsitektur.md` (modules, data files, events, full RPC list), `docs/ui.md` (UI files, languages, motion rules), `docs/uji.md` (what each test covers).

## Rules that break things when ignored

1. A new floating panel goes into `FLOATING` in shim.js, a full-screen layer into `COVERING`, a dialog into `MODAL`. Otherwise the web page covers it.
2. UI files are plain scripts sharing one global scope: names must be unique across all of `ui/`.
3. COM objects only on the main thread. Never block it; use a thread and an `Ev`.
4. A new RPC needs its Rust branch and its name in `group(...)` in shim.js. While the profile is locked, only methods in `allowed()` (guard.rs) work; keep it that way.
5. Text from sites goes through `textContent`, never `innerHTML`.
6. JSON is saved only with `util::write_json`. Data from older versions must keep loading.
7. Every WebView2 on one data folder must use identical engine arguments (`engine_args`).
8. Floating panel boxes never fade, move, or resize; only their content does (`moveIn`).
9. Colors come from the CSS variables at the top of style.css. Use logical properties (`margin-inline-start`) for right-to-left languages.
10. Never collect cookies or passwords from other browsers. Never test microphone or audio recording.

## Text and languages

UI text and code comments are Indonesian; function names are English. For each new or changed UI string:

1. Write it in Indonesian in the code.
2. Add `original<TAB>English` to `bahasa/en.tsv`, with `${...}` as `{0}`, `{1}`. Remove lines for deleted strings.
3. Run `node alat/terjemahkan.mjs` before building. Don't edit the other `.tsv` files.

A dictionary string is replaced wherever that exact literal appears, so never use one as a key or id. Messages to AI apps (`agen.*`) are not translated.

## Build and test

```
cargo build                    # debug, needed after any change in src/, ui/, or bahasa/
node --check ui/<file>.js      # fast syntax check first
node alat/uji/<name>.js        # UI test on the debug exe with a temporary profile
cargo test                     # Rust tests, also checks the dictionary
node alat/peta.mjs             # refresh docs/peta.md after changing code
```

- Run the tests from the table row you changed, not all of them. At most two at a time; tests in the `TAMPIL` list (alat.js) need focus and run alone. Rerun a failure alone before believing it.
- Filter the output: `node alat/uji/tab.js | grep -v "^ok"`.
- "Access is denied" while building: a test exe is still running. Stop only processes under `target\`.

## Working style

- Smallest change that fully solves the task. Reuse what exists: `settingRow`, `settingButton`, `openPanel`, `openDialog`, `toast`, `makeAvatar`, `glyph`. No new dependency without asking.
- New behavior leaves one small test in `alat/uji/` or a Rust test, plus a line in `docs/uji.md`.
- Every extra toolbar button can be hidden. Buttons and menus stay black and white, without separator lines.
- Don't write performance numbers you didn't measure.
- Publishing updates every user automatically: never release, deploy, or push unless told to.
- Behavior changed? Update the matching line in `docs/`. A trap cost you time? Add one line to `docs/jebakan.md`. Keep this file short.
