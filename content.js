console.log("🚀 B站评论净化助手：外置特洛伊木马 + 锚点精准定位 已就绪！");

const DEFAULT_THRESHOLD = 1;

// ================= 🌟 0. 注入合法的特洛伊木马 =================
const bridgeScript = document.createElement('script');
bridgeScript.src = chrome.runtime.getURL('inject.js');
(document.head || document.documentElement).appendChild(bridgeScript);

// ================= 1. 监听点踩与提取数据 =================
document.addEventListener('click', (event) => {
    const path = event.composedPath();
    let isDislikeBtn = false;
    let isAdding = true; 

    for (let node of path) {
        if (node.tagName && node.tagName.toLowerCase() === 'bili-icon') {
            const iconAttr = node.getAttribute('icon') || '';
            if (iconAttr.includes('thumbsdown_line')) { isDislikeBtn = true; isAdding = true; break; } 
            else if (iconAttr.includes('thumbsdown_fill')) { isDislikeBtn = true; isAdding = false; break; }
        } else if (node.id === 'dislike') {
            isDislikeBtn = true;
            const iconNode = node.querySelector('bili-icon');
            if (iconNode && (iconNode.getAttribute('icon') || '').includes('thumbsdown_fill')) isAdding = false;
            break;
        }
    }

    if (isDislikeBtn) {
        let mainCommentNode = null;
        for (let node of path) {
            if (node.tagName && node.tagName.toLowerCase().includes('bili-comment-') && node.shadowRoot) {
                if (node.shadowRoot.querySelector('bili-comment-user-info')) { mainCommentNode = node; break; }
            }
        }
        if (mainCommentNode) extractAndSaveData(mainCommentNode, isAdding);
    }
}, true); 

function extractAndSaveData(mainNode, isAdding) {
    let username = "未知用户", uid = "未知UID", commentText = "无内容";
    let timestamp = ""; // 🌟 新增：存放时间戳的变量

    const userInfoNode = mainNode.shadowRoot.querySelector('bili-comment-user-info');
    if (userInfoNode && userInfoNode.shadowRoot) {
        const nameEl = userInfoNode.shadowRoot.querySelector('#user-name a') || userInfoNode.shadowRoot.querySelector('#user-name');
        if (nameEl) {
            username = nameEl.textContent.trim();
            const match = (nameEl.getAttribute('href') || "").match(/space\.bilibili\.com\/(\d+)/);
            if (match) uid = match[1];
        }
    }

    const richTextNode = mainNode.shadowRoot.querySelector('bili-rich-text');
    if (richTextNode && richTextNode.shadowRoot) {
        const contentsNode = richTextNode.shadowRoot.querySelector('#contents');
        if (contentsNode) {
            commentText = contentsNode.textContent.trim().replace(/\s+/g, ' ');
            if (commentText.length > 50) commentText = commentText.substring(0, 50) + '...';
        }
    }

    // 🌟 新增：穿透抓取发布时间 (根据你提供的截图定位)
    const actionBtnNode = mainNode.shadowRoot.querySelector('bili-comment-action-buttons-renderer');
    if (actionBtnNode && actionBtnNode.shadowRoot) {
        const pubdateNode = actionBtnNode.shadowRoot.querySelector('#pubdate');
        if (pubdateNode) {
            let rawTime = pubdateNode.textContent.trim(); // 例如: "2026-05-17 16:18"
            let dateMatch = rawTime.match(/(\d{4}-\d{2}-\d{2})/);
            if (dateMatch) {
                timestamp = dateMatch[1]; // 直接提取 XXXX-XX-XX
            } else if (rawTime.match(/^\d{2}-\d{2}/)) {
                timestamp = new Date().getFullYear() + '-' + rawTime.split(' ')[0]; // 补全跨年格式
            }
        }
    }
    // 兜底：如果没抓到，或者显示的是“刚刚”、“昨天”，则使用当天的 YYYY-MM-DD
    if (!timestamp) {
        const d = new Date();
        timestamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    const tempId = 'bili_' + Date.now() + Math.floor(Math.random() * 1000);
    mainNode.setAttribute('data-bili-helper-id', tempId);

    let hasResponded = false;

    const listener = (e) => {
        if (e.detail.id === tempId) {
            hasResponded = true;
            document.removeEventListener('BiliHelper_SendRpid', listener);
            const rpid = e.detail.rpid;
            
            // 🎯 核心修复点 1：使用干净的 Base 网址，并拼接正确的 #reply 锚点
            let targetUrl = window.location.origin + window.location.pathname;
            if (rpid) targetUrl += '#reply' + rpid; 

            saveBadUser(uid, username, commentText, isAdding, targetUrl, timestamp);
            mainNode.removeAttribute('data-bili-helper-id');
        }
    };
    
    document.addEventListener('BiliHelper_SendRpid', listener);
    document.dispatchEvent(new CustomEvent('BiliHelper_GetRpid', { detail: tempId }));

    setTimeout(() => {
        if (!hasResponded) {
            document.removeEventListener('BiliHelper_SendRpid', listener);
            console.warn("⚠️ 提取 replyId 超时，执行兜底保存！");
            let targetUrl = window.location.origin + window.location.pathname;
            saveBadUser(uid, username, commentText, isAdding, targetUrl, timestamp);
            mainNode.removeAttribute('data-bili-helper-id');
        }
    }, 500);
}

function saveBadUser(uid, username, commentText, isAdding, targetUrl, timestamp) {
    if (uid === "未知UID") return;
    chrome.storage.local.get(['badUsers'], (result) => {
        let badUsers = result.badUsers || {};
        if (!badUsers[uid]) badUsers[uid] = { username: username, count: 0, history: [], tags: [] };

        // 🌟 新增 time 字段
        const historyItem = { text: commentText, url: targetUrl, time: timestamp || '' };

        if (isAdding) {
            badUsers[uid].count += 1;
            badUsers[uid].history.push(historyItem);
        } else {
            let lastIndex = -1;
            for (let i = badUsers[uid].history.length - 1; i >= 0; i--) {
                let item = badUsers[uid].history[i];
                let t = typeof item === 'string' ? item : item.text;
                if (t === commentText) { lastIndex = i; break; }
            }
            if (lastIndex > -1) badUsers[uid].history.splice(lastIndex, 1);
            else if (badUsers[uid].history.length > 0) badUsers[uid].history.pop();

            badUsers[uid].count -= 1;
            if (badUsers[uid].count <= 0) {
                delete badUsers[uid];
                document.querySelectorAll('.bili-bad-user-dot').forEach(dot => dot.remove());
            }
        }
        chrome.storage.local.set({ badUsers: badUsers }, () => scanForBadUsers());
    });
}

// ================= 2. 红点显形扫描器 & 硬核屏蔽器 =================
function getAllUserInfoNodes() {
    const nodes = [];
    function traverse(node) {
        if (!node) return;
        if (node.tagName && node.tagName.toLowerCase() === 'bili-comment-user-info') nodes.push(node);
        if (node.shadowRoot) traverse(node.shadowRoot);
        let child = node.firstElementChild;
        while (child) { traverse(child); child = child.nextElementSibling; }
    }
    traverse(document.body);
    return nodes;
}

function scanForBadUsers() {
    chrome.storage.local.get(['badUsers', 'hardcoreMode', 'blockThreshold'], (result) => {
        const badUsers = result.badUsers || {};
        const hardcoreMode = result.hardcoreMode || false;
        const blockThreshold = result.blockThreshold || 1;

        getAllUserInfoNodes().forEach(userInfoNode => {
            if (!userInfoNode.shadowRoot) return;
            const nameEl = userInfoNode.shadowRoot.querySelector('#user-name a') || userInfoNode.shadowRoot.querySelector('#user-name');
            if (!nameEl) return;

            const existingDot = nameEl.querySelector('.bili-bad-user-dot');
            if (existingDot) existingDot.remove();

            let current = userInfoNode;
            let commentBoxToHide = null;
            let isMainComment = false;

            while (current) {
                const tag = (current.tagName || "").toLowerCase();
                if (tag === 'bili-comment-reply-renderer' || tag === 'bili-comment-reply') { commentBoxToHide = current; break; }
                if (tag === 'bili-comment-renderer' || tag === 'bili-comment-root') { isMainComment = true; }
                if (tag === 'bili-comment-thread-renderer' || tag === 'bili-comment-thread') {
                    if (isMainComment) { commentBoxToHide = current; } else if (!commentBoxToHide) { commentBoxToHide = current; }
                    break;
                }
                if (current instanceof DocumentFragment) current = current.host;
                else current = current.parentNode;
            }

            const match = (nameEl.getAttribute('href') || "").match(/space\.bilibili\.com\/(\d+)/);
            if (match) {
                const uid = match[1];
                const userData = badUsers[uid];

                if (userData && userData.count > 0) {
                    if (hardcoreMode && userData.count >= blockThreshold) {
                        if (commentBoxToHide) commentBoxToHide.style.display = 'none';
                    } else {
                        if (commentBoxToHide) commentBoxToHide.style.display = '';

                        const redDot = document.createElement('span');
                        redDot.className = 'bili-bad-user-dot';
                        redDot.innerText = ' 🔴';
                        redDot.style.cssText = 'font-size: 10px; cursor: pointer; margin-left: 4px; vertical-align: super; color: red; user-select: none;';

                        // 🌟 构建悬浮提示内容
                        let tagsText = (userData.tags && userData.tags.length > 0) ? `标签: [${userData.tags.join('] [')}]\n` : '';
                        const recentHistory = userData.history.slice(-3).reverse();

                        // 🌟 修改点：调整了这里的拼接顺序，把 tagsText 放到了踩数提示的下面
                        let titleText = `已被踩 ${userData.count} 次 (达到 ${blockThreshold} 次触发隐藏)\n${tagsText}-- 最近增加 --\n`;

                        recentHistory.forEach(item => {
                            const t = typeof item === 'string' ? item : item.text;
                            const timeStr = typeof item === 'string' ? '' : (item.time ? `[${item.time}] ` : '');
                            titleText += `• ${timeStr}${t}\n`;
                        });
                        titleText += `\n(点击红点进行管理)`;
                        redDot.title = titleText;

                        redDot.addEventListener('click', (e) => {
                            e.preventDefault(); e.stopPropagation();
                            showPageManageModal(uid, userData.username);
                        });
                        nameEl.appendChild(redDot);
                    }
                } else {
                    if (commentBoxToHide) commentBoxToHide.style.display = '';
                }
            }
        });
    });
}
setTimeout(scanForBadUsers, 2000);
setInterval(scanForBadUsers, 2500);

// ================= 3. 网页端小黑屋管理弹窗 UI =================
function showPageManageModal(uid, username) {
    const existingModal = document.getElementById('bili-helper-page-manage-modal');
    if (existingModal) existingModal.remove();

    chrome.storage.local.get(['badUsers'], (result) => {
        const userData = (result.badUsers || {})[uid];
        if (!userData) return;

        const modal = document.createElement('div');
        modal.id = 'bili-helper-page-manage-modal';
        modal.style.cssText = 'position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; background: rgba(0,0,0,0.5); z-index: 99999999; display: flex; justify-content: center; align-items: center;';

        let tags = userData.tags || [];
        let tagsHtml = `<div style="padding: 15px 20px 0; display:flex; flex-wrap:wrap; gap:8px; align-items:center; background:#fff;">`;
        tagsHtml += `<span style="font-size:13px; font-weight:bold; color:#666;">🏷️ 标签：</span>`;
        tags.forEach((tag, tIdx) => {
            tagsHtml += `<span style="background:#ffe4e6; color:#ff4757; padding:3px 10px; border-radius:12px; font-size:12px; display:flex; align-items:center; gap:6px;">${tag} <b class="page-del-tag-btn" data-idx="${tIdx}" style="cursor:pointer; font-weight:normal; font-size:14px; line-height:1;">&times;</b></span>`;
        });
        tagsHtml += `<input type="text" id="page-new-tag-input" placeholder="+ 回车加标签" style="width:90px; padding:3px 10px; font-size:12px; border:1px dashed #ccc; border-radius:12px; outline:none; background:#f6f7f8; color:#333; transition:0.2s;">`;
        tagsHtml += `</div>`;

        let listHtml = '';
        [...userData.history].reverse().forEach((msgObj, index) => {
            const realIndex = userData.history.length - 1 - index;
            const text = typeof msgObj === 'string' ? msgObj : (msgObj.text || '无内容');
            const url = typeof msgObj === 'string' ? '#' : (msgObj.url || '#');
            const time = typeof msgObj === 'string' ? '' : (msgObj.time || ''); // 🌟 新增：提取时间

            let linkHtml = (url !== '#' && url !== undefined) ? `<a href="${url}" target="_blank" style="margin-right: 15px; color: #00a1d6; text-decoration: none; font-size: 13px; font-weight: bold;">▶ 定位</a>` : '';

            // 🌟 修改：调整布局，把时间单独放在文字的下一行，显示为淡灰色
            listHtml += `
                <div style="margin-bottom: 10px; padding-bottom: 10px; border-bottom: 1px dashed #eee;">
                    <div style="display: flex; justify-content: space-between; align-items: flex-start;">
                        <span style="flex: 1; font-size: 13px; color: #333; line-height: 1.5; word-break: break-all; padding-right: 10px;">${text}</span>
                        <div style="flex-shrink: 0; display: flex; align-items: center;">
                            ${linkHtml}
                            <button class="page-del-btn" data-idx="${realIndex}" style="color: white; background: #ff4757; border: none; padding: 4px 8px; border-radius: 4px; cursor: pointer; font-size: 12px;">删除</button>
                        </div>
                    </div>
                    ${time ? `<div style="font-size: 12px; color: #aaa; margin-top: 6px;">${time}</div>` : ''}
                </div>
            `;
        });

        modal.innerHTML = `
            <div style="background: white; width: 400px; max-height: 80vh; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 12px rgba(0,0,0,0.15); display: flex; flex-direction: column; font-family: sans-serif;">
                <div style="padding: 15px 20px; border-bottom: 1px solid #e5e9ef; display: flex; justify-content: space-between; align-items: center; background: #f6f7f8;">
                    <h3 style="margin: 0; font-size: 16px; color: #222;">【${username}】的记录</h3>
                    <button id="close-page-modal-btn" style="background: none; border: none; font-size: 20px; cursor: pointer; color: #999;">&times;</button>
                </div>
                ${tagsHtml}
                <div style="padding: 15px 20px; overflow-y: auto; flex: 1; border-top: 1px solid #f4f5f7; margin-top: 10px;">${listHtml}</div>
                <div style="padding: 15px 20px; border-top: 1px solid #e5e9ef; text-align: right; background: #fafafa;">
                    <button id="page-clear-all-btn" style="background: #ff4757; color: white; border: none; padding: 8px 15px; border-radius: 4px; cursor: pointer; font-size: 13px; font-weight: bold;">一键清空并释放</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        document.getElementById('close-page-modal-btn').addEventListener('click', () => modal.remove());
        modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

        modal.querySelectorAll('.page-del-tag-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const tIdx = parseInt(e.target.getAttribute('data-idx'));
                chrome.storage.local.get(['badUsers'], (res) => {
                    let users = res.badUsers || {};
                    if (users[uid]) {
                        users[uid].tags.splice(tIdx, 1);
                        chrome.storage.local.set({ badUsers: users }, () => { showPageManageModal(uid, username); scanForBadUsers(); });
                    }
                });
            });
        });

        const tagInput = document.getElementById('page-new-tag-input');
        tagInput.addEventListener('focus', () => tagInput.style.borderColor = '#ff4757');
        tagInput.addEventListener('blur', () => tagInput.style.borderColor = '#ccc');
        tagInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                let val = tagInput.value.trim();
                if (val) {
                    chrome.storage.local.get(['badUsers'], (res) => {
                        let users = res.badUsers || {};
                        if (users[uid]) {
                            users[uid].tags = users[uid].tags || [];
                            if (!users[uid].tags.includes(val)) {
                                users[uid].tags.push(val);
                                chrome.storage.local.set({ badUsers: users }, () => { showPageManageModal(uid, username); scanForBadUsers(); });
                            }
                        }
                    });
                }
            }
        });

        // 🌟 删除单条记录时的二次确认
        modal.querySelectorAll('.page-del-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                // 新增弹窗拦截
                if (!confirm('确定要删除这条记录吗？')) return;

                const idx = parseInt(e.target.getAttribute('data-idx'));
                chrome.storage.local.get(['badUsers'], (res) => {
                    let badUsers = res.badUsers || {};
                    if (badUsers[uid]) {
                        badUsers[uid].history.splice(idx, 1);
                        badUsers[uid].count -= 1;
                        if (badUsers[uid].count <= 0) { delete badUsers[uid]; modal.remove(); }
                        chrome.storage.local.set({ badUsers: badUsers }, () => {
                            if (badUsers[uid]) showPageManageModal(uid, badUsers[uid].username);
                            scanForBadUsers();
                        });
                    }
                });
            });
        });

        // （一键清空并释放 原本自带 confirm 拦截，无需修改）
        document.getElementById('page-clear-all-btn').addEventListener('click', () => {
            if (confirm(`确定要清空并释放【${username}】吗？`)) {
                chrome.storage.local.get(['badUsers'], (res) => {
                    let badUsers = res.badUsers || {};
                    delete badUsers[uid];
                    chrome.storage.local.set({ badUsers: badUsers }, () => {
                        modal.remove();
                        document.querySelectorAll('.bili-bad-user-dot').forEach(dot => dot.remove());
                        scanForBadUsers();
                    });
                });
            }
        });
    });
}

// ================= 4. 评论收藏与图片下载功能 =================
const blockedKeywords = ['.svg', '/face/', '/emote/', '/garb/', '/icon/', '/icons/', '/badge/', '/baselabs/', '/activity/', '/jinkela/', '/webui/', '/user-profile/'];
function extractCommentImages(mainNode) {
    let images = [];
    function traverse(node) {
        if (!node) return;
        if (node.tagName && (node.tagName.toLowerCase() === 'bili-comment-user-info' || node.tagName.toLowerCase() === 'bili-rich-text')) return; 
        if (node.tagName && node.tagName.toLowerCase() === 'img') {
            const src = node.getAttribute('src') || '';
            if (src && !blockedKeywords.some(keyword => src.includes(keyword))) {
                let fullSrc = src.startsWith('//') ? 'https:' + src : src;
                images.push(fullSrc.split('@')[0]);
            }
        }
        if (node.shadowRoot) traverse(node.shadowRoot);
        let child = node.firstElementChild;
        while (child) { traverse(child); child = child.nextElementSibling; }
    }
    traverse(mainNode); return [...new Set(images)];
}

function downloadImage(url, filename) {
    fetch(url).then(res => res.blob()).then(blob => {
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = blobUrl; a.download = filename;
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
    }).catch(err => window.open(url, '_blank'));
}

document.addEventListener('click', (event) => {
    const path = event.composedPath();
    let moreContainer = null;
    for (let node of path) {
        if (node.tagName && node.tagName.toLowerCase() === 'div' && node.id === 'more') { moreContainer = node; break; }
    }

    if (moreContainer) {
        let mainCommentNode = null;
        for (let node of path) {
            if (node.tagName && node.tagName.toLowerCase().includes('bili-comment-') && node.shadowRoot) {
                if (node.shadowRoot.querySelector('bili-comment-user-info')) { mainCommentNode = node; break; }
            }
        }

        let checkCount = 0;
        const checkTimer = setInterval(() => {
            checkCount++;
            if (checkCount > 10) { clearInterval(checkTimer); return; }
            const menuNode = moreContainer.querySelector('bili-comment-menu');
            if (menuNode && menuNode.shadowRoot) {
                const optionsUl = menuNode.shadowRoot.querySelector('#options');
                if (optionsUl) {
                    clearInterval(checkTimer);
                    if (!optionsUl.querySelector('.bili-helper-collect-btn')) {
                        const collectLi = document.createElement('li');
                        collectLi.className = 'bili-helper-collect-btn';
                        collectLi.innerText = '收藏评论';
                        collectLi.style.cssText = 'cursor: pointer; transition: color 0.2s;';
                        collectLi.addEventListener('mouseenter', () => collectLi.style.color = '#00a1d6');
                        collectLi.addEventListener('mouseleave', () => collectLi.style.color = '');
                        collectLi.addEventListener('click', (e) => {
                            e.stopPropagation(); 
                            if (mainCommentNode) prepareToCollect(mainCommentNode);
                            document.body.click(); 
                        });
                        optionsUl.insertBefore(collectLi, optionsUl.firstChild);
                    }
                }
            }
        }, 50); 
    }
}, true);

function prepareToCollect(mainNode) {
    let username = "未知用户", commentText = "无内容";
    let postTime = ""; // 🌟 新增：存放评论真实发布时间

    const userInfoNode = mainNode.shadowRoot.querySelector('bili-comment-user-info');
    if (userInfoNode && userInfoNode.shadowRoot) {
        const nameEl = userInfoNode.shadowRoot.querySelector('#user-name a') || userInfoNode.shadowRoot.querySelector('#user-name');
        if (nameEl) username = nameEl.textContent.trim();
    }
    const richTextNode = mainNode.shadowRoot.querySelector('bili-rich-text');
    if (richTextNode && richTextNode.shadowRoot) {
        const contentsNode = richTextNode.shadowRoot.querySelector('#contents');
        if (contentsNode) commentText = contentsNode.textContent.trim().replace(/\s+/g, ' ');
    }

    // 🌟 新增：像小黑屋一样，穿透抓取真实发布时间
    const actionBtnNode = mainNode.shadowRoot.querySelector('bili-comment-action-buttons-renderer');
    if (actionBtnNode && actionBtnNode.shadowRoot) {
        const pubdateNode = actionBtnNode.shadowRoot.querySelector('#pubdate');
        if (pubdateNode) {
            let rawTime = pubdateNode.textContent.trim();
            let dateMatch = rawTime.match(/(\d{4}-\d{2}-\d{2})/);
            if (dateMatch) {
                postTime = dateMatch[1];
            } else if (rawTime.match(/^\d{2}-\d{2}/)) {
                postTime = new Date().getFullYear() + '-' + rawTime.split(' ')[0];
            }
        }
    }
    // 兜底时间
    if (!postTime) {
        const d = new Date();
        postTime = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    const imageUrls = extractCommentImages(mainNode);
    
    const tempId = 'bili_' + Date.now() + Math.floor(Math.random()*1000);
    mainNode.setAttribute('data-bili-helper-id', tempId);

    let hasResponded = false;

    const listener = (e) => {
        if (e.detail.id === tempId) {
            hasResponded = true;
            document.removeEventListener('BiliHelper_SendRpid', listener);
            const rpid = e.detail.rpid;
            
            // 🎯 核心修复点 2：使用干净的 Base 网址，并拼接正确的 #reply 锚点
            let targetUrl = window.location.origin + window.location.pathname;
            if (rpid) targetUrl += '#reply' + rpid; 
            
            showCollectModal(username, commentText, targetUrl, imageUrls, postTime);
            mainNode.removeAttribute('data-bili-helper-id');
        }
    };
    
    document.addEventListener('BiliHelper_SendRpid', listener);
    document.dispatchEvent(new CustomEvent('BiliHelper_GetRpid', { detail: tempId }));

    setTimeout(() => {
        if (!hasResponded) {
            document.removeEventListener('BiliHelper_SendRpid', listener);
            console.warn("⚠️ 提取收藏 replyId 超时，执行兜底保存！");
            let targetUrl = window.location.origin + window.location.pathname;
            showCollectModal(username, commentText, targetUrl, imageUrls, postTime);
            mainNode.removeAttribute('data-bili-helper-id');
        }
    }, 500);
}

function showCollectModal(username, commentText, videoUrl, imageUrls, postTime) {
    const existingModal = document.getElementById('bili-helper-collect-modal');
    if (existingModal) existingModal.remove();

    chrome.storage.local.get(['savedComments'], (result) => {
        const savedComments = result.savedComments || {};
        const categories = Object.keys(savedComments);
        if (categories.length === 0) categories.push("干货", "搞笑", "神回复");

        const modal = document.createElement('div');
        modal.id = 'bili-helper-collect-modal';
        modal.style.cssText = 'position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; background: rgba(0,0,0,0.5); z-index: 99999999; display: flex; justify-content: center; align-items: center;';

        let optionsHtml = categories.map(cat => `<option value="${cat}">${cat}</option>`).join('');
        let imageTipsHtml = imageUrls.length > 0 ? `<div style="margin-top: 8px; color: #fb7299; font-weight: bold; font-size: 12px;">📸 发现 ${imageUrls.length} 张原图/GIF，收藏时将自动为您下载！</div>` : '';

        modal.innerHTML = `
            <div style="background: white; width: 400px; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 12px rgba(0,0,0,0.15); display: flex; flex-direction: column; font-family: sans-serif;">
                <div style="padding: 15px 20px; border-bottom: 1px solid #e5e9ef; display: flex; justify-content: space-between; align-items: center; background: #f6f7f8;">
                    <h3 style="margin: 0; font-size: 16px; color: #222;">添加收藏</h3>
                    <button id="close-collect-btn" style="background: none; border: none; font-size: 20px; cursor: pointer; color: #999;">&times;</button>
                </div>
                <div style="padding: 20px; font-size: 14px; color: #333;">
                    <div style="margin-bottom: 15px; padding: 10px; background: #f4f5f7; border-left: 4px solid #00a1d6;">
                        <strong style="color: #222;">${username}：</strong><br><span style="color: #666; font-size: 13px;">${commentText.length > 60 ? commentText.substring(0, 60) + '...' : commentText}</span>
                        ${imageTipsHtml}
                    </div>
                    <div style="margin-bottom: 15px;">
                        <label style="display: block; margin-bottom: 5px; font-weight: bold; color: #222;">选择分类：</label>
                        <select id="collect-category-select" style="width: 100%; padding: 8px; border: 1px solid #ccc; border-radius: 4px; color: #222; background: #fff; outline: none;">
                            ${optionsHtml}
                            <option value="--new--">+ 新建分类...</option>
                        </select>
                    </div>
                    <div id="new-category-container" style="display: none; margin-bottom: 15px;">
                        <input type="text" id="new-category-input" placeholder="输入新分类名称" style="width: 100%; box-sizing: border-box; padding: 8px; border: 1px solid #ccc; border-radius: 4px; color: #222; background: #fff; outline: none;">
                    </div>
                </div>
                <div style="padding: 15px 20px; border-top: 1px solid #e5e9ef; text-align: right; background: #fafafa;">
                    <button id="confirm-collect-btn" style="background: #00a1d6; color: white; border: none; padding: 8px 20px; border-radius: 4px; cursor: pointer;">确认收藏</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        const selectEl = document.getElementById('collect-category-select');
        const newCatContainer = document.getElementById('new-category-container');
        selectEl.addEventListener('change', (e) => {
            if (e.target.value === '--new--') { newCatContainer.style.display = 'block'; document.getElementById('new-category-input').focus(); } 
            else { newCatContainer.style.display = 'none'; }
        });

        document.getElementById('close-collect-btn').addEventListener('click', () => modal.remove());
        modal.addEventListener('click', (e) => { if(e.target === modal) modal.remove(); });

        document.getElementById('confirm-collect-btn').addEventListener('click', () => {
            let selectedCategory = selectEl.value;
            if (selectedCategory === '--new--') {
                selectedCategory = document.getElementById('new-category-input').value.trim();
                if (!selectedCategory) { alert("请输入分类名称！"); return; }
            }
            if (!savedComments[selectedCategory]) savedComments[selectedCategory] = [];
            
            savedComments[selectedCategory].push({
                username: username, content: commentText, url: videoUrl, images: imageUrls,
                postTime: postTime, // 🌟 新增存入真实发布时间
                timestamp: new Date().getTime() // 保持旧时间戳用来记录收藏动作发生的先后顺序
            });

            if (imageUrls.length > 0) {
                imageUrls.forEach((imgUrl, idx) => {
                    const ext = imgUrl.split('.').pop().split('?')[0] || 'jpg';
                    downloadImage(imgUrl, `B站收藏图_${username}_${idx + 1}.${ext}`);
                });
            }

            chrome.storage.local.set({ savedComments: savedComments }, () => {
                modal.remove();
                const toast = document.createElement('div');
                toast.innerText = '✅ 收藏成功！';
                toast.style.cssText = 'position:fixed; top:50%; left:50%; transform:translate(-50%, -50%); background:rgba(0,0,0,0.8); color:white; padding:12px 24px; border-radius:8px; z-index:99999999; pointer-events: none;';
                document.body.appendChild(toast);
                setTimeout(() => toast.remove(), 2500);
            });
        });
    });
}