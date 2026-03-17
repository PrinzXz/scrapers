const axios = require("axios");
const cheerio = require("cheerio");
const { execSync } = require("child_process");

class Samehadaku {
  constructor() {
    this.url = "https://v2.samehadaku.how";
    this.headers = {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
      Accept:
        "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7",
      "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
      "Accept-Encoding": "gzip, deflate, br, zstd",
      "Cache-Control": "max-age=0",
      "Sec-Ch-Ua":
        '"Chromium";v="122", "Not(A:Brand";v="24", "Google Chrome";v="122"',
      "Sec-Ch-Ua-Mobile": "?0",
      "Sec-Ch-Ua-Platform": '"Windows"',
      "Sec-Fetch-Dest": "document",
      "Sec-Fetch-Mode": "navigate",
      "Sec-Fetch-Site": "none",
      "Sec-Fetch-User": "?1",
      "Upgrade-Insecure-Requests": "1",
    };
  }

  _fetch = async (url) => {
    try {
      const response = await axios.get(url, { headers: this.headers });
      return response.data;
    } catch (error) {
      if (error.response && error.response.status === 403) {
        console.log("Axios blocked (403), falling back to curl...");
        try {
          const headerArgs = Object.entries(this.headers)
            .filter(([k]) => k.toLowerCase() !== "accept-encoding")
            .map(([k, v]) => `-H "${k}: ${v}"`)
            .join(" ");
          const command = `curl.exe -s -L --compressed ${headerArgs} "${url}"`;
          const output = execSync(command, {
            encoding: "utf-8",
            maxBuffer: 1024 * 1024 * 10,
          });

          if (!output || output.trim().length === 0) {
            throw new Error("Curl returned empty output");
          }
          if (output.includes("<title>Just a moment...</title>")) {
            throw new Error("Curl blocked by Cloudflare challenge");
          }
          return output;
        } catch (curlError) {
          throw new Error("Both axios and curl failed: " + curlError.message);
        }
      }
      throw error;
    }
  };
  latest = async () => {
    try {
      const data = await this._fetch(this.url);
      let $ = cheerio.load(data);
      let array = [];
      $(".post-show ul li").each((ul, el) => {
        let url = $(el).find(".thumb > a").attr("href");
        let title =
          $(el).find(".dtla .entry-title a").text().trim() ||
          $(el).find(".thumb > a").attr("alt");
        let thumb = $(el).find(".thumb img").attr("src");
        let episode = $(el).find(".dtla span author").eq(0).text().trim();
        let author = $(el).find(".dtla span author").eq(1).text().trim();
        let release =
          $(el)
            .find(".dtla span")
            .filter((i, el) => $(el).text().includes("Released on"))
            .text()
            .split(":")[1]
            ?.trim() || "";
        array.push({
          title,
          thumb,
          episode,
          author,
          release,
          url,
        });
      });
      return array;
    } catch (err) {
      throw err;
    }
  };
  search = async (q) => {
    try {
      const data = await this._fetch(`${this.url}/?s=` + encodeURIComponent(q));
      let $ = cheerio.load(data);
      let array = [];
      $(".animepost").each((ul, el) => {
        let title =
          $(el).find(".animposx a").attr("title") ||
          $(el).find(".animposx a").attr("alt");
        let url = $(el).find(".animposx a").attr("href");
        let thumbnail = $(el)
          .find(".animposx a .content-thumb img")
          .attr("src");
        let type = $(el).find(".animposx a .content-thumb .type").text().trim();
        let score = $(el)
          .find(".animposx a .content-thumb .score")
          .text()
          .trim();
        let synopsis = $(el).find(".stooltip .ttls").text().trim();

        array.push({
          title,
          type,
          score,
          thumbnail,
          url,
          synopsis,
        });
      });
      return array;
    } catch (err) {
      throw err;
    }
  };
  detail = async (url) => {
    try {
      const data = await this._fetch(url);
      let $ = cheerio.load(data);
      let metadata = {};
      const title = $(".infox .anim-detail").text().trim();
      $(".infox .spe span").each((i, el) => {
        let key = $(el).find("b").text().replace(":", "").trim();
        let value = $(el).text().replace($(el).find("b").text(), "").trim();
        if (key) metadata[key.toLowerCase()] = value;
      });

      const animeDetails = {
        title,
        japanese: metadata["japanese"] || "",
        synonyms: metadata["synonyms"] || "",
        english: metadata["english"] || "",
        status: metadata["status"] || "",
        type: metadata["type"] || "",
        source: metadata["source"] || "",
        duration: metadata["duration"] || "",
        totalEpisode: metadata["total episode"] || "",
        season: $(".infox .spe span")
          .filter((_, el) => $(el).text().includes("Season"))
          .find("a")
          .text()
          .trim(),
        studio: $(".infox .spe span")
          .filter((_, el) => $(el).text().includes("Studio"))
          .find("a")
          .text()
          .trim(),
        released: metadata["released"] || "",
        thumbnail: $(".thumb img").attr("src"),
      };

      const eps = [];
      $(".lstepsiode ul li").each((ul, el) => {
        eps.push({
          title: $(el).find(".epsleft .lchx a").text().trim(),
          url: $(el).find(".epsleft .lchx a").attr("href"),
          date: $(el).find(".epsleft .date").text().trim(),
          episode: $(el).find(".epsright .eps a").text().trim(),
        });
      });
      return {
        metadata: animeDetails,
        episode: eps,
      };
    } catch (err) {
      throw err;
    }
  };
  episode = async (url) => {
    try {
      const data = await this._fetch(url);
      const $ = cheerio.load(data);
      let download = [];
      $(".download-eps").each((_, div) => {
        let type = $(div).find("p b").text().trim();
        let list = [];
        $(div)
          .find("ul li")
          .each((_, el) => {
            let quality = $(el).find("strong").text().trim();
            let links = [];
            $(el)
              .find("span a")
              .each((_, a) => {
                links.push({
                  vendor: $(a).text().trim(),
                  url: $(a).attr("href"),
                });
              });
            list.push({ quality, links });
          });
        if (list.length > 0) download.push({ type, list });
      });

      let metadata = {};
      let title = $("h1.entry-title").text().trim() || $("title").text().trim();
      let genre = $(".infox .genre-info a")
        .map((i, a) => $(a).text().trim())
        .get();
      let thumbnail = $(".thumb img").attr("src");
      let synopsis = $(".infox .desc .entry-content").text().trim();
      metadata = {
        title,
        genre,
        thumbnail,
        synopsis,
      };

      return { metadata, download };
    } catch (error) {
      console.error("Error fetching episode data:", error);
      throw new Error("Unable to fetch data");
    }
  };
}

module.exports = new Samehadaku();

// const s = new Samehadaku();
// s.latest().then(console.log);
// s.search("one piece").then(console.log);
// s.detail("http://v2.samehadaku.how/anime/fate-strange-fake/").then(console.log);
// s.episode("http://v2.samehadaku.how/fate-strange-fake-episode-1/").then(console.log);
