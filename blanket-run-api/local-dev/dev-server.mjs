
import http from "node:http";

// Connect to our local DynamoDB instance.
process.env.DYNAMODB_ENDPOINT = "http://127.0.0.1:8000";
process.env.AWS_REGION = "us-east-1";
process.env.AWS_ACCESS_KEY_ID = "local";
process.env.AWS_SECRET_ACCESS_KEY = "local";

// Import only after setting the environment variables.
const { lambdaHandler } = await import("../hello-world/app.mjs");

const server = http.createServer(async (req, res) => {
  try {
    const chunks = [];
    let size = 0;

    for await (const chunk of req) {
      size += chunk.length;

      if (size > 1024 * 1024) {
        res.writeHead(413);
        res.end("Request too large");
        return;
      }

      chunks.push(chunk);
    }

    const body = Buffer.concat(chunks).toString("utf8");
    const url = new URL(req.url, "http://127.0.0.1:3001");

    const event = {
      version: "2.0",
      routeKey: `${req.method} ${url.pathname}`,
      rawPath: url.pathname,
      rawQueryString: url.search.slice(1),
      headers: req.headers,
      requestContext: {
        http: {
          method: req.method,
          path: url.pathname,
          protocol: "HTTP/1.1",
          sourceIp: req.socket.remoteAddress,
          userAgent: req.headers["user-agent"] || ""
        }
      },
      body: body || undefined,
      isBase64Encoded: false
    };

    const result = await lambdaHandler(event);

    res.writeHead(result.statusCode || 500, {
      "Content-Type": "application/json",
      ...result.headers
    });

    res.end(result.body || "");

  } catch (error) {
    console.error("Local server error:", error);

    res.writeHead(500, {
      "Content-Type": "application/json"
    });

    res.end(JSON.stringify({
      message: "Local server error"
    }));
  }
});

server.listen(3001, "127.0.0.1", () => {
  console.log("Blanket Run local API is running!");
  console.log("API URL: http://127.0.0.1:3001");
  console.log("Press Ctrl+C to stop.");
});
