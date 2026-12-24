package expo.modules.cutout

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Matrix
import android.net.Uri
import androidx.exifinterface.media.ExifInterface
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.common.moduleinstall.ModuleInstall
import com.google.android.gms.common.moduleinstall.ModuleInstallRequest
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.segmentation.subject.SubjectSegmentation
import com.google.mlkit.vision.segmentation.subject.SubjectSegmenter
import com.google.mlkit.vision.segmentation.subject.SubjectSegmenterOptions
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException
import java.util.UUID
import java.util.concurrent.TimeUnit
import kotlin.math.max

private const val MAX_SIDE = 2048
private const val MODEL_WAIT_SECONDS = 15
private const val STALE_AFTER_MS = 10 * 60 * 1000L

class CutoutModule : Module() {
  /** One photo at a time: each one keeps several uncompressed bitmaps in memory. */
  private val mutex = Mutex()

  /** Only the first photo waits for the model, so an offline device is not slowed down every time. */
  private var hasWaitedForModel = false

  override fun definition() = ModuleDefinition {
    Name("Cutout")

    AsyncFunction("extractSubject") Coroutine { uri: String ->
      return@Coroutine mutex.withLock {
        withContext(Dispatchers.IO) { extractForeground(Uri.parse(uri)) }
      }
    }
  }

  private suspend fun extractForeground(source: Uri): String {
    val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
    val status = GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(context)
    if (status != ConnectionResult.SUCCESS) {
      throw CutoutUnsupportedException(null)
    }

    val options = SubjectSegmenterOptions.Builder().enableForegroundBitmap().build()
    return SubjectSegmentation.getClient(options).use { segmenter ->
      awaitModel(context, segmenter)
      val photo = decodePhoto(context, source)
      val foreground = try {
        Tasks.await(segmenter.process(InputImage.fromBitmap(photo, 0)), 30, TimeUnit.SECONDS).foregroundBitmap
      } catch (error: Exception) {
        throw CutoutFailedException(error)
      }
      if (foreground == null || !hasSubject(foreground)) {
        throw CutoutNoSubjectException()
      }
      Uri.fromFile(savePng(foreground)).toString()
    }
  }

  /** ML Kit fails at once while Play services is still downloading the model, so readiness is checked first. */
  private suspend fun awaitModel(context: Context, segmenter: SubjectSegmenter) {
    val modules = ModuleInstall.getClient(context)

    fun isReady() = try {
      Tasks.await(modules.areModulesAvailable(segmenter), 10, TimeUnit.SECONDS).areModulesAvailable()
    } catch (error: Exception) {
      throw CutoutUnsupportedException(error)
    }

    if (isReady()) return
    modules.installModules(ModuleInstallRequest.newBuilder().addApi(segmenter).build())
    if (!hasWaitedForModel) {
      hasWaitedForModel = true
      repeat(MODEL_WAIT_SECONDS) {
        delay(1000)
        if (isReady()) return
      }
    }
    throw CutoutModelPendingException()
  }

  /** Decodes the photo upright and at most [MAX_SIDE] pixels long. */
  private fun decodePhoto(context: Context, source: Uri): Bitmap {
    try {
      val resolver = context.contentResolver
      val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      resolver.openInputStream(source)?.use { BitmapFactory.decodeStream(it, null, bounds) }

      // Skips pixels while decoding, so a 48 MP photo is never fully in memory.
      val sampling = BitmapFactory.Options().apply {
        inSampleSize = Integer.highestOneBit(max(bounds.outWidth, bounds.outHeight) / MAX_SIDE).coerceAtLeast(1)
      }
      val sampled = resolver.openInputStream(source)?.use { BitmapFactory.decodeStream(it, null, sampling) }
        ?: throw IOException("Unsupported image")

      val exif = resolver.openInputStream(source)?.use { ExifInterface(it) }
      val scale = MAX_SIDE.toFloat() / max(sampled.width, sampled.height)
      val transform = Matrix().apply {
        if (scale < 1f) postScale(scale, scale)
        if (exif?.isFlipped == true) postScale(-1f, 1f)
        postRotate((exif?.rotationDegrees ?: 0).toFloat())
      }
      return Bitmap.createBitmap(sampled, 0, 0, sampled.width, sampled.height, transform, true)
    } catch (error: Exception) {
      throw CutoutUnreadableImageException(error)
    }
  }

  /** The segmenter answers with a fully transparent bitmap when it finds nothing. */
  private fun hasSubject(foreground: Bitmap): Boolean {
    val side = 64
    val pixels = IntArray(side * side)
    Bitmap.createScaledBitmap(foreground, side, side, true).getPixels(pixels, 0, side, 0, 0, side, side)
    return pixels.count { Color.alpha(it) > 127 } > 8
  }

  private fun savePng(image: Bitmap): File {
    val folder = File(appContext.cacheDirectory, "cutout")
    folder.mkdirs()
    // The app copies each result right away, so older files are leftovers.
    val limit = System.currentTimeMillis() - STALE_AFTER_MS
    folder.listFiles()?.filter { it.lastModified() < limit }?.forEach { it.delete() }

    val output = File(folder, "${UUID.randomUUID()}.png")
    try {
      val saved = output.outputStream().use { image.compress(Bitmap.CompressFormat.PNG, 100, it) }
      if (!saved) throw IOException("The image could not be encoded")
    } catch (error: IOException) {
      output.delete()
      throw CutoutFailedException(error)
    }
    return output
  }
}

internal class CutoutUnsupportedException(cause: Throwable?) :
  CodedException("ERR_CUTOUT_UNSUPPORTED", "Foreground extraction needs up-to-date Google Play services", cause)

internal class CutoutModelPendingException :
  CodedException("ERR_CUTOUT_MODEL_PENDING", "The segmentation model is still being downloaded", null)

internal class CutoutUnreadableImageException(cause: Throwable) :
  CodedException("ERR_CUTOUT_UNREADABLE", "The image could not be read", cause)

internal class CutoutNoSubjectException :
  CodedException("ERR_CUTOUT_NO_SUBJECT", "No foreground subject was found", null)

internal class CutoutFailedException(cause: Throwable) :
  CodedException("ERR_CUTOUT_FAILED", "The subject could not be extracted", cause)
