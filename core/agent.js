/**
 * Core agent — orchestrates file reading, parsing, risk scoring,
 * and Claude API reasoning to produce a structured deployment report.
 */

import fs from "fs";
import path from "path";
import Anthropic from "@anthropic-ai/sdk";
import { parseApex } from "../parsers/apexParser.js";
import { parseXML } from "../parsers/xmlParser.js";
import { scoreContent, scoreToLevel } from "../utils/riskRules.js";

const client = new Anthropic(); // reads ANTHROPIC_API_KEY from env

// Max chars of file content sent to Claude to stay within context limits
const MAX_CONTENT_CHARS = 12000;

// ── File collection ───────────────────────────────────────────────────────────

/**
 * Collect all supported Salesforce files from a path (file or directory).
 */
export function collectFiles(inputPath) {
  const stat = fs.statSync(inputPath);
  if (stat.isFile()) {
    return [inputPath];
  }

  // Recursively walk directory
  const results = [];
  function walk(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        // Skip node_modules and .git
        if (!["node_modules", ".git", ".sfdx"].includes(entry.name)) {
          walk(fullPath);
        }
      } else if (isSupportedFile(entry.name)) {
        results.push(fullPath);
      }
    }
  }
  walk(inputPath);
  return results;
}

function isSupportedFile(filename) {
  return (
    filename.endsWith(".cls") ||
    filename.endsWith(".trigger") ||
    filename.endsWith(".xml") ||
    filename.endsWith(".html") ||
    filename.endsWith(".js") ||
    filename.endsWith(".json")
  );
}

// ── Parsing layer ─────────────────────────────────────────────────────────────

/**
 * Read and parse a single file into a structured metadata object.
 */
export function parseFile(filePath) {
  const filename = path.basename(filePath);
  const content = fs.readFileSync(filePath, "utf-8");
  const ext = path.extname(filename).toLowerCase();

  let parsed;
  if (ext === ".cls" || ext === ".trigger") {
    parsed = parseApex(content, filename);
  } else if (ext === ".xml") {
    parsed = parseXML(content, filename);
  } else {
    // LWC JS, HTML, JSON — pass raw with minimal extraction
    parsed = { type: ext.replace(".", "").toUpperCase(), filename };
  }

  const { score, signals } = scoreContent(content, filename);

  return {
    filePath,
    filename,
    content: content.substring(0, MAX_CONTENT_CHARS),
    contentTruncated: content.length > MAX_CONTENT_CHARS,
    parsed,
    riskScore: score,
    riskSignals: signals,
  };
}

// ── Claude API integration ────────────────────────────────────────────────────

/**
 * Build the analysis prompt sent to Claude.
 */
function buildPrompt(fileAnalyses, gitDiff) {
  const filesSummary = fileAnalyses.map(f => {
    const signals = f.riskSignals.map(s => `    • [${s.severity}] ${s.label}`).join("\n");
    return `
## File: ${f.filename}
Type: ${f.parsed?.type || "Unknown"}
Rule-based risk score: ${f.riskScore}/100
Risk signals:
${signals || "    (none detected)"}

Parsed metadata:
${JSON.stringify(f.parsed, null, 2).substring(0, 2000)}

File content (first ${MAX_CONTENT_CHARS} chars):
\`\`\`
${f.content}
\`\`\`
${f.contentTruncated ? "\n[Content truncated — file is larger]" : ""}
`.trim();
  }).join("\n\n---\n\n");

  const diffSection = gitDiff
    ? `\n\n## Git Diff\n\`\`\`diff\n${gitDiff.substring(0, 8000)}\n\`\`\``
    : "";

  return `You are a senior Salesforce deployment architect with deep expertise in Apex, LWC, Flows, CPQ (Salesforce CPQ / SBQQ), and Salesforce metadata deployments.

Analyze the following Salesforce metadata changes and produce a structured deployment risk report.

${filesSummary}${diffSection}

Produce your analysis in EXACTLY this format — do not deviate from headings or structure:

=== Salesforce Deployment Analysis ===

Summary:
[2-4 sentences describing what is changing and the overall nature of the changes]

Dependencies:
- Objects: [comma-separated list, or "None detected"]
- Classes: [comma-separated list, or "None detected"]
- Triggers: [comma-separated list, or "None detected"]
- Flows: [comma-separated list, or "None detected"]
- CPQ Elements: [comma-separated list, or "None detected"]
- Fields: [comma-separated list, or "None detected"]

Risk Level: [HIGH | MEDIUM | LOW]
Reason: [1-3 sentences explaining the risk level, referencing specific patterns found]

Potential Breakages:
- [specific scenario 1]
- [specific scenario 2]
- [add more as relevant]

Suggested Tests:
- [test class or method 1]
- [test class or method 2]
- [add more as relevant]

Be specific and Salesforce-focused. Reference actual class names, object names, and trigger events found in the code. If you detect CPQ objects (SBQQ__, QuoteLineItem, Quote), call that out explicitly as high risk.`;
}

/**
 * Run analysis via Claude API with streaming.
 * Returns the full response text.
 */
async function callClaude(prompt) {
  let result = "";

  const stream = await client.messages.stream({
    model: "claude-opus-4-7",
    max_tokens: 4096,
    thinking: { type: "adaptive" },
    messages: [{ role: "user", content: prompt }],
    system: "You are a Salesforce deployment risk analyst. You produce concise, accurate, actionable deployment risk assessments.",
  });

  for await (const event of stream) {
    if (
      event.type === "content_block_delta" &&
      event.delta.type === "text_delta"
    ) {
      process.stdout.write(event.delta.text);
      result += event.delta.text;
    }
  }

  return result;
}

// ── Main agent entry point ────────────────────────────────────────────────────

/**
 * Analyze one or more Salesforce files and print a deployment risk report.
 *
 * @param {string}        inputPath - file or directory path
 * @param {string|null}   gitDiff   - optional raw git diff string
 */
export async function analyze(inputPath, gitDiff = null) {
  // 1. Collect files
  let filePaths;
  try {
    filePaths = collectFiles(inputPath);
  } catch (err) {
    throw new Error(`Cannot read path "${inputPath}": ${err.message}`);
  }

  if (filePaths.length === 0) {
    throw new Error(`No supported Salesforce files found in "${inputPath}"`);
  }

  // 2. Parse each file
  const fileAnalyses = [];
  for (const fp of filePaths) {
    try {
      fileAnalyses.push(parseFile(fp));
    } catch (err) {
      console.error(`  Warning: could not parse ${fp} — ${err.message}`);
    }
  }

  if (fileAnalyses.length === 0) {
    throw new Error("All files failed to parse.");
  }

  // 3. Compute aggregate rule-based risk
  const maxScore = Math.max(...fileAnalyses.map(f => f.riskScore));
  const aggregateLevel = scoreToLevel(maxScore);

  // 4. Print a brief pre-flight summary
  console.log("\n");
  console.log("=".repeat(60));
  console.log(" Salesforce Deployment Intelligence Agent");
  console.log("=".repeat(60));
  console.log(`Files analyzed   : ${fileAnalyses.length}`);
  console.log(`Rule-based risk  : ${aggregateLevel} (score ${maxScore}/100)`);
  console.log(`Git diff provided: ${gitDiff ? "yes" : "no"}`);
  console.log("=".repeat(60));
  console.log("\nContacting Claude for deep analysis...\n");

  // 5. Build prompt and stream Claude's response
  const prompt = buildPrompt(fileAnalyses, gitDiff);
  const analysisText = await callClaude(prompt);

  console.log("\n");
  return analysisText;
}
