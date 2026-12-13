import sample from './sampleEquation.json';
import {
  modelDir,
  nativeRecognizer,
  type FlatStroke,
  type Memory,
} from './recognizer';

const RUNS = 3;

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const mb = (value: number) => `${Math.round(value)} MB`;

/**
 * Measures recognition on the device. Each line is reported as soon as it is known,
 * so the last one shows how far the test got if the plugin host runs out of memory.
 */
export async function runBenchmark(
  selection: FlatStroke[],
  report: (line: string) => void,
): Promise<void> {
  const recognizer = nativeRecognizer();
  const reportMemory = (label: string, m: Memory) =>
    report(
      `Memory ${label}: plugin ${mb(m.processMb)} (peak ${mb(m.processPeakMb)}), ` +
        `free ${mb(m.freeMb)} of ${mb(m.totalMb)}${m.low ? ', LOW' : ''}`,
    );

  // Start from an unloaded model, in case an earlier test did not finish.
  await recognizer.unload();
  reportMemory('before', await recognizer.memory());
  report('Loading the model…');
  try {
    report(`Load: ${seconds(await recognizer.load(await modelDir()))}`);
    reportMemory('loaded', await recognizer.memory());

    await measure('Sample', sample.strokes);
    if (selection.length > 0) {
      await measure('Yours', selection);
    }
    reportMemory('after runs', await recognizer.memory());
  } finally {
    await recognizer.unload();
  }
  reportMemory('unloaded', await recognizer.memory());
  report('Finished');

  async function measure(label: string, strokes: FlatStroke[]) {
    for (let run = 1; run <= RUNS; run++) {
      const r = await recognizer.recognize(strokes);
      report(
        `${label} ${run}: ${seconds(r.encodeMs + r.decodeMs)} ` +
          `(image ${seconds(r.encodeMs)}, ${r.tokens} tokens ${seconds(r.decodeMs)})`,
      );
      if (run === RUNS) {
        report(`${label} read as: ${r.latex}${r.complete ? '' : ' (cut off)'}`);
      }
    }
  }
}
