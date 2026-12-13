# Equation Solver for Supernote

Lasso handwritten math in a Supernote note, recognize it and solve it on the device.
See [the plan](ink_to_latex_equation_solver_mvp_plan.md).

**Status:** Milestone 1. The plugin only shows what it reads from a selection.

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
3. In a note, lasso some handwriting and tap **Solve**.

Keep `react-native` at 0.79.2 (the plugin host's version), and don't change `pluginID` in
`PluginConfig.json`, or the Supernote will treat it as a different plugin.
