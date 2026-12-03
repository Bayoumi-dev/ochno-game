package club.games.audio

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.SoundPool
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.net.URL

/**
 * Short game sounds, decoded ahead of time and mixed by Android's SoundPool: they start within
 * a frame or so of being asked for, many at once, each with its own pitch, loudness and side.
 */
class GameAudioModule : Module() {
  private var pool: SoundPool? = null
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val audio: AudioManager
    get() = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager

  override fun definition() = ModuleDefinition {
    Name("GameAudio")

    // Loads every sound; answers with their numbers (0 for one that can't be read).
    AsyncFunction("load") { uris: List<String>, promise: Promise ->
      val player = pool ?: newPool().also { pool = it }
      val ids = IntArray(uris.size)
      val waiting = HashSet<Int>()
      var listed = false
      val finish = {
        if (listed && waiting.isEmpty()) {
          player.setOnLoadCompleteListener(null)
          promise.resolve(ids.toList())
        }
      }
      val early = HashSet<Int>()
      player.setOnLoadCompleteListener { _, id, status ->
        synchronized(waiting) {
          if (status != 0) ids.indexOf(id).let { if (it >= 0) ids[it] = 0 }
          if (!waiting.remove(id)) early.add(id)
          finish()
        }
      }
      uris.forEachIndexed { i, uri ->
        val id = try {
          open(player, uri)
        } catch (e: Exception) {
          0
        }
        synchronized(waiting) {
          ids[i] = id
          if (id != 0 && !early.remove(id)) waiting.add(id)
        }
      }
      synchronized(waiting) {
        listed = true
        finish()
      }
    }

    // Starts a sound and answers with the number of this playing of it (0 if it couldn't).
    Function("play") { id: Int, left: Float, right: Float, rate: Float, priority: Int ->
      // On silent or vibrate the game stays quiet, as its other sounds do.
      if (audio.ringerMode != AudioManager.RINGER_MODE_NORMAL) 0
      else pool?.play(id, left, right, priority, 0, rate) ?: 0
    }

    Function("stop") { stream: Int ->
      pool?.stop(stream)
      Unit
    }

    OnActivityEntersBackground {
      pool?.autoPause()
    }

    OnActivityEntersForeground {
      pool?.autoResume()
    }

    OnDestroy {
      pool?.release()
      pool = null
    }
  }

  private fun newPool(): SoundPool = SoundPool.Builder()
    .setMaxStreams(20)
    .setAudioAttributes(
      AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_GAME)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build()
    )
    .build()

  /** In a release build a sound is a raw resource; in development it comes from Metro. */
  private fun open(player: SoundPool, uri: String): Int {
    if (uri.startsWith("http")) {
      val file = File(context.cacheDir, "sound-" + uri.hashCode().toUInt().toString(16) + ".wav")
      URL(uri).openStream().use { from -> file.outputStream().use { from.copyTo(it) } }
      return player.load(file.path, 1)
    }
    if (uri.startsWith("file://")) return player.load(uri.removePrefix("file://"), 1)
    val id = context.resources.getIdentifier(uri, "raw", context.packageName)
    return if (id == 0) 0 else player.load(context, id, 1)
  }
}
