package com.equationsolver

import android.content.ComponentCallbacks
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.os.Handler
import android.os.Looper
import android.util.Base64
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.uimanager.ViewManager
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.concurrent.Executors
import kotlin.math.ceil

class RecognizerPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
      listOf(RecognizerModule(context))

  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> =
      emptyList()
}

class RecognizerModule(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context), ComponentCallbacks {
  // One worker: the recognizer is not thread-safe, and the model must only be loaded once.
  private val worker = Executors.newSingleThreadExecutor()
  @Volatile private var recognizer: MathRecognizer? = null
  private val timer = Handler(Looper.getMainLooper())
  private val releaseWhenIdle = Runnable { worker.execute { release() } }

  init {
    context.applicationContext.registerComponentCallbacks(this)
  }

  override fun getName() = "EquationRecognizer"

  /** Answers at once, even during a download, so the screen can show progress. */
  @ReactMethod
  fun modelStatus(dir: String, promise: Promise) {
    try {
      val folder = File(dir)
      promise.resolve(
          Arguments.createMap().apply {
            putBoolean("downloaded", ModelFiles.isComplete(folder))
            putBoolean("loaded", recognizer != null)
            putBoolean("prepared", MathRecognizer.isPrepared(folder))
            putDouble("downloadedBytes", ModelFiles.downloadedBytes(folder).toDouble())
            putDouble("totalBytes", ModelFiles.totalBytes.toDouble())
          })
    } catch (e: Throwable) {
      promise.reject("MODEL", e)
    }
  }

  @ReactMethod
  fun downloadModel(dir: String, promise: Promise) =
      run("DOWNLOAD", promise) {
        ModelFiles.download(File(dir))
        null
      }

  /**
   * Loads the prepared model if needed. It stays loaded after the screen closes, until it has not
   * been used for [IDLE_MS] or Android runs low on memory.
   */
  @ReactMethod
  fun load(dir: String, promise: Promise) =
      run("LOAD", promise) {
        val folder = File(dir)
        if (recognizer == null) {
          recognizer = MathRecognizer(folder)
          MathRecognizer.deleteOriginals(folder)
        }
        keepLoaded()
        null
      }

  /** Makes later loads faster, see [MathRecognizer.prepare]. */
  @ReactMethod
  fun prepare(dir: String, promise: Promise) =
      run("PREPARE", promise) {
        release() // Both at once would need twice the memory.
        MathRecognizer.prepare(File(dir))
        null
      }

  @ReactMethod
  fun deleteModel(dir: String, promise: Promise) =
      run("DELETE", promise) {
        release()
        File(dir).deleteRecursively()
        null
      }

  /** Takes strokes as arrays of x0, y0, x1, y1, ... */
  @ReactMethod
  fun recognize(strokes: ReadableArray, promise: Promise) =
      run("RECOGNIZE", promise) {
        val model = recognizer ?: throw IllegalStateException("The model is not loaded.")
        val result = model.recognize(readStrokes(strokes))
        keepLoaded()
        Arguments.createMap().apply {
          putString("latex", result.latex)
          putInt("tokens", result.tokens)
          putBoolean("complete", result.complete)
        }
      }

  /**
   * Draws pen strokes, given as arrays of x0, y0, x1, y1, ..., and returns them as a PNG data URI
   * that an Image can show.
   */
  @ReactMethod
  fun drawStrokes(
      strokes: ReadableArray,
      width: Double,
      height: Double,
      lineWidth: Double,
      promise: Promise
  ) =
      run("DRAW", promise) {
        val paint =
            Paint(Paint.ANTI_ALIAS_FLAG).apply {
              color = Color.BLACK
              style = Paint.Style.STROKE
              strokeWidth = lineWidth.toFloat()
              strokeCap = Paint.Cap.ROUND
              strokeJoin = Paint.Join.ROUND
            }
        val bitmap =
            Bitmap.createBitmap(
                ceil(width).toInt().coerceIn(1, MAX_IMAGE),
                ceil(height).toInt().coerceIn(1, MAX_IMAGE),
                Bitmap.Config.ARGB_8888)
        try {
          val canvas = Canvas(bitmap)
          canvas.drawColor(Color.WHITE)
          for (points in readStrokes(strokes)) {
            val path = Path()
            path.moveTo(points[0], points[1])
            for (i in 2 until points.size step 2) path.lineTo(points[i], points[i + 1])
            canvas.drawPath(path, paint)
          }
          val png = ByteArrayOutputStream()
          bitmap.compress(Bitmap.CompressFormat.PNG, 100, png)
          "data:image/png;base64," + Base64.encodeToString(png.toByteArray(), Base64.NO_WRAP)
        } finally {
          bitmap.recycle()
        }
      }

  @Deprecated("Deprecated in Java")
  override fun onLowMemory() = worker.execute { release() }

  override fun onConfigurationChanged(configuration: Configuration) {}

  override fun invalidate() {
    context.applicationContext.unregisterComponentCallbacks(this)
    timer.removeCallbacks(releaseWhenIdle)
    worker.execute { release() }
    worker.shutdown()
    super.invalidate()
  }

  private fun keepLoaded() {
    timer.removeCallbacks(releaseWhenIdle)
    timer.postDelayed(releaseWhenIdle, IDLE_MS)
  }

  private fun release() {
    recognizer?.close()
    recognizer = null
  }

  private fun run(code: String, promise: Promise, work: () -> Any?) {
    worker.execute {
      try {
        promise.resolve(work())
      } catch (e: Throwable) { // includes OutOfMemoryError and UnsatisfiedLinkError
        promise.reject(code, "${e.javaClass.simpleName}: ${e.message}", e)
      }
    }
  }

  private fun readStrokes(strokes: ReadableArray): List<FloatArray> =
      (0 until strokes.size()).map { i ->
        val stroke = strokes.getArray(i)!!
        FloatArray(stroke.size()) { stroke.getDouble(it).toFloat() }
      }

  private companion object {
    const val IDLE_MS = 5 * 60 * 1000L
    const val MAX_IMAGE = 4096
  }
}
