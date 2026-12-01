# Tutorial videos (Account → Tutorial videos)

The customer tutorial videos in `tutorials/videos/` are recordings of the real app (local build, sample
data, no real customer data) with on-screen captions, one per language: `<topic>-<ku|ar|en>.mp4` plus a
`.jpg` poster. The web deploy copies them to `videos/` on the website; the Android app plays them from
GitHub Pages, so they don't make the APK bigger.

Topics: `order` (how to order), `address` (add an address), `track` (follow the delivery and rate it),
`notify` (turn on notifications — an illustrated video, because phone permission dialogs can't be recorded).

## Re-recording after a design change

1. `npm run build && npx vite preview --port 4173`
2. Save the live product list once: `real-products.json` (array of rows from the `products` table).
3. App screens: `node rec.cjs <order|address|track> <ku|ar|en> <outDir> <publishableKey> real-products.json`
   then `./enc.sh <outDir>/frames-<topic>-<lang> <topic>-<lang>.mp4 <topic>-<lang>.jpg`
4. Notifications: put `notif.html`, the two Noto Kufi woff2 files from `dist/assets` (as `kufi-ar.woff2`,
   `kufi-lat.woff2`), `icon.png` and `home-<lang>.jpg` (first frame of the order video) in one folder,
   serve it on port 8765, then `node notifrec.cjs <lang> <outDir>` and `enc.sh` as above.

Captions are in `captions.cjs` (app screens) and `notif.html` (notifications).

## Staff videos and PDF guides
- Driver / admin videos: `node rec2.cjs <driver|admin-order|admin-cash|admin-product|admin-fees> <lang> <outDir> <key> real-products.json`
  then `enc.sh` as above. Captions are in `captions2.cjs`.
- PDF guides: run `rec2.cjs` again with `SHOTS=1` (saves one screenshot per step in `<outDir>/shots`), resize the
  shots to 420 px wide, then `node guide.cjs <shotsDir> <outDir>` → `guide-<driver|admin>-<lang>.pdf`.
  `guide.cjs` reads the Noto Kufi fonts from `notif/` (see above).
