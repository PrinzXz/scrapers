const axios = require("axios");
const cheerio = require("cheerio");

/**
 * Membersihkan format value yang menyatu (contoh: "AppleA15Bionic" -> "Apple A15 Bionic")
 */
function cleanValueText(key, text) {
  if (["TAC", "SNR", "CD", "IMEI"].includes(key) || text.length <= 3) {
    return text;
  }
  let cleaned = text.replace(/([a-z])([A-Z])/g, "$1 $2");
  cleaned = cleaned.replace(/(\d)([A-Za-z])/g, "$1 $2");
  cleaned = cleaned.replace(/([A-Za-z])(\d)/g, "$1 $2");
  if (cleaned === "/" || cleaned === "GPU") return null;
  return cleaned;
}

/**
 * Mengekstrak spesifikasi perangkat dari HTML Material-UI imei.info
 */
function parseImeiSpecs(html) {
  const $ = cheerio.load(html);
  const specs = {};
  const seenKeys = new Set();

  const junkKeys = new Set([
    "BASIC INFO",
    "Full device specification",
    "Checked today:",
    "Checked this month:",
    "Checked total:",
    "LANGUAGE:",
    "TAC in database:",
    "BASIC CHECKS",
    "ADVANCED CHECKS",
  ]);

  const junkKeywords = [
    "iOS",
    "Apple",
    "Android",
    "Adreno",
    "Mali",
    "Qualcomm",
    "MediaTek",
    "Nano",
    "Micro",
    "128GB",
    "256GB",
  ];

  $(".MuiBox-root, li, tr").each((i, el) => {
    const children = $(el).children();
    const texts = [];

    children.each((j, child) => {
      const text = $(child).text().trim();
      if (text && text.length < 150) texts.push(text);
    });

    if (texts.length === 2) {
      let key = texts[0];
      let val = texts[1];

      if (["TAC", "SNR", "CD", "IMEI"].includes(val)) {
        key = val;
        val = texts[0];
      }

      if (key && val && key !== val && key.length < 40 && val.length < 150) {
        if (!isNaN(key) && key.length <= 2) return;
        if (junkKeywords.includes(key) || key.length <= 2) return;
        if (junkKeys.has(key) || key.includes("iPhone") || key.includes("IMEI"))
          return;
        if (
          val.includes("Apple Carrier & Lock Status") ||
          val.includes("Expand info")
        )
          return;
        if (seenKeys.has(key)) return;

        const cleanedVal = cleanValueText(key, val);
        if (cleanedVal) {
          specs[key] = cleanedVal;
          seenKeys.add(key);
        }
      }
    }
  });

  return specs;
}

/**
 * Scraper utama untuk imei.info menggunakan bypass anabot
 */
async function scrapeImeiInfo(imei) {
  const url = `https://www.imei.info/?imei=${imei}`;
  const apikey = "freeApikey";
  const userAgent =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

  try {
    const bypassRes = await axios.get("https://anabot.my.id/api/tools/bypass", {
      params: { url, type: "source", apikey, userAgent },
    });

    if (!bypassRes.data.success) {
      return {
        success: false,
        error: "Bypass API Error: " + bypassRes.data.error,
      };
    }

    const resultObj = bypassRes.data.data.result || bypassRes.data.data;
    const html =
      typeof resultObj === "string"
        ? resultObj
        : resultObj.source || resultObj.html || resultObj.body;

    if (!html) {
      return {
        success: false,
        error: "Gagal mendapatkan source HTML dari API.",
      };
    }

    const $ = cheerio.load(html);

    if ($("title").text().includes("Just a moment")) {
      return {
        success: false,
        error: "Bypass API masih terkena Cloudflare Challenge.",
      };
    }

    let deviceName = $("h1").first().text().trim();
    const titleText = $("title").text().trim();

    if (!deviceName && titleText.includes("IMEI Details")) {
      const parts = titleText.split(imei);
      if (parts.length > 1) {
        deviceName = parts[1].replace("- IMEI.info", "").trim();
      }
    }

    if (!deviceName) {
      return {
        success: false,
        error: "IMEI tidak valid atau device tidak ditemukan di database.",
      };
    }

    const specifications = parseImeiSpecs(html);

    return {
      success: true,
      data: {
        imei,
        device: deviceName,
        specifications,
      },
    };
  } catch (error) {
    let msg = error.message;
    if (error.response?.data?.error) {
      msg =
        typeof error.response.data.error === "object"
          ? error.response.data.error.message
          : error.response.data.error;
    }
    return { success: false, error: msg };
  }
}

module.exports = scrapeImeiInfo;
