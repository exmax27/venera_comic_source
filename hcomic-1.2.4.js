class HComic extends ComicSource {
    // Name of the source
    name = "H-Comic"

    // Unique id of the source
    key = "hcomic"

    version = "1.2.4"

    minAppVersion = "1.6.0"

    // Update url
    url = "https://cdn.jsdelivr.net/gh/exmax27/venera_comic_source@main/hcomic.js"

    baseUrl = "https://h-comic.com"

    authBase = "https://h-comic.auth0.com"

    apiBase = "https://api.h-comic.com/api"

    clientId = "06o2Ynemb0DbDy8RBImlEGbyta1gT7mS"

    account = {
        /**
         * 账号密码登录：走 Auth0 的 password 授权。
         * 站点未开启该授权时会报 unauthorized_client，此时请用「网页登录」或「Token 登录」。
         */
        login: async (account, password) => {
            if (!account || !password) throw "请输入邮箱和密码"
            const body = JSON.stringify({
                grant_type: "password",
                username: String(account).trim(),
                password: String(password),
                client_id: this.clientId,
                connection: "Username-Password-Authentication",
                audience: "https://h-comic.auth0.com/api/v2/",
                scope: "openid profile email offline_access",
            })
            let res = null
            try {
                res = await Network.post(this.authBase + "/oauth/token", {
                    "Accept": "application/json",
                    "Content-Type": "application/json",
                }, body)
            } catch (e) {
                throw "网络错误：" + String(e)
            }
            let json = null
            try { json = JSON.parse(res.body) } catch (e) {}
            if (res.status !== 200 || !json || !json.access_token) {
                const desc = String((json && (json.error_description || json.error)) || ("HTTP " + res.status))
                if (/grant|unauthorized|not allowed/i.test(desc)) {
                    throw "站点未开放密码登录，请改用「网页登录」或「Token 登录」"
                }
                throw "登录失败：" + desc
            }
            this.saveData("access_token", json.access_token)
            if (json.refresh_token) this.saveData("refresh_token", json.refresh_token)
            if (json.expires_in) this.saveData("expires_at", String(Date.now() + Number(json.expires_in) * 1000))
        },

        loginWithWebview: {
            url: "https://h-comic.com/",
            checkStatus: (url, title) => {
                const u = String(url || "").split("#")[0].split("?")[0].replace(/\/$/, "")
                const t = String(title || "").trim().toLowerCase()
                if (/\/(login|register|signin|signup)$/i.test(u)) return false
                if (/(^|[\s\-_])(login|register|sign\s*in|sign\s*up)([\s\-_]|$)/i.test(t) || /(登錄|登入|註冊|注册)/.test(t)) return false
                if (/\/cdn-cgi\//i.test(u) || /\.(js|css|png|jpg|jpeg|gif|webp|svg|ico|woff2?)($|\?)/i.test(u)) return false
                if (!u.startsWith(this.baseUrl) && !u.startsWith("https://h-comic.link")) return false
                const home = String(this.baseUrl).replace(/\/$/, "")
                return u !== home && (u.startsWith(home + "/") || u.startsWith("https://h-comic.link/"))
            },
            onLoginSuccess: async () => {
                try {
                    let cookies = await Network.getCookies(this.baseUrl)
                    const out = []
                    let token = ""
                    for (const c of cookies || []) {
                        if (!c || !c.name) continue
                        out.push(new Cookie({ name: c.name, value: c.value, domain: ".h-comic.com" }))
                        if (!token) {
                            const cand = this.extractToken(c.value)
                            if (/^eyJ/.test(cand)) token = cand
                        }
                    }
                    if (out.length) await sendMessage({ method: "cookie", function: "set", url: this.baseUrl, cookies: out })
                    if (token) this.saveData("access_token", token)
                } catch (e) {}
            },
        },

        /**
         * 粘贴 Access Token 登录。
         * 获取方式：浏览器登录 h-comic.com 后，在 Network 里任意一个 api.h-comic.com 请求的
         * Request Headers 中复制 Authorization 的值（eyJ 开头的 JWT），或直接复制整行 Bearer xxx。
         */
        loginWithCookies: {
            fields: ["Access Token", "Refresh Token（可选，留空即可）"],
            validate: async (values) => {
                const raw = String((values && values[0]) || "").trim()
                const token = this.extractToken(raw)
                if (!token) return false
                const rt = String((values && values[1]) || "").trim()
                this.saveData("access_token", token)
                if (rt) this.saveData("refresh_token", rt)
                const ok = await this.checkToken()
                if (!ok) {
                    this.deleteData("access_token")
                    this.deleteData("refresh_token")
                }
                return ok
            },
        },

        logout: async () => {
            this.deleteData("access_token")
            this.deleteData("refresh_token")
            this.deleteData("expires_at")
            try { await sendMessage({ method: "cookie", function: "delete", url: this.baseUrl }) } catch (e) {}
        },
    }

    /** 从任意文本（token / Bearer / cookie 串）中提取 JWT */
    extractToken(raw) {
        const s = String(raw == null ? "" : raw).trim().replace(/^Bearer\s+/i, "")
        const m = s.match(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/)
        if (m) return m[0]
        if (s.length >= 60 && !/\s/.test(s)) return s
        return ""
    }

    authHeaders(extra) {
        const token = String(this.loadData("access_token") || "").trim().replace(/^Bearer\s+/i, "")
        const headers = {
            "Accept": "application/json, text/plain, */*",
            "Content-Type": "application/json",
            "Origin": this.baseUrl,
            "Referer": this.baseUrl + "/",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        }
        if (token) headers["Authorization"] = "Bearer " + token
        if (extra) for (const k in extra) headers[k] = extra[k]
        return headers
    }

    /** 统一请求 api.h-comic.com；401/403 抛登录失效 */
    async apiRequest(method, path, body, retried) {
        const url = this.apiBase + path
        const headers = this.authHeaders()
        const data = body === undefined ? undefined : JSON.stringify(body)
        let res = null
        switch (method) {
            case "GET": res = await Network.get(url, headers); break
            case "POST": res = await Network.post(url, headers, data); break
            case "PUT": res = await Network.put(url, headers, data); break
            case "DELETE": res = await Network.delete(url, headers); break
            default: throw "Unsupported method: " + method
        }
        if (!res) throw "网络请求失败"
        if (res.status === 401 || res.status === 403) {
            if (!retried && await this.refreshAccessToken()) {
                return this.apiRequest(method, path, body, true)
            }
            throw "登录已失效，请重新登录 h-comic"
        }
        const text = res.body == null ? "" : String(res.body)
        let json = null
        if (text) {
            try { json = JSON.parse(text) } catch (e) { json = null }
        }
        return { status: res.status, json, text }
    }

    /** 校验 token 是否有效：/api/users 返回 auth0|xxx 即有效 */
    async checkToken() {
        try {
            const r = await this.apiRequest("GET", "/users")
            return r.status === 200 && /^auth0\|/.test(r.text.trim())
        } catch (e) { return false }
    }

    /** 用 refresh_token 换新 access_token（Auth0 公共客户端，无需 secret） */
    async refreshAccessToken() {
        const rt = String(this.loadData("refresh_token") || "")
        if (!rt) return false
        try {
            const res = await Network.post(this.authBase + "/oauth/token", {
                "Accept": "application/json",
                "Content-Type": "application/json",
            }, JSON.stringify({
                grant_type: "refresh_token",
                client_id: this.clientId,
                refresh_token: rt,
            }))
            let json = null
            try { json = JSON.parse(res.body) } catch (e) { return false }
            if (res.status !== 200 || !json || !json.access_token) return false
            this.saveData("access_token", json.access_token)
            if (json.refresh_token) this.saveData("refresh_token", json.refresh_token)
            if (json.expires_in) this.saveData("expires_at", String(Date.now() + Number(json.expires_in) * 1000))
            return true
        } catch (e) {
            return false
        }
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
        enableTagsTranslate: false,
    }

    /** 收藏记录中的 comic 对象转 Comic；若未展开（只有 id 字符串）则返回 null */
    parseFavComic(doc) {
        if (!doc) return null
        const c = doc.comic && typeof doc.comic === "object" ? doc.comic : null
        if (!c) return null
        const titleObj = c.title || {}
        const title = titleObj.display || titleObj.pretty || titleObj.japanese || "Untitled"
        let cover = c.thumbnail || ""
        if (!cover && c.comic_source && c.media_id) {
            cover = "https://h-comic.link/api/" + c.comic_source + "/" + c.media_id + "/pages/1"
        }
        const tags = []
        for (const t of c.tags || []) {
            const n = t && (t.name_zh || t.name)
            if (n) tags.push(n)
        }
        let updateTime = null
        if (c.upload_date) {
            const d = new Date(c.upload_date * 1000)
            updateTime = d.toISOString().split("T")[0]
            tags.push(updateTime)
        }
        return new Comic({
            id: c.id + "|" + title,
            title: title,
            subTitle: titleObj.english || "",
            cover: cover,
            tags: tags,
            description: "",
            updateTime: updateTime,
        })
    }

    favorites = (() => {
        const self = this

        return {
            multiFolder: false,

            loadComics: async (page, folder) => {
                const r = await self.apiRequest("GET", "/favourites?page=" + (page || 1))
                if (r.status !== 200) throw "收藏夹读取失败，请确认已登录 h-comic"
                const data = r.json
                let docs = null
                let maxPage = 1
                if (Array.isArray(data)) {
                    docs = data
                } else if (data) {
                    if (Array.isArray(data.docs)) docs = data.docs
                    else if (Array.isArray(data.data)) docs = data.data
                    else if (data.data && Array.isArray(data.data.docs)) docs = data.data.docs
                    const pg = data.pages || (data.data && data.data.pages)
                    if (pg) maxPage = Number(pg) || 1
                }
                if (!docs) throw "收藏夹读取失败，请确认已登录 h-comic"
                const comics = []
                for (const d of docs) {
                    const c = self.parseFavComic(d)
                    if (c) comics.push(c)
                }
                return { comics: comics, maxPage: maxPage }
            },

            loadFolders: async (comicId) => {
                const folders = { default: "默认收藏" }
                const favorited = []
                if (comicId) {
                    const id = String(comicId).split("|")[0]
                    try {
                        const r = await self.apiRequest("GET", "/favourites/" + encodeURIComponent(id))
                        if (r.status === 200 && String(r.text || "").trim()) favorited.push("default")
                    } catch (e) {}
                }
                return { folders: folders, favorited: favorited }
            },

            addFolder: async (name) => {
                throw "h-comic 暂不支持自定义收藏分组"
            },

            deleteFolder: async (folderId) => {
                throw "h-comic 暂不支持自定义收藏分组"
            },

            addOrDelFavorite: async (comicId, folderId, isAdding, favoriteId) => {
                const id = String(comicId || "").split("|")[0]
                if (!id) throw "无效的漫画 ID"
                if (isAdding) {
                    const r = await self.apiRequest("POST", "/favourites", { comicId: id })
                    if (r.status !== 200) throw "收藏失败，HTTP " + r.status
                } else {
                    const r = await self.apiRequest("DELETE", "/favourites/" + encodeURIComponent(id))
                    if (r.status !== 200) throw "取消收藏失败，HTTP " + r.status
                }
                return "ok"
            },
        }
    })()

}
