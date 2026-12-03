import { Cinzel, Cormorant_Garamond, Inter, Montserrat, Playfair_Display } from "next/font/google";

// Títulos (serif). Cinzel es la opción por defecto: capitales romanas, como el logo.
export const cinzel = Cinzel({ subsets: ["latin"], variable: "--font-cinzel", display: "swap" });
export const cormorant = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-cormorant",
  display: "swap",
  preload: false,
});
export const playfair = Playfair_Display({
  subsets: ["latin"],
  variable: "--font-playfair",
  display: "swap",
  preload: false,
});

// Texto.
export const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
export const montserrat = Montserrat({
  subsets: ["latin"],
  variable: "--font-montserrat",
  display: "swap",
  preload: false,
});

export const fontVariables = [cinzel, cormorant, playfair, inter, montserrat].map((f) => f.variable).join(" ");
