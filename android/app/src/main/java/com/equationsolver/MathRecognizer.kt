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

/**
 * Runs TexTeller 3.0 (8-bit ONNX) on pen strokes. Not thread-safe.
 *
 * ONNX Runtime optimizes a model each time it loads the downloaded files, which takes 4 seconds on
 * a Manta. With [prepared], this loads the already optimized copies made by [prepare] instead.
 */
class MathRecognizer(modelDir: File, prepared: Boolean = true) : Closeable {
  private val environment = OrtEnvironment.getEnvironment()
  private val decoder = TokenDecoder(File(modelDir, ModelFiles.TOKENIZER.name))
  private val encoderSession: OrtSession
  private val decoderSession: OrtSession

  init {
    sessionOptions().use { options ->
      if (prepared) options.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.NO_OPT)
      fun open(file: ModelFile) =
          environment.createSession(
              (if (prepared) preparedFile(modelDir, file) else File(modelDir, file.name)).path,
              options)
      encoderSession = open(ModelFiles.ENCODER)
      try {
        decoderSession = open(ModelFiles.DECODER)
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

  companion object {
    private const val START = 0
    private const val END = 2
    private const val HEADS = 16
    private const val HEAD_SIZE = 64
    private const val THREADS = 4
    private val MODELS = listOf(ModelFiles.ENCODER, ModelFiles.DECODER)
    private val CACHE_NAMES =
        (0 until 12).flatMap { layer ->
          listOf("decoder", "encoder").flatMap { side ->
            listOf("key", "value").map { "$layer.$side.$it" }
          }
        }

    fun isPrepared(modelDir: File) =
        File(modelDir, ModelFiles.TOKENIZER.name).exists() &&
            MODELS.all { preparedFile(modelDir, it).exists() }

    /** The downloaded models are not needed once the copies have proven to work. */
    fun deleteOriginals(modelDir: File) = MODELS.forEach { File(modelDir, it.name).delete() }

    /** Saves optimized copies of the models, about as large as the originals. */
    fun prepare(modelDir: File) {
      // Copies for another version of ONNX Runtime.
      val current = MODELS.map { preparedFile(modelDir, it).name }
      modelDir
          .listFiles { file -> file.name.endsWith(".ort") && file.name !in current }
          ?.forEach { it.delete() }
      for (model in MODELS) {
        val target = preparedFile(modelDir, model)
        if (target.exists()) continue
        // Renamed when finished, so an interrupted copy is never loaded.
        val unfinished = File(modelDir, "${target.name}.part")
        sessionOptions().use { options ->
          options.setOptimizedModelFilePath(unfinished.path)
          options.addConfigEntry("session.save_model_format", "ORT")
          OrtEnvironment.getEnvironment()
              .createSession(File(modelDir, model.name).path, options)
              .close()
        }
        check(unfinished.renameTo(target)) { "Could not save ${target.name}" }
      }
    }

    // The copies only fit the ONNX Runtime version that made them.
    private fun preparedFile(modelDir: File, model: ModelFile) =
        File(modelDir, "${model.name}.${OrtEnvironment.getEnvironment().version}.ort")

    private fun sessionOptions() =
        OrtSession.SessionOptions().apply { setIntraOpNumThreads(THREADS) }
  }
}
