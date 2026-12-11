class HComic extends ComicSource {
    // Name of the source
    name = "H-Comic"

    // Unique id of the source
    key = "hcomic"

    version = "1.2.1"

    minAppVersion = "1.6.0"

    // Update url
    url = "https://cdn.jsdelivr.net/gh/venera-app/venera-configs@main/hcomic.js"

    baseUrl = "https://h-comic.com"

    account = {
        // 原网页登录入口返回 404，已移除；改为粘贴浏览器 Cookie 登录，收藏功能继续使用同一 Cookie。
        loginWithCookies: {
            fields: ["Cookie"],
            validate: async (cookies) => {
                const raw = Array.isArray(cookies) ? cookies[0] : cookies
                let value = String(raw == null ? "" : raw).trim()
                if (!value) return false
                if (/^cookie\s*:/i.test(value)) value = value.replace(/^cookie\s*:\s*/i, "")
                const pairs = []
                for (const part of value.split(";")) {
                    const p = part.trim()
                    if (!p || p.indexOf("=") < 0) continue
                    const idx = p.indexOf("=")
                    const name = p.slice(0, idx).trim()
                    let v = p.slice(idx + 1).trim()
                    if (!name || !v) continue
                    try { v = decodeURIComponent(v) } catch (e) {}
                    pairs.push(new Cookie({ name: name, value: v, domain: ".h-comic.com" }))
                }
                if (!pairs.length) return false
                await sendMessage({ method: "cookie", function: "delete", url: this.baseUrl })
                await sendMessage({ method: "cookie", function: "set", url: this.baseUrl, cookies: pairs })
                try {
                    const res = await Network.get(this.baseUrl + "/api/library?status=FAVORITE", { "Accept": "application/json" })
                    return !!res && res.status === 200 && !/\blogin\b|登入|登錄/i.test(String(res.body || "").slice(0, 1000))
                } catch (e) {
                    return false
                }
            },
        },
        logout: async () => {
            await sendMessage({ method: "cookie", function: "delete", url: "https://h-comic.com" })
            await sendMessage({ method: "cookie", function: "delete", url: "https://h-comic.link" })
        },
    }

    /**
     * [Optional] init function
     */
    init() {

    }

    async getHtml(url) {
        let res = await Network.get(url, {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
        });
        if (res.status !== 200) throw `Invalid status: ${res.status}`;
        return res.body;
    }

    extractData(html) {
        // 提取 SvelteKit 内嵌的 data: [null, {...}, ...]
        let start = html.indexOf("data:");
        if (start < 0) return null
        start = html.indexOf("[", start)
        if (start < 0) return null
        // 用括号深度找配对的 ']'，避免非贪婪正则被对象内部的 '}' 截断
        let depth = 0, end = -1, inString = false, quote = "", escaped = false
        for (let i = start; i < html.length; i++) {
            let ch = html[i]
            if (inString) {
                if (escaped) { escaped = false; continue }
                if (ch === "\\") { escaped = true; continue }
                if (ch === quote) inString = false
                continue
            }
            if (ch === '"' || ch === "'") { inString = true; quote = ch; continue }
            if (ch === "[") depth++
            else if (ch === "]") {
                depth--
                if (depth === 0) { end = i; break }
            }
        }
        if (end < 0) return null
        let arrayText = html.substring(start, end + 1)
        let objects = []
        try {
            objects = JSON.parse(arrayText)
        } catch (e) {
            try {
                // SvelteKit 偶尔会输出未加引号的键名，沿用旧源的修复逻辑
                let fixed = arrayText.replace(/([{,]\s*)([a-zA-Z_][a-zA-Z0-9_]*)\s*:/g, '$1"$2":')
                objects = JSON.parse(fixed)
            } catch (e2) {
                try { objects = new Function("return " + arrayText)() }
                catch (e3) { return null }
            }
        }
        for (let item of objects) {
            if (item && typeof item === "object" && !Array.isArray(item)) {
                return item
            }
        }
        return null
    }

    extractMaxPage(html) {
        let match = html.match(/name="page"[^>]*max="(\d+)"/);
        if (match) {
            return parseInt(match[1]);
        }
        return 1;
    }

    parseComic(c) {
        let title = c.title.display || c.title.pretty || c.title.japanese;
        let tags = c.tags ? c.tags.map(t => t.name_zh || t.name) : [];
        let updateTime = null;
        if (c.upload_date) {
            let date = new Date(c.upload_date * 1000).toISOString().split('T')[0];
            tags.push(date);
            updateTime = date;
        }
        return new Comic({
            id: `${c.id}|${title}`,
            title: title,
            subTitle: c.title.english,
            cover: c.thumbnail,
            tags: tags,
            description: "",
            updateTime: updateTime
        });
    }

    // explore page list
    explore = [
        {
            // title of the page.
            title: "h-comic",

            /// multiPartPage or multiPageComicList or mixed
            type: "multiPartPage",

            /**
             * load function
             * @param page {number | null} - page number, null for `singlePageWithMultiPart` type
             * @returns {{}}
             */
            load: async (page) => {
                let html = await this.getHtml(this.baseUrl);
                let data = this.extractData(html);
                if (!data || !data.comics) return [];
                
                let comics = data.comics.map(c => this.parseComic(c));
                return [{ title: "随机漫画", comics }];
            }
        }
    ]

    // categories
    category = {
        /// title of the category page
        title: "H-Comic",
        parts: [
            {
                // title of the part
                name: "热门TAG",

                // fixed or random or dynamic
                type: "fixed",

                categories: [
                    { label: "全部", target: { page: "category", attributes: { category: "全部" } } },
                    { label: "全彩", target: { page: "category", attributes: { category: "全彩", param: "全彩" } } },
                    { label: "無修正", target: { page: "category", attributes: { category: "無修正", param: "無修正" } } },
                    { label: "蘿莉", target: { page: "category", attributes: { category: "蘿莉", param: "蘿莉" } } },
                    { label: "制服", target: { page: "category", attributes: { category: "制服", param: "制服" } } },
                    { label: "巨乳", target: { page: "category", attributes: { category: "巨乳", param: "巨乳" } } },
                    { label: "黑絲 / 白襪", target: { page: "category", attributes: { category: "黑絲 / 白襪", param: "黑絲 / 白襪" } } },
                    { label: "NTR", target: { page: "category", attributes: { category: "NTR", param: "netorare" } } },
                    { label: "足交 / 腳交", target: { page: "category", attributes: { category: "足交 / 腳交", param: "footjob" } } },
                    { label: "女學生", target: { page: "category", attributes: { category: "女學生", param: "女學生" } } },
                    { label: "眼鏡控", target: { page: "category", attributes: { category: "眼鏡控", param: "眼鏡控" } } },
                    { label: "口交", target: { page: "category", attributes: { category: "口交", param: "口交" } } },
                    { label: "正太控", target: { page: "category", attributes: { category: "正太控", param: "正太控" } } },
                    { label: "年上", target: { page: "category", attributes: { category: "年上", param: "年上" } } },
                    { label: "亂倫", target: { page: "category", attributes: { category: "亂倫", param: "亂倫" } } },
                    { label: "熟女 / 人妻", target: { page: "category", attributes: { category: "熟女 / 人妻", param: "熟女 / 人妻" } } },
                    { label: "同志 BL", target: { page: "category", attributes: { category: "同志 BL", param: "同志 BL" } } },
                    { label: "黑肉", target: { page: "category", attributes: { category: "黑肉", param: "黑肉" } } },
                    { label: "泳裝", target: { page: "category", attributes: { category: "泳裝", param: "泳裝" } } },
                    { label: "手淫", target: { page: "category", attributes: { category: "手淫", param: "手淫" } } },
                    { label: "肌肉", target: { page: "category", attributes: { category: "肌肉", param: "肌肉" } } },
                    { label: "姐姐 / 妹妹", target: { page: "category", attributes: { category: "姐姐 / 妹妹", param: "姐姐 / 妹妹" } } },
                    { label: "捆綁", target: { page: "category", attributes: { category: "捆綁", param: "捆綁" } } },
                    { label: "調教", target: { page: "category", attributes: { category: "調教", param: "調教" } } },
                    { label: "催眠", target: { page: "category", attributes: { category: "催眠", param: "催眠" } } },
                    { label: "露出", target: { page: "category", attributes: { category: "露出", param: "露出" } } },
                    { label: "群交", target: { page: "category", attributes: { category: "群交", param: "群交" } } },
                    { label: "肛交", target: { page: "category", attributes: { category: "肛交", param: "肛交" } } },
                    { label: "獸交", target: { page: "category", attributes: { category: "獸交", param: "獸交" } } }
                ]
            }
        ],
        // enable ranking page
        enableRankingPage: false,
    }

    /// category comic loading related
    categoryComics = {
        /**
         * load comics of a category
         * @param category {string} - category name
         * @param param {string?} - category param
         * @param options {string[]} - options from optionList
         * @param page {number} - page number
         * @returns {Promise<{comics: Comic[], maxPage: number}>}
         */
        load: async (category, param, options, page) => {
            let sort = options[0];
            let path = sort === "random" ? "/random" : "/";
            
            let url = `${this.baseUrl}${path}?page=${page}&q=`;

            if (param) {
                url += `&tag=${encodeURIComponent(param)}`;
            } else {
                url += `&tag=`;
            }

            let html = await this.getHtml(url);
            let data = this.extractData(html);
            let maxPage = sort === "random" ? null : this.extractMaxPage(html);

            if (!data || !data.comics) return { comics: [], maxPage: page };

            let comics = data.comics.map(c => this.parseComic(c));
            
            return {
                comics: comics,
                maxPage: maxPage
            }
        },
        // [Optional] provide options for category comic loading
        optionList: [
            {
                options: [
                    "latest-最近更新",
                    "random-随机刷新"
                ]
            }
        ],
        ranking: {
            options: [],
            load: async (option, page) => {
                return { comics: [], maxPage: 0 };
            }
        }
    }

    /// search related
    search = {
        /**
         * load search result
         * @param keyword {string}
         * @param options {string[]} - options from optionList
         * @param page {number}
         * @returns {Promise<{comics: Comic[], maxPage: number}>}
         */
        load: async (keyword, options, page) => {
            // Placeholder for search
            let url = `${this.baseUrl}/?q=${encodeURIComponent(keyword)}&tag=&page=${page}`;
            let html = await this.getHtml(url);
            let data = this.extractData(html);
            let maxPage = this.extractMaxPage(html);

            if (!data || !data.comics) return { comics: [], maxPage: page };

            let comics = data.comics.map(c => this.parseComic(c));

            return { comics, maxPage };
        },
        optionList: [],
        enableTagsSuggestions: false,
    }

    /// single comic related
    comic = {
        loadInfo: async (id) => {
            let realId = id;
            let title_temp = "view";
            if (id.includes('|')) {
                let parts = id.split('|');
                realId = parts[0];
                title_temp = parts.slice(1).join('|');
            }

            let url = `${this.baseUrl}/comics/${encodeURIComponent(title_temp)}/1?id=${realId}`;
            let html = await this.getHtml(url);
            let data = this.extractData(html);
            
            if (!data || !data.comic) throw "Failed to load comic info";
            let c = data.comic;

            let title = c.title.display || c.title.pretty || c.title.japanese;
            let subTitle = c.title.english;
            
            let cover = c.thumbnail;
            if (!cover && c.comic_source && c.media_id) {
                cover = `https://h-comic.link/api/${c.comic_source}/${c.media_id}/pages/1`;
            }

            let tags = {};
            if (c.tags) {
                tags["标签"] = c.tags.map(t => t.name_zh || t.name);
            }
            
            let updateTime = null;
            if (c.upload_date) {
                let date = new Date(c.upload_date * 1000).toISOString().split('T')[0];
                tags["日期"] = [date];
                updateTime = date;
            }

            let description = c.title.japanese || "";

            // Encode source, media_id, num_pages into chapter ID
            let chapterId = `${c.comic_source}|${c.media_id}|${c.num_pages}`;

            let chapters = new Map();
            let group = new Map();
            group.set(chapterId, "全一话");
            chapters.set("章节", group);

            return new ComicDetails({
                title: title,
                subTitle: subTitle,
                cover: cover,
                description: description,
                tags: tags,
                chapters: chapters,
                updateTime: updateTime
            });
        },
        loadEp: async (comicId, epId) => {
            let parts = epId.split('|');
            let source = parts[0];
            let mediaId = parts[1];
            let numPages = parseInt(parts[2]);

            let images = [];
            for (let i = 1; i <= numPages; i++) {
                images.push(`https://h-comic.link/api/${source}/${mediaId}/pages/${i}`);
            }

            return { images: images };
        },
        onClickTag: (namespace, tag) => {
            return {
                page: "category",
                attributes: {
                    category: "tag",
                    param: tag
                }
            };
        },
        link: {
            domains: ['h-comic.com'],
            linkToId: (url) => {
                let idMatch = url.match(/id=(\d+)/);
                let titleMatch = url.match(/\/comics\/([^/]+)/);
                if (idMatch) {
                    let id = idMatch[1];
                    let title = titleMatch ? decodeURIComponent(titleMatch[1]) : "view";
                    return `${id}|${title}`;
                }
                return null;
            }
        },
        enableTagsTranslate: false
    }

    favorites = (() => {
        const self = this;
        const helpers = {};

        helpers.libraryHeaders = async () => {
            const headers = {
                "Accept": "application/json",
                "Content-Type": "application/json",
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
                "Referer": self.baseUrl + "/",
            }
            let cookies = []
            try { cookies = await Network.getCookies(self.baseUrl) || [] } catch (e) {}
            const pairs = []
            for (let c of cookies) {
                if (!c || !c.name) continue
                let name = String(c.name)
                if (!/^(token|access[_-]?token|jwt|auth|authorization|session|__secure-|__host-)/i.test(name)) continue
                let value = c.value == null ? "" : String(c.value).trim()
                if (!value) continue
                try { value = decodeURIComponent(value) } catch (e) {}
                if (name.toLowerCase() === "authorization") {
                    headers["Authorization"] = /^(Bearer|Basic|Token|JWT|User|Key)\s+/i.test(value) ? value : "Bearer " + value
                } else {
                    pairs.push(name + "=" + value)
                    if (/^(token|access[_-]?token|jwt|auth_token)$/i.test(name) && !headers["Authorization"]) headers["Authorization"] = "Bearer " + value
                }
            }
            if (pairs.length && !headers["Cookie"]) headers["Cookie"] = pairs.join("; ")
            if (!headers["Authorization"]) {
                let token = ""
                try { token = self.loadData("accessToken") || self.loadData("token") || "" } catch (e) {}
                if (token) headers["Authorization"] = "Bearer " + String(token).replace(/^Bearer\s+/i, "")
            }
            return headers
        };

        helpers.libraryRequest = async (path, options) => {
            const url = self.baseUrl + path
            const headers = await helpers.libraryHeaders()
            const res = await Network.fetch(url, {
                method: options && options.method || "GET",
                headers: headers,
                body: options && options.body ? JSON.stringify(options.body) : undefined,
            })
            if (!res || !(res.ok || res.status === 200)) throw "未登入或登入已失效，請先登入 h-comic"
            let json = null
            try { json = await res.json() } catch (e) { json = null }
            if (json && json.ret === false) throw "未登入或登入已失效，請先登入 h-comic"
            return json
        };

        helpers.libraryItems = (json) => {
            if (!json) return null
            let raw = json
            if (Array.isArray(json.data)) raw = json.data
            else if (json.data && Array.isArray(json.data.items)) raw = json.data.items
            else if (json.items) raw = json.items
            return Array.isArray(raw) ? raw : null
        };

        helpers.libraryComicId = (item) => {
            if (!item) return null
            let id = item.comicId || item.comic_id || item.id
            if (id === undefined || id === null) return null
            if (item.comicSlug || item.slug) return id + "|" + (item.comicSlug || item.slug)
            return String(id)
        };

        helpers.parseLibraryComic = (item) => {
            let cid = helpers.libraryComicId(item)
            if (!cid) return null
            let title = item.comicTitle || item.title || item.comicSlug || item.slug || "Untitled"
            return new Comic({
                id: String(cid),
                title: title,
                subTitle: item.author || "",
                cover: item.coverImage || item.cover || item.thumbnail || "",
                tags: item.status ? [String(item.status)] : [],
                description: "",
                updateTime: item.updatedAt || null,
            })
        };

        helpers.findLibraryItem = async (comicId) => {
            let target = String(comicId || "").split("|")[0]
            const json = await helpers.libraryRequest("/api/library?status=FAVORITE")
            const items = helpers.libraryItems(json) || []
            for (let item of items) {
                if (String(helpers.libraryComicId(item)).split("|")[0] === target) return item
            }
            return null
        };

        return {
            multiFolder: false,
            isOldToNewSort: false,
            libraryHeaders: helpers.libraryHeaders,
            libraryRequest: helpers.libraryRequest,
            libraryItems: helpers.libraryItems,
            libraryComicId: helpers.libraryComicId,
            parseLibraryComic: helpers.parseLibraryComic,
            findLibraryItem: helpers.findLibraryItem,

            loadComics: async (page, folder) => {
                const json = await helpers.libraryRequest("/api/library?status=FAVORITE")
                const items = helpers.libraryItems(json)
                if (!items) throw "收藏夹读取失败，请确认已登录 h-comic"
                const comics = []
                for (let item of items) {
                    const c = helpers.parseLibraryComic(item)
                    if (c) comics.push(c)
                }
                return { comics, maxPage: 1 }
            },

            loadFolders: async (comicId) => {
                const json = await helpers.libraryRequest("/api/library?status=FAVORITE")
                const items = helpers.libraryItems(json) || []
                const folders = {}
                if (items.length > 0) folders["default"] = "默认收藏"
                const favorited = []
                if (comicId) {
                    const target = String(comicId).split("|")[0]
                    if (items.some(item => String(helpers.libraryComicId(item)).split("|")[0] === target)) favorited.push("default")
                }
                return { folders, favorited }
            },

            addFolder: async (name) => {
                throw "h-comic 暂不支持自定义收藏分组"
            },

            deleteFolder: async (folderId) => {
                throw "h-comic 暂不支持自定义收藏分组"
            },

            addOrDelFavorite: async (comicId, folderId, isAdding, favoriteId) => {
                const id = String(comicId || "").split("|")[0]
                if (!id) return "ok"
                if (isAdding) {
                    await helpers.libraryRequest("/api/library/status", {
                        method: "POST",
                        body: { comicId: Number(id) || id, status: "FAVORITE" },
                    })
                    return "ok"
                }
                const item = await helpers.findLibraryItem(id)
                if (!item) return "ok"
                const fid = String(helpers.libraryComicId(item)).split("|")[0]
                await helpers.libraryRequest("/api/library/status", {
                    method: "POST",
                    body: { comicId: Number(fid) || fid, status: null },
                })
                return "ok"
            },
        }
    })();
}
