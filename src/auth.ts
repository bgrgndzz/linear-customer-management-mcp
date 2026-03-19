import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import crypto from "node:crypto";

const TOKEN_DIR = join(homedir(), ".linear-customer-mcp");
const TOKEN_FILE = join(TOKEN_DIR, "tokens.json");

interface TokenData {
  access_token: string;
  refresh_token?: string;
  expires_at?: number;
  scope: string;
}

function getConfig() {
  const clientId = process.env.LINEAR_CLIENT_ID;
  const clientSecret = process.env.LINEAR_CLIENT_SECRET;
  const redirectUri = process.env.LINEAR_REDIRECT_URI || "http://localhost:3456/callback";

  if (!clientId || !clientSecret) {
    throw new Error(
      "LINEAR_CLIENT_ID and LINEAR_CLIENT_SECRET must be set. " +
        "Create an OAuth app at https://linear.app/settings/api/applications"
    );
  }

  return { clientId, clientSecret, redirectUri };
}

export async function loadTokens(): Promise<TokenData | null> {
  if (!existsSync(TOKEN_FILE)) return null;
  const data = await readFile(TOKEN_FILE, "utf-8");
  return JSON.parse(data);
}

async function saveTokens(tokens: TokenData): Promise<void> {
  if (!existsSync(TOKEN_DIR)) {
    await mkdir(TOKEN_DIR, { recursive: true });
  }
  await writeFile(TOKEN_FILE, JSON.stringify(tokens, null, 2));
}

async function refreshAccessToken(tokens: TokenData): Promise<TokenData> {
  const { clientId, clientSecret } = getConfig();

  if (!tokens.refresh_token) {
    throw new Error("No refresh token available. Please re-authorize with: npm run auth");
  }

  const response = await fetch("https://api.linear.app/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: tokens.refresh_token,
      client_id: clientId,
      client_secret: clientSecret,
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Token refresh failed: ${error}. Please re-authorize with: npm run auth`);
  }

  const data = await response.json();
  const newTokens: TokenData = {
    access_token: data.access_token,
    refresh_token: data.refresh_token || tokens.refresh_token,
    expires_at: data.expires_in ? Date.now() + data.expires_in * 1000 : undefined,
    scope: data.scope || tokens.scope,
  };

  await saveTokens(newTokens);
  return newTokens;
}

export async function getAccessToken(): Promise<string> {
  let tokens = await loadTokens();

  if (!tokens) {
    throw new Error(
      "Not authenticated with Linear. Run the auth setup first: npm run auth"
    );
  }

  // Refresh if token expires within 5 minutes
  if (tokens.expires_at && tokens.expires_at - Date.now() < 5 * 60 * 1000) {
    tokens = await refreshAccessToken(tokens);
  }

  return tokens.access_token;
}

export async function runOAuthFlow(): Promise<void> {
  const { clientId, clientSecret, redirectUri } = getConfig();
  const state = crypto.randomBytes(16).toString("hex");

  const port = new URL(redirectUri).port || "3456";

  const authUrl = new URL("https://linear.app/oauth/authorize");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "read,write");
  authUrl.searchParams.set("state", state);

  console.log("\nOpening browser for Linear authorization...");
  console.log(`\nIf the browser doesn't open, visit:\n${authUrl.toString()}\n`);

  const open = (await import("open")).default;
  await open(authUrl.toString());

  return new Promise((resolve, reject) => {
    const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
      const url = new URL(req.url || "/", `http://localhost:${port}`);

      if (url.pathname !== "/callback") {
        res.writeHead(404);
        res.end("Not found");
        return;
      }

      const code = url.searchParams.get("code");
      const returnedState = url.searchParams.get("state");
      const error = url.searchParams.get("error");

      if (error) {
        res.writeHead(400);
        res.end(`Authorization error: ${error}`);
        server.close();
        reject(new Error(`Authorization error: ${error}`));
        return;
      }

      if (returnedState !== state) {
        res.writeHead(400);
        res.end("State mismatch - possible CSRF attack");
        server.close();
        reject(new Error("State mismatch"));
        return;
      }

      if (!code) {
        res.writeHead(400);
        res.end("No authorization code received");
        server.close();
        reject(new Error("No authorization code"));
        return;
      }

      try {
        const tokenResponse = await fetch("https://api.linear.app/oauth/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            grant_type: "authorization_code",
            code,
            redirect_uri: redirectUri,
            client_id: clientId,
            client_secret: clientSecret,
          }),
        });

        if (!tokenResponse.ok) {
          const errText = await tokenResponse.text();
          throw new Error(`Token exchange failed: ${errText}`);
        }

        const data = await tokenResponse.json();
        const tokens: TokenData = {
          access_token: data.access_token,
          refresh_token: data.refresh_token,
          expires_at: data.expires_in ? Date.now() + data.expires_in * 1000 : undefined,
          scope: typeof data.scope === "string" ? data.scope : (data.scope || []).join(","),
        };

        await saveTokens(tokens);

        res.writeHead(200, { "Content-Type": "text/html" });
        res.end(`
          <html><body style="font-family: system-ui; text-align: center; padding: 60px;">
            <h1>Authorization successful!</h1>
            <p>You can close this window and return to your terminal.</p>
          </body></html>
        `);

        console.log("Authorization successful! Tokens saved.");
        server.close();
        resolve();
      } catch (err) {
        res.writeHead(500);
        res.end(`Token exchange failed: ${err}`);
        server.close();
        reject(err);
      }
    });

    server.listen(parseInt(port), () => {
      console.log(`Waiting for authorization callback on port ${port}...`);
    });

    // Timeout after 5 minutes
    setTimeout(() => {
      server.close();
      reject(new Error("Authorization timed out after 5 minutes"));
    }, 5 * 60 * 1000);
  });
}
