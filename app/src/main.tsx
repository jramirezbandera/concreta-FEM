import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { App } from "./App.tsx";
import { AvisoVersion } from "./armazon/AvisoVersion.tsx";
import { vigilarFoco } from "./componentes/foco.ts";
import { Pistas } from "./componentes/Pistas.tsx";
import { ThemeProvider } from "./tema/ThemeProvider.tsx";

vigilarFoco();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <App />
      <AvisoVersion />
      <Pistas />
    </ThemeProvider>
  </StrictMode>,
);
