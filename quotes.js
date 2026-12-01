// How many quotes to show at once. Edit these three numbers to change the page size:
//   desktop — wider than 768px
//   tablet  — 481px through 768px
//   mobile  — 480px and narrower
// Previous and next advance by one full page and wrap around at either end.
const QUOTES_VISIBLE = {
    desktop: 5,
    tablet: 2,
    mobile: 1,
};

// Keep these aligned with the max-width breakpoints in style.css.
const QUOTE_LAYOUT_BREAKPOINTS = {
    tablet: 768,
    mobile: 480,
};

// Independent of the portfolio's scroll and animation behavior.
(async () => {
    const list = document.getElementById('quotes-list');
    const status = document.getElementById('quotes-status');
    status.textContent = 'Loading quotes…';
    status.hidden = false;

    try {
        const response = await fetch('quotes.json');
        if (!response.ok) throw new Error('Could not fetch quotes');
        const quotes = await response.json();
        // Validate everything before rendering so malformed data never leaves a partial list.
        if (!Array.isArray(quotes) || !quotes.every((quote) =>
            quote !== null && typeof quote === 'object' &&
            typeof quote.text === 'string' && quote.text.trim().length > 0 &&
            (!('attribution' in quote) || typeof quote.attribution === 'string')
        )) {
            throw new Error('Invalid quotes data');
        }

        const cards = [];
        for (const quote of quotes) {
            const card = document.createElement('blockquote');
            card.className = 'quote-card';
            const text = document.createElement('p');
            text.className = 'quote-text';
            text.textContent = quote.text;
            card.appendChild(text);
            if (quote.attribution && quote.attribution.trim()) {
                const attribution = document.createElement('p');
                attribution.className = 'quote-attribution';
                attribution.textContent = quote.attribution;
                card.appendChild(attribution);
            }
            list.appendChild(card);
            cards.push(card);
        }
        status.textContent = quotes.length ? '' : 'No quotes yet.';
        status.hidden = quotes.length > 0;
        if (cards.length) mountQuoteCarousel(list, cards);
    } catch {
        list.replaceChildren();
        status.textContent = 'Quotes are unavailable right now. Please try again later.';
        status.hidden = false;
    }
})();

function viewportWidth() {
    if (typeof window !== 'undefined' && Number.isFinite(window.innerWidth)) return window.innerWidth;
    return QUOTE_LAYOUT_BREAKPOINTS.tablet + 1;
}

function quotesPerPage() {
    const width = viewportWidth();
    const choice = width <= QUOTE_LAYOUT_BREAKPOINTS.mobile
        ? QUOTES_VISIBLE.mobile
        : width <= QUOTE_LAYOUT_BREAKPOINTS.tablet
            ? QUOTES_VISIBLE.tablet
            : QUOTES_VISIBLE.desktop;
    const size = Math.floor(Number(choice));
    return Number.isFinite(size) && size > 0 ? size : 1;
}

function quotePositionLabel(start, end, total, size) {
    if (total <= size) {
        return total === 1 ? 'Showing 1 quote' : `Showing all ${total} quotes`;
    }
    if (end - start === 1) return `Showing quote ${start + 1} of ${total}`;
    return `Showing quotes ${start + 1}\u2013${end} of ${total}`;
}

function mountQuoteCarousel(list, cards) {
    const parent = list.parentElement;
    if (!parent || typeof parent.insertBefore !== 'function') return;

    if (!list.id) list.id = 'quotes-list';

    const carousel = document.createElement('div');
    carousel.className = 'quotes-carousel';
    carousel.setAttribute('role', 'region');
    carousel.setAttribute('aria-roledescription', 'carousel');
    carousel.setAttribute('aria-label', 'Quotes');

    const position = document.createElement('p');
    position.className = 'quotes-position';
    position.id = 'quotes-position';
    position.setAttribute('role', 'status');
    position.setAttribute('aria-live', 'polite');
    position.setAttribute('aria-atomic', 'true');

    const prev = createNavButton('prev', 'Previous quotes');
    const next = createNavButton('next', 'Next quotes');

    let start = 0;

    function applyWindow() {
        const total = cards.length;
        const size = quotesPerPage();
        if (total <= size || start >= total || start < 0) start = 0;
        const end = Math.min(start + size, total);
        cards.forEach((card, index) => {
            card.hidden = index < start || index >= end;
        });
        const disabled = total <= size;
        setNavDisabled(prev, disabled);
        setNavDisabled(next, disabled);
        const label = quotePositionLabel(start, end, total, size);
        if (position.textContent !== label) position.textContent = label;
    }

    function move(direction) {
        const total = cards.length;
        const size = quotesPerPage();
        if (total <= size) return;
        if (direction > 0) {
            start += size;
            if (start >= total) start = 0;
        } else if (start === 0) {
            start = Math.floor((total - 1) / size) * size;
        } else {
            start = Math.max(0, start - size);
        }
        applyWindow();
    }

    prev.addEventListener('click', () => move(-1));
    next.addEventListener('click', () => move(1));
    carousel.addEventListener('keydown', (event) => {
        if (event.altKey || event.metaKey || event.ctrlKey) return;
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        move(event.key === 'ArrowRight' ? 1 : -1);
    });

    applyWindow();
    parent.insertBefore(carousel, list);
    carousel.appendChild(prev);
    carousel.appendChild(position);
    carousel.appendChild(next);
    carousel.appendChild(list);

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('resize', applyWindow);
    }
}

function createNavButton(direction, label) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `quotes-nav quotes-nav-${direction}`;
    button.setAttribute('type', 'button');
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-controls', 'quotes-list');
    const chevron = document.createElement('span');
    chevron.className = `quotes-chevron quotes-chevron-${direction}`;
    chevron.setAttribute('aria-hidden', 'true');
    button.appendChild(chevron);
    return button;
}

function setNavDisabled(button, disabled) {
    button.disabled = disabled;
    button.setAttribute('aria-disabled', disabled ? 'true' : 'false');
}
