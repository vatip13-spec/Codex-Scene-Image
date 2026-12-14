import { buildPrompt, defaultImageStyle, getCharacterMaterials, getSceneLore, imageStyles } from './prompt.js';
import { buildAlignmentPrompt, getMappedSelection, getMessageVariants, readAlignedSelection } from './selection.js';
import { createReferences } from './references.js';

const pluginUrl = '/api/plugins/codex-scene-image';
const menuId = 'codex-scene-image-menu';
const settingsKey = 'codexSceneImage';
const draftResponseLength = 2400;

async function request(path, body) {
    const headers = SillyTavern.getContext().getRequestHeaders();
    const response = await fetch(`${pluginUrl}${path}`, body === undefined
        ? { headers, cache: 'no-store' }
        : { method: 'POST', headers, body: JSON.stringify(body) });
    if (response.status === 404 && !response.headers.get('Content-Type')?.includes('json')) {
        throw new Error('서버 플러그인을 설치하고 SillyTavern을 재시작해 주세요.');
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw Object.assign(new Error(data.error || `서버 요청 실패 (${response.status})`), { status: response.status });
    }
    return data;
}

function createDialog() {
    const dialog = document.createElement('dialog');
    dialog.className = 'codex-scene-dialog';
    dialog.setAttribute('aria-labelledby', 'codex-scene-title');
    dialog.innerHTML = `
        <header class="codex-scene-header">
            <div class="codex-scene-header-title">
                <span class="fa-solid fa-image" aria-hidden="true"></span>
                <h2 id="codex-scene-title">장면 이미지 생성</h2>
            </div>
            <button type="button" class="menu_button codex-scene-icon-btn" data-close aria-label="닫기">✕</button>
        </header>

        <div class="codex-scene-body">
            <section class="codex-scene-section">
                <div class="codex-scene-section-head">
                    <h3>1. 장면 &amp; 스타일</h3>
                </div>
                <div class="codex-scene-inline-row">
                    <label class="codex-scene-label codex-scene-grow">기준 메시지
                        <select class="text_pole" data-scene></select>
                    </label>
                    <button type="button" class="menu_button" data-refine>미세선택</button>
                </div>

                <div class="codex-scene-subpanel" data-selection-panel hidden>
                    <div class="codex-scene-subpanel-head">
                        <label class="codex-scene-label codex-scene-grow">표시할 메시지
                            <select class="text_pole" data-selection-variant></select>
                        </label>
                        <button type="button" class="menu_button codex-scene-btn-sm codex-scene-btn-ghost" data-close-selection>취소</button>
                    </div>
                    <label class="codex-scene-label">장면 선택
                        <textarea class="text_pole" data-selection-text rows="10" readonly></textarea>
                    </label>
                    <div class="codex-scene-subpanel-foot">
                        <small class="codex-scene-hint">원하는 부분을 드래그하거나 길게 눌러 선택한 뒤 적용하세요. 메시지 전체와 배경정보를 함께 전달하며, 선택한 동작을 중점 장면으로 지정합니다.</small>
                        <button type="button" class="menu_button codex-scene-btn-accent" data-apply-selection>선택한 장면 적용</button>
                    </div>
                </div>

                <div class="codex-scene-focus-box" data-selected-panel hidden>
                    <div class="codex-scene-focus-head">
                        <span class="codex-scene-focus-label">중점적으로 표현할 장면의 원문</span>
                        <button type="button" class="menu_button codex-scene-btn-sm codex-scene-btn-ghost" data-reset-selection hidden>중점 장면 해제</button>
                    </div>
                    <textarea class="text_pole" data-selected-source rows="3" readonly aria-label="중점적으로 표현할 장면의 원문"></textarea>
                </div>

                <div class="codex-scene-grid-2">
                    <div class="codex-scene-label">
                        <span>이미지 스타일</span>
                        <select class="text_pole" data-image-style hidden></select>
                        <div class="codex-scene-segmented" data-style-group role="radiogroup" aria-label="이미지 스타일"></div>
                    </div>
                    <label class="codex-scene-label">프롬프트 작성용 연결 프로필
                        <select class="text_pole" data-draft-profile></select>
                    </label>
                </div>

                <div class="codex-scene-step-actions">
                    <button type="button" class="menu_button codex-scene-btn-accent" data-draft>이미지 프롬프트 받기</button>
                </div>
            </section>

            <section class="codex-scene-section">
                <div class="codex-scene-section-head">
                    <h3>2. 프롬프트 &amp; 한국어 검수</h3>
                    <small class="codex-scene-hint">이미지 생성에는 영어 프롬프트를 사용합니다.</small>
                </div>

                <div class="codex-scene-prompt-grid">
                    <div class="codex-scene-pane">
                        <div class="codex-scene-pane-head">
                            <label class="codex-scene-pane-title" for="codex-scene-english">영어 이미지 프롬프트</label>
                            <span class="codex-scene-badge" data-active="true">생성 기준</span>
                        </div>
                        <textarea id="codex-scene-english" class="text_pole" data-english rows="7" spellcheck="false" placeholder="위에서 '이미지 프롬프트 받기'를 누르거나 영어 프롬프트를 직접 입력하세요."></textarea>
                    </div>

                    <div class="codex-scene-pane">
                        <div class="codex-scene-pane-head">
                            <label class="codex-scene-pane-title" for="codex-scene-korean">한국어 번역 (검수용)</label>
                            <select class="text_pole codex-scene-compact-select" data-profile aria-label="번역용 연결 프로필"></select>
                        </div>
                        <textarea id="codex-scene-korean" class="text_pole" data-korean rows="7" placeholder="번역하기로 내용을 검수하고, 수정한 뒤 영어 프롬프트에 반영할 수 있습니다."></textarea>
                    </div>
                </div>

                <div class="codex-scene-prompt-actions">
                    <button type="button" class="menu_button" data-translate>영어 → 한국어 번역</button>
                    <button type="button" class="menu_button" data-rewrite>수정한 한국어 → 영어 반영</button>
                </div>
            </section>

            <div data-reference-host></div>

            <section class="codex-scene-section">
                <div class="codex-scene-section-head">
                    <h3>4. 이미지 생성 설정</h3>
                </div>
                <div class="codex-scene-grid-3">
                    <label class="codex-scene-label">이미지 생성 엔진
                        <select class="text_pole" data-engine>
                            <option value="codex">Codex</option>
                            <option value="antigravity">안티그래비티</option>
                        </select>
                    </label>
                    <label class="codex-scene-label"><span data-model-label>Codex 모델</span>
                        <select class="text_pole" data-codex-model>
                            <option value="">Codex 기본값</option>
                        </select>
                    </label>
                    <label class="codex-scene-label"><span data-reasoning-label>Codex 리즈닝</span>
                        <select class="text_pole" data-reasoning></select>
                    </label>
                </div>
                <small class="codex-scene-model-status" data-model-status role="status" hidden></small>
            </section>

            <figure class="codex-scene-preview" data-preview hidden>
                <div class="codex-scene-preview-frame">
                    <img alt="생성한 장면 이미지">
                </div>
                <figcaption class="codex-scene-preview-caption">
                    <a class="menu_button codex-scene-btn-sm" target="_blank" rel="noopener" data-image-link>원본 열기</a>
                    <span class="codex-scene-preview-path" data-path></span>
                </figcaption>
            </figure>
        </div>

        <footer class="codex-scene-footer">
            <div class="codex-scene-status" data-status role="status" aria-live="polite"></div>
            <div class="codex-scene-footer-actions">
                <button type="button" class="menu_button codex-scene-btn-ghost" data-close>닫기</button>
                <button type="button" class="menu_button codex-scene-btn-primary" data-generate>이미지 생성</button>
            </div>
        </footer>`;
    document.body.append(dialog);
    return dialog;
}

let popup;

function openDialog() {
    if (!popup) popup = initializeDialog();
    popup.open();
}

function initializeDialog() {
    const dialog = createDialog();
    const referenceHost = dialog.querySelector('[data-reference-host]');
    const references = createReferences(referenceHost, request);
    const scene = dialog.querySelector('[data-scene]');
    const refine = dialog.querySelector('[data-refine]');
    const selectionPanel = dialog.querySelector('[data-selection-panel]');
    const closeSelection = dialog.querySelector('[data-close-selection]');
    const selectionText = dialog.querySelector('[data-selection-text]');
    const selectionVariant = dialog.querySelector('[data-selection-variant]');
    const applySelection = dialog.querySelector('[data-apply-selection]');
    const resetSelection = dialog.querySelector('[data-reset-selection]');
    const selectedPanel = dialog.querySelector('[data-selected-panel]');
    const selectedSource = dialog.querySelector('[data-selected-source]');
    const imageStyle = dialog.querySelector('[data-image-style]');
    const styleGroup = dialog.querySelector('[data-style-group]');
    const styleButtons = Object.entries(imageStyles).map(([id, style]) => {
        imageStyle.add(new Option(style.label, id));
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'codex-scene-segment';
        button.setAttribute('role', 'radio');
        button.dataset.styleId = id;
        button.textContent = style.label;
        button.onclick = () => {
            if (busy || imageStyle.value === id) return;
            imageStyle.value = id;
            syncStyleButtons();
            saveSetting('imageStyle', id);
        };
        return button;
    });
    styleGroup.replaceChildren(...styleButtons);

    const draft = dialog.querySelector('[data-draft]');
    const draftProfile = dialog.querySelector('[data-draft-profile]');
    const english = dialog.querySelector('[data-english]');
    const profile = dialog.querySelector('[data-profile]');
    const translate = dialog.querySelector('[data-translate]');
    const korean = dialog.querySelector('[data-korean]');
    const rewrite = dialog.querySelector('[data-rewrite]');
    const engine = dialog.querySelector('[data-engine]');
    const model = dialog.querySelector('[data-codex-model]');
    const modelStatus = dialog.querySelector('[data-model-status]');
    const reasoning = dialog.querySelector('[data-reasoning]');
    const generate = dialog.querySelector('[data-generate]');
    const status = dialog.querySelector('[data-status]');
    const preview = dialog.querySelector('[data-preview]');
    let messages = [];
    let chatKey;
    let busy = false;
    let imageJob;
    let loadingModels = false;
    let loadedEngine;
    let modelRequest = 0;
    let availableModels = [];
    let selectedExcerpt = '';
    let selectionRange;
    let selectionTexts;
    let messageVariants;
    const messageIds = new WeakMap();
    let translationEnglish = '';
    let translationKorean = '';

    function syncStyleButtons() {
        for (const button of styleButtons) {
            const active = button.dataset.styleId === imageStyle.value;
            button.setAttribute('aria-checked', String(active));
            button.dataset.active = String(active);
        }
    }

    function refreshButtons() {
        references.lock(busy || Boolean(imageJob));
        draft.disabled = busy || !messages.length;
        refine.disabled = busy || !messages.length;
        applySelection.disabled = busy;
        closeSelection.disabled = busy;
        selectionVariant.disabled = busy;
        resetSelection.disabled = busy;
        translate.disabled = busy || !english.value.trim() || !profile.value;
        rewrite.disabled = busy || !korean.value.trim() || !profile.value;
        generate.disabled = busy || !english.value.trim();
        scene.disabled = busy || !messages.length;
        imageStyle.disabled = busy;
        styleButtons.forEach(button => { button.disabled = busy; });
        draftProfile.disabled = busy || draftProfile.options.length < 2;
        profile.disabled = busy || profile.options.length < 2;
        engine.disabled = busy || Boolean(imageJob);
        model.disabled = busy || Boolean(imageJob) || loadingModels || model.options.length < 2;
        reasoning.disabled = busy || Boolean(imageJob) || loadingModels || reasoning.options.length < 2;
        english.readOnly = busy;
        korean.readOnly = busy;
    }

    function updateReasoning() {
        const entry = model.value ? availableModels.find(entry => entry.id === model.value)
            : availableModels.find(entry => entry.isDefault);
        const settings = SillyTavern.getContext().extensionSettings?.[settingsKey];
        const saved = engine.value === 'codex' ? settings?.reasoningByModel?.[model.value]
            : settings?.antigravityReasoningByModel?.[model.value];
        reasoning.replaceChildren(
            new Option('모델 기본값', ''),
            ...(entry?.reasoningEfforts ?? []).map(effort => new Option(effort, effort)),
        );
        reasoning.value = entry?.reasoningEfforts?.includes(saved) ? saved : '';
        refreshButtons();
    }

    function engineLabel() {
        return engine.value === 'antigravity' ? '안티그래비티' : 'Codex';
    }

    function savedModelKey() {
        return engine.value === 'antigravity' ? 'antigravityModel' : 'codexModel';
    }

    async function loadModels(force = false) {
        if (!force && (loadedEngine === engine.value || loadingModels)) return;
        const currentEngine = engine.value;
        const label = engineLabel();
        const token = ++modelRequest;
        const saved = SillyTavern.getContext().extensionSettings?.[settingsKey]?.[savedModelKey()];
        dialog.querySelector('[data-model-label]').textContent = `${label} 모델`;
        dialog.querySelector('[data-reasoning-label]').textContent = `${label} 리즈닝`;
        availableModels = [];
        model.replaceChildren(new Option(`${label} 기본값`, ''));
        if (saved) model.add(new Option(saved, saved, true, true));
        loadingModels = true;
        modelStatus.hidden = false;
        modelStatus.textContent = `${label} 모델 목록을 불러오는 중…`;
        updateReasoning();
        try {
            const result = await request(`/models?engine=${encodeURIComponent(currentEngine)}`);
            if (token !== modelRequest || engine.value !== currentEngine) return;
            if (result.engine !== currentEngine) throw new Error('서버 플러그인을 v0.3.0으로 업데이트하고 서버를 재시작해 주세요.');
            if (!Array.isArray(result.models)) throw new Error('모델 목록을 읽지 못했습니다.');
            availableModels = result.models;
            model.replaceChildren(new Option(`${label} 기본값`, ''),
                ...result.models.map(item => new Option(item.name, item.id)));
            if (result.models.some(item => item.id === saved)) model.value = saved;
            const warning = result.warning || (saved && !model.value
                ? `저장한 모델(${saved})이 목록에 없어 ${label} 기본값이 선택됐습니다.`
                : !result.models.length ? `선택할 모델이 없어 ${label} 기본값을 사용합니다.` : '');
            modelStatus.textContent = warning;
            modelStatus.hidden = !warning;
            loadedEngine = currentEngine;
            updateReasoning();
        } catch (error) {
            if (token !== modelRequest || engine.value !== currentEngine) return;
            modelStatus.textContent = `${label} 모델 목록을 가져오지 못했습니다. ${error.message}`;
        } finally {
            if (token === modelRequest) {
                loadingModels = false;
                refreshButtons();
            }
        }
    }

    async function askDraft(context, prompt, maxTokens = draftResponseLength) {
        const response = draftProfile.value
            ? (await context.ConnectionManagerRequestService.sendRequest(draftProfile.value, [
                { role: 'user', content: prompt },
            ], maxTokens, { extractData: true, includePreset: true, stream: false }))?.content
            : await context.generateRaw({ prompt, api: context.mainApi, trimNames: false, responseLength: maxTokens });
        const text = typeof response === 'string' ? response.trim() : '';
        if (!text) throw new Error('프롬프트 작성 모델이 빈 응답을 반환했습니다.');
        return text;
    }

    function clearSelection() {
        selectedExcerpt = '';
        selectionRange = undefined;
        selectedSource.value = '';
        selectedPanel.hidden = true;
        resetSelection.hidden = true;
        selectionPanel.hidden = true;
    }

    scene.onchange = clearSelection;
    resetSelection.onclick = clearSelection;
    closeSelection.onclick = () => {
        selectionPanel.hidden = true;
    };
    refine.onclick = () => {
        if (!selectionPanel.hidden) {
            selectionPanel.hidden = true;
            return;
        }
        const message = messages[Number(scene.value)];
        const rendered = document.querySelector(`#chat .mes[mesid="${messageIds.get(message)}"] .mes_text`);
        messageVariants = getMessageVariants(message, rendered?.innerText ?? '');
        selectionVariant.replaceChildren(
            ...messageVariants.candidates.map((candidate, index) => new Option(candidate.label, String(index))),
            new Option('원문', 'source'),
            new Option('번역문 직접 붙여넣기', 'paste'),
        );
        setSelectionText();
        selectionRange = undefined;
        selectionPanel.hidden = false;
        selectionText.focus();
    };
    function setSelectionText() {
        const candidate = messageVariants.candidates[Number(selectionVariant.value)];
        const text = selectionVariant.value === 'source' ? messageVariants.source : candidate?.text ?? '';
        selectionTexts = { source: messageVariants.source, display: text, sourceMap: candidate?.sourceMap };
        selectionText.value = text;
        selectionText.readOnly = selectionVariant.value !== 'paste';
        selectionRange = undefined;
    }
    selectionVariant.onchange = setSelectionText;
    selectionText.oninput = () => {
        selectionTexts.display = selectionText.value;
        selectionTexts.sourceMap = undefined;
        selectionRange = undefined;
    };
    selectionText.addEventListener('select', () => {
        selectionRange = { start: selectionText.selectionStart, end: selectionText.selectionEnd };
    });
    applySelection.onclick = () => run('선택한 장면의 원문을 확인하고 있습니다…', async () => {
        const texts = selectionTexts;
        const { start, end } = selectionRange ?? { start: selectionText.selectionStart, end: selectionText.selectionEnd };
        if (end <= start) throw new Error('이미지로 만들 부분을 먼저 선택해 주세요.');
        const source = getMappedSelection(texts, start, end)
            || readAlignedSelection(await askDraft(SillyTavern.getContext(), buildAlignmentPrompt(texts, start, end)), texts.source);
        selectedExcerpt = source;
        selectedSource.value = source;
        selectedPanel.hidden = false;
        resetSelection.hidden = false;
        selectionPanel.hidden = true;
        return '선택한 원문을 확인한 뒤 이미지 프롬프트 받기를 누르세요.';
    });

    async function run(label, action) {
        if (busy) return;
        busy = true;
        dialog.dataset.busy = 'true';
        status.dataset.error = 'false';
        status.textContent = label;
        refreshButtons();
        try {
            status.textContent = await action();
        } catch (error) {
            status.dataset.error = 'true';
            status.textContent = error.message || '요청에 실패했습니다.';
        } finally {
            busy = false;
            dialog.dataset.busy = 'false';
            refreshButtons();
        }
    }

    draft.onclick = () => run('이미지 프롬프트를 작성하고 있습니다…', async () => {
        const context = SillyTavern.getContext();
        const selectedIndex = Number(scene.value);
        const materials = await getCharacterMaterials(context);
        if (SillyTavern.getContext().chat !== context.chat) throw new Error('채팅이 변경되었습니다. 창을 다시 열어 주세요.');
        const sceneLore = await getSceneLore(context, messages, selectedIndex);
        const prompt = buildPrompt(materials, messages, selectedIndex, imageStyle.value, sceneLore, selectedExcerpt);
        english.value = await askDraft(context, prompt);
        korean.value = '';
        translationEnglish = '';
        translationKorean = '';
        return '영어 프롬프트를 작성했습니다.';
    });

    translate.onclick = () => run('번역하고 있습니다…', async () => {
        const { ConnectionManagerRequestService } = SillyTavern.getContext();
        const result = await ConnectionManagerRequestService.sendRequest(profile.value, [
            { role: 'system', content: 'Translate the image-generation prompt into natural Korean. Preserve the visual details, pose, composition, and names. Return only the translation.' },
            { role: 'user', content: english.value },
        ], 2000, { extractData: true, includePreset: true, stream: false });
        const translation = result?.content?.trim();
        if (!translation) throw new Error('번역 모델이 빈 응답을 반환했습니다.');
        korean.value = translation;
        translationEnglish = english.value;
        translationKorean = translation;
        return '번역했습니다. 아래 텍스트를 직접 수정할 수 있습니다.';
    });

    rewrite.onclick = () => run('수정한 한국어를 영어 프롬프트에 반영하고 있습니다…', async () => {
        const context = SillyTavern.getContext();
        const hasBaseline = translationEnglish === english.value && translationKorean;
        const instruction = hasBaseline
            ? 'Update CURRENT ENGLISH to reflect the edits between ORIGINAL KOREAN and EDITED KOREAN. Keep English wording for unchanged details. Preserve every edit, name, visual detail, and chosen style. Return only the complete updated English image prompt.'
            : 'Translate EDITED KOREAN faithfully into a complete English image-generation prompt. Use CURRENT ENGLISH as a reference for names and style, while applying the edited Korean content. Return only the English prompt.';
        const result = await context.ConnectionManagerRequestService.sendRequest(profile.value, [
            { role: 'system', content: instruction },
            { role: 'user', content: JSON.stringify({ currentEnglish: english.value, originalKorean: hasBaseline ? translationKorean : undefined, editedKorean: korean.value }) },
        ], draftResponseLength, { extractData: true, includePreset: true, stream: false });
        const text = result?.content?.trim();
        if (!text) throw new Error('번역 모델이 빈 응답을 반환했습니다.');
        english.value = text;
        translationEnglish = text;
        translationKorean = korean.value;
        return '한국어 수정 내용을 영어 프롬프트에 반영했습니다.';
    });

    generate.onclick = () => run(`${engineLabel()}에서 이미지를 생성하고 있습니다…`, async () => {
        if (!imageJob) imageJob = (await request('/jobs', { engine: engine.value, prompt: english.value, references: await references.selected(), model: model.value || undefined, effort: reasoning.value || undefined })).id;
        for (;;) {
            let result;
            try {
                result = await request(`/jobs/${imageJob}`);
            } catch (error) {
                if (error.status === 404 || error.status === 403) {
                    imageJob = undefined;
                    throw error;
                }
                throw new Error(`${error.message} 이미지 생성 버튼을 다시 누르면 기존 작업 상태를 확인합니다.`);
            }
            if (result.state === 'failed') {
                imageJob = undefined;
                throw new Error(result.error);
            }
            if (result.state === 'complete') {
                const url = `${pluginUrl}/jobs/${imageJob}/image`;
                preview.querySelector('img').src = url;
                preview.querySelector('[data-image-link]').href = url;
                preview.querySelector('[data-path]').textContent = result.path;
                preview.hidden = false;
                preview.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                imageJob = undefined;
                return '이미지를 생성했습니다.';
            }
            await new Promise(resolve => setTimeout(resolve, 1500));
        }
    });

    english.oninput = refreshButtons;
    korean.oninput = refreshButtons;
    function saveSetting(name, value) {
        const context = SillyTavern.getContext();
        context.extensionSettings[settingsKey] ??= {};
        context.extensionSettings[settingsKey][name] = value;
        context.saveSettingsDebounced();
    }

    draftProfile.onchange = () => saveSetting('draftProfile', draftProfile.value);
    imageStyle.onchange = () => {
        syncStyleButtons();
        saveSetting('imageStyle', imageStyle.value);
    };
    profile.onchange = () => {
        saveSetting('translationProfile', profile.value);
        refreshButtons();
    };
    engine.onchange = () => {
        saveSetting('engine', engine.value);
        loadedEngine = undefined;
        void loadModels(true);
    };
    model.onchange = () => {
        saveSetting(savedModelKey(), model.value);
        updateReasoning();
        if (loadedEngine === engine.value) modelStatus.hidden = true;
    };
    reasoning.onchange = () => {
        const settings = SillyTavern.getContext().extensionSettings?.[settingsKey];
        const key = engine.value === 'codex' ? 'reasoningByModel' : 'antigravityReasoningByModel';
        saveSetting(key, { ...settings?.[key], [model.value]: reasoning.value });
    };
    dialog.querySelectorAll('[data-close]').forEach(button => {
        button.onclick = () => dialog.close();
    });

    return {
        open() {
            if (dialog.open) return;
            if (!busy && !imageJob) {
                const context = SillyTavern.getContext();
                let profiles = [];
                try {
                    profiles = context.ConnectionManagerRequestService?.getSupportedProfiles() ?? [];
                } catch {
                    // The optional built-in Connection Profiles extension may be disabled.
                }
                const settings = context.extensionSettings?.[settingsKey];
                engine.value = settings?.engine === 'antigravity' ? 'antigravity' : 'codex';
                imageStyle.value = Object.hasOwn(imageStyles, settings?.imageStyle) ? settings.imageStyle : defaultImageStyle;
                syncStyleButtons();
                for (const [select, label, saved] of [
                    [draftProfile, '현재 RP 모델', settings?.draftProfile],
                    [profile, profiles.length ? '번역 프로필 선택' : '사용 가능한 연결 프로필 없음', settings?.translationProfile],
                ]) {
                    select.replaceChildren(new Option(label, ''), ...profiles.map(item => new Option(item.name, item.id)));
                    select.value = profiles.some(item => item.id === saved) ? saved : '';
                }
                const key = JSON.stringify([context.characterId, context.groupId, context.chatId]);
                if (key !== chatKey) {
                    english.value = '';
                    korean.value = '';
                    translationEnglish = '';
                    translationKorean = '';
                    status.textContent = '';
                    preview.hidden = true;
                    chatKey = key;
                }
                clearSelection();
                messages = (context.chat ?? []).filter((message, index) => {
                    messageIds.set(message, index);
                    return !message.is_system && typeof message.mes === 'string' && message.mes.trim();
                });
                scene.replaceChildren(...messages.map((message, index) => new Option(
                    `${message.name || '메시지'} · ${message.mes.replace(/\s+/g, ' ').trim().slice(0, 90)}`, index,
                )).reverse());
                if (!messages.length) scene.add(new Option('선택할 메시지가 없습니다', ''));
            }
            refreshButtons();
            updateReasoning();
            dialog.showModal();
            if (!busy && !imageJob) void references.open();
            void loadModels();
        },
    };
}

function mountMenu() {
    const menu = document.querySelector('#extensionsMenu');
    if (!menu || document.getElementById(menuId)) return Boolean(menu);
    const button = document.createElement('button');
    button.type = 'button';
    button.id = menuId;
    button.className = 'list-group-item flex-container flexGap5';
    button.innerHTML = '<span class="fa-solid fa-image" aria-hidden="true"></span><span>이미지 생성 (CLI)</span>';
    button.addEventListener('click', openDialog);
    menu.append(button);
    return true;
}

export function init() {
    if (mountMenu()) return;
    const observer = new MutationObserver(() => {
        if (mountMenu()) observer.disconnect();
    });
    observer.observe(document.body, { childList: true, subtree: true });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
else init();
