import {NativeModules} from 'react-native';
import {PluginManager, type Point} from 'sn-plugin-lib';

/** One stroke as x0, y0, x1, y1, ... */
export type FlatStroke = number[];

export interface Recognition {
  latex: string;
  tokens: number;
  /** False if the output was cut off at the token limit. */
  complete: boolean;
  encodeMs: number;
  decodeMs: number;
}

export interface Memory {
  processMb: number;
  processPeakMb: number;
  freeMb: number;
  totalMb: number;
  low: boolean;
}

export interface ModelStatus {
  ready: boolean;
  /** True if it is still in memory, so loading takes no time. */
  loaded: boolean;
  /** True if an optimized copy exists, which loads faster. */
  prepared: boolean;
  downloadedBytes: number;
  totalBytes: number;
}

interface NativeRecognizer {
  modelStatus(dir: string): Promise<ModelStatus>;
  downloadModel(dir: string): Promise<null>;
  load(dir: string): Promise<number>;
  prepare(dir: string): Promise<number>;
  recognize(strokes: FlatStroke[]): Promise<Recognition>;
  unload(): Promise<null>;
  memory(): Promise<Memory>;
  renderText(
    text: string,
    textSize: number,
    path: string,
  ): Promise<{width: number; height: number}>;
}

export function nativeRecognizer(): NativeRecognizer {
  const module = NativeModules.EquationRecognizer;
  if (!module) {
    throw new Error('The recognizer is missing from this plugin package.');
  }
  return module;
}

export async function modelDir(): Promise<string> {
  return `${await pluginDir()}/texteller`;
}

/** The plugin's own folder needs no file permission. */
export async function pluginDir(): Promise<string> {
  const dir = await PluginManager.getPluginDirPath();
  if (!dir) {
    throw new Error('The plugin folder is not available.');
  }
  return dir.replace(/\/+$/, '');
}

export function flatten(strokes: Point[][]): FlatStroke[] {
  return strokes.map(stroke => stroke.flatMap(({x, y}) => [x, y]));
}
