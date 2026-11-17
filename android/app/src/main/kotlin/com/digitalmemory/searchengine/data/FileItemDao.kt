package com.digitalmemory.searchengine.data

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query

@Dao
interface FileItemDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertFile(item: FileItem): Long

    @Query("SELECT * FROM indexed_files WHERE uri = :uri LIMIT 1")
    suspend fun getByUri(uri: String): FileItem?

    @Query("SELECT * FROM indexed_files WHERE hash = :hash LIMIT 1")
    suspend fun getByHash(hash: String): FileItem?

    @Query("SELECT * FROM indexed_files ORDER BY timestampMs DESC")
    suspend fun getAllFiles(): List<FileItem>

    @Query("SELECT * FROM indexed_files WHERE extractedText LIKE '%' || :query || '%' OR filename LIKE '%' || :query || '%'")
    suspend fun searchLexical(query: String): List<FileItem>

    @Query("DELETE FROM indexed_files WHERE uri = :uri")
    suspend fun deleteByUri(uri: String): Int

    @Query("DELETE FROM indexed_files")
    suspend fun clearAll()
}

