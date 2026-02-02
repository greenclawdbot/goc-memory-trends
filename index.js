/**
 * Memory Trends Skill
 * Detects trending topics across memory files using vector search
 */

const fs = require('fs');
const path = require('path');

const SKILL_NAME = 'goc-memory-trends';
const SKILL_VERSION = '1.0.0';

// Skill metadata for registration
const metadata = {
  name: SKILL_NAME,
  version: SKILL_VERSION,
  description: 'Detect trending topics across memory files using vector search',
  triggers: ['cron:weekly', 'manual'],
  parameters: {
    days: {
      type: 'number',
      default: 7,
      description: 'Number of days to analyze'
    },
    minFrequency: {
      type: 'number',
      default: 2,
      description: 'Minimum occurrences to consider as a trend'
    },
    outputFile: {
      type: 'string',
      default: 'MEMORY.md',
      description: 'File to update with trending patterns'
    }
  }
};

/**
 * Main skill execution function
 * @param {Object} args - Skill arguments
 * @returns {Object} Skill result
 */
async function execute(args = {}) {
  const days = args.days || 7;
  const minFrequency = args.minFrequency || 2;
  const outputFile = args.outputFile || 'MEMORY.md';

  console.log(`[${SKILL_NAME}] Analyzing memory files from last ${days} days...`);

  try {
    // Import modules
    const { detectTrends } = require('./trend-detector.cjs');
    const { updateMemoryFile } = require('./memory-updater.cjs');

    // Detect trends
    const trends = await detectTrends({ days, minFrequency });
    
    if (trends.length === 0) {
      console.log(`[${SKILL_NAME}] No trending patterns detected.`);
      return { success: true, trends: [], message: 'No trends found' };
    }

    console.log(`[${SKILL_NAME}] Found ${trends.length} trending patterns.`);
    
    // Update MEMORY.md
    const result = await updateMemoryFile({ trends, outputFile });
    
    console.log(`[${SKILL_NAME}] Updated ${outputFile} with trending patterns.`);
    
    return {
      success: true,
      trends,
      message: `Found ${trends.length} trending patterns and updated ${outputFile}`
    };
  } catch (error) {
    console.error(`[${SKILL_NAME}] Error:`, error.message);
    return {
      success: false,
      error: error.message
    };
  }
}

// Export skill interface
module.exports = {
  metadata,
  execute,
  name: SKILL_NAME,
  version: SKILL_VERSION
};
