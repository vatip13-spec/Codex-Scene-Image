// Images and catalogs live on the ST server, never in browser storage.
export function createReferences(host, request) {
    const details = document.createElement('details');
    details.className = 'scene-reference-panel codex-scene-section';

    const summary = document.createElement('summary');
    summary.className = 'scene-reference-summary';
    const summaryTitle = document.createElement('span');
    summaryTitle.className = 'scene-reference-title';
    summaryTitle.textContent = '3. 인물사진 레퍼런스';
    const summaryBadge = document.createElement('span');
    summaryBadge.className = 'codex-scene-badge';
    summaryBadge.textContent = '불러오는 중…';
    summary.append(summaryTitle, summaryBadge);

    const body = document.createElement('div');
    body.className = 'scene-reference-body';
    const message = document.createElement('div');
    message.className = 'scene-reference-status';
    message.setAttribute('role', 'status');
    const content = document.createElement('div');
    content.className = 'scene-reference-content';
    body.append(message, content);
    details.append(summary, body);
    host.append(details);

    let db, rows = [], key = '', title = '', defaults = [], pending = Promise.resolve(), locked = false;
    let generation = 0;
    const imageUrl = id => `/api/plugins/codex-scene-image/references/${encodeURIComponent(id)}/image`;

    function button(text, action, extraClass = '') {
        const node = document.createElement('button');
        node.type = 'button';
        node.className = extraClass ? `menu_button ${extraClass}` : 'menu_button';
        node.textContent = text;
        node.onclick = () => { void act(action).catch(() => {}); };
        return node;
    }

    function updateBadge(customText) {
        if (customText !== undefined) {
            summaryBadge.textContent = customText;
            summaryBadge.dataset.active = 'false';
            return;
        }
        const activeCount = rows.filter(row => row.enabled !== false && (row.followDefault ? row.defaultUrl : row.assetId)).length;
        const enabledCount = rows.filter(row => row.enabled !== false).length;
        if (activeCount > 0) {
            summaryBadge.textContent = `${activeCount}명 사용 중`;
            summaryBadge.dataset.active = 'true';
        } else if (enabledCount > 0) {
            summaryBadge.textContent = '사진 미지정';
            summaryBadge.dataset.active = 'false';
        } else {
            summaryBadge.textContent = '미사용';
            summaryBadge.dataset.active = 'false';
        }
    }

    function act(action) {
        const task = pending.then(async () => {
            if (locked) throw new Error('이미지 생성이 끝난 뒤 레퍼런스를 수정해 주세요.');
            message.dataset.error = 'false';
            message.textContent = '레퍼런스 처리 중…';
            await action();
            message.textContent = '';
            render();
        });
        pending = task.catch(error => {
            message.dataset.error = 'true';
            message.textContent = error.message;
        });
        return task;
    }

    async function save() {
        db = await request('/references', { action: 'saveChat', key, title, rows });
    }

    async function jpeg(source) {
        const blob = source instanceof Blob ? source : await fetch(source, { cache: 'no-store' }).then(response => {
            if (!response.ok) throw new Error('기본 프사 사진을 읽지 못했습니다. 업로드로 지정해 주세요.');
            return response.blob();
        });
        if (blob.size > 20 * 1024 * 1024) throw new Error('원본 사진은 20MB 이내로 선택해 주세요.');
        const url = URL.createObjectURL(blob);
        try {
            const img = new Image();
            img.src = url;
            await img.decode();
            const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(img.width * scale));
            canvas.height = Math.max(1, Math.round(img.height * scale));
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#fff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            return canvas.toDataURL('image/jpeg', 0.88);
        } finally {
            URL.revokeObjectURL(url);
        }
    }

    async function upload(row, source, followDefault = false) {
        const result = await request('/references', { action: 'upload', image: await jpeg(source), name: row.name, source: title });
        db = result;
        row.assetId = result.resultId;
        row.followDefault = followDefault;
        await save();
    }

    function pickUpload(row) {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/png,image/jpeg,image/webp';
        input.onchange = () => { if (input.files[0]) void act(() => upload(row, input.files[0])).catch(() => {}); };
        input.click();
    }

    function library(row) {
        const picker = document.createElement('dialog');
        picker.className = 'scene-reference-library';

        const header = document.createElement('header');
        header.className = 'scene-reference-library-header';
        const heading = document.createElement('h3');
        heading.textContent = '저장 목록에서 선택';
        const closeTop = document.createElement('button');
        closeTop.type = 'button';
        closeTop.className = 'menu_button codex-scene-icon-btn';
        closeTop.setAttribute('aria-label', '닫기');
        closeTop.textContent = '✕';
        closeTop.onclick = () => picker.close();
        header.append(heading, closeTop);

        const controls = document.createElement('div');
        controls.className = 'scene-reference-library-controls';
        const search = document.createElement('input');
        search.className = 'text_pole';
        search.type = 'search';
        search.placeholder = '인물 이름 검색';
        const filter = document.createElement('select');
        filter.className = 'text_pole';
        filter.add(new Option('모든 채팅방', ''));
        [...new Set(db.assets.map(a => a.source))].forEach(source => filter.add(new Option(source || '이름 없는 방', source)));
        controls.append(search, filter);

        const bodyWrap = document.createElement('div');
        bodyWrap.className = 'scene-reference-library-body';
        const list = document.createElement('div');
        list.className = 'scene-reference-grid';
        bodyWrap.append(list);

        function refresh() {
            list.replaceChildren();
            const query = search.value.trim().toLowerCase();
            const filtered = db.assets.filter(a =>
                (!filter.value || a.source === filter.value)
                && a.name.toLowerCase().includes(query),
            );
            for (const asset of filtered) {
                const item = document.createElement('article');
                item.className = 'scene-reference-library-item';

                const thumbWrap = document.createElement('div');
                thumbWrap.className = 'scene-reference-library-thumb';
                const img = document.createElement('img');
                img.src = imageUrl(asset.id);
                img.alt = asset.name;
                thumbWrap.append(img);

                const meta = document.createElement('div');
                meta.className = 'scene-reference-library-meta';
                const nameEl = document.createElement('strong');
                nameEl.textContent = asset.name || '이름 없음';
                const sourceEl = document.createElement('small');
                sourceEl.textContent = asset.source || '이름 없는 방';
                meta.append(nameEl, sourceEl);

                const actions = document.createElement('div');
                actions.className = 'scene-reference-library-actions';
                actions.append(
                    button('선택', async () => {
                        row.assetId = asset.id;
                        row.followDefault = false;
                        await save();
                        picker.close();
                    }, 'codex-scene-btn-primary codex-scene-btn-sm'),
                    button('삭제', async () => {
                        if (!confirm('모든 채팅방에서 이 사진의 저장 목록 연결을 제거할까요?')) return;
                        db = await request('/references', { action: 'delete', id: asset.id });
                        for (const entry of rows) if (entry.assetId === asset.id) entry.assetId = '';
                        refresh();
                    }, 'codex-scene-btn-danger codex-scene-btn-sm'),
                );

                item.append(thumbWrap, meta, actions);
                list.append(item);
            }
            if (!list.children.length) {
                const empty = document.createElement('p');
                empty.className = 'scene-reference-empty';
                empty.textContent = '조건에 맞는 저장된 사진이 없습니다.';
                list.append(empty);
            }
        }

        search.oninput = refresh;
        filter.onchange = refresh;
        picker.append(header, controls, bodyWrap);
        picker.onclose = () => picker.remove();
        document.body.append(picker);
        refresh();
        picker.showModal();
    }

    function render() {
        content.replaceChildren();
        updateBadge();

        const hint = document.createElement('p');
        hint.className = 'codex-scene-hint';
        hint.textContent = '얼굴·머리·체격은 사진을, 의상·표정·자세·배경은 장면 프롬프트를 따릅니다. 현재 채팅방에 자동 저장됩니다.';
        content.append(hint);

        const list = document.createElement('div');
        list.className = 'scene-reference-list';

        rows.forEach((row, index) => {
            const card = document.createElement('div');
            card.className = 'scene-reference-card';
            card.dataset.disabled = String(row.enabled === false);

            const thumbWrap = document.createElement('div');
            thumbWrap.className = 'scene-reference-thumb';
            const src = row.followDefault ? row.defaultUrl : row.assetId ? imageUrl(row.assetId) : '';
            if (src) {
                const img = document.createElement('img');
                img.alt = row.name;
                img.src = src;
                thumbWrap.append(img);
            } else {
                const placeholder = document.createElement('span');
                placeholder.className = 'scene-reference-placeholder';
                placeholder.textContent = '사진 없음';
                thumbWrap.append(placeholder);
            }

            const fields = document.createElement('div');
            fields.className = 'scene-reference-fields';

            const topRow = document.createElement('div');
            topRow.className = 'scene-reference-card-top';

            const roleBadge = document.createElement('span');
            roleBadge.className = 'scene-reference-role';
            roleBadge.textContent = row.role === 'character' ? '캐릭터' : row.role === 'persona' ? '페르소나' : 'NPC';

            const name = document.createElement('input');
            name.className = 'text_pole scene-reference-name';
            name.value = row.name;
            name.maxLength = 120;
            name.placeholder = '인물 이름';
            name.setAttribute('aria-label', '인물 이름');
            name.onchange = () => void act(async () => { row.name = name.value; await save(); }).catch(() => {});

            const useLabel = document.createElement('label');
            useLabel.className = 'scene-reference-toggle';
            const use = document.createElement('input');
            use.type = 'checkbox';
            use.checked = row.enabled !== false;
            use.onchange = () => void act(async () => { row.enabled = use.checked; await save(); }).catch(() => {});
            useLabel.append(use, ' 사용');

            topRow.append(roleBadge, name, useLabel);

            const note = document.createElement('textarea');
            note.className = 'text_pole scene-reference-note';
            note.rows = 2;
            note.maxLength = 500;
            note.value = row.note || '';
            note.placeholder = '외모 참고 메모 (예: 왼쪽 인물, 얼굴만 참고)';
            note.setAttribute('aria-label', '외모 참고 메모');
            note.onchange = () => void act(async () => { row.note = note.value; await save(); }).catch(() => {});

            const actions = document.createElement('div');
            actions.className = 'scene-reference-card-actions';
            actions.append(
                button('사진 업로드', () => pickUpload(row), 'codex-scene-btn-sm'),
                button('저장 목록', () => library(row), 'codex-scene-btn-sm'),
            );
            if (row.role !== 'npc') {
                actions.append(button('기본 프사 복원', async () => {
                    row.assetId = '';
                    row.followDefault = true;
                    row.defaultUrl = defaults.find(d => d.role === row.role)?.defaultUrl || '';
                    await save();
                }, 'codex-scene-btn-sm codex-scene-btn-ghost'));
            } else {
                actions.append(button('인물 제거', async () => {
                    rows.splice(index, 1);
                    await save();
                }, 'codex-scene-btn-sm codex-scene-btn-danger'));
            }

            fields.append(topRow, note, actions);
            card.append(thumbWrap, fields);
            list.append(card);
        });

        content.append(list);

        const footer = document.createElement('div');
        footer.className = 'scene-reference-footer';
        const addBtn = button('＋ 인물 추가', async () => {
            if (rows.length >= 12) throw new Error('인물은 최대 12명까지 추가할 수 있습니다.');
            rows.push({ role: 'npc', name: '', note: '', assetId: '', enabled: true });
            await save();
        }, 'codex-scene-btn-sm');
        const counter = document.createElement('small');
        counter.className = 'codex-scene-hint';
        counter.textContent = `${rows.length} / 12명`;
        footer.append(addBtn, counter);
        content.append(footer);

        content.querySelectorAll('input, textarea, button').forEach(node => { node.disabled = locked; });
    }

    return {
        async open() {
            const token = ++generation;
            const context = SillyTavern.getContext();
            if (!context.chatId) {
                key = '';
                rows = [];
                updateBadge('채팅 필요');
                content.textContent = '먼저 채팅방을 열어 주세요.';
                return;
            }
            key = JSON.stringify([context.characters?.[context.characterId]?.avatar || context.groupId, context.chatId]);
            title = `${context.name2 || '그룹'} / ${context.chatId}`;
            message.dataset.error = 'false';
            message.textContent = '저장 목록 불러오는 중…';
            updateBadge('불러오는 중…');
            try {
                const catalog = await request('/references');
                if (token !== generation) return;
                db = catalog;
                const character = context.characters?.[context.characterId];
                const { user_avatar } = await import('/script.js');
                defaults = [
                    { role: 'character', name: character?.name || context.name2 || '캐릭터', defaultUrl: character?.avatar ? `/characters/${encodeURIComponent(character.avatar)}` : '' },
                    { role: 'persona', name: context.name1 || '페르소나', defaultUrl: user_avatar ? `/User%20Avatars/${encodeURIComponent(user_avatar)}` : '' },
                ];
                rows = db.chats[key]?.rows?.map(row => ({ ...row, defaultUrl: defaults.find(d => d.role === row.role)?.defaultUrl || '' }))
                    || defaults.map(row => ({ ...row, followDefault: true, enabled: true, assetId: '', note: '' }));
                message.textContent = '';
                render();
            } catch (error) {
                db = undefined;
                message.dataset.error = 'true';
                message.textContent = error.message;
                updateBadge('연결 오류');
            }
        },
        lock(value) {
            locked = value;
            content.querySelectorAll('input, textarea, button').forEach(node => { node.disabled = value; });
        },
        async selected() {
            await pending;
            if (!db || !key) throw new Error('인물 레퍼런스를 불러오지 못했습니다. 서버 플러그인 v0.4.0을 설치하고 창을 다시 열어 주세요.');
            for (const row of rows.filter(row => row.enabled !== false)) {
                if (row.followDefault && row.defaultUrl) await upload(row, row.defaultUrl, true);
            }
            const selected = rows.filter(row => row.enabled !== false && row.assetId);
            if (selected.some(row => !row.name.trim())) throw new Error('레퍼런스 인물 이름을 입력해 주세요.');
            return selected.map(row => ({ id: row.assetId, name: row.name, role: row.role, note: row.note }));
        },
    };
}
