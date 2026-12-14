import {NativeModules} from 'react-native';
import {PluginManager, type Point} from 'sn-plugin-lib';

/** One stroke as x0, y0, x1, y1, ... */
type FlatStroke = number[];

interface Recognition {
  latex: string;
  /** False if the output was cut off at the token limit. */
  complete: boolean;
}

interface ModelStatus {
  /** True if every file is there, but the model still has to be prepared. */
  downloaded: boolean;
  /** True if the model is ready to be loaded. */
  prepared: boolean;
  /** True if it is still in memory, so loading takes no time. */
  loaded: boolean;
  downloadedBytes: number;
  totalBytes: number;
}

interface NativeRecognizer {
  modelStatus(dir: string): Promise<ModelStatus>;
  downloadModel(dir: string): Promise<null>;
  prepare(dir: string): Promise<null>;
  deleteModel(dir: string): Promise<null>;
  load(dir: string): Promise<null>;
  recognize(strokes: FlatStroke[]): Promise<Recognition>;
  drawStrokes(
    strokes: FlatStroke[],
    width: number,
    height: number,
    lineWidth: number,
  ): Promise<string>;
}

export function nativeRecognizer(): NativeRecognizer {
  const module = NativeModules.EquationRecognizer;
  if (!module) {
    throw new Error('The recognizer is missing from this plugin package.');
  }
  return module;
}

/** The plugin's own folder needs no file permission. */
export async function modelDir(): Promise<string> {
  const dir = await PluginManager.getPluginDirPath();
  if (!dir) {
    throw new Error('The plugin folder is not available.');
  }
  return `${dir.replace(/\/+$/, '')}/texteller`;
}

export function flatten(strokes: Point[][]): FlatStroke[] {
  return strokes.map(stroke => stroke.flatMap(({x, y}) => [x, y]));
}

/**
 * Drops braces that only make the LaTeX harder to edit: {x^{2}}-9 becomes x^2-9. A
 * looped l is just an l.
 */
export function simplifyLatex(latex: string): string {
  return latex
    .replace(/\\ell(?![a-zA-Z])/g, 'l')
    .replace(/([\^_])\{([A-Za-z0-9])\}/g, '$1$2')
    .replace(/(^|[-+=(])\{([^{}]*)\}(?![\^_])/g, '$1$2')
    .trim();
}
