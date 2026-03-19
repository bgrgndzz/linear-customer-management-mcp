#!/usr/bin/env node
import "dotenv/config";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  listCustomers,
  getCustomer,
  createCustomer,
  updateCustomer,
  deleteCustomer,
  listCustomerNeeds,
  getCustomerNeed,
  createCustomerNeed,
  updateCustomerNeed,
  deleteCustomerNeed,
} from "./linear-client.js";
import { loadTokens } from "./auth.js";

const server = new McpServer({
  name: "linear-customer-management",
  version: "1.0.0",
});

function result(data: any) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] };
}

function errorResult(message: string) {
  return { content: [{ type: "text" as const, text: `Error: ${message}` }], isError: true };
}

// ─── Auth Status ────────────────────────────────────────────────────

server.tool(
  "auth_status",
  "Check if the MCP server is authenticated with Linear",
  {},
  async () => {
    const tokens = await loadTokens();
    if (!tokens) {
      return errorResult(
        "Not authenticated. Run the auth setup: cd <mcp-dir> && npm run auth"
      );
    }
    const isExpired = tokens.expires_at && tokens.expires_at < Date.now();
    const hasRefresh = !!tokens.refresh_token;
    return result({
      authenticated: true,
      hasRefreshToken: hasRefresh,
      tokenExpired: isExpired,
      willAutoRefresh: hasRefresh && isExpired,
      scope: tokens.scope,
    });
  }
);

// ─── Customer Tools ─────────────────────────────────────────────────

server.tool(
  "list_customers",
  "List customers in Linear with optional filtering and pagination",
  {
    first: z.number().optional().describe("Number of customers to return (max 50)"),
    after: z.string().optional().describe("Cursor for pagination"),
    nameFilter: z.string().optional().describe("Filter customers by name (contains)"),
  },
  async ({ first, after, nameFilter }) => {
    try {
      const filter = nameFilter
        ? { name: { containsIgnoreCase: nameFilter } }
        : undefined;
      const data = await listCustomers({ first, after, filter });
      return result(data);
    } catch (e: any) {
      return errorResult(e.message);
    }
  }
);

server.tool(
  "get_customer",
  "Get a specific customer by ID, including their needs",
  {
    id: z.string().describe("The customer ID"),
  },
  async ({ id }) => {
    try {
      const data = await getCustomer(id);
      return result(data);
    } catch (e: any) {
      return errorResult(e.message);
    }
  }
);

server.tool(
  "create_customer",
  "Create a new customer in Linear",
  {
    name: z.string().describe("Customer company name"),
    domains: z
      .array(z.string())
      .optional()
      .describe("Company email domains (e.g. ['acme.com']). Must be unique, no public email providers"),
    externalIds: z
      .array(z.string())
      .optional()
      .describe("External system identifiers for this customer"),
    tierId: z.string().optional().describe("Associated tier ID"),
    revenue: z.number().optional().describe("Customer revenue"),
    size: z.number().optional().describe("Customer company size"),
  },
  async (input) => {
    try {
      const data = await createCustomer(input);
      return result(data);
    } catch (e: any) {
      return errorResult(e.message);
    }
  }
);

server.tool(
  "update_customer",
  "Update an existing customer in Linear",
  {
    id: z.string().describe("The customer ID to update"),
    name: z.string().optional().describe("Updated customer name"),
    domains: z.array(z.string()).optional().describe("Updated company domains"),
    ownerId: z.string().optional().describe("Owner user ID"),
    statusId: z.string().optional().describe("Customer status ID"),
    tierId: z.string().optional().describe("Associated tier ID"),
    logoUrl: z.string().optional().describe("Customer logo URL"),
    revenue: z.number().optional().describe("Updated revenue"),
    size: z.number().optional().describe("Updated company size"),
  },
  async ({ id, ...input }) => {
    try {
      // Remove undefined values
      const cleanInput = Object.fromEntries(
        Object.entries(input).filter(([_, v]) => v !== undefined)
      );
      const data = await updateCustomer(id, cleanInput);
      return result(data);
    } catch (e: any) {
      return errorResult(e.message);
    }
  }
);

server.tool(
  "delete_customer",
  "Delete a customer from Linear",
  {
    id: z.string().describe("The customer ID to delete"),
  },
  async ({ id }) => {
    try {
      const data = await deleteCustomer(id);
      return result(data);
    } catch (e: any) {
      return errorResult(e.message);
    }
  }
);

// ─── Customer Need Tools ────────────────────────────────────────────

server.tool(
  "list_customer_needs",
  "List customer needs, optionally filtered by customer ID",
  {
    customerId: z.string().optional().describe("Filter needs by customer ID"),
    first: z.number().optional().describe("Number of needs to return (max 50)"),
    after: z.string().optional().describe("Cursor for pagination"),
  },
  async (params) => {
    try {
      const data = await listCustomerNeeds(params);
      return result(data);
    } catch (e: any) {
      return errorResult(e.message);
    }
  }
);

server.tool(
  "get_customer_need",
  "Get a specific customer need by ID",
  {
    id: z.string().describe("The customer need ID"),
  },
  async ({ id }) => {
    try {
      const data = await getCustomerNeed(id);
      return result(data);
    } catch (e: any) {
      return errorResult(e.message);
    }
  }
);

server.tool(
  "create_customer_need",
  "Create a customer need linking a customer to a Linear issue",
  {
    issueId: z.string().describe("The Linear issue ID to link this need to"),
    customerId: z
      .string()
      .optional()
      .describe("The customer ID (provide this or customerExternalId)"),
    customerExternalId: z
      .string()
      .optional()
      .describe("External customer identifier (provide this or customerId)"),
    body: z.string().optional().describe("Markdown description of the customer need"),
    priority: z
      .number()
      .optional()
      .describe("Priority: 0 = Not important, 1 = Important"),
    attachmentUrl: z
      .string()
      .optional()
      .describe("URL to attach (auto-creates an attachment on the issue)"),
  },
  async (input) => {
    try {
      if (!input.customerId && !input.customerExternalId) {
        return errorResult("Either customerId or customerExternalId is required");
      }
      const data = await createCustomerNeed(input);
      return result(data);
    } catch (e: any) {
      return errorResult(e.message);
    }
  }
);

server.tool(
  "update_customer_need",
  "Update an existing customer need",
  {
    id: z.string().describe("The customer need ID to update"),
    body: z.string().optional().describe("Updated markdown description"),
    priority: z
      .number()
      .optional()
      .describe("Updated priority: 0 = Not important, 1 = Important"),
  },
  async ({ id, ...input }) => {
    try {
      const cleanInput = Object.fromEntries(
        Object.entries(input).filter(([_, v]) => v !== undefined)
      );
      const data = await updateCustomerNeed(id, cleanInput);
      return result(data);
    } catch (e: any) {
      return errorResult(e.message);
    }
  }
);

server.tool(
  "delete_customer_need",
  "Delete a customer need",
  {
    id: z.string().describe("The customer need ID to delete"),
  },
  async ({ id }) => {
    try {
      const data = await deleteCustomerNeed(id);
      return result(data);
    } catch (e: any) {
      return errorResult(e.message);
    }
  }
);

// ─── Start Server ───────────────────────────────────────────────────

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
