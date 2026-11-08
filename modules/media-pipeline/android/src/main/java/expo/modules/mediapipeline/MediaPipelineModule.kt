package expo.modules.mediapipeline

import android.graphics.Bitmap
import android.graphics.Matrix
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileOutputStream
import kotlin.math.min
import kotlin.math.roundToInt

class MediaPipelineModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MediaPipeline")

    // File dimensions / duration / size / color metadata for upload validation.
    // Zeroes mean "provider gave nothing" (not an error); invalid URIs throw.
    // NOTE: verify on a real EAS dev build — native code is not compiled by CI here.
    AsyncFunction("getVideoMetadata") { uri: String ->
      val context = appContext.reactContext
        ?: throw IllegalStateException("MediaPipeline: react context unavailable")
      val parsed = Uri.parse(uri)
      val retriever = MediaMetadataRetriever()
      try {
        retriever.setDataSource(context, parsed)
        val width =
          retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
        val height =
          retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
        val durationMs =
          retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
        val trackInfo = readTrackInfo(context, parsed)
        mapOf(
          "width" to width,
          "height" to height,
          "durationMs" to durationMs,
          "fileSize" to queryFileSize(context, parsed),
          "rotationDegrees" to extractRotation(retriever),
          "codec" to trackInfo.codec,
          "bitDepth" to trackInfo.bitDepth,
          "isHdr" to extractIsHdr(retriever),
          "hasAudio" to trackInfo.hasAudio
        )
      } finally {
        try {
          retriever.release()
        } catch (_: Exception) {
          // Best effort — the retriever is unreachable either way.
        }
      }
    }

    // Extract a JPEG frame from a local video at `timeMs`.
    // Used for the final cover, generated from the exported MP4.
    AsyncFunction("generateThumbnail") { options: Map<String, Any?> ->
      val context = appContext.reactContext
        ?: throw IllegalStateException("MediaPipeline: react context unavailable")
      val inputPath = options["inputPath"] as? String
        ?: throw IllegalArgumentException("MediaPipeline: missing inputPath")
      val outputPath = options["outputPath"] as? String
        ?: throw IllegalArgumentException("MediaPipeline: missing outputPath")
      val timeMs = (options["timeMs"] as? Number)?.toLong() ?: 0L
      val maxWidth = (options["maxWidth"] as? Number)?.toInt() ?: 0
      val maxHeight = (options["maxHeight"] as? Number)?.toInt() ?: 0
      val quality = ((options["quality"] as? Number)?.toDouble() ?: 0.85).coerceIn(0.0, 1.0)

      val retriever = MediaMetadataRetriever()
      try {
        retriever.setDataSource(context, Uri.parse(inputPath))
        val frame = retriever.getFrameAtTime(
          timeMs * 1000L,
          MediaMetadataRetriever.OPTION_CLOSEST
        ) ?: throw IllegalStateException("MediaPipeline: no frame at ${timeMs}ms")

        val rotated = rotateBitmap(frame, extractRotation(retriever))
        val scaled = scaleBitmap(rotated, maxWidth, maxHeight)
        val output = File(uriToPath(outputPath))
        output.parentFile?.mkdirs()
        FileOutputStream(output).use { stream ->
          val ok = scaled.compress(
            Bitmap.CompressFormat.JPEG,
            (quality * 100).roundToInt().coerceIn(0, 100),
            stream
          )
          if (!ok) {
            throw IllegalStateException("MediaPipeline: cannot encode thumbnail")
          }
        }

        mapOf(
          "width" to scaled.width,
          "height" to scaled.height,
          "fileSize" to output.length()
        )
      } finally {
        try {
          retriever.release()
        } catch (_: Exception) {
          // Best effort.
        }
      }
    }
  }

  private data class TrackInfo(
    val codec: String?,
    val bitDepth: Int?,
    val hasAudio: Boolean
  )

  private fun readTrackInfo(context: android.content.Context, uri: Uri): TrackInfo {
    val extractor = MediaExtractor()
    var codec: String? = null
    var bitDepth: Int? = null
    var hasAudio = false

    try {
      extractor.setDataSource(context, uri, null)
      for (index in 0 until extractor.trackCount) {
        val format = extractor.getTrackFormat(index)
        val mime = format.getString(MediaFormat.KEY_MIME)?.lowercase() ?: continue
        when {
          mime.startsWith("video/") -> {
            codec = normalizeCodec(mime)
            bitDepth = readBitDepth(format)
          }
          mime.startsWith("audio/") -> hasAudio = true
        }
      }
    } catch (_: Exception) {
      // Metadata stays partial; callers sanitize.
    } finally {
      try {
        extractor.release()
      } catch (_: Exception) {
        // Best effort.
      }
    }

    return TrackInfo(codec = codec, bitDepth = bitDepth, hasAudio = hasAudio)
  }

  private fun readBitDepth(format: MediaFormat): Int? {
    return try {
      // Not exposed as a MediaFormat constant on all API levels; some
      // devices still publish the platform key for 10-bit video.
      if (format.containsKey("bits-per-sample")) {
        val bits = format.getInteger("bits-per-sample")
        if (bits == 8 || bits == 10) bits else null
      } else {
        null
      }
    } catch (_: Exception) {
      null
    }
  }

  private fun normalizeCodec(mime: String): String {
    return when (mime) {
      "video/avc" -> "h264"
      "video/hevc" -> "hevc"
      "video/x-vnd.on2.vp9" -> "vp9"
      "video/av01" -> "av1"
      else -> mime.substringAfter('/', mime)
    }
  }

  private fun extractRotation(retriever: MediaMetadataRetriever): Int {
    val rotation =
      retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull()
        ?: 0
    val normalized = ((rotation % 360) + 360) % 360
    return if (normalized == 0 || normalized == 90 || normalized == 180 || normalized == 270) {
      normalized
    } else {
      0
    }
  }

  private fun extractIsHdr(retriever: MediaMetadataRetriever): Boolean? {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return null
    val transfer =
      retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_COLOR_TRANSFER)
        ?.toIntOrNull()
        ?: return null
    return when (transfer) {
      MediaFormat.COLOR_TRANSFER_ST2084,
      MediaFormat.COLOR_TRANSFER_HLG -> true
      else -> false
    }
  }

  private fun rotateBitmap(bitmap: Bitmap, rotation: Int): Bitmap {
    if (rotation == 0) return bitmap
    val matrix = Matrix().apply { postRotate(rotation.toFloat()) }
    return Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true)
  }

  private fun scaleBitmap(bitmap: Bitmap, maxWidth: Int, maxHeight: Int): Bitmap {
    if (maxWidth <= 0 || maxHeight <= 0) return bitmap
    val scale = min(
      maxWidth.toDouble() / bitmap.width,
      maxHeight.toDouble() / bitmap.height
    )
    if (scale >= 1.0) return bitmap
    return Bitmap.createScaledBitmap(
      bitmap,
      (bitmap.width * scale).roundToInt().coerceAtLeast(1),
      (bitmap.height * scale).roundToInt().coerceAtLeast(1),
      true
    )
  }

  private fun uriToPath(uri: String): String {
    return if (uri.startsWith("file://")) Uri.parse(uri).path ?: uri else uri
  }

  private fun queryFileSize(context: android.content.Context, uri: Uri): Long? {
    try {
      context.contentResolver.query(uri, null, null, null, null)?.use { cursor ->
        val index = cursor.getColumnIndex(OpenableColumns.SIZE)
        if (index != -1 && cursor.moveToFirst() && !cursor.isNull(index)) {
          return cursor.getLong(index)
        }
      }
    } catch (_: Exception) {
      // Fall through to a direct file check.
    }

    return try {
      val file = uri.path?.let { File(it) }
      file?.length()?.takeIf { it > 0 }
    } catch (_: Exception) {
      null
    }
  }
}
