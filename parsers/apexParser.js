/**
 * Apex parser — extracts structural elements from .cls and .trigger files
 * using string-based pattern matching (no full AST required for MVP).
 */

/**
 * Parse an Apex file and return extracted metadata.
 * @param {string} content  - raw file content
 * @param {string} filename - file name for context
 * @returns {ApexMetadata}
 */
export function parseApex(content, filename = "") {
  const meta = {
    type: filename.endsWith(".trigger") ? "Trigger" : "Class",
    name: extractName(content, filename),
    sharingModel: extractSharingModel(content),
    implements: extractImplements(content),
    extends: extractExtends(content),
    methods: extractMethods(content),
    soqlQueries: extractSOQL(content),
    dmlOperations: extractDML(content),
    annotations: extractAnnotations(content),
    referencesSObjects: extractSObjectRefs(content),
    hasBulkPattern: checkBulkPattern(content),
    hasDMLInLoop: checkDMLInLoop(content),
    hasSOQLInLoop: checkSOQLInLoop(content),
    triggerEvents: filename.endsWith(".trigger") ? extractTriggerEvents(content) : [],
    cpqReferences: extractCPQRefs(content),
    asyncPatterns: extractAsyncPatterns(content),
  };

  return meta;
}

function extractName(content, filename) {
  // Try to extract from class/trigger declaration
  const classMatch = content.match(/(?:public|private|global)\s+(?:with\s+sharing|without\s+sharing|inherited\s+sharing\s+)?(?:virtual\s+|abstract\s+)?class\s+(\w+)/i);
  if (classMatch) return classMatch[1];
  const triggerMatch = content.match(/trigger\s+(\w+)\s+on/i);
  if (triggerMatch) return triggerMatch[1];
  // Fall back to filename without extension
  return filename.replace(/\.(cls|trigger)(-meta\.xml)?$/, "");
}

function extractSharingModel(content) {
  if (/without\s+sharing/i.test(content)) return "without sharing";
  if (/with\s+sharing/i.test(content)) return "with sharing";
  if (/inherited\s+sharing/i.test(content)) return "inherited sharing";
  return "unspecified";
}

function extractImplements(content) {
  const match = content.match(/implements\s+([\w,\s<>]+?)(?:\s*\{|extends)/i);
  if (!match) return [];
  return match[1].split(",").map(s => s.trim()).filter(Boolean);
}

function extractExtends(content) {
  const match = content.match(/extends\s+(\w+)/i);
  return match ? match[1] : null;
}

function extractMethods(content) {
  const methods = [];
  // Match method signatures: access modifier + return type + method name + params
  const methodRegex = /(?:public|private|protected|global)\s+(?:static\s+)?(?:override\s+)?\w[\w<>\[\]]*\s+(\w+)\s*\(/g;
  let match;
  while ((match = methodRegex.exec(content)) !== null) {
    methods.push(match[1]);
  }
  return [...new Set(methods)];
}

function extractSOQL(content) {
  const queries = [];
  const soqlRegex = /\[SELECT\s+[^\]]+\]/gi;
  let match;
  while ((match = soqlRegex.exec(content)) !== null) {
    // Truncate very long queries for readability
    queries.push(match[0].length > 120 ? match[0].substring(0, 120) + "..." : match[0]);
  }
  return queries;
}

function extractDML(content) {
  const ops = [];
  const dmlRegex = /\b(insert|update|delete|upsert|undelete|merge)\s+\w/gi;
  let match;
  while ((match = dmlRegex.exec(content)) !== null) {
    ops.push(match[1].toLowerCase());
  }
  return [...new Set(ops)];
}

function extractAnnotations(content) {
  const annotations = [];
  const annotationRegex = /@(\w+)/g;
  let match;
  while ((match = annotationRegex.exec(content)) !== null) {
    annotations.push(match[1]);
  }
  return [...new Set(annotations)];
}

function extractSObjectRefs(content) {
  // Common SObject patterns: variable declarations, SOQL FROM clauses
  const objects = new Set();
  const fromRegex = /FROM\s+(\w+)/gi;
  const typeRegex = /\b(Account|Contact|Lead|Opportunity|Case|Task|Event|Order|Contract|Quote|QuoteLineItem|Product2|Pricebook2|SBQQ__\w+|OrderItem)\b/g;
  let match;
  while ((match = fromRegex.exec(content)) !== null) objects.add(match[1]);
  while ((match = typeRegex.exec(content)) !== null) objects.add(match[1]);
  return [...objects];
}

function checkBulkPattern(content) {
  // Looks for list/map-based bulkification indicators
  return /List<|Map<|Set</.test(content) && /\.addAll|for\s*\(.*:\s*\w+\)/.test(content);
}

function checkDMLInLoop(content) {
  // Simple heuristic: DML keyword appearing after a for loop opening brace
  return /for\s*\([^)]+\)\s*\{[^}]*(insert|update|delete|upsert)/is.test(content);
}

function checkSOQLInLoop(content) {
  return /for\s*\([^)]+\)\s*\{[^}]*\[SELECT/is.test(content);
}

function extractTriggerEvents(content) {
  const match = content.match(/trigger\s+\w+\s+on\s+\w+\s*\(([^)]+)\)/i);
  if (!match) return [];
  return match[1].split(",").map(e => e.trim()).filter(Boolean);
}

function extractCPQRefs(content) {
  const cpqRegex = /SBQQ__\w+|QuoteLineItem|Quote(?:Line)?|CPQ/g;
  const refs = new Set();
  let match;
  while ((match = cpqRegex.exec(content)) !== null) refs.add(match[0]);
  return [...refs];
}

function extractAsyncPatterns(content) {
  const patterns = [];
  if (/@future/i.test(content)) patterns.push("@future");
  if (/Queueable/i.test(content)) patterns.push("Queueable");
  if (/Schedulable/i.test(content)) patterns.push("Schedulable");
  if (/Database\.executeBatch/i.test(content)) patterns.push("Batchable");
  return patterns;
}
