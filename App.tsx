import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {PluginManager} from 'sn-plugin-lib';
import {captureLasso, type LassoCapture} from './src/lasso';

// Milestone 1 diagnostic screen: shows what the SDK returns for a selection.
function App(): React.JSX.Element {
  const [capture, setCapture] = useState<LassoCapture | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  const load = useCallback(async () => {
    if (busy.current) {
      return;
    }
    busy.current = true;
    setCapture(null);
    setError(null);
    try {
      setCapture(await captureLasso());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => {
    // The view may stay mounted between uses, so also reload on each press.
    const subscription = PluginManager.registerButtonListener({
      onButtonPress: load,
    });
    load();
    return () => subscription.remove();
  }, [load]);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Equation Solver</Text>
      {error && <Text style={styles.text}>{error}</Text>}
      {!error && !capture && <Text style={styles.text}>Reading selection…</Text>}
      {capture && <Text style={styles.text}>{describe(capture)}</Text>}
      <Pressable
        style={styles.button}
        onPress={() => PluginManager.closePluginView()}>
        <Text style={styles.text}>Close</Text>
      </Pressable>
    </View>
  );
}

function describe({strokes, page, pageSize, rect}: LassoCapture): string {
  const points = strokes.reduce((total, stroke) => total + stroke.length, 0);
  const first = strokes[0]?.[0];
  return [
    `Strokes: ${strokes.length}`,
    `Points: ${points}`,
    `First point: ${first ? `${first.x}, ${first.y}` : 'none'}`,
    `Selection: ${rect.left}, ${rect.top} to ${rect.right}, ${rect.bottom}`,
    `Page: ${page} (${pageSize.width} × ${pageSize.height})`,
  ].join('\n');
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#ffffff', padding: 40, gap: 24},
  title: {fontSize: 28, fontWeight: '700', color: '#000000'},
  text: {fontSize: 20, lineHeight: 32, color: '#000000'},
  button: {
    alignSelf: 'flex-start',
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
