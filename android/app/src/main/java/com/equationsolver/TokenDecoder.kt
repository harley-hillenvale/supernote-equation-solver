package com.equationsolver

import java.io.ByteArrayOutputStream
import java.io.File
import org.json.JSONObject

/** Turns TexTeller's token ids back into LaTeX, using its byte-level BPE tokenizer.json. */
class TokenDecoder(file: File) {
  private val tokens = HashMap<Int, String>()
  private val special = HashSet<Int>()

  init {
    val json = JSONObject(file.readText())
    val vocab = json.getJSONObject("model").getJSONObject("vocab")
    for (token in vocab.keys()) tokens[vocab.getInt(token)] = token
    val added = json.getJSONArray("added_tokens")
    for (i in 0 until added.length()) {
      val entry = added.getJSONObject(i)
      tokens[entry.getInt("id")] = entry.getString("content")
      if (entry.getBoolean("special")) special.add(entry.getInt("id"))
    }
  }

  fun decode(ids: List<Int>): String {
    val bytes = ByteArrayOutputStream()
    for (id in ids) {
      if (id in special) continue
      val token = tokens[id] ?: continue
      val decoded = token.map { BYTES[it] }
      if (decoded.all { it != null }) {
        decoded.forEach { bytes.write(it!!) }
      } else {
        bytes.write(token.toByteArray())
      }
    }
    // Every formula comes wrapped in \[ \].
    return bytes.toString("UTF-8").trim().removePrefix("\\[").removeSuffix("\\]").trim()
  }

  private companion object {
    /** The GPT-2 alphabet: printable bytes stand for themselves, the rest start at U+0100. */
    val BYTES: Map<Char, Int> = buildMap {
      var next = 256
      for (byte in 0..255) {
        val printable = byte in 33..126 || byte in 161..172 || byte in 174..255
        put((if (printable) byte else next++).toChar(), byte)
      }
    }
  }
}
