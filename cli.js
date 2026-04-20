#!/usr/bin/env node
/**
 * CLI entry point for the Salesforce Deployment Intelligence Agent.
 *
 * Usage:
 *   node cli.js <path>                  Analyze a file or directory
 *   node cli.js <path> --diff <file>    Include a git diff file
 *   node cli.js --help                  Show usage
 *
 * Examples:
 *   node cli.js ./force-app/main/default/classes/AccountTrigger.cls
 *   node cli.js ./force-app/main/default/
 *   node cli.js ./src --diff ./changes.diff
 */

import "dotenv/config";
import fs from "fs";
import path from "path";
import { analyze } from "./core/agent.js";

function printHelp() {
  console.log(`
Salesforce Deployment Intelligence Agent
-----------------------------------------
Usage:
  node cli.js <path>                  Analyze a file or directory
  node cli.js <path> --diff <file>    Include a git diff file
  node cli.js --help                  Show this help

Arguments:
  <path>          Path to a Salesforce metadata file or directory.
                  Supported: .cls, .trigger, .xml, .html, .js

Options:
  --diff <file>   Path to a git diff file to include in the analysis.

Examples:
  node cli.js ./force-app/main/default/classes/OpportunityTrigger.cls
  node cli.js ./force-app/main/default/
  node cli.js ./src --diff ./my-branch.diff

Environment:
  ANTHROPIC_API_KEY   Required. Set in .env or your shell environment.
`);
}

function parseArgs(argv) {
  const args = argv.slice(2); // strip 'node' and script path

  if (args.length === 0 || args.includes("--help") || args.includes("-h")) {
    return { help: true };
  }

  const diffIndex = args.indexOf("--diff");
  let diffPath = null;

  if (diffIndex !== -1) {
    diffPath = args[diffIndex + 1];
    if (!diffPath) {
      console.error("Error: --diff requires a file path argument.");
      process.exit(1);
    }
  }

  // First non-flag argument is the target path
  const inputPath = args.find(a => !a.startsWith("--") && a !== diffPath);
  if (!inputPath) {
    console.error("Error: No input path provided. Run with --help for usage.");
    process.exit(1);
  }

  return { inputPath, diffPath, help: false };
}

function validateApiKey() {
  if (!process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY === "your_api_key_here") {
    console.error(`
Error: ANTHROPIC_API_KEY is not set.
  1. Open sf-agent/.env
  2. Replace "your_api_key_here" with your actual Anthropic API key
  3. Or export ANTHROPIC_API_KEY=<key> in your shell
`);
    process.exit(1);
  }
}

async function main() {
  const { help, inputPath, diffPath } = parseArgs(process.argv);

  if (help) {
    printHelp();
    process.exit(0);
  }

  // Validate environment
  validateApiKey();

  // Validate input path
  if (!fs.existsSync(inputPath)) {
    console.error(`Error: Path not found: "${inputPath}"`);
    process.exit(1);
  }

  // Load optional git diff
  let gitDiff = null;
  if (diffPath) {
    if (!fs.existsSync(diffPath)) {
      console.error(`Error: Diff file not found: "${diffPath}"`);
      process.exit(1);
    }
    gitDiff = fs.readFileSync(diffPath, "utf-8");
    console.log(`Loaded git diff: ${path.basename(diffPath)} (${gitDiff.length} chars)`);
  }

  // Run analysis
  try {
    await analyze(inputPath, gitDiff);
  } catch (err) {
    console.error(`\nAnalysis failed: ${err.message}`);
    if (process.env.DEBUG) console.error(err.stack);
    process.exit(1);
  }
}

main();
