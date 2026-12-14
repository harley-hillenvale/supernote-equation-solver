import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {PluginManager} from 'sn-plugin-lib';
import type {Answer} from './src/answer';
import {dropInventedResult} from './src/equalsSign';
import {insertAnswer} from './src/insert';
import {captureLasso, type LassoCapture} from './src/lasso';
import {MathView} from './src/MathView';
import {
  deleteModel,
  downloadModel,
  loadModel,
  modelIsMissing,
} from './src/model';
import {ensurePermission, FILE_WRITE} from './src/permissions';
import {flatten, nativeRecognizer, simplifyLatex} from './src/recognizer';

type Screen =
  | {name: 'working'; text: string}
  | {name: 'needsModel'}
  | {name: 'failed'; text: string; modelFailed?: boolean}
  | {
      name: 'solved';
      latex: string;
      answer: Answer | null;
      /** LaTeX of what comes between the equation and the answer. Often empty. */
      steps: string[];
      showSteps?: boolean;
      problem: string | null;
      /** Equations that may have been meant instead. */
      suggestions: string[];
    };

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

function App(): React.JSX.Element {
  const [screen, setScreen] = useState<Screen>({
    name: 'working',
    text: 'Reading the selection…',
  });
  const [input, setInput] = useState('');
  const capture = useRef<LassoCapture | null>(null);
  // Goes up with every new task, so that results of an earlier one are ignored.
  const task = useRef(0);

  const start = useCallback(
    async (work: (show: (screen: Screen) => void) => Promise<void>) => {
      const id = ++task.current;
      const show = (next: Screen) => {
        if (id === task.current) {
          setScreen(next);
        }
      };
      try {
        await work(show);
      } catch (e) {
        show({name: 'failed', text: message(e)});
      }
    },
    [],
  );

  const read = useCallback(async (show: (screen: Screen) => void) => {
    const {strokes} = capture.current!;
    const working = (text: string) => show({name: 'working', text});
    working('Reading your equation…');
    try {
      await loadModel(working);
    } catch (e) {
      show({
        name: 'failed',
        text: `The recognition model could not be loaded. ${message(e)}`,
        modelFailed: true,
      });
      return;
    }
    const reading = nativeRecognizer().recognize(flatten(strokes));
    // Starting the solver takes seconds and blocks this thread, so use the wait for it.
    const starting = afterRedraw().then(() => solveLatex('x+1=2'));
    const [{latex: raw, complete}] = await Promise.all([reading, starting]);
    if (!complete) {
      throw new Error(
        'This is too long to read. Select one equation at a time.',
      );
    }
    const latex = dropInventedResult(simplifyLatex(raw), strokes);
    setInput(latex);
    show({name: 'solved', latex, ...solveLatex(latex)});
  }, []);

  const open = useCallback(
    () =>
      start(async show => {
        show({name: 'working', text: 'Reading the selection…'});
        capture.current = await captureLasso();
        if (capture.current.strokes.length === 0) {
          throw new Error('There is no handwriting in the selection.');
        }
        if (await modelIsMissing()) {
          show({name: 'needsModel'});
        } else {
          await read(show);
        }
      }),
    [start, read],
  );

  useEffect(() => {
    // The view may stay mounted between uses, so also start again on each press.
    const subscription = PluginManager.registerButtonListener({
      onButtonPress: open,
    });
    open();
    return () => subscription.remove();
  }, [open]);

  const download = () =>
    start(async show => {
      await downloadModel(text => show({name: 'working', text}));
      await read(show);
    });

  const replaceModel = () =>
    start(async () => {
      await deleteModel();
      await download();
    });

  const solveAgain = (latex: string) => {
    setInput(latex);
    setScreen({name: 'solved', latex, ...solveLatex(latex)});
  };

  const insert = (solved: Screen & {name: 'solved'}, answer: Answer) =>
    start(async show => {
      show({name: 'working', text: 'Writing the answer…'});
      try {
        await ensurePermission(
          FILE_WRITE,
          'SumInk needs this to write the answer into your note.',
        );
        await insertAnswer(answer, capture.current!);
      } catch (e) {
        show({...solved, problem: message(e)});
        return;
      }
      await close();
    });

  return (
    <View style={styles.container}>
      <Text style={styles.title}>SumInk</Text>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        {renderScreen()}
      </ScrollView>
    </View>
  );

  function renderScreen() {
    switch (screen.name) {
      case 'working':
        return (
          <>
            <Text style={styles.text}>{screen.text}</Text>
            <View style={styles.buttons}>
              <Button label="Close" onPress={close} />
            </View>
          </>
        );
      case 'needsModel':
        return (
          <>
            <Text style={styles.text}>
              To read handwriting, SumInk needs a recognition model. This is a
              one-time download of 318 MB from GitHub, so use Wi-Fi.
              {'\n\n'}
              Your handwriting is read on this device and is never sent
              anywhere.
            </Text>
            <View style={styles.buttons}>
              <Button label="Download" onPress={download} />
              <Button label="Close" onPress={close} />
            </View>
          </>
        );
      case 'failed':
        return (
          <>
            <Text style={styles.text}>{screen.text}</Text>
            <View style={styles.buttons}>
              <Button label="Try again" onPress={open} />
              {screen.modelFailed && (
                <Button label="Download it again" onPress={replaceModel} />
              )}
              <Button label="Close" onPress={close} />
            </View>
          </>
        );
      case 'solved': {
        const {latex, answer, steps, showSteps, problem, suggestions} = screen;
        const edited = input !== latex;
        return (
          <>
            <Text style={styles.label}>Equation</Text>
            <MathView latex={latex} />
            <Text style={styles.label}>
              Not what you wrote? Correct it here (LaTeX):
            </Text>
            <TextInput
              style={styles.input}
              value={input}
              onChangeText={setInput}
              onSubmitEditing={() => solveAgain(input)}
              autoCapitalize="none"
              autoCorrect={false}
              cursorColor="#000000"
            />
            {!edited && (
              <>
                {showSteps && (
                  <>
                    <Text style={styles.label}>Steps</Text>
                    {steps.map(step => (
                      <MathView key={step} latex={step} />
                    ))}
                  </>
                )}
                <Text style={styles.label}>Answer</Text>
                {answer?.lines.map(line => (
                  <MathView key={line} latex={line} />
                ))}
                {answer?.decimals && (
                  <Text style={styles.text}>≈ {answer.decimals}</Text>
                )}
                {answer?.note && <Text style={styles.text}>{answer.note}</Text>}
                {problem && <Text style={styles.text}>{problem}</Text>}
                {suggestions.length > 0 && (
                  <>
                    <Text style={styles.label}>
                      There is no unknown in this equation. Did you write one of
                      these?
                    </Text>
                    <View style={styles.buttons}>
                      {suggestions.map(suggestion => (
                        <Pressable
                          key={suggestion}
                          accessibilityRole="button"
                          accessibilityLabel={suggestion}
                          style={[styles.button, styles.mathButton]}
                          onPress={() => solveAgain(suggestion)}>
                          <MathView latex={suggestion} />
                        </Pressable>
                      ))}
                    </View>
                  </>
                )}
              </>
            )}
            <View style={styles.buttons}>
              {edited ? (
                <Button label="Solve again" onPress={() => solveAgain(input)} />
              ) : (
                answer && (
                  <>
                    <Button
                      label={showSteps ? 'Insert answer' : 'Insert'}
                      onPress={() => insert(screen, answer)}
                    />
                    {showSteps && (
                      <Button
                        label="Insert with steps"
                        onPress={() => insert(screen, addSteps(answer, steps))}
                      />
                    )}
                    {steps.length > 0 && (
                      <Button
                        label={showSteps ? 'Hide steps' : 'Show steps'}
                        onPress={() =>
                          setScreen({...screen, showSteps: !showSteps})
                        }
                      />
                    )}
                  </>
                )
              )}
              <Button label="Close" onPress={close} />
            </View>
          </>
        );
      }
    }
  }
}

const close = () => PluginManager.closePluginView();

const afterRedraw = () =>
  new Promise<void>(resolve => setTimeout(resolve, 100));

function solveLatex(latex: string): {
  answer: Answer | null;
  steps: string[];
  problem: string | null;
  suggestions: string[];
} {
  // Not imported at the top, because starting these takes seconds.
  const {solve, CannotSolve} =
    require('./src/solver') as typeof import('./src/solver');
  const {describeAnswer} =
    require('./src/answer') as typeof import('./src/answer');
  const {explain} = require('./src/steps') as typeof import('./src/steps');
  const {suggestLetters} =
    require('./src/suggestions') as typeof import('./src/suggestions');
  try {
    const solution = solve(latex);
    return {
      answer: describeAnswer(solution, latex),
      steps: explain(solution, latex),
      problem: null,
      suggestions: suggestLetters(latex),
    };
  } catch (e) {
    return {
      answer: null,
      steps: [],
      suggestions: [],
      problem:
        e instanceof CannotSolve
          ? e.message
          : 'This could not be solved. Check that it was read correctly.',
    };
  }
}

function addSteps(answer: Answer, steps: string[]): Answer {
  const {withSteps} = require('./src/answer') as typeof import('./src/answer');
  return withSteps(answer, steps);
}

function Button(props: {
  label: string;
  onPress: () => void;
}): React.JSX.Element {
  return (
    <Pressable
      accessibilityRole="button"
      style={styles.button}
      onPress={props.onPress}>
      <Text style={styles.text}>{props.label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#ffffff', padding: 40, gap: 24},
  scroll: {flex: 1},
  content: {gap: 20},
  title: {fontSize: 28, fontWeight: '700', color: '#000000'},
  label: {fontSize: 16, color: '#000000', marginTop: 8},
  text: {fontSize: 20, lineHeight: 32, color: '#000000'},
  input: {
    borderWidth: 2,
    borderColor: '#000000',
    fontSize: 20,
    paddingHorizontal: 16,
    minHeight: 56,
    color: '#000000',
  },
  buttons: {flexDirection: 'row', flexWrap: 'wrap', gap: 24, marginTop: 16},
  button: {
    minHeight: 48,
    minWidth: 120,
    paddingHorizontal: 24,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#000000',
  },
  mathButton: {paddingVertical: 12},
});

export default App;
