import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { queryClient } from "./api/hooks";
import { App } from "./App";
import { registerServiceWorker } from "./lib/offline";
import "./styles/app.css";
import "./styles/extra.css";
import "./styles/alive.css";
import "./styles/features.css";
import "./styles/festival.css";
import "./styles/festi.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter basename="/app">
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);

registerServiceWorker();
