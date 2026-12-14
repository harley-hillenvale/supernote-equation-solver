# SumInk: handwritten equation solver for Supernote

Lasso a handwritten equation, tap **Solve**, and insert the answer into your note as pen strokes.

It's free, needs no account, and works without an internet connection after the first use. Your
handwriting is read on the Supernote and never leaves it. See [Privacy and security](#privacy-and-security).

| 1. Write and lasso | 2. Check the answer | 3. Insert it |
| --- | --- | --- |
| ![A handwritten equation, cos(x) = 1/2, in a note](docs/images/1-write.png) | ![The plugin shows the equation it read and both solutions](docs/images/2-solve.png) | ![The solutions are written below the equation in the same pen](docs/images/3-insert.png) |

## What it can solve

| | For example |
| --- | --- |
| Arithmetic | `12 × 7 − 3 =`, `3/4 + 5/6 =`, `√50 =` |
| Equations with one unknown | `2x + 5 = 13`, `x² + 3x = 10`, `\|x − 2\| = 3`, `sin(x) = 1/2` |
| Derivatives and integrals | `d/dx (x³ + 2x) =`, `∫ x² dx =`, with or without limits |
| Limits and sums | `lim sin(x)/x`, `Σ n` from 1 to 10 |

<a id="steps"></a>It can show and insert the **intermediate steps** for linear and quadratic equations,
products such as `(x − 2)(x + 3) = 0`, and integrals with limits. For anything else, or if the answer
follows directly, you only get the answer.

It can't solve inequalities, matrices, or equations with more than one unknown, such as
`y = 2x + 1`. Angles are in radians, and it only gives real solutions.

**Always check that your equation was read correctly before you trust the answer.** In a test of 40
equations in one person's handwriting, 38 were read correctly the first time.

## Requirements

* A Supernote that supports plugins. It has only been tested on a **Manta** with Chauvet 3.32.46. If
  you try it on a Nomad or another model, please
  [tell me how it went](https://github.com/harley-hillenvale/supernote-equation-solver/issues).
* Wi-Fi for a one-time download of 318 MB, and about 700 MB of free storage while it is set up. After
  that, the plugin takes about 350 MB.

## Install

1. Download `SumInk.snplg` from the
   [releases page](https://github.com/harley-hillenvale/supernote-equation-solver/releases).
2. Copy it to the `MyStyle` folder on your Supernote.
3. On the Supernote, open **Settings > Apps > Plugins > Add Plugin** and choose it.

To update, install the new version over the old one.

## Use

1. Write an equation, lasso it and tap **Solve**.
2. The first time, tap **Download** to get the model that reads handwriting.
3. Check the equation. If it was misread, correct it and tap **Solve again**. Corrections use LaTeX,
   for example `x^2` for x² and `\frac{1}{2}` for ½.
4. To see how the answer was found, tap **Show steps**. The button is only there if SumInk can
   [explain the answer](#steps).
5. Tap **Insert**, or **Insert with steps**. The answer goes after the equation or in
   free space close to it, in the pen and size you wrote with. Steps go below each other.

The first equation takes about 15 seconds. The next ones take about 6, as long as you use the plugin
again within 5 minutes.

### Tips

* Select one equation at a time.
* End a calculation with `=`, and the answer continues the line.
* Write **z with a bar**, and **l with a loop or a hook**. Otherwise they look like 2 and 1.
* **Undo doesn't work for inserted answers**, because Supernote doesn't offer it to plugins. The
  answer stays selected, so you can delete or move it right away. The eraser works too.

## Something wrong?

Please [open an issue](https://github.com/harley-hillenvale/supernote-equation-solver/issues) with
your Supernote model, what you wrote and what the plugin read. A screenshot helps, but issues are
public, so check that it shows nothing private.

## For developers

The plugin is a React Native app with a native Android module. [TexTeller](https://github.com/OleehyO/TexTeller)
turns the pen strokes into LaTeX, and [nerdamer](https://github.com/jiggzson/nerdamer) solves it.

Building needs Node 18+, JDK 17+, and Android SDK 35 with Build-Tools 35.0.0 and NDK 27.1.12297006.
`JAVA_HOME` and `ANDROID_HOME` must be set.

```powershell
npm ci
npm run typecheck
npm test
npm run build:plugin
```

The package is written to `build/outputs/SumInk.snplg`.

* Keep `react-native` at 0.79.2, the version of Supernote's plugin host.
* Keep `onnxruntime-android` at 1.28.0. Later versions include telemetry.
* If you publish your own version, change `pluginID` in `PluginConfig.json`, so that it doesn't
  replace this one.
* `MathRecognizerTest` runs the recognition on an Android device or emulator. See the comment in that
  file for where to put the samples and the model.

## License

[MIT](LICENSE): use, change and share it freely, as long as you keep the copyright notice. See also
the [third-party notices](THIRD_PARTY_NOTICES.md).

This is an independent project, not made or endorsed by Supernote.

## Privacy and security

**Your handwriting and notes never leave your Supernote through this plugin.** Reading and solving
both happen on the device.

* **Nothing is collected.** There is no account, no tracking and no advertising.
* **Nothing is uploaded.** The plugin only goes online to download the recognition model, once, from
  this repository or, if that fails, from Hugging Face. Like any website, they can see your IP
  address when you download it. After that, the plugin works with Wi-Fi turned off.
* **The download is checked.** The plugin only uses the model if it is exactly the expected file.
* **Your notes are only used when you ask.** The plugin reads what you lassoed when you tap
  **Solve**. When you tap **Insert**, it also looks at where there is writing on that page, to find
  free space for the answer.

The plugin asks for these permissions:

| Permission | Why |
| --- | --- |
| Read files | To read the handwriting you select and find free space on the page |
| Write files | To write the answer into your note |
| Internet | To download the model |

Answers become part of your note. If you sync or share the note, they go with it, as anything else
you write does.

The source code is public, so anyone can check all of this.
