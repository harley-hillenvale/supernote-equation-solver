import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {PluginManager} from 'sn-plugin-lib';
import {runBenchmark} from './src/benchmark';
import {captureLasso, type LassoCapture} from './src/lasso';
import {ensurePermission, INTERNET} from './src/permissions';
import {flatten, modelDir, nativeRecognizer} from './src/recognizer';

const PROGRESS_INTERVAL_MS = 5000; // E-ink: redraw rarely.

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

// Milestone 1 test screen: can the model run here, how fast, and in how much memory?
function App(): React.JSX.Element {
  const [capture, setCapture] = useState<LassoCapture | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [lines, setLines] = useState<string[]>([]);
  const [progress, setProgress] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const busy = useRef(false);

  const loadSelection = useCallback(async () => {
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
  }, []);

  useEffect(() => {
    // The view may stay mounted between uses, so also reload on each press.
    const subscription = PluginManager.registerButtonListener({
      onButtonPress: loadSelection,
    });
    loadSelection();
    return () => subscription.remove();
  }, [loadSelection]);

  const runTest = async () => {
    if (busy.current) {
      return;
    }
    busy.current = true;
    setTesting(true);
    setLines([]);
    const report = (line: string) => setLines(previous => [...previous, line]);
    try {
      await downloadModel(setProgress);
      await runBenchmark(capture ? flatten(capture.strokes) : [], report);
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
      <Text style={styles.title}>Equation Solver: device test</Text>
      <Text style={styles.text}>
        {captureError ?? (capture ? describe(capture) : 'Reading selection…')}
      </Text>
      <View style={styles.buttons}>
        <Button
          label={testing ? 'Testing…' : 'Run test'}
          disabled={testing}
          onPress={runTest}
        />
        <Button label="Close" onPress={() => PluginManager.closePluginView()} />
      </View>
      {!testing && lines.length === 0 && (
        <Text style={styles.text}>
          The first test downloads the recognition model (318 MB) from Hugging
          Face. Your handwriting stays on this device.
        </Text>
      )}
      {progress && <Text style={styles.text}>{progress}</Text>}
      <ScrollView>
        <Text style={styles.text}>{lines.join('\n')}</Text>
      </ScrollView>
    </View>
  );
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
      style={styles.button}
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
