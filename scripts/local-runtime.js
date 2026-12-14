(() =>
{
    const WHOLE_HOLE = /^\s*\{\{\s*([^}]*?)\s*\}\}\s*$/;
    const ANY_HOLE = /\{\{\s*([^}]*?)\s*\}\}/g;
    const NUMBER = /^-?\d+(\.\d+)?$/;
    const QUOTED = /^(['"])(.*)\1$/;
    const BOOLEAN_ATTRS = new Set([
        'disabled', 'checked', 'selected', 'hidden', 'readonly', 'required', 'multiple', 'autofocus', 'open',
        'novalidate', 'formnovalidate', 'allowfullscreen', 'autoplay', 'controls', 'default', 'loop', 'muted',
        'playsinline', 'reversed', 'async', 'defer', 'inert',
    ]);
    const FORM_TAGS = new Set(['input', 'select', 'textarea']);
    const TEXT_INPUTS = new Set(['', 'text', 'search', 'email', 'url', 'tel', 'password', 'number']);
    const CHILDREN = Symbol('dc-children');

    const defs = new Map();
    const injected = new Set();
    const pending = new Set();
    let flushQueued = false;

    const style = document.createElement('style');
    style.textContent = 'x-dc{display:none}';
    document.head.appendChild(style);

    class DCLogic
    {
        constructor(props)
        {
            this.props = props ?? {};
            this.state = {};
        }

        setState(patch, callback)
        {
            const next = typeof patch === 'function' ? patch(this.state, this.props) : patch;
            if (next)
            {
                this.state = { ...this.state, ...next };
            }
            schedule(this, callback);
        }

        forceUpdate(callback)
        {
            schedule(this, callback);
        }

        renderVals()
        {
            return {};
        }
    }

    window.DCLogic = DCLogic;

    function schedule(component, callback)
    {
        const inst = component.__dcInstance;
        if (!inst)
        {
            return;
        }
        pending.add(inst);
        if (callback)
        {
            inst.callbacks.push(callback);
        }
        if (flushQueued)
        {
            return;
        }
        flushQueued = true;
        queueMicrotask(() =>
        {
            flushQueued = false;
            const batch = [...pending];
            pending.clear();
            for (const item of batch)
            {
                rerender(item);
            }
        });
    }

    function literal(path)
    {
        if (path === 'true')
        {
            return { hit: true, value: true };
        }
        if (path === 'false')
        {
            return { hit: true, value: false };
        }
        if (path === 'null')
        {
            return { hit: true, value: null };
        }
        if (path === 'undefined' || path === '')
        {
            return { hit: true, value: undefined };
        }
        if (NUMBER.test(path))
        {
            return { hit: true, value: Number(path) };
        }
        const quoted = QUOTED.exec(path);
        if (quoted)
        {
            return { hit: true, value: quoted[2] };
        }
        return { hit: false };
    }

    function lookup(path, scope)
    {
        const lit = literal(path);
        if (lit.hit)
        {
            return lit.value;
        }
        const parts = path.split('.');
        let value = scope[parts[0]];
        for (let i = 1; i < parts.length; i++)
        {
            if (value === null || value === undefined)
            {
                return undefined;
            }
            value = value[parts[i]];
        }
        return value;
    }

    function toText(value)
    {
        if (value === null || value === undefined || typeof value === 'boolean')
        {
            return '';
        }
        if (typeof value === 'number' || typeof value === 'string')
        {
            return String(value);
        }
        if (typeof value === 'function')
        {
            return '';
        }
        console.error('Objects are not valid as a React child (found: object with keys {'
            + Object.keys(value).join(', ') + '})');
        return '';
    }

    function interpolate(text, scope)
    {
        return text.replace(ANY_HOLE, (_, path) => toText(lookup(path, scope)));
    }

    function attrValue(text, scope)
    {
        const whole = WHOLE_HOLE.exec(text);
        if (whole)
        {
            return lookup(whole[1], scope);
        }
        return text.includes('{{') ? interpolate(text, scope) : text;
    }

    function camel(name)
    {
        return name.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
    }

    function textNodes(value, scope, inst, key)
    {
        if (value && value[CHILDREN])
        {
            return value.render();
        }
        if (Array.isArray(value))
        {
            return value.flatMap((item, i) => textNodes(item, scope, inst, key + '.' + i));
        }
        if (value instanceof Node)
        {
            return [value];
        }
        const text = toText(value);
        return text ? [document.createTextNode(text)] : [];
    }

    function renderList(nodes, scope, inst, key)
    {
        const out = [];
        let i = 0;
        for (const node of nodes)
        {
            out.push(...renderNode(node, scope, inst, key + '/' + i));
            i += 1;
        }
        return out;
    }

    function renderNode(node, scope, inst, key)
    {
        if (node.nodeType === Node.TEXT_NODE)
        {
            const text = node.data;
            if (!text.includes('{{'))
            {
                return [document.createTextNode(text)];
            }
            const whole = WHOLE_HOLE.exec(text);
            if (whole)
            {
                return textNodes(lookup(whole[1], scope), scope, inst, key);
            }
            return [document.createTextNode(interpolate(text, scope))];
        }
        if (node.nodeType !== Node.ELEMENT_NODE)
        {
            return [];
        }
        const tag = node.localName;
        if (tag === 'sc-if')
        {
            const cond = attrValue(node.getAttribute('value') ?? '', scope);
            return cond ? renderList(node.childNodes, scope, inst, key) : [];
        }
        if (tag === 'sc-for')
        {
            const list = attrValue(node.getAttribute('list') ?? '', scope);
            const as = node.getAttribute('as') ?? 'item';
            if (!Array.isArray(list))
            {
                return [];
            }
            return list.flatMap((item, index) =>
            {
                const child = Object.create(scope);
                child[as] = item;
                child.$index = index;
                return renderList(node.childNodes, child, inst, key + ':' + index);
            });
        }
        if (tag === 'dc-import')
        {
            return renderImport(node, scope, inst, key);
        }
        if (tag === 'helmet')
        {
            return [];
        }
        return [renderElement(node, scope, inst, key)];
    }

    function renderImport(node, scope, inst, key)
    {
        const name = node.getAttribute('name');
        const props = {};
        for (const attr of node.attributes)
        {
            if (attr.name === 'name' || attr.name.startsWith('hint-'))
            {
                continue;
            }
            props[camel(attr.name)] = attrValue(attr.value, scope);
        }
        const hasChildren = [...node.childNodes].some((n) => n.nodeType === Node.ELEMENT_NODE || n.data?.trim());
        if (hasChildren)
        {
            props.children = { [CHILDREN]: true, render: () => renderList(node.childNodes, scope, inst, key + 'c') };
        }
        const nodes = mount(name, props, inst, key);
        const host = document.createElement('dc-import');
        host.style.display = 'block';
        for (const child of nodes)
        {
            host.appendChild(child);
        }
        return [host];
    }

    function setEvent(el, name, handler)
    {
        let type = name.slice(2).toLowerCase();
        const tag = el.localName;
        if (type === 'change' && (tag === 'textarea' || (tag === 'input' && TEXT_INPUTS.has(el.type))))
        {
            type = 'input';
        }
        if (type === 'doubleclick')
        {
            type = 'dblclick';
        }
        el.addEventListener(type, handler);
    }

    function renderElement(node, scope, inst, key)
    {
        const el = node.namespaceURI === 'http://www.w3.org/1999/xhtml'
            ? document.createElement(node.localName)
            : document.createElementNS(node.namespaceURI, node.localName);
        const props = [];
        for (const attr of node.attributes)
        {
            const name = attr.name;
            const whole = WHOLE_HOLE.exec(attr.value);
            if (name === 'defaultvalue' || name === 'defaultchecked')
            {
                const raw = whole ? lookup(whole[1], scope) : interpolate(attr.value, scope);
                props.push(() =>
                {
                    if (name === 'defaultchecked')
                    {
                        el.checked = !!raw;
                        el.defaultChecked = !!raw;
                    }
                    else
                    {
                        el.value = raw === null || raw === undefined ? '' : String(raw);
                        if ('defaultValue' in el)
                        {
                            el.defaultValue = el.value;
                        }
                    }
                });
                continue;
            }
            if (!whole)
            {
                if (/^on[a-z]/i.test(name))
                {
                    continue;
                }
                el.setAttribute(name, attr.value.includes('{{') ? interpolate(attr.value, scope) : attr.value);
                continue;
            }
            const raw = lookup(whole[1], scope);
            if (/^on[a-z]/i.test(name))
            {
                if (typeof raw === 'function')
                {
                    setEvent(el, name, raw);
                }
                continue;
            }
            if (name === 'ref')
            {
                props.push(() =>
                {
                    if (typeof raw === 'function')
                    {
                        raw(el);
                    }
                    else if (raw && typeof raw === 'object')
                    {
                        raw.current = el;
                    }
                });
                continue;
            }
            if (name === 'style' && raw && typeof raw === 'object')
            {
                for (const [prop, value] of Object.entries(raw))
                {
                    if (value !== null && value !== undefined && value !== false)
                    {
                        el.style.setProperty(prop.startsWith('--') ? prop : prop.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()),
                            typeof value === 'number' && !/^(opacity|zIndex|flex|flexGrow|flexShrink|order|fontWeight|lineHeight)$/.test(prop)
                                ? value + 'px'
                                : String(value));
                    }
                }
                continue;
            }
            if (FORM_TAGS.has(el.localName) && (name === 'value' || name === 'checked'))
            {
                props.push(() =>
                {
                    if (name === 'checked')
                    {
                        el.checked = !!raw;
                    }
                    else
                    {
                        el.value = raw === null || raw === undefined ? '' : String(raw);
                    }
                });
                continue;
            }
            if (el.localName === 'option' && name === 'selected')
            {
                props.push(() =>
                {
                    el.selected = !!raw;
                });
                continue;
            }
            if (BOOLEAN_ATTRS.has(name))
            {
                if (raw)
                {
                    el.setAttribute(name, '');
                }
                continue;
            }
            if (raw === null || raw === undefined || typeof raw === 'function' || typeof raw === 'object')
            {
                continue;
            }
            if (typeof raw === 'boolean')
            {
                if (name.startsWith('aria-') || name.startsWith('data-'))
                {
                    el.setAttribute(name, String(raw));
                }
                continue;
            }
            el.setAttribute(name, String(raw));
        }
        const target = el.localName === 'template' ? el.content : el;
        for (const child of renderList(node.childNodes, scope, inst, key))
        {
            target.appendChild(child);
        }
        for (const apply of props)
        {
            apply();
        }
        return el;
    }

    function mount(name, props, parent, key)
    {
        const def = defs.get(name);
        if (!def)
        {
            console.error(`dc-import: no file ${name}.dc.html next to this artboard`);
            return [];
        }
        if (key === 'root')
        {
            props = { ...def.defaults, ...props };
        }
        let inst = parent.children.get(key);
        if (inst && inst.name === name)
        {
            inst.prevProps = inst.component.props;
            inst.component.props = props;
            inst.updated = true;
        }
        else
        {
            inst = createInstance(def, props);
        }
        parent.nextChildren.set(key, inst);
        return frame(inst);
    }

    function createInstance(def, props)
    {
        const inst = {
            name: def.name,
            def,
            children: new Map(),
            nextChildren: null,
            callbacks: [],
            mounted: false,
            updated: false,
            start: document.createComment('dc:' + def.name),
            end: document.createComment('/dc:' + def.name),
        };
        try
        {
            inst.component = new def.Component(props);
        }
        catch (e)
        {
            console.error(`${def.name}: ${e?.message ?? e}`);
            inst.component = new DCLogic(props);
        }
        inst.component.props = inst.component.props ?? props;
        inst.component.state = inst.component.state ?? {};
        inst.component.__dcInstance = inst;
        return inst;
    }

    function frame(inst)
    {
        inst.start = document.createComment('dc:' + inst.name);
        inst.end = document.createComment('/dc:' + inst.name);
        return [inst.start, ...renderInstance(inst), inst.end];
    }

    function renderInstance(inst)
    {
        inst.nextChildren = new Map();
        let nodes = [];
        try
        {
            const vals = inst.component.renderVals() ?? {};
            nodes = renderList(inst.def.template, vals, inst, '');
        }
        catch (e)
        {
            console.error(`${inst.name}: renderVals failed: ${e?.message ?? e}`);
        }
        for (const [k, child] of inst.children)
        {
            if (inst.nextChildren.get(k) !== child)
            {
                unmount(child);
            }
        }
        inst.children = inst.nextChildren;
        inst.nextChildren = null;
        return nodes;
    }

    function unmount(inst)
    {
        for (const child of inst.children.values())
        {
            unmount(child);
        }
        try
        {
            inst.component.componentWillUnmount?.();
        }
        catch (e)
        {
            console.error(`${inst.name}: ${e?.message ?? e}`);
        }
        inst.component.__dcInstance = null;
    }

    function lifecycle(inst)
    {
        for (const child of inst.children.values())
        {
            lifecycle(child);
        }
        try
        {
            if (!inst.mounted)
            {
                inst.mounted = true;
                inst.component.componentDidMount?.();
            }
            else if (inst.updated)
            {
                inst.component.componentDidUpdate?.(inst.prevProps ?? inst.component.props, inst.component.state);
            }
        }
        catch (e)
        {
            console.error(`${inst.name}: ${e?.message ?? e}`);
        }
        inst.updated = false;
        const callbacks = inst.callbacks.splice(0);
        for (const callback of callbacks)
        {
            callback();
        }
    }

    function rerender(inst)
    {
        const { start, end } = inst;
        if (!inst.component.__dcInstance || !start.parentNode || start.parentNode !== end.parentNode)
        {
            return;
        }
        const nodes = renderInstance(inst);
        while (start.nextSibling && start.nextSibling !== end)
        {
            start.nextSibling.remove();
        }
        for (const node of nodes)
        {
            end.parentNode.insertBefore(node, end);
        }
        inst.updated = true;
        lifecycle(inst);
    }

    function compile(name, script)
    {
        if (!script)
        {
            return DCLogic;
        }
        try
        {
            return new Function('DCLogic', `${script}\nreturn Component;`)(DCLogic);
        }
        catch (e)
        {
            console.error(`${name}: script failed: ${e?.message ?? e}`);
            return DCLogic;
        }
    }

    function injectHead(name, nodes, baseUrl)
    {
        for (const node of nodes)
        {
            if (node.nodeType !== Node.ELEMENT_NODE)
            {
                continue;
            }
            const tag = node.localName;
            if (tag === 'script' || tag === 'title' || tag === 'meta')
            {
                continue;
            }
            const href = node.getAttribute('href');
            const id = href ? new URL(href, baseUrl).href : name + ':' + node.outerHTML;
            if (injected.has(id))
            {
                continue;
            }
            injected.add(id);
            const copy = document.importNode(node, true);
            if (href)
            {
                copy.setAttribute('href', id);
            }
            document.head.appendChild(copy);
        }
    }

    function readDef(name, doc, baseUrl, isRoot = false)
    {
        const root = doc.querySelector('x-dc');
        const helmet = root?.querySelector(':scope > helmet');
        const scriptEl = doc.querySelector('script[data-dc-script]');
        const headNodes = [...doc.head.children].filter((n) => n.localName === 'link' || n.localName === 'style');
        if (isRoot)
        {
            for (const node of headNodes)
            {
                injected.add(node.getAttribute('href') ? new URL(node.getAttribute('href'), baseUrl).href : name + ':' + node.outerHTML);
            }
        }
        else
        {
            injectHead(name, headNodes, baseUrl);
        }
        if (helmet)
        {
            injectHead(name, [...helmet.childNodes], baseUrl);
        }
        const template = root ? [...root.childNodes].filter((n) => n !== helmet) : [];
        let defaults = {};
        try
        {
            const spec = JSON.parse(scriptEl?.getAttribute('data-props') || '{}');
            defaults = Object.fromEntries(Object.entries(spec)
                .filter(([key, value]) => !key.startsWith('$') && value && typeof value === 'object' && 'default' in value)
                .map(([key, value]) => [key, value.default]));
        }
        catch (e)
        {
            console.error(`${name}: data-props is not valid JSON: ${e?.message ?? e}`);
        }
        return { name, template, defaults, Component: compile(name, scriptEl?.textContent ?? '') };
    }

    function importsOf(nodes)
    {
        const names = new Set();
        const walk = (list) =>
        {
            for (const node of list)
            {
                if (node.nodeType !== Node.ELEMENT_NODE)
                {
                    continue;
                }
                if (node.localName === 'dc-import' && node.getAttribute('name'))
                {
                    names.add(node.getAttribute('name'));
                }
                walk(node.localName === 'template' ? node.content.childNodes : node.childNodes);
            }
        };
        walk(nodes);
        return names;
    }

    async function load(name, baseUrl)
    {
        if (defs.has(name))
        {
            return;
        }
        defs.set(name, null);
        const url = new URL(name + '.dc.html', baseUrl).href;
        let text;
        try
        {
            const response = await fetch(url);
            if (!response.ok)
            {
                throw new Error(String(response.status));
            }
            text = await response.text();
        }
        catch
        {
            defs.delete(name);
            return;
        }
        const doc = new DOMParser().parseFromString(text, 'text/html');
        const def = readDef(name, doc, url);
        defs.set(name, def);
        await Promise.all([...importsOf(def.template)].map((child) => load(child, url)));
    }

    async function start()
    {
        const baseUrl = location.href;
        const self = location.pathname.split('/').pop().replace(/\.dc\.html$/, '');
        const def = readDef(self, document, baseUrl, true);
        defs.set(self, def);
        await Promise.all([...importsOf(def.template)].map((name) => load(name, baseUrl)));
        for (const [name, value] of defs)
        {
            if (!value)
            {
                defs.delete(name);
            }
        }
        const host = document.querySelector('x-dc');
        const container = document.createElement('div');
        container.setAttribute('data-dc-root', '');
        const rootParent = { children: new Map(), nextChildren: new Map() };
        const nodes = mount(self, {}, rootParent, 'root');
        for (const node of nodes)
        {
            container.appendChild(node);
        }
        host.replaceWith(container);
        for (const inst of rootParent.nextChildren.values())
        {
            lifecycle(inst);
        }
        await document.fonts.ready.catch(() =>
        {});
        document.documentElement.setAttribute('data-dc-ready', '');
    }

    if (document.readyState === 'loading')
    {
        document.addEventListener('DOMContentLoaded', () =>
        {
            start().catch((e) => console.error('dc runtime: ' + (e?.message ?? e)));
        });
    }
    else
    {
        start().catch((e) => console.error('dc runtime: ' + (e?.message ?? e)));
    }
})();
