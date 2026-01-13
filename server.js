/**
 * M3U8 Scraper API
 * ----------------
 * - Loads embed providers in a real headless browser
 * - Waits for JS player to load
 * - Intercepts network requests
 * - Extracts REAL .m3u8 (ignores ads / fake streams)
 * - Returns JSON
 */

import express from "express";
import { chromium } from "playwright";

const app = express();
const PORT = process.env.PORT || 3000;

/**
 * =========================
 * PROVIDERS
 * =========================
 * Add or remove providers here.
 * Each provider MUST return an embed URL using TMDB ID.
 *
 * Order matters:
 * First provider that returns a valid m3u8 wins.
 */
const PROVIDERS = [
  (tmdb) => `https://uembed.xyz/?id=${tmdb}`,
  // (tmdb) => `https://another-provider.com/embed/${tmdb}`,
];

/**
 * =========================
 * M3U8 FILTER
 * =========================
 * This blocks:
 * - ads
 * - preview streams
 * - fake / short URLs
 */
function isValidM3U8(url) {
  if (!url.endsWith(".m3u8")) return false;
  if (url.includes("ads")) return false;
  if (url.includes("preview")) return false;
  if (url.length < 40) return false;
  return true;
}

/**
 * =========================
 * CORE SCRAPER FUNCTION
 * =========================
 * - Opens Chromium
 * - Listens to ALL network requests
 * - Captures first valid m3u8
 */
async function grabM3U8(embedUrl) {
  const browser = await chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  const page = await browser.newPage();
  let foundM3U8 = null;

  // Listen to every request the page makes
  page.on("request", (req) => {
    const url = req.url();
    if (!foundM3U8 && isValidM3U8(url)) {
      foundM3U8 = url;
    }
  });

  try {
    // Load page and wait for player activity
    await page.goto(embedUrl, { waitUntil: "networkidle" });
    await page.waitForTimeout(8000); // allow JS player to load stream
  } catch (err) {
    console.error("Page error:", err.message);
  }

  await browser.close();
  return foundM3U8;
}

/**
 * =========================
 * MOVIE ENDPOINT
 * =========================
 * Example:
 *   /movie/83533
 */
app.get("/movie/:tmdb", async (req, res) => {
  const { tmdb } = req.params;

  for (const provider of PROVIDERS) {
    const embedUrl = provider(tmdb);

    console.log("Trying provider:", embedUrl);
    const m3u8 = await grabM3U8(embedUrl);

    if (m3u8) {
      return res.json({
        success: true,
        tmdb,
        m3u8,
        provider: embedUrl,
      });
    }
  }

  return res.json({
    success: false,
    error: "No valid m3u8 found from providers",
  });
});

/**
 * =========================
 * SERVER START
 * =========================
 */
app.listen(PORT, () => {
  console.log(`✅ API running on port ${PORT}`);
});
