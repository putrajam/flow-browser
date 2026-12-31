# Changelog

## 3.13.1 (2026-12-31)

- Fixed: Flow could fail to open with error 0x8007139F after a Performance setting was changed and Flow was restarted, because the previous web engine was still running. Flow now stops that engine and opens.
- Two tabs in split screen are joined into one shape in the tab bar, and stay side by side.

## 3.13.0 (2026-12-31)

- Open a tab with the logins of another Flow profile: right-click a tab and choose the account. Every site in that tab uses that profile's logins. Profiles with a lock are not offered. History, bookmarks and extensions stay those of the current profile.
- Split screen is also in the main menu.
- MCP: 13 tools. AI apps can wait for a page, read part of it, run several steps in one call, scroll inside a box, click a point, and choose a profile. Element numbers stay the same while the page changes, clicks report what really happened, and error messages say what to do. Restart your AI app to get the new tools.
- The pictures on the AI button and AI choices show again. Flow gets them from the AI sites themselves.
- `AGENTS.md` and `docs/` explain the code to AI agents and contributors.

## 3.12.0 (2026-12-31)

- Split screen has a toolbar button. Click it to put a new tab beside the current page, click again to end it. The button can be hidden in Settings.
- Auto-hiding side tabs open and close with a smooth animation, and the icons stay in place.
- The placeholder shown while a new tab loads matches your new tab page: layout, clock, shortcuts, icon size and background.
- Settings, Performance: a memory gauge with the share used by Flow and by the web engine, and the number of sleeping and unloaded tabs.
- New option to reduce SSD writes: the site cache stays in memory and is gone when Flow closes. Off by default.
- Hardware acceleration can be turned off. The memory limit has a 512 MB choice.

## 3.11.0 (2026-12-30)

- Each profile has its own taskbar button, with the profile picture on the icon.
- The main menu has square buttons and a Bookmarks button.
- Use up to three separate logins of the same site in one profile, each in its own tab. Right-click a tab, or use the site panel. The profile button shows a differently coloured icon for each open login. Numbered tabs keep their own cookies, also after restarting. Extensions run only in the main login.

## 3.10.0 (2026-12-30)

- Tabs sleep after 5 minutes instead of 30 (1 minute in Saver mode). When the window is minimized, the tab you last looked at sleeps too; this can be turned off.
- Tabs that play sound, are sending data, or belong to a site you allowed to send notifications or use the camera or microphone keep running.
- Site icons are taken from the page itself and stored on your computer. Flow no longer asks Google for them. Clearing history removes them.
- Paste and go: right-click the address bar, or press Ctrl+Shift+V in it.
- Ctrl+Enter turns one word into www.word.com.
- Close tabs to the left.

## 3.9.1 (2026-12-30)

- Reading mode on Wikipedia now shows the article itself, not the list of languages.
- The ad blocking lists use less memory.

## 3.9.0 (2026-12-30)

- Right-clicking a toolbar button opens a menu instead of hiding it right away.
- Right-click an extension icon to open it, restart it, turn it off, or take it off the toolbar.
- Turning off an extension no longer deletes its data.
- The new tab page is lighter: it uses far less processor time while idle.

## Earlier versions

Flow was called Pufutara Browser before 3.4.0. Versions before 3.9.0 were released before this repository was public.
