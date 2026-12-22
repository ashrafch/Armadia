package expo.modules.cutout

import android.graphics.Bitmap
import android.net.Uri
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.segmentation.subject.SubjectSegmentation
import com.google.mlkit.vision.segmentation.subject.SubjectSegmenterOptions
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.util.UUID
import java.util.concurrent.TimeUnit

class CutoutModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("Cutout")

    AsyncFunction("extractSubject") Coroutine { uri: String ->
      return@Coroutine withContext(Dispatchers.IO) { extractForeground(uri) }
    }
  }

  private fun extractForeground(uri: String): String {
    val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
    val image = try {
      InputImage.fromFilePath(context, Uri.parse(uri))
    } catch (error: Exception) {
      throw CutoutUnreadableImageException(error)
    }

    val options = SubjectSegmenterOptions.Builder().enableForegroundBitmap().build()
    val foreground = SubjectSegmentation.getClient(options).use { segmenter ->
      try {
        // The timeout covers the first run, when Play services may still be fetching the model.
        Tasks.await(segmenter.process(image), 30, TimeUnit.SECONDS).foregroundBitmap
      } catch (error: Exception) {
        throw CutoutUnsupportedException(error)
      }
    } ?: throw CutoutNoSubjectException()

    val output = File(context.cacheDir, "cutout-${UUID.randomUUID()}.png")
    output.outputStream().use { foreground.compress(Bitmap.CompressFormat.PNG, 100, it) }
    return Uri.fromFile(output).toString()
  }
}

internal class CutoutUnsupportedException(cause: Throwable) :
  CodedException("ERR_CUTOUT_UNSUPPORTED", "Foreground extraction is not available on this device", cause)

internal class CutoutUnreadableImageException(cause: Throwable) :
  CodedException("ERR_CUTOUT_UNREADABLE", "The image could not be read", cause)

internal class CutoutNoSubjectException :
  CodedException("ERR_CUTOUT_NO_SUBJECT", "No foreground subject was found", null)
