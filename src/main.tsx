import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "@/App";
import { iniciarPWA } from "@/lib/pwa";
import "./index.css";

iniciarPWA();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
