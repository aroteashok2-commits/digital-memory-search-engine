package com.digitalmemory.searchengine.worker

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkerParameters
import com.digitalmemory.searchengine.data.AppDatabase
import java.util.concurrent.TimeUnit

class IndexingWorker(
    appContext: Context,
    workerParams: WorkerParameters
) : CoroutineWorker(appContext, workerParams) {

    override suspend fun doWork(): Result {
        val database = AppDatabase.getInstance(applicationContext)
        val dao = database.fileItemDao()

        return try {
            // Periodic background reconciliation job
            // Enforced via Android WorkManager constraints: requires charging + battery not low
            val existing = dao.getAllFiles()
            // In a real device, query MediaStore for newly added Screenshots & Downloads
            Result.success()
        } catch (e: Exception) {
            Result.retry()
        }
    }

    companion object {
        fun buildPeriodicWorkRequest() =
            PeriodicWorkRequestBuilder<IndexingWorker>(24, TimeUnit.HOURS)
                .setConstraints(
                    Constraints.Builder()
                        .setRequiresCharging(true)
                        .setRequiresBatteryNotLow(true)
                        .build()
                )
                .build()
    }
}

