import {ensurePermission, INTERNET} from './permissions';
import {modelDir, nativeRecognizer} from './recognizer';

const PROGRESS_INTERVAL_MS = 5000; // E-ink: redraw rarely.

/** Says if the model has to be downloaded first. */
export async function modelIsMissing(): Promise<boolean> {
  const status = await nativeRecognizer().modelStatus(await modelDir());
  return !status.prepared && !status.downloaded;
}

/** Downloads the model, or continues where an earlier download stopped. */
export async function downloadModel(
  show: (text: string) => void,
): Promise<void> {
  const recognizer = nativeRecognizer();
  const dir = await modelDir();
  await ensurePermission(
    INTERNET,
    'Equation Solver needs this once, to download the recognition model.',
  );
  const showProgress = async () => {
    const {downloadedBytes, totalBytes} = await recognizer.modelStatus(dir);
    const percent = Math.floor((100 * downloadedBytes) / totalBytes);
    show(`Downloading: ${percent}%. Keep this screen open.`);
  };
  await showProgress();
  const timer = setInterval(
    () => showProgress().catch(() => {}),
    PROGRESS_INTERVAL_MS,
  );
  try {
    await recognizer.downloadModel(dir);
  } finally {
    clearInterval(timer);
  }
}

/** Loads the downloaded model, unless it is still loaded from last time. */
export async function loadModel(show: (text: string) => void): Promise<void> {
  const recognizer = nativeRecognizer();
  const dir = await modelDir();
  const {prepared, loaded} = await recognizer.modelStatus(dir);
  if (!prepared) {
    show('Preparing the model. This happens once and takes about 20 seconds.');
    await recognizer.prepare(dir);
  }
  if (!loaded) {
    show('Reading your equation. The first one takes about 15 seconds.');
  }
  await recognizer.load(dir);
}

export async function deleteModel(): Promise<void> {
  await nativeRecognizer().deleteModel(await modelDir());
}
