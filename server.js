const http = require("http");
const fs = require("fs");
const path = require("path");

const root = __dirname;
const port = Number(process.env.PORT || 3000);

const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

function dashboardConfig() {
  return {
    localApiUrl: process.env.ODDISH_LOCAL_API_URL || "http://127.0.0.1:8000",
    railwayApiUrl: process.env.ODDISH_RAILWAY_API_URL || "",
    defaultProfile:
      process.env.ODDISH_DEFAULT_PROFILE ||
      (process.env.ODDISH_RAILWAY_API_URL ? "railway" : "local"),
    refreshMs: Number(process.env.ODDISH_REFRESH_MS || 15000),
  };
}

function send(response, status, body, contentType) {
  response.writeHead(status, {
    "Content-Type": contentType,
    "Cache-Control": contentType.includes("javascript")
      ? "no-store"
      : "public, max-age=60",
  });
  response.end(body);
}

const server = http.createServer((request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);

  if (url.pathname === "/config.js") {
    const body = `window.ODDISH_DASHBOARD_CONFIG = ${JSON.stringify(
      dashboardConfig()
    )};\n`;
    send(response, 200, body, "application/javascript; charset=utf-8");
    return;
  }

  const requested = url.pathname === "/" ? "/index.html" : url.pathname;
  const resolved = path.resolve(root, `.${requested}`);

  if (!resolved.startsWith(root)) {
    send(response, 403, "Forbidden", "text/plain; charset=utf-8");
    return;
  }

  fs.readFile(resolved, (error, data) => {
    if (error) {
      fs.readFile(path.join(root, "index.html"), (indexError, indexData) => {
        if (indexError) {
          send(response, 404, "Not found", "text/plain; charset=utf-8");
          return;
        }
        send(response, 200, indexData, contentTypes[".html"]);
      });
      return;
    }

    send(
      response,
      200,
      data,
      contentTypes[path.extname(resolved)] || "application/octet-stream"
    );
  });
});

server.listen(port, "0.0.0.0", () => {
  console.log(`Oddish dashboard listening on http://127.0.0.1:${port}`);
});
