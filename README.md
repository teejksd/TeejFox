# TeejFox 3.0

TeejFox is a Windows x64 video library, player and unofficial SweetFox desktop client. Close any running TeejFox window before installing. The installer is unsigned. Windows may show a publisher warning. The app has no affiliation with SweetFox or Discord.

## Getting started

- Open **Discover** to browse live listings, search, save a title with the plus button, or choose **Surprise me**. Select **Details** for cast, rating, episode selection, trailers and PNG card export. Card export saves to your computer. It does not post anything.
- Choose **Library** to add your own videos. **Try sample** plays a short original film when the library is empty.
- Open **Settings** with Ctrl + comma. The startup animation can be skipped or disabled. Choose a background and accent, change shortcut keys, or set a sleep timer to pause playback.
- **Cinema** (Ctrl + M) hides the window bar during playback. Move the pointer to reveal it. The Library player supports double-click fullscreen.
- Creating or switching a profile restarts the app. Profiles separate the local library, site session, watchlist, history and preferences. They are not password-protected. Wrapped shows annual viewing time and top titles starting with this version. Times are estimates based on observed playback.

## Watch Together

Both people need TeejFox on the same local network. Each plays their own copy of the video. No video is sent between devices.

1. In **Settings → Watch Together**, one person selects **Create room** and shares the invite privately with a trusted friend.
2. The friend selects **Join with code**, pastes the invite and sends the reply code back. The host pastes the reply. Codes expire in five minutes. They contain connection information, so keep them private.
3. After connecting, the profile name is shared. Choose **Share playback** to share the current title and position. The guest can open a matching SweetFox title or start a matching local video, then follow the host. Compatible players sync pause, play and seeking.
4. **Send watchlist** shares up to 50 titles. The recipient can choose to import them. Disconnect to end the session.

This uses a direct WebRTC data channel without a relay. Network isolation and firewall rules may prevent pairing. Discord privacy and Watch Together sharing are separate settings.

## Discover and streaming

The app reads movie and series listings displayed by SweetFox. The catalog is partial and grows through searches. Queries go to SweetFox. Listings and search matches are cached locally. Posters load from TMDB. Recommendations use watch history and saved titles. Hover previews are opt-in and may contact YouTube. Trailer availability and embedding permissions vary. Explicit trailer actions open the browser.

**Watch now** uses the site's embedded provider. Theater hides page text, comments and recommendations. Use **Episodes & sources** for source and episode controls, then **Theater** to return. Playback, resume, presence, intro skipping, countdowns and synchronization depend on what the provider exposes. Choose **Try another source** if playback stalls. TeejFox does not extract the site's streams.

For TV shows, set the intro end time in seconds in Settings during playback. Enable the next-episode countdown if desired. Providers may have separate autoplay rules. Episode alerts check one watchlisted series every five minutes while running. The first check records a baseline. An increase in the listed episode count triggers an alert and may include upcoming episodes.


## Library

Choose Library for the independent player. On an empty library choose Try sample to play Afterglow, an original silent 15-second sunset animation. Add files from disk or add a direct HTTPS media link you have permission to play. Webpage links and DRM services are not supported in the independent player. HLS links should have an .m3u8 extension and require compatible codecs and server CORS support.

Use the edit button to adjust titles, poster URLs and episode information, add another source or attach a file. Filenames like My Series S02E04.webm are recognized. Give episodes the same series name to enable next episode. The intro control skips a configurable interval. Load external WebVTT captions using CC. Progress, history and favorites stay on this computer. Files are referenced in place. Imported URLs, including any query parameters, are stored in plain text in the local profile. Avoid links containing secrets. Removing an entry leaves the original file intact.

The Library player includes source retry, a cancellable next-episode countdown, intro markers, saved speed, volume and caption styling. Its optional ambient glow and audio gain depend on media access. Gain defaults to 100% and uses compression and limiting on compatible sources.

## Discord

Open the Discord desktop client. In TeejFox press Ctrl + comma and switch Rich Presence on. The public Application ID 1586970790375591956 is preconfigured. A previously saved custom ID is preserved. Never enter a token or secret.

Enable Include library playback separately to share library titles and progress. Local paths and private media links are omitted. Full SweetFox sharing sends the title, episode if available, playback timestamps when playing, and a public watch link to Discord. Privacy mode sends generic activity only. Switch Rich Presence off to disconnect. Discord's own activity privacy settings also apply.

## Ad blocking

Block ads is on by default. Press Ctrl + comma to see blocked request counts or change the setting. Reload the site after switching, which can interrupt playback. If a player fails to load, try switching off the blocker and reloading. New windows are always denied.

Filtering runs locally. It blocks the site's ad loader, common ad hosts and plain domain rules from the bundled unmodified EasyList snapshot. It also hides known ad elements. It does not implement the full EasyList syntax, remove ads inside the video stream or guarantee complete coverage.

EasyList is distributed separately under its own [license](https://easylist.to/pages/licence.html). The original list, version and contributor links are in easylist.txt, from https://easylist.to/easylist/easylist.txt. To refresh the snapshot replace that file before building.

## Controls

- Ctrl + Space toggles playback.
- Ctrl + Left or Right seeks ten seconds.
- Ctrl + P toggles picture-in-picture for compatible videos.
- Ctrl + comma opens or closes settings. Escape closes settings.
- Minimize to tray is optional. Click the tray icon to restore, or right-click for playback and quit. Closing the window quits.
- Settings and the site session are stored in the local Electron profile. Accent colors apply to the desktop interface.

The app detects the site's watch routes and HTML video player. The title bar displays Sharing after Discord acknowledges an activity. Waiting for video means no active player was detected. Changes to the site, unsupported embedded players, DRM or unsupported codecs can prevent detection or playback. New windows, external navigation and downloads from the website are blocked. Some third-party login flows may be unavailable.

## Builds and updates

Use Node.js 24 with npm on Windows x64. Run `npm ci`, then `npm start`. Use `npm test` to compile and test the local player, storage, ad filtering and Discord protocol. Run `npx electron . --smoke` for embedded-player fixtures or `npx electron . --library-test --browse` for the live catalog layout check. The latter blocks third-party media. The tests write temporary profiles and diagnostic files in or next to the checkout. Use `npm run pack` to build a local installer.

Local builds with an empty feed.json do not contact an update server. The GitHub Actions workflow configures the release feed from the public repository name during packaging. For each release, update the version in package.json and package-lock.json, commit it, and push the corresponding v-prefixed tag. For example, version 3.0.0 uses tag v3.0.0. The workflow rejects mismatched versions and uploads the installer, block map and update metadata to GitHub Releases.

Install a GitHub release build once to receive later releases automatically. Enabled builds check at startup and every six hours. Downloaded updates install on quit. Protect the repository and release tags and configure Windows code signing before broad distribution.
