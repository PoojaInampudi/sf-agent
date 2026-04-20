/**
 * XML parser for Salesforce metadata formats:
 * - .object-meta.xml  (custom objects / fields)
 * - .flow-meta.xml    (Flow / Process Builder)
 * - .permissionset-meta.xml
 * - .profile-meta.xml
 * - .validationRule-meta.xml
 * - Generic metadata XML
 *
 * Uses simple string-based regex extraction — no DOM dependency needed for MVP.
 */

/**
 * Detect the type of Salesforce metadata XML from filename + content.
 */
export function detectMetadataType(filename, content) {
  if (/\.object-meta\.xml$/i.test(filename)) return "CustomObject";
  if (/\.field-meta\.xml$/i.test(filename)) return "CustomField";
  if (/\.flow-meta\.xml$/i.test(filename)) return "Flow";
  if (/\.permissionset-meta\.xml$/i.test(filename)) return "PermissionSet";
  if (/\.profile-meta\.xml$/i.test(filename)) return "Profile";
  if (/\.validationRule-meta\.xml$/i.test(filename)) return "ValidationRule";
  if (/\.layout-meta\.xml$/i.test(filename)) return "PageLayout";
  if (/\.cls-meta\.xml$/i.test(filename)) return "ApexClassMeta";
  if (/\.trigger-meta\.xml$/i.test(filename)) return "ApexTriggerMeta";
  if (/<Flow\b/i.test(content)) return "Flow";
  if (/<CustomObject\b/i.test(content)) return "CustomObject";
  if (/<ValidationRule\b/i.test(content)) return "ValidationRule";
  return "UnknownXML";
}

/**
 * Parse XML metadata and return a structured summary.
 */
export function parseXML(content, filename = "") {
  const type = detectMetadataType(filename, content);

  const base = {
    type,
    filename,
    label: extractTag(content, "label") || extractTag(content, "fullName") || filename,
  };

  switch (type) {
    case "CustomObject":
      return { ...base, ...parseCustomObject(content) };
    case "CustomField":
      return { ...base, ...parseCustomField(content) };
    case "Flow":
      return { ...base, ...parseFlow(content) };
    case "ValidationRule":
      return { ...base, ...parseValidationRule(content) };
    case "PermissionSet":
    case "Profile":
      return { ...base, ...parsePermissions(content) };
    default:
      return { ...base, rawSummary: summarizeXML(content) };
  }
}

// ── CustomObject ──────────────────────────────────────────────────────────────

function parseCustomObject(content) {
  return {
    fields: extractAllTags(content, "fullName", "fields"),
    fieldCount: (content.match(/<fields>/g) || []).length,
    sharingModel: extractTag(content, "sharingModel"),
    enableHistory: extractTag(content, "enableHistory"),
    validationRules: extractAllTags(content, "fullName", "validationRules"),
    triggers: extractAllTags(content, "name", "apexTriggers"),
    hasDeprecatedFields: /<deprecated>true<\/deprecated>/i.test(content),
  };
}

// ── CustomField ───────────────────────────────────────────────────────────────

function parseCustomField(content) {
  return {
    fieldType: extractTag(content, "type"),
    required: extractTag(content, "required"),
    formula: extractTag(content, "formula"),
    defaultValue: extractTag(content, "defaultValue"),
    referenceTo: extractTag(content, "referenceTo"),
    relationshipName: extractTag(content, "relationshipName"),
    deprecated: extractTag(content, "deprecated"),
  };
}

// ── Flow ─────────────────────────────────────────────────────────────────────

function parseFlow(content) {
  const processType = extractTag(content, "processType");
  const status = extractTag(content, "status");

  // Count element types
  const elementCounts = {
    decisions: (content.match(/<decisions>/g) || []).length,
    assignments: (content.match(/<assignments>/g) || []).length,
    loops: (content.match(/<loops>/g) || []).length,
    recordCreates: (content.match(/<recordCreates>/g) || []).length,
    recordUpdates: (content.match(/<recordUpdates>/g) || []).length,
    recordDeletes: (content.match(/<recordDeletes>/g) || []).length,
    recordLookups: (content.match(/<recordLookups>/g) || []).length,
    subflows: (content.match(/<subflows>/g) || []).length,
    apexActions: (content.match(/<Apex>/g) || []).length,
  };

  const referencedObjects = extractFlowObjects(content);

  return {
    processType: processType || "unknown",
    status: status || "unknown",
    isActive: status === "Active",
    elementCounts,
    referencedObjects,
    hasApexActions: elementCounts.apexActions > 0,
    hasSubflows: elementCounts.subflows > 0,
    hasDML: (elementCounts.recordCreates + elementCounts.recordUpdates + elementCounts.recordDeletes) > 0,
  };
}

function extractFlowObjects(content) {
  const objects = new Set();
  const objectRegex = /<object>([^<]+)<\/object>/gi;
  let match;
  while ((match = objectRegex.exec(content)) !== null) {
    objects.add(match[1].trim());
  }
  return [...objects];
}

// ── ValidationRule ────────────────────────────────────────────────────────────

function parseValidationRule(content) {
  return {
    active: extractTag(content, "active"),
    errorConditionFormula: extractTag(content, "errorConditionFormula"),
    errorMessage: extractTag(content, "errorMessage"),
    errorDisplayField: extractTag(content, "errorDisplayField"),
  };
}

// ── PermissionSet / Profile ───────────────────────────────────────────────────

function parsePermissions(content) {
  const fieldPerms = (content.match(/<fieldPermissions>/g) || []).length;
  const objectPerms = (content.match(/<objectPermissions>/g) || []).length;
  const classAccess = (content.match(/<classAccesses>/g) || []).length;
  const pageAccess = (content.match(/<pageAccesses>/g) || []).length;

  return {
    fieldPermissionsCount: fieldPerms,
    objectPermissionsCount: objectPerms,
    classAccessCount: classAccess,
    pageAccessCount: pageAccess,
    description: extractTag(content, "description"),
  };
}

// ── Generic helpers ───────────────────────────────────────────────────────────

function extractTag(content, tagName) {
  const match = content.match(new RegExp(`<${tagName}>([^<]*)<\/${tagName}>`, "i"));
  return match ? match[1].trim() : null;
}

function extractAllTags(content, innerTag, outerTag) {
  const results = [];
  const outerRegex = new RegExp(`<${outerTag}>[\\s\\S]*?<\/${outerTag}>`, "gi");
  const innerRegex = new RegExp(`<${innerTag}>([^<]*)<\/${innerTag}>`, "i");
  let outerMatch;
  while ((outerMatch = outerRegex.exec(content)) !== null) {
    const innerMatch = outerMatch[0].match(innerRegex);
    if (innerMatch) results.push(innerMatch[1].trim());
  }
  return results;
}

function summarizeXML(content) {
  // Extract top-level tags for unknown XML types
  const tagRegex = /<(\w[\w:]*)[^/]*>/g;
  const tags = new Set();
  let match;
  while ((match = tagRegex.exec(content)) !== null) {
    if (!match[1].startsWith("?") && !match[1].startsWith("!")) {
      tags.add(match[1]);
    }
  }
  return `Contains tags: ${[...tags].slice(0, 20).join(", ")}`;
}
