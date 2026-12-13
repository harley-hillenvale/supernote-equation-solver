package com.equationsolver

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.os.SystemClock
import java.io.Closeable
import java.io.File
import java.nio.FloatBuffer
import java.nio.LongBuffer

data class Recognition(
    val latex: String,
    val tokens: Int,
    /** False if the output was cut off at the token limit. */
    val complete: Boolean,
    val encodeMs: Long,
    val decodeMs: Long,
)

/** Runs TexTeller 3.0 (8-bit ONNX) on pen strokes. Not thread-safe. */
class MathRecognizer(modelDir: File, threads: Int = 4) : Closeable {
  private val environment = OrtEnvironment.getEnvironment()
  private val decoder = TokenDecoder(File(modelDir, ModelFiles.TOKENIZER.name))
  private val encoderSession: OrtSession
  private val decoderSession: OrtSession

  init {
    OrtSession.SessionOptions().use { options ->
      options.setIntraOpNumThreads(threads)
      encoderSession =
          environment.createSession(File(modelDir, ModelFiles.ENCODER.name).path, options)
      try {
        decoderSession =
            environment.createSession(File(modelDir, ModelFiles.DECODER.name).path, options)
      } catch (e: Throwable) {
        encoderSession.close()
        throw e
      }
    }
  }

  fun recognize(strokes: List<StrokePoints>, maxTokens: Int = 200): Recognition {
    val size = StrokeImage.SIZE.toLong()
    val started = SystemClock.elapsedRealtime()
    val image = FloatBuffer.wrap(StrokeImage.tensor(strokes))
    OnnxTensor.createTensor(environment, image, longArrayOf(1, 1, size, size)).use { pixels ->
      encoderSession.run(mapOf("pixel_values" to pixels)).use { encoded ->
        val encodedAt = SystemClock.elapsedRealtime()
        val ids = generate(encoded[0] as OnnxTensor, maxTokens)
        val complete = ids.lastOrNull() == END
        val text = if (complete) ids.dropLast(1) else ids
        return Recognition(
            decoder.decode(text),
            ids.size,
            complete,
            encodedAt - started,
            SystemClock.elapsedRealtime() - encodedAt,
        )
      }
    }
  }

  /** Greedy decoding, one token at a time, reusing the attention cache between steps. */
  private fun generate(hidden: OnnxTensor, maxTokens: Int): List<Int> {
    val ids = ArrayList<Int>()
    val empty =
        OnnxTensor.createTensor(
            environment, FloatBuffer.allocate(HEADS * HEAD_SIZE), longArrayOf(1, 16, 1, 64))
    // The image's cache comes from the first step and is kept; the tokens' cache is replaced.
    var first: OrtSession.Result? = null
    var previous: OrtSession.Result? = null
    try {
      var token = START
      while (ids.size < maxTokens) {
        val firstStep = first
        val lastStep = previous
        val result =
            tokenTensor(token).use { input ->
              OnnxTensor.createTensor(environment, booleanArrayOf(firstStep != null)).use { useCache
                ->
                val feed = HashMap<String, OnnxTensor>()
                feed["input_ids"] = input
                feed["encoder_hidden_states"] = hidden
                feed["use_cache_branch"] = useCache
                for (name in CACHE_NAMES) {
                  val source = if (".encoder." in name) firstStep else lastStep
                  feed["past_key_values.$name"] =
                      source?.get("present.$name")?.get() as OnnxTensor? ?: empty
                }
                decoderSession.run(feed)
              }
            }
        if (previous !== first) previous?.close()
        previous = result
        if (first == null) first = result

        token = mostLikely((result.get("logits").get() as OnnxTensor).floatBuffer)
        ids.add(token)
        if (token == END) break
      }
      return ids
    } finally {
      if (previous !== first) previous?.close()
      first?.close()
      empty.close()
    }
  }

  private fun tokenTensor(token: Int): OnnxTensor =
      OnnxTensor.createTensor(
          environment, LongBuffer.wrap(longArrayOf(token.toLong())), longArrayOf(1, 1))

  /** Each step produces the scores of exactly one token. */
  private fun mostLikely(scores: FloatBuffer): Int {
    var best = 0
    for (i in 1 until scores.remaining()) if (scores[i] > scores[best]) best = i
    return best
  }

  override fun close() {
    encoderSession.close()
    decoderSession.close()
  }

  private companion object {
    const val START = 0
    const val END = 2
    const val HEADS = 16
    const val HEAD_SIZE = 64
    val CACHE_NAMES =
        (0 until 12).flatMap { layer ->
          listOf("decoder", "encoder").flatMap { side ->
            listOf("key", "value").map { "$layer.$side.$it" }
          }
        }
  }
}
