"use client";

import React, { createContext, useContext, useEffect } from "react";
import { translations } from "./translations";

const LanguageContext = createContext({
  language: "en",
  setLanguage: () => {},
  t: translations.en,
});

const STORAGE_KEY = "satyavote_preferred_language";

export function LanguageProvider({ children }) {
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, "en");
      document.documentElement.lang = "en";
    } catch {
      // Ignore storage access errors
    }
  }, []);

  return (
    <LanguageContext.Provider value={{ language: "en", setLanguage: () => {}, t: translations.en }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error("useLanguage must be used within a LanguageProvider");
  }
  return context;
}
