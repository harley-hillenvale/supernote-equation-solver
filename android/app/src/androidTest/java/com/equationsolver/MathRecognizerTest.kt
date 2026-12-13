package com.equationsolver

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Recognizes every sample in samples.json and writes results.json, to compare with a PC.
 * Put the model files in `files/model` and samples.json in `files`, both in the app's storage.
 * Samples look like {"id": "a", "strokes": [[x0, y0, x1, y1, ...], ...]}.
 */
@RunWith(AndroidJUnit4::class)
class MathRecognizerTest {
  private val files = InstrumentationRegistry.getInstrumentation().targetContext.filesDir

  @Test
  fun recognizesSamples() {
    val samples = File(files, "samples.json")
    assertTrue("Copy samples.json to ${files.path} first", samples.exists())
    assertTrue("Copy the model to ${files.path}/model first", ModelFiles.isComplete(File(files, "model")))

    val results = JSONArray()
    val input = JSONArray(samples.readText())
    MathRecognizer(File(files, "model"), prepared = false).use { recognizer ->
      for (i in 0 until input.length()) {
        val sample = input.getJSONObject(i)
        val strokes = sample.getJSONArray("strokes")
        val points =
            (0 until strokes.length()).map { s ->
              val stroke = strokes.getJSONArray(s)
              FloatArray(stroke.length()) { stroke.getDouble(it).toFloat() }
            }
        val result = recognizer.recognize(points)
        results.put(
            JSONObject()
                .put("id", sample.getString("id"))
                .put("latex", result.latex)
                .put("tokens", result.tokens)
                .put("encodeMs", result.encodeMs)
                .put("decodeMs", result.decodeMs))
      }
    }
    File(files, "results.json").writeText(results.toString())
  }
}
