#!/usr/bin/env node
import "dotenv/config";
import { runOAuthFlow, loadTokens } from "./auth.js";

async function main() {
  console.log("Linear Customer Management MCP - OAuth Setup\n");

  // Check for existing tokens
  const existing = await loadTokens();
  if (existing) {
    const expired = existing.expires_at && existing.expires_at < Date.now();
    if (!expired) {
      console.log("Already authenticated with Linear.");
      console.log("Run with --force to re-authorize.\n");
      if (!process.argv.includes("--force")) {
        process.exit(0);
      }
      console.log("Re-authorizing...\n");
    }
  }

  // Verify env vars
  if (!process.env.LINEAR_CLIENT_ID || !process.env.LINEAR_CLIENT_SECRET) {
    console.error("Missing required environment variables:");
    console.error("  LINEAR_CLIENT_ID     - Your OAuth app client ID");
    console.error("  LINEAR_CLIENT_SECRET - Your OAuth app client secret");
    console.error("\nCreate an OAuth app at: https://linear.app/settings/api/applications");
    console.error("Then set these in a .env file or as environment variables.\n");
    process.exit(1);
  }

  await runOAuthFlow();
  console.log("\nSetup complete! The MCP server is ready to use.");
}

main().catch((err) => {
  console.error("\nSetup failed:", err.message);
  process.exit(1);
});
