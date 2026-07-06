let isEditMode = false;
const modalOverlay = document.getElementById('detail-modal');
const modalTitle = document.getElementById('modal-title');
const modalBody = document.getElementById('modal-body');
const modalFooter = document.getElementById('modal-footer');
const searchBox = document.getElementById('search-box');

function openModal(title, bodyHtml, footerHtml = '') {
    modalTitle.innerText = title; modalBody.innerHTML = bodyHtml;
    if (footerHtml) { modalFooter.innerHTML = footerHtml; modalFooter.style.display = 'block'; } 
    else { modalFooter.style.display = 'none'; }
    modalOverlay.style.display = 'flex';
}

document.getElementById('modal-close-btn').addEventListener('click', () => modalOverlay.style.display = 'none');
modalOverlay.addEventListener('click', (e) => { if(e.target === modalOverlay) modalOverlay.style.display = 'none'; });

// 标签页切换
document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
        document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.content').forEach(c => c.classList.remove('active'));
        tab.classList.add('active');
        const targetId = tab.dataset.target;
        document.getElementById(targetId).classList.add('active');
        searchBox.style.display = targetId === 'settings-tab' ? 'none' : 'block';

        // 🌟 新增：切换标签时退出编辑模式
        if (targetId !== 'collect-tab' && isEditMode) {
            isEditMode = false;
            document.getElementById('enter-edit-mode-btn').innerText = '编辑排序';
            renderCollects();
        }
    });
});

const searchInput = document.getElementById('global-search');
searchInput.addEventListener('input', () => { renderCollects(); renderBlacklist(); });


// 设置项
const hardcoreToggle = document.getElementById('hardcore-toggle');
const thresholdInput = document.getElementById('threshold-input');
const blockedTagsContainer = document.getElementById('blocked-tags-container');
const newBlockedTagInput = document.getElementById('new-blocked-tag-input');
const blockedKeywordsContainer = document.getElementById('blocked-keywords-container');
const newBlockedKeywordInput = document.getElementById('new-blocked-keyword-input');

chrome.storage.local.get(['hardcoreMode', 'blockThreshold', 'blockedTags', 'blockedKeywords'], (res) => {
    hardcoreToggle.checked = res.hardcoreMode || false;
    thresholdInput.value = res.blockThreshold || 1;
    renderBlockedTags(res.blockedTags || []);
    renderBlockedKeywords(res.blockedKeywords || []);
});

hardcoreToggle.addEventListener('change', (e) => { chrome.storage.local.set({ hardcoreMode: e.target.checked }); });
thresholdInput.addEventListener('change', (e) => {
    let val = parseInt(e.target.value);
    if (isNaN(val) || val < 1) { val = 1; e.target.value = 1; }
    chrome.storage.local.set({ blockThreshold: val });
});

// 🌟 新增：渲染屏蔽标签列表 (已更新为粉红样式)
function renderBlockedTags(tags) {
    blockedTagsContainer.innerHTML = '';
    if (tags.length === 0) {
        blockedTagsContainer.innerHTML = '<span style="font-size:12px; color:#999;">暂未设置屏蔽标签</span>';
        return;
    }
    tags.forEach((tag, idx) => {
        const span = document.createElement('span');
        // 🎯 换成了粉色背景 #ffe4e6，红色文字 #ff4757，去掉了阴影
        span.style.cssText = 'background:#ffe4e6; color:#ff4757; padding:3px 10px; border-radius:12px; font-size:12px; display:flex; align-items:center; gap:6px;';
        span.innerHTML = `${tag} <b class="del-blocked-tag" data-idx="${idx}" style="cursor:pointer; font-weight:normal; font-size:14px; line-height:1;">&times;</b>`;
        blockedTagsContainer.appendChild(span);
    });

    // 绑定删除屏蔽标签事件
    blockedTagsContainer.querySelectorAll('.del-blocked-tag').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const idx = parseInt(e.target.getAttribute('data-idx'));
            chrome.storage.local.get(['blockedTags'], (res) => {
                let currentTags = res.blockedTags || [];
                currentTags.splice(idx, 1);
                chrome.storage.local.set({ blockedTags: currentTags }, () => renderBlockedTags(currentTags));
            });
        });
    });
}

// 🌟 新增：输入框回车添加屏蔽标签
newBlockedTagInput.addEventListener('focus', () => newBlockedTagInput.style.borderColor = '#ff4757');
newBlockedTagInput.addEventListener('blur', () => newBlockedTagInput.style.borderColor = '#ccc');
newBlockedTagInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
        const val = newBlockedTagInput.value.trim();
        if (val) {
            chrome.storage.local.get(['blockedTags'], (res) => {
                let currentTags = res.blockedTags || [];
                if (!currentTags.includes(val)) {
                    currentTags.push(val);
                    chrome.storage.local.set({ blockedTags: currentTags }, () => {
                        renderBlockedTags(currentTags);
                        newBlockedTagInput.value = '';
                    });
                }
            });
        }
    }
});

// 收藏夹渲染
function renderCollects() {
    chrome.storage.local.get(['savedComments', 'categoryOrder'], (result) => {
        const list = document.getElementById('collect-list');
        const savedComments = result.savedComments || {};
        let categoryOrder = result.categoryOrder || [];

        // 🌟 自动同步排序数组：防止有新分类没被加进去，或者旧分类已被删除
        const actualCategories = Object.keys(savedComments);
        categoryOrder = categoryOrder.filter(c => actualCategories.includes(c));
        actualCategories.forEach(c => {
            if (!categoryOrder.includes(c)) categoryOrder.push(c);
        });

        const keyword = searchInput.value.trim().toLowerCase();
        let hasData = false; let html = '';
        let isFirstCategory = true;

        // 🌟 改为按 categoryOrder 数组的顺序来渲染
        categoryOrder.forEach(category => {
            if (!savedComments[category] || savedComments[category].length === 0) return;
            let itemsWithIdx = savedComments[category].map((item, idx) => ({ ...item, _realIdx: idx }));
            let displayArr = itemsWithIdx.reverse();

            if (keyword) displayArr = displayArr.filter(item => item.username.toLowerCase().includes(keyword) || item.content.toLowerCase().includes(keyword));
            if (displayArr.length === 0) return;

            hasData = true;

            // 🌟 编辑模式下全部折叠方便拖拽，非编辑模式展开第一个
            const displayState = (isFirstCategory && !isEditMode) ? 'block' : 'none';
            const icon = (isFirstCategory && !isEditMode) ? '▼' : '▶';
            const editClass = isEditMode ? 'edit-mode' : '';
            const draggableAttr = isEditMode ? 'draggable="true"' : '';
            const dragIcon = isEditMode ? '<span style="color:#ccc; margin-right:8px; font-size:16px;">☰</span>' : '';

            html += `
                <div class="category ${editClass}" data-cat-name="${category}" ${draggableAttr}>
                    <div class="category-title toggle-category-btn" style="display: flex; justify-content: space-between; align-items: center; cursor: pointer; user-select: none;">
                        <span style="display: flex; align-items: center; flex: 1;">
                            ${dragIcon}${category} 
                            <span style="font-size:12px; color:#999; font-weight:normal; margin-left:4px;">(${displayArr.length})</span>
                        </span>
                        <button class="category-delete-btn" data-cat="${category}">删除分类</button>
                        <span class="toggle-icon" style="font-size: 12px; color: #999; transition: transform 0.2s;">${icon}</span>
                    </div>
                    <div class="category-content" style="display: ${displayState};">
            `;

            displayArr.forEach(item => {
                const shortText = item.content.length > 35 ? item.content.substring(0, 35) + '... (点击展开)' : item.content;
                let imagesHtml = '';
                if (item.images && item.images.length > 0) {
                    imagesHtml = `<div class="comment-images">`;
                    item.images.forEach(img => { imagesHtml += `<img src="${img}" title="点击查看原图" data-url="${img}" class="preview-img">`; });
                    imagesHtml += `</div>`;
                }

                // 🌟 新增：处理时间戳，将其转换为 XXXX-XX-XX 格式
                let timeText = '';
                if (item.postTime) {
                    // 如果有新抓取的真实时间，直接使用
                    timeText = item.postTime;
                } else if (item.timestamp) {
                    // 兼容以前老版本收藏的数据（加个小尾巴区分）
                    const d = new Date(typeof item.timestamp === 'number' ? item.timestamp : Date.now());
                    timeText = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} (收藏时)`;
                }

                // 🌟 修改：用 Flex 布局把用户名和时间放在同一行，两端对齐
                html += `
                    <div class="comment-card">
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                            <div class="user" style="margin-bottom: 0;">${item.username}</div>
                            <div style="font-size: 12px; color: #aaa; font-weight: normal;">${timeText}</div>
                        </div>
                        <div class="text view-collect-btn" data-cat="${category}" data-idx="${item._realIdx}" title="点击查看全文并复制">${shortText}</div>
                        ${imagesHtml}
                        <div class="actions">
                            <a href="${item.url}" target="_blank" class="link">▶ 定位原评论</a>
                            <button class="btn-text del-collect-btn" data-cat="${category}" data-idx="${item._realIdx}">删除</button>
                        </div>
                    </div>
                `;
            });
            html += `</div></div>`;
            isFirstCategory = false;
        });

        if (!hasData) { list.innerHTML = keyword ? '<div class="empty">😭 未搜索到相关收藏</div>' : '<div class="empty">暂无收藏的评论，快去B站逛逛吧~</div>'; }
        else {
            list.innerHTML = html;

            // 绑定折叠展开事件
            list.querySelectorAll('.toggle-category-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    if (e.target.classList.contains('category-delete-btn')) return; // 点删除时不折叠
                    const content = btn.nextElementSibling;
                    const icon = btn.querySelector('.toggle-icon');
                    if (content.style.display === 'none') {
                        content.style.display = 'block'; icon.innerText = '▼';
                    } else {
                        content.style.display = 'none'; icon.innerText = '▶';
                    }
                });
            });

            // 🌟🌟 绑定编辑模式专属事件：删除分类 & 拖拽排序
            if (isEditMode) {
                list.querySelectorAll('.category-delete-btn').forEach(btn => {
                    btn.addEventListener('click', (e) => {
                        const cat = e.target.getAttribute('data-cat');
                        if (confirm(`【警告】确定要彻底删除整个 [${cat}] 分类及其所有收藏吗？\n此操作不可恢复！`)) {
                            delete savedComments[cat];
                            const newOrder = categoryOrder.filter(c => c !== cat);
                            chrome.storage.local.set({ savedComments: savedComments, categoryOrder: newOrder }, renderCollects);
                        }
                    });
                });

                let draggedEl = null;
                list.querySelectorAll('.category').forEach(catEl => {
                    catEl.addEventListener('dragstart', function (e) {
                        draggedEl = this;
                        e.dataTransfer.effectAllowed = 'move';
                        setTimeout(() => this.classList.add('dragging'), 0);
                    });
                    catEl.addEventListener('dragover', function (e) {
                        e.preventDefault();
                        if (draggedEl !== this) this.classList.add('drag-over');
                        return false;
                    });
                    catEl.addEventListener('dragleave', function () { this.classList.remove('drag-over'); });
                    catEl.addEventListener('dragend', function () {
                        this.classList.remove('dragging');
                        list.querySelectorAll('.category').forEach(c => c.classList.remove('drag-over'));
                    });
                    catEl.addEventListener('drop', function (e) {
                        e.preventDefault();
                        this.classList.remove('drag-over');
                        if (draggedEl !== this) {
                            const allCats = [...list.querySelectorAll('.category')];
                            const draggedIndex = allCats.indexOf(draggedEl);
                            const targetIndex = allCats.indexOf(this);
                            if (draggedIndex < targetIndex) this.parentNode.insertBefore(draggedEl, this.nextSibling);
                            else this.parentNode.insertBefore(draggedEl, this);

                            // 拖拽完自动保存最新顺序
                            const newOrderArr = [...list.querySelectorAll('.category')].map(el => el.getAttribute('data-cat-name'));
                            chrome.storage.local.set({ categoryOrder: newOrderArr });
                        }
                        return false;
                    });
                });
            }

            // 原有的各项子事件（单条删除、复制、图片点击）保持不变
            list.querySelectorAll('.del-collect-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    if (!confirm('确定要删除这条收藏吗？')) return;
                    const cat = e.target.getAttribute('data-cat');
                    const idx = parseInt(e.target.getAttribute('data-idx'));
                    savedComments[cat].splice(idx, 1);
                    chrome.storage.local.set({ savedComments: savedComments }, renderCollects);
                });
            });
            list.querySelectorAll('.view-collect-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    const cat = e.target.getAttribute('data-cat');
                    const idx = parseInt(e.target.getAttribute('data-idx'));
                    const fullText = savedComments[cat][idx].content;
                    const copyBtnHtml = `<button id="copy-text-btn" style="background:#00a1d6; color:white; border:none; padding:6px 12px; border-radius:4px; cursor:pointer;">复制全文</button>`;
                    openModal('查看收藏详情', fullText, copyBtnHtml);
                    document.getElementById('copy-text-btn').addEventListener('click', () => {
                        navigator.clipboard.writeText(fullText).then(() => {
                            const copyBtn = document.getElementById('copy-text-btn');
                            copyBtn.innerText = '✅ 已复制'; copyBtn.style.background = '#28a745';
                            setTimeout(() => { modalOverlay.style.display = 'none'; }, 1000);
                        });
                    });
                });
            });
            list.querySelectorAll('.preview-img').forEach(img => {
                img.addEventListener('click', (e) => { window.open(e.target.getAttribute('data-url'), '_blank'); });
            });
        }
    });
}

// 小黑屋渲染
function renderBlacklist() {
    chrome.storage.local.get(['badUsers'], (result) => {
        const list = document.getElementById('blacklist-list');
        const badUsers = result.badUsers || {};
        const keyword = searchInput.value.trim().toLowerCase();

        if (Object.keys(badUsers).length === 0) { list.innerHTML = '<div class="empty">小黑屋里空空如也，天下太平~</div>'; return; }

        let hasData = false; let html = '';
        for (let uid in badUsers) {
            const user = badUsers[uid];
            if (keyword) {
                const matchName = user.username.toLowerCase().includes(keyword);
                const matchUid = uid.includes(keyword);
                const matchHistory = user.history.some(msgObj => {
                    const t = typeof msgObj === 'string' ? msgObj : (msgObj.text || '');
                    return t.toLowerCase().includes(keyword);
                });
                
                // 🌟 新增：检查该用户的 tags 数组里，有没有哪个标签包含了搜索关键字
                const matchTags = (user.tags || []).some(tag => tag.toLowerCase().includes(keyword));
                
                // 🌟 修改：只要 名字、UID、历史记录 或 标签，有任意一个匹配上了，就保留显示
                if (!matchName && !matchUid && !matchHistory && !matchTags) continue;
            }
            hasData = true;
            html += `
                <div class="bad-user-card view-bad-btn" data-uid="${uid}" title="点击查看历史引战记录">
                    <div class="info">
                        <div class="name">${user.username}</div>
                        <div class="count">踩数: ${user.count} (点击查看记录)</div>
                    </div>
                    <button class="btn-text del-bad-btn" style="position:relative; z-index:10;" data-uid="${uid}">释放</button>
                </div>
            `;
        }
        if (!hasData) { list.innerHTML = '<div class="empty">😭 未搜索到相关引战记录</div>'; }
        else {
            list.innerHTML = html;
            list.querySelectorAll('.del-bad-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    // 🌟 新增：从小黑屋释放的二次确认
                    if (!confirm('确定要把此人从小黑屋释放吗？')) return;
                    const uid = e.target.getAttribute('data-uid');
                    delete badUsers[uid];
                    chrome.storage.local.set({ badUsers: badUsers }, renderBlacklist);
                });
            });
            list.querySelectorAll('.view-bad-btn').forEach(card => {
                card.addEventListener('click', () => { renderHistoryModal(card.getAttribute('data-uid')); });
            });
        }
    });
}

// ====== 替换 1：插件面板弹窗，加入 Tag UI ======
function renderHistoryModal(uid) {
    chrome.storage.local.get(['badUsers'], (result) => {
        const badUsers = result.badUsers || {};
        const user = badUsers[uid];
        if (!user || user.history.length === 0) { modalOverlay.style.display = 'none'; renderBlacklist(); return; }

        let tags = user.tags || [];
        let tagsHtml = `<div style="display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin-bottom:15px; padding-bottom:12px; border-bottom:1px dashed #eee;">`;
        tagsHtml += `<span style="font-size:13px; font-weight:bold; color:#666;">🏷️ 标签：</span>`;
        tags.forEach((tag, tIdx) => {
            tagsHtml += `<span style="background:#ffe4e6; color:#ff4757; padding:2px 8px; border-radius:12px; font-size:12px; display:flex; align-items:center; gap:4px;">${tag} <b class="popup-del-tag-btn" data-idx="${tIdx}" style="cursor:pointer; font-weight:normal;">&times;</b></span>`;
        });
        tagsHtml += `<input type="text" id="popup-new-tag-input" placeholder="+ 回车加标签" style="width:90px; padding:3px 8px; font-size:12px; border:1px dashed #ccc; border-radius:12px; outline:none; background:#f4f5f7; color:#333;">`;
        tagsHtml += `</div>`;

        let historyHtml = tagsHtml + '<div style="display:flex; flex-direction:column; gap:8px;">';
        const reversedHistory = [...user.history].reverse();
        reversedHistory.forEach((msgObj, index) => {
            const realIdx = user.history.length - 1 - index;
            const text = typeof msgObj === 'string' ? msgObj : (msgObj.text || '无内容');
            const url = typeof msgObj === 'string' ? '#' : (msgObj.url || '#');
            const time = typeof msgObj === 'string' ? '' : (msgObj.time || '');

            let linkHtml = (url !== '#' && url !== undefined) ? `<a href="${url}" target="_blank" style="color:#00a1d6; font-size:12px; text-decoration:none; margin-right:15px; font-weight:bold;">▶ 定位</a>` : '';

            // 🌟 核心修复点：在这里的 style 里加上 white-space: normal;
            historyHtml += `
                <div style="border-bottom:1px dashed #eee; padding-bottom:8px; margin-bottom:8px; white-space: normal;">
                    <div style="display:flex; justify-content:space-between; align-items:flex-start;">
                        <span style="flex:1; padding-right:10px; line-height:1.5;">${text}</span>
                        <div style="flex-shrink:0; display:flex; align-items:center;">
                            ${linkHtml}
                            <button class="btn-text del-history-btn" data-uid="${uid}" data-idx="${realIdx}" style="background:#ff4757; color:white; padding:4px 8px; border-radius:4px; font-weight:bold;">删除</button>
                        </div>
                    </div>
                    ${time ? `<div style="font-size:12px; color:#aaa; margin-top:6px;">${time}</div>` : ''}
                </div>
            `;
        });
        historyHtml += '</div>';

        const footerHtml = `<button id="clear-user-btn" style="background:#ff4757; color:white; border:none; padding:6px 12px; border-radius:4px; cursor:pointer;">清空所有记录</button>`;
        openModal(`【${user.username}】的记录`, historyHtml, footerHtml);

        document.querySelectorAll('.popup-del-tag-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const tIdx = parseInt(e.target.getAttribute('data-idx'));
                chrome.storage.local.get(['badUsers'], (res) => {
                    let users = res.badUsers || {};
                    if (users[uid]) {
                        users[uid].tags.splice(tIdx, 1);
                        chrome.storage.local.set({ badUsers: users }, () => renderHistoryModal(uid));
                    }
                });
            });
        });

        const tagInput = document.getElementById('popup-new-tag-input');
        if (tagInput) {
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
                                    chrome.storage.local.set({ badUsers: users }, () => renderHistoryModal(uid));
                                }
                            }
                        });
                    }
                }
            });
        }

        document.querySelectorAll('.del-history-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                // 🌟 新增：删除单条记录的二次确认
                if (!confirm('确定要删除这条引战记录吗？')) return;
                const targetUid = e.target.getAttribute('data-uid');
                const targetIdx = parseInt(e.target.getAttribute('data-idx'));
                chrome.storage.local.get(['badUsers'], (res) => {
                    let users = res.badUsers || {};
                    if (users[targetUid]) {
                        users[targetUid].history.splice(targetIdx, 1);
                        users[targetUid].count -= 1;
                        if (users[targetUid].count <= 0) delete users[targetUid];
                        chrome.storage.local.set({ badUsers: users }, () => { renderHistoryModal(targetUid); renderBlacklist(); });
                    }
                });
            });
        });

        // （一键清空按钮原本就已经带有 confirm 确认了）
        document.getElementById('clear-user-btn').addEventListener('click', () => {
            if (confirm(`确定要清空并释放【${user.username}】吗？`)) {
                chrome.storage.local.get(['badUsers'], (res) => {
                    let users = res.badUsers || {};
                    delete users[uid];
                    chrome.storage.local.set({ badUsers: users }, () => { modalOverlay.style.display = 'none'; renderBlacklist(); });
                });
            }
        });
    });
}

// ====== 替换 2：底部导入功能，升级 Tags 合并逻辑 ======
document.getElementById('import-bad-file').addEventListener('change', (e) => {
    const file = e.target.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
        try {
            const newBad = JSON.parse(event.target.result);
            chrome.storage.local.get(['badUsers'], (current) => {
                let currentBad = current.badUsers || {};
                for (let uid in newBad) {
                    if (!currentBad[uid]) {
                        currentBad[uid] = newBad[uid];
                        currentBad[uid].tags = currentBad[uid].tags || []; // 兜底
                    }
                    else {
                        currentBad[uid].count = Math.max(currentBad[uid].count, newBad[uid].count);

                        // 兼容历史对象的合并去重
                        let oldHistory = currentBad[uid].history.map(i => typeof i === 'string' ? { text: i, url: '#' } : i);
                        let incHistory = newBad[uid].history.map(i => typeof i === 'string' ? { text: i, url: '#' } : i);
                        let mergedHistory = [...oldHistory];
                        incHistory.forEach(incItem => {
                            if (!mergedHistory.some(m => m.text === incItem.text)) mergedHistory.push(incItem);
                        });
                        currentBad[uid].history = mergedHistory;

                        // 🌟 Tags 标签合并与去重
                        let oldTags = currentBad[uid].tags || [];
                        let incTags = newBad[uid].tags || [];
                        currentBad[uid].tags = [...new Set([...oldTags, ...incTags])];
                    }
                }
                chrome.storage.local.set({ badUsers: currentBad }, () => { alert('✅ 小黑屋数据导入成功！'); renderBlacklist(); });
            });
        } catch (err) { alert('❌ 导入失败，文件格式错误！'); }
    };
    reader.readAsText(file); e.target.value = '';
});

// 导入导出功能
function downloadJson(dataObj, filename) {
    const dataStr = JSON.stringify(dataObj, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = filename; a.click(); URL.revokeObjectURL(url);
}
function getTimeStr() {
    const d = new Date(); return `${d.getFullYear()}${(d.getMonth()+1).toString().padStart(2,'0')}${d.getDate().toString().padStart(2,'0')}`;
}
document.getElementById('export-collect-btn').addEventListener('click', () => { chrome.storage.local.get(['savedComments'], (res) => downloadJson(res.savedComments || {}, `B站收藏夹_${getTimeStr()}.json`)); });
document.getElementById('export-bad-btn').addEventListener('click', () => { chrome.storage.local.get(['badUsers'], (res) => downloadJson(res.badUsers || {}, `B站小黑屋_${getTimeStr()}.json`)); });
document.getElementById('import-collect-btn').addEventListener('click', () => document.getElementById('import-collect-file').click());
document.getElementById('import-bad-btn').addEventListener('click', () => document.getElementById('import-bad-file').click());
document.getElementById('import-collect-file').addEventListener('change', (e) => {
    const file = e.target.files[0]; 
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = (event) => {
        try {
            // 1. 解析读取到的 JSON 文件
            const importedData = JSON.parse(event.target.result);
            
            // 2. 获取当前本地已经存着的收藏数据
            chrome.storage.local.get(['savedComments'], (current) => {
                let currentComments = current.savedComments || {};
                
                // 3. 遍历导入的数据，按分类进行合并
                for (let category in importedData) {
                    if (!currentComments[category]) {
                        // 如果本地没有这个分类，直接把整个分类搬过来
                        currentComments[category] = importedData[category];
                    } else {
                        // 如果本地已经有这个分类，进行合并并去重
                        let existingItems = currentComments[category];
                        let importedItems = importedData[category];
                        
                        importedItems.forEach(newItem => {
                            // 去重逻辑：判断同样的用户名和内容是否已经存在
                            const isDuplicate = existingItems.some(
                                oldItem => oldItem.username === newItem.username && oldItem.content === newItem.content
                            );
                            if (!isDuplicate) {
                                existingItems.push(newItem);
                            }
                        });
                    }
                }
                
                // 4. 将合并后的新数据存回本地存储，并刷新界面
                chrome.storage.local.set({ savedComments: currentComments }, () => {
                    alert('✅ 收藏夹数据导入并合并成功！');
                    renderCollects(); 
                });
            });
        } catch (err) {
            alert('❌ 导入失败，文件格式错误或不是有效的 JSON 文件！');
        }
    };
    reader.readAsText(file); 
    e.target.value = ''; // 清空文件选择，以便下次可以重复导入同一个文件
});
document.addEventListener('DOMContentLoaded', () => { renderCollects(); renderBlacklist(); });

document.getElementById('enter-edit-mode-btn').addEventListener('click', () => {
    isEditMode = !isEditMode;
    document.getElementById('enter-edit-mode-btn').innerText = isEditMode ? '退出编辑' : '编辑排序';
    // 自动跳回收藏夹标签页
    document.querySelector('.tab[data-target="collect-tab"]').click();
    renderCollects();
});

// ================= 🌟 屏蔽词与正则渲染引擎 =================
function renderBlockedKeywords(keywords) {
    blockedKeywordsContainer.innerHTML = '';
    if (keywords.length === 0) {
        blockedKeywordsContainer.innerHTML = '<span style="font-size:12px; color:#999;">暂未设置屏蔽词/正则</span>';
        return;
    }
    keywords.forEach((kw, idx) => {
        const span = document.createElement('span');
        span.style.cssText = 'background:#f0f0f0; color:#333; padding:3px 10px; border-radius:12px; font-size:12px; display:flex; align-items:center; gap:6px; border: 1px solid #ddd;';
        span.innerHTML = `${kw} <b class="del-blocked-keyword" data-idx="${idx}" style="cursor:pointer; font-weight:normal; font-size:14px; line-height:1; color:#ff4757;">&times;</b>`;
        blockedKeywordsContainer.appendChild(span);
    });

    blockedKeywordsContainer.querySelectorAll('.del-blocked-keyword').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const idx = parseInt(e.target.getAttribute('data-idx'));
            chrome.storage.local.get(['blockedKeywords'], (res) => {
                let currentKws = res.blockedKeywords || [];
                currentKws.splice(idx, 1);
                chrome.storage.local.set({ blockedKeywords: currentKws }, () => renderBlockedKeywords(currentKws));
            });
        });
    });
}

if (newBlockedKeywordInput) {
    newBlockedKeywordInput.addEventListener('focus', () => newBlockedKeywordInput.style.borderColor = '#00a1d6');
    newBlockedKeywordInput.addEventListener('blur', () => newBlockedKeywordInput.style.borderColor = '#ccc');
    newBlockedKeywordInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            const val = newBlockedKeywordInput.value.trim();
            if (val) {
                chrome.storage.local.get(['blockedKeywords'], (res) => {
                    let currentKws = res.blockedKeywords || [];
                    if (!currentKws.includes(val)) {
                        currentKws.push(val);
                        chrome.storage.local.set({ blockedKeywords: currentKws }, () => {
                            renderBlockedKeywords(currentKws);
                            newBlockedKeywordInput.value = '';
                        });
                    }
                });
            }
        }
    });
}