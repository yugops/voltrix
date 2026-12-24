import { defineConfig, Plugin } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import { generateLocalSeededScenario, callGeminiApiForScenario } from "./src/server/geminiService";

function geminiScenarioPlugin(): Plugin {
  return {
    name: "gemini-scenario-plugin",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (req.url === "/api/ai/generate-scenario" && req.method === "POST") {
          try {
            let bodyStr = "";
            req.on("data", (chunk: any) => {
              bodyStr += chunk;
            });
            req.on("end", async () => {
              try {
                const requestData = bodyStr ? JSON.parse(bodyStr) : {};
                const apiKey = process.env.GEMINI_API_KEY;

                let scenario;
                if (apiKey) {
                  try {
                    scenario = await callGeminiApiForScenario(requestData, apiKey);
                  } catch (apiErr) {
                    console.warn("[VOLTRIX] Gemini API call failed, falling back to local simulation:", apiErr);
                    scenario = generateLocalSeededScenario(requestData);
                  }
                } else {
                  scenario = generateLocalSeededScenario(requestData);
                }

                res.statusCode = 200;
                res.setHeader("Content-Type", "application/json");
                res.end(JSON.stringify(scenario));
              } catch (parseErr: any) {
                res.statusCode = 400;
                res.setHeader("Content-Type", "application/json");
                res.end(JSON.stringify({ error: parseErr.message }));
              }
            });
          } catch (err: any) {
            res.statusCode = 500;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ error: err.message }));
          }
        } else {
          next();
        }
      });
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), geminiScenarioPlugin()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:8000",
        changeOrigin: true,
      },
    },
  },
});
