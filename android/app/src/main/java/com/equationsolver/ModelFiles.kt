package com.equationsolver

import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/** `backup` is the folder of the original file, in case our own copy cannot be reached. */
class ModelFile(val name: String, backup: String, val size: Long, val sha256: String) {
  val urls = listOf("$COPY/$name", "$backup/$name")

  private companion object {
    const val COPY =
        "https://github.com/harley-hillenvale/supernote-equation-solver/releases/download/texteller-3.0-8bit"
  }
}

/** The recognition model: TexTeller 3.0 by OleehyO, 8-bit conversion by nfa04 (Apache-2.0). */
object ModelFiles {
  // Pinned to exact revisions so the files cannot change underneath us.
  private const val MODEL =
      "https://huggingface.co/nfa04/texteller-onnx-8bit/resolve/428aa43796938bc2070f1d165cf3d76abfa22f7f"
  private const val ORIGINAL =
      "https://huggingface.co/OleehyO/TexTeller/resolve/7b96df06b9d81cdb129c3bef68b7250bc3e2b0ea"

  val ENCODER =
      ModelFile(
          "encoder.onnx",
          MODEL,
          88_328_832,
          "8ea8a061533b7fd8fbb746b0bd9ddd8d26d324fe07647dcf9059ddd07c2d77c4")
  val DECODER =
      ModelFile(
          "decoder.onnx",
          MODEL,
          229_045_973,
          "ba01e6781c1acf48781e838433c185e71feccae11f40d84ee2a46ecca7ec5ad9")
  val TOKENIZER =
      ModelFile(
          "tokenizer.json",
          ORIGINAL,
          1_044_328,
          "3fd70ac72edab8213b7dd13271b3c69b6c2252ab3e04f8045939dad0847309be")
  private val ALL = listOf(TOKENIZER, ENCODER, DECODER)

  val totalBytes = ALL.sumOf { it.size }

  fun isComplete(dir: File) = ALL.all { File(dir, it.name).length() == it.size }

  /** Bytes on disk so far, counting a partial download. */
  fun downloadedBytes(dir: File): Long =
      ALL.sumOf { maxOf(File(dir, it.name).length(), partial(dir, it).length()) }

  /** Downloads what is missing. Continues a partial download after an interruption. */
  fun download(dir: File) {
    if (!dir.isDirectory && !dir.mkdirs()) throw IOException("Cannot create ${dir.path}")
    for (file in ALL) {
      val target = File(dir, file.name)
      if (target.length() == file.size) continue
      val part = partial(dir, file)
      if (part.length() > file.size) part.delete()
      if (part.length() < file.size) fetch(file, part)
      if (sha256(part) != file.sha256) {
        part.delete()
        throw IOException("${file.name} was damaged while downloading. Please try again.")
      }
      if (!part.renameTo(target)) throw IOException("Cannot save ${file.name}")
    }
  }

  private fun partial(dir: File, file: ModelFile) = File(dir, "${file.name}.part")

  /** Tries each address in turn. They have the same file, so a later one can continue it. */
  private fun fetch(file: ModelFile, part: File) {
    var problem: IOException? = null
    for (url in file.urls) {
      try {
        return fetch(url, file, part)
      } catch (e: IOException) {
        problem = e
      }
    }
    throw problem!!
  }

  private fun fetch(url: String, file: ModelFile, part: File) {
    val have = part.length()
    val connection = URL(url).openConnection() as HttpURLConnection
    try {
      connection.connectTimeout = 20_000
      connection.readTimeout = 30_000
      if (have > 0) connection.setRequestProperty("Range", "bytes=$have-")
      val status = connection.responseCode
      if (status != HttpURLConnection.HTTP_OK && status != HttpURLConnection.HTTP_PARTIAL) {
        throw IOException("The server answered $status for ${file.name}")
      }
      // A plain 200 means the server ignored the range and is sending the whole file.
      val append = status == HttpURLConnection.HTTP_PARTIAL
      connection.inputStream.use { input ->
        java.io.FileOutputStream(part, append).use { output -> input.copyTo(output, 1 shl 16) }
      }
      if (part.length() != file.size) {
        throw IOException("The download of ${file.name} stopped early. Please try again.")
      }
    } finally {
      connection.disconnect()
    }
  }

  private fun sha256(file: File): String {
    val digest = MessageDigest.getInstance("SHA-256")
    file.inputStream().use { input ->
      val buffer = ByteArray(1 shl 16)
      while (true) {
        val count = input.read(buffer)
        if (count < 0) break
        digest.update(buffer, 0, count)
      }
    }
    return digest.digest().joinToString("") { "%02x".format(it) }
  }
}
