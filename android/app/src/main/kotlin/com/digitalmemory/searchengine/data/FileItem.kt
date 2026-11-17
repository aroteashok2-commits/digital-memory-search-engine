package com.digitalmemory.searchengine.data

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "indexed_files")
data class FileItem(
    @PrimaryKey(autoGenerate = true)
    val id: Long = 0,
    val uri: String,
    val filename: String,
    val mimeType: String,
    val extractedText: String,
    val tokenCount: Int,
    val hash: String,
    val sizeBytes: Long,
    val timestampMs: Long,
    val vectorEmbeddingJson: String
)

