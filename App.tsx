import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {PluginManager} from 'sn-plugin-lib';
import {seconds, solveAndInsert, testLoading} from './src/deviceTest';
import {captureLasso, type LassoCapture} from './src/lasso';
import {ensurePermission, INTERNET} from './src/permissions';
import {modelDir, nativeRecognizer} from './src/recognizer';

const PROGRESS_INTERVAL_MS = 5000; // E-ink: redraw rarely.

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

// Milestone 1 test screen: can it solve and write the answer, and how fast does it load?
function App(): React.JSX.Element {
  const [capture, setCapture] = useState<LassoCapture | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [modelState, setModelState] = useState('');
  const [lines, setLines] = useState<string[]>([]);
  const [progress, setProgress] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const busy = useRef(false);

  const open = useCallback(async () => {
    if (busy.current) {
      return;
    }
    busy.current = true;
    setCapture(null);
    setCaptureError(null);
    setLines([]);
    try {
      setCapture(await captureLasso());
    } catch (e) {
      setCaptureError(message(e));
    } finally {
      busy.current = false;
    }
    // Not awaited before the buttons work: loading runs while the user looks at the screen.
    preloadModel(setModelState).catch(e => setModelState(message(e)));
  }, []);

  useEffect(() => {
    // The view may stay mounted between uses, so also reload on each press.
    const subscription = PluginManager.registerButtonListener({
      onButtonPress: open,
    });
    open();
    return () => subscription.remove();
  }, [open]);

  const run = async (
    test: (report: (line: string) => void) => Promise<void>,
  ) => {
    if (busy.current) {
      return;
    }
    busy.current = true;
    setTesting(true);
    setLines([]);
    const report = (line: string) => setLines(previous => [...previous, line]);
    try {
      await downloadModel(setProgress);
      await test(report);
    } catch (e) {
      report(`Stopped: ${message(e)}`);
    } finally {
      setProgress(null);
      setTesting(false);
      busy.current = false;
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Equation Solver: device test 2</Text>
      <Text style={styles.text}>
        {captureError ?? (capture ? describe(capture) : 'Reading selection…')}
        {modelState && `\n${modelState}`}
      </Text>
      <View style={styles.buttons}>
        <Button
          label="Solve and insert"
          disabled={testing || !capture?.strokes.length}
          onPress={() => run(report => solveAndInsert(capture!, report))}
        />
        <Button
          label="Loading test"
          disabled={testing}
          onPress={() => run(testLoading)}
        />
        <Button label="Close" onPress={() => PluginManager.closePluginView()} />
      </View>
      {testing && <Text style={styles.text}>Working…</Text>}
      {progress && <Text style={styles.text}>{progress}</Text>}
      <ScrollView>
        <Text style={styles.text}>{lines.join('\n')}</Text>
      </ScrollView>
    </View>
  );
}

/** Starts loading as soon as the screen opens, so there is less to wait for later. */
async function preloadModel(show: (text: string) => void) {
  const recognizer = nativeRecognizer();
  const dir = await modelDir();
  const {ready, loaded, prepared} = await recognizer.modelStatus(dir);
  if (!ready) {
    show('Model: not downloaded yet (318 MB, from Hugging Face)');
  } else if (loaded) {
    show('Model: still loaded from last time');
  } else {
    show('Model: loading…');
    const ms = await recognizer.load(dir);
    show(
      `Model: loaded in ${seconds(ms)}${prepared ? ' (optimized copy)' : ''}`,
    );
  }
}

async function downloadModel(show: (text: string | null) => void) {
  const recognizer = nativeRecognizer();
  const dir = await modelDir();
  if ((await recognizer.modelStatus(dir)).ready) {
    return;
  }
  await ensurePermission(
    INTERNET,
    'Equation Solver needs this once, to download the recognition model.',
  );
  const showProgress = async () => {
    const {downloadedBytes, totalBytes} = await recognizer.modelStatus(dir);
    const percent = Math.floor((100 * downloadedBytes) / totalBytes);
    show(`Downloading the model: ${percent}%. Keep this screen open.`);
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
    show(null);
  }
}

function describe({strokes, page, pageSize, rect}: LassoCapture): string {
  const points = strokes.reduce((total, stroke) => total + stroke.length, 0);
  return [
    `Strokes: ${strokes.length}, points: ${points}`,
    `Selection: ${rect.left}, ${rect.top} to ${rect.right}, ${rect.bottom}`,
    `Page: ${page} (${pageSize.width} × ${pageSize.height})`,
  ].join('\n');
}

function Button(props: {
  label: string;
  disabled?: boolean;
  onPress: () => void;
}): React.JSX.Element {
  return (
    <Pressable
      style={[styles.button, props.disabled && styles.disabled]}
      disabled={props.disabled}
      onPress={props.onPress}>
      <Text style={styles.text}>{props.label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#ffffff', padding: 40, gap: 24},
  title: {fontSize: 28, fontWeight: '700', color: '#000000'},
  text: {fontSize: 20, lineHeight: 32, color: '#000000'},
  buttons: {flexDirection: 'row', gap: 24},
  disabled: {borderColor: '#999999'},
  button: {
    minHeight: 48,
    minWidth: 120,
    paddingHorizontal: 24,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#000000',
  },
});

export default App;
