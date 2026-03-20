const axios = require("axios");
const { execSync } = require("child_process");

class Shinigami {
  constructor() {
    this.baseUrl = "https://api.shngm.io/v1";
    this.siteUrl = "https://c.shinigami.asia";
    this.headers = {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
      "Accept": "application/json, text/plain, */*",
      "Origin": "https://c.shinigami.asia",
      "Referer": "https://c.shinigami.asia/",
    };
    this.assetsBaseUrl = "https://assets.shngm.id/";
  }

  _fetch = async (endpoint) => {
    const url = endpoint.startsWith("http") ? endpoint : `${this.baseUrl}/${endpoint}`;
    try {
      const response = await axios.get(url, { headers: this.headers });
      return response.data;
    } catch (error) {
      if (error.response && error.response.status === 403) {
        console.log("Axios blocked (403), falling back to curl...");
        try {
          const headerArgs = Object.entries(this.headers)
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
          return JSON.parse(output);
        } catch (curlError) {
          throw new Error("Both axios and curl failed: " + curlError.message);
        }
      }
      throw error;
    }
  };

  _getThumb = (item) => {
    const thumb = item.cover_image_url || item.manga_cover || item.manga_thumbnail || item.cover_portrait_url;
    if (!thumb) return null;
    return thumb.startsWith("http") ? thumb : `${this.assetsBaseUrl}${thumb}`;
  };

  _mapManga = (item) => {
    const uuid = item.manga_uuid || item.manga_id || item.uuid || item.id;
    return {
      title: item.title,
      thumbnail: this._getThumb(item),
      type: item.manga_type || (item.taxonomy?.type?.[0]?.name),
      score: item.manga_rating || item.user_rate,
      status: item.manga_status || item.status,
      url: `${this.siteUrl}/series/${uuid}`,
      uuid: uuid
    };
  };

  /**
   * Get latest updates
   * @returns {Promise<Array>}
   */
  latest = async () => {
    try {
      const response = await this._fetch("manga/list?type=project&page=1&page_size=24&is_update=true&sort=latest&sort_order=desc");
      if (response.retcode !== 0) throw new Error(response.message || "Failed to fetch latest");
      
      const list = response.data?.list || response.data || [];
      return list.map(item => {
        const manga = item.manga || item;
        const mapped = this._mapManga(manga);
        return {
          ...mapped,
          title: item.title || mapped.title,
          last_chapter: item.chapter_number,
        };
      });
    } catch (err) {
      throw err;
    }
  };

  /**
   * Search for series
   * @param {string} q Query
   * @returns {Promise<Array>}
   */
  search = async (q) => {
    try {
      const response = await this._fetch(`manga/list?q=${encodeURIComponent(q)}&page=1&page_size=24&sort=latest&sort_order=desc`);
      if (response.retcode !== 0) throw new Error(response.message || "Search failed");

      const list = response.data?.list || response.data || [];
      return list.map(item => this._mapManga(item));
    } catch (err) {
      throw err;
    }
  };

  /**
   * Get series detail and chapter list
   * @param {string} uuid Manga UUID or URL
   * @returns {Promise<Object>}
   */
  detail = async (input) => {
    try {
      if (!input) throw new Error("Input UUID/URL is required");
      const uuid = input.includes("/series/") ? input.split("/series/")[1].split("/")[0] : 
                   input.includes("/manga/") ? input.split("/manga/")[1].split("/")[0] : input;
      const detailRes = await this._fetch(`manga/detail/${uuid}`);
      if (detailRes.retcode !== 0) throw new Error(detailRes.message || "Detail fetch failed");

      const chapterRes = await this._fetch(`chapter/${uuid}/list?page=1&page_size=500&sort_by=chapter_number&sort_order=desc`);
      
      const item = detailRes.data;
      const mapped = this._mapManga(item);
      const metadata = {
        ...mapped,
        alternative: item.alternative_title,
        author: item.manga_author,
        artist: item.manga_artist,
        genres: item.manga_genres?.map(g => g.name || g) || item.Genre?.map(g => g.name || g) || [],
        synopsis: item.manga_description || item.description,
      };

      const chapters = (chapterRes.data?.list || chapterRes.data || []).map(ch => ({
        title: `Chapter ${ch.chapter_number}${ch.chapter_title ? ': ' + ch.chapter_title : ''}`,
        chapter: ch.chapter_number,
        url: `${this.siteUrl}/chapter/${ch.chapter_uuid || ch.chapter_id}`,
        uuid: ch.chapter_uuid || ch.chapter_id,
        release: ch.released_at || ch.created_at
      }));

      return {
        metadata,
        chapters
      };
    } catch (err) {
      throw err;
    }
  };

  /**
   * Get chapter images
   * @param {string} uuid Chapter UUID or URL
   * @returns {Promise<Object>}
   */
  chapter = async (input) => {
    try {
      const uuid = input.includes("/chapter/") ? input.split("/chapter/")[1].split("/")[0] : input;
      const response = await this._fetch(`chapter/detail/${uuid}`);
      if (response.retcode !== 0) throw new Error(response.message || "Chapter fetch failed");

      const data = response.data;
      const baseUrl = data.base_url || "https://assets.shngm.id";
      const path = data.chapter.path;
      const images = data.chapter.data.map(filename => `${baseUrl}${path}${filename}`);

      const chapterTitle = (data.chapter.chapter_title && data.chapter.chapter_title !== "undefined") ? data.chapter.chapter_title : `Chapter ${data.chapter.chapter_number}`;

      return {
        title: chapterTitle,
        chapter: data.chapter.chapter_number,
        images: images,
        manga_uuid: data.chapter.manga_uuid || data.chapter.manga_id
      };
    } catch (err) {
      throw err;
    }
  };
}

module.exports = new Shinigami();
