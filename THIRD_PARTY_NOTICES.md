# Third-party notices

Equation Solver is MIT licensed (see [LICENSE](LICENSE)). It uses these projects, which keep their own licenses.

| Project | Used for | License |
| --- | --- | --- |
| [TexTeller 3.0](https://github.com/OleehyO/TexTeller) by OleehyO and contributors | Recognition model, downloaded on first use | Apache-2.0 |
| [TexTeller 3.0, 8-bit ONNX](https://huggingface.co/nfa04/texteller-onnx-8bit) by nfa04 | 8-bit conversion of that model | Apache-2.0 |
| [ONNX Runtime](https://github.com/microsoft/onnxruntime) by Microsoft | Running the model | MIT |
| [Compute Engine](https://github.com/cortex-js/compute-engine) by Arno Gourdol | Reading LaTeX | MIT |
| [nerdamer](https://github.com/jiggzson/nerdamer) by Martin Donk and contributors | Solving | Apache-2.0 |
| [React Native](https://github.com/facebook/react-native) by Meta | App framework | MIT |
| [sn-plugin-lib and sn-plugin-template](https://docs.supernote.com) by Supernote (Ratta) | Plugin SDK and project template | MIT |

The model files are not part of the source code or the plugin package. An unchanged copy of them is in
the `texteller-3.0-8bit` release of this repository, with their license and notice.

The full license texts of everything inside the plugin package are in `THIRD_PARTY_LICENSES.txt`, next to the
package on the releases page.
