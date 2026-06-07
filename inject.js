// 🌟 终极木马：无视混淆与改名，全对象深度暴力扫描 rpid
function biliHelperDeepQuery(selector, root = document) {
    let res = root.querySelector(selector);
    if (res) return res;
    for (let el of root.querySelectorAll('*')) {
        if (el.shadowRoot) {
            res = biliHelperDeepQuery(selector, el.shadowRoot);
            if (res) return res;
        }
    }
    return null;
}

// 核心爆破引擎：递归扫描对象内部的所有变量
function huntForRpid(obj, depth = 0, seen = new WeakSet()) {
    // 限制扫描深度为 3 层，防止陷入死循环卡死网页
    if (!obj || typeof obj !== 'object' || depth > 3) return null;
    if (seen.has(obj)) return null;
    seen.add(obj);

    // 🎯 一旦发现目标特征，立刻返回（优先使用 string 以免超大数字丢失精度）
    if (obj.rpid_str) return obj.rpid_str;
    if (obj.rpid) return obj.rpid.toString();

    // 遍历当前对象的所有未知变量
    for (let key in obj) {
        try {
            // 避开 DOM 元素的父节点引用，防止扫描波及整个网页
            if (['parentNode', 'parentElement', 'ownerDocument', 'host', 'shadowRoot', 'rootNode', 'previousSibling', 'nextSibling'].includes(key)) continue;
            
            // 如果这个变量是一个子对象，钻进去继续搜
            if (typeof obj[key] === 'object' && obj[key] !== null) {
                let res = huntForRpid(obj[key], depth + 1, seen);
                if (res) return res; // 只要找到了，层层上报并退出
            }
        } catch (e) {
            // 忽略跨域或无权限变量的读取错误
        }
    }
    return null;
}

document.addEventListener('BiliHelper_GetRpid', (e) => {
    try {
        // 1. 找到被打上标记的那个评论盒子
        let node = biliHelperDeepQuery('[data-bili-helper-id="' + e.detail + '"]');
        let rpid = null;
        
        if (node) {
            let current = node;
            // 2. 从当前盒子开始，不断往上级盒子摸索，每个盒子都用爆破引擎搜一遍
            while (current && !rpid) {
                rpid = huntForRpid(current);
                if (rpid) break; // 找到了！立刻跑路

                // 穿越 Shadow DOM 往外爬
                if (current instanceof DocumentFragment) current = current.host;
                else current = current.parentNode;
            }
        }
        
        // 3. 把搜刮到的战利品发送回插件大本营（没找到就发空字符串）
        document.dispatchEvent(new CustomEvent('BiliHelper_SendRpid', { detail: { id: e.detail, rpid: rpid || '' }}));
    } catch(err){
        document.dispatchEvent(new CustomEvent('BiliHelper_SendRpid', { detail: { id: e.detail, rpid: '' }}));
    }
});