import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        cream: "#F4F4F0",
        paper: "#FFFDF7",
        ink: "#0A0A0A",
        violet: {
          DEFAULT: "#7C3AED",
          dark: "#5B21B6",
          soft: "#EDE9FE",
        },
        lime: {
          DEFAULT: "#C6F62D",
          soft: "#D9F99D",
        },
        orange: {
          DEFAULT: "#FF6B00",
          soft: "#FFD9BF",
        },
        pink: "#F9A8D4",
        sky: "#7DD3FC",
        danger: "#EF4444",
      },
      fontFamily: {
        sans: ["var(--font-space)", "system-ui", "sans-serif"],
        display: ["var(--font-space)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      boxShadow: {
        brutal: "4px 4px 0px 0px #0A0A0A",
        "brutal-sm": "2px 2px 0px 0px #0A0A0A",
        "brutal-md": "6px 6px 0px 0px #0A0A0A",
        "brutal-lg": "8px 8px 0px 0px #0A0A0A",
        "brutal-xl": "10px 10px 0px 0px #0A0A0A",
        "brutal-press": "2px 2px 0px 0px #0A0A0A",
        "brutal-none": "0px 0px 0px 0px #0A0A0A",
        "brutal-violet": "6px 6px 0px 0px #7C3AED",
        "brutal-lime": "6px 6px 0px 0px #C6F62D",
      },
      keyframes: {
        marquee: {
          "0%": { transform: "translateX(0)" },
          "100%": { transform: "translateX(-50%)" },
        },
        "marquee-reverse": {
          "0%": { transform: "translateX(-50%)" },
          "100%": { transform: "translateX(0)" },
        },
        float: {
          "0%, 100%": { transform: "translateY(0) rotate(var(--tw-rotate, 0deg))" },
          "50%": { transform: "translateY(-8px) rotate(var(--tw-rotate, 0deg))" },
        },
        wiggle: {
          "0%, 100%": { transform: "rotate(-2deg)" },
          "50%": { transform: "rotate(2deg)" },
        },
        "progress-stripes": {
          "0%": { backgroundPosition: "0 0" },
          "100%": { backgroundPosition: "24px 0" },
        },
        "pulse-ring": {
          "0%": { boxShadow: "0 0 0 0 rgba(198, 246, 45, 0.7)" },
          "70%": { boxShadow: "0 0 0 7px rgba(198, 246, 45, 0)" },
          "100%": { boxShadow: "0 0 0 0 rgba(198, 246, 45, 0)" },
        },
        shimmer: {
          "0%": { backgroundPosition: "-400px 0" },
          "100%": { backgroundPosition: "400px 0" },
        },
        "spin-slow": {
          "0%": { transform: "rotate(0deg)" },
          "100%": { transform: "rotate(360deg)" },
        },
      },
      animation: {
        marquee: "marquee 36s linear infinite",
        "marquee-reverse": "marquee-reverse 40s linear infinite",
        "marquee-fast": "marquee 22s linear infinite",
        float: "float 5s ease-in-out infinite",
        wiggle: "wiggle 1.2s ease-in-out infinite",
        "progress-stripes": "progress-stripes 0.8s linear infinite",
        "pulse-ring": "pulse-ring 1.8s ease-out infinite",
        shimmer: "shimmer 1.4s linear infinite",
        "spin-slow": "spin-slow 9s linear infinite",
      },
    },
  },
  plugins: [],
};

export default config;
