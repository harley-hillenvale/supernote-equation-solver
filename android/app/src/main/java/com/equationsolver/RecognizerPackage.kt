package com.equationsolver

import android.app.ActivityManager
import android.content.Context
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
  private var recognizer: MathRecognizer? = null

  override fun getName() = "EquationRecognizer"

  /** Answers at once, even during a download, so the screen can show progress. */
  @ReactMethod
  fun modelStatus(dir: String, promise: Promise) {
    try {
      val folder = File(dir)
      promise.resolve(
          Arguments.createMap().apply {
            putBoolean("ready", ModelFiles.isComplete(folder))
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

  /** Loads the model if needed and returns the time it took in milliseconds. */
  @ReactMethod
  fun load(dir: String, promise: Promise) =
      run("LOAD", promise) {
        val started = SystemClock.elapsedRealtime()
        if (recognizer == null) recognizer = MathRecognizer(File(dir))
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

  @ReactMethod fun memory(promise: Promise) = run("MEMORY", promise) { readMemory() }

  override fun invalidate() {
    worker.execute { release() }
    worker.shutdown()
    super.invalidate()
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
}
