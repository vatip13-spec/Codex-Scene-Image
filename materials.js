const cardFields = ['description', 'personality', 'scenario'];

function text(value) {
    return typeof value === 'string' ? value : '';
}

function cardText(character, field) {
    return text(character.data?.[field]) || text(character[field]);
}

function memberIndices(context) {
    const group = context.groupId == null ? undefined
        : context.groups?.find(group => String(group.id) === String(context.groupId));
    if (group) {
        return (context.characters ?? []).flatMap((character, index) =>
            group.members?.includes(character.avatar) ? [index] : []);
    }
    return context.characters?.[context.characterId] ? [context.characterId] : [];
}

function resolveMaterials(context, character) {
    const name = text(character?.data?.name) || text(character?.name) || context.name2 || 'Character';
    // Read card source independently of preset markers, template tags, or prompt names.
    // Do not enumerate the card or call getCharacterCardFields: some versions eagerly
    // evaluate example dialogue and greetings, which are not part of this reference.
    const raw = Object.fromEntries(cardFields.map(field => [field, character ? cardText(character, field) : '']));
    raw.scenario = text(context.chatMetadata?.scenario) || raw.scenario;
    raw.persona = text(context.powerUserSettings?.persona_description);
    const cache = new Map();
    const resolving = new Set();
    const macros = {
        user: context.name1 || 'User',
        char: name,
        // Explicitly suppress example and greeting references even inside card fields.
        mesExamples: '', mesExamplesRaw: '', firstMessage: '', charFirstMessage: '', greeting: '',
    };
    for (const field of Object.keys(raw)) macros[field] = () => resolve(field);

    function resolve(field) {
        if (cache.has(field)) return cache.get(field);
        if (resolving.has(field)) return '';
        resolving.add(field);
        try {
            // The legacy positional signature also works on newer SillyTavern versions.
            // Disable implicit card expansion and supply only the allowed reference fields.
            const result = typeof context.substituteParams === 'function'
                ? context.substituteParams(raw[field], context.name1, name, undefined, undefined, false, macros)
                : raw[field].replace(/{{\s*(\w+)\s*}}/g, (match, key) => {
                    const value = macros[key];
                    return typeof value === 'function' ? value() : value ?? match;
                });
            const value = text(result).trim();
            cache.set(field, value);
            return value;
        } finally {
            resolving.delete(field);
        }
    }

    return { name, fields: Object.fromEntries(Object.keys(raw).map(field => [field, resolve(field)])) };
}

export async function getCharacterMaterials(context) {
    const indices = memberIndices(context);
    // Group members may only have a shallow card until explicitly loaded.
    for (const index of indices) {
        if (context.characters[index]?.shallow && typeof context.unshallowCharacter === 'function') {
            await context.unshallowCharacter(index);
        }
        if (context.characters[index]?.shallow) {
            throw new Error('캐릭터 카드 정보를 불러오지 못했습니다. 카드를 연 뒤 다시 시도해 주세요.');
        }
    }
    const references = indices.map(index => resolveMaterials(context, context.characters[index]));
    const materials = references.map(({ name, fields }) => [
        name,
        ...cardFields.filter(field => fields[field]).map(field => `${field.toUpperCase()}\n${fields[field]}`),
    ].join('\n\n'));
    const persona = references[0]?.fields.persona ?? resolveMaterials(context).fields.persona;
    if (persona) materials.push(`${context.name1 || 'User'}\nPERSONA\n${persona}`);
    return materials.join('\n\n');
}
