const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');

class Element {
    constructor(tagName = 'div') {
        this.tagName = tagName;
        this.children = [];
        this._textContent = '';
        this.hidden = false;
        this.className = '';
        this.id = '';
        this.type = '';
        this.disabled = false;
        this.parentElement = null;
        this.attributes = {};
        this.listeners = {};
    }
    set innerHTML(_) { throw new Error('Unsafe HTML rendering'); }
    get textContent() { return this._textContent + this.children.map((child) => child.textContent).join(''); }
    set textContent(text) { this._textContent = text; this.children = []; }
    appendChild(child) {
        if (child.parentElement) {
            child.parentElement.children = child.parentElement.children.filter((item) => item !== child);
        }
        child.parentElement = this;
        this.children.push(child);
        return child;
    }
    insertBefore(child, reference) {
        if (child.parentElement) {
            child.parentElement.children = child.parentElement.children.filter((item) => item !== child);
        }
        child.parentElement = this;
        const index = reference ? this.children.indexOf(reference) : -1;
        if (index < 0) this.children.push(child);
        else this.children.splice(index, 0, child);
        return child;
    }
    replaceChildren(...children) {
        this.children = [];
        for (const child of children) this.appendChild(child);
    }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    getAttribute(name) {
        return Object.prototype.hasOwnProperty.call(this.attributes, name) ? this.attributes[name] : null;
    }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    dispatchEvent(event) {
        if (!event.target) event.target = this;
        let node = this;
        while (node) {
            event.currentTarget = node;
            for (const fn of [...(node.listeners[event.type] || [])]) fn.call(node, event);
            if (!event.bubbles) break;
            node = node.parentElement;
        }
        return true;
    }
}

class WindowStub {
    constructor(width) {
        this.innerWidth = width;
        this.listeners = {};
    }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    dispatchEvent(event) {
        for (const fn of this.listeners[event.type] || []) fn(event);
    }
}

function load(fetch, options = {}) {
    const list = new Element();
    const status = new Element('p');
    const section = new Element('section');
    section.appendChild(status);
    section.appendChild(list);
    const requests = [];
    const windowStub = new WindowStub(options.width ?? 1280);
    const script = path.join(root, 'quotes.js');
    assert.ok(fs.existsSync(script), 'quotes.js renderer must exist');
    const result = vm.runInNewContext(fs.readFileSync(script, 'utf8'), {
        document: {
            getElementById: (id) => ({ 'quotes-list': list, 'quotes-status': status })[id],
            createElement: (tag) => new Element(tag),
        },
        window: windowStub,
        fetch: (...args) => { requests.push(args); return fetch(...args); },
    });
    return { list, status, requests, result, window: windowStub };
}
const response = (data) => Promise.resolve({ ok: true, json: async () => data });

test('page wires the final numbered quotes section and deferred renderer', () => {
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    assert.match(html, /href="#quotes"><span class="nav-number">05<\/span> Quotes<\/a>/);
    assert.match(html, /<section id="quotes" class="section"[\s\S]*id="quotes-list"[\s\S]*<\/section>\s*<\/main>\s*<footer/);
    assert.match(html, /id="quotes-status" role="status"/);
    assert.match(html, /<script src="quotes.js" defer><\/script>/);
});

test('side projects sits between current role and quotes, linking to the financials app', () => {
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    assert.match(html, /href="#projects"><span class="nav-number">04<\/span> Side Projects<\/a>/);
    const current = html.indexOf('<section id="current"');
    const projects = html.indexOf('<section id="projects"');
    const quotes = html.indexOf('<section id="quotes"');
    assert.ok(current < projects && projects < quotes, 'expected Current Role, then Side Projects, then Quotes');
    assert.match(html, /<span class="section-number">04 \/\/<\/span> SIDE PROJECTS/);
    assert.match(html, /<span class="section-number">05 \/\/<\/span> QUOTES/);
    assert.match(html, /<article class="project-card">[\s\S]*href="https:\/\/financials\.zachfirestone\.com"/);
});

test('quote styling preserves whitespace and wraps long content; mobile nav has a second row', () => {
    const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
    assert.match(css, /\.quote-text\s*\{[^}]*white-space:\s*pre-wrap;/);
    assert.match(css, /\.quote-card\s*\{[^}]*overflow-wrap:\s*anywhere;/);
    assert.match(css, /\.quote-attribution\s*\{[^}]*margin-top:\s*[^;]+;[^}]*color:\s*var\(--text-secondary\);/);
    assert.match(css, /\.quote-card\[hidden\]\s*\{[^}]*display:\s*none\s*!important;/);
    assert.match(css, /\.quotes-nav:focus-visible\s*\{/);
    assert.match(css, /\.quotes-nav:disabled\s*\{/);
    assert.match(css, /\.quotes-carousel\s*\{[^}]*"prev position next"\s*"list list list"/);
    assert.match(css, /@media \(max-width: 768px\)[\s\S]*\.quotes-carousel\s*\{[^}]*"list list list list"/);
    assert.match(css, /@media \(max-width: 480px\)[\s\S]*\.nav\s*\{[^}]*flex-direction:\s*column;/);
});

const gratefulDeadQuote = "Sometimes the light's all shinin' on me\nOther times I can barely see\nLately it occurs to me\nWhat a long, strange trip it's been";

test('source keeps the original quote and adds the attributed Grateful Dead quote', () => {
    const file = path.join(root, 'quotes.json');
    assert.ok(fs.existsSync(file), 'quotes.json source must exist');
    const quotes = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.deepEqual(quotes[0], { text: 'Today is the tomorrow I was so worried about yesterday.' });
    assert.ok(quotes.some((quote) => quote.text === gratefulDeadQuote && quote.attribution === 'Grateful Dead'));
});

test('every quote in the source is valid and unique', () => {
    const quotes = JSON.parse(fs.readFileSync(path.join(root, 'quotes.json'), 'utf8'));
    for (const quote of quotes) {
        assert.equal(typeof quote.text, 'string');
        assert.ok(quote.text.trim().length > 0);
        assert.deepEqual(Object.keys(quote).filter((key) => key !== 'text' && key !== 'attribution'), []);
        if ('attribution' in quote) assert.ok(typeof quote.attribution === 'string' && quote.attribution.trim());
    }
    assert.equal(new Set(quotes.map((quote) => quote.text)).size, quotes.length, 'no duplicate quotes');
});

test('loads and renders a quote from the JSON source', async () => {
    const view = load(() => response([{ text: 'A quote.' }]));
    await view.result;
    assert.equal(view.requests[0][0], 'quotes.json');
    assert.equal(view.list.children.length, 1);
    assert.equal(view.list.children[0].tagName, 'blockquote');
    assert.equal(view.list.children[0].textContent, 'A quote.');
    assert.equal(view.status.hidden, true);
});

test('shows a loading message while the request is pending', async () => {
    let finish;
    const view = load(() => new Promise((resolve) => { finish = resolve; }));
    assert.equal(view.status.textContent, 'Loading quotes…');
    assert.equal(view.status.hidden, false);
    finish({ ok: true, json: async () => [] });
    await view.result;
});

test('renders multiple quotes in order, preserving newlines and hostile text literally', async () => {
    const texts = ['First\nline\n\nNew paragraph.  ', '<img src=x onerror=alert(1)> & <script>alert(1)</script>', 'x'.repeat(2000)];
    const view = load(() => response(texts.map((text) => ({ text }))));
    await view.result;
    assert.deepEqual(view.list.children.map((card) => card.textContent), texts);
    assert.ok(view.list.children.every((card) => card.children.length === 1 && card.children[0].className === 'quote-text' && card.children[0].children.length === 0));
});

test('renders multiline quote and literal attribution in separate styled elements', async () => {
    const attribution = '<img src=x onerror=alert(1)> & Grateful Dead';
    const view = load(() => response([{ text: gratefulDeadQuote, attribution }]));
    await view.result;
    const card = view.list.children[0];
    assert.equal(card.children.length, 2);
    assert.equal(card.children[0].className, 'quote-text');
    assert.equal(card.children[0].textContent, gratefulDeadQuote);
    assert.equal(card.children[1].className, 'quote-attribution');
    assert.equal(card.children[1].textContent, attribution);
    assert.equal(card.children[1].children.length, 0);
    assert.equal(view.status.hidden, true);
});

test('omits the attribution element when missing, empty, or whitespace-only', async () => {
    const quotes = [{ text: 'Missing' }, { text: 'Empty', attribution: '' }, { text: 'Blank', attribution: ' \n\t ' }];
    const view = load(() => response(quotes));
    await view.result;
    assert.equal(view.list.children.length, 3);
    assert.ok(view.list.children.every((card) => card.children.length === 1 && card.children[0].className === 'quote-text'));
    assert.equal(view.status.hidden, true);
});

for (const attribution of [null, 42, false, {}, []]) {
    test(`rejects non-string attribution without a partial list: ${JSON.stringify(attribution)}`, async () => {
        const view = load(() => response([{ text: 'Valid' }, { text: 'Invalid', attribution }]));
        await view.result;
        assert.equal(view.status.textContent, 'Quotes are unavailable right now. Please try again later.');
        assert.equal(view.status.hidden, false);
        assert.equal(view.list.children.length, 0);
    });
}

test('shows an empty state for an empty array', async () => {
    const view = load(() => response([]));
    await view.result;
    assert.equal(view.status.textContent, 'No quotes yet.');
    assert.equal(view.status.hidden, false);
    assert.equal(view.list.children.length, 0);
});

for (const data of [null, {}, 'quote', [null], [{}], [{ text: 42 }], [{ text: '  \n' }], [{ text: 'Valid' }, { text: false }]]) {
    test(`rejects invalid quote data: ${JSON.stringify(data)}`, async () => {
        const view = load(() => response(data));
        await view.result;
        assert.equal(view.status.textContent, 'Quotes are unavailable right now. Please try again later.');
        assert.equal(view.status.hidden, false);
        assert.equal(view.list.children.length, 0);
    });
}

for (const [name, fetch] of [
    ['network failure', async () => { throw new Error('offline'); }],
    ['HTTP failure', async () => ({ ok: false, json: async () => [{ text: 'Not a successful response' }] })],
    ['malformed JSON', async () => ({ ok: true, json: async () => { throw new SyntaxError('Bad JSON'); } })],
]) {
    test(`handles ${name} gracefully`, async () => {
        const view = load(fetch);
        await view.result;
        assert.equal(view.status.textContent, 'Quotes are unavailable right now. Please try again later.');
        assert.equal(view.status.hidden, false);
        assert.equal(view.list.children.length, 0);
    });
}

function readQuoteLayout() {
    const source = fs.readFileSync(path.join(root, 'quotes.js'), 'utf8');
    const block = (name) => {
        const found = source.match(new RegExp(`const ${name} = \\{([\\s\\S]*?)\\};`, 'g'));
        assert.equal(found.length, 1, `${name} should be defined once`);
        return found[0];
    };
    const visible = block('QUOTES_VISIBLE');
    const breaks = block('QUOTE_LAYOUT_BREAKPOINTS');
    const num = (text, key) => {
        const match = text.match(new RegExp(`${key}:\\s*(\\d+)`));
        assert.ok(match, `${key} missing`);
        return Number(match[1]);
    };
    return {
        desktop: num(visible, 'desktop'),
        tablet: num(visible, 'tablet'),
        mobile: num(visible, 'mobile'),
        tabletWidth: num(breaks, 'tablet'),
        mobileWidth: num(breaks, 'mobile'),
    };
}

function carouselOf(list) {
    const carousel = list.parentElement;
    assert.equal(carousel.className, 'quotes-carousel');
    const find = (className) => carousel.children.find((child) => child.className === className);
    const prev = find('quotes-nav quotes-nav-prev');
    const next = find('quotes-nav quotes-nav-next');
    const position = find('quotes-position');
    assert.ok(prev && next && position);
    return { carousel, prev, next, position };
}

function visibleTexts(list) {
    return list.children.filter((card) => !card.hidden).map((card) => card.textContent);
}

function click(element) {
    element.dispatchEvent({ type: 'click', bubbles: true, preventDefault() {} });
}

function pressKey(element, key, extras = {}) {
    let prevented = false;
    element.dispatchEvent({
        type: 'keydown',
        key,
        bubbles: true,
        altKey: false,
        metaKey: false,
        ctrlKey: false,
        ...extras,
        preventDefault() { prevented = true; },
    });
    return prevented;
}

test('page size lives in one config and gets smaller on narrow screens', () => {
    const layout = readQuoteLayout();
    assert.equal(layout.desktop, 5);
    assert.equal(layout.tablet, 2);
    assert.equal(layout.mobile, 1);
    assert.ok(layout.mobileWidth < layout.tabletWidth);
    const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
    assert.match(readme, /QUOTES_VISIBLE/);
});

test('shows one desktop page, labels the controls, and wraps at both ends', async () => {
    const layout = readQuoteLayout();
    const total = layout.desktop * 2 + 1;
    const quotes = Array.from({ length: total }, (_, index) => ({ text: `Quote ${index}` }));
    const view = load(() => response(quotes), { width: layout.tabletWidth + 40 });
    await view.result;
    const { carousel, prev, next, position } = carouselOf(view.list);

    assert.equal(carousel.getAttribute('role'), 'region');
    assert.equal(carousel.getAttribute('aria-roledescription'), 'carousel');
    assert.equal(carousel.getAttribute('aria-label'), 'Quotes');
    assert.equal(prev.type, 'button');
    assert.equal(next.type, 'button');
    assert.equal(prev.getAttribute('aria-label'), 'Previous quotes');
    assert.equal(next.getAttribute('aria-label'), 'Next quotes');
    assert.equal(prev.getAttribute('aria-controls'), 'quotes-list');
    assert.equal(next.getAttribute('aria-controls'), 'quotes-list');
    assert.equal(prev.children[0].getAttribute('aria-hidden'), 'true');
    assert.equal(prev.getAttribute('aria-disabled'), 'false');
    assert.equal(next.getAttribute('aria-disabled'), 'false');
    assert.equal(prev.disabled, false);
    assert.equal(next.disabled, false);
    assert.equal(position.getAttribute('role'), 'status');
    assert.equal(position.getAttribute('aria-live'), 'polite');
    assert.equal(position.getAttribute('aria-atomic'), 'true');
    assert.equal(position.textContent, `Showing quotes 1\u2013${layout.desktop} of ${total}`);
    assert.deepEqual(view.list.children.map((card) => card.textContent), quotes.map((quote) => quote.text));
    assert.deepEqual(visibleTexts(view.list), quotes.slice(0, layout.desktop).map((quote) => quote.text));

    click(next);
    assert.deepEqual(visibleTexts(view.list), quotes.slice(layout.desktop, layout.desktop * 2).map((quote) => quote.text));
    assert.equal(position.textContent, `Showing quotes ${layout.desktop + 1}\u2013${layout.desktop * 2} of ${total}`);
    assert.equal(next.disabled, false);

    click(next);
    assert.deepEqual(visibleTexts(view.list), quotes.slice(layout.desktop * 2).map((quote) => quote.text));
    assert.equal(position.textContent, `Showing quote ${total} of ${total}`);
    assert.equal(next.getAttribute('aria-disabled'), 'false');

    click(next);
    assert.deepEqual(visibleTexts(view.list), quotes.slice(0, layout.desktop).map((quote) => quote.text));

    click(prev);
    assert.deepEqual(visibleTexts(view.list), quotes.slice(layout.desktop * 2).map((quote) => quote.text));
    assert.equal(prev.getAttribute('aria-disabled'), 'false');
});

test('arrow keys move between quote pages when a control is focused', async () => {
    const layout = readQuoteLayout();
    const total = layout.desktop * 2 + 1;
    const quotes = Array.from({ length: total }, (_, index) => ({ text: `Keyed ${index}` }));
    const view = load(() => response(quotes), { width: layout.tabletWidth + 40 });
    await view.result;
    const { prev, next } = carouselOf(view.list);

    assert.equal(pressKey(next, 'ArrowRight'), true);
    assert.deepEqual(visibleTexts(view.list), quotes.slice(layout.desktop, layout.desktop * 2).map((quote) => quote.text));

    assert.equal(pressKey(prev, 'ArrowLeft'), true);
    assert.deepEqual(visibleTexts(view.list), quotes.slice(0, layout.desktop).map((quote) => quote.text));

    assert.equal(pressKey(prev, 'ArrowLeft'), true);
    assert.deepEqual(visibleTexts(view.list), quotes.slice(layout.desktop * 2).map((quote) => quote.text));

    assert.equal(pressKey(next, 'ArrowRight', { ctrlKey: true }), false);
    assert.deepEqual(visibleTexts(view.list), quotes.slice(layout.desktop * 2).map((quote) => quote.text));

    assert.equal(pressKey(next, 'Enter'), false);
    assert.deepEqual(visibleTexts(view.list), quotes.slice(layout.desktop * 2).map((quote) => quote.text));
});

test('narrow viewports show fewer quotes and resize keeps the current quote in view', async () => {
    const layout = readQuoteLayout();
    const total = layout.desktop + layout.tablet;
    const quotes = Array.from({ length: total }, (_, index) => ({ text: `Width ${index}` }));
    const view = load(() => response(quotes), { width: layout.mobileWidth });
    await view.result;
    assert.deepEqual(visibleTexts(view.list), quotes.slice(0, layout.mobile).map((quote) => quote.text));

    click(carouselOf(view.list).next);
    assert.deepEqual(visibleTexts(view.list), quotes.slice(layout.mobile, layout.mobile * 2).map((quote) => quote.text));

    view.window.innerWidth = layout.tabletWidth;
    view.window.dispatchEvent({ type: 'resize' });
    assert.deepEqual(visibleTexts(view.list), quotes.slice(layout.mobile, layout.mobile + layout.tablet).map((quote) => quote.text));

    view.window.innerWidth = layout.tabletWidth + 1;
    view.window.dispatchEvent({ type: 'resize' });
    assert.deepEqual(visibleTexts(view.list), quotes.slice(layout.mobile, layout.mobile + layout.desktop).map((quote) => quote.text));
});

test('resizing until every quote fits shows them all and disables the controls', async () => {
    const layout = readQuoteLayout();
    const quotes = Array.from({ length: layout.tablet }, (_, index) => ({ text: `Fit ${index}` }));
    const view = load(() => response(quotes), { width: layout.mobileWidth });
    await view.result;
    click(carouselOf(view.list).next);
    assert.deepEqual(visibleTexts(view.list), [quotes[layout.mobile].text]);

    view.window.innerWidth = layout.tabletWidth + 1;
    view.window.dispatchEvent({ type: 'resize' });
    const { prev, next, position } = carouselOf(view.list);
    assert.deepEqual(visibleTexts(view.list), quotes.map((quote) => quote.text));
    assert.equal(prev.disabled, true);
    assert.equal(next.disabled, true);
    assert.equal(prev.getAttribute('aria-disabled'), 'true');
    assert.equal(next.getAttribute('aria-disabled'), 'true');
    assert.equal(position.textContent, `Showing all ${quotes.length} quotes`);
    click(next);
    assert.deepEqual(visibleTexts(view.list), quotes.map((quote) => quote.text));
});

test('disables both controls when every quote already fits on the page', async () => {
    const layout = readQuoteLayout();
    const quotes = [{ text: 'Only quote' }];
    const view = load(() => response(quotes), { width: layout.mobileWidth });
    await view.result;
    const { prev, next, position } = carouselOf(view.list);
    assert.equal(prev.disabled, true);
    assert.equal(next.disabled, true);
    assert.equal(prev.getAttribute('aria-disabled'), 'true');
    assert.equal(next.getAttribute('aria-disabled'), 'true');
    assert.equal(position.textContent, 'Showing 1 quote');
    assert.deepEqual(visibleTexts(view.list), ['Only quote']);
    pressKey(next, 'ArrowRight');
    click(prev);
    assert.deepEqual(visibleTexts(view.list), ['Only quote']);
});
