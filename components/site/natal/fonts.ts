import { Pinyon_Script } from "next/font/google";

// Stage 18: the script face of the Christmas catalog, only on the season
// titles (/natal and the home banner).
export const natalScript = Pinyon_Script({
  variable: "--font-natal-script",
  subsets: ["latin"],
  weight: "400",
});
