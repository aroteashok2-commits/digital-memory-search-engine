package com.digitalmemory.searchengine.search

import com.digitalmemory.searchengine.data.FileItem
import com.digitalmemory.searchengine.data.FileItemDao

class LocalSearchEngine(private val dao: FileItemDao) {

    suspend fun search(query: String): List<SearchResult> {
        if (query.isBlank()) return emptyList()

        val clean = query.trim().lowercase()
        val all = dao.getAllFiles()
        val tokens = clean.split("\\s+".toRegex()).filter { it.length >= 2 }

        val results = mutableListOf<SearchResult>()

        for (item in all) {
            val haystack = (item.filename + " " + item.extractedText).lowercase()
            var score = 0.0

            for (t in tokens) {
                if (haystack.contains(t)) {
                    score += 2.0
                }
            }

            if (score > 0) {
                results.add(
                    SearchResult(
                        file = item,
                        score = score,
                        snippet = createSnippet(item.extractedText, tokens)
                    )
                )
            }
        }

        return results.sortedByDescending { it.score }
    }

    private fun createSnippet(text: String, tokens: List<String>): String {
        val lower = text.lowercase()
        var idx = -1
        for (t in tokens) {
            val found = lower.indexOf(t)
            if (found != -1) {
                idx = found
                break
            }
        }
        val start = if (idx > 30) idx - 30 else 0
        val end = Math.min(text.length, start + 160)
        var snip = text.substring(start, end).trim()
        if (start > 0) snip = "...$snip"
        if (end < text.length) snip = "$snip..."
        return snip
    }
}

data class SearchResult(
    val file: FileItem,
    val score: Double,
    val snippet: String
)

