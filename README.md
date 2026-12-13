# Equation Solver for Supernote

Lasso handwritten math in a Supernote note, recognize it and solve it on the device.
See [the plan](ink_to_latex_equation_solver_mvp_plan.md).

**Status:** Milestone 1. The plugin tests whether the recognition model runs well enough on the
device. It does not solve equations yet.

Recognition runs on the Supernote. The only network use is a one-time download of the model
(318 MB) from Hugging Face.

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
3. In a note, lasso some handwriting, tap **Solve**, then **Run test**.

Keep `react-native` at 0.79.2 (the plugin host's version), and don't change `pluginID` in
`PluginConfig.json`, or the Supernote will treat it as a different plugin.

Keep `onnxruntime-android` at 1.28.0. Later versions include telemetry.

## Recognition test on an emulator

`MathRecognizerTest` reads a file of stroke samples on an Android device or emulator and writes the
LaTeX it recognized. See the comment in that file for where to put the samples and the model.

## License

[MIT](LICENSE): use, change and share it freely, as long as you keep the copyright notice. See also
the [third-party notices](THIRD_PARTY_NOTICES.md).
