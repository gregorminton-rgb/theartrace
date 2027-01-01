# Grand Art Tour 1925

**A free, playable browser strategy game about art trading, auctions and building a trading empire in 1925.**

> **Public Alpha:** Grand Art Tour 1925 is still in development. Features, balancing and visuals may change. Feedback and bug reports are very welcome.

### 🎮 [Play the free browser alpha](https://gregorminton-rgb.github.io/theartrace/)

**No download. No account.** Play in your browser on desktop or mobile. You can also install it as a Progressive Web App (PWA).

[Play now](https://gregorminton-rgb.github.io/theartrace/) · [Report a bug or share feedback](https://github.com/gregorminton-rgb/theartrace/issues/new/choose) · [Source code](https://github.com/gregorminton-rgb/theartrace)

## What is Grand Art Tour 1925?

Start as an art trader in 1925. Buy paintings, watch market prices, travel between cities, bid at auctions and grow your business — while keeping an eye on rivals, forgeries and the bank.

### What can you do?

- **Trade art:** find opportunities across a collection of 105 artworks by 35 artists.
- **Visit auctions:** bid for works and build your reputation.
- **Travel and trade:** explore European and international trading cities.
- **Develop production:** operate plantations and colonies to supply raw goods.
- **Manage risk:** balance your finances and avoid costly forgeries.

This is a work-in-progress indie project, not a finished commercial release.

## Help shape the game

**Have 5–10 minutes?** [Try the alpha](https://gregorminton-rgb.github.io/theartrace/) and tell me what feels fun, confusing or broken.

- [🐞 Report a bug](https://github.com/gregorminton-rgb/theartrace/issues/new?template=bug-report.md)
- [💬 Share gameplay feedback](https://github.com/gregorminton-rgb/theartrace/issues/new?template=alpha-feedback.md)
- [💡 Suggest a feature](https://github.com/gregorminton-rgb/theartrace/issues/new?template=feature-request.md)

Useful details include your browser/device, what you tried to do, what happened, and (if possible) a screenshot. Please don't post personal information.

## Play offline / install as an app

The game is a Progressive Web App (PWA). After your first visit, core files are cached. Music and additional images are cached as they are used.

- **Chrome / Edge on desktop:** use the install icon in the address bar, when available.
- **Chrome on Android:** browser menu → **Install app** / **Add to Home screen**.
- **Safari on iOS:** Share → **Add to Home Screen**.

Offline support depends on what your device has already cached.

## For developers

Grand Art Tour 1925 uses **plain HTML, CSS and JavaScript**, without a build step or backend.

### Run locally

Serve the repository over HTTP; opening `index.html` with `file://` won't load the bundled data correctly.

```bash
python -m http.server 8080
# Open http://localhost:8080/
```

On Windows, `serve.cmd` starts the local server.

### Project layout

| File / folder | Purpose |
| --- | --- |
| `index.html` | Screens, HUD, dock and script tags |
| `styles.css` | Visual theme |
| `data.js` | Game data (cities, painters, works, economy config) |
| `cities-extra.js`, `works-extra.js` | Additional cities, painters and works |
| `images.js`, `artwork-images.js` | Generated image manifests |
| `engine.js` | Pure logic: prices, markets, travel, bank, studio |
| `app-*.js` | Game screens and flow |
| `map.js`, `world-geo.js` | Canvas world map |
| `vendor/pixi.min.js` | PixiJS 7.4.3 (MIT) |
| `images/`, `music/` | Artwork, city pictures and soundtrack |
| `tools/` | Development checks and import scripts |

After changing game files, bump `CACHE_VERSION` in `sw.js` and the `?v=` value in `index.html` so players receive updates.

## Contributing

The `main` branch is protected. Contributions are welcome via pull requests:

1. Fork the repo or create a branch if you have write access.
2. Make changes, and run `tools/cfgcheck.ps1` if you touched scripts, assets or the service worker.
3. Open a pull request describing what you changed and why.

For image and music licensing details, read [ASSETS.md](ASSETS.md).

## Credits and licensing

- Rendering: [PixiJS](https://pixijs.com/) 7.4.3, MIT.
- Code: MIT — see [LICENSE](LICENSE).
- Images and music: separate CC BY 4.0 terms and attribution — see [ASSETS.md](ASSETS.md).

---

*Made by [gregorminton-rgb](https://github.com/gregorminton-rgb). Play it, break it, and help make the next alpha better.*
