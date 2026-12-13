package com.equationsolver

import android.app.ActivityManager
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.WritableMap
import com.facebook.react.uimanager.ViewManager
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
    ReactContextBaseJavaModule(context) {
  // One worker: the recognizer is not thread-safe, and the model must only be loaded once.
  private val worker = Executors.newSingleThreadExecutor()
  @Volatile private var recognizer: MathRecognizer? = null
  private val timer = Handler(Looper.getMainLooper())
  private val releaseWhenIdle = Runnable { worker.execute { release() } }

  override fun getName() = "EquationRecognizer"

  /** Answers at once, even during a download, so the screen can show progress. */
  @ReactMethod
  fun modelStatus(dir: String, promise: Promise) {
    try {
      val folder = File(dir)
      promise.resolve(
          Arguments.createMap().apply {
            putBoolean("ready", ModelFiles.isComplete(folder))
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
   * Loads the model if needed and returns the time it took in milliseconds. It stays loaded after
   * the screen closes, until it has not been used for [IDLE_MS].
   */
  @ReactMethod
  fun load(dir: String, promise: Promise) =
      run("LOAD", promise) {
        val started = SystemClock.elapsedRealtime()
        val folder = File(dir)
        if (recognizer == null) {
          recognizer = MathRecognizer(folder, prepared = MathRecognizer.isPrepared(folder))
        }
        keepLoaded()
        (SystemClock.elapsedRealtime() - started).toDouble()
      }

  /** Makes later loads faster, see [MathRecognizer.prepare]. Returns the time in milliseconds. */
  @ReactMethod
  fun prepare(dir: String, promise: Promise) =
      run("PREPARE", promise) {
        val started = SystemClock.elapsedRealtime()
        MathRecognizer.prepare(File(dir))
        (SystemClock.elapsedRealtime() - started).toDouble()
      }

  /** Takes strokes as arrays of x0, y0, x1, y1, ... */
  @ReactMethod
  fun recognize(strokes: ReadableArray, promise: Promise) =
      run("RECOGNIZE", promise) {
        val model = recognizer ?: throw IllegalStateException("The model is not loaded.")
        val points =
            (0 until strokes.size()).map { i ->
              val stroke = strokes.getArray(i)!!
              FloatArray(stroke.size()) { stroke.getDouble(it).toFloat() }
            }
        val result = model.recognize(points)
        keepLoaded()
        Arguments.createMap().apply {
          putString("latex", result.latex)
          putInt("tokens", result.tokens)
          putBoolean("complete", result.complete)
          putDouble("encodeMs", result.encodeMs.toDouble())
          putDouble("decodeMs", result.decodeMs.toDouble())
        }
      }

  @ReactMethod
  fun unload(promise: Promise) =
      run("UNLOAD", promise) {
        release()
        null
      }

  /** Draws one line of text to a PNG with a clear background, and returns its size in pixels. */
  @ReactMethod
  fun renderText(text: String, textSize: Double, path: String, promise: Promise) =
      run("RENDER", promise) {
        val paint =
            Paint(Paint.ANTI_ALIAS_FLAG).apply {
              color = Color.BLACK
              this.textSize = textSize.toFloat()
            }
        val metrics = paint.fontMetrics
        val width = ceil(paint.measureText(text)).toInt()
        val height = ceil(metrics.descent - metrics.ascent).toInt()
        val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        try {
          Canvas(bitmap).drawText(text, 0f, -metrics.ascent, paint)
          File(path).outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
        } finally {
          bitmap.recycle()
        }
        Arguments.createMap().apply {
          putInt("width", width)
          putInt("height", height)
        }
      }

  @ReactMethod fun memory(promise: Promise) = run("MEMORY", promise) { readMemory() }

  override fun invalidate() {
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

  private fun readMemory(): WritableMap {
    val system = ActivityManager.MemoryInfo()
    (context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager).getMemoryInfo(system)
    // VmRSS is what this process uses now, VmHWM the most it has ever used, both in kB.
    val process =
        File("/proc/self/status").readLines().associate {
          it.substringBefore(':') to it.substringAfter(':').trim()
        }
    fun mb(field: String) = (process[field]?.substringBefore(' ')?.toDoubleOrNull() ?: 0.0) / 1024
    return Arguments.createMap().apply {
      putDouble("processMb", mb("VmRSS"))
      putDouble("processPeakMb", mb("VmHWM"))
      putDouble("freeMb", system.availMem / 1048576.0)
      putDouble("totalMb", system.totalMem / 1048576.0)
      putBoolean("low", system.lowMemory)
    }
  }

  private companion object {
    const val IDLE_MS = 5 * 60 * 1000L
  }
}
