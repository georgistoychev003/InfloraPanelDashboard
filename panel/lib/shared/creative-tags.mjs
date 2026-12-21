export const TAXONOMY = {
    angle: {
        label: 'Angle',
        help: 'The ONE belief the ad sells, the frame the whole story hangs on. Pick the primary one.',
        values: {
            'doctor-stories': 'A doctor or gynaecologist is central: explains or draws the mechanism, missed it, gave only lube or a brochure, men get prescriptions and women do not',
            'customer-voice': 'A customer testimonial, review, quote or "what happened to me after" frame carries the ad (incl. surprise side-effects, "my mistake", "I asked for proof", "I bought it to return it")',
            'not-your-age': 'Dryness is not just age and keeps coming back: thin, dry tissue after 40, stopped and it came back, "not permanent", root cause',
            'lube-makes-it-worse': 'Lube or creams sit on top, do not fix it or dry you out more; the moisture has to come from inside',
            'foreign-secret': 'Women somewhere else know a secret and do not use hormones: another country (Greek, Amish, Chinese, Japanese) or a village grandmother\'s folk remedy',
            'relationship-loss': 'The marriage or partner is the core: he left, nearly left, faked a period, pillow between us, intimacy gone',
            'desire-libido': 'Desire, sensitivity or pleasure is gone and comes back',
            'odor-freshness': 'Smell, discharge, freshness, washing does not help',
            'hormone-free': 'Hormones or estrogen are not the answer; a hormone-free way',
            'mechanism-science': 'The science leads: molecule, three levels, strains, collagen, hyaluronic acid, gut vs intimate flora',
            'offer-price': 'The deal leads: discount, loophole, 3 jars, price per day, cash on delivery',
            'objection-proof': 'Answers doubt in the brand\'s or an editorial voice, not a customer story: refund rate, "does it work?", how we prove it',
            'cystitis-uti': 'Burning, infections, cystitis, antibiotics that stopped working',
            iron: 'Iron product test (not the probiotic)',
            other: 'None of the above',
        },
    },
    hook_type: {
        label: 'Hook',
        help: 'How the first line opens.',
        values: {
            warning: 'ВНИМАНИЕ / ⚠️ opener addressing a group',
            quote: 'Opens on a quoted line someone said',
            confession: 'First-person admission ("I lied about...", "I made a big mistake")',
            story: 'Drops into a scene or a life story',
            question: 'Opens with a question',
            callout: 'Calls out the reader ("If you are over 45 and...")',
            stat: 'A number or statistic leads',
            'myth-bust': 'Contradicts what she believes',
            'us-vs-them': 'Contrast between groups (men get pills, women get lube; Greek women vs us)',
            'before-after': 'Then vs now',
            curiosity: 'A teaser that withholds the answer',
            offer: 'The deal is the first line',
            other: 'Anything else',
        },
    },
    visual_type: {
        label: 'Visual',
        help: 'What the image (or a video\'s cover frame) shows. Judge the picture, not the text.',
        values: {
            'failed-product-photo': 'Phone photo of the remedy that failed (lube, cream, estrogen tube, pharmacy box, coconut oil)',
            'our-jar': 'Our jar or capsules are the subject',
            'doctor-scene': 'Doctor, exam room, a drawing or whiteboard by a doctor',
            'diagram-chart': 'Diagram, infographic, chart, comparison table, designed text graphic',
            'bw-cinematic': 'Black-and-white or moody cinematic still (hands, bed, symbolic object)',
            'woman-portrait': 'A woman as the subject (sad, thinking, sitting), not a selfie',
            'selfie-ugc': 'Amateur selfie or phone snapshot of a person, "after" joy',
            'couple-objects': 'Relationship told through objects or a couple at a distance (rings, pillow, wedding photo, bed)',
            'concept-object': 'A metaphor object or surreal concept (desert, dried fruit, peach, onion, cake)',
            screenshot: 'Screenshot of a message, comment, review, notes app or article',
            illustration: 'Static drawing, comic, cartoon or storybook illustration (not a video)',
            'talking-head': 'Video: a person talking to camera',
            animated: 'Video: animation or cartoon',
            'text-video': 'Video: text over footage, scrolling text, slideshow',
            other: 'Anything else',
        },
    },
    narrator: {
        label: 'Narrator',
        help: 'Whose voice tells the ad.',
        values: {
            'woman-first-person': 'A woman telling her own story (I, me)',
            'friend-or-sister': 'A woman telling a friend\'s, sister\'s or mother\'s story, or "between us women"',
            'partner': 'The husband or partner speaks',
            doctor: 'A doctor speaks',
            brand: 'The brand speaks (we, Inflora)',
            editorial: 'Third-person article or explainer voice',
            other: 'Anything else',
        },
    },
};
export const FREE_FIELDS = {
    message: 'The specific message in 2-5 words, lowercase-hyphenated, reused across ads that say the same thing (e.g. three-droughts, lube-sits-on-top, men-get-pills-women-get-lube, stopped-and-it-came-back, greek-women-no-hormones)',
    visual_note: 'One short sentence describing the picture, in English (e.g. "estradiol cream tube with cream on a fingertip, granite counter")',
};
export const TAG_FIELDS = ['angle', 'message', 'hook_type', 'visual_type', 'narrator', 'visual_note'];
const slug = (s) => String(s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
export function cleanTags(input = {}) {
    const patch = {}, errors = [];
    for (const k of ['angle', 'hook_type', 'visual_type', 'narrator']) {
        if (input[k] == null || input[k] === '')
            continue;
        const v = String(input[k]).trim();
        if (TAXONOMY[k].values[v])
            patch[k] = v;
        else
            errors.push(`${k} '${v}' is not one of: ${Object.keys(TAXONOMY[k].values).join(', ')}`);
    }
    if (input.message != null && input.message !== '')
        patch.message = slug(input.message);
    if (input.visual_note != null && input.visual_note !== '')
        patch.visual_note = String(input.visual_note).trim().slice(0, 200);
    return { patch, errors };
}
const words = (t) => (String(t || '').match(/\S+/g) || []).length;
export function autoTags(ad = {}) {
    const w = words(ad.primary_text);
    const iron = /iron/i.test(String(ad.campaign_name || '')) || /желяз/i.test(`${ad.name || ''} ${ad.primary_text || ''}`.slice(0, 400));
    return {
        product: iron ? 'iron' : 'probiotic',
        words: w,
        length: w < 80 ? 'short (<80 words)' : w < 250 ? 'medium (80-250)' : w < 600 ? 'long (250-600)' : 'very long (600+)',
        format: ad.format === 'VIDEO' ? 'video' : ad.format === 'SHARE' ? 'image' : String(ad.format || 'unknown').toLowerCase(),
        page: ad.page_name || 'unknown',
    };
}
export const SOURCE_KINDS = {
    swipe: 'Adapted from a competitor ad: source_ad_id = its Ad Library id, source_page = its page',
    own: 'A new version (hook, photo, format) of one of our own ads: own_parent = that ad\'s name',
    original: 'Written from research, no source ad',
};
const parseFamilies = (raw) => { try {
    const j = JSON.parse(raw || '{}');
    return j && typeof j === 'object' ? j : {};
}
catch {
    return {};
} };
export const FAMILIES = parseFamilies(typeof process !== 'undefined' ? process.env.SOURCE_FAMILIES : '');
export const MAIN_FAMILY = Object.keys(FAMILIES)[0] || null;
export const familyLabel = (k) => FAMILIES[k]?.label || k || null;
export const SOURCE_FIELDS = ['source_kind', 'source_ad_id', 'source_page', 'source_family', 'source_days', 'own_parent', 'source_note'];
export function familyOf(page, url) {
    for (const [k, f] of Object.entries(FAMILIES)) {
        if (page && f.pages.some((p) => p.toLowerCase() === String(page).trim().toLowerCase()))
            return k;
        if (url && f.domains.some((d) => String(url).includes(d)))
            return k;
    }
    return null;
}
export const adLibraryId = (v) => { const m = String(v || '').match(/[?&]id=(\d{6,})/) || String(v || '').match(/^\s*(\d{6,})\s*$/); return m ? m[1] : null; };
export function cleanSource(input = {}) {
    const patch = {}, errors = [];
    if (input.source_kind != null && input.source_kind !== '') {
        if (SOURCE_KINDS[input.source_kind])
            patch.source_kind = input.source_kind;
        else
            errors.push(`source_kind '${input.source_kind}' is not one of: ${Object.keys(SOURCE_KINDS).join(', ')}`);
    }
    if (input.source_ad_id != null && input.source_ad_id !== '') {
        const id = adLibraryId(input.source_ad_id);
        if (id)
            patch.source_ad_id = id;
        else
            errors.push(`source_ad_id '${input.source_ad_id}' is not an Ad Library id or link`);
    }
    if (input.source_page)
        patch.source_page = String(input.source_page).trim().slice(0, 80);
    if (input.source_family != null && input.source_family !== '') {
        if (FAMILIES[input.source_family] || input.source_family === 'none')
            patch.source_family = input.source_family === 'none' ? null : input.source_family;
        else
            errors.push(`source_family '${input.source_family}' is not one of: ${Object.keys(FAMILIES).join(', ')}, none`);
    }
    else if (patch.source_page)
        patch.source_family = familyOf(patch.source_page);
    if (input.source_days != null && input.source_days !== '' && Number.isFinite(Number(input.source_days)))
        patch.source_days = Math.round(Number(input.source_days));
    if (input.own_parent)
        patch.own_parent = String(input.own_parent).trim().slice(0, 80);
    if (input.source_note)
        patch.source_note = String(input.source_note).trim().slice(0, 200);
    if (patch.source_ad_id && !patch.source_kind)
        patch.source_kind = 'swipe';
    if (patch.own_parent && !patch.source_kind)
        patch.source_kind = 'own';
    return { patch, errors };
}
export const DIMENSIONS = ['angle', 'message', 'hook_type', 'visual_type', 'narrator', 'format', 'length', 'page', 'source', 'source_root', 'source_page', 'made_by'];
