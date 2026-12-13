import {PluginCommAPI} from 'sn-plugin-lib';
import {formatAnswer} from './answer';
import {
  findSpots,
  insertAndMove,
  insertAsElement,
  insertAsStrokes,
  saveNote,
} from './insert';
import type {LassoCapture} from './lasso';
import {ensurePermission, FILE_WRITE} from './permissions';
import {
  flatten,
  modelDir,
  nativeRecognizer,
  type Recognition,
} from './recognizer';
import sample from './sampleEquation.json';

type Report = (line: string) => void;

export const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Solves the selection and writes the answer on the page in three ways, to compare them. */
export async function solveAndInsert(
  capture: LassoCapture,
  report: Report,
): Promise<void> {
  const recognizer = nativeRecognizer();
  await recognizer.load(await modelDir());
  const read = await recognizer.recognize(flatten(capture.strokes));
  report(`Read: ${read.latex} (${recognitionTime(read)})`);

  // Loaded here rather than at startup, to see how long that takes.
  let started = Date.now();
  const {solve} = require('./solver') as typeof import('./solver');
  const startMs = Date.now() - started;
  started = Date.now();
  let answer: string;
  try {
    answer = formatAnswer(solve(read.latex));
    report(`Answer: ${answer}`);
  } catch (e) {
    report(`Could not solve it: ${message(e)}`);
    answer = 'x = 4';
    report('Inserting "x = 4" instead, to test the placement.');
  }
  report(`Solver: start ${startMs} ms, solve ${Date.now() - started} ms`);

  await ensurePermission(
    FILE_WRITE,
    'Equation Solver needs this to write the answer into your note.',
  );
  const {pen, layer} = capture;
  report(`Pen: type ${pen.type}, thickness ${pen.thickness}, layer ${layer}`);
  const ways = [
    {name: 'pen strokes', insert: insertAsStrokes},
    {name: 'picture element', insert: insertAsElement},
    {name: 'image, then moved', insert: insertAndMove},
  ];
  const spots = findSpots(capture, ways.length);
  await saveNote();
  for (const [i, {name, insert}] of ways.entries()) {
    started = Date.now();
    let outcome = 'OK';
    try {
      await insert(`${i + 1}) ${answer}`, spots[i], capture);
    } catch (e) {
      outcome = message(e);
    }
    report(`${i + 1}) ${name}: ${outcome} (${seconds(Date.now() - started)})`);
    // Shows the new element, and keeps the next save from undoing it.
    const reloaded = await PluginCommAPI.reloadFile();
    if (!(reloaded as {success?: boolean} | null)?.success) {
      report('Reloading the note failed');
    }
  }
  report('Finished. Tap Close and look at the note.');
}

/** Compares loading the model as downloaded with loading an optimized copy. */
export async function testLoading(report: Report): Promise<void> {
  const recognizer = nativeRecognizer();
  const dir = await modelDir();
  const loadAndRead = async (label: string) => {
    await recognizer.unload();
    const loadMs = await recognizer.load(dir);
    const read = await recognizer.recognize(sample.strokes);
    const {processMb, processPeakMb, freeMb} = await recognizer.memory();
    report(
      `${label}: load ${seconds(loadMs)}, read ${read.latex} ` +
        `(${recognitionTime(read)}), memory ${Math.round(processMb)} MB ` +
        `(peak ${Math.round(processPeakMb)}), free ${Math.round(freeMb)} MB`,
    );
  };

  if ((await recognizer.modelStatus(dir)).prepared) {
    report('The optimized copy already exists.');
  } else {
    await loadAndRead('As downloaded');
    // Both at once would need twice the memory.
    await recognizer.unload();
    report('Making the optimized copy…');
    report(`Copy made in ${seconds(await recognizer.prepare(dir))}`);
  }
  await loadAndRead('Optimized copy');
  await loadAndRead('Optimized copy again');
  report('Finished');
}

function recognitionTime({encodeMs, decodeMs, tokens, complete}: Recognition) {
  return (
    `image ${seconds(encodeMs)}, ${tokens} tokens ${seconds(decodeMs)}` +
    (complete ? '' : ', cut off')
  );
}
