const STORAGE_KEY = 'minakami_blog_editor_draft_v1';

const elDate = document.getElementById('input-date');
const elTag = document.getElementById('input-tag');
const elTitle = document.getElementById('input-title');
const elText = document.getElementById('input-text');
const elLink = document.getElementById('input-link');
const elPreview = document.getElementById('preview-article');
const elCharCount = document.getElementById('char-count');
const elSaveStatus = document.getElementById('save-status');
const elToast = document.getElementById('toast');

// 本番 blog.js と完全同一のパースロジック
const parseMarkdown = (text) => {
    if (!text) return '';

    let html = text.replace(/\r\n/g, '\n');
    html = html.replace(/^### (.*)$/gm, '<h3>$1</h3>');
    html = html.replace(/^## (.*)$/gm, '<h2>$1</h2>');

    html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (match, linkText, url) => {
        const isExternal = url.startsWith('http://') || url.startsWith('https://');
        const targetAttr = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
        return `<a href="${url}"${targetAttr}>${linkText}</a>`;
    });

    html = html.replace(/^[-*]\s+(.*)$/gm, '<li>$1</li>');
    html = html.replace(/(<li>.*<\/li>(?:\n<li>.*<\/li>)*)/g, (match) => {
        const listItems = match.replace(/\n?<li>/g, '<li>').replace(/<\/li>\n?/g, '</li>');
        return `<ul>${listItems}</ul>`;
    });

    html = html.replace(/(<blockquote class="twitter-tweet"[^>]*>[\s\S]*?<\/blockquote>)/gi, '<div class="site-tweet-wrap">$1</div>');
    html = html.replace(/\n?(<\/?(?:h2|h3|ul|li|div|blockquote|script)[^>]*>)\n?/g, '$1');

    return html;
};

// Twitter(X) ウィジェットの安全な再描画
let widgetTimer = null;
const renderTwitterWidgets = (element, immediate = false) => {
    element.querySelectorAll('script').forEach(s => s.remove());

    if (!element.querySelector('.twitter-tweet')) return;

    const loadWidgets = () => {
        if (window.twttr && typeof window.twttr.ready === 'function') {
            window.twttr.ready((twttr) => {
                if (twttr.widgets && typeof twttr.widgets.load === 'function') {
                    twttr.widgets.load(element);
                }
            });
        }
    };

    clearTimeout(widgetTimer);
    if (immediate) {
        loadWidgets();
    } else {
        widgetTimer = setTimeout(loadWidgets, 500);
    }
};

// 今日の日付（YYYY/MM/DD）を取得
const getTodayString = () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}/${m}/${d}`;
};

// プレビュー描画
const renderPreview = (immediateWidgets = false) => {
    const dateVal = elDate.value.trim() || getTodayString();
    const titleVal = elTitle.value.trim() || '（タイトル未入力）';
    const textVal = elText.value;
    const linkVal = elLink.value.trim();

    const tags = elTag.value ? elTag.value.split(/\r?\n/).filter(t => t.trim() !== '') : [];
    const tagsHtml = tags.map(tag => `<span class="site-tag">${tag.trim()}</span>`).join('');

    const contentHtml = parseMarkdown(textVal);

    let linkSectionHtml = '';
    if (linkVal) {
        if (linkVal.startsWith('http') && !linkVal.includes(' ') && !linkVal.includes('\n')) {
            linkSectionHtml = `
                <div class="site-single-link-wrap">
                    <a href="${linkVal}" target="_blank" rel="noopener noreferrer" class="site-single-link-btn">関連リンクを見る</a>
                </div>
            `;
        } else {
            linkSectionHtml = `
                <div class="site-ref-box">
                    <h3>参考リンク</h3>
                    <div class="site-ref-content">${parseMarkdown(linkVal)}</div>
                </div>
            `;
        }
    }

    elPreview.innerHTML = `
        <div class="site-header">
            <div class="site-tags">${tagsHtml}</div>
            <time class="site-date">${dateVal}</time>
            <h2 class="site-title">${titleVal}</h2>
        </div>
        <div class="site-body">${contentHtml}</div>
        ${linkSectionHtml}
    `;

    elCharCount.textContent = `${textVal.length} 文字`;
    renderTwitterWidgets(elPreview, immediateWidgets);
};

// スプレッドシートからの貼り付け時に両端の「"」のみ自動除去
const stripSpreadsheetQuotes = (rawText) => {
    if (!rawText) return '';
    const normalized = rawText.replace(/\r\n/g, '\n');
    const trailingNewlineMatch = normalized.match(/\n+$/);
    const trailingNewline = trailingNewlineMatch ? trailingNewlineMatch[0] : '';
    const body = trailingNewline ? normalized.slice(0, -trailingNewline.length) : normalized;

    if (body.length >= 2 && body.startsWith('"') && body.endsWith('"')) {
        const unwrapped = body.slice(1, -1).replace(/""/g, '"');
        return unwrapped;
    }
    return rawText;
};

const handleSpreadsheetPaste = (e) => {
    const pasted = (e.clipboardData || window.clipboardData)?.getData('text');
    if (!pasted) return;

    const cleaned = stripSpreadsheetQuotes(pasted);
    if (cleaned !== pasted) {
        e.preventDefault();
        const target = e.target;
        const start = target.selectionStart;
        const end = target.selectionEnd;
        target.setRangeText(cleaned, start, end, 'end');
        onInputChange();
        showToast('スプレッドシートの引用符を自動除去しました');
    }
};

// ローカルストレージへの下書き保存・復元
let saveTimer = null;
const saveDraft = () => {
    elSaveStatus.textContent = '保存中...';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
        const draft = {
            date: elDate.value,
            tag: elTag.value,
            title: elTitle.value,
            text: elText.value,
            link: elLink.value
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
        elSaveStatus.textContent = '下書き自動保存済み';
    }, 300);
};

const loadDraft = () => {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
            const draft = JSON.parse(raw);
            elDate.value = draft.date || getTodayString();
            elTag.value = draft.tag || '';
            elTitle.value = draft.title || '';
            elText.value = draft.text || '';
            elLink.value = draft.link || '';
            return;
        }
    } catch (e) {}
    elDate.value = getTodayString();
};

// マークダウン挿入ツールバー処理
const insertMarkdown = (action) => {
    const start = elText.selectionStart;
    const end = elText.selectionEnd;
    const value = elText.value;
    const selected = value.slice(start, end);

    let replacement = '';
    let cursorOffset = 0;

    switch (action) {
        case 'h2': {
            const prefix = (start > 0 && value[start - 1] !== '\n') ? '\n' : '';
            const label = selected || '大見出し';
            replacement = `${prefix}## ${label}`;
            cursorOffset = replacement.length;
            break;
        }
        case 'h3': {
            const prefix = (start > 0 && value[start - 1] !== '\n') ? '\n' : '';
            const label = selected || '小見出し';
            replacement = `${prefix}### ${label}`;
            cursorOffset = replacement.length;
            break;
        }
        case 'list': {
            const prefix = (start > 0 && value[start - 1] !== '\n') ? '\n' : '';
            if (selected) {
                replacement = prefix + selected.split('\n').map(line => `- ${line}`).join('\n');
            } else {
                replacement = `${prefix}- `;
            }
            cursorOffset = replacement.length;
            break;
        }
        case 'link': {
            const label = selected || 'リンクテキスト';
            replacement = `[${label}](https://)`;
            cursorOffset = replacement.length - 1;
            break;
        }
        case 'tweet': {
            const prefix = (start > 0 && value[start - 1] !== '\n') ? '\n' : '';
            replacement = `${prefix}<blockquote class="twitter-tweet"><p lang="ja" dir="ltr">ツイート本文</p>&mdash; 水上イリス (@MinakamiIrisu_i) <a href="https://twitter.com/MinakamiIrisu_i/status/0000000000000000000">2026年11月20日</a></blockquote> <script async src="https://platform.twitter.com/widgets.js" charset="utf-8"><\/script>`;
            cursorOffset = replacement.length;
            break;
        }
    }

    elText.focus();
    elText.setRangeText(replacement, start, end, 'end');
    if (action === 'link') {
        elText.setSelectionRange(start + cursorOffset, start + cursorOffset);
    }
    onInputChange();
};

// トースト通知表示
let toastTimer = null;
const showToast = (message) => {
    elToast.textContent = message;
    elToast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        elToast.classList.remove('show');
    }, 2000);
};

// クリップボードコピー
const copyToClipboard = async (text, label) => {
    try {
        await navigator.clipboard.writeText(text);
        showToast(`${label}をコピーしました`);
    } catch (e) {
        showToast('コピーに失敗しました');
    }
};

// Googleスプレッドシート1行貼り付け用TSV生成
const escapeTsvCell = (str) => {
    const normalized = (str || '').replace(/\r\n/g, '\n');
    if (normalized.includes('\n') || normalized.includes('\t') || normalized.includes('"')) {
        return `"${normalized.replace(/"/g, '""')}"`;
    }
    return normalized;
};

const onInputChange = () => {
    renderPreview(false);
    saveDraft();
};

// イベント登録
[elDate, elTag, elTitle, elText, elLink].forEach(el => {
    el.addEventListener('input', onInputChange);
});

[elTag, elText, elLink].forEach(el => {
    el.addEventListener('paste', handleSpreadsheetPaste);
});

document.querySelectorAll('.tool-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        insertMarkdown(btn.getAttribute('data-action'));
    });
});

document.querySelectorAll('.copy-trigger').forEach(btn => {
    btn.addEventListener('click', () => {
        const targetId = btn.getAttribute('data-target');
        const targetEl = document.getElementById(targetId);
        if (!targetEl) return;
        const labelMap = {
            'input-date': 'Date',
            'input-tag': 'Tag',
            'input-title': 'Title',
            'input-text': '本文（Text）',
            'input-link': 'Link'
        };
        copyToClipboard(targetEl.value, labelMap[targetId] || '内容');
    });
});

document.getElementById('btn-copy-tsv').addEventListener('click', () => {
    const row = [
        escapeTsvCell(elDate.value.trim()),
        escapeTsvCell(elTag.value.trim()),
        escapeTsvCell(elTitle.value.trim()),
        escapeTsvCell(elText.value),
        escapeTsvCell(elLink.value.trim())
    ].join('\t');
    copyToClipboard(row, 'スプレッドシート1行データ（Date〜Link）');
});

document.getElementById('btn-clear').addEventListener('click', () => {
    if (!confirm('現在の入力内容をクリアして新規作成しますか？')) return;
    elDate.value = getTodayString();
    elTag.value = '';
    elTitle.value = '';
    elText.value = '';
    elLink.value = '';
    onInputChange();
    showToast('入力内容をクリアしました');
});

document.getElementById('btn-reload-widgets').addEventListener('click', () => {
    renderPreview(true);
    showToast('X埋め込みを再描画しました');
});

// 初期化
loadDraft();
renderPreview(true);