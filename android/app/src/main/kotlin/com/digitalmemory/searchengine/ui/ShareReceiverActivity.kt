package com.digitalmemory.searchengine.ui

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import com.digitalmemory.searchengine.data.AppDatabase
import com.digitalmemory.searchengine.data.FileItem
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class ShareReceiverActivity : AppCompatActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        if (intent?.action == Intent.ACTION_SEND) {
            handleIncomingShare(intent)
        } else {
            finish()
        }
    }

    private fun handleIncomingShare(intent: Intent) {
        val mimeType = intent.type ?: ""
        val textExtra = intent.getStringExtra(Intent.EXTRA_TEXT)
        val streamUri = intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)

        CoroutineScope(Dispatchers.IO).launch {
            val database = AppDatabase.getInstance(applicationContext)
            val dao = database.fileItemDao()

            var savedName = "Shared_Memory_${System.currentTimeMillis()}"
            var extractedContent = ""

            if (!textExtra.isNullOrBlank()) {
                extractedContent = textExtra
                savedName = "Shared_Text_Snippet.txt"
            } else if (streamUri != null) {
                savedName = streamUri.lastPathSegment ?: "Shared_File"
                extractedContent = "Indexed shared attachment from: $streamUri"
            }

            val item = FileItem(
                uri = streamUri?.toString() ?: "content://shared/text/${System.currentTimeMillis()}",
                filename = savedName,
                mimeType = mimeType,
                extractedText = extractedContent,
                tokenCount = extractedContent.split("\\s+".toRegex()).size,
                hash = "hash_${System.currentTimeMillis()}",
                sizeBytes = extractedContent.length.toLong(),
                timestampMs = System.currentTimeMillis(),
                vectorEmbeddingJson = "[]"
            )

            dao.insertFile(item)

            withContext(Dispatchers.Main) {
                Toast.makeText(
                    applicationContext,
                    "Saved to Digital Memory: $savedName",
                    Toast.LENGTH_SHORT
                ).show()
                finish()
            }
        }
    }
}

