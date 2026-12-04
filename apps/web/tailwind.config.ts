import type { Config } from "tailwindcss";
export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        pine: "#00453A",
        emerald: "#00856F",
        mint: "#DCE9E2",
        cream: "#FFFAF1",
        ivory: "#F7F9F9",
        sand: "#DCE9E2",
        gold: "#b78a3d",
        ink: "#1F2D28",
        // One colour for every icon in the portal (see theme.config.css).
        icon: "#2F7A69",
      },
      boxShadow: {
        soft: "0 18px 60px rgba(0,69,58,.12)",
        card: "0 10px 28px rgba(0,69,58,.08), 0 2px 5px rgba(0,69,58,.05)",
        table: "0 14px 34px rgba(0,69,58,.10)",
        // Portal surfaces — one card shadow, one floating (menus/popovers), one modal.
        panel: "0 1px 2px rgba(16,40,34,.04), 0 1px 3px rgba(16,40,34,.04)",
        float: "0 12px 32px rgba(16,40,34,.12), 0 2px 6px rgba(16,40,34,.06)",
        modal: "0 24px 60px rgba(0,69,58,.25)",
      },
      // Named breakpoints, layering, and duration aliases — additive only.
      // Colors, spacing, radius, shadows, and type scale are left alone:
      // v3's defaults already match those values, so duplicating them under
      // new names would just be noise.
      // Portal type scale (learner-app spec): h1–h6 headings plus two in-between
      // body sizes. lg/base/sm/xs keep Tailwind's own 18/16/14/12px.
      fontSize: {
        h1: ["56px", { lineHeight: "64px" }],
        h2: ["48px", { lineHeight: "56px" }],
        h3: ["36px", { lineHeight: "44px" }],
        h4: ["30px", { lineHeight: "38px" }],
        h5: ["24px", { lineHeight: "32px" }],
        h6: ["20px", { lineHeight: "28px" }],
        "xs-plus": ["13px", { lineHeight: "18px" }],
        "2xs": ["10px", { lineHeight: "14px" }],
      },
      screens: {
        mobile: "320px",
        tablet: "768px",
        laptop: "1024px",
        desktop: "1440px",
        wide: "1920px",
      },
      zIndex: {
        dropdown: "1000",
        sticky: "1020",
        fixed: "1030",
        "modal-backdrop": "1040",
        modal: "1050",
        popover: "1060",
        tooltip: "1070",
      },
      transitionDuration: {
        fast: "150ms",
        base: "200ms",
        slow: "300ms",
        slower: "500ms",
      },
      keyframes: {
        "step-in": {
          from: { opacity: "0", transform: "translateY(6px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        rise: {
          from: { opacity: "0", transform: "translateY(16px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "trust-scroll": {
          from: { transform: "translateX(0)" },
          to: { transform: "translateX(-50%)" },
        },
      },
      animation: {
        "step-in": "step-in 0.25s ease backwards",
        rise: "rise 0.65s ease both",
        "trust-scroll": "trust-scroll 38s linear infinite",
      },
    },
  },
  plugins: [],
} satisfies Config;
