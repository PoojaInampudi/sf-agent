# Salesforce Deployment Intelligence Agent

An AI-powered CLI tool that analyzes Salesforce metadata files and produces structured deployment risk reports using Claude.

## What It Does

Point it at a `.cls`, `.trigger`, `.xml`, `.html`, or `.js` file (or an entire directory) and it will:

1. Parse the Salesforce metadata and extract key signals
2. Run rule-based risk scoring (SOQL in loops, DML in loops, CPQ objects, etc.)
3. Stream a deep analysis from Claude that includes:
   - A plain-English summary of what's changing
   - Dependencies (objects, classes, triggers, flows, CPQ elements, fields)
   - Risk level (HIGH / MEDIUM / LOW) with reasoning
   - Specific potential breakages
   - Suggested test classes and scenarios

## Quick Start

### 1. Install dependencies

```bash
cd sf-agent
npm install
```

### 2. Set your Anthropic API key

```bash
cp .env.example .env
# Edit .env and set ANTHROPIC_API_KEY=sk-ant-...
```

Or export it directly:

```bash
export ANTHROPIC_API_KEY=sk-ant-...
```

### 3. Analyze a file or directory

```bash
# Analyze a single Apex class
node cli.js ./samples/QuoteLineItemHandler.cls

# Analyze an entire metadata directory
node cli.js ./force-app/main/default/

# Include a git diff for context
node cli.js ./force-app/main/default/ --diff ./changes.diff
```

## Example Output

```
============================================================
 Salesforce Deployment Intelligence Agent
============================================================
Files analyzed   : 1
Rule-based risk  : HIGH (score 85/100)
Git diff provided: no
============================================================

Contacting Claude for deep analysis...

=== Salesforce Deployment Analysis ===

Summary:
QuoteLineItemHandler.cls modifies QuoteLineItem pricing logic with
SOQL and DML inside loops — classic governor limit anti-patterns that
will fail under bulk operations...

Risk Level: HIGH
Reason: SOQL inside a for loop will hit the 100 SOQL query governor
limit for any batch operation exceeding 100 records...

Potential Breakages:
- Bulk quote line updates (e.g. mass price adjustments) will throw
  System.LimitException at 101+ records
- asyncSyncToOrder @future method does not perform DML — order sync
  will silently no-op...

Suggested Tests:
- QuoteLineItemHandlerTest.testBulkRecalculate (200+ records)
- QuoteLineItemHandlerTest.testAsyncSyncToOrder
```

## Supported File Types

| Extension | Type |
|-----------|------|
| `.cls` | Apex classes |
| `.trigger` | Apex triggers |
| `.xml` | Salesforce metadata XML |
| `.html` | LWC templates |
| `.js` | LWC controllers |

## Project Structure

```
sf-agent/
├── cli.js              # CLI entry point
├── core/
│   └── agent.js        # Orchestration: file collection, parsing, Claude API
├── parsers/
│   ├── apexParser.js   # Apex class/trigger parser
│   └── xmlParser.js    # Salesforce metadata XML parser
├── utils/
│   └── riskRules.js    # Rule-based risk scoring
└── samples/
    ├── QuoteLineItemHandler.cls
    └── OpportunityTrigger.trigger
```

## Requirements

- Node.js 18+
- Anthropic API key ([get one here](https://console.anthropic.com/))

## License

MIT
