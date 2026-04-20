/**
 * Rule-based risk scoring for Salesforce metadata patterns.
 * Returns a numeric score (0–100) and matched signals.
 * The LLM layer refines this with deeper contextual reasoning.
 */

const HIGH_RISK_PATTERNS = [
  // Trigger changes always carry deployment risk
  { pattern: /\btrigger\b/i, label: "Apex Trigger modification", score: 30 },
  // CPQ objects are highly sensitive
  { pattern: /QuoteLineItem|Quote\b|SBQQ__|CPQ/i, label: "CPQ object reference", score: 25 },
  // Batch/queueable jobs can cause governor limit failures
  { pattern: /Database\.executeBatch|Queueable|Schedulable/i, label: "Async job pattern", score: 15 },
  // DML inside loops = potential limit breach
  { pattern: /for\s*\(.*\)\s*\{[^}]*(?:insert|update|delete|upsert)/is, label: "DML inside loop", score: 20 },
  // SOQL inside loops
  { pattern: /for\s*\(.*\)\s*\{[^}]*\[SELECT/is, label: "SOQL inside loop", score: 20 },
  // Validation rule XML
  { pattern: /ValidationRule|validationRules/i, label: "Validation rule change", score: 10 },
  // Process Builder / Flow
  { pattern: /Flow|ProcessBuilder|process_builder/i, label: "Flow or Process Builder", score: 15 },
  // Hard-coded IDs
  { pattern: /['"][a-zA-Z0-9]{15,18}['"]/g, label: "Possible hard-coded Salesforce ID", score: 10 },
  // Without sharing — security concern
  { pattern: /without\s+sharing/i, label: "without sharing class", score: 10 },
  // Field deletion in object XML
  { pattern: /<deprecated>true<\/deprecated>/i, label: "Deprecated field detected", score: 15 },
];

const MEDIUM_RISK_PATTERNS = [
  { pattern: /with\s+sharing/i, label: "Sharing model change", score: 5 },
  { pattern: /\@future/i, label: "@future method", score: 5 },
  { pattern: /RestResource|HttpGet|HttpPost/i, label: "REST endpoint modification", score: 8 },
  { pattern: /lwc:|lightning-/i, label: "LWC component change", score: 5 },
  { pattern: /CustomField|customField/i, label: "Custom field reference", score: 5 },
  { pattern: /Permission|PermissionSet/i, label: "Permission change", score: 8 },
];

/**
 * Score file content against known risk patterns.
 * Returns { score, signals } where score is 0-100 and signals is an array of matched labels.
 */
export function scoreContent(content, filename = "") {
  let totalScore = 0;
  const signals = [];

  // Check high-risk patterns
  for (const rule of HIGH_RISK_PATTERNS) {
    if (rule.pattern.test(content)) {
      totalScore += rule.score;
      signals.push({ label: rule.label, severity: "HIGH", score: rule.score });
      // Reset lastIndex for global regex
      if (rule.pattern.global) rule.pattern.lastIndex = 0;
    }
  }

  // Check medium-risk patterns
  for (const rule of MEDIUM_RISK_PATTERNS) {
    if (rule.pattern.test(content)) {
      totalScore += rule.score;
      signals.push({ label: rule.label, severity: "MEDIUM", score: rule.score });
    }
  }

  // Filename-based heuristics
  if (/Trigger\.(cls|trigger)$/i.test(filename)) {
    totalScore += 15;
    signals.push({ label: "Trigger file", severity: "HIGH", score: 15 });
  }
  if (/\.flow-meta\.xml$/i.test(filename)) {
    totalScore += 10;
    signals.push({ label: "Flow metadata file", severity: "MEDIUM", score: 10 });
  }
  if (/\.object-meta\.xml$/i.test(filename)) {
    totalScore += 8;
    signals.push({ label: "Object metadata file", severity: "MEDIUM", score: 8 });
  }

  // Clamp to 0-100
  const score = Math.min(totalScore, 100);

  return { score, signals };
}

/**
 * Derive a risk level label from a numeric score.
 */
export function scoreToLevel(score) {
  if (score >= 50) return "HIGH";
  if (score >= 20) return "MEDIUM";
  return "LOW";
}
