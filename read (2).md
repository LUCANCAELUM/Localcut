# LocalCut: Offline Video Editor for Android

LocalCut is a video editing app that runs entirely on your phone. Nothing is uploaded, there is no account, no watermark, and no subscription. Editing and export both use the phone's own GPU and hardware encoder.

**Stack:** Kotlin, Jetpack Compose, AndroidX Media3 (ExoPlayer, Effect, Transformer). Min Android 10 (API 29).

## Features

### Timeline
- Add up to 10 videos at once and join them into one movie
- Trim with a range slider
- Split at the playhead
- Duplicate and reorder clips
- Delete clips

### Speed
- 0.25x to 4x per clip
- Audio pitch is preserved

### Looks
- Noir, Sepia, Golden, Arctic, Teal & Orange, Vintage, Negative
- Animated looks: Rainbow Cycle, Beat Flash, RGB Glitch
- Manual brightness, contrast, saturation, and warmth
- Fade in / fade out

### Motion
- Beat Punch, Camera Shake, Drift Pan, Dolly Zoom-In, Breathe, Mirror
- 90-degree rotate

### Text and stickers
- Title or caption with color, size, position, and optional dark box
- Emoji stickers with position and size

### Audio
- Per-video volume (0 to 200%)
- Auto-cut silence (jump-cut mode)
- Background music track mixed with the original audio, with its own volume

### Frame and export
- Aspect presets: Original, 9:16, 1:1, 4:5, 16:9
- Fill (smart crop) or Fit (bars)
- Output at 480p, 720p, 1080p, or source resolution
- Saves to `Movies/LocalCut` in your gallery

### Live preview
The preview uses the same effect chain as the export, so what you see is what you get.

## How to build the APK with GitHub
1. Create a new GitHub repository.
2. Upload the **contents** of the zip, so the `.github` folder sits at the repo root.
3. Open **Actions → Build APK → Run workflow**. It also runs on every push.
4. When the run finishes, download the **LocalCut-apk** artifact, unzip it, and install `app-debug.apk`. Allow "install unknown apps" if asked.

## Project layout
```
.github/workflows/build-apk.yml   GitHub Actions build
app/src/main/java/com/localcut/app/
  MainActivity.kt   UI, preview, editing tabs
  Fx.kt             looks, motion, overlays, aspect/resolution effects
  Exporter.kt       on-device render and save to gallery
  Model.kt          project and clip data
```

## Known limits
- The first build was written without a compiler available. If the GitHub build fails, open the failed run, copy the error log, and fix or ask for a fix. Media3 APIs are the most likely cause.
- Not included: auto-captions, background removal, AI effects, and keyframe animation. These need ML models or a custom timeline engine.
- The debug APK is signed with a debug key. It is fine for personal use but not for Play Store release.
