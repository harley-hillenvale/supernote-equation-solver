# Equation Solver for Supernote

Lasso handwritten math in a Supernote note, recognize it and solve it on the device.
See [the plan](ink_to_latex_equation_solver_mvp_plan.md).

**Status:** first usable version, not released yet. Its main parts were tested on a Manta with
Chauvet 3.32.46.

It solves equations with one unknown, and works out arithmetic, derivatives, integrals, limits and
sums. Always check that the equation was read correctly before you trust the answer.

Your handwriting is read on the Supernote and never leaves it. The only network use is a one-time
download of the recognition model (318 MB) from Hugging Face.

## Use

1. Lasso one equation in a note and tap **Solve**.
2. The first time, tap **Download** to get the model.
3. Check the equation. If it was misread, correct it and tap **Solve again**. Write z with a bar and
   l with a loop or a hook, or they can be read as 2 and 1.
4. Tap **Insert** to write the answer into the note with your pen. Undo does not work for it, so it stays selected: delete or move it right away, or use the eraser later.

The first equation takes about 15 seconds. The next ones take about 6, as the model stays loaded
for 5 minutes.

## Build

Needs Node 18+, JDK 17+, and Android SDK 35 with Build-Tools 35.0.0 and NDK 27.1.12297006.
`JAVA_HOME` and `ANDROID_HOME` must be set.

```powershell
npm ci
npm run typecheck
npm test
npm run build:plugin
```

The package is written to `build/outputs/EquationSolver.snplg`.

## Install

1. Copy the `.snplg` file to the `MyStyle` folder on the Supernote.
2. Open Settings > Apps > Plugins > Add Plugin and choose it.

Keep `react-native` at 0.79.2 (the plugin host's version), and don't change `pluginID` in
`PluginConfig.json`, or the Supernote will treat it as a different plugin.

Keep `onnxruntime-android` at 1.28.0. Later versions include telemetry.

## Recognition test on an emulator

`MathRecognizerTest` reads a file of stroke samples on an Android device or emulator and writes the
LaTeX it recognized. See the comment in that file for where to put the samples and the model.

## License

[MIT](LICENSE): use, change and share it freely, as long as you keep the copyright notice. See also
the [third-party notices](THIRD_PARTY_NOTICES.md).
