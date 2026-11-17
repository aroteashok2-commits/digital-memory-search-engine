package com.digitalmemory.searchengine

import android.os.Bundle
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import com.digitalmemory.searchengine.data.AppDatabase
import com.digitalmemory.searchengine.search.LocalSearchEngine
import com.digitalmemory.searchengine.security.BiometricAuthHelper

class MainActivity : AppCompatActivity() {

    private lateinit var database: AppDatabase
    private lateinit var searchEngine: LocalSearchEngine
    private lateinit var biometricHelper: BiometricAuthHelper

    // Storage Access Framework Document Picker: User-Authorized Folders Only
    private val folderPickerLauncher = registerForActivityResult(
        ActivityResultContracts.OpenDocumentTree()
    ) { treeUri ->
        if (treeUri != null) {
            contentResolver.takePersistableUriPermission(
                treeUri,
                android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION
            )
            // Trigger local indexing of selected tree
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        database = AppDatabase.getInstance(this)
        searchEngine = LocalSearchEngine(database.fileItemDao())
        biometricHelper = BiometricAuthHelper(this)
    }

    fun launchUserFolderSelection() {
        folderPickerLauncher.launch(null)
    }
}

