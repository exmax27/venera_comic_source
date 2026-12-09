class Wnacg extends ComicSource {
    // Note: The fields which are marked as [Optional] should be removed if not used

    // name of the source
    name = "紳士漫畫"

    // unique id of the source
    key = "wnacg"

    version = "1.1.1"

    minAppVersion = "1.0.0"

    // update url
    url = "https://cdn.jsdelivr.net/gh/exmax27/venera_comic_source@main/%E7%B4%B3%E5%A3%AB%E6%BC%AB%E7%95%AB.js"

    // 内置线路，取自发布页 https://wnacglink.com/config.json 的 sites（2026-12）。
    // 必须在没刷新过域名列表时也能直接用，否则 baseUrl 抛错、设置页也建不出来
    static defaultDomains = [
        "www.westnote.shop",
        "www.wnacgfan.shop",
        "www.wncomics.shop",
        "www.wngallery.shop",
    ];

    // 当前线路列表，启动时从发布页刷新后替换；为空时一律回落到 defaultDomains
    static domains = [];

    /**
     * 可用线路列表，永远不会为空
     * @returns {string[]}
     */
    static domainList() {
        return Wnacg.domains && Wnacg.domains.length > 0 ? Wnacg.domains : Wnacg.defaultDomains
    }

    /**
     * 把各种写法的图片地址补全成 https 绝对地址。
     * 站点的图片地址有时写成 "//host/path"，有时是多写了斜杠的 "////host/path"
     * @param url {string}
     * @returns {string}
     */
    static fixUrl(url) {
        let s = String(url ?? "").trim()
        if (s === "") return s
        if (/^https?:\/\//i.test(s)) return s
        // 去掉所有前导斜杠后再补 https://
        s = s.replace(/^\/+/, "")
        return "https://" + s
    }

    /**
     * 从 url 中取出主机名
     * @param url {string}
     * @returns {string} - 取不到时返回空字符串
     */
    static hostOf(url) {
        let match = String(url ?? "").match(/^https?:\/\/([^\/?#]+)/)
        return match ? match[1].toLowerCase() : ""
    }

    get baseUrl() {
        let domains = Wnacg.domainList()
        let index = 0
        try {
            // domainSelection 里存的是 1 起的序号
            let selection = parseInt(this.loadSetting('domainSelection'))
            // 保存的序号可能来自旧版本的域名列表，越界时回落到第一条线路，
            // 不再抛 "Selected domain is unavailable"
            if (!isNaN(selection) && selection >= 1 && selection <= domains.length) {
                index = selection - 1
            }
        } catch (e) {
            // 设置还没加载，直接用第一条线路
        }
        return `https://${domains[index]}`
    }

    overwriteDomains(domains) {
        if (domains.length != 0) Wnacg.domains = domains
    }

    /**
     * 判断主机名是不是本源的线路
     * @param host {string}
     * @returns {boolean}
     */
    static isKnownHost(host) {
        host = String(host ?? "").toLowerCase().replace(/^www\./, "")
        if (!host) return false
        if (/\.wnacg\.(com|ru|cn)$/.test(host)) return true
        for (let domain of Wnacg.defaultDomains.concat(Wnacg.domainList())) {
            if (domain.replace(/^www\./, "") === host) return true
        }
        return false
    }

    /**
     * 安全取元素文本，元素不存在或选择器失效时返回空字符串
     * @param element {HtmlElement}
     * @param [selector] {string} - 省略时取 element 自身
     * @returns {string}
     */
    static textOf(element, selector) {
        try {
            let node = selector ? element.querySelector(selector) : element
            return node ? String(node.text).trim() : ""
        } catch (e) {
            return ""
        }
    }

    /**
     * 安全取元素属性，取不到时返回空字符串
     * @param element {HtmlElement}
     * @param selector {string} - 省略时传 null 表示取 element 自身
     * @param name {string}
     * @returns {string}
     */
    static attrOf(element, selector, name) {
        try {
            let node = selector ? element.querySelector(selector) : element
            if (!node) return ""
            let value = node.attributes[name]
            return value === undefined || value === null ? "" : String(value).trim()
        } catch (e) {
            return ""
        }
    }

    /**
     * 去掉文本里指定的子串（不用 String.replaceAll，兼容旧版 JS 引擎）
     * @param text {string}
     * @param [sub] {string}
     * @returns {string}
     */
    static strip(text, sub) {
        let s = String(text ?? "")
        if (!sub) return s.trim()
        return s.split(sub).join("").trim()
    }

    /**
     * 元素或文档是否其实是未登录的登录表单页
     * @param html {string}
     * @returns {boolean}
     */
    static isLoginPage(html) {
        let text = String(html ?? "")
        return /id=["']?login_form/i.test(text) || /\/users-login\.html\?/.test(text)
    }

    /**
     * 取图片地址：优先 src，退回懒加载属性
     * @param element {HtmlElement}
     * @param selector {string}
     * @returns {string}
     */
    static imageOf(element, selector) {
        for (let name of ["src", "data-original", "data-src", "data-lazy-src"]) {
            let value = Wnacg.attrOf(element, selector, name)
            if (value !== "" && !/^data:/i.test(value)) return Wnacg.fixUrl(value)
        }
        return ""
    }

    /**
     * 取收藏夹里某条记录的 favoriteId（站点用 del-id-N 标记），取不到返回空字符串
     * @param element {HtmlElement}
     * @returns {string}
     */
    static favoriteIdOf(element) {
        try {
            let html = element.innerHTML
            let match = /del-id-(\d+)/.exec(html)
            return match ? match[1] : ""
        } catch (e) {
            return ""
        }
    }

    /**
     * 解析收藏夹里的一个条目（1.0.6 的 div.asTB 结构）
     * @param block {HtmlElement}
     * @returns {Comic|null}
     */
    static parseFavoriteBlock(block) {
        let link = block.querySelector("p.l_title > a") || block.querySelector("a[href*='-aid-']")
        if (!link) return null
        let href = Wnacg.attrOf(link, null, "href")
        let match = /-aid-(\d+)/.exec(href)
        if (!match) return null
        let title = ""
        try {
            title = String(link.text).trim()
        } catch (e) {
            title = ""
        }
        let time = Wnacg.strip(Wnacg.strip(Wnacg.textOf(block, "p.l_catg > span"), "創建時間："), "收藏時間：")
        return new Comic({
            id: match[1],
            title: title || match[1],
            subtitle: time,
            cover: Wnacg.imageOf(block, "div.asTBcell.thumb > div > img")
                || Wnacg.imageOf(block, "div.asTBcell.thumb img")
                || Wnacg.imageOf(block, "img"),
            favoriteId: Wnacg.favoriteIdOf(block),
        })
    }

    /**
     * 解析收藏夹页面。站点改版过几次，这里按可靠程度依次尝试三种结构
     * @param document {HtmlDocument}
     * @returns {Comic[]}
     */
    static parseFavorites(document) {
        let comics = []
        for (let block of document.querySelectorAll("div.asTB")) {
            let comic = Wnacg.parseFavoriteBlock(block)
            if (comic) comics.push(comic)
        }
        if (comics.length > 0) return comics

        // 改进后的站点用了和分类页一样的网格结构
        for (let block of document.querySelectorAll("div.gallary_wrap > ul.cc > li")) {
            try {
                comics.push(Wnacg.parseComic(block))
            } catch (e) {
                // 单个条目解析失败不影响其它条目
            }
        }
        if (comics.length > 0) return comics

        // 最后兜底：直接扫所有指向漫画详情的链接，按 aid 去重
        let seen = new Set()
        for (let link of document.querySelectorAll("a[href]")) {
            let href = Wnacg.attrOf(link, null, "href")
            let match = /-aid-(\d+)/.exec(href)
            if (!match) continue
            let id = match[1]
            if (seen.has(id)) continue
            seen.add(id)
            let title = ""
            try {
                title = String(link.text).trim()
            } catch (e) {
                title = ""
            }
            comics.push(new Comic({
                id: id,
                title: title || id,
                cover: Wnacg.imageOf(link, "img"),
            }))
        }
        return comics
    }

    /**
     * 在收藏夹页面的原始 HTML 里，按「同一条记录内 -aid- 与 del-id 相邻」的特点配对，
     * 不依赖具体 DOM 结构。站点把每条收藏渲染成一个块，块内先出现漫画链接再出现删除按钮。
     * @param html {string}
     * @param comicId {string}
     * @returns {string} - 找不到返回空字符串
     */
    static favoriteIdFromHtml(html, comicId) {
        let text = String(html ?? "")
        if (text === "") return ""
        let target = String(comicId)
        // 每个 del-id 之前最近的一个 -aid- 就是它所属的漫画
        let re = /-aid-(\d+)|del-id-(\d+)/g
        let lastAid = ""
        let match
        while ((match = re.exec(text)) !== null) {
            if (match[1]) {
                lastAid = match[1]
            } else if (match[2]) {
                if (lastAid === target) return match[2]
            }
        }
        return ""
    }

    /**
     * 在收藏夹里按 comicId 现查 favoriteId（删除收藏需要站点自己的 del-id）。
     * 会翻页找，folderId 为空时在全部收藏里找。
     * @param baseUrl {string}
     * @param comicId {string}
     * @param folderId {string?}
     * @returns {Promise<string>} - 找不到返回空字符串
     */
    static async findFavoriteId(baseUrl, comicId, folderId) {
        let folder = folderId ?? 0
        for (let page = 1; page <= 20; page++) {
            let urls = [
                `${baseUrl}/users-users_fav-page-${page}-c-${folder}.html.html`,
                `${baseUrl}/?ctl=users&act=users_fav&page=${page}&c=${folder}`,
            ]
            let body = null
            for (let url of urls) {
                try {
                    let res = await Network.get(url, {})
                    if (res.status === 200) {
                        body = res.body
                        break
                    }
                } catch (e) {
                    // 换下一个入口
                }
            }
            if (!body) return ""
            if (Wnacg.isLoginPage(body)) return ""
            // 先在原始 HTML 里按位置找：收藏夹每条记录都把 del-id 写在漫画链接附近，
            // 这样即使 DOM 结构变了也能配对
            let byText = Wnacg.favoriteIdFromHtml(body, comicId)
            if (byText) return byText
            let document = new HtmlDocument(body)
            let comics = Wnacg.parseFavorites(document)
            let pages = 1
            try {
                let links = document.querySelectorAll("div.f_left.paginator > a")
                if (links.length > 0) {
                    let last = Number(String(links[links.length - 1].text).trim())
                    if (!isNaN(last) && last > 0) pages = last
                }
            } catch (e) {
                pages = 1
            }
            document.dispose()
            for (let comic of comics) {
                if (String(comic.id) === String(comicId) && comic.favoriteId) {
                    return comic.favoriteId
                }
            }
            if (page >= pages) break
        }
        return ""
    }

    /**
     * 登录 Cookie 使用的域名，同时覆盖裸域名和 www，例如 ".wnacg.com"
     * @param url {string}
     * @returns {string}
     */
    getCookieDomain(url) {
        let host = url.match(/^https?:\/\/([^\/]+)/)[1]
        return "." + host.replace(/^www\./, "")
    }

    /**
     * 清除站点（裸域名和 www）下的所有 Cookie。
     * Network.deleteCookies 是 fire-and-forget，这里直接等 sendMessage，
     * 否则紧接着的写入可能被还没执行完的删除操作清掉
     * @param url {string}
     * @returns {Promise<void>}
     */
    async clearLoginCookies(url) {
        let domain = this.getCookieDomain(url)
        for (let target of [`https://${domain.substring(1)}`, `https://www${domain}`]) {
            try {
                await sendMessage({
                    method: 'cookie',
                    function: 'delete',
                    url: target,
                })
            } catch (e) {
                // 没有 Cookie 时也可能报错，忽略
            }
        }
    }

    /**
     * 用给定的 Cookie 替换站点的登录 Cookie。
     * 必须先清除旧 Cookie：App 保存 Cookie 时若已存在同名 Cookie，会沿用旧 Cookie 的域名
     * @param url {string}
     * @param cookies {{name: string, value: string}[]}
     * @returns {Promise<void>}
     */
    async setLoginCookies(url, cookies) {
        let domain = this.getCookieDomain(url)
        await this.clearLoginCookies(url)
        let payload = cookies
            .filter((c) => c && c.name)
            .map((c) => new Cookie({
                name: c.name,
                value: c.value,
                domain: domain
            }))
        if (payload.length === 0) return
        try {
            // 写在裸域名上，App 会给 www.xxx 也带上这条 Cookie
            await sendMessage({
                method: 'cookie',
                function: 'set',
                url: `https://${domain.substring(1)}`,
                cookies: payload,
            })
        } catch (e) {
            Network.setCookies(`https://${domain.substring(1)}`, payload)
        }
    }

    /**
     * 检查当前域名下是否已登录：未登录时收藏夹页面会跳转到登录页
     * @returns {Promise<boolean>}
     */
    async checkLogin() {
        let base = ""
        try {
            base = this.baseUrl
        } catch (e) {
            return false
        }
        try {
            let res = await Network.get(`${base}/users-addfav-id-210814.html`, {})
            if (res.status !== 200) return false
            // 未登录时站点返回带 login_form 的表单页
            return !Wnacg.isLoginPage(res.body)
        } catch (e) {
            return false
        }
    }

    // 网页登录时最后停留的主机名，onLoginSuccess 无参数，需要靠它找回 Cookie
    static lastLoginHost = "";

    // [Optional] account related
    account = {
        /**
         * 网页登录。
         * 1. 登录页有滑块验证码，账号密码无法通过接口直接登录，只能开网页登录；
         * 2. App 在加载漫画源时就读取这个地址（早于域名列表和设置的加载），
         *    所以不能依赖 loadSetting，只能用内置线路的第一条。
         */
        loginWithWebview: {
            get url() {
                return `https://${Wnacg.defaultDomains[0]}/users-login.html`
            },
            /**
             * check login status
             * @param url {string} - current url
             * @param title {string} - current title
             * @returns {boolean} - return true if login success
             */
            checkStatus: (url, title) => {
                let host = Wnacg.hostOf(url)
                if (!Wnacg.isKnownHost(host)) return false
                // 静态资源、Cloudflare 的挑战页都不算
                if (/\/cdn-cgi\//.test(url)) return false
                if (/\.(css|js|png|jpe?g|gif|webp|ico|svg)(\?|$)/i.test(url)) return false

                let text = String(title ?? "")
                let onLoginPage = /\/users-(login|reg|getpass|check_login)/.test(url)
                let loginTitle = /登錄|登入|註冊|注册|Login|Sign/i.test(text)

                // 判据一：已经离开登录/注册/取回密码页
                if (!onLoginPage && !loginTitle) {
                    Wnacg.lastLoginHost = host
                    return true
                }

                // 判据二：站点是 ajax 登录，成功时页面可能仍停在原地址，
                // 只把标题换成会员页的标题。这种情况下地址不变但标题不再含「登錄」，
                // 而会员页标题一定带站点名，所以再要求标题里有站名，避免误判
                if (onLoginPage && !loginTitle && /紳士|漫畫|漫画/i.test(text)) {
                    Wnacg.lastLoginHost = host
                    return true
                }

                return false
            },
            onLoginSuccess: async () => {
                // App 已按网页当前地址的主机名存好了 Cookie，这里把它改成可同时
                // 覆盖裸域名与 www 的 ".domain" 形式，并复制一份到当前使用的线路
                let host = Wnacg.lastLoginHost || Wnacg.defaultDomains[0]
                let cookies = []
                try {
                    cookies = await Network.getCookies(`https://${host}`) ?? []
                } catch (e) {
                    return
                }
                if (cookies.length === 0) return
                await this.setLoginCookies(`https://${host}`, cookies)
                let current = ""
                try {
                    current = Wnacg.hostOf(this.baseUrl)
                } catch (e) {
                    // 没有可用线路，跳过复制
                }
                if (current && current !== host) {
                    await this.setLoginCookies(`https://${current}`, cookies)
                }
            },
        },

        loginWithCookies: {
            fields: [
                "Cookie",
            ],
            /**
             * 粘贴浏览器中该站点的完整 Cookie，例如 "a=1; b=2"
             * @param values {string[]} - same order as `fields`
             * @returns {Promise<boolean>}
             */
            validate: async (values) => {
                let text = (values[0] ?? "").trim().replace(/^cookie:\s*/i, "")
                let cookies = []
                for (let part of text.split(";")) {
                    let index = part.indexOf("=")
                    if (index <= 0) {
                        continue
                    }
                    cookies.push({
                        name: part.substring(0, index).trim(),
                        value: part.substring(index + 1).trim()
                    })
                }
                if (cookies.length === 0) {
                    return false
                }
                await this.setLoginCookies(this.baseUrl, cookies)
                return await this.checkLogin()
            },
        },

        /**
         * logout function, clear account related data
         */
        logout: async () => {
            let cleared = new Set()
            let targets = ["www.wnacg.com"].concat(Wnacg.defaultDomains)
            try {
                targets.push(Wnacg.hostOf(this.baseUrl))
            } catch (e) {
                // 没有可用线路
            }
            if (Wnacg.lastLoginHost) targets.push(Wnacg.lastLoginHost)
            for (let host of targets) {
                if (!host) continue
                let domain = "." + host.replace(/^www\./, "")
                if (cleared.has(domain)) continue
                cleared.add(domain)
                await this.clearLoginCookies(`https://${host}`)
            }
            Wnacg.lastLoginHost = ""
        },

        // {string?} - register url
        registerWebsite: null
    }

    async init() {
        try {
            if (this.loadSetting('refreshDomainsOnStart')) await this.refreshDomains(false)
        } catch (e) {
            // 启动时网络异常不影响源本身的使用，静默改用内置线路
        }
    }

    /**
     * 从发布页获取线路地址。发布页的线路由页面脚本动态渲染，HTML 里没有现成的 <a> 链接，
     * 所以优先读同目录的 config.json，失败时回退到页面内联的 window.__INITIAL_CONFIG__，
     * 两者的结构相同：{ sites: [{ name, url, ... }] }
     * @param releaseUrl {string} - 发布页地址，不带结尾的 "/"
     * @returns {Promise<string[]>} - 线路地址列表，例如 "https://www.cloudwn.shop"
     */
    async fetchReleaseSites(releaseUrl) {
        try {
            let res = await fetch(`${releaseUrl}/config.json`)
            if (res.status == 200) {
                let sites = (await res.json()).sites
                if (Array.isArray(sites) && sites.length > 0) {
                    return sites.map((site) => site.url)
                }
            }
        } catch (e) {
            // config.json 不可用，回退到页面内联配置
        }

        let res = await fetch(releaseUrl)
        if (res.status != 200) return []
        let match = (await res.text()).match(/__INITIAL_CONFIG__\s*=\s*(\{[\s\S]*?\});?\s*<\/script>/)
        if (!match) return []
        let sites = JSON.parse(match[1]).sites
        return Array.isArray(sites) ? sites.map((site) => site.url) : []
    }

    /**
     * 刷新域名列表
     * @param showConfirmDialog {boolean}
     */
    async refreshDomains(showConfirmDialog) {
        // 发布页，依次尝试，前一个取不到域名时使用下一个（备用）
        let releaseUrls = ["https://wnacglink.com", "https://wnacglink.net"]
        let title = ""
        let message = ""
        let domains = []

        for (let releaseUrl of releaseUrls) {
            try {
                let seenDomains = new Set()
                for (let site of await this.fetchReleaseSites(releaseUrl)) {
                    // 提取域名（支持 http:// 和 https://）
                    let match = String(site ?? "").match(/^https?:\/\/([^\/]+)/)
                    if (match && match[1].includes(".") && !seenDomains.has(match[1])) {
                        domains.push(match[1])
                        seenDomains.add(match[1])
                    }
                }
            } catch (e) {
                // 该发布页不可用，尝试下一个
            }

            if (domains.length > 0) {
                title = "Update Success"
                message = "Fetched: \n\n"
                break
            }
        }

        if (domains.length == 0) {
            title = "Update Failed"
            message = "Using Current: \n\n"
            domains = Wnacg.domainList()
        }

        for (let i = 0; i < domains.length; i++) {
            message = message + `URL ${i + 1}: ${domains[i]}\n`
        }
        message = message + `\n Total: ${domains.length} URLs\n\n Re-enter page to refresh`

        if (showConfirmDialog) {
            UI.showDialog(
                title,
                message,
                [
                    {
                        text: "Cancel",
                        callback: () => { }
                    },
                    {
                        text: "Apply",
                        callback: () => this.overwriteDomains(domains)
                    }
                ]
            )
        } else {
            this.overwriteDomains(domains)
        }
    }

    /**
     * 从链接里取出 aid。用字符串查找而不是后行断言，
     * 因为部分平台的 JS 引擎（老的 JavaScriptCore）不支持 lookbehind
     * @param link {string}
     * @returns {string} - 取不到返回空字符串
     */
    static aidOf(link) {
        let match = /-aid-(\d+)/.exec(String(link ?? ""))
        return match ? match[1] : ""
    }

    parseComic(c) {
        let link = Wnacg.attrOf(c, "div.pic_box > a", "href")
        let id = Wnacg.aidOf(link)
        if (id === "") {
            // 站点偶尔把链接挂在别的层级上，兜底扫一遍
            for (let a of c.querySelectorAll("a[href]")) {
                id = Wnacg.aidOf(Wnacg.attrOf(a, null, "href"))
                if (id !== "") break
            }
        }
        let image = Wnacg.imageOf(c, "div.pic_box > a > img")
            || Wnacg.imageOf(c, "div.pic_box img")
            || Wnacg.imageOf(c, "img")
        let name = Wnacg.textOf(c, "div.info > div.title > a")
            || Wnacg.textOf(c, "div.info > div.title")
        let info = Wnacg.textOf(c, "div.info > div.info_col").replace(/[\n\t]/g, "")
        return new Comic({
            id: id,
            title: name || id,
            cover: image,
            description: info,
        })
    }

    // explore page list
    explore = [
        {
            // title of the page.
            // title is used to identify the page, it should be unique
            title: "紳士漫畫",

            /// multiPartPage or multiPageComicList or mixed
            type: "multiPartPage",

            /**
             * load function
             * @param page {number | null} - page number, null for `singlePageWithMultiPart` type
             * @returns {{}}
             * - for `multiPartPage` type, return [{title: string, comics: Comic[], viewMore: string?}]
             * - for `multiPageComicList` type, for each page(1-based), return {comics: Comic[], maxPage: number}
             * - for `mixed` type, use param `page` as index. for each index(0-based), return {data: [], maxPage: number?}, data is an array contains Comic[] or {title: string, comics: Comic[], viewMore: string?}
             */
            load: async (page) => {
                let res = await Network.get(this.baseUrl, {})
                if (res.status !== 200) {
                    throw `Invalid Status Code ${res.status}`
                }
                let document = new HtmlDocument(res.body)
                let titleBlocks = document.querySelectorAll("div.title_sort");
                let comicBlocks = document.querySelectorAll("div.bodywrap");
                if (titleBlocks.length !== comicBlocks.length) {
                    throw "Invalid Page"
                }
                let result = []
                for (let i = 0; i < titleBlocks.length; i++) {
                    let title = String(Wnacg.textOf(titleBlocks[i], "div.title_h2")).replace(/\s+/g, '')
                    let link = Wnacg.attrOf(titleBlocks[i], "div.r > a", "href")
                    let comics = []
                    let comicBlock = comicBlocks[i]
                    let comicElements = comicBlock.querySelectorAll("div.gallary_wrap > ul.cc > li")
                    for (let comicElement of comicElements) {
                        comics.push(this.parseComic(comicElement))
                    }
                    result.push({
                        title: title,
                        comics: comics,
                        viewMore: `category:${title}@${link}`
                    })
                }
                document.dispose()
                return result
            }
        }
    ]

    // categories
    category = {
        /// title of the category page, used to identify the page, it should be unique
        title: "紳士漫畫",
        parts: [
            {
                // title of the part
                name: "最新",

                // fixed or random
                // if random, need to provide `randomNumber` field, which indicates the number of comics to display at the same time
                type: "fixed",

                // number of comics to display at the same time
                // randomNumber: 5,

                categories: ["最新"],

                // category or search
                // if `category`, use categoryComics.load to load comics
                // if `search`, use search.load to load comics
                itemType: "category",

                // [Optional] {string[]?} must have same length as categories, used to provide loading param for each category
                categoryParams: ["/albums.html"],

                // [Optional] {string} cannot be used with `categoryParams`, set all category params to this value
                groupParam: null,
            },
            {
                // title of the part
                name: "同人誌",

                // fixed or random
                // if random, need to provide `randomNumber` field, which indicates the number of comics to display at the same time
                type: "fixed",

                // number of comics to display at the same time
                // randomNumber: 5,

                categories: ["同人誌", "漢化", "日語", "English", "CG畫集", "3D漫畫", "寫真Cosplay"],

                // category or search
                // if `category`, use categoryComics.load to load comics
                // if `search`, use search.load to load comics
                itemType: "category",

                // [Optional] {string[]?} must have same length as categories, used to provide loading param for each category
                categoryParams: [
                    "/albums-index-cate-5.html",
                    "/albums-index-cate-1.html",
                    "/albums-index-cate-12.html",
                    "/albums-index-cate-16.html",
                    "/albums-index-cate-2.html",
                    "/albums-index-cate-22.html",
                    "/albums-index-cate-3.html",
                ],

                // [Optional] {string} cannot be used with `categoryParams`, set all category params to this value
                groupParam: null,
            },
            {
                // title of the part
                name: "單行本",

                // fixed or random
                // if random, need to provide `randomNumber` field, which indicates the number of comics to display at the same time
                type: "fixed",

                // number of comics to display at the same time
                // randomNumber: 5,

                categories: ["單行本", "漢化", "日語", "English",],

                // category or search
                // if `category`, use categoryComics.load to load comics
                // if `search`, use search.load to load comics
                itemType: "category",

                // [Optional] {string[]?} must have same length as categories, used to provide loading param for each category
                categoryParams: [
                    "/albums-index-cate-6.html",
                    "/albums-index-cate-9.html",
                    "/albums-index-cate-13.html",
                    "/albums-index-cate-17.html",
                ],

                // [Optional] {string} cannot be used with `categoryParams`, set all category params to this value
                groupParam: null,
            },
            {
                // title of the part
                name: "雜誌短篇",

                // fixed or random
                // if random, need to provide `randomNumber` field, which indicates the number of comics to display at the same time
                type: "fixed",

                // number of comics to display at the same time
                // randomNumber: 5,

                categories: ["雜誌短篇", "漢化", "日語", "English",],

                // category or search
                // if `category`, use categoryComics.load to load comics
                // if `search`, use search.load to load comics
                itemType: "category",

                // [Optional] {string[]?} must have same length as categories, used to provide loading param for each category
                categoryParams: [
                    "/albums-index-cate-7.html",
                    "/albums-index-cate-10.html",
                    "/albums-index-cate-14.html",
                    "/albums-index-cate-18.html",
                ],

                // [Optional] {string} cannot be used with `categoryParams`, set all category params to this value
                groupParam: null,
            },
            {
                // title of the part
                name: "韓漫",

                // fixed or random
                // if random, need to provide `randomNumber` field, which indicates the number of comics to display at the same time
                type: "fixed",

                // number of comics to display at the same time
                // randomNumber: 5,

                categories: ["韓漫", "漢化", "生肉",],

                // category or search
                // if `category`, use categoryComics.load to load comics
                // if `search`, use search.load to load comics
                itemType: "category",

                // [Optional] {string[]?} must have same length as categories, used to provide loading param for each category
                categoryParams: [
                    "/albums-index-cate-19.html",
                    "/albums-index-cate-20.html",
                    "/albums-index-cate-21.html",
                ],

                // [Optional] {string} cannot be used with `categoryParams`, set all category params to this value
                groupParam: null,
            },
        ],
        // enable ranking page
        enableRankingPage: true,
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
            let url = this.baseUrl + param
            if (page !== 0) {
                if (!url.includes("-")) {
                    url = url.split(".html").join("-.html");
                }
                url = url.split("index").join("");
                let lr = url.split("albums-");
                lr[1] = `index-page-${page}${lr[1]}`;
                url = `${lr[0]}albums-${lr[1]}`;
            }

            let res = await Network.get(url, {})
            if (res.status !== 200) {
                throw `Invalid Status Code ${res.status}`
            }
            let document = new HtmlDocument(res.body)
            let comicElements = document.querySelectorAll("div.grid div.gallary_wrap > ul.cc > li")
            let comics = []
            for (let comicElement of comicElements) {
                comics.push(this.parseComic(comicElement))
            }
            let pagesLink = document.querySelectorAll("div.f_left.paginator > a");
            let pages = 1
            if (pagesLink.length > 0) {
                let last = Number(String(pagesLink[pagesLink.length - 1].text).trim())
                if (!isNaN(last) && last > 0) pages = last
            }
            document.dispose()
            return {
                comics: comics,
                maxPage: pages,
            }
        },
        ranking: {
            options: [
                "day-Day",
                "week-Week",
                "month-Month",
            ],
            load: async (option, page) => {
                let url = `${this.baseUrl}/albums-favorite_ranking-type-${option}.html`
                if (page !== 0) {
                    url = `${this.baseUrl}/albums-favorite_ranking-page-${page}-type-${option}.html`
                }

                let res = await Network.get(url, {})
                if (res.status !== 200) {
                    throw `Invalid Status Code ${res.status}`
                }

                let document = new HtmlDocument(res.body)
                let comicElements = document.querySelectorAll("div.grid div.gallary_wrap > ul.cc > li")
                let comics = []
                for (let comicElement of comicElements) {
                    comics.push(this.parseComic(comicElement))
                }

                let pagesLink = document.querySelectorAll("div.f_left.paginator > a")
                let pages = 1
                if (pagesLink.length > 0) {
                    pages = Number(pagesLink[pagesLink.length - 1].text)
                }

                document.dispose()
                return {
                    comics: comics,
                    maxPage: pages,
                }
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
            let url = `${this.baseUrl}/search/?q=${encodeURIComponent(keyword)}&f=_all&s=create_time_DESC&syn=yes`
            if (page !== 0) {
                url += `&p=${page}`
            }
            let res = await Network.get(url, {})
            if (res.status !== 200) {
                throw `Invalid Status Code ${res.status}`
            }
            let document = new HtmlDocument(res.body)
            let comicElements = document.querySelectorAll("div.grid div.gallary_wrap > ul.cc > li")
            let comics = []
            for (let comicElement of comicElements) {
                comics.push(this.parseComic(comicElement))
            }
            let totalText = ""
            let totalNode = document.querySelector("p.result > b")
            if (totalNode) totalText = String(totalNode.text)
            const comicsPerPage = 24
            let total = Number(totalText.split(",").join(""))
            let pages = total > 0 ? Math.ceil(total / comicsPerPage) : 1
            document.dispose()
            return {
                comics: comics,
                maxPage: pages,
            }
        },
    }

    // favorite related
    favorites = {
        // whether support multi folders
        multiFolder: true,
        isOldToNewSort: true,
        /**
         * add or delete favorite.
         * 注意：不要抛含 `Login expired` 的错误 —— App 的 retryZone 会走 reLogin，
         * 而本源的 account 是 "ok" 字符串（无账号密码），reLogin 会直接崩。这里抛中文错误即可。
         * @param comicId {string}
         * @param folderId {string}
         * @param isAdding {boolean} - true for add, false for delete
         * @param favoriteId {string?} - [Comic.favoriteId]
         * @returns {Promise<any>} - return any value to indicate success
         */
        addOrDelFavorite: async (comicId, folderId, isAdding, favoriteId) => {
            if (!isAdding) {
                // App 调用本函数时只传 3 个参数，favoriteId 永远是 undefined，
                // 所以删除前必须拿着 comicId 去收藏夹里现查 del-id
                let id = favoriteId
                if (!id) {
                    id = await Wnacg.findFavoriteId(this.baseUrl, comicId, folderId)
                }
                if (!id) {
                    // 已经不在收藏夹里，当作删除成功，避免弹错误
                    return 'ok'
                }
                let res = await Network.get(`${this.baseUrl}/users-fav_del-id-${id}.html?ajax=true&_t=${randomDouble(0, 1)}`, {})
                if (res.status !== 200) {
                    throw 'Delete failed'
                }
            } else {
                let res = await Network.post(`${this.baseUrl}/users-save_fav-id-${comicId}.html`, {
                    'content-type': 'application/x-www-form-urlencoded'
                }, `favc_id=${folderId}`)
                if (res.status !== 200) {
                    throw 'Add failed'
                }
            }
            return 'ok'
        },
        /**
         * load favorite folders.
         * 未登录时抛中文错误（理由同上，绝不抛 `Login expired`）。
         * if comicId is not null, return favorite folders which contains the comic.
         * @param comicId {string?}
         * @returns {Promise<{folders: {[p: string]: string}, favorited: string[]}>} - `folders` is a map of folder id to folder name, `favorited` is a list of folder id which contains the comic
         */
        loadFolders: async (comicId) => {
            let target = comicId ?? 210814
            let res = await Network.get(`${this.baseUrl}/users-addfav-id-${target}.html`, {})
            if (res.status !== 200) {
                throw 'Load failed'
            }
            if (Wnacg.isLoginPage(res.body)) {
                // 不能抛含 "Login expired" 的错误：App 会走 reLogin 的账号密码路径直接崩
                throw '未登入或登入已失效，請重新登入'
            }
            let document = new HtmlDocument(res.body)
            let data = {}
            let favorited = []
            for (let option of document.querySelectorAll("option")) {
                let value = Wnacg.attrOf(option, null, "value")
                if (value === "") continue
                data[value] = String(option.text).trim()
                // <option selected> 的 selected 属性是空字符串，只能判断属性是否存在
                try {
                    if (Object.prototype.hasOwnProperty.call(option.attributes, "selected")) {
                        favorited.push(value)
                    }
                } catch (e) {
                    // 拿不到属性就当未选中
                }
            }
            document.dispose()
            return {
                folders: data,
                favorited: favorited
            }
        },
        /**
         * add a folder
         * @param name {string}
         * @returns {Promise<any>} - return any value to indicate success
         */
        addFolder: async (name) => {
            let res = await Network.post(`${this.baseUrl}/users-favc_save-id.html`, {
                'content-type': 'application/x-www-form-urlencoded'
            }, `favc_name=${encodeURIComponent(name)}`)
            if (res.status !== 200) {
                throw 'Add failed'
            }
            return 'ok'
        },
        /**
         * delete a folder
         * @param folderId {string}
         * @returns {Promise<void>} - return any value to indicate success
         */
        deleteFolder: async (folderId) => {
            let res = await Network.get(`${this.baseUrl}/users-favclass_del-id-${folderId}.html?ajax=true&_t=${randomDouble(0, 1)}`, {})
            if (res.status !== 200) {
                throw 'Delete failed'
            }
            return 'ok'
        },
        /**
         * load comics in a folder
         * 未登录时抛中文错误（理由同上，绝不抛 `Login expired`）。
         * @param page {number}
         * @param folder {string?} - folder id, null for non-multi-folder
         * @returns {Promise<{comics: Comic[], maxPage: number}>}
         */
        loadComics: async (page, folder) => {
            // 收藏夹有两种可用入口：老式 users-users_fav-*.html.html，和站内「我的收藏」链接里的
            // query 形式。先走老式路径，拿不到再退回 query 形式。
            let folderId = folder ?? 0
            let urls = [
                `${this.baseUrl}/users-users_fav-page-${page}-c-${folderId}.html.html`,
                `${this.baseUrl}/?ctl=users&act=users_fav&page=${page}&c=${folderId}`,
            ]
            let body = null
            for (let url of urls) {
                let attempt = null
                try {
                    attempt = await Network.get(url, {})
                } catch (e) {
                    continue
                }
                if (!attempt || attempt.status !== 200) continue
                if (Wnacg.isLoginPage(attempt.body)) {
                    throw '未登入或登入已失效，請重新登入'
                }
                // 未登录时站点返回「您沒有權限，需要登錄！」的提示页，不是登录表单
                if (String(attempt.body).indexOf("權限") >= 0 && String(attempt.body).indexOf("del-id-") < 0) {
                    throw '未登入或登入已失效，請重新登入'
                }
                body = attempt.body
                break
            }
            if (body === null) {
                throw 'Invalid Status Code'
            }

            let document = new HtmlDocument(body)
            let comics = Wnacg.parseFavorites(document)
            let maxPage = 1
            try {
                let links = document.querySelectorAll("div.f_left.paginator > a")
                if (links.length > 0) {
                    let last = Number(String(links[links.length - 1].text).trim())
                    if (!isNaN(last) && last > 0) maxPage = last
                }
            } catch (e) {
                maxPage = 1
            }
            document.dispose()
            return {
                comics: comics,
                maxPage: maxPage,
            }
        }
    }

    /// single comic related
    comic = {
        /**
         * load comic info
         * @param id {string}
         * @returns {Promise<ComicDetails>}
         */
        loadInfo: async (id) => {
            // Force a stable chapter order/layout instead of using the website's saved preference.
            let res = await Network.get(`${this.baseUrl}/photos-index-page-1-aid-${id}.html?order=asc&mode=list`, {})
            if (res.status !== 200) {
                throw `Invalid Status Code ${res.status}`
            }
            let document = new HtmlDocument(res.body)
            // 页面结构偶尔会改，所有查询都要能容忍缺失，否则 null.text / null.attributes 会直接崩
            let title = Wnacg.textOf(document, "div.userwrap > h2") || Wnacg.textOf(document, "h2")
            let cover = Wnacg.imageOf(document, "div.userwrap > div.asTB > div.asTBcell.uwthumb > img")
                || Wnacg.imageOf(document, "div.asTBcell.uwthumb img")
                || Wnacg.imageOf(document, "div.userwrap img")
            let labels = document.querySelectorAll("div.asTBcell.uwconn > label")
            let category = ""
            let count = ""
            if (labels.length > 0) {
                let parts = String(labels[0].text).split("：")
                category = parts.length > 1 ? parts[1].trim() : String(labels[0].text).trim()
            }
            if (labels.length > 1) {
                let parts = String(labels[1].text).split("：")
                count = parts.length > 1 ? parts[1].trim() : String(labels[1].text).trim()
            }
            let isSeries = document.querySelector("#sr_pub") !== null
            let tagsDom = document.querySelectorAll("div.asTBcell.uwconn a.tagshow");
            let tags = new Map()
            if (count !== "") {
                tags.set(isSeries ? "章節" : "頁數", [count])
            }
            if (category !== "") {
                tags.set("分類", [category])
            }
            if (tagsDom.length > 0) {
                tags.set("標籤", tagsDom.map((e) => String(e.text).trim()))
            }
            // uwconn 下可能先有几个占位 <p>（例如 #rm-state），取第一个带「簡介」的
            let description = ""
            for (let paragraph of document.querySelectorAll("div.asTBcell.uwconn > p")) {
                let text = String(paragraph.text).trim()
                // 去掉「簡介：」前缀，只剩标点的占位段落视为空
                text = text.replace(/^簡介[：:]\s*/, "").replace(/^[：:\s]+$/, "")
                if (text.length > description.length) description = text
            }
            let uploader = Wnacg.textOf(document, "div.asTBcell.uwuinfo > a > p")
                || Wnacg.textOf(document, "div.asTBcell.uwuinfo a")

            let chapters
            if (isSeries) {
                chapters = new Map()
                let page = 1
                let maxPage = 1
                try {
                    while (true) {
                        for (let chapter of document.querySelectorAll("a[data-chid]")) {
                            chapters.set(chapter.attributes["data-chid"], chapter.text.trim())
                        }
                        for (let link of document.querySelectorAll("div.f_left.paginator a[href]")) {
                            let match = link.attributes["href"].match(/-page-(\d+)-/)
                            if (match) maxPage = Math.max(maxPage, Number(match[1]))
                        }
                        if (page >= maxPage) break
                        page++
                        document.dispose()
                        document = null
                        let chapterRes = await Network.get(`${this.baseUrl}/photos-index-page-${page}-aid-${id}.html?order=asc&mode=list`, {})
                        if (chapterRes.status !== 200) {
                            throw `Invalid Status Code ${chapterRes.status}`
                        }
                        document = new HtmlDocument(chapterRes.body)
                    }
                } finally {
                    if (document) document.dispose()
                }
                if (chapters.size === 0) throw 'Invalid chapter directory'
            } else {
                document.dispose()
            }

            return new ComicDetails({
                id: id,
                title: title,
                cover: cover,
                chapters: chapters,
                tags: tags,
                description: description,
                uploader: uploader,
            })
        },
        /**
         * [Optional] load thumbnails of a comic
         * @param id {string}
         * @param next {string | null | undefined} - next page token, null for first page
         * @returns {Promise<{thumbnails: string[], next: string?}>} - `next` is next page token, null for no more
         */
        loadThumbnails: async (id, next) => {
            next = next || '1'
            let res = await Network.get(`${this.baseUrl}/photos-index-page-${next}-aid-${id}.html`, {});
            if (res.status !== 200) {
                throw `Invalid Status Code ${res.status}`
            }
            let document = new HtmlDocument(res.body)
            if (document.querySelector("#sr_pub")) {
                document.dispose()
                return { thumbnails: [], next: null }
            }
            let thumbnails = document.querySelectorAll("div.pic_box.tb > a > img").map((e) => {
                return Wnacg.fixUrl(e.attributes["src"])
            })
            // 最后一页时 paginator 的末位是 span.thispage，中间页的末位是 span.next，
            // 所以不能靠「最后一个是 thispage」判断到底了，直接看页码链接里的最大值
            let current = Number(next)
            let lastPage = current
            for (let link of document.querySelectorAll("div.f_left.paginator a[href]")) {
                let match = Wnacg.attrOf(link, null, "href").match(/-page-(\d+)-aid-/)
                if (match) {
                    let value = Number(match[1])
                    if (!isNaN(value) && value > lastPage) lastPage = value
                }
            }
            next = current < lastPage ? (current + 1).toString() : null
            document.dispose()
            return {
                thumbnails: thumbnails,
                next: next
            }
        },
        /**
         * load images of a chapter
         * @param comicId {string}
         * @param epId {string?}
         * @returns {Promise<{images: string[]}>}
         */
        loadEp: async (comicId, epId) => {
            let res = await Network.get(`${this.baseUrl}/photos-gallery-aid-${epId || comicId}.html`, {})
            if (res.status !== 200) {
                throw `Invalid Status Code ${res.status}`
            }
            const regex = RegExp(String.raw`//[^"]+/[^"]+\.[^"]+`, 'g');
            const matches = Array.from(res.body.matchAll(regex));
            return {
                images: matches.map((e) => Wnacg.fixUrl(e[0].substring(0, e[0].length - 1)))
            }
        },
        /**
         * [Optional] Handle tag click event
         * @param namespace {string}
         * @param tag {string}
         * @returns {{action: string, keyword: string, param: string?}}
         */
        onClickTag: (namespace, tag) => {
            return {
                action: 'search',
                keyword: tag,
            }
        },
    }

    get settings() {
        // 根据线路列表动态生成域名选项。
        // 选项数量固定为至少 8 条：设置页会用保存的下标去 options 里精确匹配，找不到就抛
        // "Bad state: No element"，表现为设置页空白。固定下限可以保证任何时候都能匹配到。
        let domains = Wnacg.domainList()
        let count = Math.max(domains.length, 8)
        let domainOptions = []
        for (let i = 0; i < count; i++) {
            domainOptions.push({
                value: String(i + 1),
                text: domains[i] ?? domains[0]
            })
        }

        return {
            refreshDomains: {
                title: "Refresh Domain List",
                type: "callback",
                buttonText: "Refresh",
                callback: () => this.refreshDomains(true)
            },
            refreshDomainsOnStart: {
                title: "Refresh Domain List on Startup",
                type: "switch",
                default: true,
            },
            domainSelection: {
                title: "Domain Selection",
                type: "select",
                options: domainOptions,
                default: "1",
            },
        }
    }

    translation = {
        'zh_CN': {
            'Refresh Domain List': '刷新域名列表',
            'Refresh': '刷新',
            'Refresh Domain List on Startup': '启动时刷新域名列表',
            'Domain Selection': '域名选择',
            'Selected domain is unavailable': '所选域名不可用，请先刷新域名列表',
            'Update Success': '更新成功',
            'Update Failed': '更新失败',
            'Cancel': '取消',
            'Apply': '应用',
            'Day': '日',
            'Week': '周',
            'Month': '月',
        },
        'zh_TW': {
            'Refresh Domain List': '刷新域名列表',
            'Refresh': '刷新',
            'Refresh Domain List on Startup': '啟動時刷新域名列表',
            'Domain Selection': '域名選擇',
            'Selected domain is unavailable': '所選域名不可用，請先刷新域名列表',
            'Update Success': '更新成功',
            'Update Failed': '更新失敗',
            'Cancel': '取消',
            'Apply': '套用',
            'Day': '日',
            'Week': '周',
            'Month': '月',
        },
    }
}
