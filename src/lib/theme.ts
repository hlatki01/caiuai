import { useEffect, useState } from "react";

export type Tema = "light" | "dark" | "system";

const CHAVE = "tema";
const COR_BARRA = { light: "#f8fafc", dark: "#05070d" };

function lerTema(): Tema {
  try {
    const salvo = localStorage.getItem(CHAVE);
    if (salvo === "light" || salvo === "dark" || salvo === "system") return salvo;
  } catch {
    // armazenamento indisponível
  }
  return "system";
}

function sistemaEscuro(): boolean {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function aplicarTema(tema: Tema) {
  const escuro = tema === "dark" || (tema === "system" && sistemaEscuro());
  const raiz = document.documentElement;
  raiz.classList.toggle("dark", escuro);
  raiz.style.colorScheme = escuro ? "dark" : "light";
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", escuro ? COR_BARRA.dark : COR_BARRA.light);
}

export function useTema() {
  const [tema, setTemaEstado] = useState<Tema>(lerTema);

  useEffect(() => {
    aplicarTema(tema);
    if (tema !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const aoMudar = () => aplicarTema("system");
    media.addEventListener("change", aoMudar);
    return () => media.removeEventListener("change", aoMudar);
  }, [tema]);

  function definirTema(novo: Tema) {
    try {
      localStorage.setItem(CHAVE, novo);
    } catch {
      // armazenamento indisponível
    }
    setTemaEstado(novo);
  }

  return { tema, definirTema };
}
