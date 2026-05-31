const fs = require('fs');
const path = require('path');
const os = require('os');

const PLANS_DIR = path.join(os.homedir(), '.claude', 'plans');
const MARKER_FILE = '.aidp-plan-reviewed';

/**
 * Required plan-reviewer models per professionalism tier.
 */
const REQUIRED_REVIEWERS = {
  personal: ['haiku'],
  business: ['haiku', 'sonnet'],
  enterprise: ['sonnet', 'opus'],
};

/**
 * Find the most recently modified plan file in ~/.claude/plans/.
 * Returns the absolute path or null if no plan files exist.
 */
function findMostRecentPlanFile() {
  if (!fs.existsSync(PLANS_DIR)) return null;

  let files;
  try {
    files = fs.readdirSync(PLANS_DIR)
      .filter(f => f.endsWith('.md'))
      .map(f => {
        const full = path.join(PLANS_DIR, f);
        return { path: full, mtime: fs.statSync(full).mtimeMs };
      })
      .sort((a, b) => b.mtime - a.mtime);
  } catch {
    return null;
  }

  return files.length > 0 ? files[0].path : null;
}

module.exports = {
  PLANS_DIR,
  MARKER_FILE,
  REQUIRED_REVIEWERS,
  findMostRecentPlanFile,
};
