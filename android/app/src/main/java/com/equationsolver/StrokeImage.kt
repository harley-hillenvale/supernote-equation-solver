package com.equationsolver

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import kotlin.math.max
import kotlin.math.min

/** One pen stroke as x0, y0, x1, y1, ... in any unit. */
typealias StrokePoints = FloatArray

/** Draws strokes into the image tensor TexTeller expects. */
object StrokeImage {
  const val SIZE = 448
  private const val MARGIN = SIZE * 0.02f
  // TexTeller was trained on print: accuracy drops sharply with thicker lines.
  private const val PEN_WIDTH = 1.33f
  private const val MEAN = 0.9545467f
  private const val STD = 0.15394445f

  /** Returns SIZE x SIZE normalized gray values, with the drawing at the top left. */
  fun tensor(strokes: List<StrokePoints>): FloatArray {
    val inked = strokes.filter { it.size >= 2 }
    require(inked.isNotEmpty()) { "There is no handwriting to recognize." }

    var left = Float.MAX_VALUE
    var top = Float.MAX_VALUE
    var right = -Float.MAX_VALUE
    var bottom = -Float.MAX_VALUE
    for (stroke in inked) {
      for (i in 0 until stroke.size - 1 step 2) {
        left = min(left, stroke[i])
        right = max(right, stroke[i])
        top = min(top, stroke[i + 1])
        bottom = max(bottom, stroke[i + 1])
      }
    }
    val inkWidth = max(right - left, 1f)
    val inkHeight = max(bottom - top, 1f)
    val scale = (SIZE - 2 * MARGIN) / max(inkWidth, inkHeight)
    val width = min(SIZE, (inkWidth * scale + 2 * MARGIN).toInt() + 1)
    val height = min(SIZE, (inkHeight * scale + 2 * MARGIN).toInt() + 1)

    val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    val pixels = IntArray(width * height)
    try {
      val canvas = Canvas(bitmap)
      canvas.drawColor(Color.WHITE)
      val pen =
          Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            style = Paint.Style.STROKE
            strokeWidth = PEN_WIDTH
            strokeCap = Paint.Cap.ROUND
            strokeJoin = Paint.Join.ROUND
          }
      for (stroke in inked) {
        val path = Path()
        path.moveTo((stroke[0] - left) * scale + MARGIN, (stroke[1] - top) * scale + MARGIN)
        // A single point still needs a segment to leave a dot.
        if (stroke.size < 4) path.rLineTo(0.5f, 0.5f)
        for (i in 2 until stroke.size - 1 step 2) {
          path.lineTo((stroke[i] - left) * scale + MARGIN, (stroke[i + 1] - top) * scale + MARGIN)
        }
        canvas.drawPath(path, pen)
      }
      bitmap.getPixels(pixels, 0, width, 0, 0, width, height)
    } finally {
      bitmap.recycle()
    }

    // Outside the drawing the model expects zeros, not white.
    val tensor = FloatArray(SIZE * SIZE)
    for (y in 0 until height) {
      for (x in 0 until width) {
        val gray = Color.red(pixels[y * width + x]) / 255f
        tensor[y * SIZE + x] = (gray - MEAN) / STD
      }
    }
    return tensor
  }
}
