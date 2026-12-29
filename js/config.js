/**
 * Result portal configuration.
 *
 * dataFiles lists every CSV that should be searched for a register number.
 * Static hosting cannot list folders, so add new CSV files here explicitly.
 * Each lookup re-fetches these files, so replacing a CSV takes effect
 * without rebuilding or restarting anything.
 */
export const CONFIG = Object.freeze({
  dataFiles: ['./result.csv'],

  lookupLabel: 'Register Number',
  lookupPlaceholder: 'Enter your register number',

  disclaimer:
    'The results published here are for immediate information to the examinees. This cannot be treated as original mark sheets.',
});
