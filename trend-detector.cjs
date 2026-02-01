/**
 * Trend Detector Module
 * Uses vector search to detect trending topics across memory files
 */

const fs = require('fs');
const path = require('path');

/**
 * Get memory files from the last N days
 * @param {number} days - Number of days to look back
 * @returns {Array} List of file paths and their content
 */
function getRecentMemoryFiles(days) {
  const memoryDir = path.join(process.cwd(), 'memory');
  
  if (!fs.existsSync(memoryDir)) {
    console.log('Memory directory not found');
    return [];
  }

  const files = fs.readdirSync(memoryDir);
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - days);
  const cutoffTimestamp = cutoffDate.getTime();

  const recentFiles = [];

  for (const file of files) {
    if (!file.match(/^\d{4}-\d{2}-\d{2}\.md$/)) {
      continue; // Skip non-memory files
    }

    const fileDate = file.replace('.md', '');
    const fileTimestamp = new Date(fileDate).getTime();

    if (fileTimestamp >= cutoffTimestamp) {
      const filePath = path.join(memoryDir, file);
      const content = fs.readFileSync(filePath, 'utf-8');
      recentFiles.push({
        date: fileDate,
        content,
        filePath
      });
    }
  }

  return recentFiles.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Extract topics/keywords from content using simple NLP
 * @param {string} content - Text content
 * @returns {Array} List of extracted terms
 */
function extractTopics(content) {
  // Remove markdown formatting
  const cleanContent = content
    .replace(/```[\s\S]*?```/g, '') // Remove code blocks
    .replace(/`[^`]+`/g, '') // Remove inline code
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // Remove links, keep text
    .replace(/[#*_~]/g, '') // Remove markdown characters
    .toLowerCase();

  // Common stop words to filter out
  const stopWords = new Set([
    'the', 'a', 'an', 'and', 'or', 'but', 'is', 'are', 'was', 'were',
    'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did',
    'will', 'would', 'could', 'should', 'may', 'might', 'must', 'shall',
    'can', 'need', 'to', 'of', 'in', 'for', 'on', 'with', 'at', 'by',
    'from', 'as', 'into', 'through', 'during', 'before', 'after',
    'above', 'below', 'between', 'under', 'again', 'further', 'then',
    'once', 'here', 'there', 'when', 'where', 'why', 'how', 'all',
    'each', 'few', 'more', 'most', 'other', 'some', 'such', 'no',
    'nor', 'not', 'only', 'own', 'same', 'so', 'than', 'too', 'very',
    'just', 'also', 'now', 'this', 'that', 'these', 'those', 'i', 'you',
    'he', 'she', 'it', 'we', 'they', 'what', 'which', 'who', 'whom',
    'its', 'his', 'her', 'their', 'our', 'my', 'your', 'me', 'him',
    'us', 'them', 'this', 'that', 'these', 'those', 'am', 'if', 'because',
    'about', 'get', 'got', 'getting', 'like', 'dont', "don't", 'really',
    'something', 'anything', 'everything', 'nothing', 'someone', 'anyone'
  ]);

  // Extract words (2+ characters, alphanumeric)
  const words = cleanContent.match(/\b[a-z]{2,}\b/g) || [];
  
  // Filter stop words and count
  const wordCount = {};
  for (const word of words) {
    if (!stopWords.has(word) && !word.match(/^\d+$/)) {
      wordCount[word] = (wordCount[word] || 0) + 1;
    }
  }

  // Return sorted by frequency
  return Object.entries(wordCount)
    .sort((a, b) => b[1] - a[1])
    .map(([word, count]) => ({ word, count }));
}

/**
 * Calculate similarity between two sets of topics
 * @param {Array} topics1 - First topic list with counts
 * @param {Array} topics2 - Second topic list with counts
 * @returns {number} Similarity score (0-1)
 */
function calculateSimilarity(topics1, topics2) {
  const set1 = new Set(topics1.map(t => t.word));
  const set2 = new Set(topics2.map(t => t.word));

  const intersection = new Set([...set1].filter(x => set2.has(x)));
  const union = new Set([...set1, ...set2]);

  if (union.size === 0) return 0;
  return intersection.size / union.size;
}

/**
 * Group similar days together based on topic overlap
 * @param {Array} files - Memory files with content
 * @param {number} similarityThreshold - Threshold for considering days similar
 * @returns {Array} Clusters of similar days
 */
function clusterDaysByTopics(files, similarityThreshold = 0.3) {
  const clusters = [];
  const assigned = new Set();

  for (let i = 0; i < files.length; i++) {
    if (assigned.has(i)) continue;

    const currentTopics = extractTopics(files[i].content);
    const cluster = {
      days: [files[i].date],
      topics: currentTopics,
      totalContent: files[i].content
    };

    assigned.add(i);

    for (let j = i + 1; j < files.length; j++) {
      if (assigned.has(j)) continue;

      const otherTopics = extractTopics(files[j].content);
      const similarity = calculateSimilarity(currentTopics, otherTopics);

      if (similarity >= similarityThreshold) {
        cluster.days.push(files[j].date);
        cluster.totalContent += '\n' + files[j].content;
        assigned.add(j);
      }
    }

    clusters.push(cluster);
  }

  return clusters;
}

/**
 * Detect trends across memory files
 * @param {Object} options - Detection options
 * @returns {Array} Detected trends
 */
async function detectTrends({ days = 7, minFrequency = 2 }) {
  // Get recent memory files
  const files = getRecentMemoryFiles(days);

  if (files.length === 0) {
    console.log('No recent memory files found');
    return [];
  }

  console.log(`Found ${files.length} memory files to analyze`);

  // Extract topics from each file
  const allTopics = files.map(file => ({
    date: file.date,
    topics: extractTopics(file.content)
  }));

  // Aggregate all topics across all files
  const aggregatedTopics = {};
  for (const fileTopics of allTopics) {
    for (const topic of fileTopics.topics) {
      if (!aggregatedTopics[topic.word]) {
        aggregatedTopics[topic.word] = {
          word: topic.word,
          count: 0,
          days: new Set()
        };
      }
      aggregatedTopics[topic.word].count += topic.count;
      aggregatedTopics[topic.word].days.add(fileTopics.date);
    }
  }

  // Filter by minimum frequency
  const frequentTopics = Object.values(aggregatedTopics)
    .filter(topic => topic.days.size >= minFrequency)
    .sort((a, b) => b.count - a.count);

  console.log(`Found ${frequentTopics.length} topics with frequency >= ${minFrequency}`);

  // Detect related topic clusters
  const clusters = clusterDaysByTopics(files, 0.25);

  // Build trend results
  const trends = [];
  
  // Top recurring topics
  for (const topic of frequentTopics.slice(0, 20)) {
    trends.push({
      type: 'recurring_topic',
      topic: topic.word,
      totalMentions: topic.count,
      daysMentioned: topic.days.size,
      relatedTopics: findRelatedTopics(topic.word, frequentTopics)
    });
  }

  // Topic clusters
  for (const cluster of clusters) {
    if (cluster.days.length >= 2) {
      const clusterTopics = extractTopics(cluster.totalContent)
        .filter(t => t.count >= 3)
        .slice(0, 5)
        .map(t => t.word);
      
      if (clusterTopics.length > 0) {
        trends.push({
          type: 'topic_cluster',
          topic: clusterTopics[0],
          clusterDays: cluster.days,
          relatedTopics: clusterTopics.slice(1),
          significance: cluster.days.length
        });
      }
    }
  }

  // Sort by significance
  trends.sort((a, b) => {
    const scoreA = a.totalMentions || a.significance || 0;
    const scoreB = b.totalMentions || b.significance || 0;
    return scoreB - scoreA;
  });

  return trends;
}

/**
 * Find topics related to a given topic
 * @param {string} topic - The main topic
 * @param {Array} allTopics - List of all topics
 * @returns {Array} Related topics
 */
function findRelatedTopics(topic, allTopics) {
  // Simple co-occurrence detection based on shared words
  // In a real implementation, this would use vector embeddings
  const related = allTopics
    .filter(t => t.word !== topic)
    .filter(t => {
      // Check for common prefixes, suffixes, or shared substrings
      return t.word.startsWith(topic.substring(0, 3)) ||
             topic.startsWith(t.word.substring(0, 3)) ||
             t.word.includes(topic) ||
             topic.includes(t.word);
    })
    .slice(0, 5)
    .map(t => t.word);

  return related;
}

module.exports = {
  getRecentMemoryFiles,
  extractTopics,
  detectTrends,
  findRelatedTopics,
  calculateSimilarity,
  clusterDaysByTopics
};
