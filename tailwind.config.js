/** Depois de mudar classes em docs/, rode: npm run css */
module.exports = {
  content: { relative: true, files: ["./docs/*.html", "./docs/*.js"] },
  theme: {
    screens: { md: "760px", lg: "1100px", xl: "1400px" },
    fontFamily: { sans: ["Archivo", "Segoe UI", "system-ui", "sans-serif"] },
    extend: {
      colors: {
        ink: "#14181d", muted: "#5b6570", line: "#dfe3e7", faint: "#f1f3f5", skeleton: "#e6eaee",
        blue: { DEFAULT: "#2370cd", dark: "#1757ac", pick: "#e8f2fe" },
        // Cores oficiais das categorias da Lista Vermelha.
        iucn: { ex: "#000000", ew: "#542344", re: "#5a2d6e", cr: "#d81e05", en: "#fc7f3f", vu: "#f9e814", nt: "#cce226", lc: "#60c659", dd: "#d1d1c6" },
      },
      fontSize: { xs: ["12px", "16px"], sm: ["13px", "18px"], base: ["14px", "19px"] },
    },
  },
};
