import React, {useEffect, useState} from 'react';
import {Image, PixelRatio, StyleSheet, Text, View} from 'react-native';
import {drawMath} from './mathLayout';
import {flatten, nativeRecognizer} from './recognizer';

const DIGIT_HEIGHT = 30;
const LINE_WIDTH = 2;

/** Shows LaTeX as drawn math, scaled down if it is wider than the screen. */
export function MathView({latex}: {latex: string}): React.JSX.Element {
  const [image, setImage] = useState<{
    uri: string;
    width: number;
    height: number;
  } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    setImage(null);
    setFailed(false);
    draw(latex)
      .then(result => current && setImage(result))
      .catch(() => current && setFailed(true));
    return () => {
      current = false;
    };
  }, [latex]);

  if (failed) {
    return <Text style={styles.text}>{latex}</Text>;
  }
  return (
    <View style={styles.box}>
      {image && (
        <Image
          accessibilityLabel={latex}
          source={{uri: image.uri}}
          style={[
            styles.image,
            {width: image.width, aspectRatio: image.width / image.height},
          ]}
          fadeDuration={0}
          onError={() => setFailed(true)}
        />
      )}
    </View>
  );
}

async function draw(latex: string) {
  const scale = PixelRatio.get();
  const margin = LINE_WIDTH * scale;
  const drawing = drawMath(latex, DIGIT_HEIGHT * scale);
  const width = Math.ceil(drawing.width + 2 * margin);
  const height = Math.ceil(drawing.height + 2 * margin);
  const strokes = drawing.strokes.map(stroke =>
    stroke.map(p => ({x: p.x + margin, y: p.y + margin})),
  );
  const uri = await nativeRecognizer().drawStrokes(
    flatten(strokes),
    width,
    height,
    LINE_WIDTH * scale,
  );
  return {uri, width: width / scale, height: height / scale};
}

const styles = StyleSheet.create({
  box: {minHeight: DIGIT_HEIGHT},
  image: {maxWidth: '100%'},
  text: {fontSize: 20, color: '#000000'},
});
